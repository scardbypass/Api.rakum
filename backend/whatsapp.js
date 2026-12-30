import {randomBytes,createHash} from 'node:crypto';
import {mkdir,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {resolveCommand,formatCalendar} from './whatsapp-commands.js';
const fail=(statusCode,message)=>Object.assign(new Error(message),{statusCode});
const sha=s=>createHash('sha256').update(s).digest('hex');
const phoneOf=value=>{
 let s=String(value||'').replace(/[+ ()-]/g,'');if(s.startsWith('0'))s='62'+s.slice(1);
 if(s&&!/^[1-9]\d{7,14}$/.test(s))throw fail(400,'Nomor WhatsApp tidak valid');
 return s||null;
};
const silent={level:'silent',child(){return this},trace(){},debug(){},info(){},warn(){},error(){},fatal(){}};
const jidOk=s=>typeof s==='string'&&/^\d+@(s\.whatsapp\.net|lid)$/.test(s);
export function registerWhatsApp(app,{auth,admin,rows,redis,listDestinations,listRoutes,getQuota,paid}){
 const dir=resolve('.vista-wa');
 let sock=null, generation=0, timer=null, state='offline',qr=null,code=null,actual=null,lastError=null,settings=null,attempts=0,registered=false,chain=Promise.resolve(),pairRequested=false, writes=Promise.resolve();
 const contexts=new Map(),last=new Map(),seen=new Map();let working=0;
 function serial(fn){const p=chain.then(fn,fn);chain=p.catch(()=>{});return p}
 async function load(){try{[settings]=await rows('SELECT enabled,phone FROM bot_settings WHERE id=1');if(!settings)throw Error()}catch{throw fail(503,'Migrasi 022-whatsapp-bot.sql belum dijalankan')}return settings}
 function snapshot(){return {enabled:!!settings?.enabled,phone:settings?.phone||null,actual_phone:actual,state,qr,pairing_code:code,registered,error:lastError}}
 function stop(){generation++;clearTimeout(timer);timer=null;const old=sock;sock=null;qr=null;code=null;actual=null;pairRequested=false;try{old?.end(new Error('Sesi dihentikan'))}catch{}}
 function retry(){if(!settings?.enabled)return;clearTimeout(timer);timer=setTimeout(()=>serial(()=>start()).catch(()=>{}),Math.min(60000,2000*2**Math.min(attempts++,5)))}
 async function start(){
  stop();await writes.catch(()=>{});state='connecting';lastError=null;const gen=generation;
  try{
   const b=await import('@whiskeysockets/baileys');
   await mkdir(dir,{recursive:true,mode:0o700});
   const {state:authState,saveCreds}=await b.useMultiFileAuthState(dir);
   registered=!!authState.creds.registered;
   const make=b.default?.default||b.default||b.makeWASocket;
   const current=make({auth:authState,logger:silent,browser:b.Browsers.macOS('Desktop'),syncFullHistory:false,markOnlineOnConnect:false,getMessage:async()=>undefined});
   sock=current;
   current.ev.on('creds.update',()=>{if(gen===generation){registered=!!authState.creds.registered;writes=writes.catch(()=>{}).then(()=>saveCreds()).catch(()=>{lastError='Gagal menyimpan sesi WhatsApp';stop();state='error'})}});
   current.ev.on('connection.update',u=>{
    if(gen!==generation)return;
    if(u.qr){qr=u.qr;state='waiting';}
    if(u.connection==='open'){
     actual=String(current.user?.id||'').split('@')[0].split(':')[0];qr=null;code=null;attempts=0;registered=true;
     if(!/^\d{8,15}$/.test(actual)||settings.phone&&settings.phone!==actual){stop();state='error';lastError='Nomor terhubung tidak cocok. Hapus sesi lalu hubungkan nomor yang benar.';return}
     state='connected';if(!settings.phone){settings.phone=actual;rows('UPDATE bot_settings SET phone=? WHERE id=1 AND phone IS NULL',[actual]).catch(()=>{})}
    }
    if(u.connection==='close'){
     const status=u.lastDisconnect?.error?.output?.statusCode;
     stop();
     if([401,403,411,440,500].includes(status)){state='error';lastError='Sesi WhatsApp terputus. Hapus sesi atau sambungkan ulang.'}
     else{state='reconnecting';retry()}
    }
   });
   current.ev.on('messages.upsert',event=>{
    if(gen!==generation||state!=='connected'||event.type!=='notify')return;
    for(const msg of event.messages||[])handle(current,msg).catch(()=>{});
   });
  }catch{if(gen===generation){state='error';lastError='Gagal memulai Baileys. Periksa instalasi dan koneksi VPS.'}}
 }
 async function send(socket,jid,text){if(socket===sock&&state==='connected')await socket.sendMessage(jid,{text})}
 async function handle(socket,msg){
  const key=msg.key||{},reply=key.remoteJid;
  if(key.fromMe||!jidOk(reply))return;
  const sender=jidOk(key.remoteJidAlt)&&key.remoteJidAlt.endsWith('@s.whatsapp.net')?key.remoteJidAlt:reply;
  const timestamp=Number(msg.messageTimestamp);if(!timestamp||Math.abs(Date.now()/1000-timestamp)>180)return;
  const input=msg.message?.conversation||msg.message?.extendedTextMessage?.text;
  if(typeof input!=='string'||!input.trim()||input.length>250)return;
  const now=Date.now();for(const [k,v] of last)if(now-v>60000)last.delete(k);for(const [k,v] of seen)if(now-v>180000)seen.delete(k);for(const [k,v] of contexts)if(now-v.time>600000)contexts.delete(k);
  const id=sender+':'+key.id;if(seen.has(id)||now-(last.get(sender)||0)<1500||working>=4)return;
  if(seen.size>10000||last.size>10000)return;seen.set(id,now);last.set(sender,now);working++;
  try{
   const text=input.trim(),link=text.match(/^link ([A-Za-z0-9_-]{24})$/i);
   if(link){
    const token=await redis.eval("local v=redis.call('GET',KEYS[1]); if v then redis.call('DEL',KEYS[1]); end; return v",{keys:['vista:wa:link:'+sha(link[1])],arguments:[]});
    if(!token)return send(socket,reply,'Kode sudah kedaluwarsa atau digunakan. Buka Vista API untuk meminta kode baru.');
    const [account]=await rows('SELECT id FROM users WHERE id=? AND suspended=0',[token]);
    if(!account)return send(socket,reply,'Akun tidak tersedia.');
    const [existing]=await rows('SELECT user_id FROM bot_links WHERE jid=?',[sender]);
    if(existing&&String(existing.user_id)!==String(account.id))return send(socket,reply,'Nomor ini sudah tertaut ke akun lain. Putuskan tautan dari akun lama terlebih dahulu.');
    try{const [old]=await rows('SELECT user_id FROM bot_links WHERE user_id=?',[account.id]);if(old)await rows('UPDATE bot_links SET jid=?,linked_at=CURRENT_TIMESTAMP WHERE user_id=?',[sender,account.id]);else await rows('INSERT INTO bot_links(user_id,jid) VALUES (?,?)',[account.id,sender])}catch{return send(socket,reply,'Tautan gagal. Coba lagi dari web.')}
    return send(socket,reply,'WhatsApp berhasil tertaut ke Vista API. Ketik menu untuk mulai.');
   }
   const [account]=await rows('SELECT u.* FROM bot_links b JOIN users u ON u.id=b.user_id WHERE b.jid=?',[sender]);
   if(!account||account.suspended)return send(socket,reply,'Hubungkan akun WhatsApp melalui https://vista.scard-project.id terlebih dahulu.');
   try{paid({account})}catch{return send(socket,reply,'Masa aktif akun habis. Perpanjang lisensi di https://vista.scard-project.id.')}
   const destinations=await listDestinations(),routes=await listRoutes(),result=resolveCommand(text,destinations,routes,contexts.get(sender));
   if(result.kind==='menu'){
    contexts.delete(sender);
    const days=account.role==='admin'?'Admin':Math.max(0,Math.ceil((new Date(account.expires_at)-Date.now())/86400000))+' hari';
    return send(socket,reply,['*VISTA API*','Nama OT: '+account.name,'Masa aktif: '+days,'','*Daftar destinasi*',...destinations.slice(0,180).map((d,i)=>String(i+1).padStart(2,'0')+'. '+d.name),'','Ketik nama atau nomor destinasi.','Contoh: rakum / rakum 3'].join('\n'));
   }
   if(result.kind==='routes'){
    contexts.set(sender,{id:result.destination.id,month:result.month,time:now});
    return send(socket,reply,['*'+result.destination.name+'*','Pilih jalur pendakian:','',...result.routes.map(r=>'• '+r.name),'','Ketik nama jalur.'].join('\n'));
   }
   if(result.kind==='ambiguous')return send(socket,reply,'Pilih nama lengkap:\n'+result.choices.join('\n'));
   if(result.kind==='quota'){
    try{return await send(socket,reply,formatCalendar(result.route,result.month,await getQuota(result.route.id,result.month)))}catch{return send(socket,reply,'Kalender belum dapat dimuat. Coba lagi beberapa saat.')}
   }
   return send(socket,reply,'Destinasi tidak ditemukan. Ketik menu untuk melihat daftar.');
  }finally{working--}
 }
 const noStore=reply=>reply.header('Cache-Control','no-store');
 app.get('/api/v1/admin/bot',{preHandler:admin},async(req,reply)=>{noStore(reply);await load();return snapshot()});
 app.patch('/api/v1/admin/bot',{preHandler:admin},async(req,reply)=>serial(async()=>{
  noStore(reply);await load();const phone=phoneOf(req.body?.phone);
  if(registered&&phone&&phone!==(actual||settings.phone))throw fail(409,'Hapus sesi sebelum mengganti nomor terhubung.');
  await rows('UPDATE bot_settings SET phone=? WHERE id=1',[phone]);settings.phone=phone;return snapshot();
 }));
 app.post('/api/v1/admin/bot/action',{preHandler:admin},async(req,reply)=>serial(async()=>{
  noStore(reply);await load();const action=req.body?.action;
  if(action==='delete'){
   const old=sock;if(old&&state==='connected'){await Promise.race([old.logout().catch(()=>{}),new Promise(r=>setTimeout(r,3000))])}stop();await writes.catch(()=>{});await rows('UPDATE bot_settings SET enabled=0,phone=NULL WHERE id=1');settings.enabled=0;settings.phone=null;
   await rm(dir,{recursive:true,force:true});registered=false;state='offline';lastError=null;return snapshot();
  }
  if(action==='pause'){await rows('UPDATE bot_settings SET enabled=0 WHERE id=1');settings.enabled=0;stop();state='offline';lastError=null;return snapshot()}
  if(!['qr','pair','reconnect'].includes(action))throw fail(400,'Aksi tidak valid');
  if(action==='pair'&&!settings.phone)throw fail(400,'Simpan nomor WhatsApp terlebih dahulu');
  await rows('UPDATE bot_settings SET enabled=1 WHERE id=1');settings.enabled=1;
  if(action==='pair'){
   if(registered)throw fail(409,'Sesi sudah terdaftar; gunakan koneksi ulang atau hapus sesi');
   if(!sock||!['connecting','waiting'].includes(state))await start();
   if(!sock)throw fail(503,lastError||'Bot belum siap');
   if(pairRequested&&code)return snapshot();
   const current=sock,gen=generation;pairRequested=true;
   try{
    for(let i=0;i<30&&!qr&&state==='connecting'&&gen===generation;i++)await new Promise(r=>setTimeout(r,500));
    if(gen!==generation||!qr)throw Error();
    const result=await current.requestPairingCode(settings.phone);
    if(gen!==generation)throw Error();code=result;qr=null;
   }catch{pairRequested=false;throw fail(503,'Pairing code belum siap. Coba lagi.')}
  }else await start();
  return snapshot();
 }));
 app.get('/api/v1/bot',{preHandler:auth},async(req,reply)=>{noStore(reply);await load();const [link]=await rows('SELECT user_id FROM bot_links WHERE user_id=?',[req.account.id]);return {connected:state==='connected',phone:state==='connected'?actual:null,linked:!!link}});
 app.post('/api/v1/bot/link',{preHandler:auth},async(req,reply)=>{noStore(reply);if(state!=='connected'||!actual)throw fail(503,'Bot belum online');const token=randomBytes(18).toString('base64url');await redis.setEx('vista:wa:link:'+sha(token),300,String(req.account.id));return {url:'https://wa.me/'+actual+'?text='+encodeURIComponent('link '+token),expires_in:300}});
 app.delete('/api/v1/bot/link',{preHandler:auth},async(req,reply)=>{noStore(reply);await rows('DELETE FROM bot_links WHERE user_id=?',[req.account.id]);return {ok:true}});
 app.addHook('onClose',async()=>stop());
 serial(async()=>{await load();if(settings.enabled)await start();else {try{const b=await import('@whiskeysockets/baileys');const {state:a}=await b.useMultiFileAuthState(dir);registered=!!a.creds.registered}catch{}}}).catch(()=>{});
}

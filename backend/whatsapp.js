import {randomBytes,createHash} from 'node:crypto';
import {mkdir,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {resolveCommand,formatCalendar} from './whatsapp-commands.js';
import {calendarImageMessage} from './whatsapp-calendar.js';
const fail=(statusCode,message)=>Object.assign(new Error(message),{statusCode});
const sha=s=>createHash('sha256').update(s).digest('hex');
const phoneOf=value=>{
 let s=String(value||'').replace(/[+ ()-]/g,'');if(s.startsWith('0'))s='62'+s.slice(1);
 if(s&&!/^[1-9]\d{7,14}$/.test(s))throw fail(400,'Nomor WhatsApp tidak valid');
 return s||null;
};
const silent={level:'silent',child(){return this},trace(){},debug(){},info(){},warn(){},error(){},fatal(){}};
const jidOk=s=>typeof s==='string'&&/^\d+@(s\.whatsapp\.net|lid)$/.test(s);
// Only expose safe disconnect details, not credentials, QR payloads or raw error messages.
function errorDetails(error){
 const status=Number(error?.output?.statusCode);
 const network=[error?.code,error?.data?.code,error?.cause?.code].find(c=>typeof c==='string'&&/^(E[A-Z0-9_]{2,35}|CERT_[A-Z0-9_]+|UNABLE_TO_VERIFY_LEAF_SIGNATURE)$/.test(c));
 return {status:Number.isInteger(status)&&status>=400&&status<=599?status:null,network:network||null};
}
export function registerWhatsApp(app,{auth,admin,rows,redis,listDestinations,listRoutes,getQuota,paid,loadBaileys=()=>import('@whiskeysockets/baileys'),authDir=resolve('.vista-wa'),connectDeadline=45000}){
 const dir=authDir;
 let sock=null,generation=0,timer=null,watchdog=null,state='offline',qr=null,code=null,actual=null,lastError=null,settings=null,attempts=0,registered=false,chain=Promise.resolve(),pairRequested=false,writes=Promise.resolve();
 let mode='qr',phase='offline',diagnostic=null,qrReady=false,protocolVersion=null;
 const contexts=new Map(),last=new Map(),seen=new Map();let working=0;
 function serial(fn){const p=chain.then(fn,fn);chain=p.catch(()=>{});return p}
 async function load(){try{[settings]=await rows('SELECT enabled,phone FROM bot_settings WHERE id=1');if(!settings)throw Error()}catch{throw fail(503,'Migrasi 022-whatsapp-bot.sql belum dijalankan')}return settings}
 function snapshot(){return {enabled:!!settings?.enabled,phone:settings?.phone||null,actual_phone:actual,state,mode,phase,qr,pairing_code:code,registered,error:lastError,diagnostic,protocol_version:protocolVersion}}
 function stop(){generation++;clearTimeout(timer);clearTimeout(watchdog);timer=null;watchdog=null;const old=sock;sock=null;qr=null;code=null;actual=null;pairRequested=false;qrReady=false;try{Promise.resolve(old?.end(new Error('Sesi dihentikan'))).catch(()=>{})}catch{}}
 function report(error,stage,message){
  diagnostic={...errorDetails(error),stage};lastError=message;
  app.log?.warn({wa:diagnostic},'Vista WhatsApp connection');
 }
 function retry(){
  if(!settings?.enabled)return;
  // Never request repeated pairing codes automatically. Scan sessions may retry twice.
  if(!registered&&(mode==='pair'||attempts>=2)){state='error';return}
  clearTimeout(timer);timer=setTimeout(()=>serial(()=>start(mode)).catch(()=>{}),Math.min(60000,2000*2**Math.min(attempts++,5)));
 }
 async function requestCode(current,gen,phone){
  if(gen!==generation||mode!=='pair'||pairRequested||!qrReady||registered)return;
  pairRequested=true;phase='requesting_code';state='waiting';
  try{
   const result=await current.requestPairingCode(phone);
   if(gen!==generation)return;
   if(typeof result!=='string'||!result.trim())throw Error('empty code');
   code=result;qr=null;phase='code_ready';clearTimeout(watchdog);
  }catch(e){
   if(gen!==generation)return;
   report(e,'requesting_code','WhatsApp gagal memberikan pairing code. Coba Scan QR atau ulangi setelah beberapa saat.');
   stop();state='error';phase='error';
  }
 }
 async function start(selected=mode){
  stop();await writes.catch(()=>{});mode=selected;state='connecting';phase='opening_socket';lastError=null;diagnostic=null;const gen=generation;
  try{
   const b=await loadBaileys();
   protocolVersion=b.DEFAULT_CONNECTION_CONFIG?.version?.join('.')||null;
   await mkdir(dir,{recursive:true,mode:0o700});
   const {state:authState,saveCreds}=await b.useMultiFileAuthState(dir);
   registered=!!authState.creds.registered;
   const make=b.default?.default||b.default||b.makeWASocket;
   const phone=settings?.phone;
   if(mode==='pair'&&registered){state='error';phase='error';lastError='Sesi sudah terdaftar. Gunakan koneksi ulang atau hapus sesi.';return}
   if(mode==='pair'&&!phone){state='error';phase='error';lastError='Simpan nomor WhatsApp terlebih dahulu.';return}
   // Use the library's supported Web browser preset and its bundled protocol version.
   const current=make({auth:authState,logger:silent,autoConnect:false,reconnect:false,browser:b.Browsers.macOS('Chrome'),connectTimeoutMs:30000,defaultQueryTimeoutMs:30000,qrTimeout:45000,syncFullHistory:false,markOnlineOnConnect:false,getMessage:async()=>undefined});
   sock=current;
   watchdog=setTimeout(()=>{
    if(gen!==generation)return;
    if(['opening_socket','waiting_qr','requesting_code','authenticating'].includes(phase)){
     report(null,phase,'WhatsApp tidak merespons dalam batas waktu. Periksa koneksi keluar VPS ke web.whatsapp.com:443.');
     stop();state='error';phase='error';
    }
   },connectDeadline);
   current.ev.on('creds.update',update=>{if(gen===generation){
    registered=!!(update?.registered??authState.creds.registered);
    writes=writes.catch(()=>{}).then(()=>saveCreds()).catch(()=>{if(gen===generation){report(null,'save_credentials','Gagal menyimpan sesi WhatsApp');stop();state='error';phase='error'}});
   }});
   current.ev.on('connection.update',u=>{
    if(gen!==generation)return;
    if(u.connection==='connecting'&&phase==='opening_socket')phase='waiting_qr';
    if(u.qr){
     qrReady=true;state='waiting';
     if(mode==='pair'){qr=null;void requestCode(current,gen,phone)}
     else{qr=u.qr;phase='qr_ready';clearTimeout(watchdog)}
    }
    if(u.isNewLogin){qr=null;code=null;qrReady=false;state='connecting';phase='authenticating';clearTimeout(watchdog);watchdog=setTimeout(()=>{
     if(gen!==generation)return;report(null,'authenticating','Penautan belum selesai. Pilih koneksi ulang.');stop();state='error';phase='error';
    },connectDeadline)}
    if(u.connection==='open'){
     actual=String(current.user?.id||'').split('@')[0].split(':')[0];qr=null;code=null;attempts=0;registered=true;clearTimeout(watchdog);
     if(!/^\d{8,15}$/.test(actual)||settings.phone&&settings.phone!==actual){stop();state='error';phase='error';lastError='Nomor terhubung tidak cocok. Hapus sesi lalu hubungkan nomor yang benar.';return}
     state='connected';phase='connected';lastError=null;diagnostic=null;if(!settings.phone){settings.phone=actual;rows('UPDATE bot_settings SET phone=? WHERE id=1 AND phone IS NULL',[actual]).catch(()=>{})}
    }
    if(u.connection==='close'){
     const error=u.lastDisconnect?.error,{status,network}=errorDetails(error);
     const stage=phase;stop();
     const messages={401:'Sesi keluar dari WhatsApp. Hapus sesi jika ingin menautkan ulang.',403:'WhatsApp menolak koneksi. Periksa perangkat dan akun WhatsApp.',405:'WhatsApp menolak koneksi. Periksa versi protokol dan kondisi penautan; jangan ulangi berkali-kali.',411:'Sesi perangkat tidak cocok. Tautkan ulang.',440:'Koneksi digantikan oleh proses atau perangkat lain.',500:'Koneksi atau sesi WhatsApp bermasalah.',408:'Koneksi WhatsApp kehabisan waktu.',503:'Layanan WhatsApp sementara tidak tersedia.'};
     if(status===515){state='reconnecting';phase='reconnecting';lastError=null;registered=!!authState.creds.registered||registered;mode='qr';retry();return}
     report(error,stage,(network?'Koneksi jaringan gagal ('+network+'). ': '')+(messages[status]||'Koneksi WhatsApp terputus.')+(status?' ('+status+')':''));
     if([401,403,405,411,440,500].includes(status)){state='error';phase='error'}
     else{state='reconnecting';phase='reconnecting';retry();if(state==='error')phase='error'}
    }
   });
   current.ev.on('messages.upsert',event=>{
    if(gen!==generation||state!=='connected'||event.type!=='notify')return;
    for(const msg of event.messages||[])handle(current,msg).catch(()=>{});
   });
   // Baileys 7.3+: listeners are installed before opening the transport.
   void current.connect().catch(e=>{if(gen===generation){report(e,phase,'Koneksi WhatsApp gagal dibuka. Periksa diagnostik.');stop();state='error';phase='error'}});
  }catch(e){if(gen===generation){report(e,phase,'Gagal memulai Baileys. Periksa instalasi dan koneksi VPS.');stop();state='error';phase='error'}}
 }
 async function send(socket,jid,text){if(socket===sock&&state==='connected')await socket.sendMessage(jid,typeof text==='string'?{text}:text)}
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
    let data;try{data=await getQuota(result.route.id,result.month)}catch{return send(socket,reply,'Kalender belum dapat dimuat. Coba lagi beberapa saat.')}
    let payload;try{payload=await calendarImageMessage(result.route,result.month,data,account.name)}catch{app.log?.warn({stage:'calendar_png'},'Vista WhatsApp: calendar render failed; using text');payload=formatCalendar(result.route,result.month,data)}
    // WhatsApp captions have practical length limits; never drop quota rows.
    if(typeof payload==='object'&&payload.caption.length>1000){const list=payload.caption;await send(socket,reply,{...payload,caption:'Kalender kuota'});return send(socket,reply,list)}
    return send(socket,reply,payload);
   }
   return send(socket,reply,'Destinasi tidak ditemukan. Ketik menu untuk melihat daftar.');
  }finally{working--}
 }
 const noStore=reply=>reply.header('Cache-Control','no-store');
 app.get('/api/v1/admin/bot',{preHandler:admin,logLevel:'warn'},async(req,reply)=>{noStore(reply);await load();return snapshot()});
 app.patch('/api/v1/admin/bot',{preHandler:admin},async(req,reply)=>serial(async()=>{
  noStore(reply);await load();const phone=phoneOf(req.body?.phone);
  if(registered&&phone&&phone!==(actual||settings.phone))throw fail(409,'Hapus sesi sebelum mengganti nomor terhubung.');
  await rows('UPDATE bot_settings SET phone=? WHERE id=1',[phone]);settings.phone=phone;return snapshot();
 }));
 app.post('/api/v1/admin/bot/action',{preHandler:admin},async(req,reply)=>serial(async()=>{
  noStore(reply);await load();const action=req.body?.action;
  if(action==='delete'){
   const old=sock;if(old&&state==='connected'){await Promise.race([old.logout().catch(()=>{}),new Promise(r=>setTimeout(r,3000))])}stop();await writes.catch(()=>{});await rows('UPDATE bot_settings SET enabled=0,phone=NULL WHERE id=1');settings.enabled=0;settings.phone=null;
   await rm(dir,{recursive:true,force:true});registered=false;state='offline';phase='offline';lastError=null;diagnostic=null;return snapshot();
  }
  if(action==='pause'){await rows('UPDATE bot_settings SET enabled=0 WHERE id=1');settings.enabled=0;stop();state='offline';phase='offline';lastError=null;diagnostic=null;return snapshot()}
  if(!['qr','pair','reconnect'].includes(action))throw fail(400,'Aksi tidak valid');
  if(action==='pair'&&!settings.phone)throw fail(400,'Simpan nomor WhatsApp terlebih dahulu');
  await rows('UPDATE bot_settings SET enabled=1 WHERE id=1');settings.enabled=1;
  if(action==='pair'&&registered)throw fail(409,'Sesi sudah terdaftar; gunakan koneksi ulang atau hapus sesi');
  attempts=0;
  // Return immediately: QR and pairing code arrive from socket events, not an HTTP wait loop.
  await start(action==='pair'?'pair':'qr');
  return snapshot();
 }));
 app.get('/api/v1/bot',{preHandler:auth,logLevel:'warn'},async(req,reply)=>{noStore(reply);await load();const [link]=await rows('SELECT user_id FROM bot_links WHERE user_id=?',[req.account.id]);return {connected:state==='connected',phone:state==='connected'?actual:null,linked:!!link}});
 app.post('/api/v1/bot/link',{preHandler:auth},async(req,reply)=>{noStore(reply);if(state!=='connected'||!actual)throw fail(503,'Bot belum online');const token=randomBytes(18).toString('base64url');await redis.setEx('vista:wa:link:'+sha(token),300,String(req.account.id));return {url:'https://wa.me/'+actual+'?text='+encodeURIComponent('link '+token),expires_in:300}});
 app.delete('/api/v1/bot/link',{preHandler:auth},async(req,reply)=>{noStore(reply);await rows('DELETE FROM bot_links WHERE user_id=?',[req.account.id]);return {ok:true}});
 app.addHook('onClose',async()=>stop());
 serial(async()=>{await load();if(settings.enabled)await start();else {try{const b=await loadBaileys();const {state:a}=await b.useMultiFileAuthState(dir);registered=!!a.creds.registered}catch{}}}).catch(()=>{});
}

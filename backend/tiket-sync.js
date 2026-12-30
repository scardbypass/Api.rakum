// Read-only public booking catalog integration; no booking, customer or payment data.
import {request,tiket} from './adapter.js';
const invalid=message=>Object.assign(new Error(message),{statusCode:400});
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
const name=v=>typeof v==='string'&&v.trim().length>0&&v.length<=150;
const bool=v=>typeof v==='boolean';
const intervals=[1,3,6,12,24];
export function syncSettings(body){
 if(!bool(body?.enabled)||!intervals.includes(body.interval_hours))throw invalid('Interval sinkronisasi tidak valid');
 return {enabled:body.enabled,interval_hours:body.interval_hours};
}
export function sourceStatus(m){return !m.is_active?'inactive':m.is_available?'available':'unavailable'}
export function sourceAllowed(env=process.env){return env.SOURCE_ENABLED==='true'&&(env.SOURCE_HOSTS||'').split(',').map(x=>x.trim()).includes('api.tiketpendakian.com')}
async function list(path,send){
 const result=[];let expected=null,pages=1;
 for(let page=1;page<=pages;page++){
  const r=await send(tiket,path+(page===1?'':(path.includes('?')?'&':'?')+'page='+page),{},'GET');
  const d=r?.data;
  if(r?.message!=='List'||!Array.isArray(d?.result)||!Number.isSafeInteger(d.total_count)||d.total_count<0||d.total_count>1000)throw Error('Daftar sumber tidak valid');
  const totalPages=d.total_page??1;
  if(!Number.isSafeInteger(totalPages)||totalPages<0||totalPages>20)throw Error('Pagination sumber tidak valid');
  if(page===1){expected=d.total_count;pages=Math.max(1,totalPages)}else if(d.total_count!==expected||Math.max(1,totalPages)!==pages)throw Error('Katalog berubah saat dibaca');
  result.push(...d.result);
  if(result.length>1000)throw Error('Katalog melebihi batas');
 }
 if(result.length!==expected)throw Error('Katalog sumber tidak lengkap');
 return result;
}
export async function fetchTiketCatalog(send=request){
 const mountains=await list('/api/tiket/mountain?indonesia_province_id=',send);
 if(mountains.length===0||mountains.length>250)throw Error('Daftar destinasi sumber kosong atau terlalu besar');
 const ids=new Set(),gateIds=new Set(),result=[];
 for(const m of mountains){
  if(!uuid(m.id)||!name(m.name)||!bool(m.is_active)||!bool(m.is_available)||ids.has(m.id))throw Error('Data destinasi sumber tidak valid');
  ids.add(m.id);
  const gates=await list('/api/gate/'+m.id,send);
  for(const g of gates){
   if(!uuid(g.id)||g.mountain_id!==m.id||!name(g.name)||!bool(g.is_show_quota)||gateIds.has(g.id)||!Number.isSafeInteger(g.minimum_order_ticket)||g.minimum_order_ticket<1||g.minimum_order_ticket>100000)throw Error('Data jalur sumber tidak valid');
   gateIds.add(g.id);
  }
  result.push({mountain:m,gates});
 }
 return result;
}
// All catalog changes occur atomically after the complete network snapshot is validated.
// Local name, aliases, active flags, minimum booking overrides and sort_order are preserved.
export async function applyTiketCatalog(connection,snapshot){
 const exec=async(sql,args=[]) => (await connection.execute(sql,args))[0];
 let addedDestinations=0,addedCounters=0;
 await connection.beginTransaction();
 try{
  await exec("INSERT IGNORE INTO categories(name,config,active) VALUES ('Tiket Pendakian',?,1)",[JSON.stringify({adapter:'tiket',base:tiket.base,ttl:300})]);
  const [category]=await exec("SELECT id,config FROM categories WHERE name='Tiket Pendakian' FOR UPDATE");
  const cfg=typeof category?.config==='string'?JSON.parse(category.config):category?.config;
  if(cfg?.adapter!=='tiket')throw Error('Kawasan Tiket Pendakian memakai adapter lain');
  const [area]=await exec('SELECT id FROM areas WHERE category_id=? ORDER BY id LIMIT 1',[category.id]);
  const areaId=area?.id??(await exec('INSERT INTO areas(category_id,name,active) VALUES (?,?,1)',[category.id,'Tiket Pendakian'])).insertId;
  const existing=await exec("SELECT d.id,d.slug FROM destinations d JOIN areas a ON a.id=d.area_id WHERE a.category_id=? AND d.api_mode='inherit' FOR UPDATE",[category.id]);
  const seen=new Set();
  for(const {mountain:m,gates} of snapshot){
   seen.add(m.id);
   // Never overwrite a custom adapter carrying this source ID.
   const [dest]=await exec('SELECT d.id,d.api_mode FROM destinations d JOIN areas a ON a.id=d.area_id WHERE a.category_id=? AND d.slug=? ORDER BY d.id LIMIT 1',[category.id,m.id]);
   if(dest?.api_mode==='custom')continue;
   let id=dest?.id;
   if(!id){id=(await exec("INSERT INTO destinations(area_id,name,alias,slug,api_mode,active,source_status) VALUES (?,?,?,?,'inherit',1,?)",[areaId,m.name,m.name,m.id,sourceStatus(m)])).insertId;addedDestinations++}
   else await exec('UPDATE destinations SET source_status=? WHERE id=?',[sourceStatus(m),id]);
   const current=await exec('SELECT id,uid FROM counters WHERE destination_id=? FOR UPDATE',[id]);
   const gateSet=new Set();
   for(const g of gates){
    gateSet.add(g.id);
    const old=current.find(x=>x.uid===g.id);
    if(old)await exec('UPDATE counters SET quota_enabled=? WHERE id=?',[g.is_show_quota,old.id]);
    else {await exec('INSERT INTO counters(destination_id,name,uid,duration,min_booking,low_quota_threshold,quota_enabled,active) VALUES (?,?,?,1,?,20,?,1)',[id,g.name,g.id,g.minimum_order_ticket,g.is_show_quota]);addedCounters++}
   }
   for(const old of current)if(!gateSet.has(old.uid))await exec('UPDATE counters SET quota_enabled=0 WHERE id=?',[old.id]);
  }
  // A missing row is not confirmed closed. Keep it in the local catalog.
  for(const old of existing)if(!seen.has(old.slug)&&uuid(old.slug)){
   await exec("UPDATE destinations SET source_status='unknown' WHERE id=?",[old.id]);
   await exec('UPDATE counters SET quota_enabled=0 WHERE destination_id=?',[old.id]);
  }
  await connection.commit();
  return {destinations:snapshot.length,gates:snapshot.reduce((n,x)=>n+x.gates.length,0),added_destinations:addedDestinations,added_gates:addedCounters};
 }catch(e){await connection.rollback();throw e}
}
const LOCK='vista.tiket.catalog.v16';
const cooldown=5*60*1000;
export function registerTiketSync(app,{admin,db,rows,send=request}){
 let launching=false,job=null;
 const get=async()=>{const [s]=await rows('SELECT * FROM tiket_sync_settings WHERE id=1');if(!s)throw Error('Migrasi 017 belum dijalankan');return {...s,enabled:!!s.enabled,source_allowed:sourceAllowed(),running:s.status==='running'&&Date.now()-new Date(s.last_started).getTime()<30*60*1000}};
 async function start(manual,actor=null){
  if(launching||job)return {started:false,reason:'Sinkronisasi sedang berlangsung'};
  launching=true;let conn,locked=false,handedOff=false;
  try{
   if(!sourceAllowed())return {started:false,reason:'Aktifkan SOURCE_ENABLED dan izinkan domain Tiket Pendakian'};
   conn=await db.getConnection();
   const [[lock]]=await conn.execute('SELECT GET_LOCK(?,0) AS acquired',[LOCK]);
   if(!lock.acquired)return {started:false,reason:'Sinkronisasi sedang berlangsung'};
   locked=true;
   const [[s]]=await conn.execute('SELECT * FROM tiket_sync_settings WHERE id=1');
   if(!s)throw Error('Migrasi 017 belum dijalankan');
   const elapsed=Date.now()-new Date(s.last_started??0).getTime();
   if(!manual&&(!s.enabled||elapsed<s.interval_hours*3600000))return {started:false,reason:'Belum waktunya'};
   if(manual&&elapsed<cooldown&&s.status!=='running')return {started:false,reason:'Tunggu 5 menit sejak sinkronisasi terakhir'};
   await conn.execute("UPDATE tiket_sync_settings SET status='running',last_started=UTC_TIMESTAMP(),last_error=NULL WHERE id=1");
   if(actor)await conn.execute('INSERT INTO audit_logs(actor_id,action,target) VALUES (?,?,?)',[actor,'tiket.sync','catalog']);
   const work=async()=>{
    try{
     const result=await applyTiketCatalog(conn,await fetchTiketCatalog(send));
     await conn.execute("UPDATE tiket_sync_settings SET status='success',last_finished=UTC_TIMESTAMP(),last_success=UTC_TIMESTAMP(),last_result=?,last_error=NULL WHERE id=1",[JSON.stringify(result)]);
    }catch(e){
     app.log.warn({err:e},'Tiket catalog sync failed');
     await conn.execute("UPDATE tiket_sync_settings SET status='error',last_finished=UTC_TIMESTAMP(),last_error=? WHERE id=1",['Sinkronisasi gagal. Katalog lama dipertahankan.']).catch(()=>{});
    }finally{
     await conn.execute('SELECT RELEASE_LOCK(?)',[LOCK]).catch(()=>{});conn.release();job=null;
    }
   };
   handedOff=true;job=work();return {started:true};
  }finally{
   if(conn&&!handedOff){if(locked)await conn.execute('SELECT RELEASE_LOCK(?)',[LOCK]).catch(()=>{});conn.release()}
   launching=false;
  }
 }
 app.get('/api/v1/admin/tiket-sync',{preHandler:admin},get);
 app.patch('/api/v1/admin/tiket-sync',{preHandler:admin},async req=>{
  const cfg=syncSettings(req.body);
  if(cfg.enabled&&!sourceAllowed())throw invalid('Integrasi Tiket Pendakian belum diizinkan di server');
  await rows('UPDATE tiket_sync_settings SET enabled=?,interval_hours=? WHERE id=1',[cfg.enabled,cfg.interval_hours]);
  return get();
 });
 app.post('/api/v1/admin/tiket-sync/run',{preHandler:admin},async(req,reply)=>{
  const result=await start(true,req.account.id);
  if(!result.started)return reply.code(409).send({message:result.reason});
  return reply.code(202).send(result);
 });
 const timer=setInterval(()=>start(false).catch(e=>app.log.warn({err:e},'Tiket sync schedule failed')),60000);
 timer.unref();
 app.addHook('onClose',async()=>{clearInterval(timer);if(job)await job});
}

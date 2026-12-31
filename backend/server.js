import {registerWhatsApp} from './whatsapp.js';
import {updateAdminUser} from './admin-users.js';
import {registerTiketSync} from './tiket-sync.js';
import {moveDestination,unavailableCalendar} from './destination-order.js';
import {resolveCategoryArea} from './catalog.js';
import {publicCatalog} from './public-catalog.js';
import {profileFields,trialSetting,TRIAL_DAYS} from './profile.js';
import {registerLicenses} from './licenses.js';
import {ensurePaymentSchema} from './payment-schema.js';
import {configOf,probe,monthQuota,validateSourceConfig} from './adapter.js';
import Fastify from 'fastify';import jwt from '@fastify/jwt';import rate from '@fastify/rate-limit';import argon2 from 'argon2';import {createHash,randomBytes} from 'node:crypto';import {createClient} from 'redis';import {rows,db} from './db.js';
const app=Fastify({logger:{redact:['req.headers.authorization','req.headers.cookie','req.body.password','req.body.secret_key','res.headers["set-cookie"]']}});if((process.env.JWT_SECRET||'').length<32||process.env.JWT_SECRET.startsWith('CHANGE_'))throw Error('JWT_SECRET too short');await app.register(jwt,{secret:process.env.JWT_SECRET,sign:{algorithm:'HS256'},verify:{algorithms:['HS256']}});await app.register(rate,{max:60,timeWindow:'1 minute'});const redis=createClient({url:process.env.REDIS_URL});redis.on('error',e=>app.log.error(e));await redis.connect();const hash=s=>createHash('sha256').update(s).digest('hex');const fail=(code,message)=>Object.assign(new Error(message),{statusCode:code});
// Never cache authenticated API payloads, invoices, or session tokens in shared proxies.
app.addHook('onSend',async(req,reply,payload)=>{if(req.url.startsWith('/api/v1/'))reply.header('Cache-Control','private, no-store');return payload});
async function auth(req){let u;const token=req.headers.authorization?.replace(/^Bearer /,'');if(token?.startsWith('ts_')){[u]=await rows('SELECT * FROM users WHERE api_hash=? AND api_enabled=1',[hash(token)]);req.apiKey=true}else{await req.jwtVerify();[u]=await rows('SELECT * FROM users WHERE id=? AND session_version=?',[req.user.id,req.user.v]);}if(!u||u.suspended)throw fail(401,'Akses ditolak');req.account=u;if(req.apiKey){paid(req);if(!['/api/v1/destinations','/api/v1/destinations/:id/counters','/api/v1/quota'].includes(req.routeOptions.url))throw fail(403,'API key scope');}}
async function admin(req){await auth(req);if(req.apiKey||req.account.role!=='admin')throw fail(403,'Admin only');}
function paid(req){if(req.account.role!=='admin'&&(!req.account.expires_at||new Date(req.account.expires_at)<=new Date()))throw fail(403,'Lisensi tidak aktif');}
app.post('/api/v1/register',async req=>{const {name,email,password,phone}=req.body||{};if(typeof name!=='string'||!name.trim()||name.length>150||typeof email!=='string'||!email.includes('@')||email.length>254||typeof password!=='string'||password.length<12||password.length>128)throw fail(400,'Data tidak valid');const clean=profileFields({name,phone,owner:req.body?.owner});await rows("INSERT INTO users(name,email,password_hash,phone,owner,expires_at,trial_granted_at) SELECT ?,?,?,?,?,IF(enabled,DATE_ADD(UTC_TIMESTAMP(),INTERVAL ? DAY),NULL),IF(enabled,UTC_TIMESTAMP(),NULL) FROM (SELECT COALESCE((SELECT enabled FROM app_settings WHERE name='trial_enabled'),0) enabled) setting",[clean.name,email,await argon2.hash(password),clean.phone,clean.owner,TRIAL_DAYS]);return {ok:true};});
app.post('/api/v1/login',async req=>{const {email,password}=req.body||{};if(typeof email!=='string'||email.length>254||typeof password!=='string'||password.length>128)throw fail(401,'Login gagal');const [u]=await rows('SELECT * FROM users WHERE email=?',[email]);if(!u||u.suspended||!await argon2.verify(u.password_hash,password))throw fail(401,'Login gagal');return {token:app.jwt.sign({id:u.id,v:u.session_version},{expiresIn:'8h'}),role:u.role};});
app.get('/api/v1/me',{preHandler:auth},async req=>{const {id,name,owner,email,phone,role,expires_at,trial_granted_at}=req.account;return {id,name,owner,email,phone,role,expires_at,trial_granted_at};});
app.patch('/api/v1/me',{preHandler:auth},async req=>{const current=req.account;const p=profileFields({name:current.name,owner:current.owner,phone:current.phone,...req.body});await rows('UPDATE users SET name=?,owner=?,phone=? WHERE id=?',[p.name,p.owner,p.phone,current.id]);return {id:current.id,...p,email:current.email,role:current.role,expires_at:current.expires_at,trial_granted_at:current.trial_granted_at};});
async function getTrial(){const [setting]=await rows("SELECT enabled FROM app_settings WHERE name='trial_enabled'");return {enabled:!!setting?.enabled,days:TRIAL_DAYS}}
app.get('/api/v1/trial',getTrial);
app.get('/api/v1/admin/trial',{preHandler:admin},getTrial);
app.patch('/api/v1/admin/trial',{preHandler:admin},async req=>{const enabled=trialSetting(req.body);await rows("INSERT INTO app_settings(name,enabled) VALUES ('trial_enabled',?) ON DUPLICATE KEY UPDATE enabled=VALUES(enabled)",[enabled]);await audit(req,'trial.update',enabled?'on':'off');return {enabled,days:TRIAL_DAYS}});
app.post('/api/v1/key',{preHandler:auth},async req=>{paid(req);if(req.apiKey||!req.account.api_enabled)throw fail(403,'Login dan akses API diperlukan');const key='ts_'+randomBytes(32).toString('hex');await rows('UPDATE users SET api_hash=? WHERE id=?',[hash(key),req.account.id]);return {key};});
const {listDestinations,listRoutes,listCounters,lookupCounter,adminDestinations,adminCounters}=publicCatalog(rows);
app.get('/api/v1/destinations',{preHandler:auth},listDestinations);

app.get('/api/v1/destinations/:id/counters',{preHandler:auth},async req=>listCounters(req.params.id));
const inflight=new Map();
async function getQuota(counter,month){if(!/^[1-9]\d{0,9}$/.test(String(counter||''))||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month||''))throw fail(400,'month YYYY-MM');const [l]=await lookupCounter(counter||0);if(!l)throw fail(404,'Loket tidak tersedia');if(!l.quota_enabled)return unavailableCalendar(month,undefined,l.min_booking);const config=configOf(l.api_mode==='custom'?l.custom_config:l.category_config);if(config.adapter==='notice')return monthQuota(config,l,month);if(config.adapter==='tiket'&&l.source_status==='inactive'&&l.api_mode==='inherit')return {...unavailableCalendar(month,undefined,l.min_booking),source_note:'Destinasi nonaktif di sumber; belum ada konfirmasi kalender dibuka kembali'};if(process.env.SOURCE_ENABLED!=='true')throw fail(503,'Integrasi sumber belum diaktifkan');const key='ts:quota:'+hash(JSON.stringify([l.uid,l.slug,l.duration,l.min_booking,l.low_quota_threshold,month,config]));const cached=await redis.get(key);if(cached)return JSON.parse(cached);if(inflight.has(key))return inflight.get(key);if(inflight.size>=4)throw fail(429,'Server sedang sibuk');const job=(async()=>{let result;try{result=await monthQuota(config,l,month)}catch{throw fail(502,'Kalender sumber gagal')}if(!result.dates.some(d=>d.status==='error'))await redis.setEx(key,Math.max(30,Math.min(300,Number(config.ttl)||120)),JSON.stringify(result));return result})();inflight.set(key,job);try{return await job}finally{inflight.delete(key)}}
app.get('/api/v1/quota',{preHandler:auth},async req=>{paid(req);return getQuota(req.query.counter,req.query.month)});
app.get('/api/v1/admin/users',{preHandler:admin},async()=>rows('SELECT id,name,owner,email,phone,role,suspended,expires_at,trial_granted_at,api_enabled FROM users'));
app.patch('/api/v1/admin/users/:id',{preHandler:admin},async req=>updateAdminUser(db,req.account.id,req.params.id,req.body,password=>argon2.hash(password)));
const catalog={categories:['name','config','active'],areas:['name','category_id','active'],destinations:['name','area_id','alias','slug','api_mode','config','active'],counters:['name','destination_id','uid','duration','min_booking','low_quota_threshold','quota_enabled','active']};
function table(req){const t=req.params.table;if(!Object.hasOwn(catalog,t))throw fail(404,'Katalog tidak ditemukan');return t}
function fields(req,t){const b=req.body||{},ks=catalog[t].filter(k=>Object.hasOwn(b,k));if(!ks.length)throw fail(400,'Data kosong');if(Object.hasOwn(b,'name')&&(!String(b.name).trim()||String(b.name).length>150))throw fail(400,'Nama tidak valid');if(Object.hasOwn(b,'duration')&&(!Number.isInteger(b.duration)||b.duration<1||b.duration>30))throw fail(400,'Durasi 1–30 hari');for(const k of ['min_booking','low_quota_threshold'])if(Object.hasOwn(b,k)&&(!Number.isSafeInteger(b[k])||b[k]<(k==='min_booking'?1:0)||b[k]>100000))throw fail(400,'Batas kuota tidak valid');if(Object.hasOwn(b,'active')&&typeof b.active!=='boolean')throw fail(400,'Status aktif harus boolean');if(Object.hasOwn(b,'quota_enabled')&&typeof b.quota_enabled!=='boolean')throw fail(400,'Status kuota tidak valid');if(b.config!=null){try{validateSourceConfig(b.config)}catch(e){throw fail(400,e.message)}}return [ks,ks.map(k=>k==='config'&&b[k]!=null?JSON.stringify(b[k]):b[k])]}
async function audit(req,action,target){await rows('INSERT INTO audit_logs(actor_id,action,target) VALUES (?,?,?)',[req.account.id,action,target])}
async function destinationArea(req,t){
  if(t!=='destinations'||!Object.hasOwn(req.body||{},'category_id'))return;
  req.body.area_id=await resolveCategoryArea(rows,req.body.category_id,req.params.id);
}
app.post('/api/v1/admin/destination-order',{preHandler:admin},async req=>{
 const {id,position}=req.body||{};const connection=await db.getConnection();
 try{
  await connection.beginTransaction();
  const [items]=await connection.execute('SELECT id FROM destinations ORDER BY sort_order,id FOR UPDATE');
  const order=moveDestination(items.map(x=>x.id),id,position);
  for(const [index,destinationId] of order.entries())await connection.execute('UPDATE destinations SET sort_order=? WHERE id=?',[index+1,destinationId]);
  await connection.execute('INSERT INTO audit_logs(actor_id,action,target) VALUES (?,?,?)',[req.account.id,'destination.reorder',String(id)+':'+position]);
  await connection.commit();return {ok:true,order};
 }catch(e){await connection.rollback();throw e}finally{connection.release()}
});
app.get('/api/v1/admin/catalog/:table',{preHandler:admin},async req=>{const t=table(req);return t==='destinations'?adminDestinations():t==='counters'?adminCounters():rows('SELECT * FROM '+t+' ORDER BY id')});
app.post('/api/v1/admin/catalog/:table',{preHandler:admin},async req=>{const t=table(req);await destinationArea(req,t);const [ks,vs]=fields(req,t);const r=await rows('INSERT INTO '+t+' ('+ks.join(',')+') VALUES ('+ks.map(()=>'?').join(',')+')',vs);await audit(req,'catalog.create',t+':'+r.insertId);return {id:r.insertId}});
app.patch('/api/v1/admin/catalog/:table/:id',{preHandler:admin},async req=>{const t=table(req);await destinationArea(req,t);const [ks,vs]=fields(req,t);await rows('UPDATE '+t+' SET '+ks.map(k=>k+'=?').join(',')+' WHERE id=?',[...vs,req.params.id]);await audit(req,'catalog.update',t+':'+req.params.id);return {ok:true}});
app.delete('/api/v1/admin/catalog/:table/:id',{preHandler:admin},async req=>{const t=table(req);try{if(t==='categories'){const c=await db.getConnection();try{await c.beginTransaction();await c.execute('SELECT id FROM categories WHERE id=? FOR UPDATE',[req.params.id]);const [[child]]=await c.execute('SELECT COUNT(*) n FROM destinations d JOIN areas a ON a.id=d.area_id WHERE a.category_id=?',[req.params.id]);if(child.n)throw fail(409,'Kawasan masih memiliki destinasi');await c.execute('DELETE FROM areas WHERE category_id=?',[req.params.id]);await c.execute('DELETE FROM categories WHERE id=?',[req.params.id]);await c.commit()}catch(e){await c.rollback();throw e}finally{c.release()}}else await rows('DELETE FROM '+t+' WHERE id=?',[req.params.id])}catch(e){if(e.code==='ER_ROW_IS_REFERENCED_2')throw fail(409,'Masih memiliki data anak');throw e}await audit(req,'catalog.delete',t+':'+req.params.id);return {ok:true}});
app.get('/api/v1/admin/source-info',{preHandler:admin},async()=>({enabled:process.env.SOURCE_ENABLED==='true',hosts:(process.env.SOURCE_HOSTS||'').split(',').map(x=>x.trim()).filter(Boolean)}));
app.post('/api/v1/admin/source-test',{preHandler:admin},async req=>{const {config,slug,uid,start,end}=req.body||{};if(!/^\d{4}-\d{2}-\d{2}$/.test(start||'')||!/^\d{4}-\d{2}-\d{2}$/.test(end||''))throw fail(400,'Parameter tidak valid');const a=new Date(start+'T00:00:00Z'),b=new Date(end+'T00:00:00Z');if(!Number.isFinite(+a)||!Number.isFinite(+b)||a.toISOString().slice(0,10)!==start||b.toISOString().slice(0,10)!==end||b<a||b-a>29*86400000)throw fail(400,'Rentang tanggal tidak valid');let cfg;try{cfg=validateSourceConfig(config)}catch(e){throw fail(400,e.message)}if(cfg.adapter==='ayo'&&!uid)throw fail(400,'UID loket wajib untuk Ayo Taman Nasional');const t=performance.now();try{return {result:await probe(cfg,{slug,uid,start,end}),elapsed_ms:Math.round(performance.now()-t)}}catch(e){throw fail(502,e.message)}});
registerWhatsApp(app,{auth,admin,rows,redis,listDestinations,listRoutes,getQuota,paid});
try{const added=await ensurePaymentSchema(rows);if(added)app.log.info({added},'Payment schema updated')}catch(e){app.log.warn({code:e.code},'Payment schema migration required; apply migrations 024 and 025 as database admin')}
await app.register(async function paymentRoutes(scope){
  scope.setErrorHandler((error,req,reply)=>{
    if(error.code==='ER_BAD_FIELD_ERROR'||error.code==='ER_NO_SUCH_TABLE'){
      req.log.warn({code:error.code},'Payment schema incomplete');
      return reply.code(503).send({message:'Database pembayaran belum diperbarui. Admin perlu menjalankan migrasi 024 dan 025.'});
    }
    return reply.send(error);
  });
  registerLicenses(scope,{auth,admin});
});
registerTiketSync(app,{admin,db,rows});
app.get('/health',async()=>({ok:true}));
await app.listen({host:'127.0.0.1',port:Number(process.env.PORT)||3118});

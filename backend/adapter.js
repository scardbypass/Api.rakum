import {Worker} from 'node:worker_threads';
import {sourceDispatcher,isDomain} from './source-network.js';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
export const ayo={base:'https://api.ayoketamannasional.kehutanan.go.id',calendar:'/transaksi/booking/loket?slug={slug}',quota:'/transaksi/loket/list',method:'POST',payload:{loket:'{uid}',tglStart:'{start}',tglEnd:'{end}'},quotaPath:'data.0.sisa_kuota',successPath:'success',ttl:120};
export const tiket={adapter:'tiket',base:'https://api.tiketpendakian.com',quota:'/api/cart/ticket/show-quota',method:'POST',payload:{mountain_id:'{slug}',mountain_gate_id:'{uid}'},ttl:300};
export const bimawari={adapter:'bimawari',base:'https://visit.bimawari.com',quota:'/api/public.php?action=kuota',status:'/api/public.php?action=status',method:'GET',ttl:300};
export function configOf(raw){const c=typeof raw==='string'?JSON.parse(raw):raw;if(!c||!['ayo','tiket','bimawari','custom','html','notice'].includes(c.adapter))throw Error('Adapter tidak didukung');return c.adapter==='ayo'&&c.uid_only===true?{...ayo,adapter:'ayo',uid_only:true,calendar:null,ttl:c.ttl??300}:c.adapter==='ayo'?{...ayo,...c}:c.adapter==='tiket'?{...tiket,ttl:c.ttl??300}:c.adapter==='bimawari'?{...bimawari,ttl:c.ttl??300}:c}
export function at(o,path){return String(path||'').split('.').reduce((v,k)=>v!=null&&Object.hasOwn(v,k)?v[k]:undefined,o)}
function template(v,p,encode=false){if(typeof v==='string')return v.replace(/\{(slug|uid|start|end)\}/g,(_,k)=>encode?encodeURIComponent(p[k]??''):String(p[k]??''));if(Array.isArray(v))return v.map(x=>template(x,p));if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,template(x,p)]));return v}
let queue=Promise.resolve();
export async function request(c,path,p,method='GET',payload){if(process.env.SOURCE_ENABLED!=='true')throw Error('Sumber belum diaktifkan');const base=new URL(c.base),url=new URL(template(path,p,true),base);if(url.protocol!=='https:'||!isDomain(url.hostname)||url.origin!==base.origin||url.username||url.password||url.port||!(process.env.SOURCE_HOSTS||'').split(',').map(x=>x.trim()).includes(url.hostname))throw Error('Domain tidak diizinkan');if(!['GET','POST'].includes(method))throw Error('Method tidak didukung');const job=queue.then(async()=>{try{const r=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:method==='POST'?JSON.stringify(template(payload||{},p)):undefined,redirect:'error',dispatcher:sourceDispatcher,signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Upstream HTTP '+r.status);const text=await boundedText(r);return c.adapter==='html'?text:JSON.parse(text)}finally{await pause(350)}});queue=job.catch(()=>{});return job}
async function boundedText(response){
  const limit=2*1024*1024;
  const declared=Number(response.headers.get('content-length')||0);
  if(declared>limit)throw Error('Respons sumber terlalu besar');
  const reader=response.body?.getReader();if(!reader)throw Error('Respons sumber kosong');
  const chunks=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error('Respons sumber terlalu besar');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
  return Buffer.concat(chunks).toString('utf8');
}
// Isolate untrusted HTML parsing from API and WhatsApp event loops.
let activeHtmlWorkers=0;
export async function htmlQuota(c,html){
  if(typeof html!=='string'||Buffer.byteLength(html)>2*1024*1024||typeof c.selector!=='string'||!c.selector.trim()||c.selector.length>200)throw Error('Mapping HTML tidak valid');
  if(c.attribute&&!/^[a-zA-Z][a-zA-Z0-9:_-]{0,60}$/.test(c.attribute))throw Error('Nama atribut tidak valid');
  if(activeHtmlWorkers>=2)throw Error('Parser HTML sedang sibuk');
  activeHtmlWorkers++;
  let worker,timer;
  try{
    worker=new Worker(new URL('./html-quota-worker.js',import.meta.url),{workerData:{html,selector:c.selector,attribute:c.attribute},resourceLimits:{maxOldGenerationSizeMb:64,maxYoungGenerationSizeMb:16,stackSizeMb:4}});
    return await new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(Error('Parser HTML timeout')),3000);
      worker.once('message',r=>r.error?reject(Error(r.error)):resolve(r.quota));
      worker.once('error',()=>reject(Error('Parser HTML gagal')));
      worker.once('exit',()=>reject(Error('Parser HTML berhenti')));
    });
  }finally{clearTimeout(timer);if(worker)await worker.terminate().catch(()=>{});activeHtmlWorkers--}
}
export function validateSourceConfig(raw){
  const c=configOf(raw);
  if(c.adapter==='notice')return validateNotice(c);
  let url;try{url=new URL(c.base)}catch{throw Error('Base URL wajib diisi')}
  if(url.protocol!=='https:'||!isDomain(url.hostname)||url.username||url.password||url.port||url.pathname!=='/'||url.search||url.hash)throw Error('Base URL harus origin HTTPS tanpa path atau kredensial');
  if(typeof c.quota!=='string'||!c.quota.startsWith('/')||c.quota.startsWith('//')||c.quota.length>1500)throw Error('Endpoint harus dimulai dengan /');
  if(c.calendar&&(typeof c.calendar!=='string'||!c.calendar.startsWith('/')||c.calendar.startsWith('//')))throw Error('Path kalender tidak valid');
  if(!['GET','POST'].includes(c.method||'POST')||(c.adapter==='html'&&c.method!=='GET'))throw Error('Metode sumber tidak didukung');
  if(c.ttl!==undefined&&(!Number.isInteger(c.ttl)||c.ttl<30||c.ttl>300))throw Error('Cache harus 30–300 detik');
  if(c.adapter==='html'&&(typeof c.selector!=='string'||!c.selector.trim()||c.selector.length>200))throw Error('CSS selector wajib diisi');
  if(!['html','tiket','bimawari'].includes(c.adapter)&&(typeof c.quotaPath!=='string'||!c.quotaPath.trim()))throw Error('Path kuota JSON wajib diisi');
  return c;
}
// Tiket Pendakian exposes one date-indexed response, not a range booking check.
export async function tiketDates(c,p,send=request){
  const isUuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v);
  if(!isUuid(p.slug)||!isUuid(p.uid))throw Error('Mountain ID dan Gate ID wajib berupa UUID');
  const r=await send(c,c.quota,p,'POST',c.payload);
  if(r?.message!=='Success'||!Array.isArray(r.data))throw Error('Respons kalender Tiket Pendakian tidak valid');
  const dates=new Map();
  for(const row of r.data){
    const date=row?.date,quota=row?.kuota,parsed=new Date(date+'T00:00:00Z');
    if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(+parsed)||parsed.toISOString().slice(0,10)!==date||!Number.isSafeInteger(quota)||quota<0||dates.has(date))throw Error('Data tanggal/kuota Tiket Pendakian tidak valid');
    dates.set(date,quota);
  }
  return dates;
}
function dailyQuota(dates,start){const quota=dates.get(start);return quota===undefined?{status:'unknown',quota:null}:{status:quota===0?'full':'available',quota}}
// The public feed covers a single trail. Missing dates are not confirmed slots.
const jakartaToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date());
const isDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
// Official announcements only; never contact an upstream or infer availability.
function validateNotice(c){
  let url;try{url=new URL(c.source_url)}catch{throw Error('URL informasi resmi wajib diisi')}
  if(url.protocol!=='https:'||!isDomain(url.hostname)||url.username||url.password||url.port||url.href.length>1000)throw Error('URL informasi harus HTTPS tanpa kredensial');
  if(typeof c.note!=='string'||!c.note.trim()||c.note.length>500)throw Error('Catatan sumber wajib diisi (maksimal 500 karakter)');
  const a=c.closed_from||'',b=c.closed_until||'';
  if((a||b)&&(!isDate(a)||!isDate(b)||a>b))throw Error('Periode penutupan tidak valid');
  if(!isDate(c.verified_on))throw Error('Tanggal verifikasi wajib diisi');
  return {adapter:'notice',source_url:url.href,note:c.note.trim(),verified_on:c.verified_on,closed_from:a,closed_until:b};
}
function noticeDay(c,start,today){
  if(start<today)return {status:'past',quota:null};
  return {status:c.closed_from&&start>=c.closed_from&&start<=c.closed_until?'closed':'unknown',quota:null};
}
export function noticeCalendar(raw,l,month,today=jakartaToday()){
  const c=validateNotice(raw),[y,m]=month.split('-').map(Number),dates=[];
  for(let n=1;n<=new Date(Date.UTC(y,m,0)).getUTCDate();n++){
    const start=new Date(Date.UTC(y,m-1,n)).toISOString().slice(0,10);
    const {status,quota}=noticeDay(c,start,today);
    dates.push({start,end:start,...bookingStatus(status,quota,l)});
  }
  return {month,dates,quota_basis:'departure_date',source_mode:'notice',source_note:c.note,source_url:c.source_url,source_verified_on:c.verified_on,checked_at:null};
}
export async function bimawariDates(c,send=request){
  const state=await send(c,c.status,{},'GET');
  const status=state?.data?.STATUS_JALUR;
  if(state?.status!=='success'||!['BUKA','TUTUP'].includes(status))throw Error('Status jalur Bimawari tidak valid');
  const r=await send(c,c.quota,{},'GET');
  if(r?.status!=='success'||!Array.isArray(r.data))throw Error('Kalender Bimawari tidak valid');
  const dates=new Map();
  for(const row of r.data){
    const d=row?.tanggal,q=row?.sisa,total=row?.kuota_total;
    if(!isDate(d)||!Number.isSafeInteger(q)||!Number.isSafeInteger(total)||q<0||total<q||!['BUKA','TUTUP'].includes(row.status)||dates.has(d))throw Error('Tanggal/kuota Bimawari tidak valid');
    dates.set(d,row.status==='TUTUP'?{status:'closed',quota:null}:{status:q===0?'full':'available',quota:q});
  }
  return {status,dates};
}
function bimawariDay(feed,start,today){
  if(start<today)return {status:'past',quota:null};
  const max=new Date(Date.parse(today+'T00:00:00Z')+30*86400000).toISOString().slice(0,10);
  if(start>max)return {status:'unknown',quota:null};
  const day=feed.dates.get(start);
  if(day?.status==='closed'||(feed.status==='TUTUP'&&start===today))return {status:'closed',quota:null};
  if(feed.status==='TUTUP')return {status:'unknown',quota:null};
  return day??{status:'unknown',quota:null};
}
export async function probe(c,p,send=request){
  if(c.adapter==='notice')return noticeDay(validateNotice(c),p.start,jakartaToday());
  if(c.adapter==='bimawari')return bimawariDay(await bimawariDates(c,send),p.start,jakartaToday());
  if(c.adapter==='tiket')return dailyQuota(await tiketDates(c,p,send),p.start);
if(c.adapter==='ayo'&&c.uid_only===true&&!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(p.uid||''))throw Error('UID loket tidak valid');
const r=await send(c,c.quota,p,c.adapter==='html'?'GET':c.method||'POST',c.payload);if(c.adapter!=='html'&&c.successPath&&at(r,c.successPath)!==true)throw Error('Sumber gagal');const q=c.adapter==='html'?await htmlQuota(c,r):at(r,c.quotaPath);if(!Number.isSafeInteger(q)||q<0)throw Error('Mapping kuota tidak valid');return {status:q===0?'full':'available',quota:q}}
export async function monthQuota(c,l,month,send=request,today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date())){if(c.adapter==='notice')return noticeCalendar(c,l,month,today);if(c.adapter==='bimawari'){
  const feed=await bimawariDates(c,send),[y,m]=month.split('-').map(Number),dates=[];
  for(let n=1;n<=new Date(Date.UTC(y,m,0)).getUTCDate();n++){
    const start=new Date(Date.UTC(y,m-1,n)).toISOString().slice(0,10);
    const {status,quota}=bimawariDay(feed,start,today);
    dates.push({start,end:start,...bookingStatus(status,quota,l)});
  }
  return {month,dates,quota_basis:'departure_date',source_note:feed.status==='TUTUP'?'Jalur sedang ditutup; tanggal mendatang belum tentu ditutup.':'Hanya tanggal dengan kuota terkonfirmasi; kalender sumber maksimal 30 hari ke depan.',checked_at:new Date().toISOString()};
}if(c.adapter==='tiket'){
  const feed=await tiketDates(c,{slug:l.slug,uid:l.uid},send),[y,m]=month.split('-').map(Number),dates=[];
  for(let n=1;n<=new Date(Date.UTC(y,m,0)).getUTCDate();n++){
    const start=new Date(Date.UTC(y,m-1,n)).toISOString().slice(0,10);
    const {status,quota}=start<today?{status:'past',quota:null}:dailyQuota(feed,start);
    dates.push({start,end:start,...bookingStatus(status,quota,l)});
  }
  return {month,dates,quota_basis:'departure_date',checked_at:new Date().toISOString()};
}let events=new Map(),max='';if(c.calendar&&c.adapter==='ayo'){const r=await send(c,c.calendar,{slug:l.slug});if(c.adapter==='ayo'){if(!r.success||!Array.isArray(r.data?.dateEvents))throw Error('Kalender tidak valid');events=new Map(r.data.dateEvents.map(x=>[x.date,x.events?.map(e=>e.type)||[]]));if(r.data.maxDate){const dt=new Date(r.data.maxDate);if(!isNaN(dt))max=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(dt)}}}const [y,m]=month.split('-').map(Number),dates=[];for(let n=1;n<=new Date(Date.UTC(y,m,0)).getUTCDate();n++){const start=new Date(Date.UTC(y,m-1,n)).toISOString().slice(0,10),end=new Date(Date.UTC(y,m-1,n+l.duration-1)).toISOString().slice(0,10);let status='error',quota=null;if(start<today)status='past';else if(max&&end>max)status='closed';else if(events.get(start)?.includes('closed'))status='closed';else if(events.get(start)?.includes('full')){status='full';quota=0}else{try{({status,quota}=await probe(c,{slug:l.slug,uid:l.uid,start,end},send))}catch{}}dates.push({start,end,...bookingStatus(status,quota,l)})}return {month,dates,...(c.uid_only===true&&c.adapter==='ayo'?{source_mode:'uid_only',source_note:'Kuota berdasarkan UID loket dan rentang tanggal. Kalender resmi penutupan belum dipetakan; nol slot tidak membuktikan jalur tutup.'}:{}),checked_at:new Date().toISOString()}}

export function bookingStatus(status,quota,l={}){const min_booking=Number(l.min_booking??1),low=Number(l.low_quota_threshold??20);if(status==='available'&&quota<min_booking)status='full';else if(status==='available'&&quota<=low)status='limited';return {status,quota,min_booking,bookable:status==='available'||status==='limited'}}

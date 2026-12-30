import {sourceDispatcher,isDomain} from './source-network.js';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
export const ayo={base:'https://api.ayoketamannasional.kehutanan.go.id',calendar:'/transaksi/booking/loket?slug={slug}',quota:'/transaksi/loket/list',method:'POST',payload:{loket:'{uid}',tglStart:'{start}',tglEnd:'{end}'},quotaPath:'data.0.sisa_kuota',successPath:'success',ttl:120};
export function configOf(raw){const c=typeof raw==='string'?JSON.parse(raw):raw;if(!c||!['ayo','custom','html'].includes(c.adapter))throw Error('Adapter tidak didukung');return c.adapter==='ayo'?{...ayo,...c}:c}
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
export async function htmlQuota(c,html){
  if(typeof html!=='string'||Buffer.byteLength(html)>2*1024*1024||typeof c.selector!=='string'||!c.selector.trim()||c.selector.length>200)throw Error('Mapping HTML tidak valid');
  const {load}=await import('cheerio');
  const $=load(html),nodes=$(c.selector);
  if(nodes.length!==1)throw Error('Selector harus cocok dengan tepat satu elemen');
  if(c.attribute&&!/^[a-zA-Z][a-zA-Z0-9:_-]{0,60}$/.test(c.attribute))throw Error('Nama atribut tidak valid');
  const raw=(c.attribute?nodes.attr(c.attribute):nodes.text())?.trim();
  if(!/^\d+$/.test(raw||''))throw Error('Elemen kuota harus berisi angka bulat');
  return Number(raw);
}
export function validateSourceConfig(raw){
  const c=configOf(raw);
  let url;try{url=new URL(c.base)}catch{throw Error('Base URL wajib diisi')}
  if(url.protocol!=='https:'||!isDomain(url.hostname)||url.username||url.password||url.port||url.pathname!=='/'||url.search||url.hash)throw Error('Base URL harus origin HTTPS tanpa path atau kredensial');
  if(typeof c.quota!=='string'||!c.quota.startsWith('/')||c.quota.startsWith('//')||c.quota.length>1500)throw Error('Endpoint harus dimulai dengan /');
  if(c.calendar&&(typeof c.calendar!=='string'||!c.calendar.startsWith('/')||c.calendar.startsWith('//')))throw Error('Path kalender tidak valid');
  if(!['GET','POST'].includes(c.method||'POST')||(c.adapter==='html'&&c.method!=='GET'))throw Error('Metode sumber tidak didukung');
  if(c.ttl!==undefined&&(!Number.isInteger(c.ttl)||c.ttl<30||c.ttl>300))throw Error('Cache harus 30–300 detik');
  if(c.adapter==='html'&&(typeof c.selector!=='string'||!c.selector.trim()||c.selector.length>200))throw Error('CSS selector wajib diisi');
  if(c.adapter!=='html'&&(typeof c.quotaPath!=='string'||!c.quotaPath.trim()))throw Error('Path kuota JSON wajib diisi');
  return c;
}
export async function probe(c,p,send=request){const r=await send(c,c.quota,p,c.adapter==='html'?'GET':c.method||'POST',c.payload);if(c.adapter!=='html'&&c.successPath&&at(r,c.successPath)!==true)throw Error('Sumber gagal');const q=c.adapter==='html'?await htmlQuota(c,r):at(r,c.quotaPath);if(!Number.isSafeInteger(q)||q<0)throw Error('Mapping kuota tidak valid');return {status:q===0?'full':'available',quota:q}}
export async function monthQuota(c,l,month,send=request,today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date())){let events=new Map(),max='';if(c.calendar&&c.adapter==='ayo'){const r=await send(c,c.calendar,{slug:l.slug});if(c.adapter==='ayo'){if(!r.success||!Array.isArray(r.data?.dateEvents))throw Error('Kalender tidak valid');events=new Map(r.data.dateEvents.map(x=>[x.date,x.events?.map(e=>e.type)||[]]));if(r.data.maxDate){const dt=new Date(r.data.maxDate);if(!isNaN(dt))max=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(dt)}}}const [y,m]=month.split('-').map(Number),dates=[];for(let n=1;n<=new Date(Date.UTC(y,m,0)).getUTCDate();n++){const start=new Date(Date.UTC(y,m-1,n)).toISOString().slice(0,10),end=new Date(Date.UTC(y,m-1,n+l.duration-1)).toISOString().slice(0,10);let status='error',quota=null;if(start<today)status='past';else if(max&&end>max)status='closed';else if(events.get(start)?.includes('closed'))status='closed';else if(events.get(start)?.includes('full')){status='full';quota=0}else{try{({status,quota}=await probe(c,{slug:l.slug,uid:l.uid,start,end},send))}catch{}}dates.push({start,end,...bookingStatus(status,quota,l)})}return {month,dates,checked_at:new Date().toISOString()}}

export function bookingStatus(status,quota,l={}){const min_booking=Number(l.min_booking??1),low=Number(l.low_quota_threshold??20);if(status==='available'&&quota<min_booking)status='full';else if(status==='available'&&quota<=low)status='limited';return {status,quota,min_booking,bookable:status==='available'||status==='limited'}}

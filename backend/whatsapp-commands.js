export const normalize=s=>String(s||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/g,' ');
export function monthFor(month,now=new Date()){
 const [y,m]=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit'}).formatToParts(now).filter(p=>['year','month'].includes(p.type)).sort((a,b)=>a.type==='year'?-1:1).map(p=>Number(p.value));
 const n=month||m;return `${y+(n<m?1:0)}-${String(n).padStart(2,'0')}`;
}
const names=d=>[d.name,d.alias,...(/semeru|ranu kumbolo|rakum/i.test(d.name+' '+d.alias)?['rakum','ranu kumbolo']:[])].filter(Boolean).map(normalize);
const routeNames=r=>[r.name,...(/bremi/i.test(r.name)?['brami','bremi']:[]),r.destination_name+' '+r.name].map(normalize);
export function resolveCommand(text,destinations,routes,context,now){
 const query=normalize(text);let term=query,month=monthFor(null,now);
 if(query==='menu'||query==='help'||query==='start')return {kind:'menu'};
 const match=t=>{
  const ds=destinations.filter(d=>names(d).includes(t));
  if(ds.length)return {ds};
  let rs=routes.filter(r=>routeNames(r).includes(t));
  if(context&&rs.some(r=>String(r.destination_id)===String(context.id)))rs=rs.filter(r=>String(r.destination_id)===String(context.id));
  return {rs};
 };
 let found=match(term);
 if(!found.ds?.length&&!found.rs?.length){
  const suffix=term.match(/^(.+) (1[0-2]|[1-9])$/);
  if(suffix){term=suffix[1];month=monthFor(Number(suffix[2]),now);found=match(term)}
 }
 if(!found.ds?.length&&!found.rs?.length&&/^\d+$/.test(term)){
  const d=destinations[Number(term)-1];if(d)found={ds:[d]};
 }
 if(found.ds?.length===1){
  const d=found.ds[0],rs=routes.filter(r=>String(r.destination_id)===String(d.id));
  if(rs.length===1)return {kind:'quota',route:rs[0],month};
  return {kind:'routes',destination:d,routes:rs,month};
 }
 if(found.rs?.length===1)return {kind:'quota',route:found.rs[0],month:term===query&&context&&String(context.id)===String(found.rs[0].destination_id)?context.month:month};
 if(found.ds?.length>1||found.rs?.length>1)return {kind:'ambiguous',choices:found.ds?.map(d=>d.name)||found.rs.map(r=>r.destination_name+' '+r.name)};
 return {kind:'unknown'};
}
const datestr=d=>d.slice(8,10)+'/'+d.slice(5,7);
export function formatCalendar(route,month,data){
 const label=new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'));
 const lines=data.dates.map(d=>{
  const date=d.start===d.end?datestr(d.start):datestr(d.start)+' – '+datestr(d.end);
  const min=Number(route.min_booking)||1;
  const status=['available','limited'].includes(d.status)?(Number.isSafeInteger(d.quota)&&d.quota>=min?d.quota+' pax':Number.isSafeInteger(d.quota)?'FULL':'—'):({full:'FULL',closed:'TUTUP',past:'Lewat',unknown:'—',error:'Gagal cek'}[d.status]||'—');
  return date+'  ·  '+status;
 });
 return ['*VISTA API — KALENDER*','*'+route.destination_name+'*',route.name+' • '+label,'',...lines,'','— = belum ada data','Ketik menu untuk destinasi lain.'].join('\n');
}

// Render a personalized calendar locally. Only upstream quota data is cached;
// never reuse a rendered image between different OT accounts.
const DAY_NAMES=['Sen','Sel','Rab','Kam','Jum','Sab','Min'];
const MONTHS=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const STYLES={
 available:{label:'Tersedia',ink:'#10704f',bg:'#d9f4e8'},
 limited:{label:'Terbatas',ink:'#9b600e',bg:'#fff0ce'},
 full:{label:'Penuh',ink:'#ba354f',bg:'#ffe4e8'},
 closed:{label:'Tutup',ink:'#64748b',bg:'#e3e9f1'},
 past:{label:'Lewat',ink:'#8794a5',bg:'#edf1f6'},
 unknown:{label:'Belum ada data',ink:'#6b7b91',bg:'#e8eef5'},
 error:{label:'Gagal cek',ink:'#955c1d',bg:'#ffeddb'}
};
const clean=value=>String(value??'').replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/g,' ').trim().slice(0,150);
const dayLabel=d=>String(Number(d.slice(8,10))).padStart(2,'0');
function classify(d,min){
 if(!d)return 'unknown';
 if(['available','limited'].includes(d.status)){
  if(!Number.isSafeInteger(d.quota)||d.quota<0)return 'unknown';
  if(d.quota<min)return 'full';
  return d.status;
 }
 return Object.hasOwn(STYLES,d.status)?d.status:'unknown';
}
export function calendarModel(route,month,data,otName){
 if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))throw Error('Bulan tidak valid');
 const [year,m]=month.split('-').map(Number),first=new Date(Date.UTC(year,m-1,1)),days=new Date(Date.UTC(year,m,0)).getUTCDate();
 const startOffset=(first.getUTCDay()+6)%7;
 const byDay=new Map((Array.isArray(data?.dates)?data.dates:[]).filter(d=>typeof d?.start==='string'&&d.start.startsWith(month+'-')).map(d=>[d.start,d]));
 const min=Math.max(1,Number(route.min_booking)||1),counts=Object.fromEntries(Object.keys(STYLES).map(k=>[k,0]));
 const cells=Array.from({length:days},(_,i)=>{
  const start=month+'-'+String(i+1).padStart(2,'0'),d=byDay.get(start),status=classify(d,min);
  const end=typeof d?.end==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(d.end)?d.end:start;
  counts[status]++;
  return {day:i+1,start,end,status,quota:['available','limited'].includes(status)?d.quota:null,slot:(startOffset+i)};
 });
 const ranges=cells.filter(c=>c.end!==c.start);
 const duration=ranges.length?Math.round((Date.parse(ranges[0].end)-Date.parse(ranges[0].start))/86400000)+1:1;
 return {month,label:new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'}).format(first),destination:clean(route.destination_name)||'Destinasi',route:clean(route.name)||'Loket',ot:clean(otName)||'Vista Member',startOffset,rows:Math.ceil((startOffset+days)/7),cells,counts,duration,min};
}
export function calendarCaption(model){
 const {counts:c}=model;
 const rows=model.cells.map(cell=>{
  const start=dayLabel(cell.start);
  const end=cell.end!==cell.start?dayLabel(cell.end)+(cell.end.slice(0,7)!==model.month?' '+(MONTHS[Number(cell.end.slice(5,7))-1]||''):''):null;
  const date=end?start+'–'+end:start;
  const slot=cell.quota!==null?cell.quota+' pax':({full:'FULL',closed:'TUTUP',past:'LEWAT',unknown:'—',error:'GAGAL CEK'}[cell.status]||'—');
  return date+'  ·  '+slot;
 });
 return ['*'+model.destination+'* · '+model.label,
 model.route+' · '+(c.available+c.limited)+' tanggal tersedia',
 '',...rows,'','— = belum ada data','Ketik menu untuk destinasi lain.'].join('\n');
}
function fit(ctx,str,maxWidth,initial,min,weight=600){
 let size=initial;const font=()=>ctx.font=weight+' '+size+'px sans-serif';font();
 while(size>min&&ctx.measureText(str).width>maxWidth){size-=2;font()}
 if(ctx.measureText(str).width>maxWidth){
  const chars=Array.from(str);while(chars.length>1&&ctx.measureText(chars.join('')+'…').width>maxWidth)chars.pop();return chars.join('')+'…';
 }
 return str;
}
function rounded(ctx,x,y,w,h,r,fill){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill()}
function drawText(ctx,text,x,y,size,ink='#15273e',weight=500,align='left'){ctx.textAlign=align;ctx.textBaseline='middle';ctx.font=weight+' '+size+'px sans-serif';ctx.fillStyle=ink;ctx.fillText(text,x,y)}
export async function renderCalendarPNG(model){
 const {createCanvas}=await import('@napi-rs/canvas');
 const W=1120,M=44,CW=138,G=11,CH=112,TOP=323,FOOT=TOP+model.rows*(CH+G),H=FOOT+185;
 const canvas=createCanvas(W,H),ctx=canvas.getContext('2d');
 const gradient=ctx.createLinearGradient(0,0,W,H);gradient.addColorStop(0,'#dbeafe');gradient.addColorStop(.47,'#f6f9ff');gradient.addColorStop(1,'#e8f0ff');ctx.fillStyle=gradient;ctx.fillRect(0,0,W,H);
 // Branded header.
 const brand=ctx.createLinearGradient(44,40,104,100);brand.addColorStop(0,'#21b5ff');brand.addColorStop(1,'#1750e9');rounded(ctx,M,34,58,58,19,brand);
 ctx.beginPath();ctx.moveTo(58,55);ctx.lineTo(72,70);ctx.lineTo(89,48);ctx.strokeStyle='#ffffff';ctx.lineWidth=7;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();
 drawText(ctx,'Vista',118,62,38,'#142d50',750);drawText(ctx,'API',220,64,24,'#2875d9',750);
 drawText(ctx,'KALENDER KUOTA',W-M,62,24,'#3c6393',650,'right');
 ctx.textBaseline='middle';ctx.textAlign='left';ctx.fillStyle='#142947';const title=fit(ctx,model.destination,W-M*2,56,30,750);ctx.fillText(title,M,136);
 const subtitle=fit(ctx,model.route+'  ·  '+model.label,W-M*2,31,21,500);ctx.fillStyle='#496682';ctx.fillText(subtitle,M,188);
 const c=model.counts;
 const summary=[['Tersedia',c.available+c.limited,'#10704f','#e0f6eb'],['Penuh',c.full,'#ba354f','#ffe6ec'],['Tutup',c.closed,'#64748b','#e9eef7']];
 const other=c.past+c.unknown+c.error;if(other)summary.push(['Lainnya',other,'#537294','#e7efff']);
 const sw=(W-M*2-(summary.length-1)*12)/summary.length;
 summary.forEach(([label,n,ink,bg],i)=>{const x=M+i*(sw+12);rounded(ctx,x,222,sw,64,20,bg);drawText(ctx,String(n),x+20,254,32,ink,750);drawText(ctx,label,x+65,254,22,ink,600)});
 DAY_NAMES.forEach((d,i)=>drawText(ctx,d,M+i*(CW+G)+CW/2,306,24,'#536c89',650,'center'));
 // Cell backgrounds first: watermark is behind the date/slot foreground.
 for(const cell of model.cells){const x=M+(cell.slot%7)*(CW+G),y=TOP+Math.floor(cell.slot/7)*(CH+G);rounded(ctx,x,y,CW,CH,18,STYLES[cell.status].bg)}
 ctx.save();ctx.beginPath();ctx.rect(M,TOP,W-2*M,FOOT-TOP);ctx.clip();ctx.translate(W/2,(TOP+FOOT)/2);ctx.rotate(-Math.PI/8);
 ctx.globalAlpha=.075;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#345a96';const mark=fit(ctx,model.ot,W*.9,80,34,750);
 const tileWidth=Math.max(ctx.measureText(mark).width+130,470);
 for(let y=-H;y<H;y+=158){for(let x=-W*2;x<W*2;x+=tileWidth)ctx.fillText(mark,x+(Math.round(y/158)%2)*tileWidth/2,y)}
 ctx.restore();
 for(const cell of model.cells){
  const x=M+(cell.slot%7)*(CW+G),y=TOP+Math.floor(cell.slot/7)*(CH+G),style=STYLES[cell.status];
  drawText(ctx,String(cell.day),x+15,y+27,33,'#20364f',750);
  if(cell.end!==cell.start){
   const endMonth=Number(cell.end.slice(5,7))-1;
   const ending='→ '+dayLabel(cell.end)+(cell.end.slice(0,7)!==model.month?' '+(MONTHS[endMonth]||''):'');
   drawText(ctx,ending,x+CW-12,y+30,17,'#586e86',500,'right');
  }
  const value=cell.quota===null?({full:'FULL',closed:'TUTUP',past:'LEWAT',unknown:'—',error:'GAGAL'}[cell.status]||'—'):String(cell.quota)+' pax';
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=style.ink;
  const valueText=fit(ctx,value,CW-12,29,20,700);ctx.fillText(valueText,x+CW/2,y+78);
 }
 drawText(ctx,model.duration>1?'Tanggal awal → tanggal akhir · kuota dalam pax':'Tanggal kunjungan · kuota dalam pax',M,FOOT+22,22,'#536c89',500);
 // Legend only for statuses actually present, with readable white-space.
 const shown=Object.keys(STYLES).filter(k=>c[k]>0);let lx=M,ly=FOOT+63;
 for(const k of shown){const st=STYLES[k];ctx.font='500 19px sans-serif';const width=ctx.measureText(st.label).width+47;
  if(lx+width>W-M){lx=M;ly+=31}
  rounded(ctx,lx,ly-9,19,19,6,st.ink);drawText(ctx,st.label,lx+28,ly,19,'#536780',500);lx+=width;
 }
 ctx.strokeStyle='#c5d6ec';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(M,H-54);ctx.lineTo(W-M,H-54);ctx.stroke();
 ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillStyle='#41628c';const owner=fit(ctx,'Khusus '+model.ot,700,24,16,650);ctx.fillText(owner,M,H-27);
 drawText(ctx,'vista.scard-project.id',W-M,H-27,21,'#6280a4',600,'right');
 return canvas.encode('png');
}
export async function calendarImageMessage(route,month,data,otName){
 const model=calendarModel(route,month,data,otName);
 return {image:await renderCalendarPNG(model),mimetype:'image/png',caption:calendarCaption(model)};
}

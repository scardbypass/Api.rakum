import React,{useEffect,useState} from 'react';
import {RefreshCw,Clock} from 'lucide-react';
const fmt=v=>v?new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(new Date(v))+' WIB':'Belum pernah';
export function TiketSync({api,onComplete,disabled=false}){
 const [data,D]=useState(null),[busy,B]=useState(false),[error,E]=useState('');
 async function read(){try{const r=await api('admin/tiket-sync');D(r)}catch(e){E(e.message)}}
 useEffect(()=>{read()},[]);
 useEffect(()=>{if(!data?.running)return;const id=setInterval(()=>{api('admin/tiket-sync').then(r=>{D(r);if(!r.running)onComplete?.()}).catch(e=>E(e.message))},4000);return()=>clearInterval(id)},[data?.running]);
 async function change(enabled,interval_hours){B(true);E('');try{D(await api('admin/tiket-sync',{enabled,interval_hours},'PATCH'))}catch(e){E(e.message)}finally{B(false)}}
 async function sync(){B(true);E('');try{await api('admin/tiket-sync/run',{});await read()}catch(e){E(e.message)}finally{B(false)}}
 let result=data?.last_result;try{if(typeof result==='string')result=JSON.parse(result)}catch{result=null}
 const locked=disabled||busy||data?.running;
 return <section className="glass card tiket-sync-card">
  <div className="row between"><div className="row"><RefreshCw size={20}/><h2>Tiket Pendakian</h2></div><span className={'status-pill '+(data?.running?'limited':data?.status==='success'?'available':'closed')}>{data?.running?'Sinkronisasi…':data?.status==='success'?'Tersinkron':data?.status==='error'?'Gagal':'Siap'}</span></div>
  <p className="muted">Sinkronisasi katalog, jalur, dan status kuota dari sumber.</p>
  {data&&<><div className="info-row"><span><Clock size={15}/> Sinkron terakhir</span><b>{fmt(data.last_success)}</b></div>
  {result&&<div className="info-row"><span>Data sumber</span><b>{result.destinations} destinasi · {result.gates} jalur</b></div>}
  <label className="toggle-row"><input type="checkbox" checked={data.enabled} disabled={locked||(!data.source_allowed&&!data.enabled)} onChange={e=>change(e.target.checked,data.interval_hours)}/> Sinkronisasi otomatis</label>
  <label>Interval<select value={data.interval_hours} disabled={locked} onChange={e=>change(data.enabled,Number(e.target.value))}>{[1,3,6,12,24].map(h=><option key={h} value={h}>Setiap {h} jam</option>)}</select></label>
  {!data.source_allowed&&<p className="source-warning">Sumber belum aktif atau domain belum diizinkan di VPS.</p>}
  <button className="primary" disabled={locked||!data.source_allowed} onClick={sync}><RefreshCw size={17} className={data.running?'sync-spinning':''}/> {data.running?'Sedang sinkronisasi…':'Sinkron sekarang'}</button>
  {data.last_error&&<p role="alert" className="source-warning">{data.last_error}</p>}</>}
  {error&&<p role="alert" className="source-warning">{error}</p>}
 </section>
}
export const sourceLabel=status=>({unavailable:'Booking belum tersedia',inactive:'Nonaktif di sumber',available:'Tersedia di katalog',unknown:'Status sumber belum diketahui'}[status]);

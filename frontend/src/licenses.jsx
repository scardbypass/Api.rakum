import React,{useEffect,useRef,useState} from 'react';
import QRCode from 'qrcode';
import {Clock3,Search,RefreshCw,Pencil,Plus,Archive,ArchiveRestore,Trash2,XCircle,ExternalLink} from 'lucide-react';
import {remainingSeconds,clockLabel} from './payment-clock.js';
import {hostedCheckoutUrl,selectCurrentInvoice,invoiceInstructions,invoiceMethodLabel,canCancelInvoice} from './payment-checkout.js';
const rupiah=n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
const status={pending:'Menunggu pembayaran',paid:'Lunas',failed:'Gagal',expired:'Kedaluwarsa',cancelled:'Dibatalkan',refunded:'Refund'};
const staleUnlinked=(o,now=Date.now())=>o.status==='pending'&&!o.provider_id&&Number.isFinite(Date.parse(o.created_at))&&now-Date.parse(o.created_at)>=20*60*1000;
const localExpired=o=>o.status==='expired'&&!o.provider_id&&!o.provider_status;
const labelFor=o=>localExpired(o)?'Kedaluwarsa (Vista)':status[o.status];
const date=v=>v?new Date(v).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'}):'—';
function Alert({error}){return error?<p role="alert" className="notice">{error}</p>:null}
function Payment({order,onCheck,onResume,onCancel,busy,enabled}){
  const [qr,Q]=useState(''),[now,Now]=useState(Date.now);
  const clock=useRef({server:null,offset:0});
  if(clock.current.server!==order.server_time){const server=Date.parse(order.server_time);clock.current={server:order.server_time,offset:Number.isFinite(server)?server-Date.now():0}}
  const localDeadline=!order.provider_id&&order.checkout_expires_at;
  const deadline=localDeadline||order.expires_at;
  const remaining=remainingSeconds(deadline,now+clock.current.offset),elapsed=remaining===0;
  const hostedUrl=hostedCheckoutUrl(order,now+clock.current.offset),instructions=invoiceInstructions(order);
  const stale=staleUnlinked(order,now+clock.current.offset);
  useEffect(()=>{Now(Date.now());if(order.status!=='pending')return;const timer=setInterval(()=>Now(Date.now()),1000);return()=>clearInterval(timer)},[order.id,order.status,deadline,order.server_time]);
  useEffect(()=>{let alive=true;Q('');if(!hostedUrl&&order.status==='pending'&&order.qris_payload)QRCode.toDataURL(order.qris_payload,{width:300,margin:3}).then(url=>{if(alive)Q(url)}).catch(()=>{});return()=>{alive=false}},[order.qris_payload,hostedUrl,order.status]);
  return <section className="glass card payment-card">
    <div className="row between"><h2>Detail pembayaran</h2><span className={'status-pill '+(order.status==='paid'?'available':order.status==='pending'?'limited':'closed')}>{elapsed&&order.status==='pending'?'Batas waktu habis':labelFor(order)}</span></div>
    <p className="muted">{order.days} hari · {invoiceMethodLabel(order)}</p>
    <strong className="payment-total">{rupiah(order.total_amount??order.amount)}</strong>
    {order.total_amount!=null&&order.total_amount!==order.amount&&<p className="muted">Harga paket {rupiah(order.amount)} · selisih pembayaran {rupiah(order.total_amount-order.amount)}</p>}
    {order.status==='pending'&&<>
    {deadline&&remaining!==null?<div className={'payment-countdown '+(elapsed||remaining<=60?'urgent':'')}>
      <span><Clock3 size={18}/> {elapsed?'Batas waktu terlewati':localDeadline?'Batas waktu checkout Vista':'Selesaikan pembayaran dalam'}</span>
      <strong>{clockLabel(remaining)}</strong><small>Batas: {date(deadline)} WIB</small>
      {elapsed&&<p role="status">{localDeadline?'Checkout akan ditutup otomatis. Menunggu pembaruan status.':'Sedang menunggu konfirmasi BayarGo. Jangan bayar QR lama sebelum status dipastikan.'}</p>}
    </div>:<p className="muted">Batas waktu pembayaran belum diterima dari BayarGo.</p>}
    {!elapsed&&(hostedUrl?<a className="primary pay-link" href={hostedUrl} rel="noopener noreferrer">Bayar di BayarGo <ExternalLink size={16}/></a>:<>{(qr||order.qris_image_url)&&<div className="payment-qr"><img src={qr||order.qris_image_url} alt="Kode QRIS pembayaran" referrerPolicy="no-referrer"/></div>}{instructions&&<div className="source-note payment-instructions"><span>{instructions.name?'Rekening tujuan · '+instructions.name:'Nomor virtual account'}</span><strong className="payment-number">{instructions.number}</strong>{instructions.amount!=null&&<span>Transfer tepat {rupiah(instructions.amount)}</span>}<button className="secondary" onClick={()=>navigator.clipboard?.writeText(instructions.number).catch(()=>{})}>Salin nomor</button></div>}{order.provider_id&&!qr&&!order.qris_image_url&&!instructions&&<p className="muted">Instruksi pembayaran belum tersedia. Cek status untuk memuat ulang invoice.</p>}</>)}
    {!order.provider_id?<><p className="muted">{localDeadline?(elapsed?'Checkout lokal telah melewati 20 menit.':'Instruksi pembayaran belum diterima. Checkout Vista berlaku 20 menit sejak dibuat.'):(stale?'Invoice ini perlu diperiksa admin karena status BayarGo belum jelas.':'ID pembayaran belum diterima. Lanjutkan pesanan yang sama.')}</p>{!stale&&!elapsed&&<button className="primary" disabled={busy||!enabled} onClick={onResume}>Lanjutkan pembayaran</button>}</>:<button className="secondary" disabled={busy} onClick={onCheck}>{busy?'Memeriksa…':'Cek status pembayaran'}</button>}
    {canCancelInvoice(order)&&<button className="danger-outline" disabled={busy} onClick={onCancel}>Batalkan pembayaran</button>}<small>Lisensi bertambah setelah pembayaran dikonfirmasi oleh BayarGo.</small></>}
    {['expired','cancelled'].includes(order.status)&&<><p className="muted">{order.provider_id?'BayarGo mengonfirmasi pembayaran sudah tidak aktif. Jika sudah membayar, cek status terlebih dahulu.':localExpired(order)?'Checkout Vista kedaluwarsa setelah 20 menit tanpa instruksi/ID pembayaran. Status PG belum dikonfirmasi. Jika sudah membayar, hubungi admin.':'Invoice ditutup oleh admin. Jika sudah membayar, hubungi admin untuk rekonsiliasi.'} Jika belum membayar, pilih paket lagi.</p>{order.provider_id&&<button className="secondary" disabled={busy} onClick={onCheck}>Cek ulang status</button>}</>}
    {order.status==='paid'&&<p className="payment-success">Pembayaran berhasil. Masa aktif bertambah {order.days} hari.</p>}
    <small className="muted">ID: {order.id}</small>
  </section>
}
export function Licenses({api,refreshProfile,daysLeft,accountId}){
  const [plans,P]=useState([]),[enabled,En]=useState(false),[mode,Mode]=useState('off'),[manualPhone,MP]=useState(null),[orders,O]=useState([]),[selected,S]=useState(null),[error,E]=useState(''),[busy,B]=useState(false),[initial,I]=useState(true),[methods,Methods]=useState([]),[chosen,Choose]=useState(null),[methodId,MethodId]=useState('');
  const lock=useRef(false);const idRef=useRef(null);const pickerRef=useRef(null);
  useEffect(()=>{if(chosen)pickerRef.current?.scrollIntoView({behavior:'smooth',block:'start'})},[chosen]);
  const storageKey='vista_checkout_'+accountId;
  function remember(value){idRef.current=value;try{if(value)sessionStorage.setItem(storageKey,JSON.stringify(value));else sessionStorage.removeItem(storageKey)}catch{}}
  function remembered(){if(idRef.current)return idRef.current;try{return JSON.parse(sessionStorage.getItem(storageKey)||'null')}catch{return null}}

  async function load(){const [p,o]=await Promise.all([api('plans'),api('license/orders')]);P(p.plans);Methods(p.methods||[]);En(p.enabled);Mode(p.mode|| (p.enabled?'bayargo':'off'));MP(p.manual_phone);O(o);S(old=>selectCurrentInvoice(o,old));const saved=remembered();if(saved){const found=o.find(x=>x.id===saved.id);if(found){S(found);remember(null)}}return o}
  useEffect(()=>{load().catch(e=>E(e.message)).finally(()=>I(false))},[]);
  async function task(fn){if(lock.current)return;lock.current=true;B(true);E('');try{await fn()}catch(e){E(e.message);try{await load()}catch{}}finally{lock.current=false;B(false)}}
  function openCheckout(result){
    const serverTime=Date.parse(result.server_time),checkout=result.archived_at?null:hostedCheckoutUrl(result,Number.isFinite(serverTime)?serverTime:Date.now());
    if(!checkout)return false;
    window.location.assign(checkout);return true;
  }
  async function check(order,{open=false}={}){const result=await api('license/orders/'+order.id+'/check',{});S(result);if(open&&openCheckout(result))return;if(result.status==='paid')await refreshProfile();await load()}
  function choosePlan(plan){
    const pending=orders.find(o=>o.plan_id===plan.id&&o.status==='pending');
    if(pending){Choose(null);S(pending);if(pending.provider_id)task(()=>check(pending,{open:true}));else task(()=>create(plan.id,pending.id));return}
    if(methods.length===1){task(()=>create(plan.id,undefined,methods[0].id));return}
    Choose(plan);MethodId('');
  }
  useEffect(()=>{if(selected?.status!=='pending'||!selected?.provider_id)return;const timer=setInterval(()=>{if(!document.hidden)task(()=>check(selected))},15000);return()=>clearInterval(timer)},[selected?.id,selected?.status,selected?.provider_id]);
  // Wake once at the earliest local checkout deadline; no constant polling when idle.
  useEffect(()=>{
    const pending=orders.filter(o=>o.status==='pending'&&!o.provider_id&&o.checkout_expires_at);
    const remaining=pending.map(o=>Date.parse(o.checkout_expires_at)-Date.parse(o.server_time)).filter(Number.isFinite);
    if(!remaining.length)return;
    const due=Date.now()+Math.min(...remaining);let timer,active=true;
    const arm=()=>{clearTimeout(timer);if(!active||document.hidden)return;
      timer=setTimeout(async()=>{if(!active||document.hidden)return;
        if(lock.current){timer=setTimeout(arm,5000);return}
        await task(()=>load());
        // If an in-flight gateway request or network error left the row unchanged,
        // give it time; refreshed orders will replace this effect on success.
        if(active)timer=setTimeout(arm,10000);
      },Math.max(5000,due-Date.now()+500));
    };
    document.addEventListener('visibilitychange',arm);arm();
    return()=>{active=false;clearTimeout(timer);document.removeEventListener('visibilitychange',arm)};
  },[orders]);
  async function create(planId,orderId,method){
    const pending=orders.find(o=>o.plan_id===planId&&o.status==='pending');
    if(!orderId&&pending){S(pending);return}
    const previous=remembered();
    const id=orderId||(previous?.plan_id===planId?previous.id:crypto.randomUUID());
    if(!orderId&&previous?.plan_id===planId&&previous?.method_id&&previous.method_id!==method)throw Error('Checkout sebelumnya belum dipastikan. Pilih '+(methods.find(m=>m.id===previous.method_id)?.label||'metode sebelumnya')+' untuk melanjutkan.');
    const selectedMethod=orderId?undefined:previous?.plan_id===planId&&previous?.method_id?previous.method_id:method;
    remember({id,plan_id:planId,method_id:selectedMethod});
    const result=await api('license/orders',{plan_id:planId,id,...(selectedMethod?{method_id:selectedMethod}:{})});
    Choose(null);
    remember(null);S(result.archived_at?null:result);
    if(openCheckout(result))return
    await load();if(result.status==='paid')await refreshProfile();if(result.archived_at)E('Invoice lama sudah diarsipkan. Pilih paket lagi untuk pembayaran baru.');else if(localExpired(result))E('Checkout lama kedaluwarsa. Pilih paket lagi untuk pembayaran baru.');
  }
  return <><div className="page-title"><h1>Lisensi Vista API</h1><p>Aktifkan atau perpanjang akses kalender dan API.</p></div>
    <div className="license-card"><small>Masa aktif akun</small><strong>{daysLeft} hari</strong><span>{daysLeft?'Lisensi aktif':'Lisensi belum aktif'}</span></div>
    <Alert error={error}/>{initial?<p className="empty-state">Memuat paket…</p>:<>
    {mode==='manual'?<p className="source-note">Pembayaran manual melalui WhatsApp admin. Masa aktif diperpanjang setelah admin mengonfirmasi pembayaran.</p>:!enabled&&<p className="notice">Pembayaran belum diaktifkan oleh admin.</p>}
    <div className="section-title"><h2>Pilih paket</h2></div>
    <div className="plan-grid">{plans.map(p=><section key={p.id} className="glass card plan-card"><small>Lisensi Vista API</small><h2>{p.days===30?'1 bulan':p.days===90?'3 bulan':p.days===180?'6 bulan':p.days===365?'1 tahun':p.days+' hari'}</h2><strong>{rupiah(p.price)}</strong><p className="muted">{p.days} hari akses</p>{mode==='manual'&&manualPhone?<a className="primary pay-link" href={'https://wa.me/'+manualPhone+'?text='+encodeURIComponent('Halo Admin Vista API, saya ingin membeli lisensi '+p.days+' hari seharga '+rupiah(p.price)+'. Mohon informasi pembayaran.')} target="_blank" rel="noopener noreferrer">Hubungi admin</a>:<button className="primary" disabled={busy||!enabled} onClick={()=>choosePlan(p)}>{orders.some(o=>o.plan_id===p.id&&o.status==='pending')?'Lihat pembayaran':'Beli lisensi'}</button>}</section>)}</div>
    {!plans.length&&<p className="empty-state">Belum ada paket yang tersedia.</p>}</>}
    {chosen&&<section ref={pickerRef} className="glass card method-picker"><h2>Pilih metode pembayaran</h2><p className="muted">{chosen.days} hari · {rupiah(chosen.price)}</p>{methods.map(m=><label key={m.id} className={'method-option '+(methodId===m.id?'selected':'')}><span>{m.label}</span><input type="radio" name="checkout-method" checked={methodId===m.id} onChange={()=>MethodId(m.id)}/></label>)}<small>Biaya dan total pembayaran akhir mengikuti invoice BayarGo.</small><button className="primary" disabled={busy||!methods.some(m=>m.id===methodId)} onClick={()=>task(()=>create(chosen.id,undefined,methodId))}>Lanjut ke BayarGo</button><button className="secondary" disabled={busy} onClick={()=>Choose(null)}>Kembali</button></section>}
    {selected&&<Payment order={selected} busy={busy} enabled={enabled} onCheck={()=>task(()=>check(selected,{open:!hostedCheckoutUrl(selected)}))} onResume={()=>task(()=>create(selected.plan_id,selected.id))} onCancel={()=>{if(confirm('Batalkan pembayaran ini? Jika sudah lunas, pembayaran tidak akan dibatalkan.'))task(async()=>{const result=await api('license/orders/'+selected.id+'/cancel',{});S(result);await load();if(result.status==='paid')await refreshProfile()})}}/>}
    <div className="section-title"><h2>Riwayat pembayaran</h2><button className="secondary" disabled={busy} onClick={()=>task(async()=>{await load();await refreshProfile()})}><RefreshCw size={15}/> Refresh</button></div>
    <section className="glass card order-list">{orders.length?orders.map(o=><button className="order-row" key={o.id} onClick={()=>S(o)}><span><b>{o.days} hari · {rupiah(o.total_amount??o.amount)}</b><small>{invoiceMethodLabel(o)} · {date(o.created_at)}</small>{(o.expires_at||o.checkout_expires_at)&&<small>Batas: {date(o.expires_at||o.checkout_expires_at)} WIB</small>}</span><span className={'status-pill '+(o.status==='paid'?'available':o.status==='pending'?'limited':'closed')}>{labelFor(o)}</span></button>):<p className="muted">Belum ada transaksi.</p>}</section>
  </>
}
export function AdminLicenses({api}){
  const [plans,P]=useState([]),[orders,O]=useState([]),[edit,S]=useState(null),[recover,Recover]=useState(null),[provider,Provider]=useState(''),[query,Q]=useState(''),[filter,F]=useState('all'),[error,E]=useState(''),[busy,B]=useState(false);
  const [view,V]=useState('active'),[selected,Select]=useState([]),[notice,Notice]=useState(''),[close,Close]=useState(null),[verified,Verified]=useState(false),[hide,Hide]=useState(true);
  const filtered=orders.filter(o=>(filter==='all'||o.status===filter)&&[o.id,o.provider_id,o.name,o.email].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const eligible=filtered.filter(o=>view==='archived'?!!o.archived_at:o.can_archive);
  const picked=eligible.filter(o=>selected.includes(o.id)).map(o=>o.id);
  async function load(next=view){const [p,o]=await Promise.all([api('admin/plans'),api('admin/license/orders?archive='+next)]);P(p);O(o);V(next);Select([])}
  useEffect(()=>{B(true);load().catch(e=>E(e.message)).finally(()=>B(false))},[]);
  async function task(fn,next=view){B(true);E('');Notice('');try{await fn();await load(next)}catch(e){E(e.message)}finally{B(false)}}
  function archive(ids,action){
    if(!ids.length||!confirm(action==='archive'?'Hapus '+ids.length+' invoice dari riwayat? Data pembayaran tetap tersimpan di tab Arsip.':'Pulihkan '+ids.length+' invoice ke riwayat pengguna?'))return;
    task(async()=>{const result=await api('admin/license/orders/archive',{ids,action});Notice(result.changed+' invoice '+(action==='archive'?'diarsipkan':'dipulihkan'))});
  }
  async function save(e){e.preventDefault();await task(async()=>{await api('admin/plans'+(edit.id?'/'+edit.id:''),{days:Number(edit.days),price:Number(edit.price),active:!!edit.active},edit.id?'PATCH':'POST');S(null)})}
  return <><Alert error={error}/><section className="glass card"><div className="section-title"><h2>Paket lisensi</h2><button className="primary" disabled={busy} onClick={()=>S({days:30,price:100000,active:true})}><Plus size={16}/> Tambah</button></div>
    <p className="muted">Hanya paket aktif yang terlihat oleh pengguna. Nonaktifkan paket untuk menyembunyikannya tanpa menghapus riwayat.</p>
    {plans.map(p=><div className="plan-admin-row" key={p.id}><span><b>{p.days} hari</b><small>{rupiah(p.price)}</small></span><label className="plan-switch"><input type="checkbox" checked={!!p.active} disabled={busy} onChange={e=>task(()=>api('admin/plans/'+p.id,{days:p.days,price:p.price,active:e.target.checked},'PATCH'))}/><span>{p.active?'Aktif':'Nonaktif'}</span></label><button className="secondary" disabled={busy} onClick={()=>S({...p})}><Pencil size={15}/> Edit</button></div>)}
    {edit&&<form className="plan-form" onSubmit={save}><h2>{edit.id?'Edit paket':'Paket baru'}</h2><label>Durasi (hari)<input type="number" required min="1" max="3650" value={edit.days} onChange={e=>S({...edit,days:e.target.value})}/></label><label>Harga (Rp)<input type="number" required min="1" max="100000000" value={edit.price} onChange={e=>S({...edit,price:e.target.value})}/></label><label className="plan-switch"><input type="checkbox" checked={!!edit.active} onChange={e=>S({...edit,active:e.target.checked})}/> Tampilkan kepada pengguna</label><div className="row"><button className="primary" disabled={busy}>Simpan</button><button type="button" className="secondary" onClick={()=>S(null)}>Batal</button></div></form>}
    </section><section className="glass card transaction-panel"><div className="section-title"><h2>Transaksi lisensi</h2><button className="secondary" disabled={busy} onClick={()=>task(async()=>{})}><RefreshCw size={15}/> Refresh</button></div><div className="invoice-tabs" role="group" aria-label="Tampilan transaksi">{[['active','Aktif'],['archived','Arsip']].map(([key,label])=><button key={key} type="button" className={view===key?'selected':''} disabled={busy} aria-pressed={view===key} onClick={()=>{if(view!==key)task(async()=>{},key)}}>{key==='archived'&&<Archive size={16}/>} {label}</button>)}</div>
    {notice&&<p role="status" className="payment-success">{notice}</p>}
    <div className="transaction-filters"><div className="admin-search"><Search size={18}/><input aria-label="Cari transaksi" placeholder="Nama, email, atau ID transaksi" value={query} onChange={e=>{Q(e.target.value);Select([])}}/></div><label>Status pembayaran<select value={filter} onChange={e=>{F(e.target.value);Select([])}}><option value="all">Semua status</option>{Object.entries(status).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>
    {eligible.length>0&&<div className="invoice-bulk"><label><input type="checkbox" checked={picked.length>0&&picked.length===Math.min(eligible.length,100)} disabled={busy} onChange={e=>Select(e.target.checked?eligible.slice(0,100).map(o=>o.id):[])}/> Pilih {eligible.length>100?'100': 'semua'}</label><button className="secondary" disabled={busy||!picked.length} onClick={()=>archive(picked,view==='archived'?'restore':'archive')}>{view==='archived'?<ArchiveRestore size={16}/>:<Archive size={16}/>} {view==='archived'?'Pulihkan':'Hapus dari riwayat'} ({picked.length})</button></div>}
    {filtered.length?filtered.map(o=><React.Fragment key={o.id}><div className="order-row invoice-row"><span>{(o.can_archive||o.archived_at)&&<label className="invoice-select"><input type="checkbox" aria-label={'Pilih invoice '+o.id} disabled={busy||(!selected.includes(o.id)&&selected.length>=100)} checked={selected.includes(o.id)} onChange={e=>Select(old=>e.target.checked?[...old,o.id]:old.filter(id=>id!==o.id))}/> Pilih invoice</label>}<b>{o.name} · {o.days} hari</b><small>{rupiah(o.total_amount??o.amount)} · {date(o.created_at)}</small><small>{invoiceMethodLabel(o)}</small><small>{o.expires_at?'Batas: '+date(o.expires_at)+' WIB':'Batas pembayaran belum diketahui'}</small><small>{o.provider_status==='refunded'?'Refund: perlu peninjauan admin':o.email}</small>{o.can_cancel_unlinked&&<small>Invoice lama tanpa ID PG</small>}{o.archived_at&&<small>Diarsipkan: {date(o.archived_at)} WIB</small>}</span><div className="admin-payment-actions"><span className={'status-pill '+(o.status==='paid'?'available':o.status==='pending'?'limited':'closed')}>{staleUnlinked(o)?'Perlu pemeriksaan':labelFor(o)}</span>{o.provider_id?<button className="secondary" disabled={busy} onClick={()=>task(()=>api('admin/license/orders/'+o.id+'/check',{}))}>Cek PG</button>:['pending','cancelled','expired','failed'].includes(o.status)&&<button className="secondary" disabled={busy} onClick={()=>{Recover(o);Provider('')}}>Pulihkan ID PG</button>}{o.can_cancel_unlinked&&<button className="danger-outline" disabled={busy} onClick={()=>{Close(o);Verified(false);Hide(true)}}><XCircle size={15}/> Batalkan invoice</button>}{canCancelInvoice(o)&&<button className="danger-outline" disabled={busy} onClick={()=>{if(confirm('Batalkan transaksi ini di BayarGo?'))task(async()=>{const r=await api('admin/license/orders/'+o.id+'/cancel',{});Notice(r.status==='paid'?'Pembayaran sudah lunas. Tidak dibatalkan.':r.status==='pending'?'Pembatalan belum dikonfirmasi PG.':'Status pembayaran: '+status[r.status])})}}>Batalkan PG</button>}{o.can_archive&&<button className="danger-outline" disabled={busy} onClick={()=>archive([o.id],'archive')}><Trash2 size={15}/> Hapus</button>}{o.archived_at&&<button className="secondary" disabled={busy} onClick={()=>archive([o.id],'restore')}><ArchiveRestore size={15}/> Pulihkan arsip</button>}</div></div>{close?.id===o.id&&<form className="plan-form invoice-close-form" onSubmit={e=>{e.preventDefault();task(async()=>{const result=await api('admin/license/orders/'+o.id+'/cancel-unlinked',{verified_no_payment:verified,archive:hide});Close(null);Notice(result.archived?'Invoice dibatalkan dan dihapus dari riwayat.':'Invoice dibatalkan.')})}}>
    <h2>Batalkan invoice lama</h2><p className="muted">Periksa merchant reference berikut di dashboard BayarGo. Jika ada pembayaran, pulihkan ID PG terlebih dahulu.</p>
    <div className="invoice-reference"><code>{o.id}</code><button type="button" className="secondary" onClick={()=>navigator.clipboard.writeText(o.id).then(()=>Notice('ID invoice disalin')).catch(()=>Notice('Salin ID secara manual'))}>Salin ID</button></div>
    <label className="invoice-confirm"><input type="checkbox" required checked={verified} onChange={e=>Verified(e.target.checked)}/> Saya sudah memeriksa BayarGo dan tidak ada transaksi pembayaran untuk ID ini.</label>
    <label className="invoice-confirm"><input type="checkbox" checked={hide} onChange={e=>Hide(e.target.checked)}/> Hapus juga dari riwayat pengguna</label>
    <button className="danger-outline" disabled={busy||!verified}>{hide?'Batalkan & hapus':'Batalkan invoice'}</button><button type="button" className="secondary" disabled={busy} onClick={()=>Close(null)}>Kembali</button>
    </form>}</React.Fragment>):<p className="muted">Tidak ada transaksi yang cocok.</p>}{recover&&<form className="plan-form" onSubmit={e=>{e.preventDefault();task(async()=>{await api('admin/license/orders/'+recover.id+'/check',{provider_id:provider.trim()});Recover(null);Provider('')})}}><h2>Pulihkan transaksi</h2><p className="muted">Cari merchant reference {recover.id} di dashboard BayarGo. Masukkan ID pembayaran yang sudah ada, tidak membuat transaksi baru.</p><label>ID pembayaran BayarGo<input required value={provider} onChange={e=>Provider(e.target.value)}/></label><button className="primary" disabled={busy}>Verifikasi dan pulihkan</button><button type="button" className="secondary" onClick={()=>Recover(null)}>Batal</button></form>}</section></>
}

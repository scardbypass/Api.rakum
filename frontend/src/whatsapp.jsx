import React,{useEffect,useState,useRef} from 'react';
import {MessageCircle,RefreshCw,ScanLine,Smartphone,Trash2,Power,ExternalLink} from 'lucide-react';
import QRCode from 'qrcode';
const labels={offline:'Offline',connecting:'Menghubungkan',waiting:'Menunggu perangkat',connected:'Online',reconnecting:'Koneksi ulang',error:'Gangguan'};
export function BotSettings({api}){
 const [status,S]=useState(null),[phone,P]=useState(''),[image,I]=useState(''),[busy,B]=useState(false),[error,E]=useState(''),[qrError,QE]=useState('');
 const revision=useRef(0),acting=useRef(false);
 useEffect(()=>{let alive=true,loading=false;async function poll(){if(loading||acting.current)return;loading=true;const rev=revision.current;try{const data=await api('admin/bot');if(alive&&rev===revision.current)S(data)}catch(e){if(alive&&rev===revision.current)E(e.message)}finally{loading=false}};poll();const timer=setInterval(poll,1500);return()=>{alive=false;clearInterval(timer)}},[]);
 useEffect(()=>{if(status)P(status.phone||status.actual_phone||'')},[status?.phone,status?.actual_phone]);
 useEffect(()=>{let alive=true;I('');QE('');if(status?.qr)QRCode.toDataURL(status.qr,{width:300,margin:4,errorCorrectionLevel:'M',color:{dark:'#000000',light:'#ffffff'}}).then(src=>{if(alive)I(src)}).catch(()=>{if(alive)QE('QR diterima tetapi gambar gagal dibuat. Tekan Scan QR lagi.')});return()=>{alive=false}},[status?.qr]);
 async function action(action){
  if(acting.current)return;acting.current=true;revision.current++;B(true);E('');
  try{
   if(action==='save')S(await api('admin/bot',{phone},'PATCH'));
   else{
    if(action==='pair'&&phone!==status?.phone)await api('admin/bot',{phone},'PATCH');
    S(await api('admin/bot/action',{action}));
   }
  }catch(e){E(e.message)}finally{acting.current=false;B(false)}
 }
 const linking=status?.enabled&&!status?.registered&&status?.state!=='connected'&&status?.state!=='error';
 const isPair=status?.mode==='pair';
 const waitingText={opening_socket:'Membuka koneksi ke WhatsApp…',waiting_qr:'Menunggu QR asli dari WhatsApp…',requesting_code:'Meminta kode penautan WhatsApp…',authenticating:'Menyelesaikan penautan perangkat…',reconnecting:'Menyambungkan ulang…'};
 return <section className="glass card settings-card wa-card"><div className="row between"><div className="row"><span className="wa-icon"><MessageCircle size={22}/></span><div><h2>Bot WhatsApp</h2><small>Satu sesi Vista API</small></div></div><span className={'wa-status '+(status?.state==='connected'?'online':'')}>{labels[status?.state]||'Memuat'}</span></div>
 {error&&<p className="notice" role="alert">{error}</p>}{status?.error&&<p className="notice" role="alert">{status.error}</p>}
 {status?.protocol_version&&<small className="muted">Protokol WhatsApp: {status.protocol_version}</small>}
 {status?.diagnostic&&<small className="muted">Diagnostik: {status.diagnostic.stage}{status.diagnostic.status?' · '+status.diagnostic.status:''}{status.diagnostic.network?' · '+status.diagnostic.network:''}</small>}
 <label>Nomor bot<input type="tel" value={phone} onChange={e=>P(e.target.value)} placeholder="6281234567890" maxLength={24}/></label><small>Gunakan nomor internasional. Ganti nomor terhubung dengan menghapus sesi terlebih dahulu.</small>
 <button className="secondary" disabled={busy||!status} onClick={()=>action('save')}>Simpan nomor</button>
 {status?.actual_phone&&<div className="info-row"><span>Perangkat terhubung</span><b>+{status.actual_phone}</b></div>}
 {status?.state!=='connected'&&!status?.registered&&<><div className="wa-actions"><button className="secondary" disabled={busy||!status} onClick={()=>action('qr')}><ScanLine size={19}/> Scan QR</button><button className="secondary" disabled={busy||!status||!phone.trim()} onClick={()=>action('pair')}><Smartphone size={19}/> Pairing code</button></div>
 {(linking||image||status?.pairing_code)&&<div className="wa-pair" aria-live="polite"><b>{isPair?'Tautkan dengan kode':'Scan QR WhatsApp'}</b>
 {isPair&&status?.pairing_code?<><strong className="wa-code">{status.pairing_code}</strong><small>Masukkan kode di WhatsApp → Perangkat tertaut → Tautkan perangkat → Tautkan dengan nomor telepon.</small></>:!isPair&&image?<><img src={image} alt="QR penautan WhatsApp" width="260" height="260"/><small>Buka WhatsApp di HP → Perangkat tertaut → Tautkan perangkat. Arahkan kamera ke QR di layar lain.</small></>:<div className="wa-wait"><RefreshCw size={27}/><span>{qrError||waitingText[status?.phase]||'Menyiapkan penautan…'}</span></div>}
 <small>{isPair?'Cocok jika web dan WhatsApp ada di HP yang sama.':'QR diperbarui otomatis ketika WhatsApp mengirim kode baru.'}</small></div>}</>}
 <div className="wa-actions"><button className="secondary" disabled={busy||!status} onClick={()=>action('reconnect')}><RefreshCw size={17}/> Koneksi ulang</button><button className="secondary" disabled={busy||!status?.enabled} onClick={()=>action('pause')}><Power size={17}/> Putuskan</button></div>
 <button className="secondary wa-delete" disabled={busy||!status} onClick={()=>{if(confirm('Hapus sesi lokal dan nomor bot? Perangkat harus ditautkan lagi.'))action('delete')}}><Trash2 size={17}/> Hapus sesi</button><small>Status diperiksa otomatis setiap 1,5 detik.</small></section>
}
export function BotAccount({api}){
 const [status,S]=useState(null),[busy,B]=useState(false),[error,E]=useState('');
 useEffect(()=>{let alive=true;const poll=()=>api('bot').then(r=>{if(alive)S(r)}).catch(e=>{if(alive)E(e.message)});poll();const timer=setInterval(poll,10000);return()=>{alive=false;clearInterval(timer)}},[]);
 async function open(){B(true);E('');try{if(status.linked)window.location.assign('https://wa.me/'+status.phone+'?text=menu');else{const r=await api('bot/link',{},'POST');window.location.assign(r.url)}}catch(e){E(e.message)}finally{B(false)}}
 async function unlink(){if(!confirm('Putuskan tautan akun WhatsApp ini?'))return;B(true);try{await api('bot/link',null,'DELETE');S(await api('bot'))}catch(e){E(e.message)}finally{B(false)}}
 return <section className="glass card wa-card"><div className="row between"><div className="row"><span className="wa-icon"><MessageCircle size={22}/></span><div><h2>Vista Bot</h2><small>Cek slot langsung dari WhatsApp</small></div></div><span className={'wa-status '+(status?.connected?'online':'')}>{status?.connected?'Online':'Offline'}</span></div>{error&&<p className="notice">{error}</p>}<small>{status?.linked?'Akun WhatsApp sudah tertaut.':'Tautkan akun melalui pesan kode sekali pakai.'}</small><button className="primary" disabled={busy||!status?.connected} onClick={open}><ExternalLink size={17}/> {status?.linked?'Buka bot WhatsApp':'Hubungkan WhatsApp'}</button>{status?.linked&&<button className="secondary" disabled={busy} onClick={unlink}>Putuskan tautan akun</button>}</section>
}

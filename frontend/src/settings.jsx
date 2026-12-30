import React,{useEffect,useState} from 'react';
import {CreditCard,MessageCircle,Power,LockKeyhole,Settings2} from 'lucide-react';
import {TrialSettings} from './account.jsx';
export function AdminSettings({api}){
 const [form,F]=useState(null),[secret,S]=useState(''),[busy,B]=useState(false),[message,M]=useState(''),[error,E]=useState('');
 useEffect(()=>{api('admin/payment-settings').then(F).catch(e=>E(e.message))},[]);
 async function save(e){e.preventDefault();B(true);E('');M('');try{const result=await api('admin/payment-settings',{mode:form.mode,manual_phone:form.manual_phone||'',...(form.mode==='bayargo'&&secret?{secret_key:secret}:{})},'PATCH');F(result);S('');M('Pengaturan pembayaran tersimpan.')}catch(e){E(e.message)}finally{B(false)}}
 const modes=[{id:'bayargo',label:'BayarGo QRIS',detail:'Pembayaran dan verifikasi otomatis',Icon:CreditCard},{id:'manual',label:'Manual · Hubungi admin',detail:'Buka WhatsApp, aktivasi oleh admin',Icon:MessageCircle},{id:'off',label:'Nonaktif',detail:'Pembelian lisensi ditutup',Icon:Power}];
 return <><div className="settings-heading"><Settings2 size={22}/><div><h2>Pengaturan sistem</h2><small>Trial dan pembayaran</small></div></div><TrialSettings api={api}/>
 <section className="glass card settings-card"><h2>Metode pembayaran</h2><p className="muted">Pilih satu metode pembelian lisensi.</p>{error&&<p className="notice" role="alert">{error}</p>}{!form?<p className="muted">Memuat pengaturan…</p>:<form onSubmit={save}>
 <div className="payment-modes">{modes.map(({id,label,detail,Icon})=><button key={id} type="button" className={'mode-option '+(form.mode===id?'selected':'')} aria-pressed={form.mode===id} onClick={()=>{F({...form,mode:id});if(id!=='bayargo')S('')}}><span className="mode-icon"><Icon size={22}/></span><span><b>{label}</b><small>{detail}</small></span><i/></button>)}</div>
 {form.mode==='bayargo'&&<><div className="source-note"><LockKeyhole size={16}/> {form.secret_error?'Kunci lama tidak dapat dibaca. Masukkan Secret Key merchant yang sama atau pulihkan kunci enkripsi server.':form.has_secret?'Secret Key sudah tersimpan.':'Belum ada Secret Key.'}</div><label>Secret Key BayarGo<input type="password" autoComplete="new-password" value={secret} onChange={e=>S(e.target.value)} placeholder={form.has_secret?'Kosongkan jika tidak diganti':'sk_…'}/><small>Disimpan terenkripsi di server, tidak ditampilkan kembali. Gunakan merchant yang sama agar transaksi lama tetap dapat dicek.</small></label></>}
 {form.mode==='manual'&&<label>Nomor WhatsApp admin<input type="tel" required value={form.manual_phone||''} onChange={e=>F({...form,manual_phone:e.target.value})} placeholder="6281234567890"/><small>Pengguna akan diarahkan untuk menghubungi nomor ini. Konfirmasi dan perpanjangan dilakukan di Admin → Pengguna.</small></label>}
 <button className="primary" disabled={busy}>{busy?'Menyimpan…':'Simpan pengaturan'}</button>{message&&<p className="payment-success" role="status">{message}</p>}</form>}
 </section></>
}

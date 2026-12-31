import {BotSettings} from './whatsapp.jsx';
import React,{useEffect,useState} from 'react';
import {CreditCard,MessageCircle,Power,LockKeyhole,ShieldCheck} from 'lucide-react';
import {TrialSettings} from './account.jsx';
export function AdminSettings({api}){
 const [form,F]=useState(null),[saved,Saved]=useState(null),[secret,S]=useState(''),[busy,B]=useState(false),[message,M]=useState(''),[error,E]=useState('');
 useEffect(()=>{api('admin/payment-settings').then(r=>{F(r);Saved(r)}).catch(e=>E(e.message))},[]);
 async function save(e){e.preventDefault();B(true);E('');M('');try{const result=await api('admin/payment-settings',{mode:form.mode,manual_phone:form.manual_phone||'',...(form.mode==='bayargo'&&secret?{secret_key:secret}:{})},'PATCH');F(result);Saved(result);S('');M('Pengaturan pembayaran tersimpan.')}catch(e){E(e.message)}finally{B(false)}}
 const modes=[{id:'bayargo',label:'BayarGo',detail:'Checkout dan verifikasi otomatis',Icon:CreditCard},{id:'manual',label:'Hubungi admin',detail:'Pembayaran manual via WhatsApp',Icon:MessageCircle},{id:'off',label:'Nonaktif',detail:'Pembelian lisensi ditutup',Icon:Power}];
 return <><BotSettings api={api}/><TrialSettings api={api}/>
 <section className="glass card settings-card"><div className="row between"><h2>Pembayaran lisensi</h2>{saved&&<span className="status-pill">{saved.mode==='bayargo'?'BayarGo':saved.mode==='manual'?'Manual':'Nonaktif'}</span>}</div>{error&&<p className="notice" role="alert">{error}</p>}{!form?<p className="muted">Memuat pengaturan…</p>:<form onSubmit={save}>
 <div className="payment-modes">{modes.map(({id,label,detail,Icon})=><button key={id} type="button" className={'mode-option '+(form.mode===id?'selected':'')} aria-pressed={form.mode===id} onClick={()=>{F({...form,mode:id});if(id!=='bayargo')S('')}}><span className="mode-icon"><Icon size={22}/></span><span><b>{label}</b><small>{detail}</small></span><i/></button>)}</div>
 {form.mode==='bayargo'&&<><div className="source-note">Pembeli diarahkan ke halaman pembayaran resmi BayarGo. Metode awal mengikuti konfigurasi merchant yang tersimpan di server.</div><div className="source-note secure-note"><LockKeyhole size={16}/> <span> {form.secret_error?'Kunci lama tidak dapat dibaca. Masukkan Secret Key merchant yang sama atau pulihkan kunci enkripsi server.':form.has_secret?'Secret Key sudah tersimpan.':'Belum ada Secret Key.'}</span></div><label>Secret Key BayarGo<input type="password" autoComplete="new-password" value={secret} onChange={e=>S(e.target.value)} placeholder={form.has_secret?'Kosongkan jika tidak diganti':'sk_…'}/><small>Kunci disimpan terenkripsi. Gunakan merchant yang sama untuk transaksi lama.</small></label></>}
 {form.mode==='manual'&&<label>Nomor WhatsApp admin<input type="tel" required value={form.manual_phone||''} onChange={e=>F({...form,manual_phone:e.target.value})} placeholder="6281234567890"/><small>Aktifkan lisensi secara manual di menu Pengguna setelah pembayaran.</small></label>}
 <button className="primary" disabled={busy||(!secret&&form.mode===saved?.mode&&(form.manual_phone||'')===(saved?.manual_phone||''))}>{busy?'Menyimpan…':'Simpan pengaturan'}</button>{message&&<p className="payment-success" role="status">{message}</p>}</form>}
 </section></>
}

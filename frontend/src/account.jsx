import React,{useEffect,useState} from 'react';
import {Gift, Pencil, X} from 'lucide-react';
export function EditProfile({profile,api,onSave,onClose}){
  const [form,F]=useState({name:profile?.name||'',owner:profile?.owner||'',phone:profile?.phone||''}),[error,E]=useState(''),[busy,B]=useState(false);
  async function save(e){e.preventDefault();B(true);E('');try{onSave(await api('me',form,'PATCH'));onClose()}catch(e){E(e.message)}finally{B(false)}}
  return <div className="modal-backdrop" onClick={onClose}><form className="glass edit-sheet" onClick={e=>e.stopPropagation()} onSubmit={save}><div className="row between"><h2><Pencil size={17}/> Edit profil</h2><button type="button" className="secondary" onClick={onClose} aria-label="Tutup"><X size={18}/></button></div>{error&&<p className="notice" role="alert">{error}</p>}<label>Nama open trip<input required maxLength={150} value={form.name} onChange={e=>F({...form,name:e.target.value})}/></label><label>Nama owner<input maxLength={150} value={form.owner} onChange={e=>F({...form,owner:e.target.value})}/></label><label>Nomor WhatsApp<input type="tel" autoComplete="tel" maxLength={32} value={form.phone} onChange={e=>F({...form,phone:e.target.value})} placeholder="08xxxxxxxxxx"/></label><small>Nomor digunakan sebagai kontak akun. Belum ada verifikasi WhatsApp.</small><button className="primary" disabled={busy}>{busy?'Menyimpan…':'Simpan profil'}</button></form></div>
}
export function TrialSettings({api}){
  const [value,V]=useState(null),[busy,B]=useState(false),[error,E]=useState('');
  useEffect(()=>{let alive=true;api('admin/trial').then(r=>{if(alive)V(r)}).catch(e=>{if(alive)E(e.message)});return()=>{alive=false}},[]);
  async function toggle(){B(true);E('');try{V(await api('admin/trial',{enabled:!value.enabled},'PATCH'))}catch(e){E(e.message)}finally{B(false)}}
  return <section className="glass card trial-card"><div className="row between"><div className="row"><span className="trial-icon"><Gift size={21}/></span><div><h2>Trial 7 hari</h2><small>{value?.enabled?'Aktif untuk akun baru':'Nonaktif'}</small></div></div><button className="ios-toggle" disabled={busy||!value} role="switch" aria-checked={!!value?.enabled} aria-label="Trial akun baru" onClick={toggle}><i/></button></div><p>Berikan akses kalender dan API gratis selama 7 hari pada pendaftaran baru. Mematikan trial tidak mencabut masa aktif yang sudah diberikan.</p>{error&&<p role="alert" className="notice">{error}</p>}</section>
}

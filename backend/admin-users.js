import {profileFields} from './profile.js';
const fail=(statusCode,message)=>Object.assign(new Error(message),{statusCode});
export function validateRoleChange(actor,target,patch){
  if(!actor||actor.role!=='admin'||actor.suspended)throw fail(403,'Akses admin tidak berlaku');
  if(!target)throw fail(404,'Pengguna tidak ditemukan');
  if(Object.hasOwn(patch,'role')&&!['admin','user'].includes(patch.role))throw fail(400,'Role tidak valid');
  if(String(actor.id)===String(target.id))throw fail(403,'Akun admin sendiri tidak dapat diedit di sini');
}
export async function updateAdminUser(db,actorId,targetId,b,hashPassword){
  if(!b||typeof b!=='object'||Array.isArray(b))throw fail(400,'Data tidak valid');
  for(const k of ['suspended','api_enabled'])if(Object.hasOwn(b,k)&&typeof b[k]!=='boolean')throw fail(400,'Status harus boolean');
  if(Object.hasOwn(b,'email')&&(typeof b.email!=='string'||!b.email.includes('@')||b.email.length>254))throw fail(400,'Email tidak valid');
  if(Object.hasOwn(b,'expires_at')&&b.expires_at!==null){
    const d=b.expires_at;
    if(typeof d!=='string'||!/^20\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(d)||!Number.isFinite(Date.parse(d.replace(' ','T')+'Z'))||new Date(d.replace(' ','T')+'Z').toISOString().slice(0,19).replace('T',' ')!==d)throw fail(400,'Masa aktif tidak valid');
  }
  let passwordHash;
  if(b.password){if(typeof b.password!=='string'||b.password.length<12||b.password.length>128)throw fail(400,'Password 12–128 karakter');passwordHash=await hashPassword(b.password)}
  const c=await db.getConnection();
  try{
    await c.beginTransaction();
    // Lock admins in a consistent order: two admins cannot demote each other concurrently.
    const [admins]=await c.execute("SELECT id,role,suspended FROM users WHERE role='admin' ORDER BY id FOR UPDATE");
    const [[target]]=await c.execute('SELECT id,role,name,owner,phone FROM users WHERE id=? FOR UPDATE',[targetId]);
    validateRoleChange(admins.find(a=>String(a.id)===String(actorId)),target,b);
    const clean={...b,...profileFields({name:target.name,owner:target.owner,phone:target.phone,...b})};
    const fields=[],values=[];
    for(const k of ['name','owner','email','phone','suspended','expires_at','api_enabled','role'])if(Object.hasOwn(b,k)){fields.push(k+'=?');values.push(clean[k])}
    if(passwordHash){fields.push('password_hash=?');values.push(passwordHash)}
    if(!fields.length)throw fail(400,'Tidak ada perubahan');
    await c.execute('UPDATE users SET '+fields.join(',')+',session_version=session_version+1 WHERE id=?',[...values,targetId]);
    await c.execute('INSERT INTO audit_logs(actor_id,action,target) VALUES (?,?,?)',[actorId,b.role&&b.role!==target.role?'user.role.'+b.role:'user.update',String(targetId)]);
    await c.commit();return {ok:true};
  }catch(e){await c.rollback();throw e}finally{c.release()}
}

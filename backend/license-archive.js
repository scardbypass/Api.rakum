const fail=(statusCode,message)=>Object.assign(new Error(message),{statusCode});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const terminal=['cancelled','expired','failed'];

export function canArchive(order){
  return terminal.includes(order.status)&&!order.paid_at&&
    (terminal.includes(order.provider_status)||(!order.provider_id&&!order.provider_status&&!order.payment_url&&!order.qris_image_url&&!order.qris_payload&&!order.payment_instructions));
}

// Atomic batch: either every selected invoice is eligible or nothing is changed.
export async function changeArchive(pool,actor,body){
  const {ids,action}=body||{};
  if(!['archive','restore'].includes(action)||!Array.isArray(ids)||!ids.length||ids.length>100||
    ids.some(id=>typeof id!=='string'||!uuid.test(id)))throw fail(400,'Pilih 1–100 ID invoice yang valid');
  const unique=[...new Set(ids.map(id=>id.toLowerCase()))].sort();
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    const [orders]=await c.execute('SELECT id,status,provider_id,provider_status,paid_at,archived_at,payment_url,qris_image_url,qris_payload,payment_instructions FROM license_orders WHERE id IN ('+unique.map(()=>'?').join(',')+') ORDER BY id FOR UPDATE',unique);
    if(orders.length!==unique.length)throw fail(404,'Invoice tidak ditemukan');
    if(action==='archive'&&orders.some(o=>!canArchive(o)))throw fail(409,'Invoice belum aman diarsipkan. Periksa status BayarGo terlebih dahulu.');
    let changed=0;
    for(const order of orders){
      if(action==='archive'&&order.archived_at||action==='restore'&&!order.archived_at)continue;
      await c.execute('UPDATE license_orders SET archived_at='+ (action==='archive'?'UTC_TIMESTAMP(3)':'NULL')+' WHERE id=?',[order.id]);
      await c.execute('INSERT INTO audit_logs(actor_id,action,target) VALUES (?,?,?)',[actor,'license.'+action,order.id]);
      changed++;
    }
    await c.commit();
    return {ok:true,changed};
  }catch(e){await c.rollback();throw e}finally{c.release()}
}

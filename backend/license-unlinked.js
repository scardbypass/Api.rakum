const fail=(statusCode,message)=>Object.assign(new Error(message),{statusCode});
export const UNLINKED_WAIT_MS=20*60*1000;
const minutes=UNLINKED_WAIT_MS/60000;
// A checkout can expire locally only when the user never received a payment ID or QR.
// Keep the actual PG status and deadline untouched for later reconciliation.
export const UNLINKED_NO_PAYMENT_SQL="provider_id IS NULL AND provider_status IS NULL AND paid_at IS NULL AND (payment_url IS NULL OR payment_url='') AND (qris_image_url IS NULL OR qris_image_url='') AND (qris_payload IS NULL OR qris_payload='') AND payment_instructions IS NULL";
const dueSql="status='pending' AND archived_at IS NULL AND "+UNLINKED_NO_PAYMENT_SQL+" AND created_at<=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL "+minutes+" MINUTE)";
export const checkoutDeadlineSql="CASE WHEN "+UNLINKED_NO_PAYMENT_SQL+" THEN DATE_ADD(created_at,INTERVAL "+minutes+" MINUTE) ELSE NULL END AS checkout_expires_at";

export async function expireUnlinked(rows,id){
  const result=await rows("UPDATE license_orders SET status='expired',checked_at=UTC_TIMESTAMP() WHERE id=? AND "+dueSql,[id]);
  return !!result.affectedRows;
}

// Serialize against the single-process checkout/reconciliation guard. Conditional
// SQL also protects rows that acquire provider evidence before the UPDATE.
export async function expireDueUnlinked(rows,running,{userId}={}){
  const scoped=userId!==undefined;
  const candidates=await rows("SELECT id FROM license_orders WHERE "+dueSql+(scoped?" AND user_id=?":"")+" ORDER BY created_at,id LIMIT 100",scoped?[userId]:[]);
  let changed=0;
  for(const {id} of candidates){
    if(running.has(id))continue;
    const job=expireUnlinked(rows,id);
    running.set(id,job);
    try{if(await job)changed++}finally{running.delete(id)}
  }
  return changed;
}


// This is a local cancellation, not a claim that BayarGo expired the payment.
export function canCancelUnlinked(order,now=Date.now()){
  const created=order.created_at==null?NaN:new Date(order.created_at).getTime();
  return order.status==='pending'&&!order.archived_at&&!order.provider_id&&!order.provider_status&&
    !order.paid_at&&!order.payment_url&&!order.qris_image_url&&!order.qris_payload&&!order.payment_instructions&&
    Number.isFinite(created)&&now-created>=UNLINKED_WAIT_MS;
}

export async function cancelUnlinked(pool,actor,id,body,now=Date.now()){
  if(body?.verified_no_payment!==true||typeof body?.archive!=='boolean')
    throw fail(400,'Konfirmasi pemeriksaan merchant BayarGo terlebih dahulu');
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    const [[order]]=await c.execute('SELECT * FROM license_orders WHERE id=? FOR UPDATE',[id]);
    if(!order)throw fail(404,'Invoice tidak ditemukan');
    if(!canCancelUnlinked(order,now))throw fail(409,'Invoice tidak memenuhi syarat. Periksa atau pulihkan ID pembayaran BayarGo.');
    await c.execute("UPDATE license_orders SET status='cancelled',checked_at=UTC_TIMESTAMP(),archived_at="+(body.archive?'UTC_TIMESTAMP(3)':'NULL')+' WHERE id=?',[id]);
    await c.execute('INSERT INTO audit_logs(actor_id,action,target) VALUES (?,?,?)',[actor,'license.cancel_unlinked_verified',id]);
    if(body.archive)await c.execute('INSERT INTO audit_logs(actor_id,action,target) VALUES (?,?,?)',[actor,'license.archive',id]);
    await c.commit();
    return {ok:true,status:'cancelled',archived:body.archive};
  }catch(e){await c.rollback();throw e}finally{c.release()}
}

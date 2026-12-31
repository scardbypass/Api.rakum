const fail=(statusCode,message)=>Object.assign(new Error(message),{statusCode});
export const UNLINKED_WAIT_MS=15*60*1000;

// This is a local cancellation, not a claim that BayarGo expired the payment.
export function canCancelUnlinked(order,now=Date.now()){
  const created=Date.parse(order.created_at);
  return order.status==='pending'&&!order.archived_at&&!order.provider_id&&!order.provider_status&&
    !order.paid_at&&!order.payment_url&&!order.qris_image_url&&!order.qris_payload&&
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

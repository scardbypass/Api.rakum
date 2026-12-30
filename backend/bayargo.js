// BayarGO Core API: https://docs.bayargo.id/openapi/core-api.yaml
const BASE = 'https://api.bayargo.id';
const fail = (statusCode, message) => Object.assign(new Error(message), {statusCode});
export const gatewayEnabled = () => process.env.BAYARGO_ENABLED === 'true' && !!process.env.BAYARGO_SECRET_KEY;
export function validatePlan(body) {
  const {days,price,active} = body || {};
  if (!Number.isInteger(days)||days<1||days>3650||!Number.isInteger(price)||price<1||price>100000000||typeof active!=='boolean') throw fail(400,'Durasi, harga atau status paket tidak valid');
  return {days,price,active};
}
export function verifiedPayment(order,p) {
  if (!p || !/^[0-9a-f-]{36}$/i.test(p.id||'') || p.merchant_reference_id!==order.id ||
      (order.provider_id && order.provider_id!==p.id) || p.amount!==order.amount ||
      p.currency!=='IDR' || p.payment_method_code!=='qris') throw fail(502,'Identitas atau nominal pembayaran tidak cocok');
  if (!['created','pending','paid','expired','settled','failed','cancelled','refund_processing','refund_failed','refunded'].includes(p.status)) throw fail(502,'Status pembayaran tidak dikenal');
  if (!Number.isSafeInteger(p.total_amount)||p.total_amount<order.amount) throw fail(502,'Total pembayaran tidak valid');
  return p;
}
export function nextStatus(status) {
  if (status==='paid'||status==='settled') return 'paid';
  if (['failed','expired','cancelled','refunded'].includes(status)) return status;
  return 'pending';
}
export function safeHttps(value) {
  try { const u = new URL(value); return u.protocol==='https:'&&!u.username&&!u.password ? u.href : null; } catch {return null}
}
export async function gatewayRequest(path,{method='GET',body,key,secret,fetcher=fetch}={}) {
  const credential=secret===undefined?(gatewayEnabled()?process.env.BAYARGO_SECRET_KEY:''):secret;
  if (!credential) throw fail(503,'Pembayaran BayarGo belum diaktifkan');
  let response;
  try {
    response=await fetcher(BASE+path,{method,headers:{Authorization:'Bearer '+credential,...(body?{'Content-Type':'application/json','Idempotency-Key':key}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000),redirect:'error'});
    if (!response.ok) throw Error('Gateway '+response.status);
    const result=await response.json();
    if (!result?.payment) throw Error('Invalid response');
    return result.payment;
  } catch {throw fail(502,'BayarGo belum merespons dengan benar. Coba periksa lagi dengan pesanan yang sama.')}
}

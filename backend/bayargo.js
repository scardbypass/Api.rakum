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
  if (!p || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(p.id||'') || p.merchant_reference_id!==order.id ||
      (order.provider_id && order.provider_id!==p.id) || p.amount!==order.amount ||
      p.currency!=='IDR' || p.payment_method_code!=='qris') throw fail(502,'Identitas atau nominal pembayaran tidak cocok');
  if (!['created','pending','paid','expired','settled','failed','cancelled','refund_processing','refund_failed','refunded'].includes(p.status)) throw fail(502,'Status pembayaran tidak dikenal');
  if (!Number.isSafeInteger(p.total_amount)||p.total_amount<order.amount) throw fail(502,'Total pembayaran tidak valid');
  return p;
}
// BayarGo documents payment.expires_at as the actual payment deadline.
// Keep null for missing or malformed timestamps; never guess the provider's lifetime.
export function paymentExpiry(value) {
  if(typeof value!=='string')return null;
  const m=/^(20\d{2})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if(!m)return null;
  const [,y,month,d,h,min,sec]=m;
  const calendar=new Date(Date.UTC(+y,+month-1,+d,+h,+min,+sec));
  if(calendar.toISOString().slice(0,19)!==y+'-'+month+'-'+d+'T'+h+':'+min+':'+sec)return null;
  const dt=new Date(value);
  return Number.isFinite(+dt)?dt.toISOString().slice(0,23).replace('T',' '):null;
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
    response=await fetcher(BASE+path,{method,headers:{Authorization:'Bearer '+credential,...(body?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000),redirect:'error'});
    if (!response.ok) {
      const messages={401:'Secret Key BayarGo ditolak. Hubungi admin.',403:'Merchant BayarGo tidak memiliki izin pembayaran.',429:'BayarGo membatasi request. Coba cek kembali nanti.'};
      throw fail(502,messages[response.status]||'BayarGo HTTP '+response.status+'. Coba cek pesanan yang sama.');
    }
    const result=await response.json();
    if (!result?.payment) throw Error('Invalid response');
    return result.payment;
  } catch(e) {if(e.statusCode===502)throw e;throw fail(502,'BayarGo belum merespons dengan benar. Coba periksa lagi dengan pesanan yang sama.')}
}

// Only pending GoPay QRIS is cancellable; never cancel a processing refund.
export async function cancelPendingPayment(order,{secret,request=gatewayRequest,apply,automatic=false,now=Date.now()}){
  if(!order.provider_id)throw fail(409,'ID pembayaran belum tersedia');
  const path='/payments/'+encodeURIComponent(order.provider_id);
  const check=async()=>{const p=verifiedPayment(order,await request(path,{secret}));await apply(order,p);return p};
  const current=await check();
  if(current.status!=='pending')return current;
  const deadline=paymentExpiry(current.expires_at);
  const expiry=deadline?Date.parse(deadline.replace(' ','T')+'Z'):Date.parse(order.expires_at);
  if(automatic&&(!Number.isFinite(expiry)||expiry>now))return current;
  if(current.provider!=='gopay'){
    if(automatic)return current;
    throw fail(409,'Metode pembayaran ini tidak mendukung pembatalan melalui BayarGo');
  }
  let cancellationError;
  try{await request(path+'/cancel',{method:'POST',secret,key:'cancel-'+order.id})}catch(e){cancellationError=e}
  // Detail is authoritative, including a payment racing with cancellation.
  const final=await check();
  if(final.status==='pending'&&!automatic)throw cancellationError||fail(409,'Pembatalan belum dikonfirmasi BayarGo');
  return final;
}

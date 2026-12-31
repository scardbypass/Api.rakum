import {methodById} from './payment-methods.js';
// BayarGO Core API: https://docs.bayargo.id/openapi/core-api.yaml
const BASE = 'https://api.bayargo.id';
const fail = (statusCode, message) => Object.assign(new Error(message), {statusCode});
export const gatewayEnabled = () => process.env.BAYARGO_ENABLED === 'true' && !!process.env.BAYARGO_SECRET_KEY;
// QRIS requires an explicit provider. GoPay is the default because the
// existing cancellation flow supports it. Merchant availability may differ.
export function qrisProvider(value=process.env.BAYARGO_QRIS_PROVIDER||'gopay') {
  if(!['gopay','shopeepay','mandiri'].includes(value))throw fail(409,'Provider QRIS BayarGo tidak valid. Hubungi admin.');
  return value;
}
export function checkoutQrisProvider(order,configuredProvider) {
  return qrisProvider(order.checkout_provider||configuredProvider);
}
export function qrisPaymentBody(order,provider=qrisProvider()) {
  return {amount:order.amount,currency:'IDR',payment_method:'qris',provider:qrisProvider(provider),merchant_reference_id:order.id};
}
export function validatePlan(body) {
  const {days,price,active} = body || {};
  if (!Number.isInteger(days)||days<1||days>3650||!Number.isInteger(price)||price<1||price>100000000||typeof active!=='boolean') throw fail(400,'Durasi, harga atau status paket tidak valid');
  return {days,price,active};
}
export function verifiedPayment(order,p) {
  const expected=order.checkout_method?methodById(order.checkout_method):null;
  if(order.checkout_method&&!expected)throw fail(502,'Metode invoice tidak dikenal');
  const expectedCode=expected?.code||'qris';
  const expectedProvider=expected?.provider||order.checkout_provider;
  if (!p || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(p.id||'') || p.merchant_reference_id!==order.id ||
      (order.provider_id && order.provider_id!==p.id) || p.amount!==order.amount ||
      p.currency!=='IDR' || p.payment_method_code!==expectedCode || (expectedProvider && p.provider!==expectedProvider)) throw fail(502,'Identitas atau nominal pembayaran tidak cocok');
  if (!['created','pending','paid','expired','settled','failed','cancelled','refund_processing','refund_failed','refunded'].includes(p.status)) throw fail(502,'Status pembayaran tidak dikenal');
  if (!Number.isSafeInteger(p.total_amount)||p.total_amount<order.amount||p.total_amount>2147483647||(order.total_amount!=null&&p.total_amount!==order.total_amount)) throw fail(502,'Total pembayaran tidak valid');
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
// Log only selected, bounded diagnostic fields. Never dump headers, raw bodies,
// payment QR data, credentials or an upstream payload into a client response.
function diagnosticText(value,credential){
  if(typeof value!=='string')return undefined;
  let clean=value;
  if(credential)clean=clean.split(credential).join('[redacted]');
  clean=clean.replace(/Bearer\s+[^\s,;]+/gi,'Bearer [redacted]')
    .replace(/(?:sk_|pk_|eyJ)[A-Za-z0-9_.-]+/g,'[redacted]')
    .replace(/https?:\/\/[^\s]+/gi,'[url]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[email]')
    .replace(/\b\d{8,}\b/g,'[number]')
    .replace(/[A-Za-z0-9_+=/-]{40,}/g,'[redacted]')
    .replace(/[\x00-\x1f\x7f]/g,' ').slice(0,240).trim();
  return clean||undefined;
}
export function gatewayDiagnostic(result,credential){
  if(!result||typeof result!=='object')return {};
  const error=result.error&&typeof result.error==='object'?result.error:{};
  const detail=typeof result.detail==='string'?result.detail:undefined;
  return {
    code:diagnosticText(error.code??result.code??result.error_code,credential),
    message:diagnosticText(error.message??result.message??result.error_description??detail??(typeof result.error==='string'?result.error:undefined),credential)
  };
}

export async function gatewayRequest(path,{method='GET',body,key,secret,fetcher=fetch}={}) {
  const credential=secret===undefined?(gatewayEnabled()?process.env.BAYARGO_SECRET_KEY:''):secret;
  if (!credential) throw fail(503,'Pembayaran BayarGo belum diaktifkan');
  let response;
  try {
    response=await fetcher(BASE+path,{method,headers:{Authorization:'Bearer '+credential,...(body?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000),redirect:'error'});
    if (!response.ok) {
      const messages={401:'Secret Key BayarGo ditolak. Hubungi admin.',403:'Merchant BayarGo tidak memiliki izin pembayaran.',409:'Konflik pembayaran BayarGo (409). Hubungi admin untuk memeriksa invoice yang sama. Jangan membuat invoice baru.',429:'BayarGo membatasi request. Coba cek kembali nanti.'};
      let detail={};try{detail=gatewayDiagnostic(await response.json(),credential)}catch{}
      const reference=body?.merchant_reference_id;
      console.warn(JSON.stringify({event:'bayargo.request_failed',upstream_status:response.status,operation:method==='POST'?(path==='/payments'?'create':'cancel'):'detail',...(typeof reference==='string'&&/^[0-9a-f-]{36}$/i.test(reference)?{invoice_id:reference}:{}),...detail}));
      if(detail.code==='payment_method_unavailable')throw fail(409,'Metode BayarGo sedang tidak tersedia. Hubungi admin atau coba lagi nanti dengan pesanan yang sama.');
      if(detail.code==='provider_required')throw fail(409,'Provider pembayaran wajib dikirim ke BayarGo. Hubungi admin untuk memeriksa konfigurasi.');
      throw fail(response.status===409?409:502,messages[response.status]||'BayarGo HTTP '+response.status+'. Coba cek pesanan yang sama.');
    }
    const result=await response.json();
    if (!result?.payment) throw Error('Invalid response');
    return result.payment;
  } catch(e) {if(e.statusCode===502||e.statusCode===409)throw e;throw fail(502,'BayarGo belum merespons dengan benar. Coba periksa lagi dengan pesanan yang sama.')}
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
  if(current.payment_method_code!=='qris'||current.provider!=='gopay'){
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

const fail=(statusCode,message)=>Object.assign(new Error(message),{statusCode});
export const PAYMENT_METHODS=Object.freeze([
 ['qris_mandiri','QRIS by Mandiri','qris','mandiri','QRIS'],
 ['qris_shopeepay','QRIS by ShopeePay','qris','shopeepay','QRIS'],
 ['qris_gopay','QRIS by GoPay','qris','gopay','QRIS'],
 ['bca_va','Virtual Account BCA','bca_va','gopay_va','Virtual Account'],
 ['bni_va','Virtual Account BNI','bni_va','gopay_va','Virtual Account'],
 ['bri_va','Virtual Account BRI','bri_va','gopay_va','Virtual Account'],
 ['bank_jago_transfer','Transfer Bank Jago','bank_jago_transfer','bank_jago','Transfer bank']
].map(([id,label,code,provider,group])=>Object.freeze({id,label,code,provider,group})));
export function methodById(id){return PAYMENT_METHODS.find(m=>m.id===id)}
export function validMethods(ids){
 if(!Array.isArray(ids)||ids.length>PAYMENT_METHODS.length||ids.some(id=>!methodById(id))||new Set(ids).size!==ids.length)throw fail(400,'Metode pembayaran tidak valid');
 return PAYMENT_METHODS.filter(m=>ids.includes(m.id)).map(m=>m.id);
}
export function decodeMethods(value,legacy){
 if(value==null)return methodById('qris_'+legacy)?['qris_'+legacy]:[];
 try{return validMethods(typeof value==='string'?JSON.parse(value):value)}catch{return []}
}
export function availableMethods(ids){return PAYMENT_METHODS.filter(m=>ids.includes(m.id))}
export function chooseMethod(requested,enabled){
 if(requested===undefined&&enabled.length===1)requested=enabled[0];
 if(!methodById(requested)||!enabled.includes(requested))throw fail(409,'Pilih metode pembayaran yang tersedia.');
 return methodById(requested);
}
// The public checkout does not ask the buyer to choose a provider. Preserve the
// merchant's saved QRIS preference where enabled, otherwise use an enabled channel.
export function defaultCheckoutMethod(config){
 const enabled=config.enabled_methods||[],preferred='qris_'+config.qris_provider;
 return chooseMethod(enabled.includes(preferred)?preferred:enabled[0],enabled);
}
export function orderMethod(order,legacy){
 const id=order.checkout_method||(order.checkout_provider?'qris_'+order.checkout_provider:legacy?'qris_'+legacy:null);
 const m=methodById(id);
 if(!m)throw fail(409,'Metode invoice belum diketahui. Hubungi admin.');
 return m;
}
export function paymentBody(order,method){
 return {amount:order.amount,currency:'IDR',payment_method:method.code,provider:method.provider,merchant_reference_id:order.id,metadata:{order_id:order.id}};
}
export function trustedPaymentUrl(value,qr=false){
 if(typeof value!=='string'||value.length>2048)return null;
 try{const u=new URL(value);
 if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
 if(qr)return u.hostname==='api.bayargo.id'&&u.pathname.startsWith('/payments/')?u.href:null;
 return ['pay.bayargo.id','app.bayargo.id'].includes(u.hostname)&&/^\/pay\/[^/]+/.test(u.pathname)?u.href:null;
 }catch{return null}
}
// Preserve only documented, bounded instructions; never render arbitrary gateway HTML.
export function paymentInstructions(p){
 const digits=v=>typeof v==='string'&&/^\d{4,32}$/.test(v)?v:null;
 if(['bca_va','bni_va','bri_va'].includes(p.payment_method_code)){
  const number=digits(p.virtual_account_number);
  return number?{virtual_account_number:number}:null;
 }
 if(p.payment_method_code==='bank_jago_transfer'){
  const v=p.payment_instructions;
  if(!v||!digits(v.recipient_account_number)||typeof v.recipient_name!=='string'||!v.recipient_name.trim()||v.recipient_name.length>160||!Number.isSafeInteger(v.payable_amount)||v.payable_amount!==p.total_amount)return null;
  return {recipient_account_number:v.recipient_account_number,recipient_name:v.recipient_name,payable_amount:v.payable_amount};
 }
 return null;
}

// Never construct a hosted invoice URL from a reference; use only the URL returned by BayarGo.
export function hostedCheckoutUrl(order, now=Date.now()) {
  if(order?.status!=='pending'||!order.provider_id||typeof order.payment_url!=='string')return null;
  const deadline=Date.parse(order.expires_at);
  if(Number.isFinite(deadline)&&deadline<=now)return null;
  try{
    const u=new URL(order.payment_url);
    if(u.protocol!=='https:'||u.username||u.password||u.port||!['pay.bayargo.id','app.bayargo.id'].includes(u.hostname)||!/^\/pay\/[^/]+/.test(u.pathname))return null;
    return u.href;
  }catch{return null}
}

export function selectCurrentInvoice(orders,selected){
  return (selected&&orders.find(o=>o.id===selected.id))||orders.find(o=>o.status==='pending')||null;
}

// Instructions are gateway-derived; don't trust local overrides or a mismatched transfer total.
export function invoiceInstructions(order){
 try{
  const v=typeof order.payment_instructions==='string'?JSON.parse(order.payment_instructions):order.payment_instructions;
  if(!v)return null;
  if(['bca_va','bni_va','bri_va'].includes(order.checkout_method)&&typeof v.virtual_account_number==='string'&&/^\d{4,32}$/.test(v.virtual_account_number))return {number:v.virtual_account_number};
  if(order.checkout_method==='bank_jago_transfer'&&typeof v.recipient_account_number==='string'&&/^\d{4,32}$/.test(v.recipient_account_number)&&typeof v.recipient_name==='string'&&Number.isSafeInteger(v.payable_amount)&&v.payable_amount===order.total_amount)return {number:v.recipient_account_number,name:v.recipient_name,amount:v.payable_amount};
 }catch{}
 return null;
}
export function invoiceMethodLabel(order){
 const labels={qris_mandiri:'QRIS by Mandiri',qris_shopeepay:'QRIS by ShopeePay',qris_gopay:'QRIS by GoPay',bca_va:'Virtual Account BCA',bni_va:'Virtual Account BNI',bri_va:'Virtual Account BRI',bank_jago_transfer:'Transfer Bank Jago'};
 const id=order.checkout_method||'qris_'+order.checkout_provider;
 return Object.hasOwn(labels,id)?labels[id]:'BayarGo QRIS';
}
export function canCancelInvoice(order){
 return order.status==='pending'&&!!order.provider_id&&(!order.checkout_method||order.checkout_method==='qris_gopay')&&(!order.checkout_provider||order.checkout_provider==='gopay');
}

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

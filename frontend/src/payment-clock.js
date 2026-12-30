// Use the timestamp from the gateway, adjusted by the server clock at response time.
export function remainingSeconds(expiresAt,now){
  if(typeof expiresAt!=='string'||!expiresAt)return null;
  const end=Date.parse(expiresAt);
  if(!Number.isFinite(end)||!Number.isFinite(now))return null;
  return Math.max(0,Math.ceil((end-now)/1000));
}
export function clockLabel(seconds){
  if(seconds===null)return '—';
  const h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60),s=seconds%60;
  return (h?h.toString().padStart(2,'0')+':':'')+[m,s].map(v=>String(v).padStart(2,'0')).join(':');
}

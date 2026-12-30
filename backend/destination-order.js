// Position is 1-based in the full catalog, including inactive entries.
export function moveDestination(ids,id,position){
 const fail=message=>Object.assign(new Error(message),{statusCode:400});
 if(!Number.isSafeInteger(id)||id<1||!Number.isSafeInteger(position)||position<1||position>ids.length)throw fail('Posisi destinasi tidak valid');
 const index=ids.indexOf(id);
 if(index<0)throw Object.assign(new Error('Destinasi tidak ditemukan'),{statusCode:404});
 const result=[...ids];result.splice(index,1);result.splice(position-1,0,id);return result;
}

// No source call for a route whose provider does not publish calendar quotas.
export function unavailableCalendar(month,today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date()),minBooking=1){
 const [y,m]=month.split('-').map(Number);
 return {month,quota_basis:'departure_date',source_note:'Pengecekan kuota belum diaktifkan atau belum terkonfirmasi.',checked_at:null,dates:Array.from({length:new Date(Date.UTC(y,m,0)).getUTCDate()},(_,i)=>{
  const start=new Date(Date.UTC(y,m-1,i+1)).toISOString().slice(0,10);
  return {start,end:start,status:start<today?'past':'unknown',quota:null,min_booking:minBooking,bookable:false};
 })};
}

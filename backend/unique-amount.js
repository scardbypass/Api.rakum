import {randomInt} from 'node:crypto';
export const MIN_UNIQUE_CODE=100;
export const MAX_UNIQUE_CODE=999;
// Price is in integer rupiah. The set includes active request amounts and any
// known payable totals in the candidate range. Never use amounts for fulfillment.
export function allocateUniqueAmount(price,orders,random=randomInt){
 if(!Number.isSafeInteger(price)||price<1||price>100000000)throw Error('Harga paket tidak valid');
 const occupied=new Set(orders.flatMap(o=>[o.amount,o.total_amount]).filter(Number.isSafeInteger));
 const available=[];
 for(let code=MIN_UNIQUE_CODE;code<=MAX_UNIQUE_CODE;code++)if(!occupied.has(price+code))available.push(code);
 if(!available.length)throw Object.assign(new Error('Nominal unik sedang penuh. Coba lagi setelah invoice lain selesai.'),{statusCode:503});
 const code=available[random(available.length)];
 return {code,amount:price+code};
}

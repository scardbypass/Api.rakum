import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAndReadPayment} from '../licenses.js';
import {methodById} from '../payment-methods.js';
const order={id:'389d8032-4fb8-401f-aab6-a8810dfd9b5a',amount:100000,checkout_method:'qris_mandiri',status:'pending'};
const payment={id:'a56a258a-c67e-48bb-aa67-1f415073dba9',merchant_reference_id:order.id,currency:'IDR',amount:100000,total_amount:100700,status:'pending',payment_method_code:'qris',provider:'mandiri'};
const url='https://app.bayargo.id/pay/invoice?si=opaque';
const method=methodById('qris_mandiri');
test('create retains required method and reads detail for missing hosted link, after persisting ID',async()=>{
 const events=[];
 await createAndReadPayment(order,method,{secret:'mock',request:async(path,opts)=>{
  events.push(path);if(path==='/payments'){assert.equal(opts.body.provider,'mandiri');assert.equal(opts.key,order.id);return payment}
  return {...payment,payment_url:url};
 },apply:async(o,p,opts)=>{events.push(opts?.detail===false?'persist':'detail');if(opts?.detail!==false){assert.equal(o.provider_id,payment.id);assert.equal(p.payment_url,url)}}});
 assert.deepEqual(events,['/payments','persist','/payments/'+payment.id,'detail']);
});
test('a returned official hosted link needs no second request for pending payment',async()=>{
 let requests=0;
 await createAndReadPayment(order,method,{request:async()=>{requests++;return {...payment,payment_url:url}},apply:async()=>{}});
 assert.equal(requests,1);
});
test('invalid or unavailable detail never causes another POST or credits an invoice',async()=>{
 for(const mode of ['fail','mismatch']){
  let requests=0,applied=0;
  await assert.rejects(createAndReadPayment(order,method,{request:async()=>{
    requests++;if(requests===1)return payment;
    if(mode==='fail')throw Error('network error');
    return {...payment,id:order.id,status:'paid'};
  },apply:async()=>{applied++}}));
  assert.equal(requests,2);assert.equal(applied,1);
 }
});

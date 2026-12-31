import test from 'node:test';
import assert from 'node:assert/strict';
import {allocateUniqueAmount} from '../unique-amount.js';
test('three digit code avoids active subtotals and known gateway totals',()=>{
 const occupied=[{amount:100100,total_amount:100101},{amount:100102,total_amount:null}];
 assert.deepEqual(allocateUniqueAmount(100000,occupied,()=>0),{code:103,amount:100103});
 assert.deepEqual(allocateUniqueAmount(100000,occupied,n=>n-1),{code:999,amount:100999});
});
test('exhausted amounts fail closed and invalid prices are rejected',()=>{
 const occupied=Array.from({length:900},(_,i)=>({amount:100100+i}));
 assert.throws(()=>allocateUniqueAmount(100000,occupied),{statusCode:503});
 assert.throws(()=>allocateUniqueAmount(-1,[]));
});

import {paymentBody,methodById} from '../payment-methods.js';
import {verifiedPayment} from '../bayargo.js';
test('gateway receives price plus code; a matching base price alone cannot activate license',()=>{
 const id='389d8032-4fb8-401f-aab6-a8810dfd9b5a';
 const order={id,amount:100123,unique_code:123,checkout_method:'qris_mandiri'};
 assert.equal(paymentBody(order,methodById('qris_mandiri')).amount,100123);
 const response={id:'a56a258a-c67e-48bb-aa67-1f415073dba9',merchant_reference_id:id,currency:'IDR',payment_method_code:'qris',provider:'mandiri',status:'paid',amount:100123,total_amount:100824};
 assert.equal(verifiedPayment(order,response),response);
 assert.throws(()=>verifiedPayment(order,{...response,amount:100000}));
});

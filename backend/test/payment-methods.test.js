import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PAYMENT_METHODS,methodById,validMethods,decodeMethods,chooseMethod,defaultCheckoutMethod,orderMethod,paymentBody,paymentInstructions,trustedPaymentUrl} from '../payment-methods.js';
import {verifiedPayment,cancelPendingPayment} from '../bayargo.js';
import {resolvePaymentSettings,validatePaymentSettings,publicPaymentSettings,adminPaymentSettings} from '../payment-config.js';
import {reserveLicenseOrder,applyPayment} from '../licenses.js';
import {invoiceInstructions,canCancelInvoice} from '../../frontend/src/payment-checkout.js';
const id='389d8032-4fb8-401f-aab6-a8810dfd9b5a',pid='a56a258a-c67e-48bb-aa67-1f415073dba9';
const base={id,amount:100000,user_id:7,days:30,status:'pending'};
const response={id:pid,merchant_reference_id:id,currency:'IDR',amount:100000,total_amount:100700,status:'paid'};
test('all seven documented channels use exact API mappings and reject mismatched payment',()=>{
 assert.equal(PAYMENT_METHODS.length,7);
 for(const m of PAYMENT_METHODS){
  const order={...base,checkout_method:m.id};
  assert.deepEqual(paymentBody(order,m),{amount:100000,currency:'IDR',payment_method:m.code,provider:m.provider,merchant_reference_id:id,metadata:{order_id:id}});
  const p={...response,payment_method_code:m.code,provider:m.provider};
  assert.equal(verifiedPayment(order,p),p);
  for(const change of [{provider:'wrong'},{payment_method_code:'wrong'},{amount:99999},{merchant_reference_id:'other'},{currency:'USD'},{total_amount:2147483648}])assert.throws(()=>verifiedPayment(order,{...p,...change}));
  assert.throws(()=>verifiedPayment({...order,total_amount:100701},p));
 }
});
test('settings allow multiple methods, never expose secret, and fail closed for invalid saved lists',()=>{
 const cfg=resolvePaymentSettings({mode:'bayargo',qris_provider:'mandiri',enabled_methods:'["qris_mandiri","bca_va"]'});
 cfg.secret='sk_test';
 assert.deepEqual(publicPaymentSettings(cfg).methods.map(m=>m.id),['qris_mandiri','bca_va']);
 assert.equal(Object.hasOwn(adminPaymentSettings(cfg),'secret'),false);
 assert.deepEqual(decodeMethods(null,'mandiri'),['qris_mandiri']);
 assert.deepEqual(decodeMethods('[]','mandiri'),[]);
 assert.deepEqual(decodeMethods('["__proto__"]','mandiri'),[]);
 for(const invalid of [null,{},['qris_mandiri','qris_mandiri'],['__proto__'],['unknown']])assert.throws(()=>validMethods(invalid));
 assert.throws(()=>validatePaymentSettings({mode:'bayargo',enabled_methods:[]},'sk_test','mandiri'));
 assert.deepEqual(validatePaymentSettings({mode:'bayargo',enabled_methods:['bri_va','qris_mandiri']},'sk_test','mandiri').enabled_methods,['qris_mandiri','bri_va']);
 assert.throws(()=>chooseMethod('bca_va',['qris_mandiri']));
 assert.throws(()=>chooseMethod(undefined,['qris_mandiri','bca_va']));
 assert.equal(chooseMethod(undefined,['qris_mandiri']).id,'qris_mandiri');
});
test('existing method stays fixed and historic QRIS invoice still verifies',()=>{
 assert.equal(orderMethod({checkout_method:'bri_va'},'mandiri').id,'bri_va');
 assert.equal(orderMethod({checkout_provider:'gopay'},'mandiri').id,'qris_gopay');
 assert.equal(verifiedPayment(base,{...response,payment_method_code:'qris'}).id,pid);
 assert.throws(()=>verifiedPayment(base,{...response,payment_method_code:'bca_va',provider:'gopay_va'}));
});
test('official URLs only and VA/Jago instructions validated with exact total',()=>{
 assert.equal(trustedPaymentUrl('https://pay.bayargo.id/pay/demo'),'https://pay.bayargo.id/pay/demo');
 assert.equal(trustedPaymentUrl('https://api.bayargo.id/payments/demo/qris.png',true),'https://api.bayargo.id/payments/demo/qris.png');
 for(const url of ['https://pay.bayargo.id.evil.example/pay/demo','https://pay.bayargo.id:444/pay/demo','https://u@pay.bayargo.id/pay/demo','http://pay.bayargo.id/pay/demo','https://evil.example/pay/demo'])assert.equal(trustedPaymentUrl(url),null);
 assert.deepEqual(paymentInstructions({payment_method_code:'bca_va',virtual_account_number:'000123456789'}),{virtual_account_number:'000123456789'});
 const p={payment_method_code:'bank_jago_transfer',total_amount:100008,payment_instructions:{recipient_account_number:'00123456789',recipient_name:'Merchant',payable_amount:100008,ignored:'untrusted'}};
 const instructions=paymentInstructions(p);
 assert.deepEqual(instructions,{recipient_account_number:'00123456789',recipient_name:'Merchant',payable_amount:100008});
 assert.equal(paymentInstructions({...p,total_amount:100009}),null);
 assert.deepEqual(invoiceInstructions({checkout_method:'bank_jago_transfer',total_amount:100008,payment_instructions:JSON.stringify(instructions)}),{number:'00123456789',name:'Merchant',amount:100008});
 assert.equal(invoiceInstructions({checkout_method:'bank_jago_transfer',total_amount:100009,payment_instructions:instructions}),null);
});
test('VA cancellation never sends POST, even with a matching provider',async()=>{
 const order={...base,checkout_method:'bca_va',provider_id:pid};
 let calls=0;
 await assert.rejects(cancelPendingPayment(order,{request:async()=>{calls++;return {...response,status:'pending',payment_method_code:'bca_va',provider:'gopay_va'}},apply:async()=>{}}),{statusCode:409});assert.equal(calls,1);
 assert.equal(canCancelInvoice(order),false);
});
function fakeReservation({existing,pending,inserted=1,occupied=[]}={}){
 const calls=[];
 return {calls,pool:{getConnection:async()=>({beginTransaction:async()=>calls.push('begin'),execute:async(sql,args)=>{
  calls.push({sql,args});
  if(sql.includes('GET_LOCK'))return [[{acquired:1}]];
  if(sql.includes('RELEASE_LOCK'))return [[{released:1}]];
  if(sql.startsWith('SELECT id,price,days'))return [inserted?[{id:1,price:100000,days:30}]:[]];
  if(sql.startsWith('SELECT amount,total_amount'))return [occupied];
  if(sql.startsWith('SELECT id FROM users'))return [[{id:7}]];
  if(sql.startsWith('SELECT id,user_id'))return [[existing].filter(Boolean)];
  if(sql.startsWith('SELECT id FROM license_orders'))return [[pending].filter(Boolean)];
  if(sql.startsWith('INSERT INTO license_orders'))return [{affectedRows:inserted}];
  assert.fail(sql);
 },commit:async()=>calls.push('commit'),rollback:async()=>calls.push('rollback'),release:()=>calls.push('release')})}};
}
test('reserve uses a user row lock, server plan price, rejects duplicate pending and another owner',async()=>{
 const f=fakeReservation();await reserveLicenseOrder(f.pool,7,id,1,methodById('bca_va'));
 assert.ok(f.calls.some(v=>v.sql?.includes('GET_LOCK')));assert.ok(f.calls.some(v=>v.sql?.includes('FROM plans')&&v.sql.includes('FOR UPDATE')));const insert=f.calls.find(v=>v.sql?.startsWith('INSERT INTO license_orders'));assert.deepEqual(insert.args.slice(0,4),[id,7,1,30]);assert.equal(insert.args[4],100000+insert.args[5]);assert.ok(insert.args[5]>=100&&insert.args[5]<=999);assert.deepEqual(insert.args.slice(6),[null,'bca_va']);
 const p=fakeReservation({pending:{id:'another'}});await assert.rejects(reserveLicenseOrder(p.pool,7,id,1,methodById('bca_va')),{statusCode:409});assert.ok(p.calls.includes('rollback'));
 const foreign=fakeReservation({existing:{id,user_id:8,plan_id:1}});await assert.rejects(reserveLicenseOrder(foreign.pool,7,id,1,methodById('bca_va')),{statusCode:409});
 const same=fakeReservation({existing:{id,user_id:7,plan_id:1}});await reserveLicenseOrder(same.pool,7,id,1,methodById('bca_va'));assert.ok(!same.calls.some(v=>v.sql?.startsWith('INSERT')));
 const disabled=fakeReservation({inserted:0});await assert.rejects(reserveLicenseOrder(disabled.pool,7,id,1,methodById('bca_va')),{statusCode:404});
});
test('verified non-QRIS payment activates exactly once, only after detail confirmation',async()=>{
 let current={...base,checkout_method:'bca_va'},extension=0;
 const pool={getConnection:async()=>({beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},release:()=>{},execute:async(sql,args)=>{
  if(sql.startsWith('SELECT id FROM users'))return [[{id:7}]];
  if(sql.startsWith('SELECT * FROM license_orders'))return [[{...current}]];
  if(sql.startsWith('UPDATE license_orders SET status=')){current.status=args[0];current.provider_id=args[1];current.total_amount=args[3];return [{affectedRows:1}]}
  if(sql.startsWith('UPDATE license_orders SET provider_status='))return [{affectedRows:1}];
  if(sql.startsWith('UPDATE users')){extension+=args[0];return [{affectedRows:1}]}
  assert.fail(sql);
 }})};
 const p={...response,payment_method_code:'bca_va',provider:'gopay_va'};
 await applyPayment(current,p,{detail:false,pool});assert.equal(extension,0);
 await applyPayment(current,p,{pool});await applyPayment(current,p,{pool});assert.equal(extension,30);
});

test('default checkout preserves saved Mandiri, never chooses a disabled method',()=>{
 assert.equal(defaultCheckoutMethod({qris_provider:'mandiri',enabled_methods:['qris_mandiri','qris_gopay']}).id,'qris_mandiri');
 assert.equal(defaultCheckoutMethod({qris_provider:'gopay',enabled_methods:['qris_mandiri']}).id,'qris_mandiri');
 assert.throws(()=>defaultCheckoutMethod({qris_provider:'gopay',enabled_methods:[]}));
});

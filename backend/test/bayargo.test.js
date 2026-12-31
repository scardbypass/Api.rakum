import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validatePlan,verifiedPayment,nextStatus,safeHttps,gatewayRequest,qrisProvider,qrisPaymentBody,checkoutQrisProvider} from '../bayargo.js';
const order={id:'389d8032-4fb8-401f-aab6-a8810dfd9b5a',amount:100000};
const payment={id:'a56a258a-c67e-48bb-aa67-1f415073dba9',merchant_reference_id:order.id,amount:100000,total_amount:101000,currency:'IDR',payment_method_code:'qris',status:'paid'};
test('admin validates typed package and allows disabling',()=>{assert.deepEqual(validatePlan({days:30,price:100000,active:false}),{days:30,price:100000,active:false});for(const b of [{days:0,price:100000,active:true},{days:30,price:-1,active:true},{days:30,price:1,active:'false'}])assert.throws(()=>validatePlan(b))});
test('trusted payment must match order, currency, method, amount and provider ID',()=>{assert.equal(verifiedPayment(order,payment),payment);for(const patch of [{amount:1},{currency:'USD'},{merchant_reference_id:'wrong'},{payment_method_code:'card'},{status:'success'},{total_amount:1}])assert.throws(()=>verifiedPayment(order,{...payment,...patch}));assert.throws(()=>verifiedPayment({...order,provider_id:'bad'},payment))});
test('fulfill only paid or settled',()=>{for(const s of ['paid','settled'])assert.equal(nextStatus(s),'paid');for(const s of ['created','pending','refund_processing','refund_failed'])assert.equal(nextStatus(s),'pending');for(const s of ['failed','expired','cancelled','refunded'])assert.equal(nextStatus(s),s)});
test('payment URLs require HTTPS and no embedded credentials',()=>{assert.equal(safeHttps('https://example.com/checkout'),'https://example.com/checkout');for(const v of ['javascript:alert(1)','http://example.com','https://a:b@example.com',null])assert.equal(safeHttps(v),null)});
test('create and detail request use correct endpoint and server-only secret (mock)',async()=>{process.env.BAYARGO_ENABLED='true';process.env.BAYARGO_SECRET_KEY='sk_mock_only';try{let calls=0;const fetcher=async(url,options)=>{calls++;assert.equal(options.headers.Authorization,'Bearer sk_mock_only');if(calls===1){assert.equal(url,'https://api.bayargo.id/payments');assert.equal(options.method,'POST');assert.equal(options.headers['Idempotency-Key'],order.id);assert.deepEqual(JSON.parse(options.body),{amount:100000,currency:'IDR',payment_method:'qris',merchant_reference_id:order.id})}else{assert.equal(url,'https://api.bayargo.id/payments/'+payment.id);assert.equal(options.method,'GET');assert.equal(options.headers['Idempotency-Key'],undefined)}return {ok:true,json:async()=>({payment})}};assert.deepEqual(await gatewayRequest('/payments',{method:'POST',key:order.id,body:{amount:100000,currency:'IDR',payment_method:'qris',merchant_reference_id:order.id},fetcher}),payment);assert.deepEqual(await gatewayRequest('/payments/'+payment.id,{fetcher}),payment);await assert.rejects(()=>gatewayRequest('/payments/'+payment.id,{fetcher:async()=>({ok:false,status:500})}),{statusCode:502})}finally{delete process.env.BAYARGO_ENABLED;delete process.env.BAYARGO_SECRET_KEY}});
test('disabled gateway refuses to send network request',async()=>{await assert.rejects(()=>gatewayRequest('/payments',{fetcher:()=>assert.fail('network call')}),{statusCode:503})});

test('409 conflict preserves the original invoice and logs sanitized provider reason',async()=>{
 const calls=[],logs=[],previous=console.warn;console.warn=value=>logs.push(JSON.parse(value));
 try{
  const secret='sk_private_test_only';
  await assert.rejects(gatewayRequest('/payments',{method:'POST',secret,key:order.id,body:{amount:100000,merchant_reference_id:order.id},fetcher:async(url,options)=>{
    calls.push(options.headers['Idempotency-Key']);
    return {ok:false,status:409,json:async()=>({error:{code:'CONFLICT',message:'Conflict with '+secret+' user@example.com'},private_payload:'never-print-me'})};
  }}),e=>e.statusCode===409&&e.message.includes('409')&&!e.message.includes(secret));
  assert.deepEqual(calls,[order.id]);assert.equal(logs[0].upstream_status,409);assert.equal(logs[0].invoice_id,order.id);
  assert.equal(logs[0].code,'CONFLICT');assert.match(logs[0].message,/Conflict with/);
  assert.doesNotMatch(JSON.stringify(logs),/sk_private_test_only|user@example.com|never-print-me/);
 }finally{console.warn=previous}
});
test('non-JSON 409 still reports a conflict without replacing idempotency key',async()=>{
 await assert.rejects(gatewayRequest('/payments',{method:'POST',key:order.id,secret:'sk_mock_only',fetcher:async()=>({ok:false,status:409,json:async()=>{throw Error('not JSON')}})}),{statusCode:409});
});
test('QRIS checkout always includes a valid explicit provider, preserving invoice reference',async()=>{
 for(const provider of ['gopay','shopeepay','mandiri']){
  const body=qrisPaymentBody(order,provider);
  assert.deepEqual(body,{amount:100000,currency:'IDR',payment_method:'qris',provider,merchant_reference_id:order.id});
  await gatewayRequest('/payments',{method:'POST',key:order.id,secret:'sk_mock',body,fetcher:async(_,options)=>{
   assert.equal(JSON.parse(options.body).provider,provider);assert.equal(options.headers['Idempotency-Key'],order.id);
   return {ok:true,json:async()=>({payment})};
  }});
 }
 assert.throws(()=>qrisProvider('unknown'),{statusCode:409});
 const previous=process.env.BAYARGO_QRIS_PROVIDER;
 try{delete process.env.BAYARGO_QRIS_PROVIDER;assert.equal(qrisPaymentBody(order).provider,'gopay');process.env.BAYARGO_QRIS_PROVIDER='mandiri';assert.equal(qrisPaymentBody(order).provider,'mandiri');}
 finally{if(previous===undefined)delete process.env.BAYARGO_QRIS_PROVIDER;else process.env.BAYARGO_QRIS_PROVIDER=previous;}
});
test('provider errors are actionable conflicts and do not trigger replacement invoice or retry',async()=>{
 for(const [status,code,expected] of [[400,'provider_required','wajib'],[409,'payment_method_unavailable','tidak tersedia']]){
  let calls=0;
  await assert.rejects(gatewayRequest('/payments',{method:'POST',key:order.id,secret:'sk_mock',body:qrisPaymentBody(order,'gopay'),fetcher:async()=>{
   calls++;return {ok:false,status,json:async()=>({error:{code,message:'private upstream message'}})};
  }}),e=>e.statusCode===409&&e.message.includes(expected)&&!e.message.includes('private upstream'));
  assert.equal(calls,1);
 }
});
test('retry keeps the original checkout provider when merchant configuration changes',()=>{
 assert.equal(checkoutQrisProvider({...order,checkout_provider:'mandiri'},'gopay'),'mandiri');
 assert.equal(checkoutQrisProvider({...order,checkout_provider:null},'shopeepay'),'shopeepay');
});

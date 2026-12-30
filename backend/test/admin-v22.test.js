import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cancelPendingPayment,gatewayRequest} from '../bayargo.js';
import {validateRoleChange} from '../admin-users.js';
const order={id:'389d8032-4fb8-401f-aab6-a8810dfd9b5a',provider_id:'a56a258a-c67e-48bb-aa67-1f415073dba9',amount:100000};
const pending={id:order.provider_id,merchant_reference_id:order.id,amount:100000,total_amount:101000,currency:'IDR',payment_method_code:'qris',provider:'gopay',status:'pending',expires_at:'2026-12-04T10:30:00Z'};
async function scenario(first,final,options={}){
 const calls=[],applied=[];
 const result=await cancelPendingPayment(order,{secret:'sk_mock',request:async(path,args)=>{calls.push({path,...args});return calls.length===1?first:final},apply:async(_,p)=>applied.push(p.status),...options});
 return {calls,applied,result};
}
test('manual cancel verifies pending, POST with stable key, verifies detail',async()=>{
 const r=await scenario(pending,{...pending,status:'cancelled'});
 assert.equal(r.calls.length,3);assert.equal(r.calls[1].method,'POST');assert.equal(r.calls[1].key,'cancel-'+order.id);assert.equal(r.calls[1].body,undefined);assert.equal(r.result.status,'cancelled');
});
test('never cancel paid, processing refunds or newly created orders',async()=>{
 for(const status of ['paid','refund_processing','created','expired'])assert.equal((await scenario({...pending,status},null)).calls.length,1);
});
test('automatic cancellation only after verified provider deadline',async()=>{
 assert.equal((await scenario(pending,null,{automatic:true,now:Date.parse('2026-12-04T10:00:00Z')})).calls.length,1);
 assert.equal((await scenario(pending,{...pending,status:'cancelled'},{automatic:true,now:Date.parse('2026-12-04T11:00:00Z')})).calls.length,3);
 assert.equal((await scenario({...pending,expires_at:null},null,{automatic:true})).calls.length,1);
});
test('unsupported QR provider is not cancelled',async()=>{
 await assert.rejects(scenario({...pending,provider:'shopeepay'},null),{statusCode:409});
 assert.equal((await scenario({...pending,provider:'shopeepay'},null,{automatic:true})).calls.length,1);
});
test('cancel header is present without JSON body',async()=>{
 await gatewayRequest('/payments/id/cancel',{method:'POST',secret:'mock',key:'cancel-12345',fetcher:async(_,args)=>{assert.equal(args.headers['Idempotency-Key'],'cancel-12345');assert.equal(args.body,undefined);return {ok:true,json:async()=>({payment:pending})}}});
});
test('admin role changes allowed on other accounts; self, invalid role and revoked actor blocked',()=>{
 const admin={id:1,role:'admin',suspended:0},user={id:2,role:'user'};
 assert.doesNotThrow(()=>validateRoleChange(admin,user,{role:'admin'}));
 assert.doesNotThrow(()=>validateRoleChange(admin,{...user,role:'admin'},{role:'user'}));
 assert.throws(()=>validateRoleChange(admin,admin,{role:'user'}),{statusCode:403});
 assert.throws(()=>validateRoleChange(admin,user,{role:'root'}),{statusCode:400});
 assert.throws(()=>validateRoleChange({...admin,suspended:1},user,{role:'admin'}),{statusCode:403});
});

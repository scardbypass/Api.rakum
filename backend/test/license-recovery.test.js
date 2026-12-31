import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyPayment,paymentTransition} from '../licenses.js';
import {resolvePaymentSettings,adminPaymentSettings} from '../payment-config.js';
import {gatewayRequest} from '../bayargo.js';
const order={id:'389d8032-4fb8-401f-aab6-a8810dfd9b5a',amount:100000,days:30,user_id:1,provider_id:null,status:'pending'};
const payment={id:'a56a258a-c67e-48bb-aa67-1f415073dba9',merchant_reference_id:order.id,amount:100000,total_amount:101000,currency:'IDR',payment_method_code:'qris',status:'paid'};
function fakePool({failExtend=false,initial={}}={}){
 let current={...order,...initial},snapshot,days=0,commits=0,rollbacks=0;
 const pool={getConnection:async()=>({
   beginTransaction:async()=>{snapshot={current:{...current},days}},
   execute:async(sql,args)=>{
     if(sql.startsWith('SELECT'))return [[{...current}]];
     if(sql.startsWith('UPDATE license_orders SET status=')){current.status=args[0];current.provider_id=args[1];current.provider_status=args[2];current.expires_at=args[7]??current.expires_at;if(sql.includes("archived_at=IF")&&(["pending","paid","refunded"].includes(args[9])||["paid","settled","refunded"].includes(args[10])))current.archived_at=null;return [{affectedRows:1}]}
     if(sql.startsWith('UPDATE license_orders SET provider_status=')){current.provider_status=args[0];current.expires_at=args[1]??current.expires_at;return [{affectedRows:1}]}
     if(sql.startsWith('UPDATE users')){if(failExtend)throw Error('DB write failed');days+=args[0];return [{affectedRows:1}]}
     assert.fail(sql);
   },
   commit:async()=>{commits++},
   rollback:async()=>{rollbacks++;current=snapshot.current;days=snapshot.days},
   release:()=>{}
 })};
 return {pool,state:()=>({current,days,commits,rollbacks})};
}
test('create response paid reserves provider ID but GET detail alone grants 30 days, once',async()=>{
 const f=fakePool();
 await applyPayment(order,payment,{detail:false,pool:f.pool});
 assert.equal(f.state().days,0);assert.equal(f.state().current.status,'pending');assert.equal(f.state().current.provider_id,payment.id);
 await applyPayment(order,payment,{pool:f.pool});await applyPayment(order,payment,{pool:f.pool});
 assert.equal(f.state().days,30);assert.equal(f.state().current.status,'paid');
 await applyPayment(order,{...payment,status:'refunded'},{pool:f.pool});
 assert.equal(f.state().days,30);assert.equal(f.state().current.provider_status,'refunded');
});
test('license update rolls back when user extension fails',async()=>{
 const f=fakePool({failExtend:true});await assert.rejects(applyPayment(order,payment,{pool:f.pool}));
 assert.equal(f.state().current.status,'pending');assert.equal(f.state().days,0);assert.equal(f.state().rollbacks,1);
});
test('reject incorrect provider references or amounts before lock/fulfillment',async()=>{
 const pool={getConnection:()=>assert.fail('unexpected DB operation')};
 for(const patch of [{id:'------------------------------------'},{merchant_reference_id:'other'},{amount:10}])await assert.rejects(applyPayment(order,{...payment,...patch},{pool}));
});
test('stale pending does not reopen terminal orders; refunded order never grants days',()=>{
 assert.equal(paymentTransition('expired','pending',true),'expired');
 assert.equal(paymentTransition('refunded','paid',true),'refunded');
 assert.equal(paymentTransition('pending','paid',false),'pending');
});
test('broken encrypted key permits admin recovery without falling back to another merchant',()=>{
 const cfg=resolvePaymentSettings({mode:'bayargo',secret_encrypted:'corrupted'});
 assert.equal(cfg.secret,'');assert.equal(adminPaymentSettings(cfg).secret_error,true);assert.equal(adminPaymentSettings(cfg).enabled,false);
});
test('gateway auth denial is safe error, not Vista session logout',async()=>{
 await assert.rejects(gatewayRequest('/payments',{secret:'sk_mock',fetcher:async()=>({ok:false,status:401})}),e=>e.statusCode===502&&e.message.includes('Secret Key'));
});

test('persist provider deadline on create/detail and preserve it when omitted',async()=>{
 const f=fakePool();
 await applyPayment(order,{...payment,status:'pending',expires_at:'2026-12-04T10:30:00Z'},{detail:false,pool:f.pool});
 assert.equal(f.state().current.expires_at,'2026-12-04 10:30:00.000');
 await applyPayment(order,{...payment,status:'pending'},{pool:f.pool});
 assert.equal(f.state().current.expires_at,'2026-12-04 10:30:00.000');
 await applyPayment(order,{...payment,status:'expired'},{pool:f.pool});
 assert.equal(f.state().current.status,'expired');assert.equal(f.state().days,0);
});

test('late confirmed payment restores archived invoice and extends once',async()=>{
 const f=fakePool({initial:{status:'expired',archived_at:'2026-12-30',provider_id:payment.id}});
 await applyPayment(order,payment,{pool:f.pool});
 await applyPayment(order,payment,{pool:f.pool});
 assert.equal(f.state().current.archived_at,null);
 assert.equal(f.state().days,30);
});

test('recovered pending payment reopens a locally closed unlinked invoice',async()=>{
 const f=fakePool({initial:{status:'cancelled',provider_id:null,archived_at:'2026-12-30'}});
 await applyPayment(order,{...payment,status:'pending'},{pool:f.pool});
 assert.equal(f.state().current.status,'pending');
 assert.equal(f.state().current.archived_at,null);
 assert.equal(f.state().days,0);
});

test('late recovery from automatic local expiry reopens pending PG or fulfills verified paid once',async()=>{
 const f=fakePool({initial:{status:'expired',provider_id:null}});
 await applyPayment(order,{...payment,status:'pending'},{pool:f.pool});
 assert.equal(f.state().current.status,'pending');
 await applyPayment(order,payment,{pool:f.pool});
 await applyPayment(order,payment,{pool:f.pool});
 assert.equal(f.state().days,30);
});

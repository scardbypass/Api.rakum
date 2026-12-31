import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canCancelUnlinked,cancelUnlinked} from '../license-unlinked.js';
const now=Date.parse('2026-12-31T00:00:00Z');
const id='389d8032-4fb8-401f-aab6-a8810dfd9b5a';
const old={id,status:'pending',created_at:new Date(now-60*60*1000),provider_id:null,provider_status:null,paid_at:null};
function fake(initial=old,{failAudit=false}={}){
  let order={...initial},audit=[],snapshot;
  const pool={getConnection:async()=>({
    beginTransaction:async()=>{snapshot=structuredClone({order,audit})},
    execute:async(sql,args)=>{
      if(sql.startsWith('SELECT')){assert.match(sql,/FOR UPDATE/);return [[{...order}]]}
      if(sql.startsWith('UPDATE')){assert.equal(args[0],id);order.status='cancelled';order.archived_at=sql.includes('archived_at=UTC_TIMESTAMP')?'now':null;return [{affectedRows:1}]}
      if(sql.startsWith('INSERT INTO audit_logs')){if(failAudit)throw Error('audit write failed');audit.push(args);return [{affectedRows:1}]}
      assert.fail(sql);
    },
    commit:async()=>{},rollback:async()=>{({order,audit}=snapshot)},release:()=>{}
  })};
  return {pool,state:()=>({order,audit})};
}
test('old unlinked invoice is eligible; live, linked, paid or QR-bearing invoices are not',()=>{
  assert.equal(canCancelUnlinked(old,now),true);
  for(const patch of [{created_at:new Date(now-1000)},{created_at:'invalid'},{status:'paid'},{status:'refunded'},{provider_id:'pg'},{provider_status:'pending'},{paid_at:new Date(now)},{qris_payload:'qr'},{payment_url:'url'},{qris_image_url:'qr-image'},{archived_at:new Date(now)}]){
    assert.equal(canCancelUnlinked({...old,...patch},now),false);
  }
});
test('admin can close and hide only after merchant confirmation',async()=>{
  const f=fake();
  await assert.rejects(cancelUnlinked(f.pool,7,id,{archive:true},now),{statusCode:400});
  assert.equal(f.state().order.status,'pending');
  assert.deepEqual(await cancelUnlinked(f.pool,7,id,{verified_no_payment:true,archive:true},now),{ok:true,status:'cancelled',archived:true});
  assert.equal(f.state().order.archived_at,'now');
  assert.deepEqual(f.state().audit,[[7,'license.cancel_unlinked_verified',id],[7,'license.archive',id]]);
});
test('cancellation without hide permits later archive, and audit failure rolls back',async()=>{
  const f=fake();await cancelUnlinked(f.pool,7,id,{verified_no_payment:true,archive:false},now);
  assert.equal(f.state().order.status,'cancelled');assert.equal(f.state().order.archived_at,null);
  const broken=fake(old,{failAudit:true});
  await assert.rejects(cancelUnlinked(broken.pool,7,id,{verified_no_payment:true,archive:true},now),/audit write failed/);
  assert.equal(broken.state().order.status,'pending');
});
test('a payment linked between UI display and cancel is rejected',async()=>{
  const f=fake({...old,provider_id:'found'});
  await assert.rejects(cancelUnlinked(f.pool,7,id,{verified_no_payment:true,archive:true},now),{statusCode:409});
  assert.equal(f.state().order.status,'pending');
});

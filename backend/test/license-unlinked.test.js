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

test('local checkout expires exactly at 20 minutes only without payment evidence',async()=>{
 const {UNLINKED_WAIT_MS,checkoutDeadlineSql}=await import('../license-unlinked.js');
 assert.equal(UNLINKED_WAIT_MS,1200000);
 assert.equal(canCancelUnlinked({...old,created_at:new Date(now-1199999)},now),false);
 assert.equal(canCancelUnlinked({...old,created_at:new Date(now-1200000)},now),true);
 assert.match(checkoutDeadlineSql,/INTERVAL 20 MINUTE/);
});
test('expiry sweep is scoped, skips inflight checkout and uses conditional update',async()=>{
 const {expireDueUnlinked}=await import('../license-unlinked.js');
 const inflight='a56a258a-c67e-48bb-aa67-1f415073dba9';
 const running=new Map([[inflight,Promise.resolve()]]);
 const calls=[];
 const result=await expireDueUnlinked(async(sql,args)=>{
   calls.push({sql,args});
   if(sql.startsWith('SELECT'))return [{id:inflight},{id}];
   assert.equal(running.has(inflight),true);
   return {affectedRows:1};
 },running,{userId:7});
 assert.equal(result,1);assert.equal(calls.length,2);
 assert.match(calls[0].sql,/user_id=\?/);assert.deepEqual(calls[0].args,[7]);
 assert.deepEqual(calls[1].args,[id]);
 for(const field of ["status='pending'","provider_id IS NULL","provider_status IS NULL","paid_at IS NULL","qris_payload IS NULL","payment_url IS NULL","INTERVAL 20 MINUTE"])assert.ok(calls[1].sql.includes(field));
 assert.equal(running.has(id),false);
});
test('expiry update does not change status if gateway linked while selecting',async()=>{
 const {expireDueUnlinked}=await import('../license-unlinked.js');
 assert.equal(await expireDueUnlinked(async sql=>sql.startsWith('SELECT')?[{id}]:{affectedRows:0},new Map()),0);
});

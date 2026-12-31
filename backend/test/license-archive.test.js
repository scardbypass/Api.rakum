import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canArchive,changeArchive} from '../license-archive.js';
const a='389d8032-4fb8-401f-aab6-a8810dfd9b5a', b='a56a258a-c67e-48bb-aa67-1f415073dba9';
const invoice=(id,status='expired',extra={})=>({id,status,provider_id:'provider',provider_status:status,paid_at:null,archived_at:null,...extra});
function fake(orders){
  let records=structuredClone(orders),audit=[],snapshot;
  const pool={getConnection:async()=>({
    beginTransaction:async()=>{snapshot=structuredClone({records,audit})},
    execute:async(sql,args)=>{
      if(sql.startsWith('SELECT')){assert.match(sql,/FOR UPDATE/);return [records.filter(o=>args.includes(o.id))]}
      if(sql.startsWith('UPDATE')){records.find(o=>o.id===args[0]).archived_at=sql.includes('UTC_TIMESTAMP')?'now':null;return [{affectedRows:1}]}
      if(sql.startsWith('INSERT INTO audit_logs')){audit.push(args);return [{affectedRows:1}]}
      assert.fail(sql);
    },
    commit:async()=>{},rollback:async()=>{({records,audit}=snapshot)},release:()=>{}
  })};
  return {pool,state:()=>({records,audit})};
}
test('only unpaid terminal invoices with consistent provider status can be archived',()=>{
  for(const status of ['expired','cancelled','failed'])assert.equal(canArchive(invoice(a,status)),true);
  for(const status of ['pending','paid','refunded'])assert.equal(canArchive(invoice(a,status)),false);
  for(const provider_status of ['pending','settled','paid','refunded','unknown',null])assert.equal(canArchive(invoice(a,'expired',{provider_status})),false);
  assert.equal(canArchive(invoice(a,'expired',{paid_at:'2027-01-01'})),false);
  assert.equal(canArchive(invoice(a,'expired',{provider_id:null,provider_status:null,payment_instructions:'{}'})),false);
});
test('batch archives, audits, deduplicates and restores without deleting',async()=>{
  const f=fake([invoice(a),invoice(b,'cancelled')]);
  assert.deepEqual(await changeArchive(f.pool,7,{ids:[a,b,a.toUpperCase()],action:'archive'}),{ok:true,changed:2});
  assert.equal(f.state().records.length,2);
  assert.equal(f.state().audit.length,2);
  assert.equal((await changeArchive(f.pool,7,{ids:[a,b],action:'archive'})).changed,0);
  assert.equal((await changeArchive(f.pool,7,{ids:[a,b],action:'restore'})).changed,2);
  assert.ok(f.state().records.every(o=>o.archived_at===null));
  assert.equal(f.state().audit.length,4);
});
test('mixed pending or paid selection fails atomically',async()=>{
  for(const status of ['pending','paid','refunded']){
    const f=fake([invoice(a),invoice(b,status)]);
    await assert.rejects(changeArchive(f.pool,7,{ids:[a,b],action:'archive'}),{statusCode:409});
    assert.ok(f.state().records.every(o=>!o.archived_at));
    assert.equal(f.state().audit.length,0);
  }
});
test('invalid request or missing invoice cannot change history',async()=>{
  const f=fake([invoice(a)]);
  for(const body of [{ids:[],action:'archive'},{ids:[a],action:'delete'},{ids:['x'],action:'archive'},{ids:Array(101).fill(a),action:'archive'}])await assert.rejects(changeArchive(f.pool,7,body),{statusCode:400});
  await assert.rejects(changeArchive(f.pool,7,{ids:[a,b],action:'archive'}),{statusCode:404});
  assert.equal(f.state().audit.length,0);
});

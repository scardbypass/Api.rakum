import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateSourceConfig,probe,monthQuota} from '../adapter.js';
const uid='019c4fa3-f8a2-7016-8350-26012c9090dd';
const cfg=validateSourceConfig({adapter:'ayo',uid_only:true,base:'https://wrong.example',quota:'/wrong'});
test('UID-only Ayo uses fixed source & no slug calendar',async()=>{
  assert.equal(cfg.base,'https://api.ayoketamannasional.kehutanan.go.id');
  assert.equal(cfg.calendar,null);assert.equal(cfg.ttl,300);
  const requests=[];
  const result=await monthQuota(cfg,{uid,slug:'ayo-import-gunung-kerinci',duration:2,min_booking:1},'2027-01',async(c,path,p,method,payload)=>{
    requests.push(p);assert.equal(path,'/transaksi/loket/list');assert.equal(method,'POST');assert.deepEqual(payload,{loket:'{uid}',tglStart:'{start}',tglEnd:'{end}'});return {success:true,data:[{sisa_kuota:0}]};
  },'2027-01-31');
  assert.equal(requests.length,1);assert.equal(requests[0].end,'2027-02-01');
  assert.equal(result.dates[30].status,'full');assert.equal(result.dates[30].quota,0);
  assert.equal(result.source_mode,'uid_only');assert.match(result.source_note,/penutupan/);
});
test('invalid UUID or response never becomes full',async()=>{
  await assert.rejects(probe(cfg,{uid:'fake'},()=>assert.fail('unexpected request')),/UID/);
  const r=await monthQuota(cfg,{uid,duration:1},'2027-01',async()=>({success:false}),'2027-01-31');
  assert.equal(r.dates[30].status,'error');assert.equal(r.dates[30].quota,null);
});
test('migration contains 47 unique supplied UUIDs, 31 groups, 22 enabled',()=>{
  const sql=readFileSync(new URL('../../migrations/020-ayo-uuid-catalog.sql',import.meta.url),'utf8');
  const rows=[...sql.matchAll(/^\('((?:[^']|'')*)','([^']+)','((?:[^']|'')*)','([0-9a-f-]{36})',(\d+),(\d+),([01])\)[,;]$/gm)];
  assert.equal(rows.length,47);assert.equal(new Set(rows.map(r=>r[4])).size,47);
  assert.equal(new Set(rows.map(r=>r[2])).size,31);
  assert.equal(rows.filter(r=>r[7]==='1').length,22);
  assert.match(sql,/NOT EXISTS \(SELECT 1 FROM counters l WHERE l.uid=i.uid COLLATE utf8mb4_unicode_ci\)/);
  assert.equal(rows[0][6],'2');
});

test('import uses explicit collation in staging table and all UUID/slug joins',()=>{
  const sql=readFileSync(new URL('../../migrations/020-ayo-uuid-catalog.sql',import.meta.url),'utf8');
  assert.match(sql,/SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci/);
  assert.match(sql,/DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci/);
  const comparisons=[...sql.matchAll(/(?:l\.uid=i\.uid|d2?\.slug=i\.slug)([^\n)]+)/g)];
  assert.equal(comparisons.length,5);
  for(const comparison of comparisons)assert.match(comparison[1],/^ COLLATE utf8mb4_unicode_ci/);
});

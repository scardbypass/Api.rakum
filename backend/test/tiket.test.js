import test from 'node:test';
import assert from 'node:assert/strict';
import {configOf,validateSourceConfig,monthQuota,probe} from '../adapter.js';
const config=validateSourceConfig({adapter:'tiket'});
const loc={slug:'98bcdd91-384d-4504-b098-a2117faca149',uid:'98c30791-509a-4fba-bff9-ba8a737c1b4f',duration:2,min_booking:2};
const fixture={message:'Success',data:[{date:'2027-01-01',kuota:805},{date:'2027-01-02',kuota:0},{date:'2027-01-03',kuota:1},{date:'2027-01-04',kuota:10}]};
test('one feed per month, daily quota, missing is unknown, Rakum threshold remains configurable',async()=>{
 let calls=0;
 const r=await monthQuota(config,loc,'2027-01',async(c,path,p,method,payload)=>{calls++;assert.equal(path,'/api/cart/ticket/show-quota');assert.equal(method,'POST');assert.equal(p.slug,loc.slug);assert.deepEqual(payload,{mountain_id:'{slug}',mountain_gate_id:'{uid}'});return fixture},'2027-01-01');
 assert.equal(calls,1);assert.equal(r.quota_basis,'departure_date');assert.equal(r.dates.length,31);assert.equal(r.dates[0].end,'2027-01-01');assert.deepEqual(r.dates.slice(0,5).map(x=>x.status),['available','full','full','limited','unknown']);assert.equal(r.dates[4].quota,null);assert.equal(r.dates[4].bookable,false);
});
test('invalid response is rejected; no fabricated availability',async()=>{
 for(const data of [[{date:'2027-02-30',kuota:3}],[{date:'2027-01-01',kuota:-1}],[{date:'2027-01-01',kuota:'5'}],[fixture.data[0],fixture.data[0]]])await assert.rejects(()=>monthQuota(config,loc,'2027-01',async()=>({message:'Success',data})));
 await assert.rejects(()=>probe(config,{...loc,uid:'bad'},async()=>fixture));
});
test('past dates and empty valid feed',async()=>{
 const r=await monthQuota(config,loc,'2027-01',async()=>({message:'Success',data:[]}),'2027-01-02');
 assert.equal(r.dates[0].status,'past');assert.equal(r.dates[1].status,'unknown');
 assert.deepEqual(await probe(config,{...loc,start:'2027-01-01'},async()=>fixture),{status:'available',quota:805});
 assert.equal(configOf({adapter:'tiket',base:'https://example.com'}).base,'https://api.tiketpendakian.com');
});
import {readFileSync} from 'node:fs';
test('catalog snapshot includes all returned mountains and gates and preserves source flags',()=>{
 const items=JSON.parse(readFileSync(new URL('./tiket-catalog.json',import.meta.url)));
 assert.equal(items.length,31);assert.equal(items.flatMap(x=>x.gates).length,49);
 assert.equal(items.flatMap(x=>x.gates).filter(x=>x.is_show_quota).length,4);
 assert.equal(new Set(items.map(x=>x.mountain.id)).size,31);
 for(const x of items)for(const g of x.gates)assert.equal(g.mountain_id,x.mountain.id);
});

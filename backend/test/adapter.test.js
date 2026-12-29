import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {configOf,probe,monthQuota} from '../adapter.js';
const fixture=JSON.parse(readFileSync(new URL('./calendar.json',import.meta.url)));const c=configOf({adapter:'ayo'});const l={uid:'test',slug:'test',duration:2};
test('calendar fixture + simulated quota',async()=>{const r=await monthQuota(c,l,'2027-01',async(c,path)=>path===c.calendar?fixture:{success:true,data:[{sisa_kuota:172}]},'2026-12-29');assert.equal(r.dates.length,31);assert.equal(r.dates[6].quota,172);assert.equal(r.dates[6].end,'2027-01-08');assert.equal(r.dates[0].status,'closed')});
test('custom mapping',async()=>assert.deepEqual(await probe(configOf({adapter:'custom',quotaPath:'data.remaining'}),{},async()=>({data:{remaining:0}})),{status:'full',quota:0}));
test('invalid mapping rejected',async()=>assert.rejects(probe(c,{},async()=>({success:true,data:[]}))));
test('negative quota rejected',async()=>assert.rejects(probe(c,{},async()=>({success:true,data:[{sisa_kuota:-1}]}))));
test('upstream failure is not full',async()=>{const r=await monthQuota(configOf({adapter:'custom',quotaPath:'q'}),l,'2027-01',async()=>{throw Error('timeout')},'2027-01-31');assert.equal(r.dates[30].status,'error');assert.equal(r.dates[30].quota,null)});

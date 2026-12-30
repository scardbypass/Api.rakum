import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSourceConfig,monthQuota,bimawariDates} from '../adapter.js';
const config=validateSourceConfig({adapter:'bimawari',base:'https://example.com',quota:'/fake'});
const loc={slug:'sumbing-dukuh-seman',uid:'bimawari-dukuh-seman',duration:2,min_booking:1};
const row=(tanggal,sisa,status='BUKA')=>({tanggal,sisa,kuota_total:100,status});
const fixture=[row('2027-01-01',88),row('2027-01-02',0),row('2027-01-03',98),row('2027-01-04',0,'TUTUP'),row('2027-01-31',100)];
const mock=(status='BUKA',data=fixture,calls=[])=>async(c,path,p,method)=>{calls.push(path);assert.equal(method,'GET');assert.equal(c.base,'https://visit.bimawari.com');return path===c.status?{status:'success',data:{STATUS_JALUR:status}}:{status:'success',data}};
test('two read-only requests, fixed host, daily quota, missing and outside window unknown',async()=>{
 const calls=[];
 const r=await monthQuota(config,loc,'2027-01',mock('BUKA',fixture,calls),'2026-12-30');
 assert.deepEqual(calls,['/api/public.php?action=status','/api/public.php?action=kuota']);
 assert.equal(r.dates.length,31);assert.equal(r.quota_basis,'departure_date');
 assert.equal(r.dates[0].quota,88);assert.equal(r.dates[0].end,'2027-01-01');
 assert.deepEqual(r.dates.slice(0,5).map(d=>d.status),['available','full','available','closed','unknown']);
 assert.equal(r.dates[30].status,'unknown');assert.equal(r.dates[4].bookable,false);
});
test('global closure only confirms current day; explicit dated closures preserved',async()=>{
 const r=await monthQuota(config,loc,'2027-01',mock('TUTUP'),'2027-01-02');
 assert.deepEqual(r.dates.slice(0,5).map(d=>d.status),['past','closed','unknown','closed','unknown']);
});
test('reject bad or duplicated source data instead of inventing availability',async()=>{
 for(const data of [[row('2027-02-30',4)],[row('2027-01-01',101)],[row('2027-01-01','4')],[row('2027-01-01',-1)],[fixture[0],fixture[0]]])await assert.rejects(()=>bimawariDates(config,mock('BUKA',data)));
 await assert.rejects(()=>bimawariDates(config,mock('INVALID')));
});

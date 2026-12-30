import test from 'node:test';
import assert from 'node:assert/strict';
import {monthFor,resolveCommand,formatCalendar,formatMenu,formatChecking,checkQuotaWithProgress} from '../whatsapp-commands.js';
const ds=[{id:1,name:'Gunung Semeru',alias:'Ranu Kumbolo'},{id:2,name:'Argopuro'},{id:3,name:'Gunung Salak 1'}];
const rs=[{id:1,destination_id:1,destination_name:'Ranu Kumbolo',name:'Ranupani',min_booking:2},{id:2,destination_id:2,destination_name:'Argopuro',name:'Bremi',min_booking:1},{id:3,destination_id:2,destination_name:'Argopuro',name:'Baderan',min_booking:1}];
const now=new Date('2026-12-31T16:00:00Z');
test('Jakarta current and next occurrence',()=>{assert.equal(monthFor(null,now),'2026-12');assert.equal(monthFor(3,now),'2027-03');assert.equal(monthFor(null,new Date('2026-12-31T17:00:00Z')),'2027-01')});
test('Rakum alias, default month, explicit month, numeric choice',()=>{assert.equal(resolveCommand('Rakum 3',ds,rs,null,now).month,'2027-03');assert.equal(resolveCommand('ranu kumbolo',ds,rs,null,now).route.id,1);assert.equal(resolveCommand('1',ds,rs,null,now).route.id,1)});
test('Argopuro route selection and exact destination with number',()=>{const r=resolveCommand('Argopuro 3',ds,rs,null,now);assert.equal(r.kind,'routes');assert.equal(r.routes.length,2);assert.equal(resolveCommand('brami',ds,rs,{id:2,month:r.month},now).month,'2027-03');assert.equal(resolveCommand('Bremi 4',ds,rs,{id:2,month:r.month},now).month,'2027-04');assert.equal(resolveCommand('Gunung Salak 1',ds,rs,null,now).destination.id,3)});
test('date range and minimum slots, distinguish unknown from closed',()=>{const out=formatCalendar(rs[0],'2027-02',{dates:[{start:'2027-02-28',end:'2027-03-01',status:'available',quota:1},{start:'2027-02-27',end:'2027-02-28',status:'unknown',quota:null},{start:'2027-02-26',end:'2027-02-27',status:'closed',quota:null}]});assert.match(out,/28\/02 – 01\/03  ·  FULL/);assert.match(out,/27\/02 – 28\/02  ·  —/);assert.match(out,/TUTUP/)});

test('short terrain names resolve with month, preserving Salak 1',()=>{
 const list=[...ds,{id:4,name:'Gunung Rinjani'},{id:5,name:'Bukit Raya'},{id:6,name:'Puncak Ahuawali'},{id:7,name:'Pucak Ciremai'}];
 assert.equal(resolveCommand('rinjani 3',list,rs,null,now).destination.id,4);
 assert.equal(resolveCommand('rinjani 3',list,rs,null,now).month,'2027-03');
 assert.equal(resolveCommand('raya',list,rs,null,now).destination.id,5);
 assert.equal(resolveCommand('ahuawali',list,rs,null,now).destination.id,6);
 assert.equal(resolveCommand('ciremai',list,rs,null,now).destination.id,7);
 assert.equal(resolveCommand('salak 1',list,rs,null,now).destination.id,3);
 assert.equal(resolveCommand('gunung rinjani',list,rs,null,now).destination.id,4);
});
test('short destination collisions show choices instead of selecting arbitrarily',()=>{
 const list=[{id:1,name:'Gunung Raya'},{id:2,name:'Bukit Raya'}];
 assert.deepEqual(resolveCommand('raya',list,[],null,now).choices,['Gunung Raya','Bukit Raya']);
 assert.equal(resolveCommand('bukit raya',list,[],null,now).destination.id,2);
 assert.match(formatMenu({name:'OT',role:'admin'},list),/Gunung Raya/);
});
test('menu uses active expiry in Jakarta and short names; admin is unlimited',()=>{
 const menu=formatMenu({name:'SCARD Adventure',role:'user',expires_at:'2027-01-24T18:00:00Z'},[{name:'Gunung Rinjani'},{name:'Bukit Raya'}]);
 assert.match(menu,/Selamat datang, SCARD Adventure/);
 assert.match(menu,/Aktif hingga 25 Januari 2027/);
 assert.match(menu,/01.*Rinjani/);
 assert.doesNotMatch(menu,/Gunung Rinjani/);
 assert.match(formatMenu({name:'OT',role:'admin'},[]),/Akses administrator/);
});
test('progress is delivered before quota fetch and failure does not block the check',async()=>{
 const events=[];const answer=await checkQuotaWithProgress(async()=>{events.push('progress')},async()=>{events.push('quota');return 42});
 assert.deepEqual(events,['progress','quota']);assert.equal(answer,42);
 assert.equal(await checkQuotaWithProgress(async()=>{throw Error('send failed')},async()=>7),7);
 assert.match(formatChecking({destination_name:'Ranu Kumbolo'},'2027-01'),/Ranu Kumbolo · Januari 2027/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSourceConfig,monthQuota} from '../adapter.js';
const config={adapter:'notice',source_url:'https://www.rinjaninationalpark.id/detail/pengumuman-penutupan-jalur-pendakian-gunung-rinjani-2026',note:'Booking baru ditutup; lihat pengumuman.',verified_on:'2026-12-30',closed_from:'2026-12-30',closed_until:'2027-03-31'};
const loc={duration:3,min_booking:1};const never=()=>{throw Error('No network permitted')};
test('Rinjani booking closure calendar does not invent slot counts or fetch upstream',async()=>{
 const jan=await monthQuota(config,loc,'2027-01',never,'2026-12-30');
 assert.equal(jan.source_mode,'notice');assert.equal(jan.checked_at,null);assert.equal(jan.source_verified_on,'2026-12-30');assert.equal(jan.dates.length,31);
 assert.ok(jan.dates.every(x=>x.status==='closed'&&x.quota===null&&!x.bookable));
 const dec=await monthQuota(config,loc,'2026-12',never,'2026-12-30');
 assert.equal(dec.dates[28].status,'past');assert.equal(dec.dates[29].status,'closed');
 const april=await monthQuota(config,loc,'2027-04',never,'2026-12-30');
 assert.ok(april.dates.every(x=>x.status==='unknown'&&x.quota===null&&!x.bookable));
});
test('notice-only destinations remain unknown and URL is validated',async()=>{
 const c=validateSourceConfig({...config,closed_from:'',closed_until:''});
 const r=await monthQuota(c,loc,'2027-01',never,'2026-12-30');assert.ok(r.dates.every(x=>x.status==='unknown'));
 for(const patch of [{source_url:'javascript:alert(1)'},{source_url:'https://user:pass@example.com/'},{source_url:'https://127.0.0.1'},{closed_until:'2026-02-30'},{closed_from:'2027-04-01'},{verified_on:'2027-02-30'}])assert.throws(()=>validateSourceConfig({...config,...patch}));
});

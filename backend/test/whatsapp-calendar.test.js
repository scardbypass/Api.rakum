import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarModel,calendarImageMessage,calendarCaption} from '../whatsapp-calendar.js';
const route={destination_name:'Ranu Kumbolo',name:'Ranupani',min_booking:2};
const data={dates:[{start:'2027-01-01',end:'2027-01-02',status:'closed',quota:null},{start:'2027-01-02',end:'2027-01-03',status:'available',quota:1},{start:'2027-01-03',end:'2027-01-04',status:'limited',quota:2},{start:'2027-01-04',end:'2027-01-05',status:'available',quota:25},{start:'2027-01-05',end:'2027-01-06',status:'error',quota:null},{start:'2027-01-06',end:'2027-01-07',status:'past',quota:null},{start:'2027-01-31',end:'2027-02-01',status:'available',quota:169}]};
test('calendar preserves all month days, weekday alignment, cross-month range and quota status',()=>{
 const m=calendarModel(route,'2027-01',data,'Example OT');
 assert.equal(m.cells.length,31);assert.equal(m.startOffset,4);assert.equal(m.rows,5);
 assert.equal(m.cells[1].status,'full');assert.equal(m.cells[1].quota,null);
 assert.equal(m.cells[2].status,'limited');assert.equal(m.cells[4].status,'error');assert.equal(m.cells[5].status,'past');
 assert.equal(m.cells[30].end,'2027-02-01');assert.equal(m.counts.available,2);assert.equal(m.counts.closed,1);assert.equal(m.counts.unknown,24);
});
test('February and six-row month are dynamically rendered',()=>{
 assert.equal(calendarModel(route,'2028-02',{},'OT').cells.length,29);
 assert.equal(calendarModel(route,'2027-02',{},'OT').cells.length,28);
 assert.equal(calendarModel(route,'2027-05',{},'OT').rows,6);
});
test('PNG is valid, uses the linked OT name, and does not reuse another account image',async()=>{
 const a=await calendarImageMessage(route,'2027-01',data,'SCARD ADVENTURE');
 const b=await calendarImageMessage(route,'2027-01',data,'OTHER OT');
 assert.equal(a.mimetype,'image/png');assert.ok(Buffer.isBuffer(a.image));
 assert.equal(a.image.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal(a.image.readUInt32BE(16),1120);assert.ok(a.image.length>10000);
 assert.notDeepEqual(a.image,b.image);
 assert.match(a.caption,/3 tanggal tersedia/);
});
test('long and control-character OT names are safely bounded; invalid month rejected',()=>{
 const m=calendarModel(route,'2027-01',data,'ABC\n'+'x'.repeat(500));assert.ok(m.ot.length<=150);assert.ok(!m.ot.includes('\n'));
 assert.throws(()=>calendarModel(route,'2027-13',data,'OT'));
});

test('image caption lists every date, exact quota and differentiated statuses',()=>{
 const m=calendarModel(route,'2027-01',data,'Example OT');const caption=calendarCaption(m);
 assert.match(caption,/01–02  ·  TUTUP/);
 assert.match(caption,/02–03  ·  FULL/);
 assert.match(caption,/03–04  ·  2 pax/);
 assert.match(caption,/04–05  ·  25 pax/);
 assert.match(caption,/05–06  ·  GAGAL CEK/);
 assert.match(caption,/06–07  ·  LEWAT/);
 assert.match(caption,/31–01 Feb  ·  169 pax/);
 assert.equal(caption.split('\n').filter(line=>/^\d{2}/.test(line)).length,31);
 assert.ok(caption.length<=1000);
});

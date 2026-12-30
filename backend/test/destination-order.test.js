import test from 'node:test';
import assert from 'node:assert/strict';
import {moveDestination} from '../destination-order.js';
test('move any destination to top, down, or exact position without mutation',()=>{
 const initial=[1,2,3,4];
 assert.deepEqual(moveDestination(initial,4,1),[4,1,2,3]);
 assert.deepEqual(moveDestination(initial,1,4),[2,3,4,1]);
 assert.deepEqual(moveDestination(initial,4,2),[1,4,2,3]);
 assert.deepEqual(initial,[1,2,3,4]);
});
test('invalid position or missing destination rejected',()=>{
 for(const p of [0,4,-1,1.5,'2'])assert.throws(()=>moveDestination([1,2,3],1,p),/Posisi/);
 assert.throws(()=>moveDestination([1,2,3],5,1),/tidak ditemukan/);
});
import {unavailableCalendar} from '../destination-order.js';
test('non-published quotas stay unknown without any request',()=>{
 const r=unavailableCalendar('2027-01','2027-01-02');
 assert.equal(r.dates[0].status,'past');assert.equal(r.dates[1].status,'unknown');assert.equal(r.dates[1].quota,null);assert.equal(r.dates[1].bookable,false);
});

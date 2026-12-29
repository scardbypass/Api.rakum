import test from 'node:test';import assert from 'node:assert/strict';import {bookingStatus} from '../adapter.js';
for(const [q,status] of [[0,'full'],[1,'full'],[2,'limited'],[20,'limited'],[21,'available']])test('Rakum '+q,()=>{const r=bookingStatus(q===0?'full':'available',q,{min_booking:2});assert.equal(r.status,status);assert.equal(r.quota,q);assert.equal(r.bookable,q>=2)});
test('closed stays closed',()=>assert.equal(bookingStatus('closed',null,{min_booking:2}).status,'closed'));
test('single booking allowed',()=>assert.equal(bookingStatus('available',1).bookable,true));

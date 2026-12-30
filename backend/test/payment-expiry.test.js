import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paymentExpiry,nextStatus} from '../bayargo.js';
import {remainingSeconds,clockLabel} from '../../frontend/src/payment-clock.js';
test('payment expiry follows provider UTC deadline, including offsets',()=>{
 assert.equal(paymentExpiry('2026-12-04T10:30:00Z'),'2026-12-04 10:30:00.000');
 assert.equal(paymentExpiry('2026-12-04T17:30:00+07:00'),'2026-12-04 10:30:00.000');
 assert.equal(paymentExpiry('2026-12-04T10:30:00.123Z'),'2026-12-04 10:30:00.123');
});
test('missing or malformed deadline does not fabricate expiration',()=>{
 for(const v of [null,undefined,123,'2026-12-04','2026-02-30T10:00:00Z','2026-12-04T10:00:00','2026-12-04T25:00:00Z','bad'])assert.equal(paymentExpiry(v),null);
});
test('countdown is rounded up and clamped at zero even after refresh',()=>{
 const expiry='2026-12-04T10:30:00Z';
 assert.equal(clockLabel(remainingSeconds(expiry,Date.parse('2026-12-04T10:00:00Z'))),'30:00');
 assert.equal(clockLabel(remainingSeconds(expiry,Date.parse('2026-12-04T10:29:59.900Z'))),'00:01');
 assert.equal(clockLabel(remainingSeconds(expiry,Date.parse('2026-12-04T10:31:00Z'))),'00:00');
 assert.equal(remainingSeconds(null,Date.now()),null);
 assert.equal(clockLabel(3601),'01:00:01');
 // Local zero does not change the provider state.
 assert.equal(nextStatus('pending'),'pending');
 assert.equal(nextStatus('expired'),'expired');
});

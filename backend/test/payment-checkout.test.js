import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hostedCheckoutUrl,selectCurrentInvoice} from '../../frontend/src/payment-checkout.js';
const now=Date.parse('2026-12-31T07:00:00Z');
const order={id:'invoice',provider_id:'payment-id',status:'pending',expires_at:'2026-12-31T07:20:00Z',payment_url:'https://pay.bayargo.id/pay/PAY-demo'};
test('only pending invoices with an official returned hosted URL are eligible for redirect',()=>{
 assert.equal(hostedCheckoutUrl(order,now),order.payment_url);
 assert.equal(hostedCheckoutUrl({...order,payment_url:'https://app.bayargo.id/pay/example'},now),'https://app.bayargo.id/pay/example');
 for(const patch of [{payment_url:'http://pay.bayargo.id/pay/example'},{payment_url:'https://pay.bayargo.id.attacker.example/pay/example'},{payment_url:'https://pay.bayargo.id:444/pay/example'},{payment_url:'https://pay.bayargo.id/login'},{payment_url:null},{provider_id:null},{status:'paid'},{status:'expired'},{expires_at:'2026-12-31T07:00:00Z'}])assert.equal(hostedCheckoutUrl({...order,...patch},now),null);
});
test('reopening licenses restores a pending invoice, preserves selection and removes archived/absent records from the active view',()=>{
 const paid={id:'paid',status:'paid'},pending={id:'pending',status:'pending'};
 assert.equal(selectCurrentInvoice([paid,pending],null),pending);
 assert.equal(selectCurrentInvoice([paid,pending],paid),paid);
 assert.equal(selectCurrentInvoice([paid,pending],{id:'archived'}),pending);
 assert.equal(selectCurrentInvoice([paid],null),null);
});

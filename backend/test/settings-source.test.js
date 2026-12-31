import test from 'node:test';
import assert from 'node:assert/strict';
import {encryptSecret,decryptSecret,validatePaymentSettings,normalizeManualPhone,resolvePaymentSettings,publicPaymentSettings,adminPaymentSettings} from '../payment-config.js';
import {gatewayRequest} from '../bayargo.js';
import {probe,configOf,validateSourceConfig,htmlQuota} from '../adapter.js';
import {isPublicAddress,isDomain} from '../source-network.js';
test('payment key encryption roundtrip; secret never returned in config responses',()=>{
 process.env.PAYMENT_SETTINGS_KEY='test-only-encryption-secret-at-least-32';
 try{
  const key='sk_test_only_123456';const encrypted=encryptSecret(key);
  assert.notEqual(encrypted,key);assert.notEqual(encrypted,encryptSecret(key));assert.equal(decryptSecret(encrypted),key);
  const c=resolvePaymentSettings({mode:'bayargo',secret_encrypted:encrypted,manual_phone:'6281234567890'});
  assert.equal(publicPaymentSettings(c).enabled,true);assert.equal(publicPaymentSettings(c).mode,'bayargo');assert.equal(publicPaymentSettings(c).manual_phone,null);assert.equal(publicPaymentSettings(c).methods.length,1);
  assert.equal(adminPaymentSettings(c).has_secret,true);assert.equal(Object.hasOwn(adminPaymentSettings(c),'secret'),false);
  assert.throws(()=>decryptSecret(encrypted+'broken'));
 }finally{delete process.env.PAYMENT_SETTINGS_KEY}
});
test('manual and off settings preserve disabled checkout, validate input',()=>{
 assert.equal(normalizeManualPhone('0812-3456-7890'),'6281234567890');
 assert.equal(validatePaymentSettings({mode:'manual',manual_phone:'081234567890'},'').phone,'6281234567890');
 assert.throws(()=>validatePaymentSettings({mode:'manual'},''));assert.throws(()=>validatePaymentSettings({mode:'bayargo'},''));assert.throws(()=>validatePaymentSettings({mode:'auto'},''));
 assert.equal(publicPaymentSettings({mode:'off',secret:'sk_test',phone:null}).enabled,false);
 assert.deepEqual(publicPaymentSettings({mode:'manual',secret:'sk_test',phone:'6281234567890'}),{mode:'manual',enabled:false,manual_phone:'6281234567890',methods:[]});
});
test('existing environment config remains fallback until admin saves',()=>{
 process.env.BAYARGO_ENABLED='true';process.env.BAYARGO_SECRET_KEY='sk_test_key';
 try{assert.equal(resolvePaymentSettings().mode,'bayargo');assert.equal(resolvePaymentSettings({mode:'off'}).mode,'off');assert.equal(resolvePaymentSettings({mode:'off'}).secret,'sk_test_key')}finally{delete process.env.BAYARGO_ENABLED;delete process.env.BAYARGO_SECRET_KEY}
});
test('merchant provider selection overrides env, is admin-only and is validated',()=>{
 const previous=process.env.BAYARGO_QRIS_PROVIDER;process.env.BAYARGO_QRIS_PROVIDER='gopay';
 try{
  assert.equal(resolvePaymentSettings({}).qris_provider,'gopay');
  const settings=resolvePaymentSettings({mode:'bayargo',qris_provider:'mandiri'});
  assert.equal(settings.qris_provider,'mandiri');assert.equal(adminPaymentSettings(settings).qris_provider,'mandiri');
  assert.equal(Object.hasOwn(publicPaymentSettings(settings),'qris_provider'),false);
  assert.equal(validatePaymentSettings({mode:'bayargo',qris_provider:'shopeepay'},'sk_test','mandiri').qris_provider,'shopeepay');
  assert.equal(validatePaymentSettings({mode:'off'},'sk_test','mandiri').qris_provider,'mandiri');
  assert.throws(()=>validatePaymentSettings({mode:'bayargo',qris_provider:'other'},'sk_test'),{statusCode:400});
 }finally{if(previous===undefined)delete process.env.BAYARGO_QRIS_PROVIDER;else process.env.BAYARGO_QRIS_PROVIDER=previous;}
});
test('stored gateway credential can verify previous orders independent of env switch (mock)',async()=>{
 const p=await gatewayRequest('/payments/mock',{secret:'sk_saved_key',fetcher:async(url,init)=>{assert.equal(init.headers.Authorization,'Bearer sk_saved_key');return {ok:true,json:async()=>({payment:{status:'pending'}})}}});assert.equal(p.status,'pending');
});
test('static HTML reads only one selected numeric element or attribute',async()=>{
 const c=configOf({adapter:'html',selector:'#remaining',method:'GET'});
 assert.deepEqual(await probe(c,{},async()=>'<span id="remaining">25</span>'),{status:'available',quota:25});
 assert.equal(await htmlQuota({...c,attribute:'data-quota'},'<div id="remaining" data-quota="0"></div>'),0);
 for(const html of ['<p>5</p>','<span id="remaining">Full</span>','<span id="remaining">2</span><span id="remaining">3</span>'])await assert.rejects(()=>htmlQuota(c,html));
});
test('source configuration requires HTTPS origin, valid endpoint and mapping',()=>{
 const c={adapter:'html',base:'https://example.com',quota:'/booking?date={start}',selector:'#quota',method:'GET',ttl:300};
 assert.equal(validateSourceConfig(c).adapter,'html');
 for(const patch of [{base:'http://example.com'},{base:'https://127.0.0.1'},{base:'https://example.com/path'},{quota:'//other.example'},{method:'POST'},{selector:''},{ttl:301}])assert.throws(()=>validateSourceConfig({...c,...patch}));
});
test('source network guard rejects non-public DNS addresses and IP literals',()=>{
 for(const a of ['127.0.0.1','10.0.0.1','192.168.1.1','100.64.1.1','169.254.169.254','::1','fc00::1','::ffff:127.0.0.1','2001:db8::1'])assert.equal(isPublicAddress(a),false,a);
 for(const a of ['8.8.8.8','1.1.1.1','2606:4700:4700::1111'])assert.equal(isPublicAddress(a),true,a);
 assert.equal(isDomain('127.0.0.1'),false);assert.equal(isDomain('example.com'),true);
});

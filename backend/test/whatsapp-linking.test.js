import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {registerWhatsApp} from '../whatsapp.js';
const tick=()=>new Promise(r=>setImmediate(r));
async function fixture(t,options={}){
 const dir=await mkdtemp(join(tmpdir(),'vista-link-test-'));
 const routes={},sockets=[],requests=[],hooks=[],logs=[];
 let config={enabled:0,phone:'6281234567890'};
 const app={get:(p,o,h)=>routes['GET '+p]=h,patch:(p,o,h)=>routes['PATCH '+p]=h,post:(p,o,h)=>routes['POST '+p]=h,delete:(p,o,h)=>routes['DELETE '+p]=h,addHook:(n,h)=>hooks.push(h),log:{warn:(x)=>logs.push(x)}};
 const fake={useMultiFileAuthState:async()=>({state:{creds:{registered:false}},saveCreds:async()=>{}}),Browsers:{macOS:s=>['Mac OS',s,'1']},default:config=>{assert.equal(config.autoConnect,false);assert.equal(config.reconnect,false);const ev=new EventEmitter();const socket={ev,end(){},connect:async()=>{assert.ok(ev.listenerCount('connection.update')>0)},requestPairingCode:async phone=>{requests.push(phone);if(options.fail)throw Object.assign(Error('private QR data'),{output:{statusCode:429}});return 'ABCD1234'}};sockets.push(socket);return socket}};
 registerWhatsApp(app,{auth(){},admin(){},rows:async(q,p)=>{if(q.startsWith('SELECT enabled'))return [{...config}];if(q.includes('SET enabled=1'))config.enabled=1;if(q.includes('SET enabled=0'))config.enabled=0;if(q.includes('SET phone='))config.phone=p[0];return []},redis:{},listDestinations(){},listRoutes(){},getQuota(){},paid(){},loadBaileys:async()=>fake,authDir:dir,connectDeadline:options.deadline||1000});
 const reply={header(){}};
 const action=action=>routes['POST /api/v1/admin/bot/action']({body:{action}},reply);
 const status=()=>routes['GET /api/v1/admin/bot']({},reply);
 t.after(async()=>{for(const h of hooks)await h();await rm(dir,{recursive:true,force:true})});
 await tick();return {sockets,requests,action,status,logs};
}
test('QR updates are real socket events, replacing previous code; pause clears',async t=>{
 const f=await fixture(t);const initial=await f.action('qr');assert.equal(initial.state,'connecting');assert.equal(initial.qr,null);
 f.sockets[0].ev.emit('connection.update',{qr:'first-test-qr'});assert.equal((await f.status()).qr,'first-test-qr');
 f.sockets[0].ev.emit('connection.update',{qr:'rotated-test-qr'});assert.equal((await f.status()).qr,'rotated-test-qr');
 await f.action('pause');f.sockets[0].ev.emit('connection.update',{qr:'stale'});assert.equal((await f.status()).qr,null);
});
test('pair returns before QR; requests exactly once on readiness and shows code',async t=>{
 const f=await fixture(t);assert.equal((await f.action('pair')).phase,'opening_socket');assert.equal(f.requests.length,0);
 f.sockets[0].ev.emit('connection.update',{connection:'connecting'});
 f.sockets[0].ev.emit('connection.update',{qr:'ready'});f.sockets[0].ev.emit('connection.update',{qr:'rotate'});
 await tick();assert.deepEqual(f.requests,['6281234567890']);const s=await f.status();assert.equal(s.pairing_code,'ABCD1234');assert.equal(s.qr,null);assert.equal(s.phase,'code_ready');
});
test('pair failure reports safe status without leaking raw message',async t=>{
 const f=await fixture(t,{fail:true});await f.action('pair');f.sockets[0].ev.emit('connection.update',{qr:'ready'});await tick();
 const s=await f.status();assert.equal(s.state,'error');assert.equal(s.diagnostic.status,429);assert.equal(s.pairing_code,null);assert.ok(!JSON.stringify(f.logs).includes('private QR data'));
});
test('timeout without QR is explicit',async t=>{
 const f=await fixture(t,{deadline:20});await f.action('qr');await new Promise(r=>setTimeout(r,45));const s=await f.status();assert.equal(s.state,'error');assert.equal(s.diagnostic.stage,'opening_socket');assert.match(s.error,/web.whatsapp.com/);
});
test('switching modes ignores old QR and does not request a code from stale socket',async t=>{
 const f=await fixture(t);await f.action('pair');await f.action('qr');f.sockets[0].ev.emit('connection.update',{qr:'stale'});f.sockets[1].ev.emit('connection.update',{qr:'fresh'});await tick();
 assert.equal((await f.status()).qr,'fresh');assert.equal(f.requests.length,0);
});

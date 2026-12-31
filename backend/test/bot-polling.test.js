import {test} from 'node:test';
import assert from 'node:assert/strict';
import {adminBotDelay,accountBotDelay,createStatusPoller} from '../../frontend/src/bot-polling.js';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
  const requests=[],timers=new Map(),received=[],errors=[];
  let timerId=0;
  const poller=createStatusPoller({
    read:()=>new Promise((resolve,reject)=>requests.push({resolve,reject})),
    onData:data=>received.push(data),onError:error=>errors.push(error),
    nextDelay:adminBotDelay,setTimer:(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId},
    clearTimer:id=>timers.delete(id)
  });
  const delay=()=>[...timers.values()].map(t=>t.ms);
  const advance=()=>{const [id,t]=timers.entries().next().value;timers.delete(id);t.fn()};
  return {poller,requests,received,errors,delay,advance};
}
test('bot state intervals favor idle and online connections',()=>{
  for(const state of ['connecting','waiting','reconnecting'])assert.equal(adminBotDelay({state}),1500);
  assert.equal(adminBotDelay({state:'connected'}),30000);
  for(const state of ['offline','error',undefined])assert.equal(adminBotDelay({state}),15000);
  assert.equal(accountBotDelay({connected:true}),60000);
  assert.equal(accountBotDelay({connected:false}),30000);
});
test('only one in-flight poll, next delay adapts to actual result',async()=>{
  const f=fixture();f.poller.setVisible(true);
  assert.equal(f.requests.length,1);assert.deepEqual(f.delay(),[]);
  f.requests[0].resolve({state:'waiting'});await flush();
  assert.deepEqual(f.delay(),[1500]);f.advance();
  assert.equal(f.requests.length,2);assert.deepEqual(f.delay(),[]);
  f.requests[1].resolve({state:'connected'});await flush();
  assert.deepEqual(f.delay(),[30000]);f.poller.stop();assert.deepEqual(f.delay(),[]);
});
test('hidden tab stops timers and discards stale in-flight response, then refreshes on return',async()=>{
  const f=fixture();f.poller.setVisible(true);f.poller.setVisible(false);
  f.requests[0].resolve({state:'waiting'});await flush();
  assert.deepEqual(f.received,[]);assert.deepEqual(f.delay(),[]);
  f.poller.setVisible(true);assert.equal(f.requests.length,2);
  f.requests[1].resolve({state:'connected'});await flush();
  assert.deepEqual(f.delay(),[30000]);f.poller.setVisible(false);assert.deepEqual(f.delay(),[]);
});
test('action pauses polling and refresh waits for pre-action request without overlap',async()=>{
  const f=fixture();f.poller.setVisible(true);f.poller.pause();f.poller.resume();
  assert.equal(f.requests.length,1);
  f.requests[0].resolve({state:'offline'});await flush();
  assert.deepEqual(f.received,[]);assert.equal(f.requests.length,2);
  f.requests[1].resolve({state:'waiting'});await flush();assert.deepEqual(f.delay(),[1500]);
  f.poller.stop();
});
test('failure backoff is bounded and resets after successful response',async()=>{
  const f=fixture();f.poller.setVisible(true);
  for(const [i,delay] of [15000,30000,60000,60000].entries()){
    f.requests[i].reject(Error('network'));await flush();assert.deepEqual(f.delay(),[delay]);f.advance();
  }
  f.requests[4].resolve({state:'waiting'});await flush();assert.deepEqual(f.delay(),[1500]);
  f.advance();f.requests[5].reject(Error('network'));await flush();assert.deepEqual(f.delay(),[15000]);f.poller.stop();
});

test('routine status GETs avoid info request logs while other requests remain logged',async()=>{
 const {default:Fastify}=await import('fastify');
 const {registerWhatsApp}=await import('../whatsapp.js');
 const logs=[];
 const app=Fastify({logger:{level:'info',stream:{write:line=>logs.push(JSON.parse(line))}}});
 registerWhatsApp(app,{async auth(req){req.account={id:1}},async admin(){},rows:async sql=>sql.startsWith('SELECT enabled')?[{enabled:0,phone:null}]:[],redis:{},listDestinations(){},listRoutes(){},getQuota(){},paid(){},loadBaileys:async()=>({useMultiFileAuthState:async()=>({state:{creds:{registered:false}}})})});
 app.get('/health',async()=>({ok:true}));
 try{
  for(const url of ['/api/v1/admin/bot','/api/v1/bot']){
   const result=await app.inject({url});
   assert.equal(result.statusCode,200);assert.equal(result.headers['cache-control'],'no-store');
  }
  assert.equal((await app.inject({url:'/health'})).statusCode,200);
  assert.equal(logs.some(x=>x.req?.url==='/api/v1/admin/bot'||x.req?.url==='/api/v1/bot'),false);
  assert.equal(logs.some(x=>x.req?.url==='/health'),true);
 }finally{await app.close()}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fetchTiketCatalog,syncSettings,sourceStatus,sourceAllowed} from '../tiket-sync.js';
const snapshot=JSON.parse(readFileSync(new URL('./tiket-catalog.json',import.meta.url)));
const list=result=>({message:'List',data:{result,total_count:result.length,total_page:null}});
const send=async(c,path)=>path.startsWith('/api/tiket/mountain')?list(snapshot.map(x=>x.mountain)):list(snapshot.find(x=>path==='/api/gate/'+x.mountain.id).gates);
test('catalog fetch validates all destinations and gates; source status separate from date quota',async()=>{
 const result=await fetchTiketCatalog(send);
 assert.equal(result.length,31);assert.equal(result.flatMap(x=>x.gates).length,49);
 assert.equal(sourceStatus({is_active:false,is_available:true}),'inactive');
 assert.equal(sourceStatus({is_active:true,is_available:false}),'unavailable');
 assert.equal(sourceStatus({is_active:true,is_available:true}),'available');
});
test('incomplete feed, invalid gate or empty catalog fail without applying changes',async()=>{
 await assert.rejects(()=>fetchTiketCatalog(async()=>({message:'List',data:{total_count:31,result:[],total_page:null}})),/tidak lengkap/);
 await assert.rejects(()=>fetchTiketCatalog(async()=>list([])),/kosong/);
 await assert.rejects(()=>fetchTiketCatalog(async(c,path)=>path.includes('/mountain?')?list([snapshot[0].mountain]):list([{...snapshot[0].gates[0],mountain_id:'bad'}])),/jalur/);
});
test('sync settings and explicit source allowlist',()=>{
 assert.deepEqual(syncSettings({enabled:true,interval_hours:6}),{enabled:true,interval_hours:6});
 assert.throws(()=>syncSettings({enabled:true,interval_hours:0}));
 assert.equal(sourceAllowed({SOURCE_ENABLED:'true',SOURCE_HOSTS:'api.tiketpendakian.com'}),true);
 assert.equal(sourceAllowed({SOURCE_ENABLED:'false',SOURCE_HOSTS:'api.tiketpendakian.com'}),false);
});

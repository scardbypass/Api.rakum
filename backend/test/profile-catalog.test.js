import test from 'node:test';
import assert from 'node:assert/strict';
import {profileFields,trialSetting,TRIAL_DAYS} from '../profile.js';
import {resolveCategoryArea} from '../catalog.js';
test('profile validates and normalizes editable fields only',()=>{
 assert.deepEqual(profileFields({name:'  OT Vista ',owner:' Owner ',phone:'+62 812-3456-7890',role:'admin',expires_at:'2099-01-01'}),{name:'OT Vista',owner:'Owner',phone:'+6281234567890'});
 assert.deepEqual(profileFields({name:'OT',phone:''}),{name:'OT',owner:null,phone:null});
});
test('profile rejects malformed names and numbers',()=>{
 for(const b of [{name:' '},{name:'a'.repeat(151)},{name:'OK',phone:'123'},{name:'OK',phone:123456789},{name:'OK',phone:'abc'},{name:'OK',owner:{}}])assert.throws(()=>profileFields(b),{statusCode:400});
});
test('trial uses exactly 7 days and requires boolean admin switch',()=>{
 assert.equal(TRIAL_DAYS,7);assert.equal(trialSetting({enabled:true}),true);assert.equal(trialSetting({enabled:false}),false);
 for(const b of [{enabled:'false'},{enabled:1},{}])assert.throws(()=>trialSetting(b),{statusCode:400});
});
test('existing destination retains its active legacy area when editing',async()=>{
 const calls=[];const rows=async(q,p)=>{calls.push([q,p]);return calls.length===1?[{id:1,name:'Taman Nasional'}]:[{id:8}]};
 assert.equal(await resolveCategoryArea(rows,1,42),8);assert.deepEqual(calls[1][1],[42,1]);assert.equal(calls.length,2);
});
test('new destination reuses active area or creates automatically',async()=>{
 let calls=0;assert.equal(await resolveCategoryArea(async()=>++calls===1?[{id:1,name:'Kawasan'}]:[{id:9}],1),9);
 calls=0;assert.equal(await resolveCategoryArea(async()=>{calls++;return calls===1?[{id:1,name:'Kawasan'}]:calls===2?[]:{insertId:10}},1),10);
});
test('invalid or missing category fails before creating anything',async()=>{
 await assert.rejects(()=>resolveCategoryArea(()=>assert.fail('should not query'),0),{statusCode:400});
 await assert.rejects(()=>resolveCategoryArea(async()=>[],88),{statusCode:404});
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {publicCatalog} from '../public-catalog.js';

function fixture(t){
  // Execute the actual catalog SQL against small relational fixtures. SQLite's
  // JSON_EXTRACT already unquotes scalar strings; mimic MariaDB JSON_UNQUOTE.
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.function('JSON_UNQUOTE',v=>v);
  db.exec(`
    CREATE TABLE categories(id INTEGER,name TEXT,config TEXT,active INTEGER);
    CREATE TABLE areas(id INTEGER,category_id INTEGER,name TEXT,active INTEGER);
    CREATE TABLE destinations(id INTEGER,area_id INTEGER,name TEXT,alias TEXT,slug TEXT,source_status TEXT,api_mode TEXT,config TEXT,active INTEGER,sort_order INTEGER);
    CREATE TABLE counters(id INTEGER,destination_id INTEGER,name TEXT,duration INTEGER,min_booking INTEGER,low_quota_threshold INTEGER,quota_enabled INTEGER,active INTEGER);
    INSERT INTO categories VALUES (1,'Tiket','{"adapter":"tiket"}',1),(2,'Taman Nasional','{"adapter":"ayo"}',1),(3,'Info','{"adapter":"notice"}',1);
    INSERT INTO areas VALUES (1,1,'Tiket',1),(2,2,'TN',1),(3,3,'Info',1),(4,1,'Disabled',0);
    INSERT INTO destinations VALUES
      (1,1,'Selokurung','Selokurung','s','available','inherit',NULL,1,1),
      (2,1,'Buthak','Buthak','b','available','inherit',NULL,1,2),
      (3,2,'Rakum','Rakum','r','unknown','inherit',NULL,1,3),
      (4,1,'Override non-Tiket','other','o','unknown','custom','{"adapter":"custom"}',1,4),
      (5,2,'Custom Tiket','customtiket','ct','unknown','custom','{"adapter":"tiket"}',1,5),
      (6,1,'Hidden manually','hidden','h','available','inherit',NULL,0,6),
      (7,1,'No active route','noactive','n','available','inherit',NULL,1,7),
      (8,3,'Notice','notice','ni','unknown','inherit',NULL,1,8),
      (9,4,'Disabled area','disabled','d','available','inherit',NULL,1,9);
    INSERT INTO counters VALUES
      (11,1,'Waturejo',1,1,20,0,1),
      (21,2,'Toyomerto',1,1,20,1,1),(22,2,'Other',1,1,20,0,1),
      (31,3,'Ranupani',2,2,20,0,1),
      (41,4,'Custom',1,1,20,0,1),
      (51,5,'Unpublished',1,1,20,0,1),
      (61,6,'Manually hidden',1,1,20,1,1),
      (71,7,'Inactive',1,1,20,1,0),
      (81,8,'Info',1,1,20,0,1),
      (91,9,'Disabled',1,1,20,1,1);
  `);
  const catalog=publicCatalog(async(sql,args=[])=>db.prepare(sql).all(...args));return {catalog,db};
}
const ids=rows=>rows.map(x=>x.id);
test('public lists and quota lookup hide unpublished Tiket routes consistently',async t=>{
 const {catalog}=fixture(t);
 assert.deepEqual(ids(await catalog.listDestinations()),[2,3,4,8]);
 assert.deepEqual(ids(await catalog.listRoutes()),[21,31,41,81]);
 assert.deepEqual(ids(await catalog.listCounters(1)),[]);
 assert.deepEqual(ids(await catalog.listCounters(2)),[21]);
 for(const id of [11,22,51,61,71,91])assert.deepEqual(await catalog.lookupCounter(id),[]);
 assert.deepEqual(ids(await catalog.lookupCounter(21)),[21]);
 assert.deepEqual(ids(await catalog.lookupCounter(31)),[31]); // non-Tiket behavior retained
});
test('admin retains every record and reports effective visibility',async t=>{
 const {catalog}=fixture(t);
 const destinations=await catalog.adminDestinations(),routes=await catalog.adminCounters();
 assert.equal(destinations.length,9);assert.equal(routes.length,10);
 assert.equal(destinations.find(x=>x.id===1).active,1);
 assert.equal(destinations.find(x=>x.id===1).quota_hidden,1);
 assert.equal(destinations.find(x=>x.id===1).public_visible,0);
 assert.equal(routes.find(x=>x.id===22).public_visible,0);
 assert.equal(destinations.find(x=>x.id===6).quota_hidden,0);
 assert.equal(destinations.find(x=>x.id===6).public_visible,0);
});
test('sync enabling publishing reveals routes automatically, but never overrides admin inactive flags',async t=>{
 const {catalog,db}=fixture(t);
 db.exec('UPDATE counters SET quota_enabled=1 WHERE id IN (11,22,51)');
 assert.deepEqual(ids(await catalog.listDestinations()),[1,2,3,4,5,8]);
 assert.deepEqual(ids(await catalog.listCounters(2)),[21,22]);
 db.exec('UPDATE counters SET quota_enabled=0 WHERE id IN (21,22)');
 assert.deepEqual(ids(await catalog.listDestinations()),[1,3,4,5,8]);
 assert.equal((await catalog.adminDestinations()).find(x=>x.id===2).active,1);
});

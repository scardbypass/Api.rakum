import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ensurePaymentSchema} from '../payment-schema.js';
test('startup repairs only missing payment columns without dropping or rewriting history',async()=>{
 const columns=[{table_name:'payment_settings',column_name:'qris_provider'},{table_name:'license_orders',column_name:'checkout_provider'}];
 const statements=[];
 const query=async sql=>{
  if(sql.startsWith('SELECT'))return columns;
  statements.push(sql);
  const [,t,c]=/ALTER TABLE (\w+) ADD COLUMN IF NOT EXISTS (\w+)/.exec(sql);
  columns.push({table_name:t,column_name:c});
 };
 assert.equal(await ensurePaymentSchema(query),4);
 assert.deepEqual(statements,['ALTER TABLE payment_settings ADD COLUMN IF NOT EXISTS enabled_methods JSON NULL','ALTER TABLE license_orders ADD COLUMN IF NOT EXISTS checkout_method VARCHAR(32) NULL','ALTER TABLE license_orders ADD COLUMN IF NOT EXISTS payment_instructions JSON NULL','ALTER TABLE license_orders ADD COLUMN IF NOT EXISTS unique_code SMALLINT UNSIGNED NOT NULL DEFAULT 0']);
 assert.equal(await ensurePaymentSchema(query),0);
});

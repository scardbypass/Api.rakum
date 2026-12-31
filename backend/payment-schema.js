// Apply only the additive columns from migrations 024–026 when missing.
// Fresh/current installations do not issue ALTER statements.
const fields=[
 ['payment_settings','qris_provider',"ENUM('gopay','mandiri','shopeepay') NULL"],
 ['license_orders','checkout_provider',"ENUM('gopay','mandiri','shopeepay') NULL"],
 ['payment_settings','enabled_methods','JSON NULL'],
 ['license_orders','checkout_method','VARCHAR(32) NULL'],
 ['license_orders','payment_instructions','JSON NULL'],
 ['license_orders','unique_code','SMALLINT UNSIGNED NOT NULL DEFAULT 0']
];
export async function ensurePaymentSchema(query){
 const existing=await query("SELECT TABLE_NAME AS table_name,COLUMN_NAME AS column_name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('payment_settings','license_orders')");
 const present=new Set(existing.map(r=>r.table_name+'.'+r.column_name));
 let added=0;
 for(const [table,column,type] of fields){
  if(present.has(table+'.'+column))continue;
  await query('ALTER TABLE '+table+' ADD COLUMN IF NOT EXISTS '+column+' '+type);
  added++;
 }
 return added;
}

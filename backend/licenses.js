import {resolvePaymentSettings,publicPaymentSettings,adminPaymentSettings,validatePaymentSettings,encryptSecret} from './payment-config.js';
import {db,rows} from './db.js';
import {gatewayRequest,validatePlan,verifiedPayment,nextStatus,safeHttps} from './bayargo.js';
const fail = (statusCode,message) => Object.assign(new Error(message),{statusCode});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const publicColumns='id,plan_id,days,amount,total_amount,status,provider_status,payment_url,qris_image_url,qris_payload,created_at,paid_at';
const running = new Map();
async function paymentConfig(){const [row]=await rows('SELECT * FROM payment_settings WHERE id=1');return resolvePaymentSettings(row)}
async function orderById(id,userId) {
  const [order] = await rows('SELECT * FROM license_orders WHERE id=? AND user_id=?',[id,userId]);
  if(!order) throw fail(404,'Pesanan tidak ditemukan');
  return order;
}
// Lock the order and extend the account in the same transaction, once only.
async function applyPayment(order,payment) {
  const p=verifiedPayment(order,payment);
  const c=await db.getConnection();
  try {
    await c.beginTransaction();
    const [[locked]]=await c.execute('SELECT * FROM license_orders WHERE id=? FOR UPDATE',[order.id]);
    verifiedPayment(locked,p);
    if(locked.status==='paid'){
      // Refunds require administrative review; never extend again.
      await c.execute('UPDATE license_orders SET provider_status=?,checked_at=UTC_TIMESTAMP() WHERE id=?',[p.status,order.id]);
    } else {
      const status=nextStatus(p.status);
      await c.execute('UPDATE license_orders SET status=?,provider_id=?,provider_status=?,total_amount=?,payment_url=?,qris_image_url=?,qris_payload=?,checked_at=UTC_TIMESTAMP(),paid_at=IF(?=\'paid\',UTC_TIMESTAMP(),paid_at) WHERE id=?',[status,p.id,p.status,p.total_amount,safeHttps(p.payment_url),safeHttps(p.qris_image_url),typeof p.qris_payload==='string'&&p.qris_payload.length<=4096?p.qris_payload:null,status,order.id]);
      if(status==='paid') await c.execute('UPDATE users SET expires_at=DATE_ADD(GREATEST(COALESCE(expires_at,UTC_TIMESTAMP()),UTC_TIMESTAMP()),INTERVAL ? DAY) WHERE id=?',[locked.days,locked.user_id]);
    }
    await c.commit();
  } catch(e){await c.rollback();throw e} finally{c.release()}
}
async function reconcile(order,{create=false,config}={}) {
  if(running.has(order.id))return running.get(order.id);
  const job=(async()=>{
    if(order.status!=='pending')return;
    const settings=config||await paymentConfig();
    if(!settings.secret)throw fail(503,'Kunci BayarGo tidak tersedia');
    if(create&&!order.provider_id&&settings.mode!=='bayargo')throw fail(503,'Pembayaran BayarGo dinonaktifkan');
    const p=order.provider_id
      ? await gatewayRequest('/payments/'+encodeURIComponent(order.provider_id),{secret:settings.secret})
      : create ? await gatewayRequest('/payments',{method:'POST',key:order.id,secret:settings.secret,body:{amount:order.amount,currency:'IDR',payment_method:'qris',merchant_reference_id:order.id}}) : null;
    if(p)await applyPayment(order,p);
  })();
  running.set(order.id,job);
  try{await job}finally{running.delete(order.id)}
}
export function registerLicenses(app,{auth,admin}) {
  app.get('/api/v1/plans',{preHandler:auth},async()=>({...publicPaymentSettings(await paymentConfig()),plans:await rows('SELECT id,days,price FROM plans WHERE active=1 ORDER BY days,id')}));
  app.get('/api/v1/license/orders',{preHandler:auth},async req=>rows('SELECT '+publicColumns+' FROM license_orders WHERE user_id=? ORDER BY created_at DESC LIMIT 100',[req.account.id]));
  app.post('/api/v1/license/orders',{preHandler:auth,config:{rateLimit:{max:6,timeWindow:'1 minute'}}},async req=>{
    const config=await paymentConfig();if(config.mode!=='bayargo'||!config.secret)throw fail(503,'Pembayaran BayarGo belum diaktifkan');
    const {plan_id,id}=req.body||{};
    if(!uuid.test(id||'')||!Number.isSafeInteger(plan_id)||plan_id<1)throw fail(400,'Pesanan tidak valid');
    const [existing]=await rows('SELECT * FROM license_orders WHERE id=?',[id]);
    if(existing){if(String(existing.user_id)!==String(req.account.id)||existing.plan_id!==plan_id)throw fail(409,'ID pesanan sudah digunakan')}
    else{
      // Snapshot price and duration on the server, only for enabled plans.
      const r=await rows('INSERT IGNORE INTO license_orders (id,user_id,plan_id,days,amount,created_at) SELECT ?,?,id,days,price,UTC_TIMESTAMP() FROM plans WHERE id=? AND active=1',[id,req.account.id,plan_id]);
      if(!r.affectedRows){const [found]=await rows('SELECT id FROM license_orders WHERE id=?',[id]);if(!found)throw fail(404,'Paket tidak tersedia')}
    }
    const order=await orderById(id,req.account.id);
    if(order.plan_id!==plan_id)throw fail(409,'Paket tidak cocok');
    await reconcile(order,{create:true,config});
    return (await rows('SELECT '+publicColumns+' FROM license_orders WHERE id=?',[id]))[0];
  });
  app.post('/api/v1/license/orders/:id/check',{preHandler:auth,config:{rateLimit:{max:12,timeWindow:'1 minute'}}},async req=>{
    const order=await orderById(req.params.id,req.account.id);
    if(order.status==='pending')await reconcile(order);
    return (await rows('SELECT '+publicColumns+' FROM license_orders WHERE id=?',[order.id]))[0];
  });
  app.get('/api/v1/admin/payment-settings',{preHandler:admin},async()=>adminPaymentSettings(await paymentConfig()));
  app.patch('/api/v1/admin/payment-settings',{preHandler:admin},async req=>{
    const current=await paymentConfig(),p=validatePaymentSettings(req.body,current.secret);
    const encrypted=p.secret_key?encryptSecret(p.secret_key):null;
    await rows('INSERT INTO payment_settings(id,mode,secret_encrypted,manual_phone) VALUES(1,?,?,?) ON DUPLICATE KEY UPDATE mode=VALUES(mode),secret_encrypted=COALESCE(VALUES(secret_encrypted),secret_encrypted),manual_phone=VALUES(manual_phone)',[p.mode,encrypted,p.phone]);
    await rows('INSERT INTO audit_logs(actor_id,action,target) VALUES (?,?,?)',[req.account.id,'payment.settings',p.mode]);
    return adminPaymentSettings(await paymentConfig());
  });
  app.get('/api/v1/admin/plans',{preHandler:admin},async()=>rows('SELECT * FROM plans ORDER BY days,id'));
  app.post('/api/v1/admin/plans',{preHandler:admin},async req=>{const p=validatePlan(req.body);const r=await rows('INSERT INTO plans(days,price,active) VALUES(?,?,?)',[p.days,p.price,p.active]);return {id:r.insertId}});
  app.patch('/api/v1/admin/plans/:id',{preHandler:admin},async req=>{const p=validatePlan(req.body);const r=await rows('UPDATE plans SET days=?,price=?,active=? WHERE id=?',[p.days,p.price,p.active,req.params.id]);if(!r.affectedRows)throw fail(404,'Paket tidak ditemukan');return {ok:true}});
  app.get('/api/v1/admin/license/orders',{preHandler:admin},async()=>rows('SELECT o.id,o.days,o.amount,o.total_amount,o.status,o.provider_status,o.created_at,o.paid_at,u.name,u.email FROM license_orders o JOIN users u ON u.id=o.user_id ORDER BY o.created_at DESC LIMIT 200'));
  // Trusted server-to-server polling, independent of the user's browser.
  let polling=false;
  const timer=setInterval(async()=>{
    if(polling)return;
    polling=true;
    try{
      const config=await paymentConfig();if(!config.secret)return;
      const orders=await rows("SELECT * FROM license_orders WHERE status='pending' AND provider_id IS NOT NULL ORDER BY COALESCE(checked_at,created_at) LIMIT 20");
      for(const o of orders){try{await reconcile(o,{config})}catch{await rows('UPDATE license_orders SET checked_at=UTC_TIMESTAMP() WHERE id=?',[o.id]);app.log.warn('BayarGo reconciliation deferred')}}
    }catch{app.log.warn('License reconciliation unavailable')}finally{polling=false}
  },30000);
  timer.unref();
  app.addHook('onClose',async()=>clearInterval(timer));
}

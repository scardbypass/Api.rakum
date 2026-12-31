import {allocateUniqueAmount,MIN_UNIQUE_CODE,MAX_UNIQUE_CODE} from './unique-amount.js';
import {chooseMethod,defaultCheckoutMethod,orderMethod,paymentBody,trustedPaymentUrl,paymentInstructions} from './payment-methods.js';
import {resolvePaymentSettings,publicPaymentSettings,adminPaymentSettings,validatePaymentSettings,encryptSecret} from './payment-config.js';
import {db,rows} from './db.js';
import {canArchive,changeArchive} from './license-archive.js';
import {canCancelUnlinked,cancelUnlinked,UNLINKED_WAIT_MS,expireUnlinked,expireDueUnlinked,checkoutDeadlineSql} from './license-unlinked.js';
import {gatewayRequest,validatePlan,verifiedPayment,nextStatus,paymentExpiry,cancelPendingPayment} from './bayargo.js';
const fail = (statusCode,message) => Object.assign(new Error(message),{statusCode});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const publicColumns='id,plan_id,days,amount,unique_code,total_amount,status,provider_id,provider_status,checkout_method,checkout_provider,payment_instructions,payment_url,qris_image_url,qris_payload,created_at,expires_at,paid_at,archived_at,UTC_TIMESTAMP(3) AS server_time,'+checkoutDeadlineSql;
const running = new Map();
async function paymentConfig(){const [row]=await rows('SELECT * FROM payment_settings WHERE id=1');return resolvePaymentSettings(row)}
async function orderById(id,userId) {
  const [order] = await rows('SELECT * FROM license_orders WHERE id=? AND user_id=?',[id,userId]);
  if(!order) throw fail(404,'Pesanan tidak ditemukan');
  return order;
}
// Serialize nominal allocation across all API processes, then retain the
// existing user lock and immutable per-invoice price/idempotency key.
export async function reserveLicenseOrder(pool,userId,id,planId,method){
  const c=await pool.getConnection();
  let acquired=false,inTransaction=false,returnConnection=true;
  try{
    const [[lock]]=await c.execute("SELECT GET_LOCK('vista_license_amount_v1',5) AS acquired");
    if(Number(lock?.acquired)!==1)throw fail(503,'Pembuatan invoice sedang sibuk. Coba lagi.');
    acquired=true;
    await c.beginTransaction();inTransaction=true;
    const [[user]]=await c.execute('SELECT id FROM users WHERE id=? FOR UPDATE',[userId]);
    if(!user)throw fail(404,'Akun tidak ditemukan');
    const [[existing]]=await c.execute('SELECT id,user_id,plan_id FROM license_orders WHERE id=?',[id]);
    if(existing){
      if(String(existing.user_id)!==String(userId)||existing.plan_id!==planId)throw fail(409,'ID pesanan sudah digunakan');
    }else{
      const [[pending]]=await c.execute("SELECT id FROM license_orders WHERE user_id=? AND plan_id=? AND status='pending' LIMIT 1",[userId,planId]);
      if(pending)throw fail(409,'Masih ada invoice menunggu. Lanjutkan dari riwayat pembayaran.');
      const [[plan]]=await c.execute('SELECT id,price,days FROM plans WHERE id=? AND active=1 FOR UPDATE',[planId]);
      if(!plan)throw fail(404,'Paket tidak tersedia');
      const lo=plan.price+MIN_UNIQUE_CODE,hi=plan.price+MAX_UNIQUE_CODE;
      // Keep unresolved local orders reserved for a day, even after local timeout.
      const [active]=await c.execute("SELECT amount,total_amount FROM license_orders WHERE (status='pending' OR (provider_id IS NULL AND created_at>=UTC_TIMESTAMP()-INTERVAL 1 DAY)) AND (amount BETWEEN ? AND ? OR total_amount BETWEEN ? AND ?)",[lo,hi,lo,hi]);
      const {amount,code}=allocateUniqueAmount(plan.price,active);
      await c.execute('INSERT INTO license_orders (id,user_id,plan_id,days,amount,unique_code,created_at,checkout_provider,checkout_method) VALUES (?,?,?,?,?,?,UTC_TIMESTAMP(),?,?)',[id,userId,planId,plan.days,amount,code,method.code==='qris'?method.provider:null,method.id]);
    }
    await c.commit();inTransaction=false;
  }catch(e){if(inTransaction)await c.rollback();if(e.code==='ER_DUP_ENTRY')throw fail(409,'ID pesanan sudah digunakan');throw e}finally{
    // Never return a connection holding the advisory lock to the pool.
    if(acquired){try{const [[released]]=await c.execute("SELECT RELEASE_LOCK('vista_license_amount_v1') AS released");if(Number(released?.released)!==1)throw Error('Lock release failed')}catch{c.destroy();returnConnection=false}}
    if(returnConnection)c.release();
  }
}
// Lock the order and extend the account in the same transaction, once only.
export async function applyPayment(order,payment,{detail=true,pool=db}={}) {
  const p=verifiedPayment(order,payment);
  const instructions=paymentInstructions(p);
  const c=await pool.getConnection();
  try {
    await c.beginTransaction();
    await c.execute('SELECT id FROM users WHERE id=? FOR UPDATE',[order.user_id]);
    const [[locked]]=await c.execute('SELECT * FROM license_orders WHERE id=? FOR UPDATE',[order.id]);
    if(!locked)throw fail(404,'Pesanan tidak ditemukan');
    if(String(locked.user_id)!==String(order.user_id))throw fail(409,'Pemilik invoice tidak cocok');
    verifiedPayment(locked,p);
    if(locked.status==='paid'){
      // Refunds require administrative review; never extend again.
      await c.execute('UPDATE license_orders SET provider_status=?,expires_at=COALESCE(?,expires_at),checked_at=UTC_TIMESTAMP(),archived_at=NULL WHERE id=?',[p.status,paymentExpiry(p.expires_at),order.id]);
    } else {
      const incoming=nextStatus(p.status);
      // Checkout can reserve its provider ID, but only verified detail can activate.
      // A manually closed, unlinked invoice can be recovered if a real payment is later found.
      const status=['cancelled','expired'].includes(locked.status)&&!locked.provider_id&&detail&&incoming==='pending'
        ?'pending':paymentTransition(locked.status,incoming,detail);
      await c.execute('UPDATE license_orders SET status=?,provider_id=?,provider_status=?,total_amount=?,payment_url=COALESCE(?,payment_url),qris_image_url=COALESCE(?,qris_image_url),qris_payload=COALESCE(?,qris_payload),expires_at=COALESCE(?,expires_at),checked_at=UTC_TIMESTAMP(),paid_at=IF(?=\'paid\',UTC_TIMESTAMP(),paid_at),archived_at=IF(? IN (\'pending\',\'paid\',\'refunded\') OR ? IN (\'paid\',\'settled\',\'refunded\'),NULL,archived_at),payment_instructions=COALESCE(?,payment_instructions) WHERE id=?',[status,p.id,p.status,p.total_amount,trustedPaymentUrl(p.payment_url),trustedPaymentUrl(p.qris_image_url,true),typeof p.qris_payload==='string'&&p.qris_payload.length<=4096?p.qris_payload:null,paymentExpiry(p.expires_at),status,status,p.status,instructions?JSON.stringify(instructions):null,order.id]);
      if(status==='paid') await c.execute('UPDATE users SET expires_at=DATE_ADD(GREATEST(COALESCE(expires_at,UTC_TIMESTAMP()),UTC_TIMESTAMP()),INTERVAL ? DAY) WHERE id=?',[locked.days,locked.user_id]);
    }
    await c.commit();
  } catch(e){await c.rollback();throw e} finally{c.release()}
}
export function paymentTransition(current,incoming,detail){
  if(current==='paid'||current==='refunded')return current;
  if(!detail&&incoming==='paid')return current;
  if(current!=='pending'&&incoming==='pending')return current;
  return incoming;
}
// Persist the created payment before reading detail, so a failed GET cannot cause a second POST.
export async function createAndReadPayment(order,method,{secret,request=gatewayRequest,apply=applyPayment}={}){
  const p=verifiedPayment(order,await request('/payments',{method:'POST',key:order.id,secret,body:paymentBody(order,method)}));
  await apply(order,p,{detail:false});
  const status=nextStatus(p.status);
  if(status==='paid'||(status==='pending'&&!trustedPaymentUrl(p.payment_url))){
    const linked={...order,provider_id:p.id,total_amount:p.total_amount};
    const detail=await request('/payments/'+encodeURIComponent(p.id),{secret});
    await apply(linked,verifiedPayment(linked,detail));
  }
}
async function reconcile(order,{create=false,config,explicit=false,automatic=false}={}) {
  if(running.has(order.id))return running.get(order.id);
  const job=(async()=>{
    // Re-read under the per-order operation guard; never create a payment from a stale pending snapshot.
    const [fresh]=await rows('SELECT * FROM license_orders WHERE id=?',[order.id]);
    if(!fresh)throw fail(404,'Pesanan tidak ditemukan');
    order=fresh;
    if(order.status!=='pending'&&(!explicit||!order.provider_id))return;
    const settings=config||await paymentConfig();
    if(!settings.secret)throw fail(503,'Kunci BayarGo tidak tersedia');
    if(create&&!order.provider_id&&settings.mode!=='bayargo')throw fail(503,'Pembayaran BayarGo dinonaktifkan');
    if(create&&!order.provider_id&&Date.now()-new Date(order.created_at).getTime()>=UNLINKED_WAIT_MS){
      if(await expireUnlinked(rows,order.id))return;
      throw fail(409,'Checkout lama perlu diperiksa admin karena memiliki indikasi pembayaran.');
    }
    if(order.provider_id){
      if(automatic)await cancelPendingPayment(order,{secret:settings.secret,apply:applyPayment,automatic:true});
      else{const p=await gatewayRequest('/payments/'+encodeURIComponent(order.provider_id),{secret:settings.secret});await applyPayment(order,p);}
    }else if(create){
      // Keep the checkout provider stable on retries even if an admin changes the merchant settings.
      let method=orderMethod(order,settings.qris_provider);
      if(!order.checkout_method){
        await rows('UPDATE license_orders SET checkout_method=? WHERE id=? AND checkout_method IS NULL',[method.id,order.id]);
        const [pinned]=await rows('SELECT * FROM license_orders WHERE id=?',[order.id]);
        if(!pinned||pinned.status!=='pending'||pinned.provider_id)return;
        order=pinned;method=orderMethod(order,settings.qris_provider);
      }
      await createAndReadPayment(order,method,{secret:settings.secret});
    }
  })();
  running.set(order.id,job);
  try{await job}finally{running.delete(order.id)}
}
async function cancelOrder(order){
  // Wait for an in-flight create/check, then serialize cancellation with further checks.
  while(running.has(order.id)){try{await running.get(order.id)}catch{}}
  const job=(async()=>{
    const [fresh]=await rows('SELECT * FROM license_orders WHERE id=?',[order.id]);
    if(!fresh||fresh.status!=='pending')throw fail(409,'Hanya pembayaran menunggu yang bisa dibatalkan');
    const settings=await paymentConfig();
    await cancelPendingPayment(fresh,{secret:settings.secret,apply:applyPayment});
  })();
  running.set(order.id,job);
  try{await job}finally{running.delete(order.id)}
}
export function registerLicenses(app,{auth,admin}) {
  app.get('/api/v1/plans',{preHandler:auth},async()=>({...publicPaymentSettings(await paymentConfig()),plans:await rows('SELECT id,days,price FROM plans WHERE active=1 ORDER BY days,id')}));
  app.get('/api/v1/license/orders',{preHandler:auth},async req=>{
    await expireDueUnlinked(rows,running,{userId:req.account.id});
    return rows('SELECT '+publicColumns+' FROM license_orders WHERE user_id=? AND (archived_at IS NULL OR paid_at IS NOT NULL OR status IN (\'paid\',\'refunded\')) ORDER BY created_at DESC LIMIT 100',[req.account.id]);
  });
  app.post('/api/v1/license/orders',{preHandler:auth,config:{rateLimit:{max:6,timeWindow:'1 minute'}}},async req=>{
    const config=await paymentConfig();
    const {plan_id,id,method_id}=req.body||{};
    if(typeof id!=='string'||!uuid.test(id)||!Number.isSafeInteger(plan_id)||plan_id<1)throw fail(400,'Pesanan tidak valid');
    const [existing]=await rows('SELECT * FROM license_orders WHERE id=?',[id]);
    if(existing){if(String(existing.user_id)!==String(req.account.id)||existing.plan_id!==plan_id)throw fail(409,'ID pesanan sudah digunakan')}
    else{
      if(config.mode!=='bayargo'||!config.secret)throw fail(503,'Pembayaran BayarGo belum diaktifkan');
      const method=method_id===undefined?defaultCheckoutMethod(config):chooseMethod(method_id,config.enabled_methods);
      // Snapshot price and duration on the server, only for enabled plans.
      await expireDueUnlinked(rows,running,{userId:req.account.id});
      await reserveLicenseOrder(db,req.account.id,id,plan_id,method);
    }
    const order=await orderById(id,req.account.id);
    if(order.plan_id!==plan_id)throw fail(409,'Paket tidak cocok');
    if(method_id!==undefined&&orderMethod(order,config.qris_provider).id!==method_id)throw fail(409,'Metode invoice tidak dapat diubah. Lanjutkan pesanan lama.');
    await reconcile(order,{create:true,config});
    return (await rows('SELECT '+publicColumns+' FROM license_orders WHERE id=?',[id]))[0];
  });
  app.post('/api/v1/license/orders/:id/check',{preHandler:auth,config:{rateLimit:{max:12,timeWindow:'1 minute'}}},async req=>{
    await expireDueUnlinked(rows,running,{userId:req.account.id});
    const order=await orderById(req.params.id,req.account.id);
    if(order.provider_id)await reconcile(order,{explicit:true});
    else if(order.status==='pending')throw fail(409,'ID pembayaran belum tersedia. Lanjutkan pesanan yang sama dari riwayat.');
    return (await rows('SELECT '+publicColumns+' FROM license_orders WHERE id=?',[order.id]))[0];
  });
  app.post('/api/v1/license/orders/:id/cancel',{preHandler:auth,config:{rateLimit:{max:6,timeWindow:'1 minute'}}},async req=>{
    const order=await orderById(req.params.id,req.account.id);
    await cancelOrder(order);
    return (await rows('SELECT '+publicColumns+' FROM license_orders WHERE id=?',[order.id]))[0];
  });
  app.post('/api/v1/admin/license/orders/:id/cancel',{preHandler:admin,config:{rateLimit:{max:6,timeWindow:'1 minute'}}},async req=>{
    const [order]=await rows('SELECT * FROM license_orders WHERE id=?',[req.params.id]);
    if(!order)throw fail(404,'Pesanan tidak ditemukan');
    await cancelOrder(order);
    await rows('INSERT INTO audit_logs(actor_id,action,target) VALUES (?,?,?)',[req.account.id,'license.cancel',order.id]);
    return (await rows('SELECT '+publicColumns+' FROM license_orders WHERE id=?',[order.id]))[0];
  });
  app.get('/api/v1/admin/payment-settings',{preHandler:admin},async()=>adminPaymentSettings(await paymentConfig()));
  app.patch('/api/v1/admin/payment-settings',{preHandler:admin},async req=>{
    const current=await paymentConfig(),p=validatePaymentSettings(req.body,current.secret,current.qris_provider,current.enabled_methods);
    const encrypted=p.secret_key?encryptSecret(p.secret_key):null;
    await rows('INSERT INTO payment_settings(id,mode,secret_encrypted,manual_phone,qris_provider,enabled_methods) VALUES(1,?,?,?,?,?) ON DUPLICATE KEY UPDATE mode=VALUES(mode),secret_encrypted=COALESCE(VALUES(secret_encrypted),secret_encrypted),manual_phone=VALUES(manual_phone),qris_provider=VALUES(qris_provider),enabled_methods=VALUES(enabled_methods)',[p.mode,encrypted,p.phone,p.qris_provider,JSON.stringify(p.enabled_methods)]);
    await rows('INSERT INTO audit_logs(actor_id,action,target) VALUES (?,?,?)',[req.account.id,'payment.settings',p.mode]);
    return adminPaymentSettings(await paymentConfig());
  });
  app.get('/api/v1/admin/plans',{preHandler:admin},async()=>rows('SELECT * FROM plans ORDER BY days,id'));
  app.post('/api/v1/admin/plans',{preHandler:admin},async req=>{const p=validatePlan(req.body);const r=await rows('INSERT INTO plans(days,price,active) VALUES(?,?,?)',[p.days,p.price,p.active]);return {id:r.insertId}});
  app.patch('/api/v1/admin/plans/:id',{preHandler:admin},async req=>{const p=validatePlan(req.body);const r=await rows('UPDATE plans SET days=?,price=?,active=? WHERE id=?',[p.days,p.price,p.active,req.params.id]);if(!r.affectedRows)throw fail(404,'Paket tidak ditemukan');return {ok:true}});
  app.get('/api/v1/admin/license/orders',{preHandler:admin},async req=>{
    await expireDueUnlinked(rows,running);
    const view=req.query?.archive??'active';
    const filters={active:'WHERE o.archived_at IS NULL',archived:'WHERE o.archived_at IS NOT NULL',all:''};
    if(!['active','archived','all'].includes(view))throw fail(400,'Filter arsip tidak valid');
    const orders=await rows('SELECT o.id,o.provider_id,o.days,o.amount,o.unique_code,o.total_amount,o.status,o.provider_status,o.checkout_method,o.checkout_provider,o.created_at,o.expires_at,o.paid_at,o.archived_at,o.payment_url,o.qris_image_url,o.qris_payload,o.payment_instructions,u.name,u.email FROM license_orders o JOIN users u ON u.id=o.user_id '+filters[view]+' ORDER BY o.created_at DESC LIMIT 200');
    return orders.map(o=>{
      const {payment_url,qris_image_url,qris_payload,payment_instructions,...safe}=o;
      return {...safe,can_archive:canArchive(o)&&!o.archived_at,can_cancel_unlinked:canCancelUnlinked(o)};
    });
  });
  app.post('/api/v1/admin/license/orders/:id/cancel-unlinked',{preHandler:admin,config:{rateLimit:{max:6,timeWindow:'1 minute'}}},async req=>{
    const id=req.params.id;
    if(!uuid.test(id||''))throw fail(400,'ID invoice tidak valid');
    // Serialize with checkout/reconciliation in the existing single API process.
    while(running.has(id)){try{await running.get(id)}catch{}}
    const job=cancelUnlinked(db,req.account.id,id,req.body);
    running.set(id,job);
    try{return await job}finally{running.delete(id)}
  });
  app.post('/api/v1/admin/license/orders/archive',{preHandler:admin,config:{rateLimit:{max:12,timeWindow:'1 minute'}}},async req=>changeArchive(db,req.account.id,req.body));
  app.post('/api/v1/admin/license/orders/:id/check',{preHandler:admin,config:{rateLimit:{max:12,timeWindow:'1 minute'}}},async req=>{
    if(!uuid.test(req.params.id||''))throw fail(400,'ID pesanan tidak valid');
    const [order]=await rows('SELECT * FROM license_orders WHERE id=?',[req.params.id]);
    if(!order)throw fail(404,'Pesanan tidak ditemukan');
    if(!order.provider_id){
      const providerId=req.body?.provider_id;
      if(!uuid.test(providerId||''))throw fail(400,'Isi ID pembayaran dari dashboard merchant BayarGo');
      const settings=await paymentConfig();
      if(!settings.secret)throw fail(503,'Kunci BayarGo tidak tersedia');
      // An administrator cannot invent payment details; GET must match the original order exactly.
      const payment=await gatewayRequest('/payments/'+encodeURIComponent(providerId),{secret:settings.secret});
      if(payment.id!==providerId)throw fail(502,'ID provider tidak cocok');
      await applyPayment(order,payment);
    } else await reconcile(order,{explicit:true});
    await rows('INSERT INTO audit_logs(actor_id,action,target) VALUES (?,?,?)',[req.account.id,'license.check',order.id]);
    return (await rows('SELECT '+publicColumns+' FROM license_orders WHERE id=?',[order.id]))[0];
  });
  // Local checkout expiration is independent of gateway availability or slow network reconciliation.
  let expiring=false;
  const expiryTimer=setInterval(async()=>{
    if(expiring)return;expiring=true;
    try{await expireDueUnlinked(rows,running)}catch{app.log.warn('Local checkout expiration deferred')}finally{expiring=false}
  },30000);
  expiryTimer.unref();
  app.addHook('onClose',async()=>clearInterval(expiryTimer));
  // Trusted server-to-server polling, independent of the user's browser.
  let polling=false;
  const timer=setInterval(async()=>{
    if(polling)return;
    polling=true;
    try{
      const config=await paymentConfig();if(!config.secret)return;
      const orders=await rows("SELECT * FROM license_orders WHERE status='pending' AND provider_id IS NOT NULL ORDER BY COALESCE(checked_at,created_at) LIMIT 20");
      for(const o of orders){try{await reconcile(o,{config,automatic:true})}catch{await rows('UPDATE license_orders SET checked_at=UTC_TIMESTAMP() WHERE id=?',[o.id]);app.log.warn('BayarGo reconciliation deferred')}}
    }catch{app.log.warn('License reconciliation unavailable')}finally{polling=false}
  },30000);
  timer.unref();
  app.addHook('onClose',async()=>clearInterval(timer));
}

import {PAYMENT_METHODS,validMethods,decodeMethods,availableMethods} from './payment-methods.js';
import {createHash,createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
const fail=(statusCode,message)=>Object.assign(new Error(message),{statusCode});
function encryptionKey(){
  const seed=process.env.PAYMENT_SETTINGS_KEY||process.env.JWT_SECRET;
  if(!seed||seed.length<32)throw fail(503,'Kunci enkripsi pembayaran belum dikonfigurasi');
  return createHash('sha256').update('vista-payment-v1\0'+seed).digest();
}
export function encryptSecret(secret){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',encryptionKey(),iv);
  const body=Buffer.concat([cipher.update(secret,'utf8'),cipher.final()]);
  return [iv,cipher.getAuthTag(),body].map(b=>b.toString('base64url')).join('.');
}
export function decryptSecret(encrypted){
  try{const [iv,tag,body]=encrypted.split('.').map(s=>Buffer.from(s,'base64url'));const d=createDecipheriv('aes-256-gcm',encryptionKey(),iv);d.setAuthTag(tag);return Buffer.concat([d.update(body),d.final()]).toString('utf8')}catch{throw fail(503,'Kunci pembayaran tidak dapat dibaca. Periksa kunci enkripsi server.')}
}
export function normalizeManualPhone(value){
  if(value==null||value==='')return null;
  if(typeof value!=='string'||value.length>32||!/^\+?[\d\s()-]+$/.test(value))throw fail(400,'Nomor WhatsApp admin tidak valid');
  let n=value.replace(/\D/g,'');if(n.startsWith('0'))n='62'+n.slice(1);
  if(!/^[1-9]\d{7,14}$/.test(n))throw fail(400,'Gunakan nomor WhatsApp dengan kode negara');
  return n;
}
export function validatePaymentSettings(body,currentSecret,currentProvider=process.env.BAYARGO_QRIS_PROVIDER||'gopay',currentMethods){
  const {mode,secret_key,manual_phone,qris_provider=currentProvider}=body||{};
  if(!['off','bayargo','manual'].includes(mode))throw fail(400,'Metode pembayaran tidak valid');
  if(secret_key!==undefined&&(typeof secret_key!=='string'||!/^sk_\S{5,500}$/.test(secret_key)))throw fail(400,'Secret Key BayarGo tidak valid');
  const phone=normalizeManualPhone(manual_phone);
  if(mode==='bayargo'&&!secret_key&&!currentSecret)throw fail(400,'Isi Secret Key BayarGo dahulu');
  if(mode==='manual'&&!phone)throw fail(400,'Isi nomor WhatsApp admin dahulu');
  if(!['gopay','mandiri','shopeepay'].includes(qris_provider))throw fail(400,'Pilih provider QRIS yang aktif di merchant BayarGo');
  const enabled_methods=validMethods(body?.enabled_methods===undefined?(currentMethods??decodeMethods(null,qris_provider)):body.enabled_methods);
  if(mode==='bayargo'&&!enabled_methods.length)throw fail(400,'Aktifkan minimal satu metode pembayaran');
  return {mode,phone,secret_key,qris_provider,enabled_methods};
}
export function resolvePaymentSettings(row){
  let secret='',secretError=false;
  try{secret=row?.secret_encrypted?decryptSecret(row.secret_encrypted):process.env.BAYARGO_SECRET_KEY||''}catch{secretError=true}
  const legacyProvider=row?.qris_provider||process.env.BAYARGO_QRIS_PROVIDER||'gopay';
  const qris_provider=['gopay','mandiri','shopeepay'].includes(legacyProvider)?legacyProvider:'gopay';
  return {mode:row?.mode||(process.env.BAYARGO_ENABLED==='true'&&secret?'bayargo':'off'),secret,phone:row?.manual_phone||null,secretError,qris_provider,enabled_methods:decodeMethods(row?.enabled_methods,legacyProvider)};

}
export function publicPaymentSettings(config){return {mode:config.mode,enabled:config.mode==='bayargo'&&!!config.secret&&!!config.enabled_methods?.length,manual_phone:config.mode==='manual'?config.phone:null,methods:config.mode==='bayargo'&&config.secret?availableMethods(config.enabled_methods||[]):[]}}
export function adminPaymentSettings(config){return {...publicPaymentSettings(config),manual_phone:config.phone,has_secret:!!config.secret,qris_provider:config.qris_provider,enabled_methods:config.enabled_methods||[],available_methods:PAYMENT_METHODS,...(config.secretError?{secret_error:true}:{})}}

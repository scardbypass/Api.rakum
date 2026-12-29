const invalid = message => Object.assign(new Error(message),{statusCode:400});
export const TRIAL_DAYS=7;
export function profileFields(body) {
  if(!body||typeof body!=='object'||Array.isArray(body))throw invalid('Profil tidak valid');
  const {name,phone,owner}=body;
  if(typeof name!=='string'||!name.trim()||name.trim().length>150)throw invalid('Nama OT wajib diisi (maksimal 150 karakter)');
  let normalized=null;
  if(phone!=null&&phone!==''){
    if(typeof phone!=='string'||phone.length>32||!/^\+?[\d\s()-]+$/.test(phone))throw invalid('Nomor WhatsApp tidak valid');
    normalized=phone.replace(/[\s()-]/g,'');
    if(!/^\+?\d{8,15}$/.test(normalized))throw invalid('Nomor WhatsApp harus 8–15 digit');
  }
  if(owner!=null&&(typeof owner!=='string'||owner.trim().length>150))throw invalid('Nama owner maksimal 150 karakter');
  return {name:name.trim(),phone:normalized,owner:owner?.trim()||null};
}
export function trialSetting(body){if(typeof body?.enabled!=='boolean')throw invalid('Status trial harus boolean');return body.enabled}

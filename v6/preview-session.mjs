// Preview-only session flag, not production authentication. No financial data or
// password is stored. Actual Supabase sign-out belongs to the live client.
const KEY='bf6-preview-signed-out';
export function previewSignedOut(storage){
 try{return storage?.getItem(KEY)==='1';}catch{return false;}
}
export function setPreviewSignedOut(storage,signedOut){
 try{if(signedOut)storage?.setItem(KEY,'1');else storage?.removeItem(KEY);}catch{}
}

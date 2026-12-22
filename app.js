'use strict';
const byId = (id) => document.getElementById(id);

const currency = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const monthLabel = new Intl.DateTimeFormat('en-CA', { month: 'long', year: 'numeric' });
const dayLabel = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric' });
const labels = { salary: 'Salary', bill: 'Bill', expense: 'Expense' };
const dialog = byId('entry-dialog');
const form = byId('entry-form');
const field = (name) => form.elements.namedItem(name);
const formatMoney = (cents) => currency.format(cents / 100);
const today = new Date();
const selectedMonth = new Date(today.getFullYear(), today.getMonth(), 1);
let editingId = null;
let entries = [];


function monthKey(date) {
  return String(date.getFullYear()).padStart(4, '0') + '-' +
    String(date.getMonth() + 1).padStart(2, '0');
}

function render() {
  const key = monthKey(selectedMonth);
  byId('month').textContent = monthLabel.format(selectedMonth);
  byId('prev').disabled = key === '0001-01';
  byId('next').disabled = key === '9999-12';
  const visible = entries.filter((entry) => entry.date.slice(0, 7) === key)
    .sort((first, second) => second.date.localeCompare(first.date));
  const totals = { salary: 0, bill: 0, expense: 0 };
  const rows = document.createDocumentFragment();

  for (const entry of visible) {
    totals[entry.type] += entry.cents;
    const row = document.createElement('li');
    row.className = 'entry';
    const info = document.createElement('div');
    info.className = 'entry-info';
    const name = document.createElement('strong');
    name.textContent = entry.description;
    const detail = document.createElement('small');
    detail.textContent = labels[entry.type] + ' · ' +
      dayLabel.format(new Date(entry.date + 'T12:00:00'));
    info.append(name, detail);

    const amount = document.createElement('span');
    amount.className = entry.type === 'salary' ? 'entry-money income' : 'entry-money';
    amount.textContent = entry.type === 'salary' ? '+' + formatMoney(entry.cents) :
      formatMoney(-entry.cents);
    const edit = document.createElement('button');
    edit.className = 'edit';
    edit.textContent = 'Edit';
    edit.setAttribute('aria-label', 'Edit ' + entry.description);
    edit.addEventListener('click', () => openEntry(entry));
    row.append(info, amount, edit);
    rows.append(row);
  }

  for (const type of Object.keys(totals)) byId(type + '-total').textContent = formatMoney(totals[type]);
  byId('remaining').textContent = formatMoney(totals.salary - totals.bill - totals.expense);
  byId('empty').hidden = visible.length > 0;
  byId('entries').replaceChildren(rows);
}

function openEntry(entry) {
  editingId = entry?.id ?? null;
  const activeDate = monthKey(selectedMonth) === monthKey(today) ? today : selectedMonth;
  byId('form-title').textContent = entry ? 'Edit entry' : 'Add entry';
  field('type').value = entry?.type ?? 'expense';
  field('description').value = entry?.description ?? '';
  field('amount').value = entry ? (entry.cents / 100).toFixed(2) : '';
  field('date').value = entry?.date ?? monthKey(activeDate) + '-' +
    String(activeDate.getDate()).padStart(2, '0');
  byId('delete').hidden = !entry;
  byId('form-error').hidden = true;
  dialog.showModal();
  editingRevision = entry?.revision ?? null;
}

function validEntry(entry) {
  if (!entry || typeof entry.id !== 'string' || !entry.id ||
      !Object.prototype.hasOwnProperty.call(labels, entry.type) ||
      typeof entry.description !== 'string' || !entry.description.trim() ||
      entry.description.length > 120 || !Number.isSafeInteger(entry.cents) ||
      entry.cents <= 0 || entry.cents > 99999999999 ||
      typeof entry.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date) ||
      entry.date.startsWith('0000')) return false;
  const parsed = new Date(entry.date + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === entry.date;
}
// Web Crypto vault. Password and CryptoKey are never persisted.
const Vault = (() => {
  const iterations=600000, encoder=new TextEncoder(), decoder=new TextDecoder('utf-8',{fatal:true});
  const random=n=>crypto.getRandomValues(new Uint8Array(n));
  const b64=bytes=>{let s=''; for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
  const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  async function derive(secret,salt) {
    const material=await crypto.subtle.importKey('raw',encoder.encode(secret),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  function parse(envelope) {
    if (!envelope || envelope.format!=='budget-vault-v2' || envelope.iterations!==iterations ||
       typeof envelope.salt!=='string' || typeof envelope.iv!=='string' ||
       typeof envelope.ciphertext!=='string' || envelope.ciphertext.length>15000000) throw Error('Invalid encrypted backup.');
    const salt=unb64(envelope.salt),iv=unb64(envelope.iv),ciphertext=unb64(envelope.ciphertext);
    if(salt.length!==16||iv.length!==12||ciphertext.length<16)throw Error('Invalid encrypted backup.');
    return {salt,iv,ciphertext};
  }
  async function seal(key,salt,entries) {
    const iv=random(12);
    const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode('budget-vault-v2')},key,encoder.encode(JSON.stringify(entries))));
    return {format:'budget-vault-v2',iterations,salt:b64(salt),iv:b64(iv),ciphertext:b64(ciphertext)};
  }
  async function unseal(key,envelope) {
    const {iv,ciphertext}=parse(envelope);
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:encoder.encode('budget-vault-v2')},key,ciphertext);
    return JSON.parse(decoder.decode(plain));
  }
  async function open(secret,envelope) {
    const {salt}=parse(envelope);const key=await derive(secret,salt);
    return {key,salt,entries:await unseal(key,envelope)};
  }
  return {random,derive,seal,unseal,open,parse};
})();
const auth=byId('auth'), dashboard=byId('dashboard'), login=byId('login'), reset=byId('reset');
const config=window.BUDGET_CONFIG;
const TABLE='family_transactions';
let api=null, user=null, busy=false, fetching=false, epoch=0, editingRevision=null, pendingImport=null, recovery=false;
const status=(msg)=>{byId('offline-status').textContent=msg;};
const msg=(id,text)=>{const el=byId(id);el.textContent=text;el.hidden=!text;};
const syncStatus=()=>navigator.onLine?'Synced · Shared family budget':'Offline · Last loaded values only. Reconnect to make changes.';
function controls(){
  const disabled=!user||busy||fetching||!navigator.onLine;
  for(const id of ['add','import','refresh','prev','next'])if(byId(id))byId(id).disabled=disabled;
  for(const el of document.querySelectorAll('.edit,#entry-form button[type=submit],#delete'))el.disabled=disabled;
}
function hideDashboard(){
  epoch++;user=null;entries=[];editingId=null;editingRevision=null;pendingImport=null;
  dashboard.hidden=true;auth.hidden=false;byId('account-label').textContent='';
  byId('entries').replaceChildren();for(const id of ['remaining','salary-total','bill-total','expense-total'])byId(id).textContent='';
  for(const d of document.querySelectorAll('dialog'))if(d.open)d.close();
  form.reset();byId('import-form').reset();msg('backup-status','');msg('storage-error','');controls();
}
function normalAuth(){recovery=false;login.hidden=false;reset.hidden=true;byId('auth-title').textContent='Sign in';byId('auth-description').textContent='Sign in with your family email and password.';}
function showRecovery(){hideDashboard();recovery=true;login.hidden=true;reset.hidden=false;byId('auth-title').textContent='Set your password';byId('auth-description').textContent='Choose a strong password of at least 12 characters.';}
function safeConfig(){
  try{const u=new URL(config.url);
    return u.protocol==='https:'&&u.hostname.endsWith('.supabase.co')&&!u.hostname.includes('your-project')&&u.pathname==='/'&& !u.username&&!u.password&&!u.search&&!u.hash&&config.publishableKey.startsWith('sb_publishable_');
  }catch{return false;}
}
async function start(){
  if(!safeConfig()||!window.supabase?.createClient){
    login.hidden=true;msg('auth-error','Account service not configured or unavailable. Check the project URL, publishable key and internet connection.');return;
  }
  api=window.supabase.createClient(config.url,config.publishableKey,{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:true,flowType:'implicit'}});
  api.auth.onAuthStateChange((event,session)=>{
    // Do not await additional SDK calls inside the callback.
    if(event==='PASSWORD_RECOVERY'){showRecovery();return;}
    if(event==='SIGNED_OUT'){hideDashboard();normalAuth();}
    if(event==='SIGNED_IN'&&session&&!recovery&&!user){setTimeout(()=>authorize(session.user),0);}
  });
}
async function authorize(candidate){
  if(user||recovery)return;
  const token=epoch;
  const {data,error}=await api.from('family_members').select('user_id').eq('user_id',candidate.id).maybeSingle();
  if(token!==epoch||recovery||user)return;
  if(error||!data){await api.auth.signOut({scope:'local'});msg('auth-error','This account is not authorized for the family budget. Contact the administrator.');return;}
  user=candidate;auth.hidden=true;dashboard.hidden=false;byId('account-label').textContent=candidate.email||'Family member';msg('auth-error','');login.reset();
  await load();
}
login.addEventListener('submit',async e=>{
  e.preventDefault();if(!api||busy)return;busy=true;byId('signin').disabled=true;msg('auth-error','');msg('auth-status','Signing in…');
  try{const {data,error}=await api.auth.signInWithPassword({email:byId('email').value.trim(),password:byId('password').value});if(error)throw error;
    await authorize(data.user);
  }catch{msg('auth-error','Could not sign in. Check your email, password and connection.');}
  finally{byId('password').value='';busy=false;byId('signin').disabled=false;msg('auth-status','');controls();}
});
byId('forgot').addEventListener('click',async()=>{
  if(!api||!byId('email').checkValidity()||!byId('email').value){msg('auth-error','Enter your email address first.');return;}
  const redirectTo=new URL('./',location.href).href;
  try{const {error}=await api.auth.resetPasswordForEmail(byId('email').value.trim(),{redirectTo});if(error)throw error;msg('auth-status','If your email is registered and email delivery is configured, a reset link will arrive.');}
  catch{msg('auth-error','Could not request reset. Try again later or contact the administrator.');}
});
reset.addEventListener('submit',async e=>{
  e.preventDefault();if(!api||!recovery)return;
  const password=byId('new-password').value;
  if(password!==byId('new-confirm').value){msg('auth-error','Passwords do not match.');return;}
  byId('reset-save').disabled=true;
  try{const {error}=await api.auth.updateUser({password});if(error)throw error;reset.reset();await api.auth.signOut({scope:'local'});normalAuth();msg('auth-status','Password updated. Sign in with your new password.');}
  catch{msg('auth-error','Password change failed. Request a new reset link.');}
  finally{byId('reset-save').disabled=false;}
});
byId('signout').addEventListener('click',async()=>{hideDashboard();normalAuth();try{await api.auth.signOut({scope:'local'});}catch{}});
function bounds(){
  const first=monthKey(selectedMonth)+'-01';
  const end=new Date(selectedMonth.getFullYear(),selectedMonth.getMonth()+1,0);
  return [first,monthKey(selectedMonth)+'-'+String(end.getDate()).padStart(2,'0')];
}
async function load(){
  if(!user||fetching||!navigator.onLine)return;
  fetching=true;controls();status('Syncing…');const token=epoch;const [first,last]=bounds();
  try{
    const rows=[];
    for(let offset=0; ;offset+=200){
      const {data,error}=await api.from(TABLE).select('id,type,description,cents,date,revision').gte('date',first).lte('date',last).order('date',{ascending:false}).order('id',{ascending:true}).range(offset,offset+199);
      if(error)throw error;
      rows.push(...data);if(data.length<200)break;
      if(offset>=19800)throw Error('Too many monthly entries.');
    }
    if(token!==epoch)return;entries=rows;render();status(syncStatus());msg('storage-error','');
  }catch{if(token===epoch){status('Sync unavailable. Showing last loaded records only.');msg('storage-error','Unable to load current records. Try Sync now.');}}
  finally{fetching=false;controls();}
}
function editAllowed(){return !!user&&!busy&&!fetching&&navigator.onLine;}
byId('add').addEventListener('click',()=>{if(editAllowed())openEntry();});
byId('cancel').addEventListener('click',()=>dialog.close());
byId('refresh').addEventListener('click',load);
for(const [id,delta] of [['prev',-1],['next',1]])byId(id).addEventListener('click',()=>{
  if(!editAllowed())return;selectedMonth.setMonth(selectedMonth.getMonth()+delta);entries=[];render();load();
});
async function persist(op){
  if(!editAllowed())return false;
  busy=true;controls();const token=epoch;
  try{const result=await op();if(result.error)throw result.error;if(token!==epoch)return false;
    if(!result.data?.length){msg('form-error','This record was changed or removed on another device. Close the editor and sync.');return false;}
    return true;
  }catch{if(token===epoch)msg('form-error','Could not confirm save. Sync before retrying to avoid duplicates.');return false;}
  finally{busy=false;controls();}
}
form.addEventListener('submit',async e=>{
  e.preventDefault();if(!editAllowed())return;
  const entry={type:field('type').value,description:field('description').value.trim(),cents:Math.round(field('amount').valueAsNumber*100),date:field('date').value};
  if(!validEntry({...entry,id:editingId||'new'})){msg('form-error','Check the description, amount and date.');return;}
  const op=editingId?()=>api.from(TABLE).update(entry).eq('id',editingId).eq('revision',editingRevision).select('id'):()=>api.from(TABLE).insert({...entry,id:crypto.randomUUID()}).select('id');
  if(await persist(op)&&user){const [y,m]=entry.date.split('-').map(Number);selectedMonth.setFullYear(y,m-1,1);dialog.close();await load();}
});
byId('delete').addEventListener('click',async()=>{
  if(!editingId||!confirm('Delete this transaction for both family members?'))return;
  if(await persist(()=>api.from(TABLE).delete().eq('id',editingId).eq('revision',editingRevision).select('id'))&&user){dialog.close();await load();}
});
byId('export').addEventListener('click',()=>{
  if(!user||fetching)return;const payload={version:1,entries:entries.map(({id,type,description,cents,date})=>({id,type,description,cents,date}))};
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='Family-budget-'+monthKey(selectedMonth)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);msg('backup-status','Unencrypted monthly backup prepared. Keep it private.');
});
function validList(list){
  if(!Array.isArray(list)||!list.every(validEntry)||new Set(list.map(x=>x.id)).size!==list.length||list.length>5000)throw Error('Invalid backup, or more than 5,000 entries.');
  return list;
}
async function importRows(list){
  if(!editAllowed())return;
  const rows=validList(list).map(({id,type,description,cents,date})=>({id:/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)?id:crypto.randomUUID(),type,description,cents,date}));
  if(!rows.length)return msg('backup-status','No entries in backup.');
  if(!confirm('Upload '+rows.length+' transactions to your shared cloud budget? Both members can see them. Existing matching UUIDs will be skipped.'))return;
  busy=true;controls();let added=0;const token=epoch;
  try{for(let i=0;i<rows.length;i+=100){if(token!==epoch)return;
    const {data,error}=await api.from(TABLE).upsert(rows.slice(i,i+100),{onConflict:'id',ignoreDuplicates:true}).select('id');
    if(error)throw error;added+=data.length;
  }if(token===epoch)msg('backup-status','Imported '+added+' new entries. Matching IDs were skipped.');}
  catch{if(token===epoch)msg('backup-status','Import stopped after '+added+' confirmed entries. Sync before retrying.');}
  finally{busy=false;controls();if(token===epoch)await load();}
}
byId('import').addEventListener('click',()=>{if(editAllowed())byId('backup-file').click();});
byId('backup-file').addEventListener('change',async e=>{
  const file=e.target.files[0];e.target.value='';if(!file||!editAllowed())return;
  const token=epoch;
  try{if(file.size>16000000)throw Error('Backup too large.');const data=JSON.parse(await file.text());if(token!==epoch||!user)return;
    if(data?.format==='budget-vault-v2'){Vault.parse(data);pendingImport=data;byId('import-dialog').showModal();}
    else await importRows(Array.isArray(data)?data:data?.version===1?data.entries:null);
  }catch(e){msg('backup-status',e.message);}
});
byId('cancel-import').addEventListener('click',()=>byId('import-dialog').close());
byId('import-dialog').addEventListener('close',()=>{pendingImport=null;byId('import-form').reset();msg('import-error','');});
byId('import-form').addEventListener('submit',async e=>{
  e.preventDefault();if(!pendingImport||!editAllowed())return;
  const token=epoch;busy=true;controls();
  try{const data=await Vault.open(byId('vault-password').value,pendingImport);if(token!==epoch)return;byId('import-dialog').close();busy=false;await importRows(data.entries);}
  catch{if(token===epoch)msg('import-error','Unable to unlock the backup. Check its original passphrase.');}
  finally{busy=false;controls();byId('vault-password').value='';}
});
window.addEventListener('online',()=>{controls();load();});
window.addEventListener('offline',()=>{status(syncStatus());controls();});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&user&&!dialog.open&&!busy)load();});
setInterval(()=>{if(user&&document.visibilityState==='visible'&&!dialog.open&&!busy&&!byId('import-dialog').open)load();},30000);
start();
if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js').catch(()=>{});

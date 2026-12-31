'use strict';
const byId = (id) => document.getElementById(id);

const currency = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const codeCurrency = new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD',currencyDisplay:'code'});
const longDate=new Intl.DateTimeFormat('en-CA',{month:'long',day:'numeric',year:'numeric'});
const monthLabel = new Intl.DateTimeFormat('en-CA', { month: 'long', year: 'numeric' });
const dayLabel = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric' });
const labels = { salary: 'Salary', bill: 'Bill', expense: 'Expense' };
const dialog = byId('entry-dialog');
const form = byId('entry-form');
const field = (name) => form.elements.namedItem(name);
const formatMoney = (cents) => (prefs.currency==='code'?codeCurrency:currency).format(cents / 100);
const today = new Date();
const selectedMonth = new Date(today.getFullYear(), today.getMonth(), 1);
let editingId = null;
let entries = [];


function monthKey(date) {
  return String(date.getFullYear()).padStart(4, '0') + '-' +
    String(date.getMonth() + 1).padStart(2, '0');
}

function render() { renderV4(); }
function openEntry(entry) {
  editingId = entry?.id ?? null;
  const currentDate=new Date();const activeDate = monthKey(selectedMonth) === monthKey(currentDate) ? currentDate : selectedMonth;
  byId('form-title').textContent = entry ? 'Edit entry' : 'Add entry';
  field('type').value = entry?.type ?? 'expense';
  field('type').disabled=!!(entry?.recurring_id||entry?.salary_schedule_id);
  byId('salary-frequency').value='once';
  field('person').value=entry?.person||'Shared';if(entry?.category&&!Array.from(byId('entry-category').options).some(o=>o.value===entry.category)){const o=el('option',entry.category);o.value=entry.category;byId('entry-category').append(o);}field('category').value=entry?.category||'General';byId('receipts').hidden=!entry;
  field('description').value = entry?.description ?? '';
  field('amount').value = entry ? (entry.cents / 100).toFixed(2) : '';
  field('date').value = entry?.date ?? monthKey(activeDate) + '-' +
    String(activeDate.getDate()).padStart(2, '0');
  byId('delete').hidden = !entry;
  refreshEntryFrequency();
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
const status=(msg)=>{byId('offline-status').textContent=msg;byId('settings-sync-status').textContent=msg;};
const msg=(id,text)=>{const el=byId(id);el.textContent=text;el.hidden=!text;};
const syncStatus=()=>navigator.onLine?'Synced · Shared family budget':'Offline · Last loaded values only. Reconnect to make changes.';
function controls(){
  byId('refresh').disabled=!user||busy||fetching||!navigator.onLine;
  const disabled=!user||busy||fetching||!navigator.onLine||!v4Ready||!debtReady;
  for(const id of ['add','add-activity','add-baby','import','prev','next','new-goal','new-check','new-rule','new-salary-rule','new-plan','upload-receipt'])if(byId(id))byId(id).disabled=disabled;
  for(const el of document.querySelectorAll('.edit,.write,#entry-form button[type=submit],#delete,#extra-form button[type=submit]'))el.disabled=disabled;
  for(const el of document.querySelectorAll('#new-limit,#limit-rows button'))el.disabled=disabled||!limitsReady;
  settingsControls(disabled);debtControls(disabled);
}
function hideDashboard(){
  epoch++;user=null;entries=[];editingId=null;editingRevision=null;pendingImport=null;
  clearV4();dashboard.hidden=true;auth.hidden=false;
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
  user=candidate;lastActivity=Date.now();renderPrivacy();auth.hidden=true;dashboard.hidden=false;msg('auth-error','');login.reset();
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
 if(!user||fetching||(busy&&!byId('signin').disabled)||!navigator.onLine)return;
 fetching=true;controls();status('Syncing…');const token=epoch;
 try{
  const results=await Promise.all([allRows(TABLE),...Object.values(v4Tables).map(allRows),allRows(LIMIT_TABLE).then(rows=>({rows})).catch(()=>null),allRows(PROFILE_TABLE).then(rows=>({rows})).catch(()=>null),allRows(DEBT_TABLE)]);
  if(token!==epoch)return;
  entries=results[0];Object.keys(v4Tables).forEach((k,i)=>v4[k]=results[i+1]);v4Ready=true;
  debts=results[results.length-1];debtReady=true;const limitResult=results[results.length-3];limitsReady=!!limitResult;if(limitResult)budgetLimits=limitResult.rows;
  const profileResult=results[results.length-2];const record=profileResult?.rows.find(r=>r.id===PROFILE_ID);profileReady=!!record;if(record)familyProfile=record;
  lastSync=new Date();byId('last-sync').textContent='Last financial sync: '+lastSync.toLocaleString('en-CA');
  renderProfile();renderPrivacy();render();status(syncStatus());msg('storage-error','');
 }catch{if(token===epoch){debtReady=false;limitsReady=false;profileReady=false;renderProfile();renderLimits();renderDebt();status('Sync unavailable. Showing last successfully loaded records.');msg('storage-error','Unable to sync all financial records. Check the 5.6 debt database upgrade and connection, then Sync now. Displayed balances may be stale; editing is disabled.');}}
 finally{fetching=false;controls();}
}
function editAllowed(){return !!user&&v4Ready&&debtReady&&!busy&&!fetching&&navigator.onLine;}
byId('add').addEventListener('click',()=>{if(editAllowed())openEntry();});
byId('cancel').addEventListener('click',()=>dialog.close());
byId('refresh').addEventListener('click',load);
for(const [id,delta] of [['prev',-1],['next',1]])byId(id).addEventListener('click',()=>{
  if(!editAllowed())return;selectedMonth.setMonth(selectedMonth.getMonth()+delta);render();controls();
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
function refreshEntryFrequency(){
 const show=!editingId&&field('type').value==='salary';
 byId('salary-frequency-wrap').hidden=!show;
 byId('salary-frequency').disabled=!show;
 const recurring=show&&byId('salary-frequency').value!=='once';
 byId('salary-frequency-hint').hidden=!recurring;
 byId('entry-save').textContent=recurring?'Continue to schedule':'Save entry';
}
field('type').addEventListener('change',refreshEntryFrequency);
byId('salary-frequency').addEventListener('change',refreshEntryFrequency);
form.addEventListener('submit',async e=>{
  e.preventDefault();if(!editAllowed())return;
  const entry={type:field('type').value,description:field('description').value.trim(),cents:Math.round(field('amount').valueAsNumber*100),date:field('date').value,person:field('person').value,category:field('category').value};
  if(!validEntry({...entry,id:editingId||'new'})){msg('form-error','Check the description, amount and date.');return;}
  const freq=byId('salary-frequency').value;
  if(!editingId&&entry.type==='salary'&&freq!=='once'){
    dialog.close();ruleEditor(null,true,{name:entry.description,cents:entry.cents,person:entry.person,frequency:freq,first:entry.date});return;
  }
  const op=editingId?()=>api.from(TABLE).update(entry).eq('id',editingId).eq('revision',editingRevision).select('id'):()=>api.from(TABLE).insert({...entry,id:crypto.randomUUID()}).select('id');
  if(await persist(op)&&user){const [y,m]=entry.date.split('-').map(Number);selectedMonth.setFullYear(y,m-1,1);dialog.close();await load();}
});
byId('delete').addEventListener('click',async()=>{
  if(!editingId||!editAllowed()||!confirm('Delete this transaction for both family members? Remove any attached receipts first. Deleting a linked bill or paycheque makes that scheduled occurrence unrecorded.'))return;
  try{const r=await api.storage.from(BUCKET).list(editingId,{limit:1});if(r.error)throw r.error;if(r.data.length){msg('form-error','Remove the attached receipts before deleting the transaction.');return;}}catch{msg('form-error','Could not verify receipts. Try again.');return;}
  if(await persist(()=>api.from(TABLE).delete().eq('id',editingId).eq('revision',editingRevision).select('id'))&&user){dialog.close();await load();}
});
byId('export').addEventListener('click',()=>{
  if(!user||!v4Ready||!debtReady||fetching||busy||prefs.privacy)return;const payload={version:1,entries:entries.filter(x=>x.date.slice(0,7)===monthKey(selectedMonth)).map(({id,type,description,cents,date,person,category})=>({id,type,description,cents,date,person,category}))};
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='Family-budget-'+monthKey(selectedMonth)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);msg('backup-status','Unencrypted transaction backup prepared. Goals, schedules, checklists, leave plans and receipt files are not included. Budget limits and debt accounts (including credit purchases and payments) are not included. Keep it private.');
});
function validList(list){
  if(!Array.isArray(list)||!list.every(validEntry)||new Set(list.map(x=>x.id)).size!==list.length||list.length>5000)throw Error('Invalid backup, or more than 5,000 entries.');
  return list;
}
async function importRows(list){
  if(!editAllowed())return;
  const rows=validList(list).map(({id,type,description,cents,date,person,category})=>({id:/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)?id:crypto.randomUUID(),type,description,cents,date,person:['Shared','Alen','Feba'].includes(person)?person:'Shared',category:categories.includes(category)?category:'General'}));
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
byId('import').addEventListener('click',()=>{if(editAllowed()&&!prefs.privacy)byId('backup-file').click();});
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
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&user&&!document.querySelector('dialog[open]')&&!busy)load();});
setInterval(()=>{if(user&&document.visibilityState==='visible'&&!document.querySelector('dialog[open]')&&!busy&&!byId('import-dialog').open)load();},30000);
const v4Tables={goals:'family_goals',savings:'family_savings',checklist:'family_checklist',rules:'family_recurring',plans:'family_leave',salaryRules:'family_salary_schedules'};
let v4={},v4Ready=false,extraSave=null,receiptEntry=null;
const BUCKET='family-receipts-v4';
const categories=['General','Housing','Utilities','Groceries','Dining','Transport','Insurance','Phone & internet','Health','Entertainment','Shopping','Baby · Gear','Baby · Clothing','Baby · Nursery','Baby · Feeding','Baby · Diapers','Baby · Medical','Baby · Childcare','Baby · Other','Other'];
const babyCats=categories.filter(x=>x.startsWith('Baby ·'));
const isBaby=x=>x.type!=='salary'&&(x.category||'').startsWith('Baby ·');
const sum=(rows,key='cents')=>rows.reduce((n,x)=>n+Number(x[key]||0),0);
const monthEntries=()=>financialEntries().filter(x=>x.date.slice(0,7)===monthKey(selectedMonth));
const monthSavings=()=>v4.savings.filter(x=>x.date.slice(0,7)===monthKey(selectedMonth));
const dateToday=()=>monthKey(new Date())+'-'+String(new Date().getDate()).padStart(2,'0');
const selectedDate=()=>monthKey(selectedMonth)===dateToday().slice(0,7)?dateToday():monthKey(selectedMonth)+'-01';
const signed=x=>x.type==='salary'?Number(x.cents):-Number(x.cents);
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n;};
const button=(label,fn,cls='secondary write')=>{const n=el('button',label,cls);n.type='button';n.addEventListener('click',fn);return n;};
const wrap=(...nodes)=>{const n=el('div',null,'item-actions');n.append(...nodes);return n;};
const empty=(parent,text)=>{parent.append(el('p',text,'note'));};
function item(parent,title,detail,...actions){const n=el('div',null,'item');const head=el('div',null,'item-head');head.append(el('strong',title));n.append(head);if(detail)n.append(el('p',detail,'muted'));if(actions.length)n.append(wrap(...actions));parent.append(n);return n;}
function progress(parent,value,max){const bar=el('div',null,'progress');const fill=el('span');fill.style.width=Math.max(0,Math.min(100,max?value/max*100:0))+'%';bar.append(fill);parent.append(bar);}
function chart(parent,groups){parent.replaceChildren();const max=Math.max(1,...Object.values(groups));if(!Object.keys(groups).length)empty(parent,'No spending this month.');for(const [name,amount] of Object.entries(groups).sort((a,b)=>b[1]-a[1])){const line=el('div',null,'barline');line.append(el('span',name),el('strong',formatMoney(amount)));progress(line,amount,max);parent.append(line);}}
function options(select,values){select.replaceChildren(...values.map(x=>{const n=el('option',x);n.value=x;return n;}));}
options(byId('entry-category'),categories);for(const c of [...categories,'Debt interest','Debt payment']){const n=el('option',c);n.value=c;byId('filter-category').append(n);}
async function allRows(table){const rows=[];for(let offset=0;offset<50000;offset+=500){const {data,error}=await api.from(table).select('*').order('id',{ascending:true}).range(offset,offset+499);if(error)throw error;rows.push(...data);if(data.length<500)return rows;}throw Error('Record limit reached');}
function clearV4(){clearDebt();clearSettings();clearLimits();v4={goals:[],savings:[],checklist:[],rules:[],plans:[],salaryRules:[]};v4Ready=false;extraSave=null;receiptEntry=null;for(const id of ['goals','savings-history','baby-spend','checklist','rules','plans','analytics','salary-rules','receipt-list','extra-fields','print-report','balance-explain','salary-split','previous-comparison','check-summary','baby-total','savings-total','saved-total','receipt-caption','receipt-status','spend-total','spend-legend','income-breakdown','savings-rate','month-delta','year-trend','calendar-total','calendar-grid','calendar-selection'])byId(id).replaceChildren();calendarSelection='';byId('spend-donut').style.background='';byId('spend-donut').setAttribute('aria-label','Spending breakdown');byId('receipt-file').value='';setRecurringTab('bills');tab('home');resetActivityFilters(false);msg('family-error','');}
function tab(name){activePanel=name;for(const b of document.querySelectorAll('[data-tab]')){const active=b.dataset.tab===name;b.setAttribute('aria-selected',String(active));byId('panel-'+b.dataset.tab).hidden=!active;}renderPrivacy();}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
// Local presentation state; changing tabs never modifies schedule data.
const recurringTabs=['bills','income'];
let currentRecurringTab='bills';
function setRecurringTab(name,scroll=false){
 if(!recurringTabs.includes(name))return;
 const changed=currentRecurringTab!==name;
 currentRecurringTab=name;
 for(const id of recurringTabs){
  const button=byId('recurring-tab-'+id),active=id===name;
  button.setAttribute('aria-selected',String(active));
  button.tabIndex=active?0:-1;
  byId('recurring-view-'+id).hidden=!active;
 }
 if(scroll&&changed)window.scrollTo({top:0,behavior:'auto'});
}
for(const name of recurringTabs){
 const b=byId('recurring-tab-'+name);
 b.onclick=()=>setRecurringTab(name,true);
 b.addEventListener('keydown',e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  const next=e.key==='Home'?'bills':e.key==='End'?'income':name==='bills'?'income':'bills';
  setRecurringTab(next,true);byId('recurring-tab-'+next).focus({preventScroll:true});
 });
}

function stats(rows){return {income:sum(rows.filter(x=>x.type==='salary')),bills:sum(rows.filter(x=>x.type==='bill'&&!isBaby(x))),expenses:sum(rows.filter(x=>x.type==='expense'&&!isBaby(x))),baby:sum(rows.filter(isBaby))};}
function totalsForMonth(){const key=monthKey(selectedMonth),rows=monthEntries(),m=stats(rows);const transfers=sum(monthSavings()),creditCosts=sum(rows.filter(x=>x.debtAccount)),debtPayments=debtCashPayments(e=>e.date.slice(0,7)===key);const carry=entries.filter(x=>x.date.slice(0,7)<key).reduce((a,x)=>a+signed(x),0)-sum(v4.savings.filter(x=>x.date.slice(0,7)<key))-debtCashPayments(e=>e.date.slice(0,7)<key);return {...m,transfers,carry,creditCosts,debtPayments,available:carry+m.income-m.bills-m.expenses-m.baby-transfers+creditCosts-debtPayments,saved:sum(v4.savings.filter(x=>x.date.slice(0,7)<=key))};}
function renderV4(){
 if(!v4Ready)return;
 const key=monthKey(selectedMonth),rows=monthEntries(),m=totalsForMonth();
 byId('month').textContent=monthLabel.format(selectedMonth);
 for(const [id,val] of Object.entries({'remaining':m.available,'salary-total':m.income,'bill-total':m.bills,'expense-total':m.expenses,'baby-total':m.baby,'savings-total':m.transfers,'saved-total':m.saved}))byId(id).textContent=formatMoney(val);
 byId('balance-explain').textContent='Opening balance '+formatMoney(m.carry)+(m.debtPayments||m.creditCosts?' · Debt payments '+formatMoney(m.debtPayments)+' · Credit spending '+formatMoney(m.creditCosts):'');
 const groups={};for(const r of rows.filter(x=>x.type!=='salary')){const k=r.category==='General'?(r.type==='bill'?'Bills · General':'Expenses · General'):r.category;groups[k]=(groups[k]||0)+Number(r.cents);}chart(byId('analytics'),groups);
 byId('salary-split').textContent=['Alen','Feba','Shared'].map(p=>displayPerson(p)+' income: '+formatMoney(sum(rows.filter(r=>r.type==='salary'&&r.person===p)))).join(' · ');
 const prior=new Date(selectedMonth);prior.setMonth(prior.getMonth()-1);const pm=stats(financialEntries().filter(r=>r.date.slice(0,7)===monthKey(prior)));
 byId('previous-comparison').textContent='Spending this month: '+formatMoney(m.bills+m.expenses+m.baby)+' · Previous month: '+formatMoney(pm.bills+pm.expenses+pm.baby);
 renderActivity();renderGoals();renderBaby();renderRules();renderPlans();renderLimits();renderNewAnalytics(m,rows,pm);renderCalendar();renderDebt();
}
const activityFilterIds=['search','filter-type','filter-person','filter-category'];
function resetActivityFilters(refresh=true){for(const id of activityFilterIds)byId(id).value='';byId('reset-filters').disabled=true;if(refresh)renderActivity();}
function renderActivity(){
 byId('reset-filters').disabled=!activityFilterIds.some(id=>byId(id).value!=='');
 if(!v4Ready)return;const q=byId('search').value.toLowerCase().trim(),type=byId('filter-type').value,person=byId('filter-person').value,category=byId('filter-category').value;
 const rows=[...monthEntries(),...debtPaymentEntries().filter(e=>e.date.slice(0,7)===monthKey(selectedMonth))].filter(x=>(!q||[x.description,x.category,x.person,displayPerson(x.person),x.date,formatDate(x.date)].join(' ').toLowerCase().includes(q))&&(!type||x.type===type)&&(!person||x.person===person)&&(!category||x.category===category)).sort((a,b)=>b.date.localeCompare(a.date));
 const out=byId('entries');out.replaceChildren();byId('empty').hidden=rows.length>0;
 for(const r of rows){const li=el('li',null,'entry'),info=el('div',null,'entry-info');info.append(el('strong',r.description),el('small',(r.type==='debt-payment'?'Debt payment':r.debtAccount?'Credit expense':labels[r.type])+' · '+displayPerson(r.person)+' · '+r.category+' · '+formatDate(r.date)));li.append(info,el('span',(r.type==='salary'?'+':'')+formatMoney(signed(r)),'entry-money'+(r.type==='salary'?' income':'')),button('Edit',()=>{if(editAllowed()){if(r.debtAccount){const a=debts.find(x=>x.id===r.debtAccount),e=debtEvents(a).find(x=>x.id===r.debtEvent);debtEventEditor(a,e.kind,e);}else openEntry(r);}},'edit'));out.append(li);}
 controls();
}
for(const id of activityFilterIds)byId(id).addEventListener(id==='search'?'input':'change',renderActivity);
byId('reset-filters').onclick=()=>resetActivityFilters();
byId('add-activity').onclick=()=>{if(editAllowed())openEntry();};
byId('add-baby').onclick=()=>{if(editAllowed()){openEntry();field('category').value='Baby · Other';}};
function f(name,label,type='text',value='',more={}){return {name,label,type,value,...more};}
const moneyField=(name,label,value=0,zero=false)=>f(name,label,'number',value||zero?Number(value)/100:'',{min:zero?0:.01,max:999999999.99,step:.01});
function editor(title,fields,save){
 if(!editAllowed())return;
 extraSave=save;byId('extra-title').textContent=title;const parent=byId('extra-fields');parent.replaceChildren();msg('extra-error','');
 let advanced=null;
 for(const d of fields){
  const label=el('label',d.label),input=el(d.type==='select'?'select':'input');input.name=d.name;
  if(d.type==='select'){options(input,d.options);if(d.name==='person')relabelPeople(input,d.options);if(d.joint){const shared=[...input.options].find(o=>o.value==='Shared');if(shared)shared.textContent='Joint';}}
  else{input.type=d.type;input.maxLength=120;if(d.type==='date'){input.min='0001-01-01';input.max='9999-12-31';}if(d.type==='month'){input.min='0001-01';input.max='9999-12';}for(const k of ['min','max','step','placeholder'])if(d[k]!=null)input[k]=d[k];}
  input.value=d.value??'';input.required=d.required!==false;label.append(input);
  if(d.help)label.append(el('small',d.help,'note'));
  if(d.advanced){if(!advanced){advanced=el('details',null,'debt-form-advanced');advanced.append(el('summary','Advanced options'));parent.append(advanced);}advanced.append(label);}
  else parent.insertBefore(label,advanced);
 }
 byId('extra-dialog').showModal();
}
byId('extra-cancel').onclick=()=>byId('extra-dialog').close();
byId('extra-dialog').addEventListener('close',()=>{extraSave=null;byId('extra-fields').replaceChildren();});
byId('extra-form').onsubmit=async e=>{e.preventDefault();if(!extraSave||!editAllowed())return;const data=Object.fromEntries(new FormData(e.currentTarget));try{await extraSave(data);}catch{msg('extra-error','Check the values and try again.');}};
const cents=x=>Math.round(Number(x)*100);
const clean=x=>String(x).trim();
async function mutation(op,{close=false,errorId='family-error'}={}){
 if(!editAllowed())return false;busy=true;controls();const token=epoch;msg(errorId,'');let ok=false;
 try{const r=await op();if(r.error)throw r.error;if(token!==epoch)return false;if(!r.data?.length)throw Error('Conflict');ok=true;if(close&&byId('extra-dialog').open)byId('extra-dialog').close();}
 catch(e){if(token===epoch)msg(errorId,e.code==='23505'?'This item was already recorded. Sync and check.':e.code==='23503'?'This item has related records. Remove those first.':'Save not confirmed. Sync before retrying; the record may have changed on another device.');}
 finally{busy=false;controls();if(token===epoch)await load();}return ok;
}
function saveRow(table,row,record){return mutation(()=>record?api.from(table).update(row).eq('id',record.id).eq('revision',record.revision).select('id'):api.from(table).insert({...row,id:crypto.randomUUID()}).select('id'),{close:true,errorId:'extra-error'});}
function removeRow(table,record,label){if(confirm('Delete '+label+' for both family members?'))mutation(()=>api.from(table).delete().eq('id',record.id).eq('revision',record.revision).select('id'));}
function goalEditor(g){editor(g?'Edit savings goal':'New savings goal',[f('name','Goal name','text',g?.name),moneyField('target','Target (CAD)',g?.target_cents)],d=>saveRow(v4Tables.goals,{name:clean(d.name),target_cents:cents(d.target)},g));}
byId('new-goal').onclick=()=>goalEditor();
function transferEditor(g,r){editor(r?'Edit savings transfer':'Savings transfer · '+g.name,[f('direction','Type','select',r?.cents<0?'Withdraw':'Deposit',{options:['Deposit','Withdraw']}),moneyField('amount','Amount (CAD)',Math.abs(r?.cents||0)),f('date','Date','date',r?.date||selectedDate()),f('note','Note','text',r?.note||'',{required:false})],d=>{const amount=cents(d.amount)*(d.direction==='Withdraw'?-1:1);const current=sum(v4.savings.filter(x=>x.goal_id===g.id&&x.id!==r?.id));if(current+amount<0){msg('extra-error','Withdrawal exceeds the current recorded goal balance.');return;}const row={cents:amount,date:d.date,note:clean(d.note)};if(!r)row.goal_id=g.id;return saveRow(v4Tables.savings,row,r);});}
function renderGoals(){const a=byId('goals'),h=byId('savings-history');a.replaceChildren();h.replaceChildren();if(!v4.goals.length)empty(a,'Create your first goal, such as Baby fund or Emergency fund.');
 for(const g of v4.goals){const value=sum(v4.savings.filter(x=>x.goal_id===g.id));const n=item(a,g.name,formatMoney(value)+' / '+formatMoney(g.target_cents),button('Transfer',()=>transferEditor(g)),button('Edit',()=>goalEditor(g)),button('Delete',()=>removeRow(v4Tables.goals,g,'goal')));progress(n,value,g.target_cents);}
 for(const r of monthSavings().sort((a,b)=>b.date.localeCompare(a.date))){const g=v4.goals.find(x=>x.id===r.goal_id);item(h,(r.cents>0?'Deposit · ':'Withdrawal · ')+(g?.name||'Goal'),formatMoney(Math.abs(r.cents))+' · '+formatDate(r.date)+(r.note?' · '+r.note:''),button('Edit',()=>g&&transferEditor(g,r)),button('Delete',()=>removeRow(v4Tables.savings,r,'transfer')));}if(!h.children.length)empty(h,'No savings transfers in this month.');
}
function checklistEditor(r){editor(r?'Edit baby item':'New baby item',[f('name','Item','text',r?.name),f('category','Category','select',r?.category||babyCats[0],{options:babyCats}),moneyField('estimate','Estimated cost (CAD)',r?.estimate_cents,true)],d=>saveRow(v4Tables.checklist,{name:clean(d.name),category:d.category,estimate_cents:cents(d.estimate),purchased:r?.purchased||false},r));}
byId('new-check').onclick=()=>checklistEditor();
function renderBaby(){const b=byId('baby-spend'),c=byId('checklist');const groups={};for(const r of monthEntries().filter(isBaby))groups[r.category]=(groups[r.category]||0)+Number(r.cents);chart(b,groups);c.replaceChildren();const done=v4.checklist.filter(x=>x.purchased);byId('check-summary').textContent=done.length+' of '+v4.checklist.length+' purchased · Estimated total '+formatMoney(sum(v4.checklist,'estimate_cents'))+' · Remaining estimate '+formatMoney(sum(v4.checklist.filter(x=>!x.purchased),'estimate_cents'));
 for(const r of v4.checklist){const n=item(c,r.name,r.category+' · '+formatMoney(r.estimate_cents),button(r.purchased?'Mark not purchased':'Mark purchased',()=>mutation(()=>api.from(v4Tables.checklist).update({purchased:!r.purchased}).eq('id',r.id).eq('revision',r.revision).select('id'))),button('Edit',()=>checklistEditor(r)),button('Delete',()=>removeRow(v4Tables.checklist,r,'checklist item')));n.prepend(el('span',r.purchased?'Purchased':'To buy','badge'));}if(!c.children.length)empty(c,'Add baby items you plan to buy.');
}
const frequencyLabels={weekly:'Weekly',biweekly:'Every 2 weeks (biweekly)',semimonthly:'Twice a month',monthly:'Monthly',quarterly:'Every 3 months',annually:'Yearly'};
const frequency=r=>r.frequency||'monthly';
const dayNumber=d=>Date.parse(d+'T00:00:00Z')/86400000;
const isoDay=n=>new Date(n*86400000).toISOString().slice(0,10);
function daysInMonth(key){const d=new Date(key+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1,0);return d.getUTCDate();}
function dateOn(key,day){return key+'-'+String(Math.min(day,daysInMonth(key))).padStart(2,'0');}
function dueDate(r,key=monthKey(selectedMonth)){return dateOn(key,r.due_day);}
function legacyFirst(r){return dueDate(r,r.start_month);}
function scheduledDates(r,key){
 const freq=frequency(r),anchor=r.first_due_date||legacyFirst(r),start=key+'-01',end=dateOn(key,31);
 if(!r.active||key<r.start_month||anchor>end||(r.end_date&&r.end_date<start))return [];
 let dates=[];
 if(freq==='weekly'||freq==='biweekly'){
  const interval=freq==='weekly'?7:14,base=dayNumber(anchor),lo=dayNumber(start),hi=dayNumber(end);
  for(let n=base+Math.max(0,Math.ceil((lo-base)/interval))*interval;n<=hi;n+=interval)dates.push(isoDay(n));
 }else if(freq==='monthly'||freq==='semimonthly'){
  dates=[dueDate(r,key)];if(freq==='semimonthly')dates.push(dateOn(key,r.second_due_day));
 }else if(freq==='quarterly'||freq==='annually'){
  const [y,m]=key.split('-').map(Number),[ay,am,ad]=anchor.split('-').map(Number),delta=(y-ay)*12+m-am;
  if(delta>=0&&delta%(freq==='quarterly'?3:12)===0)dates=[dateOn(key,ad)];
 }
 return [...new Set(dates)].filter(d=>d>=start&&d<=end&&d>=anchor&&(!r.end_date||d<=r.end_date)).sort();
}
function ruleEditor(r,salary=false,prefill={}){
 if(!editAllowed())return;
 const locked=!!r&&entries.some(x=>(salary?x.salary_schedule_id:x.recurring_id)===r.id),first=r?(r.first_due_date||legacyFirst(r)):(prefill.first||selectedDate());
 editor(r?(salary?'Edit salary schedule':'Edit recurring bill'):(salary?'New salary schedule':'New recurring bill'),[
  f('name',salary?'Salary name / employer':'Bill name','text',r?.name??prefill.name),moneyField('amount',salary?'Take-home pay per cheque (CAD)':'Amount per payment (CAD)',r?.cents??prefill.cents),
  f('frequency',salary?'Pay frequency':'Payment frequency','select',frequency(r||prefill),{options:Object.keys(frequencyLabels)}),
  f('first','Schedule starts on','date',first),
  f('day','Day of month (31 = month end)','number',r?.due_day||Number(first.slice(-2)),{min:1,max:31,step:1}),
  f('second','Second day of month (31 = month end)','number',r?.second_due_day||31,{min:2,max:31,step:1}),
  f('end','Last eligible payment date (optional)','date',r?.end_date||'',{required:false}),
  f('person','Person','select',r?.person||prefill.person||'Shared',{options:['Shared','Alen','Feba']})
 ],d=>{
  const freq=locked?frequency(r):d.frequency,anchor=locked?(r.first_due_date||legacyFirst(r)):d.first;
  const day=locked?r.due_day:(['monthly','semimonthly'].includes(freq)?Number(d.day):Number(anchor.slice(-2)));
  const second=locked?(r.second_due_day??null):freq==='semimonthly'?Number(d.second):null;
  if(!frequencyLabels[freq]||!Number.isFinite(dayNumber(anchor))||!Number.isInteger(day)||day<1||day>31||!clean(d.name)||!Number.isSafeInteger(cents(d.amount))||cents(d.amount)<=0){msg('extra-error','Check name, amount and schedule dates.');return;}
  if(freq==='semimonthly'&&(day>27||!Number.isInteger(second)||second<=day||second>31)){msg('extra-error','Choose a first day from 1–27 and a later second day.');return;}
  if(d.end&&d.end<anchor){msg('extra-error','The last date cannot be before the schedule starts.');return;}
  if(!locked&&r&&entries.some(x=>(salary?x.salary_schedule_id:x.recurring_id)===r.id)){msg('extra-error','A payment was recorded. Reopen this schedule before editing its timing.');return;}
  return saveRow(salary?v4Tables.salaryRules:v4Tables.rules,{name:clean(d.name),cents:cents(d.amount),due_day:day,start_month:locked?r.start_month:anchor.slice(0,7),person:d.person,active:r?.active??true,frequency:freq,first_due_date:locked?(r.first_due_date??null):anchor,second_due_day:second,end_date:d.end||null},r);
 });
 const parent=byId('extra-fields'),get=n=>parent.querySelector('[name="'+n+'"]'),freq=get('frequency'),start=get('first'),day=get('day'),second=get('second');
 for(const option of freq.options)option.textContent=frequencyLabels[option.value];
 const explanation=el('p','','note');parent.append(explanation);
 const refresh=()=>{
  const v=freq.value,showDay=['monthly','semimonthly'].includes(v),showSecond=v==='semimonthly';
  for(const [input,visible] of [[day,showDay],[second,showSecond]]){input.parentElement.hidden=!visible;input.disabled=locked||!visible;input.required=!locked&&visible;}
  day.max=showSecond?27:31;
  explanation.textContent=locked?'Timing is locked because payments already exist. Set an end date and add a new schedule to change frequency.':v==='biweekly'?'Repeats every 14 days. Some months will have three payments.':v==='weekly'?'Repeats every 7 days.':v==='semimonthly'?'Two fixed dates per month, on or after the start date.':v==='monthly'?'Repeats on the selected day on or after the start date. Short months use their last day.':'Repeats from the start date; short months use their last day.';
 };
 freq.disabled=locked;start.disabled=locked;
 let dayEdited=!!r;day.addEventListener('input',()=>dayEdited=true);
 start.addEventListener('change',()=>{if(!dayEdited)day.value=Number(start.value.slice(-2));refresh();});freq.addEventListener('change',refresh);refresh();
}
byId('new-rule').onclick=()=>ruleEditor();
byId('new-salary-rule').onclick=()=>ruleEditor(null,true);
function billPayment(r,due=r.due||dueDate(r)){
 return entries.find(x=>r.salary?x.salary_schedule_id===r.id&&x.salary_occurrence===due:x.recurring_id===r.id&&(x.recurring_occurrence?x.recurring_occurrence===due:frequency(r)==='monthly'&&x.recurring_month===due.slice(0,7)));
}
function billState(r){return billPayment(r)?'Paid':(r.due||dueDate(r))<dateToday()?'Overdue':'Upcoming';}
function scheduleOccurrences(salary=false){
 const key=monthKey(selectedMonth),out=[];
 for(const source of (salary?(v4.salaryRules||[]):v4.rules)){
  const r={...source,salary};
  const dates=new Set(scheduledDates(r,key));
  for(const x of entries){if(salary){if(x.salary_schedule_id===r.id&&x.salary_occurrence?.slice(0,7)===key)dates.add(x.salary_occurrence);continue;}if(x.recurring_id!==r.id)continue;if(x.recurring_occurrence?.slice(0,7)===key)dates.add(x.recurring_occurrence);else if(!x.recurring_occurrence&&x.recurring_month===key)dates.add(dueDate(r,key));}
  for(const due of dates){const paid=billPayment(r,due);out.push({...r,due,cents:paid?.cents??r.cents});}
 }
 return out.sort((a,b)=>a.due.localeCompare(b.due)||a.name.localeCompare(b.name));
}
function scheduledBills(){return scheduleOccurrences(false);}
function scheduledIncome(){return scheduleOccurrences(true);}
function paymentRow(r,d){
 const due=r.due||dueDate(r),monthly=frequency(r)==='monthly';
 const base={id:crypto.randomUUID(),description:r.name,cents:cents(d.amount),date:d.date,person:r.person||'Shared',category:'General'};
 return r.salary?{...base,type:'salary',salary_schedule_id:r.id,salary_occurrence:due}:{...base,type:'bill',recurring_id:r.id,recurring_month:monthly?due.slice(0,7):null,recurring_occurrence:monthly?null:due};
}
function paymentDateWarning(due,date,today=dateToday()){
 const future=date>today,crossMonth=due.slice(0,7)!==date.slice(0,7);
 if(!future&&!crossMonth)return '';
 const month=monthLabel.format(new Date(date+'T12:00:00'));
 return (future?'This date is in the future. Confirm only for testing or if you intend to record a future-dated transaction. It will count in the recorded month as income or spending, not merely a schedule.\n\n':'')+
  (crossMonth?'The payment date is in a different month from the scheduled date.\n\n':'')+
  'Record this transaction on '+formatDate(date)+' ('+month+')?';
}
function paymentStatusDetail(r){
 const recorded=billPayment(r),state=r.salary?incomeState(r):billState(r);
 return state+(recorded?' · Recorded '+formatDate(recorded.date):'');
}
function paymentAction(r){
 const recorded=billPayment(r);
 return recorded?button('View / edit entry',()=>{if(editAllowed())openEntry(recorded);}):button(r.salary?'Record received':'Record payment',()=>pay(r),'primary write');
}
function pay(r){
 if(!editAllowed()||billPayment(r))return;
 const due=r.due||dueDate(r);
 editor((r.salary?'Record paycheque · ':'Record payment · ')+r.name+' · '+formatDate(due),[moneyField('amount','Actual amount (CAD)',r.cents),f('date',r.salary?'Actual deposit date':'Actual payment date','date',due)],d=>{
  const row=paymentRow(r,d);if(!validEntry(row)){msg('extra-error','Check the amount and payment date.');return;}
  if(billPayment(r)){msg('extra-error','This payment is already recorded.');return;}
  const warning=paymentDateWarning(due,row.date);
  if(warning&&!confirm(warning))return;
  return mutation(()=>api.from(TABLE).insert(row).select('id'),{close:true,errorId:'extra-error'});
 });
 byId('extra-fields').append(el('p','Defaults to the scheduled date. Change it if the actual payment arrived on a different date. Your Activity and totals use the recorded date.','note'));
}
function renderRules(){
 renderSalaryRules();
 const list=scheduledBills(),pending=list.filter(x=>billState(x)!=='Paid'),out=byId('rules');
 out.replaceChildren();
 const summary=formatMoney(sum(list))+' total · '+formatMoney(sum(pending))+' remaining · '+pending.length+' unpaid';
 if(list.length)out.append(el('p',summary,'note'));
 for(const r of v4.rules.slice().sort((a,b)=>a.name.localeCompare(b.name))){
  const rows=list.filter(x=>x.id===r.id);
  const n=item(out,r.name,formatMoney(r.cents)+' per payment · '+frequencyLabels[frequency(r)]+(r.active?'':' · Paused')+(r.end_date?' · Ends '+formatDate(r.end_date):''),
   button('Edit',()=>ruleEditor(r)),button(r.active?'Pause':'Resume',()=>mutation(()=>api.from(v4Tables.rules).update({active:!r.active}).eq('id',r.id).eq('revision',r.revision).select('id'))),
   button('Delete schedule',()=>removeRow(v4Tables.rules,r,'bill schedule (past payments remain)')));
  if(!rows.length)n.append(el('p','No payments scheduled this month.','muted'));
  else for(const x of rows){const line=el('div',null,'bill-installment');line.append(el('strong',formatDate(x.due)),el('span',formatMoney(x.cents)+' · '+paymentStatusDetail(x),'muted'),paymentAction(x));n.append(line);}
 }
 if(!v4.rules.length)empty(out,'Add your first recurring bill.');
}
function incomeState(r){return billPayment(r)?'Received':r.due<dateToday()?'Not received':'Expected';}
function renderSalaryRules(){
 const list=scheduledIncome(),pending=list.filter(x=>!billPayment(x)),out=byId('salary-rules');
 out.replaceChildren();
 if(list.length){
  const summary=formatMoney(sum(list))+' scheduled / recorded · '+formatMoney(sum(pending))+' still expected';
  out.append(el('p',summary,'note'));
 }
 for(const r of (v4.salaryRules||[]).slice().sort((a,b)=>a.name.localeCompare(b.name))){
  const rows=list.filter(x=>x.id===r.id);
  const n=item(out,r.name,displayPerson(r.person)+' · '+formatMoney(r.cents)+' per paycheque · '+frequencyLabels[frequency(r)]+(r.active?'':' · Paused')+(r.end_date?' · Ends '+formatDate(r.end_date):''),
   button('Edit',()=>ruleEditor(r,true)),button(r.active?'Pause':'Resume',()=>mutation(()=>api.from(v4Tables.salaryRules).update({active:!r.active}).eq('id',r.id).eq('revision',r.revision).select('id'))),
   button('Delete schedule',()=>removeRow(v4Tables.salaryRules,r,'salary schedule (recorded income remains)')));
  if(!rows.length)n.append(el('p','No paycheques scheduled this month.','muted'));
  for(const x of rows){const line=el('div',null,'bill-installment');line.append(el('strong',formatDate(x.due)),el('span',formatMoney(x.cents)+' · '+paymentStatusDetail(x),'muted'),paymentAction(x));n.append(line);}
 }
 if(!(v4.salaryRules||[]).length)empty(out,'Add a salary schedule for each income source.');
}
function planEditor(r){editor(r?'Edit leave scenario':'New leave scenario',[f('name','Scenario name','text',r?.name||'Feba’s leave'),f('start','Start date','date',r?.start_date||dateToday()),f('weeks','Weeks of leave','number',r?.weeks||5,{min:1,max:104,step:1}),moneyField('normal','Normal weekly take-home pay',r?.normal_weekly_cents,true),moneyField('leave','Expected weekly leave income',r?.leave_weekly_cents,true),moneyField('other','Other weekly household income',r?.other_weekly_cents,true),moneyField('expenses','Weekly household expenses',r?.expenses_weekly_cents,true)],d=>saveRow(v4Tables.plans,{name:clean(d.name),start_date:d.start,weeks:Number(d.weeks),normal_weekly_cents:cents(d.normal),leave_weekly_cents:cents(d.leave),other_weekly_cents:cents(d.other),expenses_weekly_cents:cents(d.expenses)},r));}
byId('new-plan').onclick=()=>planEditor();
function renderPlans(){const out=byId('plans');out.replaceChildren();for(const r of v4.plans){const loss=(r.normal_weekly_cents-r.leave_weekly_cents)*r.weeks,remaining=(r.leave_weekly_cents+r.other_weekly_cents-r.expenses_weekly_cents)*r.weeks;const n=item(out,r.name,formatDate(r.start_date)+' · '+r.weeks+' weeks',button('Edit',()=>planEditor(r)),button('Delete',()=>removeRow(v4Tables.plans,r,'leave scenario')));n.append(el('p','Projected household cash remaining: '+formatMoney(remaining)),el('p','Change in pay versus normal: '+formatMoney(-loss),'muted'),el('p','Suggested shortfall reserve: '+formatMoney(Math.max(0,-remaining)),'muted'));}if(!out.children.length)empty(out,'Create a scenario to estimate your family’s cash flow during leave.');}
function downloadBlob(blob,name){const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
byId('receipts').onclick=()=>{if(!editAllowed()||!editingId)return;receiptEntry=editingId;byId('receipt-caption').textContent=field('description').value+' · JPG, PNG, WebP, PDF · up to 10 MB';byId('receipt-dialog').showModal();loadReceipts();};
byId('close-receipts').onclick=()=>byId('receipt-dialog').close();
byId('receipt-dialog').addEventListener('close',()=>{receiptEntry=null;byId('receipt-file').value='';byId('receipt-list').replaceChildren();msg('receipt-status','');});
async function loadReceipts(){const id=receiptEntry,token=epoch;if(!id||!user)return;msg('receipt-status','Loading…');try{const {data,error}=await api.storage.from(BUCKET).list(id,{limit:100,sortBy:{column:'name',order:'asc'}});if(error)throw error;if(token!==epoch||id!==receiptEntry)return;const out=byId('receipt-list');out.replaceChildren();for(const r of data){const path=id+'/'+r.name;item(out,r.name.slice(37)||'Receipt','Private file',button('Download',async()=>{if(!user)return;const t=epoch;try{const {data,error}=await api.storage.from(BUCKET).download(path);if(error)throw error;if(t===epoch&&receiptEntry===id)downloadBlob(data,r.name.slice(37)||'receipt');}catch{if(t===epoch)msg('receipt-status','Download failed.');}},'secondary'),button('Remove',async()=>{if(!editAllowed()||!confirm('Remove this receipt?'))return;busy=true;controls();try{const {error}=await api.storage.from(BUCKET).remove([path]);if(error)throw error;if(token===epoch)await loadReceipts();}catch{if(token===epoch)msg('receipt-status','Removal not confirmed.');}finally{busy=false;controls();}}));}msg('receipt-status',data.length?'':'No receipts attached.');controls();}catch{if(token===epoch)msg('receipt-status','Unable to load receipts.');}}
byId('upload-receipt').onclick=async()=>{if(!editAllowed()||!receiptEntry)return;const file=byId('receipt-file').files[0],id=receiptEntry,token=epoch;if(!file||file.size>10485760||!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type)){msg('receipt-status','Choose a JPG, PNG, WebP or PDF under 10 MB.');return;}busy=true;controls();try{const path=id+'/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-100);const {error}=await api.storage.from(BUCKET).upload(path,file,{contentType:file.type,upsert:false});if(error)throw error;if(token===epoch&&receiptEntry===id){byId('receipt-file').value='';await loadReceipts();}}catch{if(token===epoch)msg('receipt-status','Upload not confirmed. Check receipt list before retrying.');}finally{busy=false;controls();}};
byId('report').onclick=()=>{if(!user||!v4Ready||!debtReady||fetching||busy||prefs.privacy)return;const p=byId('print-report'),m=totalsForMonth();p.replaceChildren(el('h1','Budget Family · '+monthLabel.format(selectedMonth)),el('p','Private monthly report · CAD'),el('h2','Summary'));const values=[['Opening balance',m.carry],['Salary',m.income],['Bills',m.bills],['Other expenses',m.expenses],['Baby expenses',m.baby],['Net savings transfers',m.transfers],['Available balance',m.available],['Total saved',m.saved]];if(m.creditCosts||m.debtPayments)values.splice(6,0,['Credit-financed spending (not cash outflow)',m.creditCosts],['Debt repayments (cash outflow)',m.debtPayments]);for(const [k,v] of values)p.append(el('p',k+': '+formatMoney(v)));p.append(el('h2','Transactions'));const table=el('table'),thead=el('thead'),head=el('tr');for(const k of ['Date','Description','Person','Category','Amount'])head.append(el('th',k));thead.append(head);table.append(thead);const tbody=el('tbody');for(const r of monthEntries().sort((a,b)=>a.date.localeCompare(b.date))){const row=el('tr');for(const x of [formatDate(r.date),r.description,displayPerson(r.person),r.category,formatMoney(signed(r))])row.append(el('td',x));tbody.append(row);}table.append(tbody);p.append(table,el('h2','Savings transfers'));for(const r of monthSavings())p.append(el('p',formatDate(r.date)+' · '+(v4.goals.find(g=>g.id===r.goal_id)?.name||'Goal')+' · '+formatMoney(r.cents)));appendLimitsReport(p);appendDebtReport(p);window.print();};
window.addEventListener('afterprint',()=>byId('print-report').replaceChildren());
// Version 5.1: separate monthly, shared spending limits. No transaction writes.
const LIMIT_TABLE='family_budget_limits';
let budgetLimits=[],limitsReady=false;
const budgetCategory=r=>isBaby(r)?'Baby expenses':r.category||'General';
const monthLimits=()=>budgetLimits.filter(r=>r.month===monthKey(selectedMonth));
function limitActual(rows,category){return sum(rows.filter(r=>r.type!=='salary'&&budgetCategory(r)===category));}
function limitMetrics(r,rows=monthEntries()){
 const cap=Number(r.limit_cents),spent=limitActual(rows,r.category),remaining=cap-spent;
 const state=spent>cap?'over':spent===cap?'full':spent*100>=cap*warningThreshold()?'near':'ok';
 return {cap,spent,remaining,state,percent:Math.round(spent/cap*100)};
}
function limitLabel(m){return m.state==='over'?formatMoney(-m.remaining)+' over budget':m.state==='full'?'Limit reached':formatMoney(m.remaining)+' remaining'+(m.state==='near'?' · Approaching limit':'');}
function clearLimits(){
 budgetLimits=[];limitsReady=false;
 for(const id of ['limit-summary','limit-home-summary','limit-rows'])byId(id).replaceChildren();
 msg('limit-error','');
}
function limitSummary(out,list,rows){
 out.replaceChildren();
 if(!limitsReady){empty(out,'Budget limits unavailable. Sync after running the 5.1 database upgrade.');return;}
 if(!list.length){empty(out,'No spending limits for '+monthLabel.format(selectedMonth)+'.');return;}
 const metrics=list.map(r=>limitMetrics(r,rows)),cap=sum(metrics,'cap'),spent=sum(metrics,'spent');
 const over=metrics.filter(m=>m.state==='over').length,near=metrics.filter(m=>m.state==='near'||m.state==='full').length;
 const box=el('div',null,'limit-summary');box.append(el('strong',formatMoney(spent)+' / '+formatMoney(cap)),el('p','Actual spending / planned limits · Budgeted categories only','note'));
 const included=new Set(list.map(r=>r.category));
 const unbudgeted=sum(rows.filter(r=>r.type!=='salary'&&!included.has(budgetCategory(r))));
 if(unbudgeted)box.append(el('p','Unbudgeted spending: '+formatMoney(unbudgeted),'note'));
 if(over||near){const alert=el('p',[over?over+' over budget':'',near?near+' near or at limit':''].filter(Boolean).join(' · '),'limit-alert');alert.dataset.state=over?'over':'near';box.append(alert);}
 else box.append(el('p','All limits below '+warningThreshold()+'%','limit-status'));
 out.append(box);
}
function renderLimits(){
 const list=monthLimits().sort((a,b)=>a.category.localeCompare(b.category)),rows=monthEntries(),out=byId('limit-rows');
 limitSummary(byId('limit-summary'),list,rows);limitSummary(byId('limit-home-summary'),list,rows);
 out.replaceChildren();if(!limitsReady){controls();return;}
 for(const r of list){
  const m=limitMetrics(r,rows),n=el('div',null,'limit-row');n.dataset.state=m.state;
  const head=el('div',null,'limit-head');head.append(el('strong',r.category),el('span',formatMoney(m.spent)+' / '+formatMoney(m.cap),'limit-amount'));n.append(head);progress(n,m.spent,m.cap);n.append(el('p',limitLabel(m)+' · '+m.percent+'% used','limit-status'));
  n.append(wrap(button('Edit',()=>limitEditor(r)),button('Remove',()=>{if(!limitsReady||!editAllowed()||!confirm('Remove this monthly limit? Transactions will not be changed.'))return;mutation(()=>api.from(LIMIT_TABLE).delete().eq('id',r.id).eq('revision',r.revision).select('id'),{errorId:'limit-error'});})));
  out.append(n);
 }
 controls();
}
function limitEditor(r){
 if(!limitsReady||!editAllowed())return;
 const key=monthKey(selectedMonth),used=new Set(monthLimits().map(x=>x.category));
 const available=[...new Set([...categories.filter(c=>!c.startsWith('Baby ·')),'Baby expenses','Debt interest',...financialEntries().filter(x=>x.type!=='salary').map(budgetCategory)])].filter(c=>!used.has(c)).sort();
 if(!r&&!available.length){msg('limit-error','Every existing category already has a limit this month.');return;}
 msg('limit-error','');
 const fields=r?[moneyField('amount','Monthly limit (CAD)',r.limit_cents)]:[f('category','Category','select',available[0],{options:available}),moneyField('amount','Monthly limit (CAD)')];
 editor((r?'Edit '+r.category+' limit':'New spending limit')+' · '+monthLabel.format(selectedMonth),fields,d=>{
  if(!limitsReady)return;const amount=cents(d.amount);
  if(!Number.isSafeInteger(amount)||amount<=0||amount>99999999999||(!r&&!available.includes(d.category))){msg('extra-error','Enter a valid positive limit.');return;}
  return saveRow(LIMIT_TABLE,r?{limit_cents:amount}:{month:key,category:d.category,limit_cents:amount},r);
 });
}
byId('new-limit').onclick=()=>limitEditor();
byId('open-limits').onclick=()=>{tab('limits');window.scrollTo({top:0,behavior:'auto'});};
function appendLimitsReport(p){
 p.append(el('h2','Monthly budget limits'));
 if(!limitsReady){p.append(el('p','Budget limits unavailable.'));return;}
 const list=monthLimits();if(!list.length)p.append(el('p','No limits set for this month.'));
 for(const r of list){const m=limitMetrics(r);p.append(el('p',r.category+': '+formatMoney(m.spent)+' / '+formatMoney(m.cap)+' · '+limitLabel(m)));}
}
// Version 5.2: shared profile and device-local presentation preferences.
const PROFILE_TABLE='family_profile';
const PROFILE_ID='00000000-0000-4000-8000-000000000052';
const profileDefaults={family_name:'Family Budget',alen_name:'Alen',feba_name:'Feba',household_note:'',avatar:'',warning_percent:80};
let profileDraft=null,familyProfile=null,profileReady=false,profileProcessing=false,lastSync=null,activePanel='home',lastActivity=Date.now();
// Device-only bottom navigation preferences.
const NAV_DEFAULT=Object.freeze(['home','activity','savings','baby']);
const NAV_PAGES=Object.freeze({
 home:['Home','Home'],activity:['Activity','Activity'],savings:['Savings','Savings'],baby:['Baby','Baby'],
 analytics:['Analytics','Analytics'],calendar:['Bill & pay calendar','Calendar'],limits:['Budget limits','Limits'],
 bills:['Recurring bills & income','Bills'],debt:['Debt Manager','Debt'],plan:['Leave planner','Leave']
});
const isNavPage=name=>typeof name==='string'&&Object.prototype.hasOwnProperty.call(NAV_PAGES,name);
function normalizeBottomNav(value){
 return Array.isArray(value)&&value.length===4&&value.every(isNavPage)&&new Set(value).size===4?[...value]:[...NAV_DEFAULT];
}
function changeBottomNavSlot(slots,index,next){
 const result=normalizeBottomNav(slots);
 if(!Number.isInteger(index)||index<0||index>=result.length||!isNavPage(next))return result;
 const previous=result.indexOf(next);
 if(previous!==-1)result[previous]=result[index];
 result[index]=next;
 return result;
}
const normalizeHeaderPerson=value=>['Alen','Feba','family'].includes(value)?value:'family';
const prefs={currency:'symbol',date:'short',privacy:false,lock:'0',bottomNav:[...NAV_DEFAULT],headerPerson:'family'};
try{
 const stored=JSON.parse(localStorage.getItem('budget-family-device-v52')||'{}')||{};
 if(['symbol','code'].includes(stored.currency))prefs.currency=stored.currency;
 if(['short','long','iso'].includes(stored.date))prefs.date=stored.date;
 prefs.privacy=stored.privacy===true;
 prefs.bottomNav=normalizeBottomNav(stored.bottomNav);
 prefs.headerPerson=normalizeHeaderPerson(stored.headerPerson);
 if(['0','1','5','10','15','30'].includes(stored.lock))prefs.lock=stored.lock;
}catch{}
const savePrefs=()=>{try{localStorage.setItem('budget-family-device-v52',JSON.stringify(prefs));}catch{}};
function renderBottomNav(){
 const nav=document.querySelector('.tabs'),more=nav.querySelector('.more'),menu=more.querySelector('.more-menu');
 const buttons=new Map([...nav.querySelectorAll('[data-tab]')].map(b=>[b.dataset.tab,b]));
 const slots=normalizeBottomNav(prefs.bottomNav);
 for(const name of slots){
  const b=buttons.get(name);b.classList.add('tab');b.querySelector('span').textContent=NAV_PAGES[name][1];
  b.setAttribute('aria-label',NAV_PAGES[name][0]);nav.insertBefore(b,more);
 }
 for(const name of Object.keys(NAV_PAGES)){
  if(slots.includes(name))continue;
  const b=buttons.get(name);b.classList.remove('tab');b.querySelector('span').textContent=NAV_PAGES[name][0];
  b.setAttribute('aria-label',NAV_PAGES[name][0]);menu.append(b);
 }
 slots.forEach((name,index)=>{byId('pref-nav-'+(index+1)).value=name;});
 more.open=false;
}
function initBottomNav(){
 if(!byId('pref-nav-reset'))return;
 NAV_DEFAULT.forEach((_,index)=>{
  const select=byId('pref-nav-'+(index+1));
  for(const [name,[label]] of Object.entries(NAV_PAGES)){
   const option=document.createElement('option');option.value=name;option.textContent=label;select.append(option);
  }
  select.onchange=()=>{prefs.bottomNav=changeBottomNavSlot(prefs.bottomNav,index,select.value);savePrefs();renderBottomNav();};
 });
 byId('pref-nav-reset').onclick=()=>{prefs.bottomNav=[...NAV_DEFAULT];savePrefs();renderBottomNav();};
 renderBottomNav();
}
const currentProfile=()=>familyProfile||profileDefaults;
const warningThreshold=()=>Number(currentProfile().warning_percent)||80;
const displayPerson=person=>person==='Alen'?currentProfile().alen_name:person==='Feba'?currentProfile().feba_name:person;
// Personal presentation only: neither shared authentication nor record ownership changes.
function renderDeviceName(){
 const p=currentProfile(),name=normalizeHeaderPerson(prefs.headerPerson);
 const names=p.alen_name+' & '+p.feba_name;
 byId('family-brand-names').textContent=name==='family'?names:displayPerson(name);
 const select=byId('pref-header-person');
 if(select){
  select.options[0].textContent=names;
  select.options[1].textContent=p.alen_name;
  select.options[2].textContent=p.feba_name;
  select.value=name;
 }
}
function initDeviceName(){
 const select=byId('pref-header-person');
 if(select)select.onchange=()=>{
  prefs.headerPerson=normalizeHeaderPerson(select.value);savePrefs();renderDeviceName();lastActivity=Date.now();
 };
 renderDeviceName();
}
function formatDate(value){
 if(!value)return '';
 if(prefs.date==='iso')return value;
 const date=new Date(value+'T12:00:00');
 return (prefs.date==='long'?longDate:dayLabel).format(date);
}
function relabelPeople(select,values){
 if(!select?.options)return;
 values.forEach((v,i)=>{const o=select.options[i];if(o&&v){o.value=v;o.textContent=displayPerson(v);}});
}
function renderProfile(){
 const p=currentProfile(),names=p.alen_name+' & '+p.feba_name;
 const avatar=typeof p.avatar==='string'&&p.avatar.length<=100000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.avatar)?p.avatar:'./icon-180.png';
 for(const id of ['family-brand-title','profile-title'])byId(id).textContent=p.family_name;
 byId('profile-names').textContent=names;
 renderDeviceName();
 for(const id of ['family-brand-avatar','profile-avatar'])byId(id).src=avatar;
 byId('profile-email').textContent=user?.email||'';
 msg('profile-note',p.household_note);
 byId('profile-status').textContent=profileReady?'Shared profile · synced with your family':user?'Profile unavailable or not yet synced. Run the 5.2 upgrade and sync.':'';
 byId('pref-warning').textContent=warningThreshold()+'%';
 relabelPeople(field('person'),['Shared','Alen','Feba']);
 relabelPeople(byId('filter-person'),['','Shared','Alen','Feba']);
}
function renderPrivacy(){
 dashboard.dataset.private=String(!!user&&prefs.privacy);
 byId('privacy-cover').hidden=!user||!prefs.privacy||activePanel==='settings';
 byId('pref-privacy').checked=prefs.privacy;
 if(prefs.privacy)byId('print-report').replaceChildren();
}
function clearSettings(){
 familyProfile=null;profileDraft=null;profileReady=false;profileProcessing=false;lastSync=null;
 renderProfile();byId('profile-form').reset();msg('profile-error','');msg('settings-security-status','');
 byId('last-sync').textContent='No sync this session.';byId('settings-sync-status').textContent='';
}
function settingsControls(disabled){
 for(const id of ['edit-profile','pref-warning','profile-save'])byId(id).disabled=disabled||!profileReady||profileProcessing;
 byId('settings-reset').disabled=!user||busy||!navigator.onLine;
 byId('settings-sync').disabled=byId('refresh').disabled;
 for(const [id,original] of [['settings-export','export'],['settings-import','import'],['settings-report','report']]){
   byId(id).disabled=!user||!v4Ready||busy||fetching||prefs.privacy||!debtReady||(original==='import'&&disabled);
 }
}
byId('pref-currency').value=prefs.currency;
byId('pref-date').value=prefs.date;
byId('pref-lock').value=prefs.lock;
for(const [id,key] of [['pref-currency','currency'],['pref-date','date'],['pref-lock','lock']]){
 byId(id).onchange=()=>{prefs[key]=byId(id).value;savePrefs();lastActivity=Date.now();render();};
}
byId('pref-privacy').onchange=()=>{prefs.privacy=byId('pref-privacy').checked;savePrefs();renderPrivacy();controls();};
byId('privacy-reveal').onclick=()=>{prefs.privacy=false;savePrefs();renderPrivacy();controls();};
byId('edit-profile').onclick=()=>{
 if(!profileReady||!editAllowed()||profileProcessing)return;
 const p=currentProfile();profileDraft={...p};
 for(const [id,key] of [['profile-family-input','family_name'],['profile-alen-input','alen_name'],['profile-feba-input','feba_name'],['profile-note-input','household_note']])byId(id).value=p[key];
 byId('profile-photo-input').value='';byId('profile-remove-photo').checked=false;msg('profile-error','');byId('profile-dialog').showModal();
};
byId('profile-cancel').onclick=()=>byId('profile-dialog').close();
async function resizeProfilePhoto(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10485760)throw Error('Choose a JPG, PNG or WebP under 10 MB.');
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Could not read this photo.'));img.src=url;});
  if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>40000000)throw Error('Choose a smaller photo.');
  const canvas=el('canvas');canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#24211d';ctx.fillRect(0,0,256,256);
  const size=Math.min(img.naturalWidth,img.naturalHeight);
  ctx.drawImage(img,(img.naturalWidth-size)/2,(img.naturalHeight-size)/2,size,size,0,0,256,256);
  const result=canvas.toDataURL('image/jpeg',.8);
  if(result.length>100000||!result.startsWith('data:image/jpeg;base64,'))throw Error('Photo could not be resized. Choose another image.');
  return result;
 }finally{URL.revokeObjectURL(url);}
}
byId('profile-form').onsubmit=async e=>{
 e.preventDefault();if(!profileReady||!editAllowed()||profileProcessing)return;
 const token=epoch,p=profileDraft;if(!p)return;
 const row={family_name:clean(byId('profile-family-input').value),alen_name:clean(byId('profile-alen-input').value),feba_name:clean(byId('profile-feba-input').value),household_note:clean(byId('profile-note-input').value),avatar:p.avatar};
 if(!row.family_name||!row.alen_name||!row.feba_name||row.family_name.length>60||row.alen_name.length>30||row.feba_name.length>30||row.household_note.length>160)return msg('profile-error','Check the profile names and note.');
 const photo=byId('profile-photo-input').files[0],remove=byId('profile-remove-photo').checked;
 if(photo&&remove)return msg('profile-error','Choose a new photo or remove the current photo, not both.');
 profileProcessing=true;controls();msg('profile-error','');
 try{
  if(remove)row.avatar='';else if(photo)row.avatar=await resizeProfilePhoto(photo);
  if(token!==epoch||!byId('profile-dialog').open||!editAllowed())return;
  const ok=await mutation(()=>api.from(PROFILE_TABLE).update(row).eq('id',p.id).eq('revision',p.revision).select('id'),{errorId:'profile-error'});
  if(ok&&token===epoch){byId('profile-dialog').close();byId('profile-form').reset();}
 }catch(e){if(token===epoch)msg('profile-error',e.message||'Could not prepare the photo.');}
 finally{if(token===epoch){profileProcessing=false;controls();}}
};
byId('pref-warning').onclick=()=>{
 if(!profileReady||!editAllowed())return;
 const p=familyProfile;
 editor('Budget warning threshold',[f('threshold','Warn when spending reaches (%)','number',warningThreshold(),{min:50,max:99,step:1})],d=>{
  const threshold=Number(d.threshold);if(!Number.isInteger(threshold)||threshold<50||threshold>99)return msg('extra-error','Choose a whole percentage from 50 to 99.');
  return saveRow(PROFILE_TABLE,{warning_percent:threshold},p);
 });
};
byId('settings-reset').onclick=async()=>{
 if(!user?.email||!navigator.onLine||!confirm('Send a password reset link to your shared family email? A password change affects both family members.'))return;
 const token=epoch,email=user.email;byId('settings-reset').disabled=true;msg('settings-security-status','Requesting reset link…');
 try{const {error}=await api.auth.resetPasswordForEmail(email,{redirectTo:new URL('./',location.href).href});if(error)throw error;if(token===epoch)msg('settings-security-status','Reset requested. Check your shared inbox if email delivery is configured.');}
 catch{if(token===epoch)msg('settings-security-status','Could not request reset. Try again later.');}
 finally{controls();}
};
byId('settings-signout').onclick=()=>byId('signout').click();
byId('settings-sync').onclick=()=>load();
for(const [id,original] of [['settings-export','export'],['settings-import','import'],['settings-report','report']])byId(id).onclick=()=>{if(!prefs.privacy)byId(original).click();};
function checkIdle(){
 if(user&&Number(prefs.lock)>0&&Date.now()-lastActivity>=Number(prefs.lock)*60000){byId('signout').click();return true;}
 return false;
}
for(const event of ['pointerdown','keydown','touchstart','scroll'])document.addEventListener(event,()=>{if(!checkIdle())lastActivity=Date.now();},{passive:true,capture:true});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkIdle();});
setInterval(checkIdle,5000);

let calendarSelection='';
function renderCalendar(){
 const grid=byId('calendar-grid'),detail=byId('calendar-selection'),key=monthKey(selectedMonth),billList=scheduledBills(),incomeList=scheduledIncome(),list=[...billList,...incomeList];
 if(!calendarSelection.startsWith(key+'-'))calendarSelection=selectedDate();
 const debtList=debtDueList(key);const debtExtra=debtList.filter(d=>!d.skip_extra&&d.extra_cents>0&&d.logged<Number(d.minimum_cents)+Number(d.extra_cents));
 const pending=billList.filter(r=>billState(r)!=='Paid'),incomePending=incomeList.filter(r=>!billPayment(r));
 byId('calendar-total').textContent=formatMoney(sum(pending))+' bills remaining · '+pending.length+' unpaid'+(incomeList.length?' · '+formatMoney(sum(incomePending))+' income expected':'')+(debtList.length?' · '+formatMoney(sum(debtList,'remaining'))+' debt minimums remaining':'');
 grid.replaceChildren();for(const d of ['S','M','T','W','T','F','S'])grid.append(el('span',d,'cal-week'));
 for(let i=0;i<selectedMonth.getDay();i++)grid.append(el('span'));
 const end=new Date(selectedMonth.getFullYear(),selectedMonth.getMonth()+1,0).getDate();
 for(let d=1;d<=end;d++){
  const date=key+'-'+String(d).padStart(2,'0'),matches=list.filter(r=>r.due===date),debtMatches=debtList.filter(r=>r.due===date),extraMatches=debtExtra.filter(r=>r.extra_date===date);
  const b=button(String(d),()=>{calendarSelection=date;renderCalendar();},'cal-day');
  b.setAttribute('aria-pressed',String(date===calendarSelection));b.setAttribute('aria-label',date+(matches.length?' · '+matches.map(r=>r.name+' '+(r.salary?incomeState(r):billState(r))).join(', '):'')+debtMatches.map(x=>' · '+x.account.name+' minimum '+debtStatus(x)).join('')+extraMatches.map(x=>' · '+x.account.name+' optional extra').join(''));
  const dots=el('span',null,'cal-dots');for(const state of new Set(matches.map(r=>r.salary?(billPayment(r)?'Received':'Expected'):billState(r)).concat(debtMatches.map(debtStatus),extraMatches.map(()=> 'Debt extra')))) {const dot=el('i');dot.dataset.state=state;dots.append(dot);}b.append(dots);grid.append(b);
 }
 detail.replaceChildren(el('h2',formatDate(calendarSelection)));
 const day=list.filter(r=>r.due===calendarSelection);const debtDay=debtList.filter(r=>r.due===calendarSelection),extraDay=debtExtra.filter(r=>r.extra_date===calendarSelection);if(!day.length&&!debtDay.length&&!extraDay.length)empty(detail,'No scheduled bills, paycheques or debt payments on this day.');
 for(const r of day){item(detail,r.name,(r.salary?'Income · ':'Bill · ')+formatMoney(r.cents)+' · '+paymentStatusDetail(r),paymentAction(r));}
 for(const d of debtDay)item(detail,d.account.name,'Debt minimum · '+formatMoney(d.remaining)+' remaining · '+debtStatus(d),button(d.remaining?'Record payment':'View debt',()=>d.remaining?debtEventEditor(d.account,'payment',null,d.remaining,key):tab('debt')));
 for(const d of extraDay)item(detail,d.account.name,'Optional extra · '+formatMoney(Math.min(d.extra_cents,Number(d.minimum_cents)+Number(d.extra_cents)-d.logged)),button('View plan',()=>tab('debt'),'secondary'));
 controls();
}
function renderNewAnalytics(m,rows,pm){
 const total=m.bills+m.expenses+m.baby,donut=byId('spend-donut'),legend=byId('spend-legend');let start=0;const stops=[];
 legend.replaceChildren();
 for(const [name,value,color] of [['Bills',m.bills,'--bill'],['Other expenses',m.expenses,'--expense'],['Baby expenses',m.baby,'--baby']]){
  const end=start+(total?value/total*100:0);if(value)stops.push('var('+color+') '+start+'% '+end+'%');start=end;
  const line=el('div',null,'donut-row'),swatch=el('i');swatch.style.background='var('+color+')';line.append(swatch,el('span',name),el('strong',formatMoney(value)));legend.append(line);
 }
 donut.style.background=stops.length?'conic-gradient('+stops.join(',')+')':'var(--track)';byId('spend-total').textContent=formatMoney(total);donut.setAttribute('aria-label','Total spending '+formatMoney(total));
 byId('savings-rate').textContent=m.income?(m.transfers/m.income*100).toFixed(1)+'%':'—';
 const split=byId('income-breakdown');split.replaceChildren();for(const p of ['Alen','Feba','Shared']){const line=el('div',null,'donut-row');line.append(el('span',displayPerson(p)),el('strong',formatMoney(sum(rows.filter(r=>r.type==='salary'&&r.person===p)))));split.append(line);}
 const prior=pm.bills+pm.expenses+pm.baby;byId('month-delta').textContent=prior?((total-prior)/prior*100>=0?'+':'')+((total-prior)/prior*100).toFixed(1)+'% vs previous month':'No spending recorded last month';
 const year=selectedMonth.getFullYear(), trend=byId('year-trend');trend.replaceChildren();const values=Array.from({length:12},(_,i)=>{const date=new Date(year,i,1);const v=stats(financialEntries().filter(r=>r.date.startsWith(monthKey(date))));return {month:date.toLocaleString('en-CA',{month:'short'}),value:v.bills+v.expenses+v.baby};});const max=Math.max(1,...values.map(v=>v.value));for(const v of values){const col=el('div',null,'year-col'),bar=el('div',null,'year-bar');bar.style.height=(v.value/max*100)+'%';col.setAttribute('aria-label',v.month+' '+formatMoney(v.value));col.title=v.month+' '+formatMoney(v.value);const holder=el('div',null,'year-track');holder.append(bar);col.append(holder,el('small',v.month));trend.append(col);}
}

byId('calendar-bills').onclick=()=>{tab('bills');window.scrollTo({top:0,behavior:'auto'});};

initBottomNav();initDeviceName();initDebt();clearV4();

start();
if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js').catch(()=>{});


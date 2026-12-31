import {nextOccurrence} from './recurring.mjs';
import {activityTotals,balancePreview,creditPreview,isCredit,statementPreview} from './ledger.mjs';
export const OWNERS=Object.freeze(['Combined','Alen','Feba']);
export const TYPES=Object.freeze({chequing:'Chequing',savings:'Savings',credit_card:'Credit card',line_of_credit:'Line of credit',cash:'Cash',investment:'Investment',other:'Other'});
const fmt=new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD'});
export const money=cents=>fmt.format(cents/100);
export const person=owner=>owner==='Combined'?'Family':owner==='Shared'?'Joint':owner;
export function todayMoncton(now=new Date()){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Moncton',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const get=type=>parts.find(p=>p.type===type)?.value;
 return get('year')+'-'+get('month')+'-'+get('day');
}
export function addDays(date,days){
 const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);
}
export function dateLabel(date){return new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));}
export function monthLabel(date){return new Intl.DateTimeFormat('en-CA',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));}
export function scopedAccounts(accounts,owner){return owner==='Combined'?accounts:accounts.filter(a=>a.owner===owner);}
export function scopedActivity(transactions,accounts,owner){
 if(owner==='Combined')return [...transactions];
 const ids=new Set(scopedAccounts(accounts,owner).map(a=>a.id));
 return transactions.filter(t=>ids.has(t.from_account_id)||ids.has(t.to_account_id));
}
export function accountRows(model,owner){
 return scopedAccounts(model.accounts,owner).map(a=>{
  const balance=balancePreview(a,model.transactions,{asOf:model.today});
  return {...a,balance_cents:balance,...(isCredit(a.account_type)?creditPreview(a,balance):{})};
 });
}
export function dashboard(model,owner){
 const accounts=accountRows(model,owner);
 const total=accounts.reduce((n,a)=>n+a.balance_cents,0);
 const cash=accounts.filter(a=>['chequing','savings','cash'].includes(a.account_type)).reduce((n,a)=>n+a.balance_cents,0);
 const monthly=activityTotals(model.transactions,{month:model.today.slice(0,7),owner,accounts:model.accounts});
 return {cash_cents:cash,net_cents:total,...monthly};
}
export function dueItems(model,owner){
 const accountById=new Map(model.accounts.map(a=>[a.id,a]));
 const items=[];
 for(const s of model.schedules){
  const a=accountById.get(s.account_id);
  if(!a||a.is_archived||!(owner==='Combined'||a.owner===owner))continue;
  const due=s.frequency?nextOccurrence(s,model.transactions):(!model.transactions.some(t=>t.schedule_id===s.id)?s.due_date:null);
  if(due)items.push({...s,schedule_id:s.id,due_date:due,owner:a.owner});
 }
 // A new credit statement replaces the current reminder. Historical statement
 // balances may overlap, so never show them as independent bills to be added.
 const latest=new Map();
 for(const s of model.statements){
  const prior=latest.get(s.account_id);if(!prior||s.due_date>prior.due_date)latest.set(s.account_id,s);
 }
 for(const s of latest.values()){
  const a=accountById.get(s.account_id);if(!a||a.is_archived||!(owner==='Combined'||a.owner===owner))continue;
  const status=statementPreview(s,model.transactions,model.today);
  if(status.minimum_remaining_cents<=0)continue;
  items.push({id:s.id,statement_id:s.id,kind:'credit',name:a.name+' payment',account_id:a.id,owner:a.owner,due_date:s.due_date,amount_cents:status.minimum_remaining_cents});
 }
 return items.sort((a,b)=>a.due_date.localeCompare(b.due_date)||a.name.localeCompare(b.name));
}
export function spendingCategories(model,owner){
 const scoped=new Set(scopedAccounts(model.accounts,owner).map(a=>a.id));
 const totals=new Map();
 for(const t of model.transactions){
  if(t.kind!=='expense'||!t.transaction_date.startsWith(model.today.slice(0,7))||!scoped.has(t.from_account_id))continue;
  totals.set(t.category,(totals.get(t.category)||0)+t.amount_cents);
 }
 return [...totals].sort((a,b)=>b[1]-a[1]);
}

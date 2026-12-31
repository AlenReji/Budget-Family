import {activityTotals,balancePreview,validDate} from './ledger.mjs';
const pad=n=>String(n).padStart(2,'0');
export function shiftMonth(month,offset){
 const [year,m]=month.split('-').map(Number),d=new Date(0);d.setUTCFullYear(year,m-1+offset,1);
 return String(d.getUTCFullYear()).padStart(4,'0')+'-'+pad(d.getUTCMonth()+1);
}
const endMonth=month=>{const d=new Date(shiftMonth(month,1)+'-01T00:00:00Z');d.setUTCDate(0);return d.toISOString().slice(0,10);};
function clampedDay(month,day){return month+'-'+pad(Math.min(Number(endMonth(month).slice(-2)),day));}
export function makePeriod(kind,value,today){
 if(kind==='year'){
  if(!/^\d{4}$/.test(value)||Number(value)<2||value>today.slice(0,4))throw Error('Choose a valid report year');
  const current=value===today.slice(0,4),prev=String(+value-1).padStart(4,'0');
  return {kind,value,start:value+'-01-01',end:current?today:value+'-12-31',
   priorStart:prev+'-01-01',priorEnd:current?clampedDay(prev+today.slice(4,7),Number(today.slice(-2))):prev+'-12-31'};
 }
 if(!/^\d{4}-\d{2}$/.test(value)||!validDate(value+'-01')||value<='0001-01'||value>today.slice(0,7))throw Error('Choose a valid report month');
 const prev=shiftMonth(value,-1),current=value===today.slice(0,7);
 return {kind:'month',value,start:value+'-01',end:current?today:endMonth(value),
  priorStart:prev+'-01',priorEnd:current?clampedDay(prev,Number(today.slice(-2))):endMonth(prev)};
}
export function periodReport(model,owner,kind,value){
 const p=makePeriod(kind,value,model.today),ids=new Set(model.accounts.filter(a=>owner==='Combined'||a.owner===owner).map(a=>a.id));
 const rows=model.transactions.filter(t=>t.kind!=='transfer'&&ids.has(t.kind==='income'?t.to_account_id:t.from_account_id));
 const filter=(start,end)=>rows.filter(t=>t.transaction_date>=start&&t.transaction_date<=end);
 const activity=filter(p.start,p.end),prior=filter(p.priorStart,p.priorEnd);
 const totals=activityTotals(activity),previous=activityTotals(prior),cats=new Map();
 for(const t of activity)if(t.kind==='expense')cats.set(t.category,(cats.get(t.category)||0)+Number(t.amount_cents));
 const categories=[...cats].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 const months=[];
 if(kind==='year')for(let n=1;n<=12;n++){const month=value+'-'+pad(n);if(month<=p.end.slice(0,7))months.push({month,...activityTotals(activity.filter(t=>t.transaction_date.startsWith(month)))});}
 return {...p,owner,totals,previous,categories,months};
}
export function budgetFor(model,month){
 const saved=model.budgets.find(b=>b.month===month+'-01')||null;
 const previous=model.budgets.filter(b=>b.month<month+'-01').sort((a,b)=>b.month.localeCompare(a.month))[0]||null;
 const ids=new Set(model.accounts.map(a=>a.id)),categories=new Map();
 let expenses=0;
 for(const t of model.transactions)if(t.kind==='expense'&&ids.has(t.from_account_id)&&t.transaction_date.startsWith(month+'-')){
  expenses+=Number(t.amount_cents);categories.set(t.category,(categories.get(t.category)||0)+Number(t.amount_cents));
 }
 return {saved,previous,expenses,categories};
}
export function savingsPlan(model,owner='Combined'){
 const rows=model.accounts.filter(a=>a.account_type==='savings'&&!a.is_archived&&(owner==='Combined'||a.owner===owner)).map(a=>{
  const balance=balancePreview(a,model.transactions,{asOf:model.today});
  const goals=model.goals.filter(g=>g.account_id===a.id);
  const assigned=goals.reduce((n,g)=>n+Number(g.allocated_cents),0);
  return {...a,balance,goals,assigned,available:Math.max(0,balance-assigned),shortfall:Math.max(0,assigned-Math.max(0,balance))};
 });
 return {rows,balance:rows.reduce((n,a)=>n+a.balance,0),assigned:rows.reduce((n,a)=>n+a.assigned,0),available:rows.reduce((n,a)=>n+a.available,0),shortfall:rows.reduce((n,a)=>n+a.shortfall,0)};
}
export function allocationAvailable(model,id,exclude){
 const a=savingsPlan(model).rows.find(a=>a.id===id);if(!a)return 0;
 return Math.max(0,a.balance-a.goals.filter(g=>g.id!==exclude).reduce((n,g)=>n+Number(g.allocated_cents),0));
}

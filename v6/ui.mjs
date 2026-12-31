import {makeDemo} from './demo-data.mjs';
import {previewSignedOut,setPreviewSignedOut} from './preview-session.mjs';
import {OWNERS,TYPES,money,person,dateLabel,monthLabel,accountRows,dashboard,dueItems,scopedActivity,spendingCategories,todayMoncton} from './ui-model.mjs';
import {ACCOUNT_TYPES,isCredit,openingBalanceCents,parseCAD,transactionDraft,statementPreview} from './ledger.mjs';
import {FREQUENCIES,nextMonth,occurrences} from './recurring.mjs';
import {emptyModel,makeLiveData} from './live-data.mjs';
import {allocationAvailable,budgetFor,periodReport,savingsPlan,shiftMonth} from './planning.mjs';
import {downloadReport,clearReportDownloads} from './report-pdf.mjs';

const $=id=>document.getElementById(id);
const screen=$('screen'),sheet=$('sheet'),content=$('sheet-content');
const icons={
 home:['M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3z'],
 activity:['M7 7h14M17 3l4 4-4 4M17 17H3m4-4-4 4 4 4'],
 accounts:['M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z','M2 10h20M15 15h3'],
 bills:['M4 5h16a1 1 0 0 1 1 1v14H3V6a1 1 0 0 1 1-1z','M7 3v4m10-4v4M3 10h18M7 14h4m2 0h4m-10 3h4'],
 reports:['M3 3v18h18M8 17v-6m5 6V7m5 10V4'],
 settings:['M3 6h3m4 0h11M3 12h11m4 0h3M3 18h6m4 0h8','M8 4a2 2 0 1 0 0 4 2 2 0 1 0 0-4zM16 10a2 2 0 1 0 0 4 2 2 0 1 0 0-4zM11 16a2 2 0 1 0 0 4 2 2 0 1 0 0-4z'],
 logout:['M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5','M10 12h11m-4-4 4 4-4 4'],
 plus:['M12 5v14M5 12h14'],
 close:['m6 6 12 12M18 6 6 18'],
 cash:['M3 6h18v12H3zM6 9h1m10 6h1','M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6z'],
 savings:['M3 10c0-4 4-7 9-7 3 0 5 1 7 3l3 1v7h-3l-2 4v2h-3v-2h-4v2H7v-3l-3-2H2v-4z','M11 6h3m2 4h.1'],
 income:['M12 3v18m-6-6 6 6 6-6'],
 expense:['M12 21V3m-6 6 6-6 6 6'],
 transfer:['M7 7h14M17 3l4 4-4 4M17 17H3m4-4-4 4 4 4'],
 credit:['M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z','M2 10h20M6 15h5'],
 };
const ns='http://www.w3.org/2000/svg';
function icon(name){
 const svg=document.createElementNS(ns,'svg');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.75,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(k,v);
 for(const d of icons[name]||icons.accounts){const p=document.createElementNS(ns,'path');p.setAttribute('d',d);svg.append(p);}
 return svg;
}
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;}
function append(parent,...nodes){parent.append(...nodes);return parent;}
function btn(label,fn,cls='secondary',symbol){const n=el('button',cls);n.type='button';if(symbol)n.append(icon(symbol));n.append(document.createTextNode(label));n.addEventListener('click',fn);return n;}
function heading(title,sub){const n=append(el('div','page-heading'),el('h1','',title));if(sub)n.append(el('p','',sub));return n;}
function section(title,child,action){const row=append(el('div','heading-row'),el('h2','',title));if(action)row.append(action);return append(el('section','section'),row,child);}
function listRow(symbol,title,detail,amount,meta,cls=''){
 const left=append(el('div','row-icon'),icon(symbol)),body=append(el('div','row-text'),el('strong','',title),el('p','',detail));
 const end=append(el('div','row-end'),el('strong','money '+cls,amount));
 if(meta)end.append(el('small','',meta));return append(el('div','list-row'),left,body,end);
}
function empty(text){return el('p','empty',text);}
function metric(label,amount,cls=''){return append(el('div','metric'),el('span','metric-label',label),el('strong','metric-value money '+cls,money(amount)));}
function message(text){const box=$('toast');box.textContent=text;box.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.hidden=true,2500);}
const TABS=[['home','Home'],['activity','Activity'],['accounts','Accounts'],['bills','Bills'],['reports','Reports']];
const sessionStore=()=>{try{return window.sessionStorage;}catch{return null;}};
const live=document.documentElement.dataset.mode==='live';
let signedOut=live||previewSignedOut(sessionStore());
let model=live?emptyModel():makeDemo(),page='home',owner='Combined',activityType='all',toastTimer;
let backend,busy=false,stale=false,generation=0;
let reportView='overview',reportKind='month',reportMonth=model.today.slice(0,7),reportYear=model.today.slice(0,4),budgetMonth=reportMonth;
const saveLabel=label=>live?label:label.replace('Save','Save sample');
function resetModel(){model=live?emptyModel():makeDemo();page='home';owner='Combined';activityType='all';stale=false;reportView='overview';reportKind='month';reportMonth=model.today.slice(0,7);reportYear=model.today.slice(0,4);budgetMonth=reportMonth;}
function clearSession(){generation++;busy=false;clearReportDownloads();closeSheet();content.replaceChildren();clearTimeout(toastTimer);$('toast').hidden=true;signedOut=true;resetModel();showSignedOut();window.scrollTo({top:0,behavior:'auto'});}
async function refresh(){
 if(!live||signedOut||busy)return;
 const run=generation;busy=true;
 try{const next=await backend.load();if(run===generation&&!signedOut){model=next;stale=false;render();message('Up to date.');}}
 catch(e){if(run===generation&&!signedOut){stale=true;render();message('Could not refresh. Check your connection.');}}
 finally{if(run===generation)busy=false;}
}
async function mutate(key,row,previous,save,error,remove=false){
 if(busy||signedOut)return;
 if(stale){error.textContent='Refresh the ledger before making changes.';error.hidden=false;return;}
 const run=generation;busy=true;save.disabled=true;error.hidden=true;
 try{
  if(live){if(remove)await backend.remove(key,previous);else await backend.save(key,row,previous);
   if(run!==generation||signedOut)return;
   try{const next=await backend.load();if(run===generation&&!signedOut)model=next;}catch{if(run===generation)stale=true;}
  }else{
   if(remove)model[key]=model[key].filter(r=>r.id!==previous.id);
   else if(previous)model[key]=model[key].map(r=>r.id===previous.id?{...r,...row}:r);
   else model[key].push(row);
  }
  if(run===generation&&!signedOut){closeSheet();render();message(stale?'Saved. Refresh before making other changes.':remove?'Removed.':live?'Saved.':'Sample saved.');}
 }catch(e){if(run===generation&&!signedOut){error.textContent=e.message+' If unsure whether it saved, close and refresh.';error.hidden=false;}}
 finally{if(run===generation)busy=false;save.disabled=false;}
}
function errorBlock(){const e=el('p','error');e.hidden=true;e.setAttribute('role','alert');return e;}
function askRemove(label,key,row,button,error){if(window.confirm(label))mutate(key,null,row,button,error,true);}
function draftId(){return crypto.randomUUID();}
function centsInput(n){return n==null?'':(n/100).toFixed(2);}
function activeAccounts(){return model.accounts.filter(a=>!a.is_archived);}
function latestStatement(id){return model.statements.filter(s=>s.account_id===id).sort((a,b)=>b.due_date.localeCompare(a.due_date))[0];}

function showSignedOut(focus=true){
  $('app-frame').hidden=true;$('signed-out').hidden=false;
  screen.replaceChildren();$('tabs').replaceChildren();
  if(focus)$('signed-out-title').focus({preventScroll:true});
}
function signOut(){
  if(live){
   if(signedOut)return;
   clearSession();const run=generation;busy=true;
   const submit=$('login-submit'),error=$('login-error');submit.disabled=true;error.hidden=true;
   backend?.signOut().then(()=>{if(run===generation)submit.disabled=false;}).catch(()=>{
    if(run===generation){error.textContent='Your local session was cleared. Reload before signing in again.';error.hidden=false;}
   }).finally(()=>{if(run===generation)busy=false;});
   return;
  }
  if(busy)return;
  clearReportDownloads();closeSheet();content.replaceChildren();clearTimeout(toastTimer);$('toast').hidden=true;
  signedOut=true;setPreviewSignedOut(sessionStore(),true);
  resetModel();
  showSignedOut();window.scrollTo({top:0,behavior:'auto'});
}
function openPreview(){
  signedOut=false;setPreviewSignedOut(sessionStore(),false);
  resetModel();
  $('signed-out').hidden=true;$('app-frame').hidden=false;
  render();$('main').focus({preventScroll:true});
}

let theme='dark';try{const t=localStorage.getItem(live?'bf6-theme':'bf6-preview-theme');if(['light','dark'].includes(t))theme=t;}catch{}
function setTheme(t){theme=t;document.documentElement.dataset.theme=t;document.querySelector('meta[name=theme-color]').content=t==='dark'?'#10100f':'#f5f2eb';try{localStorage.setItem(live?'bf6-theme':'bf6-preview-theme',t);}catch{}}
setTheme(theme);
function navigate(next){page=next;render();$('main').focus({preventScroll:true});window.scrollTo({top:0,behavior:'auto'});}
function scope(){
 const n=el('div','scope');n.setAttribute('role','group');n.setAttribute('aria-label','Show finances for');
 for(const p of OWNERS){const b=btn(person(p),()=>{owner=p;render();},'');b.setAttribute('aria-pressed',String(owner===p));n.append(b);}
 return n;
}
function nav(){
 const n=$('tabs');n.replaceChildren();
 for(const [key,label] of TABS){const b=btn(label,()=>navigate(key),'',key);b.setAttribute('aria-current',page===key?'page':'false');n.append(b);}
}
function account(id){return model.accounts.find(a=>a.id===id);}
function accountName(id){const a=account(id);return a?person(a.owner)+' · '+a.name:'Account';}
function accountIcon(a){return isCredit(a.account_type)?'credit':a.account_type==='savings'?'savings':'accounts';}
function upcomingRow(item,action=false){
 const d=item.due_date<model.today?'Overdue':item.due_date===model.today?'Today':dateLabel(item.due_date);
 const row=listRow(item.kind==='income'?'income':item.kind==='credit'?'credit':'bills',item.name,action?accountName(item.account_id):('Due '+dateLabel(item.due_date)+' · '+person(item.owner)),money(item.amount_cents),action?d:(d==='Overdue'||d==='Today'?d:null),item.kind==='income'?'positive':'');
 if(d==='Overdue'){const label=row.querySelector('.row-end small');if(label)label.classList.add('negative');}
 if(action){const actionLabel=item.kind==='income'?'Receive':item.kind==='credit'?'Pay':'Mark paid';const b=btn(actionLabel,()=>recordDue(item),'secondary');row.querySelector('.row-end').append(b);}
 return row;
}
function renderHome(){
 const m=dashboard(model,owner);
 const head=heading(owner==='Combined'?'Hi, Alen & Feba':'Hi, '+owner,monthLabel(model.today));screen.append(head,scope());
 const panel=append(el('section','balance-panel home-balance'),append(el('div','balance-main'),el('span','balance-label','Cash & savings'),el('strong','money balance-value',money(m.cash_cents)),el('span','period','Chequing, savings and cash')));
 panel.append(append(el('div','metric-row'),metric('Income this month',m.income_cents,'positive'),metric('Spent this month',m.expense_cents)));
 screen.append(panel,btn('Add transaction',()=>openTransaction(),'primary large','plus'));
 if(!model.accounts.length)screen.append(empty('Start by adding your bank or credit accounts. Opening balances are not income.'),btn('Add account',()=>openAccount(),'secondary'));
 const due=dueItems(model,owner).filter(x=>x.kind!=='income').slice(0,3),rows=el('div','list');
 for(const item of due)rows.append(upcomingRow(item));
 screen.append(section('Upcoming payments',due.length?rows:empty('No upcoming payments.'),btn('View bills',()=>navigate('bills'),'text-button')));
}
function renderActivity(){
 screen.append(heading('Activity',monthLabel(model.today)),scope());
 const filters=el('div','filter-tabs');filters.setAttribute('role','group');filters.setAttribute('aria-label','Transaction type');
 for(const [value,label] of [['all','All'],['income','Income'],['expense','Expenses'],['transfer','Transfers']]){const b=btn(label,()=>{activityType=value;render();},'');b.setAttribute('aria-pressed',String(value===activityType));filters.append(b);}
 screen.append(filters,btn('Add transaction',()=>openTransaction(),'primary large','plus'));
 const rows=scopedActivity(model.transactions,model.accounts,owner).filter(t=>activityType==='all'||t.kind===activityType).sort((a,b)=>b.transaction_date.localeCompare(a.transaction_date)||b.id.localeCompare(a.id));
 const group=el('div','list');
 for(const t of rows){
  const transfer=t.kind==='transfer',title=transfer?'Transfer':t.category,detail=transfer?accountName(t.from_account_id)+' to '+accountName(t.to_account_id):accountName(t.from_account_id||t.to_account_id);
  const row=listRow(t.kind,title,detail+(t.note?' · '+t.note:''),t.kind==='income'?'+'+money(t.amount_cents):t.kind==='expense'?'−'+money(t.amount_cents):money(t.amount_cents),dateLabel(t.transaction_date),t.kind==='income'?'positive':'');
  row.querySelector('.row-end').append(btn('Edit',()=>openTransaction({},t),'text-button'));group.append(row);
 }
 screen.append(rows.length?group:empty('No transactions match this view.'));
}
function renderAccounts(){
 screen.append(heading('Accounts'),scope());
 const m=dashboard(model,owner);
 screen.append(append(el('section','balance-panel'),append(el('div','balance-main'),el('span','balance-label','Net account balance'),el('strong','balance-value money',money(m.net_cents)),el('span','period','Assets minus debt'))),btn('Add account',()=>openAccount(),'primary large','plus'));
 const all=accountRows(model,owner);
 for(const o of ['Alen','Feba','Shared']){
  const rows=all.filter(a=>a.owner===o);if(!rows.length)continue;
  const group=el('div','list');
  for(const a of rows){
   if(!isCredit(a.account_type)||a.is_archived){const row=listRow(accountIcon(a),a.name,TYPES[a.account_type]+(a.is_archived?' · Archived':''),money(a.balance_cents),null,a.balance_cents<0?'negative':'');row.querySelector('.row-end').append(btn('Details',()=>showAccount(a),'text-button'));group.append(row);continue;}
   const card=el('div','account-credit');
   card.append(listRow('credit',a.name,TYPES[a.account_type],a.balance_cents<0?money(a.outstanding_cents):money(a.balance_cents),a.balance_cents<0?'Owing':'Credit balance',a.balance_cents<0?'negative':''));
   card.append(append(el('div','credit-meta'),el('span','','Available credit'),el('strong','money',money(a.available_credit_cents))));
   const st=latestStatement(a.id);const status=st?statementPreview(st,model.transactions,model.today):null;
   if(st&&status.minimum_remaining_cents>0)card.append(append(el('div','credit-meta'),el('span','','Minimum due · '+dateLabel(st.due_date)),el('strong','money',money(status.minimum_remaining_cents))));
   else if(st)card.append(append(el('div','credit-meta'),el('span','','Statement · '+dateLabel(st.due_date)),el('strong','',status.payment_status==='paid'?'Paid':'Minimum met')));
   else card.append(append(el('div','credit-meta'),el('span','','No statement recorded'),btn('Add statement',()=>openStatement(a),'text-button')));
   card.append(append(el('div','credit-actions'),btn('Record payment',()=>openPayment(a,st),'primary'),btn('Details',()=>showAccount(a),'secondary')));
   group.append(card);
  }
  screen.append(append(el('section','account-group'),el('h3','',person(o)),group));
 }
 if(!all.length)screen.append(empty('No accounts in this view.'));
}
function renderBills(){
 screen.append(heading('Bills & income','Confirm payments and deposits when they happen.'),scope());
 screen.append(append(el('div','credit-actions'),btn('Add recurring bill',()=>openSchedule('expense'),'primary'),btn('Add recurring income',()=>openSchedule('income'),'secondary')));
 const all=dueItems(model,owner);
 for(const [title,items] of [['Upcoming payments',all.filter(x=>x.kind!=='income')],['Expected income',all.filter(x=>x.kind==='income')]]){
  const rows=el('div','list');for(const item of items)rows.append(upcomingRow(item,true));screen.append(section(title,items.length?rows:empty('Nothing due.')));
 }
 const schedules=model.schedules.filter(s=>s.frequency&&(owner==='Combined'||account(s.account_id)?.owner===owner));
 const list=el('div','list');
 for(const s of schedules){const row=listRow(s.kind==='income'?'income':'bills',s.name,FREQUENCIES[s.frequency]+' · '+accountName(s.account_id),money(s.amount_cents),s.is_active?'Active':'Paused');row.querySelector('.row-end').append(btn('Edit',()=>openSchedule(s.kind,s),'text-button'));list.append(row);}
 screen.append(section('Recurring schedules',schedules.length?list:empty('Add a recurring bill or salary to get reminders.')));
}
function reportTabs(){
 const tabs=el('div','filter-tabs report-tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Report sections');
 for(const [value,label] of [['overview','Overview'],['budget','Budget'],['goals','Savings']]){
  const b=btn(label,()=>{reportView=value;render();},'');b.setAttribute('aria-pressed',String(reportView===value));tabs.append(b);
 }return tabs;
}
function progressBar(value,max,label){
 const p=el('progress');p.max=Math.max(1,max);p.value=Math.min(Math.max(0,value),p.max);p.setAttribute('aria-label',label);return p;
}
function readPeriod(){
 let r;
 try{r=periodReport(model,owner,reportKind,reportKind==='year'?reportYear:reportMonth);}catch{reportYear=model.today.slice(0,4);reportMonth=model.today.slice(0,7);r=periodReport(model,owner,reportKind,reportKind==='year'?reportYear:reportMonth);}
 return r;
}
function renderOverview(){
 screen.append(scope());
 const mode=el('div','filter-tabs');mode.setAttribute('aria-label','Report period');
 for(const [k,label] of [['month','Monthly'],['year','Annual']]){const b=btn(label,()=>{reportKind=k;render();},'');b.setAttribute('aria-pressed',String(reportKind===k));mode.append(b);}
 const current=model.today.slice(0,7);
 if(reportKind==='month'){
  const date=input('month','month',reportMonth,{max:current,min:'0002-01','aria-label':'Report month'});date.addEventListener('change',()=>{if(date.value&&date.value<=current){reportMonth=date.value;render();}});screen.append(mode,field('Report month',date));
 }else{
  const years=[...new Set([model.today.slice(0,4),reportYear,...model.transactions.map(t=>t.transaction_date.slice(0,4))])].sort().reverse();
  // Include empty historical years between the first entry and this year, up to 30.
  const year=Number(model.today.slice(0,4));for(let i=1;i<=10;i++)if(!years.includes(String(year-i)))years.push(String(year-i));
  const choice=select('year',years.sort().reverse().map(y=>[y,y]),reportYear);choice.addEventListener('change',()=>{reportYear=choice.value;render();});screen.append(mode,field('Report year',choice));
 }
 const r=readPeriod(),m=r.totals,p=r.previous,periodLabel=reportKind==='year'?reportYear:monthLabel(reportMonth+'-01');
 screen.append(append(el('section','balance-panel'),append(el('div','balance-main'),el('span','balance-label','Income less expenses'),el('strong','balance-value money',money(m.net_income_cents)),el('span','period',periodLabel+' · Recorded transactions')),append(el('div','metric-row'),metric('Income',m.income_cents,'positive'),metric('Expenses',m.expense_cents))));
 const comp=append(el('div','report-amount'),el('p','muted small',r.priorStart+' to '+r.priorEnd),append(el('div','metric-row'),metric('Previous income',p.income_cents),metric('Previous expenses',p.expense_cents)),append(el('div','credit-meta'),el('span','','Previous income less expenses'),el('strong','money',money(p.net_income_cents))));
 screen.append(section('Previous period',comp));
 const rows=el('div','list');for(const [category,value] of r.categories){const row=append(el('div','budget-line'),append(el('div','category-row'),el('span','',category),el('strong','money',money(value))),progressBar(value,m.expense_cents,category+' share of spending'));rows.append(row);}
 screen.append(section('Spending by category',r.categories.length?rows:empty('No expenses recorded.')));
 if(r.months.length){const months=el('div','list');for(const m of r.months)months.append(append(el('div','monthly-row'),el('strong','',monthLabel(m.month+'-01')),append(el('div','monthly-metrics'),append(el('div'),el('small','','Income'),el('span','money positive',money(m.income_cents))),append(el('div'),el('small','','Expenses'),el('span','money',money(m.expense_cents))))));screen.append(section('Month by month',months));}
 screen.append(btn('Export PDF',()=>{if(signedOut)return;try{downloadReport(r,{budget:owner==='Combined'&&r.kind==='month'?budgetFor(model,r.value).saved:null,sample:!live});message('Report prepared. Check downloads.');}catch{message('PDF could not be prepared.');}},'secondary large'));
}
function renderBudget(){
 const d=input('budget-month','month',budgetMonth,{min:'0002-01','aria-label':'Budget month'});d.addEventListener('change',()=>{if(d.value){budgetMonth=d.value;render();}});
 const b=budgetFor(model,budgetMonth),saved=b.saved;
 screen.append(field('Family budget month',d),btn(saved?'Edit monthly budget':'Set monthly budget',()=>openBudget(budgetMonth),'primary large'));
 if(!saved){screen.append(empty(b.previous?'No budget for this month. Set it using your previous limits.':'Set a monthly spending limit and optional category limits.'));return;}
 if(saved.overall_cents){
  const limit=Number(saved.overall_cents),remaining=limit-b.expenses;
  screen.append(append(el('div','balance-panel'),append(el('div','balance-main'),el('span','balance-label',remaining>=0?'Budget remaining':'Over budget'),el('strong','money balance-value '+(remaining<0?'negative':''),money(Math.abs(remaining))),el('span','period',money(b.expenses)+' spent of '+money(limit))),progressBar(b.expenses,limit,'Family spending against monthly budget')));
 }
 const rows=el('div','list');
 for(const [cat,limit] of Object.entries(saved.category_limits||{}).sort(([a],[b])=>a.localeCompare(b))){
  const spent=b.categories.get(cat)||0,remaining=limit-spent;
  rows.append(append(el('div','budget-line'),append(el('div','category-row'),el('strong','',cat),el('strong','money '+(remaining<0?'negative':''),money(spent)+' / '+money(limit))),progressBar(spent,limit,cat+' budget usage'),el('p','muted small '+(remaining<0?'negative':''),money(Math.abs(remaining))+(remaining<0?' over':' remaining'))));
 }
 screen.append(section('Category limits',rows.children.length?rows:empty('No category limits set.')));
}
function renderGoals(){
 screen.append(scope());const plan=savingsPlan(model,owner);
 screen.append(append(el('section','balance-panel'),append(el('div','balance-main'),el('span','balance-label','Actual savings balance'),el('strong','balance-value money',money(plan.balance))),append(el('div','metric-row'),metric('Assigned to goals',plan.assigned),metric('Unassigned',plan.available))));
 if(plan.shortfall)screen.append(el('p','error','Savings allocations exceed available funds by '+money(plan.shortfall)+'. Adjust your goals after the withdrawal.'));
 screen.append(btn('Add savings goal',()=>openGoal(),'primary large','plus'));
 for(const a of plan.rows){
  const group=el('div','list');
  for(const g of a.goals){
   const row=append(el('div','budget-line'),append(el('div','heading-row'),el('strong','',g.name),btn('Edit',()=>openGoal(g),'text-button')),append(el('div','category-row'),el('span','muted','Assigned / target'),el('strong','money',money(g.allocated_cents)+' / '+money(g.target_cents))),progressBar(g.allocated_cents,g.target_cents,g.name+' assigned toward target'));
   if(g.target_date)row.append(el('p','muted small','Target '+g.target_date));
   if(a.shortfall)row.append(el('p','error small','Account allocation exceeds available savings.'));
   group.append(row);
  }
  const detail=append(el('div','goal-account-summary'),el('span','muted small',money(a.balance)+' actual balance · '+money(a.available)+' unassigned'));
  if(group.children.length)detail.append(group);else detail.append(empty('No goals assigned to this account.'));
  screen.append(section(person(a.owner)+' · '+a.name,detail));
 }
 if(!plan.rows.length)screen.append(empty('Add a savings account first, then assign money already saved.'));
}
function renderReports(){
 screen.append(heading('Reports'),reportTabs());
 ({overview:renderOverview,budget:renderBudget,goals:renderGoals}[reportView]||renderOverview)();
}
function openBudget(month){
 if(busy||stale)return;
 const {saved,previous}=budgetFor(model,month),initial=saved||previous;
 const id=saved?.id||draftId(),form=el('form','entry-form'),overall=input('overall','number',centsInput(initial?.overall_cents),{step:'.01',min:'.01',inputmode:'decimal',placeholder:'Optional'});
 showSheet(saved?'Edit '+monthLabel(month+'-01')+' budget':'Set '+monthLabel(month+'-01')+' budget');
 if(!saved&&previous)form.append(el('p','muted small','Prefilled from '+monthLabel(previous.month)+'. Save to set this month’s limits.'));
 form.append(field('Overall spending limit (CAD)',overall));
 const details=el('details','budget-details');const count=Object.keys(initial?.category_limits||{}).length;details.append(el('summary','',count?'Category limits ('+count+' set)':'Category limits (optional)'));
 const limits=Object.create(null),categories=[...new Set([...CATEGORIES.expense,...Object.keys(initial?.category_limits||{}),...model.transactions.filter(t=>t.kind==='expense').map(t=>t.category).filter(Boolean)])].sort();
 for(const cat of categories){const control=input('limit','number',centsInput(initial?.category_limits?.[cat]),{step:'.01',min:'.01',inputmode:'decimal',placeholder:'No limit'});limits[cat]=control;details.append(field(cat+' (CAD)',control));}
 
 const error=errorBlock(),save=el('button','primary large',saveLabel('Save budget'));save.type='submit';
 form.append(details,error,save);
 if(saved){const del=btn('Remove this month’s budget',()=>askRemove('Remove only this month’s limits? Recorded transactions will stay.','budgets',saved,del,error),'secondary');form.append(del);}
 form.addEventListener('submit',e=>{e.preventDefault();if(busy)return;try{
  const row={month:month+'-01',overall_cents:overall.value?parseCAD(overall.value,{positive:true}):null,category_limits:Object.fromEntries(Object.entries(limits).filter(([,v])=>v.value).map(([cat,v])=>[cat,parseCAD(v.value,{positive:true})]))};
  if(row.overall_cents==null&&!Object.keys(row.category_limits).length)throw Error('Enter an overall or category limit.');
  if(!saved)row.id=id;mutate('budgets',row,saved,save,error);
 }catch(e){error.textContent=e.message;error.hidden=false;}});
 content.append(form);
}
function openGoal(previous=null){
 if(busy||stale)return;
 const plan=savingsPlan(model,'Combined'),accounts=plan.rows;
 if(!accounts.length){message('Add a savings account first.');openAccount(null,'savings');return;}
 const visible=savingsPlan(model,owner).rows,preferred=previous?.account_id||visible[0]?.id||accounts[0]?.id;
 const id=previous?.id||draftId(),form=el('form','entry-form'),name=input('name','text',previous?.name||'',{required:'',maxlength:'80',placeholder:'e.g. Emergency fund'}),acc=select('account',accounts.map(a=>[a.id,person(a.owner)+' · '+a.name]),preferred),target=input('target','number',centsInput(previous?.target_cents),{required:'',step:'.01',min:'.01',inputmode:'decimal'}),allocated=input('allocated','number',centsInput(previous?.allocated_cents??0),{required:'',step:'.01',min:'0',inputmode:'decimal'}),date=input('target-date','date',previous?.target_date||'');
 showSheet(previous?'Edit savings goal':'Add savings goal');
 const info=el('p','muted small');
 function sync(){info.textContent=money(allocationAvailable(model,acc.value,previous?.id))+' available for this goal. Assignment does not move money.';}
 acc.addEventListener('change',sync);sync();
 const assign=btn('Assign available savings',()=>{try{allocated.value=centsInput(Math.min(parseCAD(target.value,{positive:true}),allocationAvailable(model,acc.value,previous?.id)));}catch{message('Enter target amount first.');}},'secondary');
 const error=errorBlock(),save=el('button','primary large',saveLabel('Save goal'));save.type='submit';
 form.append(field('Goal name',name),field('Savings account',acc),field('Target (CAD)',target),field('Amount assigned (CAD)',allocated),info,assign,field('Target date (optional)',date),error,save);
 if(previous){const del=btn('Remove goal',()=>askRemove('Remove this goal? The actual savings balance will stay.','goals',previous,del,error),'secondary');form.append(del);}
 form.addEventListener('submit',e=>{e.preventDefault();if(busy)return;try{
  const row={account_id:acc.value,name:name.value.trim(),target_cents:parseCAD(target.value,{positive:true}),allocated_cents:parseCAD(allocated.value),target_date:date.value||null};
  if(!row.name)throw Error('Enter a goal name.');
  if(row.allocated_cents>row.target_cents)throw Error('Assigned amount cannot exceed the target.');
  const increased=!previous||previous.account_id!==row.account_id||row.allocated_cents>previous.allocated_cents;
  if(increased&&row.allocated_cents>allocationAvailable(model,row.account_id,previous?.id))throw Error('Not enough unassigned savings. Transfer funds to the account first.');
  if(!previous)row.id=id;mutate('goals',row,previous,save,error);
 }catch(e){error.textContent=e.message;error.hidden=false;}});
 content.append(form);
}
function renderSettings(){
 const themeSelect=el('select');themeSelect.setAttribute('aria-label','Appearance');
 for(const [v,l] of [['dark','Dark'],['light','Light']]){const o=el('option','',l);o.value=v;themeSelect.append(o);}
 themeSelect.value=theme;themeSelect.addEventListener('change',()=>setTheme(themeSelect.value));
 const rows=append(el('div','list'),append(el('div','setting-row'),el('strong','','Appearance'),themeSelect));
 if(live){rows.append(append(el('div','setting-row'),el('strong','','Ledger'),btn('Refresh',refresh)),append(el('div','setting-row'),append(el('div','row-text'),el('strong','','Session'),el('p','','Shared family login · Sign out clears this device’s session. '))));}
 else rows.append(append(el('div','setting-row'),append(el('div','row-text'),el('strong','','Preview data'),el('p','','Restore the original sample accounts.')),btn('Reset',()=>{model=makeDemo();render();message('Sample data reset.');})));
 screen.append(heading('Settings',live?'Version 6.0.1':undefined),rows,btn('Sign out',signOut,'secondary signout-full','logout'));
}
function render(){if(signedOut)return;screen.dataset.page=page;screen.replaceChildren();nav();if(stale)screen.append(append(el('div','error'),el('p','','Ledger needs refreshing before further changes.'),btn('Refresh',refresh)));({home:renderHome,activity:renderActivity,accounts:renderAccounts,bills:renderBills,reports:renderReports,settings:renderSettings}[page]||renderHome)();}
function showSheet(title){$('sheet-title').textContent=title;content.replaceChildren();if(!sheet.open)sheet.showModal();}
function closeSheet(){if(sheet.open)sheet.close();}
function select(name,options,value){const e=el('select');e.name=name;for(const [v,l] of options){const o=el('option','',l);o.value=v;e.append(o);}if(value&&options.some(([v])=>v===value))e.value=value;return e;}
function input(name,type,value,attrs={}){const e=el('input');e.name=name;e.type=type;e.value=value??'';for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;}
function field(label,control){return append(el('label','field',label),control);}
const CATEGORIES={income:['Salary','Other income','Interest','Gift'],expense:['Groceries','Rent','Utilities','Fuel','Dining out','Shopping','Insurance','Transport','Health','Subscriptions','Other']};
function categoryOptions(kind,current){return [...new Set([...CATEGORIES[kind],...model.transactions.filter(t=>t.kind===kind).map(t=>t.category).filter(Boolean),...(current?[current]:[])])].map(c=>[c,c]);}
function accountOptions({credit=true,include=[],exclude}={}){
 return model.accounts.filter(a=>(!a.is_archived||include.includes(a.id))&&(credit||!isCredit(a.account_type))&&a.id!==exclude).map(a=>[a.id,accountName(a.id)]);
}
function preferredAccount(exclude){
 const active=activeAccounts().filter(a=>a.id!==exclude);
 return active.find(a=>a.owner===owner&&a.account_type==='chequing')?.id||active.find(a=>a.account_type==='chequing')?.id||active[0]?.id;
}
function recordDue(item){
 const a=account(item.account_id);
 if(item.kind==='credit')openPayment(a,model.statements.find(s=>s.id===item.statement_id));
 else openTransaction({kind:item.kind,from:item.kind==='expense'?a.id:undefined,to:item.kind==='income'?a.id:undefined,amount:item.amount_cents,category:item.category,schedule:item.schedule_id||item.id,scheduledDate:item.due_date,scheduleName:item.name});
}
function openPayment(a,st){
 if(!a||a.is_archived)return;
 if(!activeAccounts().some(x=>x.id!==a.id&&!isCredit(x.account_type))){message('Add a bank or cash account to make a payment.');openAccount();return;}
 const status=st?statementPreview(st,model.transactions,model.today):null;
 openTransaction({kind:'transfer',from:a.preferred_payment_account_id||preferredAccount(a.id),to:a.id,statement:st?.id,amount:status?.minimum_remaining_cents||status?.statement_remaining_cents||undefined,payment:true});
}
function openTransaction(preset={},previous=null){
 if(!activeAccounts().length&&!previous){openAccount();return;}
 if(busy||stale)return;
 if(previous)preset={kind:previous.kind,amount:previous.amount_cents,from:previous.from_account_id,to:previous.to_account_id,category:previous.category,statement:previous.statement_id,schedule:previous.schedule_id,scheduledDate:previous.scheduled_date,date:previous.transaction_date,note:previous.note,payment:!!previous.statement_id};
 const id=previous?.id||draftId(),locked=!!(preset.schedule||preset.statement||preset.payment);
 let kind=preset.kind||'expense';
 showSheet(previous?'Edit transaction':preset.payment?'Record credit payment':preset.scheduleName?(kind==='income'?'Confirm income':'Confirm bill'):'Add transaction');
 function formView(){
  content.replaceChildren();
  if(!locked){
   const types=el('div','type-tabs');types.setAttribute('role','group');types.setAttribute('aria-label','Entry type');
   for(const [v,l] of [['income','Income'],['expense','Expense'],['transfer','Transfer']]){
    const b=btn(l,()=>{if(busy)return;kind=v;preset={};formView();},'');b.setAttribute('aria-pressed',String(kind===v));types.append(b);
   }content.append(types);
  }
  const form=el('form','entry-form'),amount=input('amount','number',centsInput(preset.amount),{min:'0.01',max:'999999999.99',step:'0.01',inputmode:'decimal',required:''});
  if(preset.scheduleName)form.append(el('p','muted',preset.scheduleName+' · Scheduled '+dateLabel(preset.scheduledDate)));
  form.append(field('Amount (CAD)',amount));
  const st=model.statements.find(s=>s.id===preset.statement);
  let from,to,category;
  const includes=[preset.from,preset.to].filter(Boolean);
  if(kind==='transfer'){
   const fromOpts=accountOptions({credit:!preset.payment,include:includes,exclude:locked?preset.to:undefined});
   from=select('from',fromOpts,preset.from||preferredAccount(preset.to));from.required=true;
   to=select('to',accountOptions({include:includes}),preset.to||accountOptions().find(([id])=>id!==from.value)?.[0]);to.required=true;
   form.append(field('From account',from));
   if(locked)form.append(el('p','muted','To '+accountName(preset.to)));else form.append(field('To account',to));
   if(st){
    const status=statementPreview(st,previous?model.transactions.filter(t=>t.id!==previous.id):model.transactions,model.today);
    form.append(el('p','muted','Statement due '+dateLabel(st.due_date)));
    const quick=el('div','quick-amounts');
    if(status.minimum_remaining_cents>0)quick.append(btn('Minimum '+money(status.minimum_remaining_cents),()=>amount.value=centsInput(status.minimum_remaining_cents)));
    if(status.statement_remaining_cents>0)quick.append(btn('Statement '+money(status.statement_remaining_cents),()=>amount.value=centsInput(status.statement_remaining_cents)));
    if(quick.children.length)form.append(quick);
    form.append(el('p','muted small','Or enter any payment amount above. This is a transfer, not an expense.'));
   }else if(preset.payment)form.append(el('p','muted small','No statement linked. This payment reduces the account balance.'));
  }else{
   const key=kind==='income'?'to':'from';
   const acc=select(key,accountOptions({include:includes}),preset.to||preset.from||preferredAccount());acc.required=true;
   if(kind==='income')to=acc;else from=acc;
   if(locked)form.append(el('p','muted',accountName(preset.to||preset.from)));else form.append(field('Account',acc));
   category=select('category',categoryOptions(kind,preset.category),preset.category);
   form.append(field(kind==='income'?'Source':'Category',category));
  }
  const date=input('date','date',preset.date||model.today,{max:model.today,required:''});
  form.append(field('Actual date',date));
  const note=el('details');note.append(el('summary','','Optional note'),field('Note',input('note','text',preset.note||'',{maxlength:'240'})));if(preset.note)note.open=true;form.append(note);
  const error=errorBlock(),save=el('button','primary large',saveLabel(previous?'Save changes':'Save transaction'));save.type='submit';
  form.append(error,save);
  if(previous){const del=btn('Delete transaction',()=>askRemove('Delete this transaction? Account balances will be recalculated'+(previous.schedule_id?' and its reminder will reopen.':'.'),'transactions',previous,del,error),'secondary');form.append(del);}
  form.addEventListener('submit',e=>{
   e.preventDefault();if(busy)return;
   try{
    const fromID=locked&&kind==='expense'?preset.from:from?.value;
    const toID=locked&&kind!=='expense'?preset.to:to?.value;
    const row=transactionDraft({kind,fromAccount:fromID,toAccount:toID,amount:amount.value,date:date.value,category:category?.value,note:new FormData(form).get('note'),statementId:kind==='transfer'?st?.id:undefined});
    for(const aid of [row.from_account_id,row.to_account_id].filter(Boolean)){
     if(!account(aid)||row.transaction_date<account(aid).opening_date)throw Error('Date is earlier than the account opening date.');
    }
    if(row.transaction_date>model.today)throw Error('Record actual payments only after they happen.');
    Object.assign(row,{schedule_id:preset.schedule||null,scheduled_date:preset.schedule?(preset.scheduledDate||model.today):null});
    if(!previous)row.id=id;
    mutate('transactions',row,previous,save,error);
   }catch(e){error.textContent=e.message;error.hidden=false;}
  });
  content.append(form);
 }
 formView();
}
function deleteAccountControls(previous){
 const controls=el('div','entry-form');
 const id=previous.id;
 const linked=[
   model.transactions.some(t=>t.from_account_id===id||t.to_account_id===id)&&'transactions',
   model.statements.some(s=>s.account_id===id)&&'credit statements',
   model.schedules.some(s=>s.account_id===id)&&'recurring bills or income',
   model.goals.some(g=>g.account_id===id)&&'savings goals',
   model.accounts.some(a=>a.id!==id&&a.preferred_payment_account_id===id)&&'linked payment accounts'
  ].filter(Boolean);
  const deleteError=errorBlock();
  const del=btn('Delete account',()=>{
   if(linked.length||busy||stale)return;
   askRemove('Permanently delete "'+previous.name+'" from Budget Family? This removes its starting balance and cannot be undone. Your real bank account is unaffected.','accounts',previous,del,deleteError);
  },'secondary destructive');
  del.disabled=linked.length>0||stale;
  controls.append(del,deleteError);
  if(linked.length)controls.append(el('p','muted small','Cannot delete: linked '+linked.join(', ')+'. Keep the history or remove incorrect links first.'));
 return controls;
}
function openAccount(previous=null,defaultType='chequing'){
 if(busy||stale)return;
 showSheet(previous?'Edit account':'Add account');
 const id=previous?.id||draftId();
 const form=el('form','entry-form'),name=input('name','text',previous?.name||'',{required:'',maxlength:'80'}),type=select('type',ACCOUNT_TYPES.map(t=>[t,TYPES[t]]),previous?.account_type||defaultType),who=select('owner',[['Alen','Alen'],['Feba','Feba'],['Shared','Joint']],previous?.owner||(owner==='Combined'?'Shared':owner));
 const balance=input('balance','number',previous?centsInput(isCredit(previous.account_type)?-previous.opening_balance_cents:previous.opening_balance_cents):'0',{step:'.01',required:'',inputmode:'decimal'}),date=input('opening_date','date',previous?.opening_date||model.today,{required:'',max:model.today}),limit=input('limit','number',centsInput(previous?.credit_limit_cents),{step:'.01',min:'0',inputmode:'decimal'});
 const payment=select('preferred',[['','Choose automatically'],...accountOptions({credit:false,exclude:id})],previous?.preferred_payment_account_id||activeAccounts().find(x=>x.owner===who.value&&x.account_type==='chequing')?.id);
 const balanceField=field('Starting balance (CAD)',balance),credit=field('Credit limit (CAD)',limit),payField=field('Preferred payment account',payment);
 function adjust(){const is=isCredit(type.value);balanceField.firstChild.textContent=is?'Starting amount owed (CAD)':'Starting balance (CAD)';credit.hidden=!is;payField.hidden=!is;limit.required=is;}
 type.addEventListener('change',adjust);adjust();
 who.addEventListener('change',()=>{if(!previous)payment.value=activeAccounts().find(x=>x.owner===who.value&&x.account_type==='chequing')?.id||'';});
 const error=errorBlock(),save=el('button','primary large',saveLabel(previous?'Save changes':'Save account'));save.type='submit';
 form.append(field('Account nickname',name),field('Owner',who),field('Account type',type),balanceField,field('Starting date',date),credit,payField,el('p','muted small','Use the balance just before recording transactions on the starting date. No account numbers needed.'),error,save);
 if(previous){
  const archive=btn(previous.is_archived?'Restore account':'Archive account',()=>{
   if(!previous.is_archived&&isCredit(previous.account_type)&&(accountRows(model,'Combined').find(a=>a.id===previous.id)?.outstanding_cents>0||(()=>{const s=latestStatement(previous.id);return s&&statementPreview(s,model.transactions,model.today).statement_remaining_cents>0;})())){error.textContent='Resolve outstanding statements before archiving this credit account.';error.hidden=false;return;}
   if(window.confirm(previous.is_archived?'Restore this account?':'Archive this account? Its existing balance and history will remain.'))mutate('accounts',{is_archived:!previous.is_archived},previous,archive,error);
  },'secondary');form.append(deleteAccountControls(previous),archive);
 }
 form.addEventListener('submit',e=>{e.preventDefault();if(busy)return;try{
  const n=name.value.trim();if(!n)throw Error('Enter an account nickname.');
  const row={name:n,owner:who.value,account_type:type.value,opening_balance_cents:openingBalanceCents(type.value,balance.value),opening_date:date.value,credit_limit_cents:isCredit(type.value)?parseCAD(limit.value):null,preferred_payment_account_id:isCredit(type.value)?payment.value||null:null};
  if(!previous)Object.assign(row,{id,is_archived:false});
  mutate('accounts',row,previous,save,error);
 }catch(e){error.textContent=e.message;error.hidden=false;}});
 content.append(form);
}
function showAccount(a){
 if(busy)return;
 showSheet(a.name);
 const panel=el('div','balance-panel');panel.append(append(el('div','balance-main'),el('span','balance-label',person(a.owner)+' · '+TYPES[a.account_type]),el('strong','balance-value money',money(a.balance_cents))));
 if(isCredit(a.account_type)){
  panel.append(append(el('div','metric-row'),metric('Credit limit',a.credit_limit_cents),metric('Available credit',a.available_credit_cents)));
 }
 content.append(panel,btn('Edit account',()=>openAccount(account(a.id)),'secondary'),deleteAccountControls(account(a.id)));
 if(a.account_type==='savings'&&!a.is_archived)content.append(btn('Savings goals',()=>{closeSheet();reportView='goals';navigate('reports');},'secondary'));
 if(isCredit(a.account_type)){
  const statements=model.statements.filter(s=>s.account_id===a.id).sort((a,b)=>b.due_date.localeCompare(a.due_date));
  if(!a.is_archived)content.append(btn('Add statement',()=>openStatement(a),'primary'));
  if(statements.length>1)content.append(el('p','muted small','Only the latest statement is a current reminder. Earlier statements are history; their balances are not added together.'));
  for(const s of statements){
   const status=statementPreview(s,model.transactions,model.today);
   const card=append(el('div','account-credit list'),listRow('credit',(s.id===statements[0].id?'Current statement · ':'Past statement · ')+dateLabel(s.due_date),monthLabel(s.due_date),money(s.statement_balance_cents),({paid:'Paid',minimum_met:'Minimum met',overdue:'Overdue',upcoming:'Due'})[status.payment_status]),
     append(el('div','credit-meta'),el('span','','Minimum remaining'),el('strong','money',money(status.minimum_remaining_cents))),
     append(el('div','credit-meta'),el('span','','Statement remaining'),el('strong','money',money(status.statement_remaining_cents))));
   const actions=el('div','credit-actions');if(!a.is_archived&&s.id===statements[0].id)actions.append(btn('Pay',()=>openPayment(a,s),'primary'));actions.append(btn('Edit statement',()=>openStatement(a,s),'secondary'));card.append(actions);content.append(card);
  }
  if(!statements.length)content.append(empty('No statement yet. Add the balance, minimum payment and due date from your latest statement.'));
 }
 content.append(btn('Close',closeSheet));
}
function openStatement(a,previous=null){
 if(busy||stale)return;
 showSheet(previous?'Edit statement':'Add statement');
 const id=previous?.id||draftId(),last=latestStatement(a.id),form=el('form','entry-form');
 const total=input('total','number',centsInput(previous?.statement_balance_cents??Math.max(0,-(a.balance_cents??0))),{step:'.01',min:'0',required:'',inputmode:'decimal'});
 const minimum=input('minimum','number',centsInput(previous?.minimum_cents??last?.minimum_cents),{step:'.01',min:'0',required:'',inputmode:'decimal'});
 const due=input('due','date',previous?.due_date||(last?nextMonth(last.due_date):model.today),{required:''});
 const error=errorBlock(),save=el('button','primary large',saveLabel('Save statement'));save.type='submit';
 form.append(el('p','muted',a.name+' · Enter the actual numbers from your credit statement.'),field('Statement balance (CAD)',total),field('Minimum payment (CAD)',minimum),field('Payment due date',due),error,save);
 if(previous&&!model.transactions.some(t=>t.statement_id===previous.id)){
  const del=btn('Delete statement',()=>askRemove('Delete this statement reminder?','statements',previous,del,error),'secondary');form.append(del);
 }
 form.addEventListener('submit',e=>{e.preventDefault();if(busy)return;try{
  const row={account_id:a.id,statement_balance_cents:parseCAD(total.value),minimum_cents:parseCAD(minimum.value),due_date:due.value};
  if(row.minimum_cents>row.statement_balance_cents)throw Error('Minimum cannot exceed the statement balance.');
  if(!previous)row.id=id;
  if(model.statements.some(s=>s.id!==previous?.id&&s.account_id===a.id&&s.due_date.slice(0,7)===row.due_date.slice(0,7)))throw Error('A statement already exists for that due month. Edit it instead.');
  mutate('statements',row,previous,save,error);
 }catch(e){error.textContent=e.message;error.hidden=false;}});
 content.append(form);
}
function openSchedule(kind,previous=null){
 if(!activeAccounts().length){openAccount();return;}
 if(busy||stale)return;
 showSheet(previous?'Edit recurring entry':kind==='income'?'Add recurring income':'Add recurring bill');
 const id=previous?.id||draftId(),form=el('form','entry-form');
 const name=input('name','text',previous?.name||'',{required:'',maxlength:'80',placeholder:kind==='income'?'e.g. Salary':'e.g. Internet'});
 const amount=input('amount','number',centsInput(previous?.amount_cents),{min:'.01',step:'.01',required:'',inputmode:'decimal'});
 const acc=select('account',accountOptions({include:[previous?.account_id]}),previous?.account_id||preferredAccount());
 const category=select('category',categoryOptions(kind,previous?.category),previous?.category||(kind==='income'?'Salary':'Utilities'));
 const freq=select('frequency',Object.entries(FREQUENCIES),previous?.frequency||'monthly');
 const first=input('first','date',previous?.first_due_date||model.today,{required:''});
 const day1=input('day1','number',previous?.day_one??'15',{min:'1',max:'30',step:'1'}),day2=input('day2','number',previous?.day_two??'31',{min:'2',max:'31',step:'1'});
 const days=append(el('div','entry-form'),field('First day of month',day1),field('Second day (31 = month end)',day2));
 function adjust(){days.hidden=freq.value!=='semimonthly';day1.required=day2.required=!days.hidden;}freq.addEventListener('change',adjust);adjust();
 const locked=previous&&model.transactions.some(t=>t.schedule_id===previous.id);
 if(locked){acc.disabled=freq.disabled=first.disabled=day1.disabled=day2.disabled=true;}
 const error=errorBlock(),save=el('button','primary large',saveLabel('Save recurring entry'));save.type='submit';
 form.append(field('Name',name),field('Expected amount (CAD)',amount),field('Account',acc),field(kind==='income'?'Income source':'Category',category),field('Frequency',freq),field('First due date',first),days);
 if(locked)form.append(el('p','muted small','To change timing or account, pause this schedule and add a new one.'));
 else form.append(el('p','muted small','Reminders only. Confirm each actual payment or deposit. For twice-monthly frequency, choose a first date on one of the selected days.'));
 form.append(error,save);
 if(previous){
  const pause=btn(previous.is_active?'Pause schedule':'Resume schedule',()=>mutate('schedules',{is_active:!previous.is_active},previous,pause,error),'secondary');form.append(pause);
  if(!locked){const del=btn('Delete schedule',()=>askRemove('Delete this recurring reminder?','schedules',previous,del,error),'secondary');form.append(del);}
 }
 form.addEventListener('submit',e=>{e.preventDefault();if(busy)return;try{
  if(!name.value.trim())throw Error('Enter a name.');
  const row={kind,name:name.value.trim(),amount_cents:parseCAD(amount.value,{positive:true}),account_id:acc.value,category:category.value,frequency:freq.value,first_due_date:first.value,day_one:freq.value==='semimonthly'?Number(day1.value):null,day_two:freq.value==='semimonthly'?Number(day2.value):null};
  if(row.first_due_date<account(row.account_id).opening_date)throw Error('First due date cannot be before the starting balance date.');
  if(occurrences(row).next().value!==row.first_due_date)throw Error('First due date must match a chosen recurring day.');
  if(!previous)Object.assign(row,{id,is_active:true});
  mutate('schedules',row,previous,save,error);
 }catch(e){error.textContent=e.message;error.hidden=false;}});
 content.append(form);
}
$('settings').append(icon('settings'));$('settings').addEventListener('click',()=>navigate('settings'));
$('sign-out').prepend(icon('logout'));$('sign-out').addEventListener('click',signOut);
$('close-sheet').append(icon('close'));$('close-sheet').addEventListener('click',()=>{if(!busy)closeSheet();});
sheet.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
sheet.addEventListener('click',e=>{if(!busy&&e.target===sheet){const r=sheet.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeSheet();}});
if(live){
 showSignedOut(false);
 const form=$('login-form'),submit=$('login-submit'),err=$('login-error');
 function prepareLogin(){
  try{
   const config=window.BUDGET_CONFIG;
   if(typeof window.supabase?.createClient!=='function'||config?.url!=='https://wwjfvvwitmqrjqkfmtze.supabase.co'||!config?.publishableKey?.startsWith('sb_publishable_'))throw Error('Sign-in could not load. Check your connection and reload.');
   backend=makeLiveData(window.supabase.createClient(config.url,config.publishableKey,{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false}}));
   backend.onSignedOut(()=>{if(!signedOut)clearSession();});
   document.documentElement.dataset.authReady='true';submit.disabled=false;
  }catch(e){document.documentElement.dataset.authReady='false';err.textContent=e.message;err.hidden=false;submit.disabled=true;}
 }
 submit.disabled=true;
 if(document.readyState==='complete')prepareLogin();else window.addEventListener('load',prepareLogin,{once:true});
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(busy||!backend)return;busy=true;submit.disabled=true;err.hidden=true;
  try{
   const d=new FormData(form);await backend.signIn(String(d.get('email')).trim(),String(d.get('password')));
   form.reset();model=await backend.load();signedOut=false;stale=false;
   $('signed-out').hidden=true;$('app-frame').hidden=false;render();$('main').focus({preventScroll:true});
  }catch(e){form.elements.password.value='';err.textContent=e.message;err.hidden=false;try{await backend?.signOut();}catch{}}
  finally{busy=false;submit.disabled=false;}
 });
 // Re-read when a new day begins or another device may have entered a payment.
 window.addEventListener('focus',()=>{if(!signedOut&&!sheet.open&&!busy)refresh();});
 window.addEventListener('pageshow',e=>{if(e.persisted&&!signedOut)signOut();});
}else{
 $('open-preview').addEventListener('click',openPreview);
 if(signedOut)showSignedOut(false);else render();
}

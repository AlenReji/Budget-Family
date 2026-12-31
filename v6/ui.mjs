import {makeDemo} from './demo-data.mjs';
import {previewSignedOut,setPreviewSignedOut} from './preview-session.mjs';
import {OWNERS,TYPES,money,person,dateLabel,monthLabel,accountRows,dashboard,dueItems,scopedActivity,spendingCategories} from './ui-model.mjs';
import {ACCOUNT_TYPES,isCredit,openingBalanceCents,parseCAD,transactionDraft,statementPreview} from './ledger.mjs';

const $=id=>document.getElementById(id);
const screen=$('screen'),sheet=$('sheet'),content=$('sheet-content');
const icons={
 home:['M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3z'],
 activity:['M7 7h14M17 3l4 4-4 4M17 17H3m4-4-4 4 4 4'],
 accounts:['M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z','M2 10h20M15 15h3'],
 bills:['M4 5h16a1 1 0 0 1 1 1v14H3V6a1 1 0 0 1 1-1z','M7 3v4m10-4v4M3 10h18M7 14h4m2 0h4m-10 3h4'],
 reports:['M3 3v18h18M8 17v-6m5 6V7m5 10V4'],
 settings:['M12 2.5l2.1 1 .8 2.1 2.2.7 2-.9 1.5 1.6-.9 2 .7 2.2 2.1.8.1 2.2-2.1.9-.7 2.2.9 2-1.5 1.6-2-.9-2.2.7-.8 2.1h-2.2l-.8-2.1-2.2-.7-2 .9-1.5-1.6.9-2-.7-2.2-2.1-.9.1-2.2 2.1-.8.7-2.2-.9-2 1.5-1.6 2 .9 2.2-.7.8-2.1z','M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6z'],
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
let signedOut=previewSignedOut(sessionStore());
let model=makeDemo(),page='home',owner='Combined',activityType='all',toastTimer;
function showSignedOut(focus=true){
  $('app-frame').hidden=true;$('signed-out').hidden=false;
  screen.replaceChildren();$('tabs').replaceChildren();
  if(focus)$('signed-out-title').focus({preventScroll:true});
}
function signOut(){
  closeSheet();content.replaceChildren();clearTimeout(toastTimer);$('toast').hidden=true;
  signedOut=true;setPreviewSignedOut(sessionStore(),true);
  model=makeDemo();page='home';owner='Combined';activityType='all';
  showSignedOut();window.scrollTo({top:0,behavior:'auto'});
}
function openPreview(){
  signedOut=false;setPreviewSignedOut(sessionStore(),false);
  model=makeDemo();page='home';owner='Combined';activityType='all';
  $('signed-out').hidden=true;$('app-frame').hidden=false;
  render();$('main').focus({preventScroll:true});
}

let theme='dark';try{const t=localStorage.getItem('bf6-preview-theme');if(['light','dark'].includes(t))theme=t;}catch{}
function setTheme(t){theme=t;document.documentElement.dataset.theme=t;document.querySelector('meta[name=theme-color]').content=t==='dark'?'#10100f':'#f5f2eb';try{localStorage.setItem('bf6-preview-theme',t);}catch{}}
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
  group.append(listRow(t.kind,title,detail,t.kind==='income'?'+'+money(t.amount_cents):t.kind==='expense'?'−'+money(t.amount_cents):money(t.amount_cents),dateLabel(t.transaction_date),t.kind==='income'?'positive':''));
 }
 screen.append(rows.length?group:empty('No transactions match this view.'));
}
function renderAccounts(){
 screen.append(heading('Accounts'),scope());
 const m=dashboard(model,owner);
 screen.append(append(el('section','balance-panel'),append(el('div','balance-main'),el('span','balance-label','Net account balance'),el('strong','balance-value money',money(m.net_cents)),el('span','period','Assets minus debt'))),btn('Add account',openAccount,'primary large','plus'));
 const all=accountRows(model,owner);
 for(const o of ['Alen','Feba','Shared']){
  const rows=all.filter(a=>a.owner===o);if(!rows.length)continue;
  const group=el('div','list');
  for(const a of rows){
   if(!isCredit(a.account_type)){group.append(listRow(accountIcon(a),a.name,TYPES[a.account_type],money(a.balance_cents),null,a.balance_cents<0?'negative':''));continue;}
   const card=el('div','account-credit');
   card.append(listRow('credit',a.name,TYPES[a.account_type],a.balance_cents<0?money(a.outstanding_cents):money(a.balance_cents),a.balance_cents<0?'Owing':'Credit balance',a.balance_cents<0?'negative':''));
   card.append(append(el('div','credit-meta'),el('span','','Available credit'),el('strong','money',money(a.available_credit_cents))));
   const st=model.statements.find(s=>s.account_id===a.id);const status=st?statementPreview(st,model.transactions,model.today):null;
   if(st&&status.minimum_remaining_cents>0)card.append(append(el('div','credit-meta'),el('span','','Minimum due · '+dateLabel(st.due_date)),el('strong','money',money(status.minimum_remaining_cents))));
   card.append(append(el('div','credit-actions'),btn('Record payment',()=>openTransaction({kind:'transfer',to:a.id,from:a.preferred_payment_account_id,statement:st?.id,amount:status?.minimum_remaining_cents||undefined}),'primary'),btn('Details',()=>showAccount(a),'secondary')));
   group.append(card);
  }
  screen.append(append(el('section','account-group'),el('h3','',person(o)),group));
 }
 if(!all.length)screen.append(empty('No accounts in this view.'));
}
function renderBills(){
 screen.append(heading('Bills & income','Confirm payments and deposits when they happen.'),scope());
 const all=dueItems(model,owner);
 for(const [title,items] of [['Upcoming payments',all.filter(x=>x.kind!=='income')],['Expected income',all.filter(x=>x.kind==='income')]]){
  const rows=el('div','list');for(const item of items)rows.append(upcomingRow(item,true));screen.append(section(title,items.length?rows:empty('Nothing due.')));
 }
}
function renderReports(){
 screen.append(heading('Reports',monthLabel(model.today)),scope());
 const m=dashboard(model,owner);screen.append(append(el('section','balance-panel'),append(el('div','balance-main'),el('span','balance-label','Income less expenses'),el('strong','balance-value money',money(m.net_income_cents))),append(el('div','metric-row'),metric('Income',m.income_cents,'positive'),metric('Expenses',m.expense_cents))));
 if(owner==='Combined'){
  const progress=el('progress','');progress.max=model.monthlyBudget;progress.value=Math.min(m.expense_cents,model.monthlyBudget);
  progress.setAttribute('aria-label','Monthly budget usage');
  const card=append(el('div','report-amount'),el('h2','','Monthly budget'),el('strong','money',money(m.expense_cents)+' / '+money(model.monthlyBudget)),progress,el('p','muted small',m.expense_cents<=model.monthlyBudget?money(model.monthlyBudget-m.expense_cents)+' remaining':money(m.expense_cents-model.monthlyBudget)+' over budget'));
  screen.append(card);
 }
 const rows=el('div','list');for(const [category,value] of spendingCategories(model,owner))rows.append(append(el('div','category-row'),el('span','',category),el('strong','money',money(value))));
 screen.append(section('Spending by category',rows.children.length?rows:empty('No expenses recorded.')));
}
function renderSettings(){
 const themeSelect=el('select');themeSelect.setAttribute('aria-label','Appearance');
 for(const [v,l] of [['dark','Dark'],['light','Light']]){const o=el('option','',l);o.value=v;themeSelect.append(o);}
 themeSelect.value=theme;themeSelect.addEventListener('change',()=>setTheme(themeSelect.value));
 screen.append(heading('Settings'),append(el('div','list'),append(el('div','setting-row'),el('strong','','Appearance'),themeSelect),append(el('div','setting-row'),append(el('div','row-text'),el('strong','','Preview data'),el('p','','Restore the original sample accounts.')),btn('Reset',()=>{model=makeDemo();render();message('Sample data reset.');}))),btn('Sign out',signOut,'secondary signout-full','logout'));
}
function render(){if(signedOut)return;screen.dataset.page=page;screen.replaceChildren();nav();({home:renderHome,activity:renderActivity,accounts:renderAccounts,bills:renderBills,reports:renderReports,settings:renderSettings}[page]||renderHome)();}
function showSheet(title){$('sheet-title').textContent=title;content.replaceChildren();if(!sheet.open)sheet.showModal();}
function closeSheet(){if(sheet.open)sheet.close();}
function select(name,options,value){const e=el('select');e.name=name;for(const [v,l] of options){const o=el('option','',l);o.value=v;e.append(o);}if(value&&options.some(([v])=>v===value))e.value=value;return e;}
function input(name,type,value,attrs={}){const e=el('input');e.name=name;e.type=type;e.value=value??'';for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;}
function field(label,control){return append(el('label','field',label),control);}
function accountOptions({credit=true}={}){return model.accounts.filter(a=>credit||!isCredit(a.account_type)).map(a=>[a.id,accountName(a.id)]);}
function recordDue(item){
 const a=account(item.account_id);
 if(item.kind==='credit')openTransaction({kind:'transfer',from:a.preferred_payment_account_id,to:a.id,statement:item.statement_id,amount:item.amount_cents});
 else openTransaction({kind:item.kind,from:item.kind==='expense'?a.id:undefined,to:item.kind==='income'?a.id:undefined,amount:item.amount_cents,category:item.category,schedule:item.id});
}
function openTransaction(preset={}){
 if(!model.accounts.length){openAccount();return;}
 showSheet('Add transaction');
 let kind=preset.kind||'expense';
 const categories={income:['Salary','Other income','Interest','Gift'],expense:['Groceries','Rent','Utilities','Fuel','Dining out','Shopping','Insurance','Transport','Other']};
 function formView(){
  content.replaceChildren();
  const types=el('div','type-tabs');types.setAttribute('role','group');types.setAttribute('aria-label','Entry type');
  for(const [v,l] of [['income','Income'],['expense','Expense'],['transfer','Transfer']]){
   const b=btn(l,()=>{kind=v;preset={};formView();},'');b.setAttribute('aria-pressed',String(kind===v));types.append(b);
  }
  const form=el('form','entry-form'),owners=model.accounts.filter(a=>owner==='Combined'||a.owner===owner);
  const preferred=owners.find(a=>a.account_type==='chequing')?.id||model.accounts[0].id;
  const amount=input('amount','number',preset.amount!=null?(preset.amount/100).toFixed(2):'',{min:'0.01',max:'999999999.99',step:'0.01',inputmode:'decimal',required:''});
  form.append(field('Amount (CAD)',amount));
  if(kind==='transfer'){
   const opts=accountOptions(),from=select('from',opts,preset.from||preferred),dest=opts.find(([id])=>id!==from.value)?.[0],to=select('to',opts,preset.to||dest);
   form.append(field('From account',from),field('To account',to));
   const statement=model.statements.find(s=>s.id===preset.statement);
   if(statement){
    const status=statementPreview(statement,model.transactions,model.today);
    const quick=el('div','quick-amounts');
    quick.append(btn('Minimum '+money(status.minimum_remaining_cents),()=>amount.value=(status.minimum_remaining_cents/100).toFixed(2)),btn('Statement '+money(status.statement_remaining_cents),()=>amount.value=(status.statement_remaining_cents/100).toFixed(2)));
    form.append(quick);
   }
  }else{
   const opts=accountOptions(),acc=select(kind==='income'?'to':'from',opts,preset.to||preset.from||preferred);
   form.append(field('Account',acc),field(kind==='income'?'Source':'Category',select('category',categories[kind].map(c=>[c,c]),preset.category)));
  }
  form.append(field('Date',input('date','date',model.today,{max:model.today,required:''})));
  const note=el('details');note.append(el('summary','','Optional note'),field('Note',input('note','text','',{maxlength:'240'})));form.append(note);
  const error=el('p','error');error.setAttribute('role','alert');error.hidden=true;form.append(error);
  const save=el('button','primary large','Save sample transaction');save.type='submit';form.append(save);
  form.addEventListener('submit',e=>{
   e.preventDefault();error.hidden=true;
   try{
    const d=Object.fromEntries(new FormData(form)),st=model.statements.find(s=>s.id===preset.statement&&s.account_id===d.to);
    const row=transactionDraft({kind,fromAccount:d.from,toAccount:d.to,amount:d.amount,date:d.date,category:d.category,note:d.note,statementId:kind==='transfer'?st?.id:undefined});
    for(const id of [row.from_account_id,row.to_account_id].filter(Boolean)){if(row.transaction_date<account(id).opening_date)throw Error('Date is earlier than the account opening date.');}
    if(row.transaction_date>model.today)throw Error('Record payments only after they happen.');
    model.transactions.push({...row,id:crypto.randomUUID(),...(preset.schedule?{schedule_id:preset.schedule}:{})});closeSheet();render();message('Sample transaction saved.');
   }catch(e){error.textContent=e.message;error.hidden=false;}
  });
  content.append(types,form);
 }
 formView();
}
function openAccount(){
 showSheet('Add account');
 const form=el('form','entry-form'),name=input('name','text','',{required:'',maxlength:'80'}),type=select('type',ACCOUNT_TYPES.map(t=>[t,TYPES[t]]),'chequing'),who=select('owner',[['Alen','Alen'],['Feba','Feba'],['Shared','Joint']],owner==='Combined'?'Shared':owner);
 const balance=input('balance','number','0',{step:'.01',required:'',inputmode:'decimal'}),limit=input('limit','number','',{step:'.01',min:'0',inputmode:'decimal'});
 const balanceField=field('Current balance (CAD)',balance),credit=field('Credit limit (CAD)',limit);
 function adjust(){const is=isCredit(type.value);balanceField.firstChild.textContent=is?'Amount owed (CAD)':'Current balance (CAD)';credit.hidden=!is;limit.required=is;}
 type.addEventListener('change',adjust);adjust();
 const error=el('p','error');error.hidden=true;error.setAttribute('role','alert');
 const save=el('button','primary large','Save sample account');save.type='submit';
 form.append(field('Account nickname',name),field('Owner',who),field('Account type',type),balanceField,credit,error,save);
 form.addEventListener('submit',e=>{e.preventDefault();try{
  const d=Object.fromEntries(new FormData(form));const n=d.name.trim();if(!n)throw Error('Enter an account nickname.');
  const a={id:crypto.randomUUID(),name:n,owner:d.owner,account_type:d.type,opening_balance_cents:openingBalanceCents(d.type,d.balance),opening_date:model.today};
  if(isCredit(d.type)){a.credit_limit_cents=parseCAD(d.limit);a.preferred_payment_account_id=model.accounts.find(x=>x.owner===a.owner&&x.account_type==='chequing')?.id||null;}
  model.accounts.push(a);closeSheet();render();message('Sample account added.');
 }catch(e){error.textContent=e.message;error.hidden=false;}});
 content.append(form);
}
function showAccount(a){
 showSheet(a.name);
 const panel=el('div','balance-panel');panel.append(append(el('div','balance-main'),el('span','balance-label',person(a.owner)+' · '+TYPES[a.account_type]),el('strong','balance-value money',money(a.balance_cents))));
 if(isCredit(a.account_type)){
  panel.append(append(el('div','metric-row'),metric('Credit limit',a.credit_limit_cents),metric('Available credit',a.available_credit_cents)));
  const st=model.statements.find(s=>s.account_id===a.id);
  if(st){const p=statementPreview(st,model.transactions,model.today);panel.append(el('p','muted','Statement balance remaining: '+money(p.statement_remaining_cents)),el('p','muted','Minimum remaining: '+money(p.minimum_remaining_cents)+' · Due '+dateLabel(st.due_date)));}
 }
 content.append(panel,btn('Close',closeSheet));
}
$('settings').append(icon('settings'));$('settings').addEventListener('click',()=>navigate('settings'));
$('sign-out').prepend(icon('logout'));$('sign-out').addEventListener('click',signOut);
$('open-preview').addEventListener('click',openPreview);
$('close-sheet').append(icon('close'));$('close-sheet').addEventListener('click',closeSheet);
sheet.addEventListener('click',e=>{if(e.target===sheet){const r=sheet.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeSheet();}});
if(signedOut)showSignedOut(false);else render();

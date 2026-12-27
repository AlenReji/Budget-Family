'use strict';
// Debt ledger: one revision-protected row per account. Purchases are spending,
// payments are cash transfers, and opening liabilities are not new spending.
const DEBT_TABLE='family_debts';
let debts=[],debtReady=false;
const debtEvents=a=>Array.isArray(a.events)?a.events:[];
const debtStatements=a=>a.statements||{};
const debtEventSign=e=>e.kind==='payment'?-Number(e.cents):Number(e.cents);
function debtBalance(a,through='9999-12-31'){
 return a.open_date>through?0:Number(a.open_cents)+debtEvents(a).filter(e=>e.date<=through).reduce((n,e)=>n+debtEventSign(e),0);
}
function debtCashPayments(test){return debts.reduce((n,a)=>n+sum(debtEvents(a).filter(e=>e.kind==='payment'&&test(e))),0);}
function debtCostEntries(){
 return debts.flatMap(a=>debtEvents(a).filter(e=>e.kind!=='payment').map(e=>({
  id:e.id,type:'expense',person:a.person,date:e.date,cents:Number(e.cents),category:e.kind==='interest'?'Debt interest':e.category,
  description:e.description, debtAccount:a.id,debtEvent:e.id
 })));
}
function financialEntries(){return [...entries,...debtCostEntries()];}
function debtPaymentEntries(){return debts.flatMap(a=>debtEvents(a).filter(e=>e.kind==='payment').map(e=>({id:e.id,type:'debt-payment',person:a.person,date:e.date,cents:Number(e.cents),category:'Debt payment',description:e.description+' · '+a.name,debtAccount:a.id,debtEvent:e.id})));}
function debtDue(a,key){
 const s=debtStatements(a)[key];if(!s)return null;
 const paid=sum(debtEvents(a).filter(e=>e.kind==='payment'&&e.statement===key&&e.date<=dateToday()));
 const logged=sum(debtEvents(a).filter(e=>e.kind==='payment'&&e.statement===key));
 return {...s,key,account:a,paid,logged,remaining:Math.max(0,Number(s.minimum_cents)-paid)};
}
function debtDueList(key){return debts.map(a=>debtDue(a,key)).filter(Boolean);}
function debtStatus(d){return d.remaining===0?'Paid':d.due<dateToday()?'Overdue':'Upcoming';}
function debtMinimumsThrough(key){
 return debts.flatMap(a=>Object.keys(debtStatements(a)).filter(k=>k<=key).map(k=>debtDue(a,k))).filter(d=>d.remaining>0);
}
function debtActualCash(through){
 return entries.filter(e=>e.date<=through).reduce((n,e)=>n+signed(e),0)
 -sum(v4.savings.filter(e=>e.date<=through))-debtCashPayments(e=>e.date<=through);
}
function debtAllocate(accounts,available,strategy,skipped=new Set()){
 let left=Math.max(0,Math.floor(available));const out=[];
 const sorted=[...accounts].filter(a=>a.balance>0&&!skipped.has(a.id)).sort((a,b)=>strategy==='snowball'?a.balance-b.balance||b.apr-a.apr:b.apr-a.apr||a.balance-b.balance);
 for(const a of sorted){const amount=Math.min(left,a.balance);if(amount>0)out.push({id:a.id,name:a.name,cents:amount});left-=amount;}
 return out;
}
// Constant-payment example, not a statement forecast. Interest compounds monthly.
// No new charges, fees, grace periods, or rate changes. Minimum estimates stay fixed.
function debtProjection(accounts,extra,strategy,maxMonths=600){
 let rows=accounts.filter(a=>a.balance>0).map(a=>({...a}));let interest=0;const monthly=sum(rows,'minimum')+Math.max(0,extra);
 const milestones=[{month:0,balance:sum(rows,'balance')}];
 if(!rows.length)return {months:0,interest:0,milestones};
 if(monthly<=0)return null;
 for(let m=1;m<=maxMonths;m++){
  for(const a of rows){const i=Math.round(a.balance*a.apr/1200);a.balance+=i;interest+=i;}
  let remaining=monthly;
  for(const a of rows){const n=Math.min(a.balance,a.minimum,remaining);a.balance-=n;remaining-=n;}
  for(const p of debtAllocate(rows,remaining,strategy)){rows.find(a=>a.id===p.id).balance-=p.cents;}
  const balance=sum(rows,'balance');
  if(m%3===0||balance===0)milestones.push({month:m,balance});
  if(balance===0)return {months:m,interest,milestones};
 }
 return null;
}
function clearDebt(){
 debts=[];debtReady=false;
 for(const id of ['debt-summary','debt-accounts','debt-plan-result','debt-history'])byId(id).replaceChildren();
 byId('debt-reserve').value='';byId('debt-other').value='0';byId('debt-fixed').value='0';
 byId('debt-strategy').value='avalanche';byId('debt-mode').value='balanced';
 byId('debt-checklist').checked=true;msg('debt-error','');
}
function debtWrite(){return debtReady&&editAllowed()&&!prefs.privacy;}
function debtControls(disabled){
 for(const n of document.querySelectorAll('#panel-debt .debt-write'))n.disabled=disabled||!debtReady||prefs.privacy;
}
function debtAccountEditor(a){
 if(!debtWrite())return;
 const hasHistory=!!a&&(debtEvents(a).length>0||Object.keys(debtStatements(a)).length>0);
 const fields=[f('name','Account nickname','text',a?.name||''),f('kind','Account type','select',a?.kind||'Credit card',{options:['Credit card','Line of credit']}),f('person','Person','select',a?.person||'Shared',{options:['Shared','Alen','Feba']}),f('apr','Annual interest rate (%)','number',a?.apr??'',{min:0,max:100,step:.01})];
 if(!hasHistory)fields.push(moneyField('opening','Outstanding balance at start (CAD)',a?.open_cents,true),f('start','Balance as of date','date',a?.open_date||selectedDate()));
 editor(a?'Edit debt account':'Add debt account',fields,d=>{
  if(!debtWrite())return;
  const rate=Number(d.apr),row={name:clean(d.name),kind:d.kind,person:d.person,apr:rate};
  if(!row.name||!Number.isFinite(rate)||rate<0||rate>100){msg('extra-error','Enter a nickname and valid annual interest rate.');return;}
  if(!hasHistory){row.open_cents=cents(d.opening);row.open_date=d.start;if(!Number.isSafeInteger(row.open_cents)||row.open_cents<0||!d.start){msg('extra-error','Enter a valid starting balance and date.');return;}}
  if(!a){row.events=[];row.statements={};}
  return saveRow(DEBT_TABLE,row,a);
 });
}
function debtStatementEditor(a,key=monthKey(selectedMonth)){
 if(!debtWrite())return;
 const s=debtStatements(a)[key],first=key+'-01';
 if(first< a.open_date.slice(0,7)+'-01')return;
 editor('Statement · '+a.name,[
  f('minimum','Statement minimum due (CAD)','number',s?Number(s.minimum_cents)/100:'',{min:0,max:999999999.99,step:.01}),
  f('due','Minimum payment due date','date',s?.due||'',{min:first,max:dateOn(key,31)}),
  moneyField('extra','Optional extra plan (CAD)',s?.extra_cents,true),
  f('extra_date','Optional extra planned date','date',s?.extra_date||'',{min:first,max:dateOn(key,31),required:false}),
 ],d=>{
  if(!debtWrite())return;
  const minimum=cents(d.minimum),extra=cents(d.extra);
  if(!Number.isSafeInteger(minimum)||!Number.isSafeInteger(extra)||minimum<0||extra<0||!d.due.startsWith(key+'-')||(d.extra_date&&!d.extra_date.startsWith(key+'-'))){msg('extra-error','Enter valid amounts and dates in the selected month.');return;}
  const statements={...debtStatements(a),[key]:{minimum_cents:minimum,due:d.due,extra_cents:extra,extra_date:d.extra_date||d.due,skip_extra:s?.skip_extra||false}};
  return saveRow(DEBT_TABLE,{statements},a);
 });
}
function debtSkip(a,key){
 const s=debtStatements(a)[key];if(!debtWrite()||!s)return;
 const statements={...debtStatements(a),[key]:{...s,skip_extra:!s.skip_extra}};
 return mutation(()=>api.from(DEBT_TABLE).update({statements}).eq('id',a.id).eq('revision',a.revision).select('id'),{errorId:'debt-error'});
}
function debtEventEditor(a,kind,event=null,prefill=0,key=monthKey(selectedMonth)){
 if(!debtWrite())return;
 const isPay=kind==='payment',isInterest=kind==='interest';
 const fields=[moneyField('amount',isPay?'Actual payment (CAD)':'Amount (CAD)',event?.cents||prefill),f('date','Actual date','date',event?.date||selectedDate(),{min:a.open_date}),f('description','Description','text',event?.description||(isPay?'Debt payment':isInterest?'Interest / fee':''))];
 if(isPay){
  const months=['Unassigned',...Object.keys(debtStatements(a)).sort()];
  fields.push(f('statement','Apply to statement','select',event?(event.statement||'Unassigned'):(months.includes(key)?key:'Unassigned'),{options:months}));
 } else if(!isInterest)fields.push(f('category','Spending category','select',event?.category||'General',{options:categories}));
 editor((event?'Edit ': 'Record ')+(isPay?'payment':isInterest?'interest / fee':'credit purchase')+' · '+a.name,fields,d=>{
  if(!debtWrite())return;
  const amount=cents(d.amount),description=clean(d.description);
  if(!Number.isSafeInteger(amount)||amount<=0||!description||d.date<a.open_date){msg('extra-error','Check amount, description and date.');return;}
  const next={id:event?.id||crypto.randomUUID(),kind,cents:amount,date:d.date,description,category:isPay?'':isInterest?'Debt interest':d.category,statement:isPay&&d.statement!=='Unassigned'?d.statement:null};
  const events=[...debtEvents(a).filter(e=>e.id!==event?.id),next];
  if(isPay&&debtBalance({...a,events},d.date)<0&&!confirm('This payment creates a credit balance on this account as of the payment date. Record it anyway if that matches your actual payment?'))return;
  return saveRow(DEBT_TABLE,{events},a);
 });
}
function debtRemoveEvent(a,e){
 if(!debtWrite()||!confirm('Delete this debt record for both family members? Balances will be recalculated.'))return;
 return mutation(()=>api.from(DEBT_TABLE).update({events:debtEvents(a).filter(x=>x.id!==e.id)}).eq('id',a.id).eq('revision',a.revision).select('id'),{errorId:'debt-error'});
}
function debtDeleteAccount(a){
 if(!debtWrite())return;
 if(debtEvents(a).length||Object.keys(debtStatements(a)).length){msg('debt-error','Accounts with history cannot be deleted. Keep the history; remove incorrect records first.');return;}
 return removeRow(DEBT_TABLE,a,'debt account');
}
function debtRemoveStatement(a,key){
 if(!debtWrite()||debtEvents(a).some(e=>e.statement===key)){msg('debt-error','Remove or reassign linked payments before deleting the statement.');return;}
 if(!confirm('Delete this statement plan for both family members?'))return;
 const statements={...debtStatements(a)};delete statements[key];
 return mutation(()=>api.from(DEBT_TABLE).update({statements}).eq('id',a.id).eq('revision',a.revision).select('id'),{errorId:'debt-error'});
}
function debtPlanInputs(){
 const reserve=byId('debt-reserve'),other=byId('debt-other'),fixed=byId('debt-fixed');
 return {reserve:reserve.value===''?null:cents(reserve.value),other:cents(other.value),fixed:cents(fixed.value),mode:byId('debt-mode').value,strategy:byId('debt-strategy').value,checklist:byId('debt-checklist').checked};
}
function renderDebtPlan(){
 const out=byId('debt-plan-result');out.replaceChildren();
 if(!debtReady||!v4Ready)return;
 const key=monthKey(selectedMonth),now=dateToday(),end=dateOn(key,31),current=now.slice(0,7);
 if(!debts.length){empty(out,'Add debt accounts to calculate a repayment plan.');return;}
 const p=debtPlanInputs(),dateCutoff=now<end?now:end;
 const active=debts.filter(a=>a.open_date<=end&&Math.max(debtBalance(a,end),debtBalance(a,dateCutoff))>0);
 const missing=active.filter(a=>!debtStatements(a)[key]);
 const minimums=debtMinimumsThrough(key),required=sum(minimums,'remaining');
 const pendingBills=sum(scheduledBills().filter(r=>!billPayment(r)));
 const plannedLimits=sum(monthLimits().map(r=>({cents:Math.max(0,Number(r.limit_cents)-limitActual(monthEntries().filter(e=>e.date<=dateCutoff),r.category))})));
 const babyPlanned=p.checklist?Math.max(0,sum(v4.checklist.filter(x=>!x.purchased),'estimate_cents')-(monthLimits().some(r=>r.category==='Baby expenses')?Math.max(0,Number(monthLimits().find(r=>r.category==='Baby expenses').limit_cents)-limitActual(monthEntries().filter(e=>e.date<=dateCutoff),'Baby expenses')):0)):0;
 const expected=sum(scheduledIncome().filter(r=>!billPayment(r)));
 const cash=debtActualCash(dateCutoff);
 // Already-recorded future outflows are not cash spent today, but still need funding.
 const futureOutflows=sum(entries.filter(e=>e.type!=='salary'&&e.date>dateCutoff&&e.date<=end))+sum(v4.savings.filter(e=>e.cents>0&&e.date>dateCutoff&&e.date<=end))+debtCashPayments(e=>e.date>dateCutoff&&e.date<=end);
 const plannedOther=(Number.isSafeInteger(p.other)&&p.other>=0)?p.other:0;
 const box=el('div',null,'limit-summary');
 for(const [label,value] of [['Recorded cash through '+formatDate(dateCutoff),cash],['Expected income (not available yet)',expected],['Unpaid scheduled bills',pendingBills],['Future-dated recorded outflows',futureOutflows],['Remaining budget limits',plannedLimits],['Additional baby checklist reserve',babyPlanned],['Unpaid statement minimums, including earlier months',required],['Other planned spending / savings',plannedOther]]){
  const line=el('div',null,'donut-row');line.append(el('span',label),el('strong',formatMoney(value)));box.append(line);
 }out.append(box);
 if(key!==current){empty(out,'Select the current month for an extra-payment recommendation. Future income is displayed for planning only.');return;}
 if(!limitsReady||missing.length||!navigator.onLine){empty(out,!limitsReady?'Budget limits must sync before planning.':missing.length?'Enter this month’s statement minimum (including zero if applicable) for: '+missing.map(a=>a.name).join(', '):'Reconnect and sync before planning.');return;}
 if(p.reserve===null||!Number.isSafeInteger(p.reserve)||p.reserve<0||!Number.isSafeInteger(p.other)||p.other<0||!Number.isSafeInteger(p.fixed)||p.fixed<0){empty(out,'Enter your cash reserve and valid planning amounts.');return;}
 const headroom=cash-pendingBills-futureOutflows-plannedLimits-babyPlanned-required-p.other-p.reserve;
 const maxExtra=Math.max(0,headroom);
 const extra=p.mode==='minimum'?0:p.mode==='fixed'?Math.min(maxExtra,p.fixed):p.mode==='aggressive'?maxExtra:Math.floor(maxExtra/2);
 const candidates=active.map(a=>({id:a.id,name:a.name,apr:Number(a.apr),balance:Math.max(0,debtBalance(a,now)-sum(minimums.filter(d=>d.account.id===a.id),'remaining'))}));
 const skipped=new Set(active.filter(a=>debtStatements(a)[key]?.skip_extra).map(a=>a.id));
 const allocation=debtAllocate(candidates,extra,p.strategy,skipped),total=sum(allocation);
 const result=el('div',null,'limit-summary');const status=el('p',headroom<0?'Planned cash / reserve shortfall: '+formatMoney(-headroom):'Within your planned reserve','limit-alert');status.dataset.state=headroom<0?'over':'ok';
 result.append(el('p','Suggested additional payment','note'),el('strong',formatMoney(total)),status,el('p','Unpaid minimums + suggested extra: '+formatMoney(required+total),'note'),el('p','Expected month-end cash after planned amounts: '+formatMoney(cash+expected-pendingBills-futureOutflows-plannedLimits-babyPlanned-required-p.other-total),'note'));
 for(const a of allocation){const line=el('div',null,'item');line.append(el('strong',a.name+' · '+formatMoney(a.cents)),button('Record actual extra payment',()=>debtEventEditor(debts.find(d=>d.id===a.id),'payment',null,a.cents),'secondary write debt-write'));result.append(line);}
 out.append(result);debtControls(!editAllowed());
 if(headroom<0)empty(out,'No optional extra recommended. Review bills, minimums and your reserve before recording a payment.');
 const forecast=debtProjection(active.map(a=>({id:a.id,name:a.name,apr:Number(a.apr),balance:Math.max(0,debtBalance(a,now)),minimum:Number(debtStatements(a)[key].minimum_cents)})),total,p.strategy);
 if(forecast&&forecast.months){const payoff=new Date(selectedMonth);payoff.setMonth(payoff.getMonth()+forecast.months);const panel=el('div',null,'limit-summary');panel.append(el('p','Illustrative debt-free month','note'),el('strong',monthLabel.format(payoff)),el('p','Estimated future interest: '+formatMoney(forecast.interest),'note'),el('p','Assumes the entered minimums and suggested extra are paid every month, APR stays unchanged, interest is estimated monthly and there are no new charges or fees. Actual statements differ.','note'));const trend=el('div');for(const x of forecast.milestones.filter((x,i,ar)=>i===0||i===ar.length-1||i%Math.max(1,Math.ceil(ar.length/6))===0)){const line=el('div',null,'barline');line.append(el('span',x.month?'Month '+x.month:'Now'),el('strong',formatMoney(x.balance)));progress(line,x.balance,forecast.milestones[0].balance);trend.append(line);}panel.append(trend);out.append(panel);}
 else if(active.length)empty(out,'No reliable payoff estimate within 50 years at this payment level.');
}
function renderDebt(){
 const summary=byId('debt-summary'),accounts=byId('debt-accounts'),history=byId('debt-history');
 summary.replaceChildren();accounts.replaceChildren();history.replaceChildren();
 if(!debtReady){empty(summary,'Debt data unavailable. Sync after the database upgrade.');return;}
 const key=monthKey(selectedMonth),end=dateOn(key,31);
 const present=debts.filter(a=>a.open_date<=end);
 const netOpening=sum(present,'open_cents'),outstanding=present.reduce((n,a)=>n+Math.max(0,debtBalance(a,end)),0);
 const reduction=netOpening-outstanding,paid=debtCashPayments(e=>e.date.startsWith(key+'-')),interest=present.reduce((n,a)=>n+sum(debtEvents(a).filter(e=>e.kind==='interest'&&e.date.startsWith(key+'-'))),0);
 const card=el('div',null,'debt-hero');card.append(el('p','Outstanding debt · end of selected month','note'),el('strong',formatMoney(outstanding)),el('p','Net reduction from opening: '+formatMoney(reduction)),el('p','Payments recorded: '+formatMoney(paid)+' · Interest / fees recorded: '+formatMoney(interest),'note'));
 if(netOpening>0)progress(card,Math.max(0,reduction),netOpening);
 summary.append(card);
 if(!present.length)empty(accounts,'Add a credit card or line of credit using its outstanding balance and annual interest rate.');
 for(const a of present){
  const balance=debtBalance(a,end),d=debtDue(a,key),n=el('div',null,'debt-account');
  const head=el('div',null,'item-head');head.append(el('strong',a.name),el('span',Number(a.apr).toFixed(2)+'% APR','debt-rate'));n.append(head,el('p',a.kind+' · '+displayPerson(a.person),'note'),el('h2',formatMoney(balance)+(balance<0?' credit balance':'')));
  if(d){
   const state=el('p','Minimum: '+formatMoney(d.minimum_cents)+' · Due '+formatDate(d.due)+' · '+(d.remaining?formatMoney(d.remaining)+' remaining':'Paid / no minimum'),'limit-alert');state.dataset.state=d.remaining?(d.due<dateToday()?'over':'near'):'ok';n.append(state);
   if(d.logged!==d.paid)n.append(el('p','Future-dated recorded payments do not count toward the minimum until their date.','note'));
   n.append(el('p',d.skip_extra?'Optional extras skipped this month':'Optional extra plan: '+formatMoney(d.extra_cents)+' · '+formatDate(d.extra_date),'note'));
  }else n.append(el('p','No statement minimum entered for this month.','note'));
  n.append(wrap(button('Record payment',()=>debtEventEditor(a,'payment',null,d?.remaining||0),'primary write debt-write'),button('Credit purchase',()=>debtEventEditor(a,'purchase'),'secondary write debt-write'),button('Interest / fee',()=>debtEventEditor(a,'interest'),'secondary write debt-write')));
  n.append(wrap(button(d?'Edit statement':'Set statement',()=>debtStatementEditor(a),'secondary write debt-write'),...(d?[button(d.skip_extra?'Resume extra':'Skip extra',()=>debtSkip(a,key),'secondary write debt-write'),button('Remove statement',()=>debtRemoveStatement(a,key),'secondary write debt-write')]:[]),button('Edit account',()=>debtAccountEditor(a),'secondary write debt-write'),...(!debtEvents(a).length&&!Object.keys(debtStatements(a)).length?[button('Delete account',()=>debtDeleteAccount(a),'secondary write debt-write')]:[])));
  accounts.append(n);
 }
 const events=present.flatMap(a=>debtEvents(a).filter(e=>e.date.startsWith(key+'-')).map(e=>({a,e}))).sort((x,y)=>y.e.date.localeCompare(x.e.date));
 for(const {a,e} of events)item(history,e.description,a.name+' · '+formatDate(e.date)+' · '+(e.kind==='payment'?'Payment −':e.kind==='interest'?'Interest / fee +':'Credit purchase +')+formatMoney(e.cents),button('Edit',()=>debtEventEditor(a,e.kind,e),'secondary write debt-write'),button('Delete',()=>debtRemoveEvent(a,e),'secondary write debt-write'));
 if(!events.length)empty(history,'No debt records for this month.');
 renderDebtPlan();
}
function appendDebtReport(p){
 if(!debts.length)return;
 const key=monthKey(selectedMonth),end=dateOn(key,31);p.append(el('h2','Debt accounts'));
 for(const a of debts.filter(a=>a.open_date<=end)){const d=debtDue(a,key);p.append(el('p',a.name+' · Closing balance '+formatMoney(debtBalance(a,end))+(d?' · Minimum remaining '+formatMoney(d.remaining):'')));for(const e of debtEvents(a).filter(e=>e.date.startsWith(key+'-')))p.append(el('p',formatDate(e.date)+' · '+e.description+' · '+e.kind+' · '+formatMoney(e.cents)));}
}
function initDebt(){
 byId('new-debt').onclick=()=>debtAccountEditor();
 for(const id of ['debt-reserve','debt-other','debt-fixed','debt-mode','debt-strategy','debt-checklist'])byId(id).addEventListener('change',renderDebtPlan);
}

'use strict';
// Debt ledger: one revision-protected row per account. Purchases are spending,
// payments are cash transfers, and opening liabilities are not new spending.
const DEBT_TABLE='family_debts';
let debts=[],debtReady=false;
let debtOwner='Combined',debtView='overview',debtSelected=null;
const debtOpenState={breakdown:false,forecast:false,accountSettings:false,accountHistory:false,summary:false};
function debtScoped(present,owner=debtOwner){return owner==='Combined'?present:present.filter(a=>a.person===owner);}
function debtDisclosure(label,key,child){
 const details=el('details',null,'debt-disclosure');details.open=!!debtOpenState[key];
 details.append(el('summary',label),child);
 details.addEventListener('toggle',()=>{debtOpenState[key]=details.open;});
 return details;
}
function debtNavigate(view,id=null){
 debtView=view;debtSelected=id;
 debtOpenState.accountSettings=false;debtOpenState.accountHistory=false;
 renderDebt();
 byId('panel-debt').scrollIntoView({block:'start',behavior:'auto'});
}
function debtViewVisibility(){
 for(const name of ['overview','account','planner'])byId('debt-'+name+'-view').hidden=debtView!==name;
}
function debtLine(label,value){const n=el('div',null,'debt-detail-line');n.append(el('span',label),el('strong',value));return n;}
function debtKpi(label,value){const n=el('div',null,'debt-kpi');n.append(el('span',label,'muted'),el('strong',value));return n;}
function debtKpis(...items){const n=el('div',null,'debt-kpis');n.append(...items);return n;}
function debtAppendHistory(parent,rows,key){
 const events=rows.flatMap(a=>debtEvents(a).filter(e=>e.date.startsWith(key+'-')).map(e=>({a,e}))).sort((x,y)=>y.e.date.localeCompare(x.e.date));
 for(const {a,e} of events)item(parent,e.description,a.name+' · '+formatDate(e.date)+' · '+(e.kind==='payment'?'Payment −':e.kind==='interest'?'Interest / fee +':'Credit purchase +')+formatMoney(e.cents)+(e.kind==='payment'&&e.paid_from?' · From '+e.paid_from:''),button('Edit',()=>debtEventEditor(a,e.kind,e),'secondary write debt-write'),button('Delete',()=>debtRemoveEvent(a,e),'secondary write debt-write'));
 if(!events.length)empty(parent,'No debt records for this month.');
}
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
function debtPaymentEntries(){return debts.flatMap(a=>debtEvents(a).filter(e=>e.kind==='payment').map(e=>({id:e.id,type:'debt-payment',person:a.person,date:e.date,cents:Number(e.cents),category:'Debt payment',description:e.description+' · '+a.name+(e.paid_from?' · From '+e.paid_from:''),debtAccount:a.id,debtEvent:e.id})));}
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
 debts=[];debtReady=false;debtOwner='Combined';debtView='overview';debtSelected=null;
 for(const k of Object.keys(debtOpenState))debtOpenState[k]=false;
 debtViewVisibility();
 byId('debt-planner-settings').open=false;
 for(const id of ['debt-summary','debt-accounts','debt-plan-result','debt-history','debt-account-detail'])byId(id).replaceChildren();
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
 const fields=[f('name','Debt name','text',a?.name||''),f('person','Owner','select',a?.person||(debtOwner==='Combined'?'Shared':debtOwner),{options:['Shared','Alen','Feba'],joint:true}),f('kind','Debt type','select',a?.kind||'Credit card',{options:['Credit card','Line of credit']})];
 if(!hasHistory)fields.push(moneyField('opening','Outstanding balance (CAD)',a?.open_cents,true));
 if(!a)fields.push(f('minimum','Next statement minimum (CAD)','number','',{min:0,max:999999999.99,step:.01,required:false,help:'Enter the amount on your statement, or leave both statement fields blank.'}),f('due','Payment due date','date','',{required:false}));
 if(!hasHistory)fields.push(f('start','Balance as of date','date',a?.open_date||selectedDate(),{advanced:true,help:'Use the date of the balance before recording new activity.'}));
 fields.push(f('apr','Annual interest rate (%)','number',a?.apr??'',{min:0,max:100,step:.01,required:false,advanced:true,help:'Optional for tracking; blank uses 0% for payoff estimates. Enter the real APR before using the plan.'}));
 editor(a?'Edit debt':'Add debt',fields,d=>{
  if(!debtWrite())return;
  const rate=Number(d.apr),row={name:clean(d.name),kind:d.kind,person:d.person,apr:rate};
  if(!row.name||row.name.length>120||!Number.isFinite(rate)||rate<0||rate>100){msg('extra-error','Enter a debt name and valid annual interest rate.');return;}
  if(!hasHistory){row.open_cents=cents(d.opening);row.open_date=d.start;if(d.opening===''||!Number.isSafeInteger(row.open_cents)||row.open_cents<0||row.open_cents>99999999999||!validDebtDate(d.start)){msg('extra-error','Enter a valid balance and balance date.');return;}}
  if(!a){
   row.events=[];row.statements={};
   if(d.minimum!==''||d.due){
    const change=debtStatementChange(row,monthKey(selectedMonth),{minimum:d.minimum,due:d.due,extra:'0',extra_date:''});
    if(change.error){msg('extra-error','Enter both the next statement minimum and its due date, or leave both blank.');return;}
    Object.assign(row,change.row);
   }
  }
  return saveRow(DEBT_TABLE,row,a);
 });
}
// Keep statement keys equal to the due month (the calendar, planner and database
// already rely on this). The month being viewed is only the editor's starting point.
function validDebtDate(date){
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<'0001-01-01')return false;
 const parsed=new Date(date+'T00:00:00Z');
 return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===date;
}
function debtStatementChange(a,key,d){
 const previous=debtStatements(a),s=previous[key],minimum=cents(d.minimum),extra=cents(d.extra);
 if(d.minimum===''||!Number.isSafeInteger(minimum)||!Number.isSafeInteger(extra)||minimum<0||extra<0||minimum>99999999999||extra>99999999999||
  !validDebtDate(d.due)||d.due.slice(0,7)<a.open_date.slice(0,7))return {error:'Enter valid amounts and a due date in or after the account opening month.'};
 const target=d.due.slice(0,7);
 const extraDate=extra>0?(d.extra_date||d.due):d.due;
 if(!validDebtDate(extraDate)||extraDate.slice(0,7)!==target)return {error:'Choose an optional extra date in the same month as the minimum due date, or leave it blank to use the due date.'};
 if(target!==key&&previous[target])return {error:'A statement already exists for '+target+'. Open that month to edit it; neither statement was changed.'};
 const statements={...previous,[target]:{minimum_cents:minimum,due:d.due,extra_cents:extra,extra_date:extraDate,skip_extra:s?.skip_extra||false}};
 const moved=!!s&&target!==key;
 const row={statements};
 let linked=0;
 if(moved){
  delete statements[key];
  // Move links atomically with the statement, but do not change any actual payment dates or amounts.
  const events=debtEvents(a).map(e=>{
   if(e.kind!=='payment'||e.statement!==key)return e;
   linked++;return {...e,statement:target};
  });
  if(linked)row.events=events;
 }
 return {target,row,moved,linked};
}
function debtStatementEditor(a,key=monthKey(selectedMonth)){
 if(!debtWrite())return;
 const s=debtStatements(a)[key],first=a.open_date.slice(0,7)+'-01';
 editor('Minimum payment · '+a.name,[
  f('minimum','Minimum payment (CAD)','number',s?Number(s.minimum_cents)/100:'',{min:0,max:999999999.99,step:.01}),
  f('due','Due date','date',s?.due||'',{min:first}),
  {...moneyField('extra','Optional extra plan (CAD)',s?.extra_cents,true),advanced:true},
  f('extra_date','Optional extra date (same due month)','date',s?.extra_cents?s.extra_date:'',{min:first,required:false,advanced:true}),
 ],async d=>{
  if(!debtWrite())return;
  const change=debtStatementChange(a,key,d);
  if(change.error){msg('extra-error',change.error);return;}
  if(change.moved&&!confirm('Move this statement to '+change.target+'?'+(change.linked?' '+change.linked+' linked payment(s) will follow; actual dates and amounts stay unchanged.':'')+' This updates the shared plan.'))return;
  const token=epoch;
  const ok=await saveRow(DEBT_TABLE,change.row,a);
  if(ok&&token===epoch&&user&&change.target!==monthKey(selectedMonth)){
   const [y,m]=change.target.split('-').map(Number);
   selectedMonth.setFullYear(y,m-1,1);render();controls();
  }
 });
}
function debtSkip(a,key){
 const s=debtStatements(a)[key];if(!debtWrite()||!s)return;
 const statements={...debtStatements(a),[key]:{...s,skip_extra:!s.skip_extra}};
 return mutation(()=>api.from(DEBT_TABLE).update({statements}).eq('id',a.id).eq('revision',a.revision).select('id'),{errorId:'debt-error'});
}
// Keep the statement month explicit in the payment form. The date-based fallback
// only applies if the user chooses Automatic, and never creates a new statement.
function debtPaymentStatement(a,date,choice){
 const statements=debtStatements(a);
 if(choice==='Unassigned')return null;
 if(choice&&choice!=='Automatic')return statements[choice]?choice:null;
 const month=date.slice(0,7);
 return statements[month]?month:null;
}
function debtEventEditor(a,kind,event=null,prefill=0,key=monthKey(selectedMonth)){
 if(!debtWrite())return;
 const isPay=kind==='payment',isInterest=kind==='interest';
 const fields=[moneyField('amount',isPay?'Payment amount (CAD)':'Amount (CAD)',event?.cents||prefill),f('date',isPay?'Payment date':'Date','date',event?.date||(isPay?dateToday():selectedDate()),{min:a.open_date})];
 if(isPay){
  const months=['Automatic','Unassigned',...Object.keys(debtStatements(a)).sort()];
  const statement=event?(event.statement||'Unassigned'):(months.includes(key)?key:'Automatic');
  fields[0].help=statement==='Automatic'?'Applied to a statement in the payment date’s month, if one exists.':statement==='Unassigned'?'Reduces the balance only; no statement is selected.':'Default: '+statement+' statement (change in Advanced options).';
  fields.push(f('paid_from','Paid from (optional)','text',event?.paid_from||'',{required:false,placeholder:'e.g. Chequing',help:'Account nickname only. Payment reduces household cash; do not enter account numbers.'}));
  fields.push(f('statement','Apply to statement','select',statement,{options:months,advanced:true}),f('description','Payment note','text',event?.description||'Debt payment',{required:false,advanced:true}));
 } else {
  fields.push(f('description','Description','text',event?.description||(isInterest?'Interest / fee':'')));
  if(!isInterest)fields.push(f('category','Spending category','select',event?.category||'General',{options:categories}));
 }
 editor((event?'Edit ': 'Record ')+(isPay?'payment':isInterest?'interest / fee':'credit purchase')+' · '+a.name,fields,d=>{
  if(!debtWrite())return;
  const amount=cents(d.amount),description=clean(d.description|| (isPay?'Debt payment':''));
  if(!Number.isSafeInteger(amount)||amount<=0||amount>99999999999||!description||description.length>120||!validDebtDate(d.date)||d.date<a.open_date){msg('extra-error','Check amount, description and date.');return;}
  const statement=isPay?debtPaymentStatement(a,d.date,d.statement):null;
  const next={...event,id:event?.id||crypto.randomUUID(),kind,cents:amount,date:d.date,description,category:isPay?'':isInterest?'Debt interest':d.category,statement};
  if(isPay){const source=clean(d.paid_from||'');if(source.length>120){msg('extra-error','Use an account nickname up to 120 characters.');return;}if(source)next.paid_from=source;else delete next.paid_from;}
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
 byId('debt-fixed-field').hidden=byId('debt-mode').value!=='fixed';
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
 }
 const breakdown=debtDisclosure('Cash flow breakdown', 'breakdown',box);
 const priority=el('div',null,'debt-detail-card');priority.append(el('h3','Extra payment priority'));
 const ranked=[...active].sort((a,b)=>p.strategy==='snowball'?debtBalance(a,dateCutoff)-debtBalance(b,dateCutoff)||Number(b.apr)-Number(a.apr):Number(b.apr)-Number(a.apr)||debtBalance(a,dateCutoff)-debtBalance(b,dateCutoff));
 for(const account of ranked)priority.append(debtLine(account.name,Number(account.apr).toFixed(2)+'% APR'+(debtStatements(account)[key]?.skip_extra?' · skipped':'')));
 if(!ranked.length)empty(priority,'No outstanding debts in this month.');
 priority.append(el('p','Priority applies only to optional extras after required minimums.','note'));
 const unavailable=(message,preferences=false)=>{
  const card=el('div',null,'debt-hero');
  card.append(el('p','Extra-payment recommendation','note'),el('strong','Not available'),debtKpis(debtKpi('Known unpaid minimums',formatMoney(required)),debtKpi('Recorded cash',formatMoney(cash))),el('p',message,'note'));
  if(missing.length)card.append(el('p','Statement minimums not entered: '+missing.map(a=>a.name).join(', '),'note'));
  if(preferences)card.append(button('Set repayment preferences',()=>{byId('debt-planner-settings').open=true;byId('debt-planner-settings').scrollIntoView({block:'nearest'});},'secondary'));
  out.append(card,priority,breakdown);
 };
 if(key!==current){unavailable('Select the current month for an extra-payment recommendation. Future income is displayed for planning only.');return;}
 if(!limitsReady||missing.length||!navigator.onLine){unavailable(!limitsReady?'Budget limits must sync before planning.':missing.length?'Enter this month’s statement minimum (including zero if applicable) for: '+missing.map(a=>a.name).join(', '):'Reconnect and sync before planning.');return;}
 if(p.reserve===null||!Number.isSafeInteger(p.reserve)||p.reserve<0||!Number.isSafeInteger(p.other)||p.other<0||!Number.isSafeInteger(p.fixed)||p.fixed<0){unavailable('Enter your cash reserve and valid planning amounts.',true);return;}
 const headroom=cash-pendingBills-futureOutflows-plannedLimits-babyPlanned-required-p.other-p.reserve;
 const maxExtra=Math.max(0,headroom);
 const extra=p.mode==='minimum'?0:p.mode==='fixed'?Math.min(maxExtra,p.fixed):p.mode==='aggressive'?maxExtra:Math.floor(maxExtra/2);
 const candidates=active.map(a=>({id:a.id,name:a.name,apr:Number(a.apr),balance:Math.max(0,debtBalance(a,now)-sum(minimums.filter(d=>d.account.id===a.id),'remaining'))}));
 const skipped=new Set(active.filter(a=>debtStatements(a)[key]?.skip_extra).map(a=>a.id));
 const allocation=debtAllocate(candidates,extra,p.strategy,skipped),total=sum(allocation);
 const result=el('div',null,'limit-summary');const status=el('p',headroom<0?'Planned cash / reserve shortfall: '+formatMoney(-headroom):'Within your planned reserve','limit-alert');status.dataset.state=headroom<0?'over':'ok';
 result.append(el('p','Suggested additional payment','note'),el('strong',formatMoney(total)),status,el('p','Total suggested payment this month: '+formatMoney(required+total),'note'),el('p','Expected month-end cash after planned amounts: '+formatMoney(cash+expected-pendingBills-futureOutflows-plannedLimits-babyPlanned-required-p.other-total),'note'));
 for(const a of allocation){const line=el('div',null,'item');line.append(el('strong',a.name+' · '+formatMoney(a.cents)),button('Record actual extra payment',()=>debtEventEditor(debts.find(d=>d.id===a.id),'payment',null,a.cents),'secondary write debt-write'));result.append(line);}
 out.append(result,priority,breakdown);debtControls(!editAllowed());
 if(headroom<0)empty(out,'No optional extra recommended. Review bills, minimums and your reserve before recording a payment.');
 const forecast=debtProjection(active.map(a=>({id:a.id,name:a.name,apr:Number(a.apr),balance:Math.max(0,debtBalance(a,now)),minimum:Number(debtStatements(a)[key].minimum_cents)})),total,p.strategy);
 if(forecast&&forecast.months){const payoff=new Date(selectedMonth);payoff.setMonth(payoff.getMonth()+forecast.months);const panel=el('div',null,'limit-summary');panel.append(el('p','Illustrative debt-free month','note'),el('strong',monthLabel.format(payoff)),el('p','Estimated future interest: '+formatMoney(forecast.interest),'note'),el('p','Assumes the entered minimums and suggested extra are paid every month, entered APR stays unchanged (blank APR uses 0%), interest is estimated monthly and there are no new charges or fees. Actual statements differ.','note'));const trend=el('div');for(const x of forecast.milestones.filter((x,i,ar)=>i===0||i===ar.length-1||i%Math.max(1,Math.ceil(ar.length/6))===0)){const line=el('div',null,'barline');line.append(el('span',x.month?'Month '+x.month:'Now'),el('strong',formatMoney(x.balance)));progress(line,x.balance,forecast.milestones[0].balance);trend.append(line);}panel.append(trend);out.append(debtDisclosure('Payoff projection','forecast',panel));}
 else if(active.length)empty(out,'No reliable payoff estimate within 50 years at this payment level.');
}
// The current month's balance is actual through today; other months retain the
// existing month-end ledger view. Never count future-dated payments as paid today.
function debtDisplayCutoff(key){const end=dateOn(key,31),now=dateToday();return key===now.slice(0,7)?now:end;}
function debtDisplayDue(a,key){
 const current=debtDue(a,key);
 const unpaid=Object.keys(debtStatements(a)).sort().filter(k=>k<=key).map(k=>debtDue(a,k)).find(d=>d.remaining>0);
 return unpaid||current||Object.keys(debtStatements(a)).sort().filter(k=>k>key).map(k=>debtDue(a,k)).find(d=>d.remaining>0)||null;
}
function debtPaymentTotal(a,key){return sum(debtEvents(a).filter(e=>e.kind==='payment'&&e.date.startsWith(key+'-')&&e.date<=dateToday()));}
function debtStatusLabel(d){return !d?'Minimum not set':d.remaining===0?'Minimum met':d.due<dateToday()?'Overdue':'Upcoming';}
function debtStatusNode(d){const n=el('span',debtStatusLabel(d),'debt-status');n.dataset.state=d?debtStatus(d):'Unknown';return n;}
function renderDebt(){
 const summary=byId('debt-summary'),accounts=byId('debt-accounts'),history=byId('debt-history'),detail=byId('debt-account-detail');
 for(const node of [summary,accounts,history,detail])node.replaceChildren();
 if(!debtReady){debtView='overview';debtSelected=null;debtViewVisibility();empty(summary,'Debt data unavailable. Sync after the database upgrade.');byId('debt-open-planner').disabled=true;byId('debt-plan-result').replaceChildren();return;}
 byId('debt-open-planner').disabled=false;
 const key=monthKey(selectedMonth),end=dateOn(key,31),cutoff=debtDisplayCutoff(key),present=debts.filter(a=>a.open_date<=end);
 const selected=present.find(a=>a.id===debtSelected);
 if(debtView==='account'&&!selected){debtView='overview';debtSelected=null;}
 debtViewVisibility();
 for(const b of document.querySelectorAll('[data-debt-owner]')){
  b.setAttribute('aria-pressed',String(b.dataset.debtOwner===debtOwner));
  b.textContent=b.dataset.debtOwner==='Combined'?'Family':displayPerson(b.dataset.debtOwner);
 }
 const scoped=debtScoped(present),outstanding=scoped.reduce((n,a)=>n+Math.max(0,debtBalance(a,cutoff)),0);
 const paid=scoped.reduce((n,a)=>n+debtPaymentTotal(a,key),0);
 const knownMinimum=sum(debtMinimumsThrough(key).filter(d=>scoped.some(a=>a.id===d.account.id)),'remaining');
 const missing=scoped.filter(a=>debtBalance(a,cutoff)>0&&!debtStatements(a)[key]);
 const card=el('div',null,'debt-hero');
 card.append(el('p',(debtOwner==='Combined'?'Family':displayPerson(debtOwner))+' outstanding debt','note'),el('strong',formatMoney(outstanding)),el('p','Recorded balance through '+formatDate(cutoff),'note'),debtKpis(debtKpi('Minimums still due',formatMoney(knownMinimum)),debtKpi('Paid this month',formatMoney(paid))));
 card.append(el('p','Includes known minimums due this month or earlier.'+(missing.length?' No minimum recorded this month for '+missing.length+' debt(s).':''),'note'));
 summary.append(card);
 if(!scoped.length)empty(accounts,debtOwner==='Combined'?'Add a credit card or line of credit.':'No debts for '+displayPerson(debtOwner)+' in this month.');
 for(const a of scoped){
  const bal=debtBalance(a,cutoff),d=debtDisplayDue(a,key),row=el('article',null,'debt-simple-card');
  const head=el('div',null,'debt-simple-head'),icon=el('span',a.kind==='Line of credit'?'▤':'▱','debt-row-icon');icon.setAttribute('aria-hidden','true');
  const body=el('div',null,'debt-row-body');body.append(el('strong',a.name),el('small',(a.person==='Shared'?'Joint':displayPerson(a.person))+' · '+a.kind));
  const right=el('div',null,'debt-row-right');right.append(el('strong',formatMoney(bal)),el('small',bal<0?'Credit balance':'Outstanding'));
  head.append(icon,body,right);row.append(head);
  const meta=el('div',null,'debt-simple-meta');meta.append(el('span',d?'Due '+formatDate(d.due):'No statement entered'),debtStatusNode(d));row.append(meta);
  if(d){
   const m=el('div',null,'debt-simple-meta');m.append(el('span','Minimum remaining'),el('strong',formatMoney(d.remaining)));row.append(m);
   if(Number(d.minimum_cents)>0)progress(row,Math.min(d.paid,d.minimum_cents),d.minimum_cents);
  }
  if(!debtStatements(a)[key])row.append(button('Set '+key+' minimum',()=>debtStatementEditor(a,key),'secondary write debt-write'));
  const actions=el('div',null,'debt-simple-actions');
  actions.append(button('Record payment',()=>debtEventEditor(a,'payment',null,d?.remaining||0,d?.key||key),'primary write debt-write'),button('Details',()=>debtNavigate('account',a.id),'secondary'));
  row.append(actions);accounts.append(row);
 }
 debtAppendHistory(history,scoped,key);
 if(selected&&debtView==='account'){
  const a=selected,bal=debtBalance(a,cutoff),d=debtDisplayDue(a,key),statementKey=d?.key||key;
  const title=el('div',null,'debt-detail-title');title.append(el('h2',a.name),el('span',a.person==='Shared'?'Joint':displayPerson(a.person),'muted'));
  const hero=el('div',null,'debt-hero');hero.append(el('p',a.kind+' · Outstanding balance','note'),el('strong',formatMoney(bal)+(bal<0?' credit balance':'')),debtKpis(debtKpi('Minimum remaining',d?formatMoney(d.remaining):'Not set'),debtKpi('Due date',d?formatDate(d.due):'—')),debtStatusNode(d));
  if(d&&d.minimum_cents>0)progress(hero,Math.min(d.paid,d.minimum_cents),d.minimum_cents);
  const payments=el('div',null,'debt-detail-card');payments.append(el('h3','Payments'),debtLine('Paid this month',formatMoney(debtPaymentTotal(a,key))));
  const actions=el('div',null,'debt-detail-actions');actions.append(button('Record payment',()=>debtEventEditor(a,'payment',null,d?.remaining||0,statementKey),'primary write debt-write debt-wide'),button(debtStatements(a)[key]?'Edit this month’s minimum':'Set this month’s minimum',()=>debtStatementEditor(a,key),'secondary write debt-write debt-wide'));payments.append(actions);
  if(d?.logged!==d?.paid)payments.append(el('p','Future-dated payments do not count toward the minimum until their date.','note'));
  const historyDetail=el('div',null,'debt-detail-card');historyDetail.append(el('h3','Payment & activity history'));debtAppendHistory(historyDetail,[a],key);
  const settings=el('div');settings.append(debtLine('APR (entered)',Number(a.apr).toFixed(2)+'%'),debtLine('Balance at start',formatMoney(a.open_cents)),debtLine('Balance date',formatDate(a.open_date)));
  const settingsActions=el('div',null,'debt-detail-actions');
  settingsActions.append(button('Credit purchase',()=>debtEventEditor(a,'purchase'),'secondary write debt-write'),button('Interest / fee',()=>debtEventEditor(a,'interest'),'secondary write debt-write'),button('Edit debt',()=>debtAccountEditor(a),'secondary write debt-write debt-wide'));
  if(d){
   if(statementKey!==key)settingsActions.append(button('Edit '+statementKey+' statement',()=>debtStatementEditor(a,statementKey),'secondary write debt-write debt-wide'));
   settings.append(debtLine('Statement minimum',formatMoney(d.minimum_cents)),debtLine('Applied to statement',formatMoney(d.paid)),debtLine('Optional extra',d.skip_extra?'Skipped':formatMoney(d.extra_cents)));
   settingsActions.append(button(d.skip_extra?'Resume optional extra':'Skip optional extra',()=>debtSkip(a,statementKey),'secondary write debt-write debt-wide'),button('Remove statement',()=>debtRemoveStatement(a,statementKey),'secondary write debt-write debt-wide'));
  }
  if(!debtEvents(a).length&&!Object.keys(debtStatements(a)).length)settingsActions.append(button('Delete debt',()=>debtDeleteAccount(a),'secondary write debt-write debt-wide'));
  settings.append(settingsActions,el('p','To correct a recorded balance, edit the incorrect entry in its month’s history. Once history exists, the starting balance cannot be edited.','note'));
  detail.append(title,hero,payments,historyDetail,debtDisclosure('Manage debt & credit activity','accountSettings',settings));
 }
 renderDebtPlan();debtControls(!editAllowed());
}
function appendDebtReport(p){
 if(!debts.length)return;
 const key=monthKey(selectedMonth),end=dateOn(key,31);p.append(el('h2','Debt accounts'));
 for(const a of debts.filter(a=>a.open_date<=end)){const d=debtDue(a,key);p.append(el('p',a.name+' · Closing balance '+formatMoney(debtBalance(a,end))+(d?' · Minimum remaining '+formatMoney(d.remaining):'')));for(const e of debtEvents(a).filter(e=>e.date.startsWith(key+'-')))p.append(el('p',formatDate(e.date)+' · '+e.description+' · '+e.kind+' · '+formatMoney(e.cents)));}
}
function initDebt(){
 byId('new-debt').onclick=()=>debtAccountEditor();
 for(const b of document.querySelectorAll('[data-debt-owner]'))b.onclick=()=>{debtOwner=b.dataset.debtOwner;renderDebt();};
 byId('debt-open-planner').onclick=()=>debtNavigate('planner');
 for(const id of ['debt-account-back','debt-planner-back'])byId(id).onclick=()=>debtNavigate('overview');
 for(const id of ['debt-reserve','debt-other','debt-fixed','debt-mode','debt-strategy','debt-checklist'])byId(id).addEventListener('change',renderDebtPlan);
}

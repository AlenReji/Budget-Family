const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'), app=fs.readFileSync(path.join(root,'app.js'),'utf8'), debt=fs.readFileSync(path.join(root,'debt.js'),'utf8');
const ctx=vm.createContext({console,assert, Intl,Date, navigator:{onLine:true}});
const run=s=>vm.runInContext(s,ctx);
run(`
let entries=[],v4={savings:[],checklist:[]},selectedMonth=new Date(2027,0,1),v4Ready=true,limitsReady=true;
const monthKey=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
const dateToday=()=> '2027-01-20';
const selectedDate=()=>dateToday();
const dateOn=(key,d)=>key+'-'+String(Math.min(d,new Date(+key.slice(0,4),+key.slice(5),0).getDate())).padStart(2,'0');
const monthLabel=new Intl.DateTimeFormat('en-CA',{month:'long',year:'numeric'});
const sum=(rows,key='cents')=>rows.reduce((n,x)=>n+Number(x[key]||0),0);
const signed=x=>x.type==='salary'?Number(x.cents):-Number(x.cents);
const isBaby=x=>x.type!=='salary'&&(x.category||'').startsWith('Baby ·');
const monthSavings=()=>v4.savings.filter(x=>x.date.slice(0,7)===monthKey(selectedMonth));
const formatMoney=x=>'$'+(x/100).toFixed(2),formatDate=x=>x,displayPerson=x=>x;
const cents=x=>Math.round(Number(x)*100);
const monthLimits=()=>[],scheduledBills=()=>[],scheduledIncome=()=>[],billPayment=()=>false,limitActual=()=>0;
const elements={};
const el=(tag,text,cls)=>({tag,text,className:cls,children:[],dataset:{},style:{},addEventListener(){},setAttribute(){},scrollIntoView(){},append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x}});
const byId=id=>elements[id]??=(el('div'));
const empty=(n,t)=>n.append(el('p',t));
const button=(label,fn,cls)=>Object.assign(el('button',label,cls),{label,fn}),progress=()=>{};
const item=(parent,title,detail,...actions)=>parent.append(el('strong',title),el('p',detail),...actions);
const editAllowed=()=>true,prefs={privacy:false};
const document={querySelectorAll:()=>[]};
`);
run(debt);
run(app.slice(app.indexOf("const monthEntries="),app.indexOf("const monthSavings=")));
run(app.slice(app.indexOf("function stats("),app.indexOf("function renderV4(")));
run(`
debtReady=true;
entries=[{date:'2026-12-26',type:'salary',cents:10000},{date:'2027-01-01',type:'bill',cents:4000},{date:'2027-01-01',type:'expense',category:'Baby · Diapers',cents:2200}];
v4.savings=[{date:'2027-01-01',cents:2000}];
assert.equal(totalsForMonth().carry,10000);
assert.equal(totalsForMonth().available,1800);
assert.equal(totalsForMonth().baby,2200); // Original 5.5.5 regression
const cc={id:'card',name:'Card',kind:'Credit card',person:'Shared',apr:19.99,open_date:'2027-01-01',open_cents:100000,events:[],statements:{}};
debts=[cc];
assert.equal(totalsForMonth().available,1800); // Opening liability never changes cash
cc.events.push({id:'purchase',kind:'purchase',cents:5000,date:'2027-01-05',description:'Groceries',category:'Groceries'});
assert.equal(debtBalance(cc),105000);
assert.equal(totalsForMonth().expenses,5000);
assert.equal(totalsForMonth().creditCosts,5000);
assert.equal(totalsForMonth().available,1800); // Credit-financed purchase doesn't reduce cash
cc.events.push({id:'interest',kind:'interest',cents:1000,date:'2027-01-06',description:'Interest',category:'Debt interest'});
assert.equal(totalsForMonth().expenses,6000);
assert.equal(totalsForMonth().available,1800);
cc.statements['2027-01']={minimum_cents:2000,due:'2027-01-15',extra_cents:5000,extra_date:'2027-01-25',skip_extra:false};
cc.events.push({id:'pay',kind:'payment',cents:1500,date:'2027-01-10',description:'Payment',statement:'2027-01'});
assert.equal(debtBalance(cc),104500);
assert.equal(debtDue(cc,'2027-01').remaining,500);
assert.equal(debtStatus(debtDue(cc,'2027-01')),'Overdue');
assert.equal(totalsForMonth().available,300);
assert.equal(totalsForMonth().expenses,6000); // Repayment is not spending again
assert.equal(debtPaymentEntries().length,1);
assert.equal(financialEntries().length,5); // Excludes payment from spending aggregation
cc.events.push({id:'future',kind:'payment',cents:500,date:'2027-01-25',description:'Future payment',statement:'2027-01'});
assert.equal(debtDue(cc,'2027-01').remaining,500); // Future payment does not satisfy minimum today
assert.equal(debtActualCash('2027-01-20'),300);
cc.statements['2027-01'].skip_extra=true;
assert.equal(debtDue(cc,'2027-01').remaining,500); // Skipping extra never waives minimum
selectedMonth=new Date(2027,1,1);
assert.equal(totalsForMonth().carry,-200);
assert.equal(totalsForMonth().available,-200);
assert.equal(debtBalance(cc,'2026-12-31'),0);
assert.equal(debtBalance(cc,'2027-01-31'),104000);
cc.events=cc.events.filter(e=>e.id!=='pay'&&e.id!=='future');
assert.equal(totalsForMonth().carry,1800); // Reversal recalculates carry
assert.equal(debtBalance(cc),106000);
let choices=[{id:'high',name:'High APR',balance:30000,apr:20},{id:'small',name:'Small',balance:10000,apr:8}];
assert.equal(debtAllocate(choices,5000,'avalanche')[0].id,'high');
assert.equal(debtAllocate(choices,5000,'snowball')[0].id,'small');
assert.equal(debtAllocate(choices,5000,'avalanche',new Set(['high']))[0].id,'small');
assert.equal(sum(debtAllocate(choices,90000,'avalanche')),40000);
assert.equal(debtAllocate(choices,-100,'avalanche').length,0);
const zero=debtProjection([{id:'a',name:'A',balance:120000,apr:0,minimum:10000}],0,'avalanche');
assert.equal(zero.months,12);assert.equal(zero.interest,0);
assert.equal(debtProjection([{id:'a',balance:100000,apr:20,minimum:100}],0,'avalanche'),null);
const withInterest=debtProjection([{id:'a',name:'A',balance:120000,apr:12,minimum:10000}],0,'avalanche');
assert.ok(withInterest.months>12&&withInterest.interest>0);
selectedMonth=new Date(2027,0,1);entries=[{date:'2027-01-01',type:'salary',cents:100000}];v4.savings=[];
cc.events=[];cc.statements['2027-01'].minimum_cents=10000;cc.statements['2027-01'].skip_extra=false;
byId('debt-reserve').value='300';byId('debt-other').value='100';byId('debt-fixed').value='0';byId('debt-mode').value='balanced';byId('debt-strategy').value='avalanche';
const flatten=n=>[n.text,...(n.children||[]).flatMap(flatten)].join(' ');
renderDebtPlan();assert.ok(flatten(byId('debt-plan-result')).includes('$250.00'));
cc.statements['2027-01'].skip_extra=true;
renderDebtPlan();assert.ok(flatten(byId('debt-plan-result')).includes('Suggested additional payment $0.00'));
cc.statements={};renderDebtPlan();assert.ok(flatten(byId('debt-plan-result')).includes('Enter this month'));
cc.statements['2027-01']={minimum_cents:10000,due:'2027-01-25',extra_cents:0,extra_date:'2027-01-25',skip_extra:false};
entries.push({date:'2027-01-25',type:'bill',cents:60000});
renderDebtPlan();assert.ok(flatten(byId('debt-plan-result')).includes('shortfall'));
// Owner filters affect presentation only; planner still reserves all household minimums.
const feba={id:'feba',name:'Feba card',kind:'Credit card',person:'Feba',apr:15,open_date:'2027-01-01',open_cents:20000,events:[],statements:{'2027-01':{minimum_cents:3000,due:'2027-01-25',extra_cents:0,extra_date:'2027-01-25',skip_extra:false}}};
const shared={...feba,id:'shared',name:'Shared LOC',person:'Shared',open_cents:50000,statements:{},events:[]};
cc.person='Alen';debts=[cc,feba,shared];
assert.equal(debtScoped(debts,'Combined').length,3);
assert.equal(debtScoped(debts,'Alen')[0].id,'card');
assert.equal(debtScoped(debts,'Feba')[0].id,'feba');
debtOwner='Alen';renderDebt();
assert.ok(flatten(byId('debt-accounts')).includes('Card'));
assert.ok(!flatten(byId('debt-accounts')).includes('Feba card'));
assert.ok(flatten(byId('debt-plan-result')).includes('$130.00'));
debtNavigate('account','card');
assert.equal(byId('debt-overview-view').hidden,true);
assert.equal(byId('debt-account-view').hidden,false);
assert.ok(flatten(byId('debt-account-detail')).includes('Record payment'));
assert.ok(flatten(byId('debt-account-detail')).includes('Remove statement'));
assert.ok(!flatten(byId('debt-account-detail')).includes('Feba card'));
debtNavigate('planner');
assert.equal(byId('debt-planner-view').hidden,false);
assert.equal(byId('debt-account-view').hidden,true);
debtNavigate('overview');debtOwner='Feba';renderDebt();
assert.ok(flatten(byId('debt-accounts')).includes('Feba card'));
assert.ok(!flatten(byId('debt-accounts')).includes('Shared LOC'));
debtOwner='Combined';renderDebt();
assert.ok(flatten(byId('debt-accounts')).includes('Shared LOC'));
assert.equal(debtBalance(cc),106000-6000); // same opening liability; no viewing action writes data
console.log('Compact debt owner filters, account navigation, household planning and existing controls passed.');
console.log('Debt arithmetic, original totals, carryover, reversal, statement minimums, future payments, priority, skip, forecast and cash-reserve guard tests passed.');
`);

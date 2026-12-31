import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCAD,openingBalanceCents,transactionDraft,balancePreview,creditPreview,statementPreview,activityTotals,validDate} from '../ledger.mjs';

const accounts=[
 {id:'cheq',owner:'Alen',account_type:'chequing',opening_balance_cents:100000,opening_date:'2026-12-01'},
 {id:'sav',owner:'Alen',account_type:'savings',opening_balance_cents:10000,opening_date:'2026-12-01'},
 {id:'card',owner:'Alen',account_type:'credit_card',opening_balance_cents:-20000,credit_limit_cents:100000,opening_date:'2026-12-01'},
 {id:'loc',owner:'Feba',account_type:'line_of_credit',opening_balance_cents:-30000,credit_limit_cents:300000,opening_date:'2026-12-01'},
];
const st={id:'statement',account_id:'card',statement_balance_cents:20000,minimum_cents:3500,due_date:'2026-12-30'};
const draft=x=>transactionDraft({date:'2026-12-20',...x});
const pay=draft({kind:'transfer',fromAccount:'cheq',toAccount:'card',amount:'40',statementId:st.id});
const rows=[
 draft({kind:'income',toAccount:'cheq',amount:'500',category:'Salary'}),
 draft({kind:'expense',fromAccount:'cheq',amount:'50',category:'Groceries'}),
 draft({kind:'expense',fromAccount:'card',amount:'75',category:'Fuel'}),
 draft({kind:'transfer',fromAccount:'cheq',toAccount:'sav',amount:'100'}),
 pay,
];

test('integer cents and signed opening amount',()=>{
 assert.equal(parseCAD('12.09'),1209);
 assert.equal(parseCAD('0.01'),1);
 assert.equal(openingBalanceCents('credit_card','200'),-20000);
 assert.equal(openingBalanceCents('credit_card','-13.50'),1350);
 assert.equal(openingBalanceCents('chequing','-13.50'),-1350);
 assert.equal(openingBalanceCents('line_of_credit','0'),0);
 for(const value of ['1.234','1e2','10,00','Infinity','9999999999999',''])assert.throws(()=>parseCAD(value));
 assert.throws(()=>parseCAD('-1'));assert.throws(()=>parseCAD('0',{positive:true}));
 assert.ok(validDate('2028-02-29'));assert.ok(!validDate('2027-02-29'));
});
test('one transfer changes both accounts without counting as a new expense',()=>{
 assert.deepEqual(accounts.map(a=>balancePreview(a,rows)),[131000,20000,-23500,-30000]);
 assert.deepEqual(activityTotals(rows,{month:'2026-12'}),{income_cents:50000,expense_cents:12500,net_income_cents:37500});
 assert.equal(accounts.reduce((n,a)=>n+balancePreview(a,rows),0),97500);
 assert.deepEqual(creditPreview(accounts[2],balancePreview(accounts[2],rows)),{outstanding_cents:23500,available_credit_cents:76500});
 assert.equal(creditPreview(accounts[2],-120000).available_credit_cents,0);
 assert.equal(creditPreview(accounts[2],500).outstanding_cents,0);
});
test('minimum and remaining statement balance are distinct from the current card balance',()=>{
 assert.deepEqual(statementPreview(st,rows,'2026-12-20'),{paid_cents:4000,minimum_remaining_cents:0,statement_remaining_cents:16000,payment_status:'minimum_met'});
 assert.equal(statementPreview(st,rows.filter(t=>t!==pay),'2026-12-31').payment_status,'overdue');
 const later={...pay,transaction_date:'2026-12-31',amount_cents:16000};
 assert.equal(statementPreview(st,[...rows,later],'2026-12-20').paid_cents,4000);
 assert.equal(statementPreview(st,[...rows,later],'2026-12-31').payment_status,'paid');
 assert.equal(statementPreview(st,[{...pay,to_account_id:'loc'}],'2026-12-20').paid_cents,0);
});
test('corrected or removed payments recalculate both balances and statement status',()=>{
 const without=rows.filter(t=>t!==pay);
 assert.equal(balancePreview(accounts[0],without),135000);
 assert.equal(balancePreview(accounts[2],without),-27500);
 assert.equal(statementPreview(st,without,'2026-12-20').minimum_remaining_cents,3500);
 const edited=[...without,{...pay,amount_cents:2000}];
 assert.equal(balancePreview(accounts[0],edited),133000);
 assert.equal(balancePreview(accounts[2],edited),-25500);
 assert.equal(statementPreview(st,edited,'2026-12-20').minimum_remaining_cents,1500);
 assert.deepEqual(activityTotals(rows),activityTotals(edited));
});
test('manual entries require only relevant fields and cannot be self-transfers',()=>{
 assert.throws(()=>draft({kind:'transfer',fromAccount:'cheq',toAccount:'cheq',amount:'25'}));
 assert.throws(()=>draft({kind:'expense',fromAccount:'cheq',amount:'25'}));
 assert.throws(()=>draft({kind:'income',amount:'25',category:'Salary'}));
 assert.throws(()=>draft({kind:'income',toAccount:'card',amount:'25',category:'Other',statementId:st.id}));
 assert.throws(()=>draft({kind:'transfer',fromAccount:'cheq',toAccount:'card',amount:'0'}));
 assert.equal(pay.category,null);
});
test('owner filters and month cutoffs are safe',()=>{
 assert.deepEqual(activityTotals(rows,{owner:'Feba',accounts}),{income_cents:0,expense_cents:0,net_income_cents:0});
 assert.equal(activityTotals(rows,{owner:'Alen',accounts}).expense_cents,12500);
 assert.equal(activityTotals(rows,{month:'2027-01'}).income_cents,0);
 assert.equal(balancePreview(accounts[0],rows,{asOf:'2026-12-19'}),100000);
 assert.throws(()=>balancePreview(accounts[0],[{...rows[0],transaction_date:'2026-11-30'}]));
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeDemo} from '../demo-data.mjs';
import {dashboard,accountRows,dueItems,scopedActivity,spendingCategories,todayMoncton} from '../ui-model.mjs';
import {transactionDraft} from '../ledger.mjs';
test('family and owner dashboard balances are correct and exclude credit limits',()=>{
 const m=makeDemo('2026-12-31');
 const family=dashboard(m,'Combined'),a=dashboard(m,'Alen'),f=dashboard(m,'Feba');
 assert.equal(family.cash_cents,809700);
 assert.equal(family.net_cents,647200);
 assert.equal(family.income_cents,340000);
 assert.equal(family.expense_cents,171500);
 assert.equal(a.income_cents,180000);
 assert.equal(f.income_cents,160000);
 assert.equal(accountRows(m,'Alen').length,3);
 assert.equal(accountRows(m,'Feba').length,3);
 assert.equal(accountRows(m,'Combined').length,7);
 assert.ok(family.cash_cents>a.cash_cents+f.cash_cents);
});
test('payments update two sample balances and never add spending',()=>{
 const m=makeDemo('2026-12-31'),prior=dashboard(m,'Combined');
 const p=transactionDraft({kind:'transfer',fromAccount:'a-cheq',toAccount:'a-card',amount:'35',date:m.today,statementId:'st-a'});
 m.transactions.push({...p,id:'new-pay'});
 const current=dashboard(m,'Combined');
 assert.equal(current.net_cents,prior.net_cents);
 assert.equal(current.expense_cents,prior.expense_cents);
 assert.equal(current.cash_cents,prior.cash_cents-3500);
 assert.deepEqual(dueItems(m,'Alen').filter(x=>x.statement_id).map(x=>x.id),[]);
 assert.equal(accountRows(m,'Alen').find(x=>x.id==='a-card').outstanding_cents,70000);
});
test('upcoming confirmations and filters do not change balances until recorded',()=>{
 const m=makeDemo('2026-12-31'),initial=dashboard(m,'Combined');
 assert.ok(dueItems(m,'Combined').some(x=>x.kind==='income'));
 assert.equal(dueItems(m,'Alen').some(x=>x.id==='electric'),false);
 assert.equal(dashboard(m,'Combined').cash_cents,initial.cash_cents);
 m.transactions.push({id:'paid-electric',kind:'expense',from_account_id:'joint',amount_cents:15000,transaction_date:m.today,category:'Utilities',schedule_id:'electric',scheduled_date:m.schedules[0].first_due_date});
 assert.equal(dueItems(m,'Combined').find(x=>x.id==='electric').due_date,'2027-02-02');
 assert.equal(dashboard(m,'Combined').expense_cents,initial.expense_cents+15000);
 assert.ok(spendingCategories(m,'Combined').some(([k,v])=>k==='Utilities'&&v===15000));
});
test('sample dates and ownership scope',()=>{
 assert.equal(todayMoncton(new Date('2027-01-01T01:00:00Z')),'2026-12-31');
 const m=makeDemo('2027-01-01');assert.ok(m.transactions.every(t=>t.transaction_date<=m.today));
 assert.ok(scopedActivity(m.transactions,m.accounts,'Feba').some(t=>t.id==='t8'));
 assert.ok(!scopedActivity(m.transactions,m.accounts,'Alen').some(t=>t.id==='t4'));
});

test('one current credit statement reminder per card, never sum historical statements',()=>{
 const m=makeDemo('2026-12-31');
 m.statements.push({id:'new-cycle',account_id:'a-card',statement_balance_cents:74000,minimum_cents:5000,due_date:'2027-02-05'});
 assert.deepEqual(dueItems(m,'Alen').filter(x=>x.kind==='credit').map(x=>x.statement_id),['new-cycle']);
});

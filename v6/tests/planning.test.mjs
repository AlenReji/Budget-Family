import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeDemo} from '../demo-data.mjs';
import {periodReport,makePeriod,budgetFor,savingsPlan,allocationAvailable} from '../planning.mjs';
import {reportPDF} from '../report-pdf.mjs';
import {dashboard} from '../ui-model.mjs';
test('monthly and annual reports exclude transfers and compare equal elapsed date windows',()=>{
 const m=makeDemo('2026-12-31'),r=periodReport(m,'Combined','month','2026-12');
 assert.equal(r.totals.expense_cents,171500);assert.equal(r.totals.income_cents,340000);
 assert.equal(periodReport(m,'Alen','month','2026-12').totals.income_cents,180000);
 assert.deepEqual(makePeriod('month','2026-03','2026-03-31'),{kind:'month',value:'2026-03',start:'2026-03-01',end:'2026-03-31',priorStart:'2026-02-01',priorEnd:'2026-02-28'});
 assert.equal(makePeriod('year','2024','2024-02-29').priorEnd,'2023-02-28');
 assert.equal(periodReport(m,'Combined','year','2026').months.length,12);
});
test('budget compares recorded expenses and prefills prior limits without silently creating budgets',()=>{
 const m=makeDemo('2026-12-31'),b=budgetFor(m,'2026-12');
 assert.equal(b.saved.overall_cents,300000);assert.equal(b.expenses,171500);assert.equal(b.categories.get('Groceries'),31500);
 const next=budgetFor(m,'2027-01');assert.equal(next.saved,null);assert.equal(next.previous.id,b.saved.id);
});
test('allocations never add to cash balance, and actual withdrawal exposes a shortfall',()=>{
 const m=makeDemo('2026-12-31'),before=dashboard(m,'Combined'),s=savingsPlan(m);
 assert.equal(s.balance,370000);assert.equal(s.assigned,200000);assert.equal(s.available,170000);
 assert.equal(allocationAvailable(m,'a-save','g1'),170000);
 m.goals[0].allocated_cents=150000;assert.equal(dashboard(m,'Combined').net_cents,before.net_cents);
 m.transactions.push({kind:'transfer',amount_cents:100000,from_account_id:'a-save',to_account_id:'a-cheq',transaction_date:m.today});
 assert.equal(savingsPlan(m,'Alen').shortfall,80000);assert.equal(dashboard(m,'Combined').net_cents,before.net_cents);
});
test('PDF has a valid header, xref table and sample label; report is generated locally',()=>{
 const m=makeDemo('2026-12-31'),r=periodReport(m,'Combined','year','2026'),pdf=new TextDecoder().decode(reportPDF(r,{sample:true}));
 assert.ok(pdf.startsWith('%PDF-1.4'));assert.ok(pdf.includes('SAMPLE DATA ONLY'));assert.ok(pdf.includes('Month')||pdf.includes('Monthly recorded activity'));
 const offset=Number(pdf.match(/startxref\n(\d+)/)[1]);assert.equal(pdf.slice(offset,offset+4),'xref');assert.ok(pdf.endsWith('%%EOF\n'));
});

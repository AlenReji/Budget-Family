import {test} from 'node:test';
import assert from 'node:assert/strict';
import {occurrences,nextOccurrence,nextMonth} from '../recurring.mjs';
import {dueItems} from '../ui-model.mjs';
const take=(s,n)=>{const it=occurrences(s);return Array.from({length:n},()=>it.next().value)};
test('monthly recurrences clamp month end without drifting, including leap years',()=>{
 assert.deepEqual(take({frequency:'monthly',first_due_date:'2024-01-31'},4),['2024-01-31','2024-02-29','2024-03-31','2024-04-30']);
 assert.equal(nextMonth('2026-01-31'),'2026-02-28');
});
test('weekly, biweekly, quarterly and annual schedules keep their anchors',()=>{
 assert.deepEqual(take({frequency:'weekly',first_due_date:'2026-12-31'},2),['2026-12-31','2027-01-07']);
 assert.deepEqual(take({frequency:'biweekly',first_due_date:'2026-12-31'},2),['2026-12-31','2027-01-14']);
 assert.deepEqual(take({frequency:'quarterly',first_due_date:'2026-01-31'},3),['2026-01-31','2026-04-30','2026-07-31']);
 assert.deepEqual(take({frequency:'annually',first_due_date:'2024-02-29'},2),['2024-02-29','2025-02-28']);
});
test('twice-monthly honors selected dates, start and duplicate clamped days',()=>{
 assert.deepEqual(take({frequency:'semimonthly',first_due_date:'2026-01-31',day_one:15,day_two:31},4),['2026-01-31','2026-02-15','2026-02-28','2026-03-15']);
 assert.deepEqual(take({frequency:'semimonthly',first_due_date:'2026-02-28',day_one:30,day_two:31},3),['2026-02-28','2026-03-30','2026-03-31']);
});
test('confirmation advances one occurrence, actual date may differ and deletion reopens it',()=>{
 const s={id:'bill',frequency:'monthly',first_due_date:'2026-12-31',is_active:true,account_id:'a',kind:'expense',amount_cents:1000,name:'Internet'};
 const t={schedule_id:'bill',scheduled_date:'2026-12-31',transaction_date:'2026-12-29'};
 assert.equal(nextOccurrence(s,[t]),'2027-01-31');
 assert.equal(nextOccurrence(s,[]),'2026-12-31');
 assert.equal(nextOccurrence({...s,is_active:false},[t]),null);
 const model={accounts:[{id:'a',owner:'Alen'}],statements:[],schedules:[s],transactions:[t],today:'2026-12-31'};
 assert.equal(dueItems(model,'Alen')[0].due_date,'2027-01-31');
 assert.equal(dueItems(model,'Feba').length,0);
});

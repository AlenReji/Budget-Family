import {todayMoncton,addDays} from './ui-model.mjs';
// Only fictitious records. This module does not contact Supabase or read the old app.
export function makeDemo(today=todayMoncton()){
 const month=today.slice(0,7)+'-01';
 const open=addDays(month,-30),on=day=>today<month.slice(0,8)+String(day).padStart(2,'0')?today:month.slice(0,8)+String(day).padStart(2,'0');
 return {
  today,
  accounts:[
   {id:'a-cheq',name:'Chequing',owner:'Alen',account_type:'chequing',opening_balance_cents:136200,opening_date:open},
   {id:'a-save',name:'Savings',owner:'Alen',account_type:'savings',opening_balance_cents:150000,opening_date:open},
   {id:'a-card',name:'Mastercard',owner:'Alen',account_type:'credit_card',opening_balance_cents:-65000,credit_limit_cents:500000,preferred_payment_account_id:'a-cheq',opening_date:open},
   {id:'f-cheq',name:'Chequing',owner:'Feba',account_type:'chequing',opening_balance_cents:100000,opening_date:open},
   {id:'f-save',name:'Savings',owner:'Feba',account_type:'savings',opening_balance_cents:200000,opening_date:open},
   {id:'f-card',name:'Visa',owner:'Feba',account_type:'credit_card',opening_balance_cents:-82500,credit_limit_cents:400000,preferred_payment_account_id:'f-cheq',opening_date:open},
   {id:'joint',name:'Household chequing',owner:'Shared',account_type:'chequing',opening_balance_cents:40000,opening_date:open}
  ],
  transactions:[
   {id:'t1',kind:'income',amount_cents:180000,to_account_id:'a-cheq',category:'Salary',transaction_date:on(15)},
   {id:'t2',kind:'income',amount_cents:160000,to_account_id:'f-cheq',category:'Salary',transaction_date:on(15)},
   {id:'t3',kind:'expense',amount_cents:125000,from_account_id:'a-cheq',category:'Rent',transaction_date:on(1)},
   {id:'t4',kind:'expense',amount_cents:31500,from_account_id:'f-cheq',category:'Groceries',transaction_date:on(17)},
   {id:'t5',kind:'expense',amount_cents:8500,from_account_id:'a-card',category:'Fuel',transaction_date:on(18)},
   {id:'t6',kind:'expense',amount_cents:6500,from_account_id:'f-card',category:'Dining out',transaction_date:on(19)},
   {id:'t7',kind:'transfer',amount_cents:20000,from_account_id:'a-cheq',to_account_id:'a-save',transaction_date:on(20)},
   {id:'t8',kind:'transfer',amount_cents:20000,from_account_id:'f-cheq',to_account_id:'joint',transaction_date:on(21)}
  ],
  statements:[
   {id:'st-a',account_id:'a-card',statement_balance_cents:65000,minimum_cents:3500,due_date:addDays(today,5)},
   {id:'st-f',account_id:'f-card',statement_balance_cents:82500,minimum_cents:4500,due_date:addDays(today,12)}
  ],
  schedules:[
   {id:'electric',kind:'expense',account_id:'joint',name:'Electricity',category:'Utilities',amount_cents:15000,frequency:'monthly',first_due_date:addDays(today,2),is_active:true},
   {id:'internet',kind:'expense',account_id:'f-cheq',name:'Internet',category:'Utilities',amount_cents:9600,frequency:'monthly',first_due_date:addDays(today,8),is_active:true},
   {id:'salary',kind:'income',account_id:'a-cheq',name:'Salary',category:'Salary',amount_cents:180000,frequency:'biweekly',first_due_date:addDays(today,10),is_active:true}
  ],
  goals:[
   {id:'g1',account_id:'a-save',name:'Emergency fund',target_cents:500000,allocated_cents:120000,target_date:null},
   {id:'g2',account_id:'f-save',name:'Vacation',target_cents:250000,allocated_cents:80000,target_date:null}
  ],
  budgets:[{id:'b1',month,overall_cents:300000,category_limits:{Groceries:50000,'Dining out':25000,Fuel:20000}}]
 };
}

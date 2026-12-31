// Budget Family 6.0 — account-ledger helpers for the future manual-entry UI.
// The Supabase invoker views remain authoritative for persisted balances.
const MAX_CENTS=99999999999;
export const ACCOUNT_TYPES=Object.freeze(['chequing','savings','credit_card','line_of_credit','cash','investment','other']);
export const isCredit=type=>type==='credit_card'||type==='line_of_credit';
const checked=n=>{if(!Number.isSafeInteger(n))throw new RangeError('Unsafe cent amount');return n;};
const money=n=>{const v=checked(n);if(Math.abs(v)>MAX_CENTS)throw new RangeError('Amount exceeds account limit');return v;};

export function parseCAD(value,{positive=false,allowNegative=false}={}){
 const s=String(value).trim();
 if(!/^-?\d+(?:\.\d{1,2})?$/.test(s))throw new TypeError('Enter an amount with up to two decimal places');
 const negative=s.startsWith('-');
 if(negative&&!allowNegative)throw new RangeError('Amount must not be negative');
 const [whole,decimal='']=s.replace(/^-/,'').split('.');
 const amount=money((Number(whole)*100+Number(decimal.padEnd(2,'0')))*(negative?-1:1));
 if(positive&&amount<=0)throw new RangeError('Amount must be positive');
 return amount===0?0:amount;
}

// Asset inputs are bank balances; credit inputs are amounts owed (negative when overpaid).
export function openingBalanceCents(type,amount){
 if(!ACCOUNT_TYPES.includes(type))throw new TypeError('Invalid account type');
 const cents=parseCAD(amount,{allowNegative:true});
 return cents===0?0:isCredit(type)?-cents:cents;
}
export function validDate(s){
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||s.startsWith('0000'))return false;
 const d=new Date(s+'T00:00:00Z');
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
}
const needId=(id,label)=>{if(typeof id!=='string'||!id.trim())throw new TypeError(label+' is required');return id;};
const label=x=>String(x??'').trim();

// Shared form contract: one outgoing/incoming account for expenses/income,
// two accounts for transfers; statement links only belong to transfers.
export function transactionDraft({kind,fromAccount,toAccount,amount,date,category,note,statementId}){
 if(!['income','expense','transfer'].includes(kind))throw new TypeError('Invalid transaction type');
 if(!validDate(date))throw new TypeError('Enter a valid date');
 const amount_cents=parseCAD(amount,{positive:true});
 const text=label(note);
 if(text.length>240)throw new RangeError('Note is too long');
 const row={kind,amount_cents,transaction_date:date,from_account_id:null,to_account_id:null,category:null,note:text||null,statement_id:null};
 if(kind==='income'){
  row.to_account_id=needId(toAccount,'Receiving account');
 }else if(kind==='expense'){
  row.from_account_id=needId(fromAccount,'Spending account');
 }else{
  row.from_account_id=needId(fromAccount,'Source account');
  row.to_account_id=needId(toAccount,'Destination account');
  if(row.from_account_id===row.to_account_id)throw new TypeError('Choose two different accounts');
  row.statement_id=statementId?needId(statementId,'Statement'):null;
  return row;
 }
 if(statementId)throw new TypeError('Only a transfer can pay a statement');
 row.category=label(category);
 if(!row.category||row.category.length>80)throw new TypeError(kind==='income'?'Enter an income source':'Choose an expense category');
 return row;
}

export function balancePreview(account,transactions,{asOf='9999-12-31'}={}){
 if(!validDate(asOf))throw new TypeError('Invalid balance date');
 if(account.opening_date>asOf)return 0;
 let balance=money(Number(account.opening_balance_cents));
 for(const t of transactions){
  if(t.transaction_date>asOf)continue;
  if(t.from_account_id!==account.id&&t.to_account_id!==account.id)continue;
  if(t.transaction_date<account.opening_date)throw new RangeError('Activity predates opening balance');
  const cents=money(Number(t.amount_cents));
  if(cents<=0)throw new RangeError('Invalid transaction amount');
  if(t.from_account_id===account.id)balance=checked(balance-cents);
  if(t.to_account_id===account.id)balance=checked(balance+cents);
 }
 return balance;
}
export function creditPreview(account,balance){
 if(!isCredit(account.account_type))throw new TypeError('Not a credit account');
 const limit=money(Number(account.credit_limit_cents));
 if(limit<0)throw new RangeError('Invalid limit');
 const outstanding=Math.max(0,-checked(balance));
 return {outstanding_cents:outstanding,available_credit_cents:Math.max(0,limit-outstanding)};
}
export function statementPreview(statement,transactions,today){
 if(!validDate(today))throw new TypeError('Invalid current date');
 const statementBalance=money(Number(statement.statement_balance_cents)),minimum=money(Number(statement.minimum_cents));
 if(statementBalance<0||minimum<0||minimum>statementBalance)throw new RangeError('Invalid statement');
 let paid=0;
 for(const t of transactions){
  if(t.kind==='transfer'&&t.statement_id===statement.id&&t.to_account_id===statement.account_id&&t.transaction_date<=today){
   const amount=money(Number(t.amount_cents));if(amount<=0)throw new RangeError('Invalid payment');
   paid=checked(paid+amount);
  }
 }
 return {paid_cents:paid,minimum_remaining_cents:Math.max(0,minimum-paid),statement_remaining_cents:Math.max(0,statementBalance-paid),
  payment_status:paid>=statementBalance?'paid':paid>=minimum?'minimum_met':statement.due_date<today?'overdue':'upcoming'};
}
export function activityTotals(transactions,{month,owner='Combined',accounts=[]}={}){
 const owners=new Map(accounts.map(a=>[a.id,a.owner]));
 let income=0,expenses=0;
 for(const t of transactions){
  if(month&&!t.transaction_date.startsWith(month+'-'))continue;
  if(t.kind==='transfer')continue;
  const id=t.kind==='income'?t.to_account_id:t.from_account_id;
  if(owner!=='Combined'&&owners.get(id)!==owner)continue;
  const n=money(Number(t.amount_cents));
  if(n<=0)throw new RangeError('Invalid activity amount');
  if(t.kind==='income')income=checked(income+n);
  else if(t.kind==='expense')expenses=checked(expenses+n);
  else throw new TypeError('Invalid activity type');
 }
 return {income_cents:income,expense_cents:expenses,net_income_cents:checked(income-expenses)};
}

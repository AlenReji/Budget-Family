import {validDate} from './ledger.mjs';
export const FREQUENCIES=Object.freeze({weekly:'Weekly',biweekly:'Every two weeks',semimonthly:'Twice a month',monthly:'Monthly',quarterly:'Every three months',annually:'Yearly'});
const pad=n=>String(n).padStart(2,'0');
const dateParts=d=>d.split('-').map(Number);
function utc(y,m,d){const dt=new Date('2000-01-01T12:00:00Z');dt.setUTCFullYear(y,m-1,d);return dt;}
function monthDate(date,offset,day){
 const [y,m,d]=dateParts(date),base=utc(y,m+offset,1),year=base.getUTCFullYear(),month=base.getUTCMonth()+1;
 if(year>9999)return null;
 const last=utc(year,month+1,0).getUTCDate();
 return String(year).padStart(4,'0')+'-'+pad(month)+'-'+pad(Math.min(day??d,last));
}
export const nextMonth=date=>monthDate(date,1);
function shiftDays(date,n){const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.getUTCFullYear()>9999?null:d.toISOString().slice(0,10);}
export function* occurrences(s){
 if(!validDate(s.first_due_date)||!FREQUENCIES[s.frequency])throw Error('Invalid recurring schedule');
 const start=s.first_due_date;
 if(['weekly','biweekly'].includes(s.frequency)){
  const step=s.frequency==='weekly'?7:14;
  for(let date=start;date;date=shiftDays(date,step))yield date;
 }else if(s.frequency==='semimonthly'){
  if(!Number.isInteger(s.day_one)||!Number.isInteger(s.day_two)||s.day_one<1||s.day_two>31||s.day_one>=s.day_two)throw Error('Choose two different days in order');
  for(let i=0;;i++){
   const a=monthDate(start,i,s.day_one),b=monthDate(start,i,s.day_two);
   if(!a||!b)return;
   if(a>=start)yield a;
   if(b>=start&&b!==a)yield b;
  }
 }else{
  const step=s.frequency==='quarterly'?3:s.frequency==='annually'?12:1;
  for(let i=0;;i+=step){const date=monthDate(start,i);if(!date)return;yield date;}
 }
}
export function nextOccurrence(s,transactions){
 if(!s.is_active)return null;
 const done=new Set(transactions.filter(t=>t.schedule_id===s.id).map(t=>t.scheduled_date));
 for(const date of occurrences(s))if(!done.has(date))return date;
 return null;
}

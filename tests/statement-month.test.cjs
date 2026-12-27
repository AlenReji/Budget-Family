'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../debt.js'),'utf8');
const ctx=vm.createContext({assert,console});
vm.runInContext(`
 const cents=x=>Math.round(Number(x)*100);
 const monthKey=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
 const dateToday=()=> '2026-12-27';
 const sum=(a,k='cents')=>a.reduce((n,x)=>n+Number(x[k]),0);
 const selectedMonth=new Date(2026,11,1);
 let user={},epoch=1,rendered=0,controlsCalled=0,saveResult=true,confirmResult=true;
 let dialog,saveCalls=[],messages=[],confirmCalls=[];
 const f=(name,label,type,value,more)=>({name,label,type,value,...more});
 const moneyField=(name,label,value)=>f(name,label,'number',value||0);
 const editor=(title,fields,save)=>{dialog={title,fields,save};};
 const editAllowed=()=>true,prefs={privacy:false};
 const saveRow=async(...args)=>{saveCalls.push(args);return saveResult;};
 const msg=(...args)=>messages.push(args);
 const confirm=message=>{confirmCalls.push(message);return confirmResult;};
 const render=()=>rendered++,controls=()=>controlsCalled++;
`,ctx);
vm.runInContext(source,ctx);
(async()=>{
 await vm.runInContext(`(async()=>{
 debtReady=true;
 const a={id:'a',name:'Example card',open_date:'2026-12-20',statements:{},events:[]};
 const data={minimum:'25.50',due:'2027-01-08',extra:'0',extra_date:''};
 debtStatementEditor(a,'2026-12');
 assert.equal(dialog.fields.find(x=>x.name==='due').max,undefined);
 assert.equal(dialog.fields.find(x=>x.name==='due').min,'2026-12-01');
 await dialog.save(data);
 assert.equal(saveCalls.length,1);
 assert.equal(saveCalls[0][1].statements['2027-01'].due,'2027-01-08');
 assert.equal(saveCalls[0][1].statements['2027-01'].minimum_cents,2550);
 assert.equal(saveCalls[0][1].statements['2027-01'].extra_date,'2027-01-08');
 assert.equal(saveCalls[0][1].statements['2026-12'],undefined);
 assert.equal(monthKey(selectedMonth),'2027-01');assert.equal(rendered,1);
 const result=saveCalls[0][1];debts=[{...a,...result}];
 assert.equal(debtDueList('2026-12').length,0);
 assert.equal(debtDueList('2027-01')[0].remaining,2550);
 assert.equal(debtMinimumsThrough('2027-01').length,1);
 // Duplicate destination is not overwritten.
 assert.ok(debtStatementChange(debts[0],'2026-12',data).error.includes('already exists'));
 // Moving an existing statement keeps amounts and actual dates intact.
 const old={...a,statements:{'2026-12':{minimum_cents:2550,due:'2026-12-27',extra_cents:0,extra_date:'2026-12-27',skip_extra:true}},events:[{id:'p',kind:'payment',statement:'2026-12',date:'2026-12-26',cents:1000}]};
 const move=debtStatementChange(old,'2026-12',data);
 assert.equal(move.moved,true);assert.equal(move.linked,1);
 assert.equal(move.row.statements['2026-12'],undefined);
 assert.equal(move.row.statements['2027-01'].skip_extra,true);
 assert.equal(move.row.events[0].statement,'2027-01');
 assert.equal(move.row.events[0].date,'2026-12-26');assert.equal(move.row.events[0].cents,1000);
 assert.equal(old.events[0].statement,'2026-12');
 assert.equal(debtDue({...old,...move.row},'2027-01').remaining,1550);
 confirmResult=false;debtStatementEditor(old,'2026-12');await dialog.save(data);
 assert.equal(saveCalls.length,1);assert.equal(confirmCalls.length,1);
 confirmResult=true;await dialog.save(data);assert.equal(saveCalls.length,2);
 // Optional extra must be in the due month under the existing database constraint.
 assert.ok(debtStatementChange(a,'2026-12',{...data,extra:'10',extra_date:'2026-12-31'}).error);
 assert.equal(debtStatementChange(a,'2026-12',{...data,extra:'10',extra_date:'2027-01-10'}).row.statements['2027-01'].extra_date,'2027-01-10');
 assert.equal(debtStatementChange(a,'2026-12',{...data,extra:'0',extra_date:'2026-12-31'}).row.statements['2027-01'].extra_date,'2027-01-08');
 for(const due of ['2026-11-30','2027-02-30','2027-13-01','0000-12-31',''])assert.ok(debtStatementChange(a,'2026-12',{...data,due}).error);
 assert.equal(debtStatementChange(a,'2026-12',{...data,due:'2028-02-29'}).target,'2028-02');
 // Failed saves do not change the viewed month.
 selectedMonth.setFullYear(2026,11,1);saveResult=false;debtStatementEditor(a,'2026-12');await dialog.save(data);
 assert.equal(monthKey(selectedMonth),'2026-12');
 })()`,ctx);
 console.log('Statement due-month: cross-year save, calendar lookup, repayment minimum, duplicate protection, linked payments, confirmation, date validation and failure handling passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});

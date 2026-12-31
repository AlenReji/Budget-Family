import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeLiveData} from '../live-data.mjs';
function fake({member=true,conflict=false,duplicate=false}={}){
 const calls=[],rows={family_members:[{user_id:'member'}],bf6_accounts:[],bf6_transactions:[],bf6_credit_statements:[],bf6_recurring_schedules:[],bf6_savings_goals:[],bf6_monthly_budgets:[]};
 let logout;
 const client={auth:{
  async signInWithPassword(x){calls.push(['signin',x.email]);return {data:{user:{id:'member'}}};},
  async signOut(x){calls.push(['signout',x.scope]);logout?.('SIGNED_OUT');return {};},
  onAuthStateChange(fn){logout=fn;}
 },from(table){
  const filters={};const q={
   select(){return q;},eq(k,v){filters[k]=v;return q;},
   order(){return q;},async range(a,b){return {data:rows[table].slice(a,b+1)};},
   async maybeSingle(){if(table==='family_members')return {data:member?rows[table][0]:null};if(conflict)return {data:null};return {data:rows[table].find(r=>Object.entries(filters).every(([k,v])=>r[k]===v))||null};},
   async insert(row){calls.push(['insert',table,row.id]);rows[table].push(row);return duplicate?{error:{message:'lost response'}}:{};},
   update(row){calls.push(['update',table,row]);return q;},
   delete(){calls.push(['delete',table]);return q;}
  };return q;
 }};return {client,calls,rows};
}
test('only a family member may open the live ledger; unauthorized sign-in is signed out locally',async()=>{
 const f=fake({member:false});const api=makeLiveData(f.client);
 await assert.rejects(api.signIn('family@example.invalid','test'),/not authorized/);
 assert.deepEqual(f.calls,[['signin','family@example.invalid'],['signout','local']]);
});
test('real adapter loads all v6 tables (paged) and signs out locally',async()=>{
 const f=fake(),api=makeLiveData(f.client);
 f.rows.bf6_transactions=Array.from({length:501},(_,i)=>({id:String(i)}));
 await api.signIn('family@example.invalid','test');
 const m=await api.load();assert.equal(m.transactions.length,501);assert.equal(m.accounts.length,0);assert.equal(m.schedules.length,0);assert.equal(m.goals.length,0);assert.equal(m.budgets.length,0);
 let signedOut=false;api.onSignedOut(()=>signedOut=true);await api.signOut();assert.ok(signedOut);
});
test('retry after ambiguous insert checks the existing stable ID; stale edit is refused',async()=>{
 const f=fake({duplicate:true}),api=makeLiveData(f.client),row={id:'a',name:'Cash',revision:1};
 await api.save('accounts',row);assert.equal(f.rows.bf6_accounts.length,1);
 const conflict=makeLiveData(fake({conflict:true}).client);
 await assert.rejects(conflict.save('accounts',{name:'Revised'},row),/changed on another device/);
});

test('budget retry compares category limit objects by content',async()=>{const f=fake({duplicate:true});const api=makeLiveData(f.client);const row={id:'b',month:'2026-12-01',overall_cents:10000,category_limits:{Groceries:3000}};await api.save('budgets',row);assert.equal(f.rows.bf6_monthly_budgets.length,1);});

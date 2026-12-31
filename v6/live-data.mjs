import {todayMoncton} from './ui-model.mjs';
const TABLES={accounts:'bf6_accounts',transactions:'bf6_transactions',statements:'bf6_credit_statements',schedules:'bf6_recurring_schedules',goals:'bf6_savings_goals',budgets:'bf6_monthly_budgets'};
export const emptyModel=()=>({today:todayMoncton(),accounts:[],transactions:[],statements:[],schedules:[],goals:[],budgets:[]});
const equal=(a,b)=>{if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));};
const fail=error=>{if(error)throw Error(error.message||'Unable to contact Budget Family.');};
export function makeLiveData(client){
 async function all(table){
  const rows=[];
  for(let start=0;;start+=500){
   const {data,error}=await client.from(table).select('*').order('id').range(start,start+499);
   fail(error);rows.push(...data);if(data.length<500)return rows;
  }
 }
 return {
  async signIn(email,password){
   const {data,error}=await client.auth.signInWithPassword({email,password});fail(error);
   if(!data.user)throw Error('Unable to sign in.');
   const membership=await client.from('family_members').select('user_id').eq('user_id',data.user.id).maybeSingle();
   if(membership.error||!membership.data){await client.auth.signOut({scope:'local'});throw Error('This account is not authorized for Budget Family.');}
  },
  async signOut(){const {error}=await client.auth.signOut({scope:'local'});fail(error);},
  onSignedOut(handler){client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')handler();});},
  async load(){
   const entries=await Promise.all(Object.entries(TABLES).map(async ([key,table])=>[key,await all(table)]));
   return {...emptyModel(),...Object.fromEntries(entries)};
  },
  async save(key,row,previous){
   const table=TABLES[key];if(!table)throw Error('Unknown record type.');
   if(previous){
    const {data,error}=await client.from(table).update(row).eq('id',previous.id).eq('revision',previous.revision).select('id').maybeSingle();
    fail(error);if(!data)throw Error('This record changed on another device. Close and refresh before editing.');
   }else{
    const {error}=await client.from(table).insert(row);
    if(error){
     // Stable draft ID: a lost response can be safely checked without a second insert.
     const current=await client.from(table).select('*').eq('id',row.id).maybeSingle();
     if(!current.error&&current.data&&Object.entries(row).every(([k,v])=>equal(current.data[k],v)))return;
     fail(error);
    }
   }
  },
  async remove(key,previous){
   const {data,error}=await client.from(TABLES[key]).delete().eq('id',previous.id).eq('revision',previous.revision).select('id').maybeSingle();
   fail(error);if(!data)throw Error('This record changed or was removed. Refresh and check.');
  }
 };
}

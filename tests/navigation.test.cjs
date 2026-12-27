'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const code=source.slice(source.indexOf('// Device-only bottom navigation preferences.'),source.indexOf('const currentProfile='));
const navMarkup=html.match(/<nav class="tabs"[^>]*>[\s\S]*?<\/nav>/)[0];
const names=[...navMarkup.matchAll(/data-tab="([^"]+)"/g)].map(m=>m[1]);
const defaultSlots=['home','activity','savings','baby'];
assert.equal(names.length,10);
assert.equal(new Set(names).size,10);
for(const name of names)assert.equal((html.match(new RegExp('id="panel-'+name+'"','g'))||[]).length,1);
function mount(stored){
 let direct=[],overflow=[],written=JSON.stringify(stored);
 const buttons=names.map(name=>{
  const label={textContent:''},classes=new Set();
  return {dataset:{tab:name},label,classes,attrs:{},querySelector:()=>label,classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)},setAttribute(k,v){this.attrs[k]=v;}};
 });
 direct=buttons.slice(0,4);overflow=buttons.slice(4);
 const detach=b=>{direct=direct.filter(x=>x!==b);overflow=overflow.filter(x=>x!==b);};
 const menu={append(b){detach(b);overflow.push(b);}};
 const more={open:true,querySelector:()=>menu};
 const nav={querySelector:()=>more,querySelectorAll:()=>[...direct,...overflow],insertBefore(b,target){assert.equal(target,more);detach(b);direct.push(b);}};
 const controls=Object.fromEntries([1,2,3,4].map(n=>['pref-nav-'+n,{options:[],append(o){this.options.push(o);}}]));
 controls['pref-nav-reset']={};
 const context=vm.createContext({document:{querySelector:()=>nav,createElement:()=>({})},byId:id=>controls[id],localStorage:{getItem:()=>written,setItem:(key,data)=>{assert.equal(key,'budget-family-device-v52');written=data;}}});
 vm.runInContext(code+'\ninitBottomNav();',context);
 function check(order){
  assert.deepEqual(direct.map(b=>b.dataset.tab),order);
  assert.deepEqual(overflow.map(b=>b.dataset.tab),names.filter(n=>!order.includes(n)));
  assert.equal(new Set([...direct,...overflow]).size,10);
  for(const b of direct)assert.ok(b.classes.has('tab'));
  for(const b of overflow)assert.ok(!b.classes.has('tab'));
  for(let i=0;i<4;i++){assert.equal(controls['pref-nav-'+(i+1)].value,order[i]);assert.equal(controls['pref-nav-'+(i+1)].options.length,10);}
  assert.equal(more.open,false);
 }
 function choose(i,name){const c=controls['pref-nav-'+i];c.value=name;c.onchange();}
 return {check,choose,reset:()=>controls['pref-nav-reset'].onclick(),saved:()=>JSON.parse(written),buttons};
}
const m=mount({currency:'code',date:'iso',privacy:true,lock:'5'});
m.check(defaultSlots);
m.choose(4,'debt');m.check(['home','activity','savings','debt']);
assert.equal(m.buttons.find(b=>b.dataset.tab==='debt').label.textContent,'Debt');
m.choose(1,'debt');m.check(['debt','activity','savings','home']);
m.choose(2,'calendar');m.check(['debt','calendar','savings','home']);
assert.deepEqual(m.saved(),{currency:'code',date:'iso',privacy:true,lock:'5',bottomNav:['debt','calendar','savings','home'],headerPerson:'family'});
mount(m.saved()).check(['debt','calendar','savings','home']);
m.reset();m.check(defaultSlots);
assert.deepEqual(m.saved().bottomNav,defaultSlots);
for(const bad of [null,'debt',[],['home','home','debt','baby'],['home','activity','savings','settings'],['home','activity','savings','__proto__']])mount({bottomNav:bad}).check(defaultSlots);
console.log('Bottom navigation: default, replacement, swapping, persistence, reset, invalid preferences and unique page reachability passed.');

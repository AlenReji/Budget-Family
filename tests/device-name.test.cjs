'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
assert.equal((html.match(/id="family-brand-names"/g)||[]).length,1);
assert.equal((html.match(/id="pref-header-person"/g)||[]).length,1);
const prefCode=src.slice(src.indexOf('// Device-only bottom navigation preferences.'),src.indexOf('const currentProfile='));
const nameCode=src.slice(src.indexOf('const currentProfile='),src.indexOf('function formatDate(value)'));
function device(stored){
 let saved=JSON.stringify(stored);
 const elements={'family-brand-names':{},'pref-header-person':{options:[{}, {}, {}]},'profile-names':{textContent:'Family profile unchanged'}};
 const ctx=vm.createContext({byId:i=>elements[i],localStorage:{getItem:()=>saved,setItem:(key,value)=>{assert.equal(key,'budget-family-device-v52');saved=value;}}});
 vm.runInContext('let lastActivity=0,familyProfile=null;const profileDefaults={alen_name:"Alen",feba_name:"Feba"};'+prefCode+nameCode+'\ninitDeviceName()',ctx);
 return {name:()=>elements['family-brand-names'].textContent,select:()=>elements['pref-header-person'],choose:v=>{elements['pref-header-person'].value=v;elements['pref-header-person'].onchange();},saved:()=>JSON.parse(saved),rename:()=>vm.runInContext('familyProfile={alen_name:"Alen Reji",feba_name:"Feba Reji"};renderDeviceName()',ctx),profile:()=>elements['profile-names'].textContent};
}
const alen=device({bottomNav:['home','activity','savings','debt'],currency:'code'});
const feba=device({});
assert.equal(alen.name(),'Alen & Feba');
alen.choose('Alen');feba.choose('Feba');
assert.equal(alen.name(),'Alen');assert.equal(feba.name(),'Feba');
assert.equal(device(alen.saved()).name(),'Alen');
assert.equal(device(feba.saved()).name(),'Feba');
assert.deepEqual(alen.saved().bottomNav,['home','activity','savings','debt']);
assert.equal(alen.saved().currency,'code');
alen.rename();assert.equal(alen.name(),'Alen Reji');assert.equal(alen.select().options[2].textContent,'Feba Reji');
assert.equal(alen.profile(),'Family profile unchanged');
alen.choose('family');assert.equal(alen.name(),'Alen Reji & Feba Reji');
for(const v of [null,false,'unexpected',{},'__proto__'])assert.equal(device({headerPerson:v}).name(),'Alen & Feba');
console.log('Personal device name: separate devices, preference persistence, profile labels, fallback and shared profile isolation passed.');

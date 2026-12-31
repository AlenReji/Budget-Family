import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewSignedOut} from '../preview-session.mjs';

// Minimal DOM test double. It exercises the actual module's navigation and
// sign-out event handlers; visual and browser-specific behavior still needs QA.
class Node {
 constructor(tag='',text=''){this.tagName=tag;this._text=text;this.children=[];this.attributes={};this.listeners={};this.hidden=false;this.dataset={};this.className='';this.open=false;this.classList={add:v=>{this.className+=' '+v;}};}
 set textContent(v){this._text=String(v);this.children=[];}
 get textContent(){return this._text+this.children.map(x=>x.textContent).join('');}
 append(...v){this.children.push(...v);}
 prepend(...v){this.children.unshift(...v);}
 replaceChildren(...v){this.children=v;this._text='';}
 setAttribute(k,v){this.attributes[k]=String(v);}
 addEventListener(k,cb){(this.listeners[k]??=[]).push(cb);}
 get firstChild(){return this._text?{textContent:this._text}:this.children[0];}
 click(){if(this.disabled)return;for(const f of this.listeners.click||[])f({target:this});}
 focus(){}
 close(){this.open=false;}
 showModal(){this.open=true;}
 querySelector(q){const sel=q.split(' ')[0].replace('.','');return flatten(this).find(n=>n.className.split(' ').includes(sel))||null;}
}
function flatten(n){return [n,...n.children.flatMap(flatten)];}
function fixture(storage){
 const ids=Object.fromEntries(['screen','sheet','sheet-content','sheet-title','toast','tabs','main','settings','sign-out','open-preview','close-sheet','app-frame','signed-out','signed-out-title'].map(k=>[k,new Node('node')]));
 ids['signed-out'].hidden=true;ids['toast'].hidden=true;
 const doc={getElementById:k=>ids[k],createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),createTextNode:t=>new Node('#text',t),documentElement:new Node('html'),querySelector:()=>new Node('meta')};
 const themeStorage={getItem:()=>null,setItem:()=>{}};
 globalThis.document=doc;globalThis.window={sessionStorage:storage,scrollTo(){}};
 Object.defineProperty(globalThis,'localStorage',{value:themeStorage,writable:true,configurable:true});
 return ids;
}
const data=new Map();
const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
test('real UI module renders five tabs, supports sign out and returns to a fresh preview',async()=>{
 const ids=fixture(storage);
 await import('../ui.mjs?smoke=1');
 assert.equal(ids.tabs.children.length,5);
 assert.ok(ids.screen.textContent.includes('Cash & savings'));
 ids.settings.click();assert.ok(ids.screen.textContent.includes('Settings'));
 const signOut=flatten(ids.screen).find(n=>n.tagName==='button'&&n.textContent==='Sign out');assert.ok(signOut);
 signOut.click();
 assert.equal(ids['app-frame'].hidden,true);assert.equal(ids['signed-out'].hidden,false);
 assert.equal(ids.screen.children.length,0);assert.equal(ids.tabs.children.length,0);
 assert.equal(previewSignedOut(storage),true);
 const refreshed=fixture(storage);await import('../ui.mjs?smoke=2');
 assert.equal(refreshed['app-frame'].hidden,true);assert.equal(refreshed['signed-out'].hidden,false);
 refreshed['open-preview'].click();
 assert.equal(refreshed['app-frame'].hidden,false);assert.equal(refreshed['signed-out'].hidden,true);
 assert.equal(previewSignedOut(storage),false);assert.ok(refreshed.screen.textContent.includes('Cash & savings'));
 refreshed['sign-out'].click();assert.equal(refreshed['signed-out'].hidden,false);
});

test('unused account with opening debt can be deleted only after confirmation; linked accounts stay protected',async()=>{
 const ids=fixture(storage); data.clear();
 await import('../ui.mjs?smoke=delete');
 const findButton=(root,text)=>flatten(root).find(n=>n.tagName==='button'&&n.textContent===text);
 findButton(ids.tabs,'Accounts').click();
 const mastercard=flatten(ids.screen).find(n=>n.className==='account-credit'&&n.textContent.includes('Mastercard'));
 findButton(mastercard,'Details').click();
 assert.equal(findButton(ids['sheet-content'],'Delete account').disabled,true);
 findButton(ids['sheet-content'],'Edit account').click();
 assert.equal(findButton(ids['sheet-content'],'Delete account').disabled,true);
 assert.ok(ids['sheet-content'].textContent.includes('linked transactions, credit statements'));
 ids['close-sheet'].click();
 findButton(ids.screen,'Add account').click();
 const form=flatten(ids['sheet-content']).find(n=>n.tagName==='form');
 const field=name=>flatten(form).find(n=>n.name===name);
 field('name').value='Sample LOC';
 field('type').value='line_of_credit';
 field('balance').value='75';
 field('limit').value='100';
 form.listeners.submit[0]({preventDefault(){}});
 assert.ok(ids.screen.textContent.includes('Sample LOC'));
 const card=flatten(ids.screen).find(n=>n.className==='account-credit'&&n.textContent.includes('Sample LOC'));
 findButton(card,'Details').click();
 assert.equal(findButton(ids['sheet-content'],'Delete account').disabled,false);
 findButton(ids['sheet-content'],'Edit account').click();
 assert.equal(findButton(ids['sheet-content'],'Delete account').disabled,false);
 ids['close-sheet'].click();
 findButton(card,'Details').click();
 const del=findButton(ids['sheet-content'],'Delete account');
 assert.equal(del.disabled,false);
 window.confirm=()=>false;
 del.click();
 assert.ok(ids.screen.textContent.includes('Sample LOC'));
 window.confirm=message=>{assert.ok(message.includes('Sample LOC')&&message.includes('starting balance'));return true;};
 del.click();
 assert.ok(!ids.screen.textContent.includes('Sample LOC'));
 assert.ok(ids.screen.textContent.includes('Mastercard'));
});

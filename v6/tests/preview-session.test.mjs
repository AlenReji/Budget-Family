import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewSignedOut,setPreviewSignedOut} from '../preview-session.mjs';
const memoryStorage=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};};
test('preview sign out survives refresh and reopening clears only the preview flag',()=>{
 const storage=memoryStorage();
 storage.setItem('unrelated','retained');
 assert.equal(previewSignedOut(storage),false);
 setPreviewSignedOut(storage,true);assert.equal(previewSignedOut(storage),true);
 setPreviewSignedOut(storage,false);assert.equal(previewSignedOut(storage),false);
 assert.equal(storage.getItem('unrelated'),'retained');
 assert.equal(previewSignedOut(null),false);
 assert.doesNotThrow(()=>setPreviewSignedOut(null,true));
});
test('preview session remains usable when browser storage is unavailable',()=>{
 const broken={getItem(){throw Error('Blocked');},setItem(){throw Error('Blocked');},removeItem(){throw Error('Blocked');}};
 assert.equal(previewSignedOut(broken),false);
 assert.doesNotThrow(()=>setPreviewSignedOut(broken,true));
 assert.doesNotThrow(()=>setPreviewSignedOut(broken,false));
});

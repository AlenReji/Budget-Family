'use strict';
// Presentation only; no account, transaction or database access.
(() => {
 const key = 'budget-family-appearance-v5';
 let theme = 'dark';
 try { if (['light','dark','system'].includes(localStorage.getItem(key))) theme = localStorage.getItem(key); } catch {}
 const system=window.matchMedia('(prefers-color-scheme: light)');
 const preference=document.getElementById('pref-theme');
 const effective=()=>theme==='system'?(system.matches?'light':'dark'):theme;
 const toggles = [...document.querySelectorAll('[data-appearance]')];
 const themeMeta = document.querySelector('meta[name="theme-color"]');
 function apply() {
   const actual=effective();
   if(preference)preference.value=theme;
   document.documentElement.dataset.theme = actual;
   if (themeMeta) themeMeta.content = actual === 'light' ? '#f4f1ea' : '#101010';
   for (const button of toggles) {
     const label = actual === 'light' ? 'Dark' : 'Light';
     button.setAttribute('aria-label', 'Switch to ' + label.toLowerCase() + ' theme');
     button.querySelector('.appearance-label').textContent = label;
     button.querySelector('[data-sun]').toggleAttribute('hidden',actual === 'light');
     button.querySelector('[data-moon]').toggleAttribute('hidden',actual !== 'light');
   }
 }
 for (const button of toggles) button.addEventListener('click', () => {
   theme = effective() === 'dark' ? 'light' : 'dark';
   try { localStorage.setItem(key, theme); } catch {}
   apply();
 });
 if(preference)preference.addEventListener('change',()=>{theme=preference.value;try{localStorage.setItem(key,theme);}catch{}apply();});
 system.addEventListener('change',()=>{if(theme==='system')apply();});
 apply();

 const more = document.querySelector('.tabs .more');
 const summary = more.querySelector('summary');
 const tabs = [...document.querySelectorAll('[data-tab]')];
 function syncNav() {
   for (const b of tabs) {
     if (b.getAttribute('aria-selected') === 'true') b.setAttribute('aria-current','page');
     else b.removeAttribute('aria-current');
   }
 }
 for (const b of tabs) {
   new MutationObserver(syncNav).observe(b,{attributes:true,attributeFilter:['aria-selected']});
   // Existing app.js already handles section switching. Just manage navigation presentation.
   b.addEventListener('click', () => {
     const wasMore = more.contains(b);
     more.open = false;
     if (wasMore) summary.focus({preventScroll:true});
     window.scrollTo({top:0, behavior:'auto'});
   });
 }
 syncNav();
 document.addEventListener('click', e => {
   if (more.open && !more.contains(e.target)) more.open = false;
 });
 document.addEventListener('keydown', e => {
   if (e.key === 'Escape' && more.open) {
     more.open = false;
     summary.focus({preventScroll:true});
   }
 });
 // Home amount visibility is presentation-only, independent of account/privacy settings.
 const home=document.getElementById('panel-home');
 const mask=document.getElementById('home-mask');
 function setMask(hidden) {
   if(!home||!mask)return;
   home.dataset.mask=String(hidden);
   mask.setAttribute('aria-pressed',String(hidden));
   mask.setAttribute('aria-label',hidden?'Show amounts':'Hide amounts');
   mask.querySelector('[data-eye-slash]').toggleAttribute('hidden',!hidden);
 }
 if(home&&mask){
   setMask(false);
   mask.addEventListener('click',()=>setMask(home.dataset.mask!=='true'));
 }
 // The existing session handler hides the dashboard; collapse the menu as well.
 const dashboard=document.getElementById('dashboard');
 new MutationObserver(() => { if (dashboard.hidden) {more.open = false;setMask(false);} })
   .observe(dashboard,{attributes:true,attributeFilter:['hidden']});
})();

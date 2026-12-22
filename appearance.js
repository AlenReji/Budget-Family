'use strict';
// Presentation only; no account, transaction or database access.
(() => {
 const key = 'budget-family-appearance-v5';
 let theme = 'dark';
 try { if (localStorage.getItem(key) === 'light') theme = 'light'; } catch {}
 const toggles = [...document.querySelectorAll('[data-appearance]')];
 const themeMeta = document.querySelector('meta[name="theme-color"]');
 function apply() {
   document.documentElement.dataset.theme = theme;
   if (themeMeta) themeMeta.content = theme === 'light' ? '#f4f1ea' : '#101010';
   for (const button of toggles) {
     const label = theme === 'light' ? 'Dark' : 'Light';
     button.setAttribute('aria-label', 'Switch to ' + label.toLowerCase() + ' theme');
     button.querySelector('.appearance-label').textContent = label;
     button.querySelector('[data-sun]').toggleAttribute('hidden',theme === 'light');
     button.querySelector('[data-moon]').toggleAttribute('hidden',theme !== 'light');
   }
 }
 for (const button of toggles) button.addEventListener('click', () => {
   theme = theme === 'dark' ? 'light' : 'dark';
   try { localStorage.setItem(key, theme); } catch {}
   apply();
 });
 apply();

 const more = document.querySelector('.tabs .more');
 const summary = more.querySelector('summary');
 const tabs = [...document.querySelectorAll('.tabs [data-tab]')];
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
 // The existing session handler hides the dashboard; collapse the menu as well.
 const dashboard=document.getElementById('dashboard');
 new MutationObserver(() => { if (dashboard.hidden) more.open = false; })
   .observe(dashboard,{attributes:true,attributeFilter:['hidden']});
})();

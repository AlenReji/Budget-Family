// Budget Family 6.0: network-only shell. No sensitive ledger or old UI cache.
const PREFIX = 'budget-family-shell-' + self.registration.scope + '-';
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith(PREFIX)) await caches.delete(key);
  }
  await self.clients.claim();
})()));
// Deliberately no fetch handler. This app requires network access to Supabase.

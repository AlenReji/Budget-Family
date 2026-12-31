// Retain the PWA registration, but ensure retired offline assets cannot mask
// the current release. The service worker never stores financial data.
if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
      await registration.update();
    } catch {
      // Normal HTTPS use is still possible if service workers are unavailable.
    }
  }, { once: true });
}

// Takes the service worker out of a browser, with everything it kept. Served
// instead of sw.js by one rule of scripts/deploy/htaccess (docs/deployment.md),
// should the site ever have to stop using it. It answers no request, and open
// pages are left alone: they work without it at once.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  const clear = async () => {
    // First: whatever the browser refuses below, it is gone.
    await self.registration.unregister()
    for (const name of await caches.keys()) await caches.delete(name)
    // Workbox's notes on when each file was used.
    indexedDB.deleteDatabase('workbox-expiration')
  }
  event.waitUntil(clear())
})

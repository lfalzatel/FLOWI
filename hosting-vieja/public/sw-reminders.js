// La app ya no vive en flowi-gastos.web.app (ahora es https://flowi-9af82.web.app).
// Este service worker reemplaza al de la app vieja: borra lo que había guardado en el celular,
// se da de baja y recarga las pantallas abiertas, que caen en el desvío a la dirección nueva.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
    await self.registration.unregister();
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((c) => { try { c.navigate(c.url); } catch (e) { /* sin permiso */ } });
  })());
});

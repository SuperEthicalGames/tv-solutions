// Guarda la página en el televisor para que encienda aunque no haya internet.
const COPIA = 'pantallas-1';
const FIREBASE = 'https://www.gstatic.com/firebasejs/13.5.1/'; // La misma versión que js/nube.js.
const ARCHIVOS = [
  './', 'tv.html', 'despierto.mp4', 'js/televisor.js', 'js/pantalla.js', 'js/programacion.js', 'js/local.js', 'js/nube.js', 'js/fotos.js',
  `${FIREBASE}firebase-app.js`, `${FIREBASE}firebase-auth.js`, `${FIREBASE}firebase-firestore.js`,
  'https://cdn.jsdelivr.net/npm/mediabunny@1.66.8/dist/bundles/mediabunny.min.mjs', // La misma versión que js/pantalla.js.
];
const ESPERA = 4000;

self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(COPIA).then((copia) => copia.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    for (const nombre of await caches.keys()) if (nombre !== COPIA) await caches.delete(nombre);
    await self.clients.claim();
  })());
});

const esPantalla = (url) => /\/tv(\.html)?$/.test(url.pathname);

// Primero internet, para tener siempre la última versión. Si no responde pronto, la copia guardada.
async function responder(pedido, url) {
  const copia = await caches.open(COPIA);
  const guardado = await copia.match(esPantalla(url) ? 'tv.html' : pedido, { ignoreSearch: true });
  const red = fetch(pedido).then((respuesta) => {
    if (respuesta.ok) copia.put(esPantalla(url) ? 'tv.html' : pedido, respuesta.clone());
    return respuesta;
  });
  if (!guardado) return red;
  const tarde = new Promise((listo) => setTimeout(listo, ESPERA, guardado));
  return Promise.race([red.catch(() => guardado), tarde]);
}

self.addEventListener('fetch', (evento) => {
  const url = new URL(evento.request.url);
  const deLaPantalla = esPantalla(url) || ARCHIVOS.some((a) => new URL(a, self.registration.scope).href === url.origin + url.pathname);
  if (evento.request.method === 'GET' && deLaPantalla) evento.respondWith(responder(evento.request, url));
});

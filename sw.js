// Service worker de la aplicación. Guarda solo archivos propios y nunca habla con otros orígenes.
// Se sube VERSION en cada cambio de archivos.
const VERSION = "autoterapia-v1";
const PRECARGA = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/app.css",
  "./css/simulador.css",
  "./icons/icono-192.png",
  "./icons/icono-512.png",
  "./icons/icono-maskable-512.png",
  "./js/datos.js",
  "./js/logica.js",
  "./js/storage.js",
  "./js/polar.js",
  "./js/dispositivo.js",
  "./js/ui-principal.js",
  "./js/ui-simulador.js",
  "./js/sim/trazas.js",
  "./js/sim/banco.js",
  "./js/sim/casos.json",
  "./js/sim/runner.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(PRECARGA))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((nombres) => Promise.all(nombres.filter((n) => n !== VERSION).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const peticion = event.request;
  if (peticion.method !== "GET") return;
  const url = new URL(peticion.url);
  if (url.origin !== self.location.origin) {
    event.respondWith(Response.error());
    return;
  }
  event.respondWith(
    caches.match(peticion).then((guardada) => {
      if (guardada) return guardada;
      return fetch(peticion).catch(() => {
        if (peticion.mode === "navigate") {
          return caches.match("./index.html").then((inicio) => inicio || Response.error());
        }
        return Response.error();
      });
    })
  );
});

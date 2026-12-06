// Service worker de la aplicación. Guarda solo archivos propios y nunca habla con otros orígenes.
// Se sube VERSION en cada cambio de archivos.
const VERSION = "autoterapia-v5";
const PRECARGA = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/app.css",
  "./css/simulador.css",
  "./css/grabaciones.css",
  "./icons/icono-192.png",
  "./icons/icono-512.png",
  "./icons/icono-maskable-512.png",
  "./js/datos.js",
  "./js/logica.js",
  "./js/storage.js",
  "./js/polar.js",
  "./js/dispositivo.js",
  "./js/grabacion.js",
  "./js/ui-principal.js",
  "./js/ui-simulador.js",
  "./js/ui-grabaciones.js",
  "./js/sim/trazas.js",
  "./js/sim/banco.js",
  "./js/sim/casos.json",
  "./js/sim/runner.js",
  "./js/adjuntos.js",
  "./js/agenda.js",
  "./js/bitacora.js",
  "./js/cripto.js",
  "./js/curso/ruta.json",
  "./js/curso-datos.js",
  "./js/curso.js",
  "./js/escritura.js",
  "./js/esquema.js",
  "./js/instrumentos.js",
  "./js/llavero.js",
  "./js/migracion.js",
  "./js/plan/plantillas.json",
  "./js/plan.js",
  "./js/proceso.js",
  "./js/taller-datos.js",
  "./js/taller.js",
  "./js/ui-agenda.js",
  "./js/ui-hoy.js",
  "./js/ui-taller.js",
  "./js/ui-plan.js",
  "./js/paquete.js",
  "./js/crisis.js",
  "./js/ui-crisis.js",
  "./js/sim/fisio.js",
  "./js/sim/interlocutor.js",
  "./js/sim/personajes.json",
  "./js/sim/fiabilidad.js",
  "./js/sim/rubricas.json",
  "./js/practica-banda.js",
  "./js/ui-practica-banda.js",
  "./js/traslado.js",
  "./js/lector-almacen.js",
  "./js/ui-instrumentos.js",
  "./js/ui-curso.js",
  "./js/ui-documentos.js",
  "./js/ui-lector.js",
  "./js/ui-intercambio.js",
  "./css/lector.css",
  "./css/plan.css",
  "./css/proceso.css",
  "./css/taller.css",
  "./css/practica-banda.css",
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

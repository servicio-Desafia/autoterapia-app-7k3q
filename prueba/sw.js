// Service worker de la aplicación. Guarda solo archivos propios y nunca habla con otros orígenes.
// Se sube VERSION en cada cambio de archivos.
const VERSION = "autoterapia-prueba-v8";
const PRECARGA = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/tokens.css",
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
  "./js/accesible.js",
  "./js/actualizacion.js",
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
  "./js/ui-audio-guia.js",
  "./audio/manifiesto.json",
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

// Audios de las guías: pesan más y no son indispensables. Si uno falla al guardarse, la instalación sigue y se guardan los demás.
const PRECARGA_AUDIO = [
  "./audio/respiracion_lenta.ogg",
  "./audio/arbol.ogg",
  "./audio/momento_dificil.ogg",
  "./audio/registro_un_minuto.ogg",
  "./audio/gratitud_del_dia.ogg",
  "./audio/silencio_cinco.ogg",
];

// El elemento audio pide por rangos (avance y salto). Con un archivo guardado se responde el rango pedido.
function conRango(guardada, rango) {
  return guardada.arrayBuffer().then((buf) => {
    const m = /^bytes=(\d*)-(\d*)$/.exec(rango || "");
    if (!m || (m[1] === "" && m[2] === "")) return guardada;
    const total = buf.byteLength;
    let ini;
    let fin;
    if (m[1] === "") { ini = Math.max(0, total - Number(m[2])); fin = total - 1; }
    else { ini = Number(m[1]); fin = m[2] === "" ? total - 1 : Math.min(Number(m[2]), total - 1); }
    if (ini >= total || ini > fin) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + total } });
    return new Response(buf.slice(ini, fin + 1), {
      status: 206,
      headers: {
        "Content-Type": guardada.headers.get("Content-Type") || "audio/ogg",
        "Content-Range": "bytes " + ini + "-" + fin + "/" + total,
        "Content-Length": String(fin - ini + 1),
      },
    });
  });
}

// La precarga pide cada archivo sin pasar por la caché HTTP del navegador, para no guardar una copia vieja.
// Donde no existe Request (entornos de prueba) se pide la ruta tal cual.
function pedido(ruta) {
  return typeof Request === "function" ? new Request(ruta, { cache: "reload" }) : ruta;
}

// Última versión de la que la página no escucha la actualización. Si hay una caché de esa versión o de una anterior,
// el service worker nuevo toma el control como siempre, una última vez. Desde la versión siguiente espera y avisa.
const ULTIMA_SIN_AVISO = 6;
function hayVersionSinAviso(nombres) {
  return nombres.some((n) => {
    const m = /^autoterapia-v(\d+)$/.exec(n);
    return n !== VERSION && m !== null && Number(m[1]) <= ULTIMA_SIN_AVISO;
  });
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(PRECARGA.map(pedido))
        .then(() => Promise.all(PRECARGA_AUDIO.map((ruta) => cache.add(pedido(ruta)).catch(() => null)))))
      .then(() => caches.keys())
      .then((nombres) => (hayVersionSinAviso(nombres) ? self.skipWaiting() : null))
  );
});

// La página avisa que la persona tocó «Actualizar ahora»: recién entonces la versión nueva toma el control.
self.addEventListener("message", (event) => {
  const dato = event && event.data;
  if (dato && dato.tipo === "activar") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((nombres) => Promise.all(nombres.filter((n) => n.startsWith("autoterapia-prueba") && n !== VERSION).map((n) => caches.delete(n))))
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
      if (guardada) {
        const rango = peticion.headers && typeof peticion.headers.get === "function" ? peticion.headers.get("range") : null;
        return rango ? conRango(guardada, rango).catch(() => guardada) : guardada;
      }
      return fetch(peticion).catch(() => {
        if (peticion.mode === "navigate") {
          return caches.match("./index.html").then((inicio) => inicio || Response.error());
        }
        return Response.error();
      });
    })
  );
});

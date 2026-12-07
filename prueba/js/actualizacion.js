// Actualización segura del service worker. Sin almacén, sin red y sin efectos al importar.
// La versión nueva se instala y espera. La página avisa una vez; solo al tocar «Actualizar ahora» el service worker toma el
// control y se recarga esa ventana. Otra ventana abierta no se recarga sola: recibe un aviso para que recargue al terminar.
//
// vigilarActualizacion(win, { alHaberNueva, alCambiarEnOtraVentana }) devuelve la función que deja de vigilar.
// aplicarActualizacion(win) pide la activación; devuelve true si había una versión esperando.

const MENSAJE_ACTIVAR = { tipo: "activar" };
const estados = new WeakMap();

function contenedor(win) {
  const nav = win && win.navigator;
  const sw = nav && nav.serviceWorker;
  return sw && typeof sw.addEventListener === "function" ? sw : null;
}

function estadoDe(win) {
  let e = estados.get(win);
  if (!e) {
    e = { espera: null, avisado: false, solicitada: false, recargada: false };
    estados.set(win, e);
  }
  return e;
}

export function vigilarActualizacion(win, opciones) {
  const sw = contenedor(win);
  if (!sw) return function dejarDeVigilar() {};
  const alHaberNueva = opciones && typeof opciones.alHaberNueva === "function" ? opciones.alHaberNueva : () => {};
  const alCambiarEnOtraVentana = opciones && typeof opciones.alCambiarEnOtraVentana === "function" ? opciones.alCambiarEnOtraVentana : () => {};
  const estado = estadoDe(win);
  // Sin control previo es la primera instalación: no hay versión que reemplazar ni recarga que hacer.
  const habiaControl = Boolean(sw.controller);
  let activo = true;
  let registro = null;

  function hayNueva(trabajador) {
    if (!activo || !trabajador) return;
    estado.espera = trabajador;
    if (estado.avisado) return;
    estado.avisado = true;
    alHaberNueva();
  }

  function alActualizarse() {
    const nuevo = registro && registro.installing;
    if (!nuevo || typeof nuevo.addEventListener !== "function") return;
    const revisar = () => { if (nuevo.state === "installed" && sw.controller) hayNueva(nuevo); };
    nuevo.addEventListener("statechange", revisar);
    revisar();
  }

  function alCambiarControl() {
    if (!activo) return;
    if (estado.solicitada) {
      if (estado.recargada) return;
      estado.recargada = true;
      if (win.location && typeof win.location.reload === "function") win.location.reload();
      return;
    }
    if (habiaControl) alCambiarEnOtraVentana();
  }

  sw.addEventListener("controllerchange", alCambiarControl);
  if (typeof sw.getRegistration === "function") {
    Promise.resolve(sw.getRegistration()).then((reg) => {
      if (!activo || !reg) return;
      registro = reg;
      if (reg.waiting && sw.controller) hayNueva(reg.waiting);
      if (typeof reg.addEventListener === "function") reg.addEventListener("updatefound", alActualizarse);
      // Si al empezar ya hay una versión instalándose, updatefound ya pasó: se engancha ahora.
      if (reg.installing) alActualizarse();
    }).catch(() => {});
  }

  return function dejarDeVigilar() {
    activo = false;
    if (typeof sw.removeEventListener === "function") sw.removeEventListener("controllerchange", alCambiarControl);
    if (registro && typeof registro.removeEventListener === "function") registro.removeEventListener("updatefound", alActualizarse);
  };
}

export function aplicarActualizacion(win) {
  const estado = estados.get(win);
  if (!estado || !estado.espera || typeof estado.espera.postMessage !== "function") return false;
  estado.solicitada = true;
  estado.espera.postMessage(MENSAJE_ACTIVAR);
  return true;
}

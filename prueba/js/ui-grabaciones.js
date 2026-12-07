// ui-grabaciones.js · Pantalla «Grabaciones», barra fija «Grabando» y botones de grabar.
// Todo texto entra con textContent. Sin red, sin analítica, sin servicios de terceros.
// Los medios se quedan en este aparato: no hay función de subir ni de compartir.

import {
  TEXTOS_GRABACION, ERRORES_GRABACION,
  crearAlmacenGrabaciones, crearGrabadorAudio, soportaAudio,
  leerCuota, leerPersistencia, pedirPersistencia,
  formatoDuracion, formatoTamano, describirVinculo, nombreArchivo, limpiarEtiqueta, MAX_ETIQUETA, MAX_NOTA_MARCA,
} from "./grabacion.js";
import { crearAlmacenVideos } from "./dispositivo.js";
import { revisarTextoLibre } from "./ui-crisis.js";
import { atraparFoco } from "./accesible.js";

export const TEXTO_PRIVACIDAD =
  "Las grabaciones quedan solo en este aparato. No se suben a ningún lado.";
export const TEXTO_RESPALDO =
  "El respaldo de Ajustes no incluye audio ni video. Aquí puedes descargar solo la lista (fecha, duración, marcas y etiqueta), sin el contenido. Para guardar una grabación, descárgala por separado.";
export const TEXTO_PERSISTENCIA_NO =
  "El navegador no garantiza conservar las grabaciones. Si falta espacio, puede borrarlas. Descarga las importantes.";

const PREF_CONSENTIMIENTO = "consentimiento_no_mostrar";
const PREF_ETIQUETA_VIDEO = "etiqueta_video:";
const ETIQUETA_ORIGEN = { sesion_corta: "Sesión corta", sesion_profunda: "Sesión profunda", nota: "Nota de voz" };
const ETIQUETA_MARCA = { pico: "Pico de pulso", pausa: "Pausa", desconexion: "Desconexión", tramo: "Tramo", manual: "Marca" };

export function mensajeDeError(err) {
  const codigo = err && err.message;
  return ERRORES_GRABACION[codigo] || ERRORES_GRABACION.GRABACION_FALLIDA;
}

// ---------------------------------------------------------------------------
// Ayudas de DOM

function crear(doc, tag, clase, texto) {
  const e = doc.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined && texto !== null) e.textContent = texto;
  return e;
}

function agregar(padre, ...hijos) {
  for (const h of hijos) { if (h) padre.appendChild(h); }
  return padre;
}

function vaciar(nodo) { nodo.textContent = ""; }

const FOCALIZABLES = 'a[href],button,input:not([type="hidden"]),select,textarea,summary,[tabindex]';

/**
 * Atrapa el foco del diálogo con la ayuda compartida y le suma el botón «Necesito ayuda ahora»,
 * que queda dentro del ciclo del tabulador. Devuelve la función que suelta el foco. Tolera nodos falsos.
 */
function atraparFocoConAyuda(doc, fondo, caja) {
  const soltarBase = atraparFoco(caja);
  const ayuda = typeof doc.getElementById === "function" ? doc.getElementById("ayuda-ahora") : null;
  if (!ayuda || typeof ayuda.addEventListener !== "function" || typeof caja.querySelectorAll !== "function") return soltarBase;
  const lista = () => Array.from(caja.querySelectorAll(FOCALIZABLES)).filter((e) => !e.hidden && !e.disabled && !(typeof e.getAttribute === "function" && e.getAttribute("tabindex") === "-1"));
  const ir = (nodo, ev) => { if (nodo && typeof nodo.focus === "function") { ev.preventDefault(); nodo.focus(); } };
  // Fase de captura en el fondo: corre antes que el manejador de la ayuda compartida y la reemplaza en los dos bordes.
  const enFondo = (ev) => {
    if (ev.key !== "Tab") return;
    const l = lista();
    if (!l.length) return;
    const activo = doc.activeElement;
    if (!ev.shiftKey && activo === l[l.length - 1]) { ev.stopPropagation(); ir(ayuda, ev); }
    else if (ev.shiftKey && activo === l[0]) { ev.stopPropagation(); ir(ayuda, ev); }
  };
  // Desde el botón de ayuda el ciclo vuelve al diálogo.
  const enAyuda = (ev) => {
    if (ev.key !== "Tab") return;
    const l = lista();
    if (!l.length) return;
    ir(ev.shiftKey ? l[l.length - 1] : l[0], ev);
  };
  fondo.addEventListener("keydown", enFondo, true);
  ayuda.addEventListener("keydown", enAyuda);
  return function soltar() {
    if (typeof fondo.removeEventListener === "function") fondo.removeEventListener("keydown", enFondo, true);
    if (typeof ayuda.removeEventListener === "function") ayuda.removeEventListener("keydown", enAyuda);
    soltarBase();
  };
}

function boton(doc, texto, clase, alClick) {
  const b = crear(doc, "button", clase, texto);
  b.type = "button";
  if (alClick) b.addEventListener("click", alClick);
  return b;
}

/** Botón de dos toques: el primero lo arma, el segundo ejecuta. Se desarma solo a los 4 segundos. */
function botonDosToques(app, rotulo, rotuloArmado, accion) {
  const { doc, win } = app;
  const b = boton(doc, rotulo, "peligro-texto", null);
  let armado = false;
  let reloj = 0;
  b.addEventListener("click", () => {
    if (!armado) {
      armado = true;
      b.textContent = rotuloArmado;
      reloj = win.setTimeout(() => { armado = false; b.textContent = rotulo; }, 4000);
      return;
    }
    win.clearTimeout(reloj);
    armado = false;
    b.textContent = rotulo;
    Promise.resolve().then(accion).catch(() => app.aviso("error", "No se pudo completar la acción."));
  });
  return b;
}

function descargarBlob(app, nombre, blob) {
  const { doc, win } = app;
  const url = win.URL.createObjectURL(blob);
  const a = doc.createElement("a");
  a.href = url;
  a.download = nombre;
  a.className = "oculto";
  doc.body.appendChild(a);
  a.click();
  doc.body.removeChild(a);
  win.setTimeout(() => win.URL.revokeObjectURL(url), 4000);
}

function fechaLegible(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso || "").slice(0, 16).replace("T", " ");
  try {
    return d.toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
  } catch (_) {
    return d.toISOString().slice(0, 16).replace("T", " ");
  }
}

// ---------------------------------------------------------------------------
// Servicio y pantalla

/**
 * Crea el servicio de grabación de la aplicación. `deps` es solo para pruebas:
 * { crearAlmacen, crearMotor }.
 * Devuelve { vista, botonSesion, botonNota, marcarPico, revisarIncompletas, servicio }.
 */
export function iniciarGrabaciones(app, deps = {}) {
  const { doc, win, estado } = app;

  let almacenPromesa = null;
  function obtenerAlmacen() {
    if (!almacenPromesa) {
      almacenPromesa = Promise.resolve()
        .then(() => (deps.crearAlmacen || crearAlmacenGrabaciones)())
        .catch((err) => { almacenPromesa = null; throw err; });
    }
    return almacenPromesa;
  }

  const oyentes = new Set();
  function notificar(ev) {
    for (const cb of Array.from(oyentes)) {
      try { cb(ev); } catch (_) { /* un oyente roto no detiene a los demás */ }
    }
  }

  let barra = null;
  let persistencia = null;

  // ----- barra fija «Grabando» -----
  function construirBarra() {
    if (barra) return barra;
    const raiz = crear(doc, "div", "barra-grabando");
    raiz.id = "barraGrabacion";
    raiz.setAttribute("role", "region");
    raiz.setAttribute("aria-label", "Grabación en curso");
    raiz.hidden = true;
    const fila = crear(doc, "div", "barra-fila");
    const punto = crear(doc, "span", "punto-grabando");
    punto.setAttribute("aria-hidden", "true");
    const rotulo = crear(doc, "strong", null, "Grabando");
    const crono = crear(doc, "span", "barra-crono", "0:00");
    crono.setAttribute("role", "timer");
    const nota = doc.createElement("input");
    nota.type = "text";
    nota.maxLength = MAX_NOTA_MARCA;
    nota.placeholder = "Texto de la marca (opcional)";
    nota.setAttribute("aria-label", "Texto de la marca");
    const bMarcar = boton(doc, "Marcar momento", "ghost", () => {
      revisarTextoLibre(app, doc, "grabaciones", nota.value);
      const m = motor.marcar({ tipo: "manual", nota: nota.value });
      nota.value = "";
      if (m) mensaje("Marca guardada en " + formatoDuracion(m.t_ms) + ".");
    });
    const bDetener = boton(doc, "Detener", "btn-detener", () => { detener(); });
    const msg = crear(doc, "div", "nota barra-mensaje", "");
    agregar(fila, punto, rotulo, crono, bMarcar, bDetener);
    agregar(raiz, fila, nota, msg);
    doc.body.appendChild(raiz);
    barra = { raiz, crono, msg, bDetener, nota };
    return barra;
  }

  function mensaje(texto) {
    if (barra) barra.msg.textContent = texto;
  }

  function mostrarBarra(visible) {
    const b = construirBarra();
    b.raiz.hidden = !visible;
    doc.body.classList.toggle("grabando", visible);
    if (visible) {
      b.crono.textContent = "0:00";
      b.nota.value = "";
      b.bDetener.disabled = false;
      mensaje(TEXTOS_GRABACION.aviso_android);
    }
  }

  async function detener() {
    if (!motor.activa()) return;
    if (barra) barra.bDetener.disabled = true;
    try {
      await motor.detener();
    } catch (err) {
      mensaje(mensajeDeError(err));
      if (barra) barra.bDetener.disabled = false;
    }
  }

  const AVISOS_FIJOS = ["segundo_plano", "silencio", "interrumpida", "sin_espacio", "error_almacen", "maximo", "sin_pantalla_activa"];
  const TEXTO_FIN = {
    interrumpida: TEXTOS_GRABACION.interrumpida, error: TEXTOS_GRABACION.interrumpida,
    maximo: TEXTOS_GRABACION.maximo, sin_espacio: TEXTOS_GRABACION.sin_espacio,
    error_almacen: TEXTOS_GRABACION.error_almacen,
  };

  function alEvento(ev) {
    if (!ev) return;
    if (ev.tipo === "inicio") {
      mostrarBarra(true);
      app.aviso("grabacion", "");
    } else if (ev.tipo === "tick") {
      if (barra) barra.crono.textContent = formatoDuracion(ev.ms);
    } else if (ev.tipo === "aviso") {
      if (ev.codigo === "sonido_vuelve") {
        app.aviso("grabacion", "");
        mensaje(TEXTOS_GRABACION.aviso_android);
      } else if (ev.mensaje) {
        mensaje(ev.mensaje);
        if (AVISOS_FIJOS.includes(ev.codigo)) app.aviso("grabacion", ev.mensaje);
      }
    } else if (ev.tipo === "pantalla") {
      if (ev.activa) app.aviso("grabacion", "");
    } else if (ev.tipo === "cuota") {
      app.aviso("cuota", ev.mensaje);
    } else if (ev.tipo === "terminada") {
      mostrarBarra(false);
      app.aviso("grabacion", TEXTO_FIN[ev.motivo] || "");
      if (ev.motivo === "usuario" && ev.ficha) {
        app.aviso("grabacion_ok", "Grabación guardada en este aparato.");
        win.setTimeout(() => app.aviso("grabacion_ok", ""), 6000);
      }
    } else if (ev.tipo === "error") {
      mostrarBarra(false);
      app.aviso("grabacion", ev.mensaje || ERRORES_GRABACION.ENSAMBLADO_FALLIDO);
    }
    notificar(ev);
    if (ev.tipo === "terminada" || ev.tipo === "error") {
      revisarIncompletas().catch(() => {});
      if (vistaActiva()) vista.repintar();
    }
  }

  const motor = (deps.crearMotor || crearGrabadorAudio)({
    obtenerAlmacen, documento: doc, ventana: win, alEvento,
  });

  // ----- consentimiento -----
  async function confirmarConsentimiento() {
    const almacen = await obtenerAlmacen();
    let ocultar = false;
    try { ocultar = (await almacen.leerPreferencia(PREF_CONSENTIMIENTO)) === true; } catch (_) { ocultar = false; }
    if (ocultar) return true;
    return new Promise((resolver) => {
      const fondo = crear(doc, "div", "dialogo-fondo");
      const caja = crear(doc, "div", "dialogo");
      caja.setAttribute("role", "dialog");
      caja.setAttribute("aria-modal", "true");
      caja.setAttribute("aria-labelledby", "dialogoGrabarTitulo");
      const titulo = crear(doc, "h2", null, "Antes de grabar");
      titulo.id = "dialogoGrabarTitulo";
      const texto = crear(doc, "p", null, TEXTOS_GRABACION.consentimiento);
      const l = crear(doc, "label", "casilla");
      const chk = doc.createElement("input");
      chk.type = "checkbox";
      l.appendChild(chk);
      l.appendChild(doc.createTextNode("No volver a mostrar"));
      let soltarFoco = () => {};
      const cerrar = (acepta) => {
        soltarFoco();
        if (fondo.parentNode) fondo.parentNode.removeChild(fondo);
        resolver(acepta);
      };
      const bOk = boton(doc, "Entendido", "btn", async () => {
        if (chk.checked) {
          try { await almacen.guardarPreferencia(PREF_CONSENTIMIENTO, true); } catch (_) { /* se vuelve a preguntar */ }
        }
        cerrar(true);
      });
      const bNo = boton(doc, "Cancelar", "ghost", () => cerrar(false));
      const fila = crear(doc, "div", "fila");
      agregar(fila, bOk, bNo);
      agregar(caja, titulo, texto, l, fila);
      fondo.appendChild(caja);
      doc.body.appendChild(fondo);
      soltarFoco = atraparFocoConAyuda(doc, fondo, caja);
      if (typeof bOk.focus === "function") bOk.focus();
    });
  }

  /** Pide consentimiento, abre el micrófono y empieza. Devuelve null si la persona cancela. */
  async function comenzar(op) {
    if (!soportaAudio({ navigator: win.navigator, MediaRecorder: win.MediaRecorder })) {
      throw new Error("MICROFONO_NO_DISPONIBLE");
    }
    if (motor.activa()) throw new Error("GRABACION_ACTIVA");
    const acepta = await confirmarConsentimiento();
    if (!acepta) return null;
    const r = await motor.iniciar(op);
    pedirPersistencia(win.navigator && win.navigator.storage).then((p) => {
      persistencia = p;
      app.aviso("persistencia_grab", p.soportado && !p.persistente ? TEXTO_PERSISTENCIA_NO : "");
    }).catch(() => {});
    return r;
  }

  // ----- botones para otras pantallas -----
  function crearBotonGrabar(rotulo, origen, obtenerSesionId) {
    const nodo = crear(doc, "div", "bloque-grabar");
    const estadoTxt = crear(doc, "div", "nota", "");
    const b = boton(doc, rotulo, "ghost", null);
    let miId = "";
    const soporta = soportaAudio({ navigator: win.navigator, MediaRecorder: win.MediaRecorder });
    if (!soporta) {
      b.disabled = true;
      estadoTxt.textContent = "Este navegador no permite grabar audio.";
    }
    b.addEventListener("click", async () => {
      estadoTxt.textContent = "";
      b.disabled = true;
      try {
        const sid = origen === "nota" ? "" : (typeof obtenerSesionId === "function" ? obtenerSesionId() : "");
        const r = await comenzar({ origen, sesion_id: sid });
        if (r) { miId = r.id; estadoTxt.textContent = "Grabando. Detén desde la barra fija."; }
        else b.disabled = false;
      } catch (err) {
        estadoTxt.textContent = mensajeDeError(err);
        b.disabled = !soporta ? true : false;
      }
    });
    oyentes.add((ev) => {
      if (!soporta) return;
      if (ev.tipo === "inicio") b.disabled = true;
      if (ev.tipo === "terminada" || ev.tipo === "error") {
        b.disabled = false;
        if (miId && ev.ficha && ev.ficha.id === miId) {
          estadoTxt.textContent = "Grabación guardada. La ves en la pestaña Grabaciones.";
          miId = "";
        } else if (miId && ev.tipo === "error") {
          estadoTxt.textContent = ev.mensaje || "";
          miId = "";
        }
      }
    });
    agregar(nodo, b, estadoTxt);
    return nodo;
  }

  function botonSesion(origen, obtenerSesionId) {
    const o = origen === "sesion_profunda" ? "sesion_profunda" : "sesion_corta";
    return crearBotonGrabar("Grabar sesión", o, obtenerSesionId);
  }

  function botonNota() {
    return crearBotonGrabar("Nota de voz", "nota", null);
  }

  /** Reutiliza los picos de pulso que ya genera el monitor: solo si se graba una sesión profunda. */
  function marcarPico(marca) {
    const e = motor.estado();
    if (!e.activa || e.origen !== "sesion_profunda") return null;
    return motor.marcar({ tipo: "pico", fc: marca && marca.fc, nota: marca && marca.nota });
  }

  // ----- grabaciones incompletas -----
  async function revisarIncompletas() {
    let n = 0;
    try {
      const almacen = await obtenerAlmacen();
      const e = motor.estado();
      n = (await almacen.listarIncompletas(e.activa ? e.id : undefined)).length;
    } catch (_) {
      n = 0;
    }
    app.aviso("grabaciones_incompletas", n > 0
      ? (n === 1 ? "Hay una grabación incompleta." : "Hay " + n + " grabaciones incompletas.") +
        " Abre la pestaña Grabaciones para recuperarla o descartarla."
      : "");
    return n;
  }

  // ----- pantalla «Grabaciones» -----
  const vistaNodo = doc.getElementById("view-grabaciones");
  const panelInfo = crear(doc, "section", "panel");
  const panelIncompletas = crear(doc, "section", "panel oculto");
  const panelEspacio = crear(doc, "section", "panel");
  const panelRespaldo = crear(doc, "section", "panel");
  const lista = crear(doc, "div");
  const urlsAbiertas = new Set();
  let turno = 0;

  agregar(panelInfo,
    crear(doc, "h2", null, "Grabaciones"),
    crear(doc, "p", "nota", TEXTO_PRIVACIDAD),
    crear(doc, "p", "nota", "Sin dictado ni transcripción: solo se guarda el sonido."),
    botonNota());

  const textoEspacio = crear(doc, "div", "nota", "");
  const textoPersistencia = crear(doc, "div", "nota", "");
  const textoAlertaEspacio = crear(doc, "div", "aviso-neutro oculto", TEXTOS_GRABACION.cuota);
  const bPersistir = boton(doc, "Pedir almacenamiento permanente", "ghost", async () => {
    const r = await pedirPersistencia(win.navigator && win.navigator.storage);
    persistencia = r;
    pintarPersistencia();
  });
  agregar(panelEspacio, crear(doc, "h3", null, "Espacio"), textoEspacio, textoAlertaEspacio, textoPersistencia, bPersistir);

  const textoLista = crear(doc, "div", "nota", "");
  const bLista = boton(doc, "Descargar lista (sin audio)", "ghost", async () => {
    try {
      const items = await cargarItems();
      const cuerpo = {
        formato: "autoterapia-grabaciones-metadatos",
        version: 1,
        exportado: new Date().toISOString(),
        grabaciones: items.map((i) => ({
          id: i.ficha.id, tipo: i.tipo, origen: i.ficha.origen || "", sesion_id: i.ficha.sesion_id || "",
          etiqueta: i.ficha.etiqueta || "", creado: i.ficha.creado, mime: i.ficha.mime || "",
          duracion_ms: i.ficha.duracion_ms, bytes: i.ficha.bytes, marcas: i.ficha.marcas || [],
        })),
      };
      descargarBlob(app, "autoterapia_grabaciones_lista_" + new Date().toISOString().slice(0, 10) + ".json",
        new win.Blob([JSON.stringify(cuerpo)], { type: "application/json" }));
      textoLista.textContent = "Lista descargada. No incluye el audio ni el video.";
    } catch (_) { textoLista.textContent = "No se pudo crear la lista."; }
  });
  agregar(panelRespaldo, crear(doc, "h3", null, "Respaldo"), crear(doc, "p", "nota", TEXTO_RESPALDO), bLista, textoLista);

  if (vistaNodo) agregar(vistaNodo, panelInfo, panelIncompletas, panelEspacio, panelRespaldo,
    crear(doc, "h2", "titulo-seccion", "Mis grabaciones"), lista);

  function vistaActiva() {
    return Boolean(vistaNodo && vistaNodo.classList.contains("on"));
  }

  function pintarPersistencia() {
    const p = persistencia;
    if (!p) { textoPersistencia.textContent = "Almacenamiento permanente: sin consultar."; return; }
    if (!p.soportado) textoPersistencia.textContent = "Este navegador no permite pedir almacenamiento permanente. Descarga los archivos importantes.";
    else if (p.persistente) textoPersistencia.textContent = "Almacenamiento permanente: concedido.";
    else textoPersistencia.textContent = "Almacenamiento permanente: no concedido. " + TEXTO_PERSISTENCIA_NO;
  }

  async function pintarEspacio() {
    const c = await leerCuota(win.navigator && win.navigator.storage);
    if (!c.soportado || c.cuota === null) textoEspacio.textContent = "Este navegador no informa el espacio.";
    else textoEspacio.textContent = "En uso: " + formatoTamano(c.usado) + " de " + formatoTamano(c.cuota) + " disponibles para esta aplicación.";
    textoAlertaEspacio.classList.toggle("oculto", !c.alerta);
    if (!persistencia) persistencia = await leerPersistencia(win.navigator && win.navigator.storage);
    pintarPersistencia();
  }

  async function cargarItems() {
    const items = [];
    try {
      const almacen = await obtenerAlmacen();
      for (const f of await almacen.listarFichas()) {
        if (f.estado === "lista") items.push({ tipo: "audio", ficha: f });
      }
      let videos = [];
      try {
        const av = await crearAlmacenVideos();
        try { videos = await av.listar(); } finally { av.cerrar(); }
      } catch (_) { videos = []; }
      for (const v of videos) {
        let etiqueta = "";
        try { etiqueta = (await almacen.leerPreferencia(PREF_ETIQUETA_VIDEO + v.id)) || ""; } catch (_) { etiqueta = ""; }
        items.push({ tipo: "video", ficha: { ...v, tipo: "video", origen: "sesion_profunda", etiqueta } });
      }
    } catch (_) { /* sin almacén, lista vacía */ }
    items.sort((a, b) => (a.ficha.creado < b.ficha.creado ? 1 : a.ficha.creado > b.ficha.creado ? -1 : 0));
    return items;
  }

  function liberarUrls() {
    for (const u of urlsAbiertas) { try { win.URL.revokeObjectURL(u); } catch (_) { /* nada */ } }
    urlsAbiertas.clear();
  }

  async function reproducir(item, caja) {
    vaciar(caja);
    liberarUrls();
    let blob = null;
    try {
      if (item.tipo === "video") {
        const av = await crearAlmacenVideos();
        try { const r = await av.obtener(item.ficha.id); blob = r ? r.blob : null; } finally { av.cerrar(); }
      } else {
        const almacen = await obtenerAlmacen();
        const r = await almacen.obtenerArchivo(item.ficha.id);
        blob = r ? r.blob : null;
      }
    } catch (_) { blob = null; }
    if (!blob) { caja.appendChild(crear(doc, "div", "nota", "El archivo ya no está en este aparato.")); return; }
    const url = win.URL.createObjectURL(blob);
    urlsAbiertas.add(url);
    const medio = doc.createElement(item.tipo === "video" ? "video" : "audio");
    medio.controls = true;
    medio.setAttribute("playsinline", "");
    medio.src = url;
    let liberada = false;
    const liberar = () => {
      if (liberada) return;
      liberada = true;
      urlsAbiertas.delete(url);
      try { win.URL.revokeObjectURL(url); } catch (_) { /* nada */ }
    };
    medio.addEventListener("ended", () => {
      liberar();
      vaciar(caja);
      caja.appendChild(crear(doc, "div", "nota", "Reproducción terminada."));
    });
    medio.addEventListener("error", () => {
      liberar();
      vaciar(caja);
      caja.appendChild(crear(doc, "div", "nota", "No se pudo reproducir este archivo."));
    });
    caja.appendChild(medio);
    caja.appendChild(boton(doc, "Cerrar", "enlace", () => {
      try { medio.pause(); } catch (_) { /* nada */ }
      liberar();
      vaciar(caja);
    }));
    if (typeof medio.play === "function") {
      try { const p = medio.play(); if (p && typeof p.catch === "function") p.catch(() => {}); } catch (_) { /* el control manual sigue */ }
    }
  }

  async function descargarItem(item) {
    let blob = null;
    if (item.tipo === "video") {
      const av = await crearAlmacenVideos();
      try { const r = await av.obtener(item.ficha.id); blob = r ? r.blob : null; } finally { av.cerrar(); }
    } else {
      const r = await (await obtenerAlmacen()).obtenerArchivo(item.ficha.id);
      blob = r ? r.blob : null;
    }
    if (!blob) { app.aviso("error", "El archivo ya no está en este aparato."); return; }
    descargarBlob(app, nombreArchivo(item.ficha), blob);
  }

  async function eliminarItem(item) {
    const almacen = await obtenerAlmacen();
    if (item.tipo === "video") {
      const av = await crearAlmacenVideos();
      try { await av.eliminar(item.ficha.id); } finally { av.cerrar(); }
      try { await almacen.borrarPreferencia(PREF_ETIQUETA_VIDEO + item.ficha.id); } catch (_) { /* nada */ }
    } else {
      await almacen.eliminar(item.ficha.id);
    }
    await vista.repintar();
  }

  async function guardarEtiqueta(item, texto) {
    const almacen = await obtenerAlmacen();
    if (item.tipo === "video") await almacen.guardarPreferencia(PREF_ETIQUETA_VIDEO + item.ficha.id, limpiarEtiqueta(texto));
    else await almacen.renombrar(item.ficha.id, texto);
    await vista.repintar();
  }

  function tarjetaItem(item) {
    const f = item.ficha;
    const porDefecto = f.origen && ETIQUETA_ORIGEN[f.origen] ? ETIQUETA_ORIGEN[f.origen] : "Grabación";
    const t = crear(doc, "div", "tarjeta");
    const cab = crear(doc, "div");
    cab.appendChild(crear(doc, "strong", null, f.etiqueta || porDefecto));
    cab.appendChild(crear(doc, "span", "sub", fechaLegible(f.creado)));
    t.appendChild(cab);
    const fila = (r, v) => { if (v) { const p = crear(doc, "div", "linea"); p.appendChild(crear(doc, "b", null, r + ": ")); p.appendChild(crear(doc, "span", null, v)); t.appendChild(p); } };
    fila("Tipo", item.tipo === "video" ? "Video" : "Audio");
    fila("Duración", formatoDuracion(f.duracion_ms));
    fila("Tamaño", formatoTamano(f.bytes));
    fila("Sesión", describirVinculo(f, { sesiones: estado.datos.sesiones, sesion_corta: estado.datos.sesion_corta }));
    if (f.recuperada) fila("Nota", "recuperada tras una interrupción");
    else if (f.interrumpida) fila("Nota", "la grabación se interrumpió");

    const caja = crear(doc, "div", "reproductor");
    const editor = crear(doc, "div");
    const cuerpoMarcas = crear(doc, "div", "oculto");
    const marcas = Array.isArray(f.marcas) ? f.marcas : [];
    for (const m of marcas) {
      cuerpoMarcas.appendChild(crear(doc, "div", "fila-texto",
        formatoDuracion(m.t_ms) + " · " + (ETIQUETA_MARCA[m.tipo] || "Marca") + (m.nota ? " · " + m.nota : "")));
    }
    const bMarcas = marcas.length
      ? boton(doc, "Ver marcas (" + marcas.length + ")", "enlace", () => {
        const abierto = !cuerpoMarcas.classList.contains("oculto");
        cuerpoMarcas.classList.toggle("oculto", abierto);
        bMarcas.textContent = abierto ? "Ver marcas (" + marcas.length + ")" : "Ocultar marcas";
      })
      : null;

    const bRenombrar = boton(doc, "Renombrar", "ghost", () => {
      vaciar(editor);
      const i = doc.createElement("input");
      i.type = "text";
      i.maxLength = MAX_ETIQUETA;
      i.value = f.etiqueta || "";
      i.setAttribute("aria-label", "Nueva etiqueta");
      const guardar = boton(doc, "Guardar nombre", "ghost", () => {
        revisarTextoLibre(app, doc, "grabaciones", i.value);
        guardarEtiqueta(item, i.value).catch(() => app.aviso("error", "No se pudo guardar el nombre."));
      });
      const cancelar = boton(doc, "Cancelar", "enlace", () => vaciar(editor));
      const fi = crear(doc, "div", "fila");
      agregar(fi, guardar, cancelar);
      agregar(editor, i, fi);
      if (typeof i.focus === "function") i.focus();
    });
    const bPlay = boton(doc, "Reproducir", "ghost", () => { reproducir(item, caja); });
    const bBajar = boton(doc, "Descargar", "ghost", () => { descargarItem(item).catch(() => app.aviso("error", "No se pudo descargar.")); });
    const filaBotones = crear(doc, "div", "fila");
    agregar(filaBotones, bPlay, bRenombrar, bBajar);
    agregar(t, filaBotones, caja, editor, bMarcas, cuerpoMarcas,
      botonDosToques(app, "Eliminar", "Toca otra vez para eliminar definitivamente", () => eliminarItem(item)));
    return t;
  }

  function tarjetaIncompleta(f) {
    const t = crear(doc, "div", "tarjeta");
    const cab = crear(doc, "div");
    cab.appendChild(crear(doc, "strong", null, "Grabación incompleta"));
    cab.appendChild(crear(doc, "span", "sub", fechaLegible(f.creado)));
    t.appendChild(cab);
    const resumen = crear(doc, "div", "linea",
      "Se alcanzó a guardar cerca de " + formatoDuracion(f.duracion_ms) + " (" + formatoTamano(f.bytes) + ").");
    const mensajeFila = crear(doc, "div", "nota", "");
    const bRecuperar = boton(doc, "Recuperar", "ghost", async () => {
      bRecuperar.disabled = true;
      try {
        const almacen = await obtenerAlmacen();
        await almacen.ensamblar(f.id, { recuperada: true });
        mensajeFila.textContent = "Recuperada.";
      } catch (err) {
        if (err && err.message === "SIN_DATOS") {
          try { (await obtenerAlmacen()).eliminar(f.id); } catch (_) { /* nada */ }
          mensajeFila.textContent = "No había datos que recuperar. Se quitó el registro vacío.";
        } else {
          mensajeFila.textContent = ERRORES_GRABACION.ENSAMBLADO_FALLIDO;
          bRecuperar.disabled = false;
          return;
        }
      }
      await revisarIncompletas();
      await vista.repintar();
    });
    const bDescartar = botonDosToques(app, "Descartar", "Toca otra vez para descartar definitivamente", async () => {
      await (await obtenerAlmacen()).eliminar(f.id);
      await revisarIncompletas();
      await vista.repintar();
    });
    const fila = crear(doc, "div", "fila");
    agregar(fila, bRecuperar, bDescartar);
    agregar(t, resumen, fila, mensajeFila);
    return t;
  }

  const vista = {
    async repintar() {
      const mio = ++turno;
      liberarUrls();
      let incompletas = [];
      let items = [];
      try {
        const almacen = await obtenerAlmacen();
        const e = motor.estado();
        incompletas = await almacen.listarIncompletas(e.activa ? e.id : undefined);
        items = await cargarItems();
      } catch (err) {
        if (mio === turno) {
          vaciar(lista);
          lista.appendChild(crear(doc, "div", "vacio", mensajeDeError(err)));
        }
        return;
      }
      if (mio !== turno) return;
      vaciar(panelIncompletas);
      panelIncompletas.classList.toggle("oculto", incompletas.length === 0);
      if (incompletas.length) {
        panelIncompletas.appendChild(crear(doc, "h2", null, "Para recuperar"));
        panelIncompletas.appendChild(crear(doc, "p", "nota",
          "La aplicación se cerró o falló mientras grababa. Puedes armar el audio con lo que alcanzó a guardarse."));
        for (const f of incompletas) panelIncompletas.appendChild(tarjetaIncompleta(f));
      }
      vaciar(lista);
      if (!items.length) lista.appendChild(crear(doc, "div", "vacio", "Aún no hay grabaciones."));
      for (const i of items) lista.appendChild(tarjetaItem(i));
      await pintarEspacio();
    },
  };

  return { vista, botonSesion, botonNota, marcarPico, revisarIncompletas, servicio: { motor, comenzar, obtenerAlmacen, detener } };
}

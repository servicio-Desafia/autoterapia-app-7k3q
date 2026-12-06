// ui-audio-guia.js · Reproductor de la guía en audio de una práctica del Taller.
// Sin red salvo leer el manifiesto propio (mismo origen, cubierto por connect-src 'self'). Elemento audio nativo.
// Todo texto entra con textContent. No guarda nada. La voz es sintética y se declara siempre.
// Regla dura: con un tema de carga pesada no se ofrece audio. Con pausa activa solo audios de prácticas suaves.

import { NIVELES_POR_ZONA, PRACTICAS_TALLER } from "./taller-datos.js";
import { puedeAbrir } from "./taller.js";
import { crearGuardiaCrisis } from "./ui-crisis.js";

export const URL_MANIFIESTO = "./audio/manifiesto.json";
export const BASE_AUDIO = "./audio/";
export const TEXTO_SINTETICO = "Contenido sintético (voz generada por computador)";
export const TEXTO_BORRADOR = "Borrador pendiente de revisión de tu psicólogo";
export const TEXTO_MALESTAR = "Si en algún momento no te sientes bien, detén la práctica y busca a tu psicólogo o a una persona de confianza.";
export const TEXTO_NO_CARGA = "No se pudo cargar el audio. Lee el guion en pantalla.";
export const TEXTO_NO_SONAR = "El aparato no dejó sonar el audio. Toca Iniciar otra vez.";
export const TEXTO_BOTON_MAL = "No me siento bien";

const RX_ARCHIVO = /^[a-z0-9_]{3,60}\.ogg$/;
const RX_ID = /^[a-z][a-z0-9_]{2,39}$/;
const esObjeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function normalizar(v) {
  if (typeof v !== "string") return "";
  return v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[_\s]+/g, " ").trim();
}
const dado = (v) => v !== undefined && v !== null && v !== "";

/** Valida el manifiesto de audios. Devuelve la lista limpia de entradas (descarta las mal formadas). */
export function entradasValidas(m) {
  if (!esObjeto(m) || !Array.isArray(m.audios)) return [];
  return m.audios.filter((a) => esObjeto(a) && RX_ID.test(a.id_practica || "") && RX_ARCHIVO.test(a.archivo || "")
    && typeof a.duracion_s === "number" && Number.isFinite(a.duracion_s) && a.duracion_s > 0
    && a.rotulo === "contenido sintético" && typeof a.estado === "string" && a.estado !== "");
}

export function audioDe(manifiesto, idPractica) {
  return entradasValidas(manifiesto).find((a) => a.id_practica === idPractica) || null;
}

const CACHE = new WeakMap();

/** Lee el manifiesto una sola vez por ventana. Si no hay red local o falla, devuelve null (sin audio, la práctica sigue igual). */
export function cargarManifiesto(win) {
  if (!win || typeof win.fetch !== "function") return Promise.resolve(null);
  if (CACHE.has(win)) return CACHE.get(win);
  const promesa = Promise.resolve()
    .then(() => win.fetch(URL_MANIFIESTO))
    .then((r) => (r && r.ok ? r.json() : null))
    .catch(() => null)
    .then((m) => { if (m === null) CACHE.delete(win); return m; });
  CACHE.set(win, promesa);
  return promesa;
}

function enCargaPesada(ctx) {
  const zona = dado(ctx.zona) ? normalizar(ctx.zona) : "";
  if (zona === "carga pesada") return true;
  if (dado(ctx.nivel)) {
    const n = normalizar(ctx.nivel);
    if (NIVELES_POR_ZONA.carga_pesada.some((x) => normalizar(x) === n)) return true;
  }
  return false;
}

/** ¿Se puede ofrecer el audio de esta práctica en este contexto? Ante la duda, no. */
export function audioPermitido(practica, contexto = {}) {
  const ctx = esObjeto(contexto) ? contexto : {};
  if (!esObjeto(practica)) return { ok: false, motivo: "invalida" };
  if (enCargaPesada(ctx)) return { ok: false, motivo: "carga_pesada" };
  const v = puedeAbrir(practica, ctx);
  if (!v.ok) return { ok: false, motivo: v.motivo };
  if (ctx.pausa_activa === true && practica.intensidad !== "suave") return { ok: false, motivo: "pausa" };
  return { ok: true, motivo: "" };
}

export function formatoTiempo(s) {
  const n = Math.max(0, Math.round(Number.isFinite(s) ? s : 0));
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}

function crear(doc, tag, clase, texto) {
  const e = doc.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined && texto !== null) e.textContent = texto;
  return e;
}
function boton(doc, texto, clase, alClick) {
  const b = crear(doc, "button", clase, texto);
  b.type = "button";
  b.addEventListener("click", alClick);
  return b;
}

/**
 * montarAudioGuia(contenedor, contexto)
 *  contexto: { doc, win?, app?, practica, ctx?, entrada | manifiesto, catalogo?, alTerminar? }
 *  Devuelve { ok, motivo, detener(), destruir(), estado() }. Si no se permite el audio, no crea nada.
 */
export function montarAudioGuia(contenedor, contexto = {}) {
  const c = esObjeto(contexto) ? contexto : {};
  const doc = c.doc || (c.app && c.app.doc);
  const practica = c.practica;
  const nulo = (motivo) => ({ ok: false, motivo, detener() {}, destruir() {}, estado: () => "sin_audio" });
  if (!contenedor || !doc) return nulo("sin_contenedor");
  const catalogo = Array.isArray(c.catalogo) ? c.catalogo : PRACTICAS_TALLER;
  const p = esObjeto(practica) ? practica : null;
  if (!p || !catalogo.some((x) => x && x.id === p.id)) return nulo("invalida");
  const veredicto = audioPermitido(p, c.ctx);
  if (!veredicto.ok) return nulo(veredicto.motivo);
  const entrada = c.entrada || audioDe(c.manifiesto, p.id);
  if (!entrada || !entradasValidas({ audios: [entrada] }).length || entrada.id_practica !== p.id) return nulo("sin_audio");

  const win = c.win || (c.app && c.app.win) || null;
  const audio = doc.createElement("audio");
  audio.preload = "metadata";
  audio.src = BASE_AUDIO + entrada.archivo;

  let duracion = entrada.duracion_s;
  let estado = "listo";
  let vivo = true;

  const caja = crear(doc, "section", "tl-ag-reproductor");
  caja.setAttribute("aria-label", "Guía en audio");
  caja.appendChild(crear(doc, "h3", null, "Escuchar la guía"));
  caja.appendChild(crear(doc, "p", "tl-ag-aviso tl-ag-sintetico", TEXTO_SINTETICO));
  caja.appendChild(crear(doc, "p", "tl-ag-aviso tl-ag-borrador", TEXTO_BORRADOR));
  caja.appendChild(crear(doc, "p", "tl-ag-aviso tl-ag-malestar", TEXTO_MALESTAR));

  const tiempo = crear(doc, "p", "tl-ag-tiempo");
  tiempo.setAttribute("role", "timer");
  const barra = doc.createElement("input");
  barra.type = "range";
  barra.min = "0";
  barra.step = "1";
  barra.value = "0";
  barra.className = "tl-ag-barra";
  barra.setAttribute("aria-label", "Posición del audio");
  const mensaje = crear(doc, "p", "tl-ag-mensaje");
  mensaje.setAttribute("role", "status");

  function pintarTiempo() {
    const t = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    tiempo.textContent = formatoTiempo(t) + " de " + formatoTiempo(duracion);
    barra.max = String(Math.round(duracion));
    barra.value = String(Math.round(Math.min(t, duracion)));
  }

  const iniciar = boton(doc, "Iniciar", "tl-ag-btn tl-ag-iniciar", () => {
    if (!vivo) return;
    if (estado === "sonando") { audio.pause(); return; }
    mensaje.textContent = "";
    let r;
    try { r = audio.play(); } catch (_) { r = null; mensaje.textContent = TEXTO_NO_SONAR; }
    if (r && typeof r.catch === "function") r.catch(() => { if (vivo && estado !== "error") mensaje.textContent = TEXTO_NO_SONAR; });
  });
  // Detener: siempre visible, siempre activo, nunca se oculta ni se deshabilita.
  function detener() {
    try { audio.pause(); } catch (_) { /* sin audio */ }
    try { audio.currentTime = 0; } catch (_) { /* sin audio */ }
    if (estado !== "error") estado = "detenido";
    iniciar.textContent = "Iniciar";
    pintarTiempo();
  }
  const parar = boton(doc, "Detener", "tl-ag-btn tl-ag-detener", detener);
  parar.setAttribute("aria-label", "Detener el audio");

  const guardia = () => (c.app && c.app.guardiaCrisis && typeof c.app.guardiaCrisis.mostrar === "function"
    ? c.app.guardiaCrisis : crearGuardiaCrisis({ doc }));
  const mal = boton(doc, TEXTO_BOTON_MAL, "tl-ag-btn tl-ag-mal", () => {
    detener();
    try { guardia().mostrar("boton_ayuda", []); } catch (_) { /* el audio ya está detenido */ }
  });

  barra.addEventListener("change", () => {
    const v = Number(barra.value);
    if (Number.isFinite(v)) { try { audio.currentTime = Math.min(Math.max(0, v), duracion); } catch (_) { /* aún sin metadatos */ } }
    pintarTiempo();
  });
  audio.addEventListener("loadedmetadata", () => {
    if (Number.isFinite(audio.duration) && audio.duration > 0) duracion = audio.duration;
    pintarTiempo();
  });
  audio.addEventListener("timeupdate", pintarTiempo);
  audio.addEventListener("playing", () => { estado = "sonando"; iniciar.textContent = "Pausar"; });
  audio.addEventListener("pause", () => { if (estado === "sonando") { estado = "pausado"; iniciar.textContent = "Seguir"; } });
  audio.addEventListener("ended", () => {
    estado = "terminado";
    iniciar.textContent = "Iniciar";
    pintarTiempo();
    if (typeof c.alTerminar === "function") { try { c.alTerminar(); } catch (_) { /* el reproductor no depende del aviso */ } }
  });
  audio.addEventListener("error", () => {
    estado = "error";
    iniciar.disabled = true;
    mensaje.textContent = TEXTO_NO_CARGA;
  });

  const acciones = crear(doc, "div", "tl-ag-acciones");
  acciones.appendChild(iniciar);
  acciones.appendChild(parar);
  caja.appendChild(acciones);
  caja.appendChild(barra);
  caja.appendChild(tiempo);
  caja.appendChild(mensaje);
  caja.appendChild(mal);
  caja.appendChild(audio);
  pintarTiempo();
  contenedor.appendChild(caja);

  // El botón fijo «Necesito ayuda ahora» también detiene el audio.
  const ayuda = typeof doc.getElementById === "function" ? doc.getElementById("ayuda-ahora") : null;
  const alAyuda = () => detener();
  if (ayuda && typeof ayuda.addEventListener === "function") ayuda.addEventListener("click", alAyuda);

  function destruir() {
    if (!vivo) return;
    vivo = false;
    try { audio.pause(); } catch (_) { /* sin audio */ }
    try { audio.removeAttribute("src"); if (typeof audio.load === "function") audio.load(); } catch (_) { /* sin audio */ }
    if (ayuda && typeof ayuda.removeEventListener === "function") ayuda.removeEventListener("click", alAyuda);
    if (caja.parentNode) caja.parentNode.removeChild(caja);
  }

  return { ok: true, motivo: "", detener, destruir, estado: () => estado, audio, win };
}

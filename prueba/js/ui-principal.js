// Cascarón de la aplicación: pestañas, formularios, listas, mapa, revisión, ajustes y sesión con banda.
// Todo el acceso al navegador ocurre dentro de funciones. Importar este módulo en Node no toca el DOM.
// Todo texto entra con textContent. Sin red, sin analítica, sin servicios de terceros.

import {
  NIVELES, ZONAS, GUIA, PRACTICAS, GUION, ACCIONES, ELECCIONES, FUENTES_ESTUDIO,
  ESCALA_BIENESTAR, TEXTOS, conPsicologo,
} from "./datos.js";
import {
  hoy, nuevoId, normalizar, esCargaPesada, idZonaDe, textoGuia, temasPorNivel, paraPsicologo,
  reglaPausa, textoRevision, serieVFC, csvSesiones, rmssd, filtrarRR, conteo,
  normalizarConfig, validarRegistro,
} from "./logica.js";
import { abrirAlmacen } from "./storage.js";
import {
  soportaBluetooth, crearFuentePolar, crearFuenteSimulada, crearMonitorPulso, crearMarcapasos,
} from "./polar.js";
import {
  soportaVideo, crearGrabadora, crearAlmacenVideos, crearRecordatorios, pendientesAlAbrir,
} from "./dispositivo.js";
import { montarSimulador } from "./ui-simulador.js";
import { generarTrazaFisio } from "./sim/fisio.js";
import { iniciarPracticaBanda, VELOCIDAD_SIMULADA } from "./ui-practica-banda.js";
import {
  lineaBase, comparar, lineasTendencia, TITULO_TENDENCIA, TEXTO_TENDENCIA, AVISO_NUMERO, NOMBRES_POSTURA,
} from "./practica-banda.js";
import { PRACTICAS_TALLER } from "./taller-datos.js";
import { practicaPorId } from "./taller.js";
import { iniciarGrabaciones } from "./ui-grabaciones.js";
import { montarHoy, montarLineaTiempo, montarSeguimiento } from "./ui-hoy.js";
import { montarAgenda, montarSesion as montarSesionPsicologo } from "./ui-agenda.js";
import { montarUIPlan, VERSION_TEXTO_CONSENTIMIENTO } from "./ui-plan.js";
import { iniciarTaller } from "./ui-taller.js";
import { montarInstrumentos } from "./ui-instrumentos.js";
import { montarCurso } from "./ui-curso.js";
import { montarDocumentos } from "./ui-documentos.js";
import { montarLector, COLECCIONES_LECTOR } from "./ui-lector.js";
import { montarIntercambio } from "./ui-intercambio.js";
import { crearAlmacenLector, NOMBRE_BD_LECTOR_APP } from "./lector-almacen.js";
import { cargarRuta } from "./curso.js";
import { COLECCIONES_TODAS, COLECCIONES_PROCESO, SOLO_AGREGAR, validarCualquiera } from "./esquema.js";
import { migrar } from "./migracion.js";
import { crearEscritor } from "./escritura.js";
import { crearGuardiaCrisis, conectarBotonAyuda, revisarTextoLibre } from "./ui-crisis.js";
import { crearAlmacenAdjuntos } from "./adjuntos.js";
import { enfocarTitulo, anunciar } from "./accesible.js";
import { vigilarActualizacion, aplicarActualizacion } from "./actualizacion.js";
import { armar as armarPaquete, vistaPrevia as vistaPreviaPaquete, huellaVista, huellaSobre, sellar as sellarPaquete, lineasDeRegistro } from "./paquete.js";

const SVG_NS = "http://www.w3.org/2000/svg";

// Cinco entradas (especificación del proceso, 3.1). Las vistas de la versión 1 conservan su nombre como ruta;
// las nuevas van como «entrada/vista». `clave` es lo que nombra el contenedor `view-<clave>`.
export const ENTRADAS = Object.freeze([
  { id: "hoy", nombre: "Hoy", vistas: [{ ruta: "hoy", clave: "hoy", nombre: "Hoy" }] },
  {
    id: "proceso", nombre: "Proceso", vistas: [
      { ruta: "proceso/plan", clave: "plan", nombre: "Plan y tareas" },
      { ruta: "proceso/recomendaciones", clave: "recomendaciones", nombre: "Recomendaciones" },
      { ruta: "proceso/agenda", clave: "agenda", nombre: "Agenda" },
      { ruta: "proceso/sesion", clave: "sesionps", nombre: "Sesión" },
      { ruta: "proceso/linea", clave: "linea", nombre: "Línea de tiempo" },
      { ruta: "proceso/seguimiento", clave: "seguimiento", nombre: "Seguimiento" },
      { ruta: "proceso/tests", clave: "tests", nombre: "Tests" },
      { ruta: "proceso/documentos", clave: "documentos", nombre: "Documentos" },
      { ruta: "proceso/compartir", clave: "compartir", nombre: "Compartir" },
      { ruta: "proceso/intercambio", clave: "intercambio", nombre: "Devolución y traslado" },
    ],
  },
  {
    id: "practica", nombre: "Práctica", vistas: [
      { ruta: "diario", clave: "diario", nombre: "Diario" },
      { ruta: "corta", clave: "corta", nombre: "Sesión corta" },
      { ruta: "sesion", clave: "sesion", nombre: "Sesión profunda" },
      { ruta: "mapa", clave: "mapa", nombre: "Mapa" },
      { ruta: "revision", clave: "revision", nombre: "Revisión semanal" },
      { ruta: "practica/taller", clave: "taller", nombre: "Taller" },
    ],
  },
  {
    id: "curso", nombre: "Curso", vistas: [
      { ruta: "curso", clave: "curso", nombre: "Curso" },
      { ruta: "estudio", clave: "estudio", nombre: "Estudio" },
    ],
  },
  {
    id: "mas", nombre: "Más", vistas: [
      { ruta: "simulador", clave: "simulador", nombre: "Simulador" },
      { ruta: "grabaciones", clave: "grabaciones", nombre: "Grabaciones" },
      { ruta: "mas/bitacora", clave: "bitacora", nombre: "Bitácora" },
      { ruta: "ajustes", clave: "ajustes", nombre: "Ajustes" },
    ],
  },
]);
// Para qué sirve cada vista, en una línea. Va aparte de ENTRADAS porque una prueba fija el texto de ENTRADAS.
export const DESCRIPCIONES_INDICE = Object.freeze({
  "proceso/plan": "Tareas acordadas con tu psicólogo",
  "proceso/recomendaciones": "Lo que tu psicólogo te sugiere",
  "proceso/agenda": "Citas y recordatorios",
  "proceso/sesion": "Preparar y repasar la cita con tu psicólogo",
  "proceso/linea": "Lo ocurrido, en orden de fechas",
  "proceso/seguimiento": "Cómo han ido tu sueño, tu ánimo y tu cuerpo",
  "proceso/tests": "Cuestionarios que te pide tu psicólogo",
  "proceso/documentos": "Documentos guardados en este aparato",
  "proceso/compartir": "Preparar lo que le envías a tu psicólogo",
  "proceso/intercambio": "Recibir y devolver paquetes con tu psicólogo",
  diario: "Un momento: emoción, creencia y elección",
  corta: "Un ejercicio breve sobre un tema del día",
  sesion: "Práctica larga con lectura del cuerpo",
  mapa: "Dónde caen los temas que has registrado",
  revision: "Repaso de tu semana",
  "practica/taller": "Prácticas guiadas, paso a paso",
  curso: "Los módulos del curso",
  estudio: "Ideas de tus lecturas para aplicar",
  simulador: "Ensayo de conversaciones difíciles",
  grabaciones: "Audios y videos guardados en este aparato",
  "mas/bitacora": "Lo que se compartió y lo que se retiró",
  ajustes: "Recordatorios, respaldo y preferencias",
});
// Avisos que no se cierran a mano: la frase de un paquete se muestra una sola vez y la pausa es una regla.
const AVISOS_FIJOS = new Set(["pausa", "frase"]);
const TODAS_LAS_VISTAS = ENTRADAS.flatMap((e) => e.vistas.map((v) => ({ ...v, entrada: e.id })));
const MAX_RESPALDO_BYTES = 20 * 1024 * 1024;
const TRES_MINUTOS_MS = 180000;
const NIVELES_CARGA_PESADA = ["Vergüenza", "Culpa", "Apatía", "Sufrimiento"];
const DIAS_SEMANA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

const PREFIJOS = { diario: "d_", estudio: "e_", sesiones: "s_", sesion_corta: "c_", bienestar: "b_" };
const CLAVES_GUION = [
  "g_anclas", "g_sensacion", "g_palabra", "g_dialogo", "g_creencia",
  "g_soltado", "g_incondicional", "g_positiva", "g_cambio", "g_accion",
];
const CAMPOS_REGISTRO = {
  diario: ["fecha", "emocion", "nivel", "accion", "creencia", "eleccion"],
  estudio: ["fecha", "fuente", "modulo", "idea", "aplicar"],
  sesiones: [
    "fecha", "tema", "fc_basal", "fc_pico", "fc_cierre", "vfc_basal", "vfc_cierre", "min_pico",
    "estado_antes", "estado_despues", "nivel_inicial", "nivel_final", ...CLAVES_GUION,
    "medicion_comparable", "origen_biometria", "pausada", "video_id",
  ],
  sesion_corta: ["fecha", "tema", "nivel", "sensacion", "palabra", "creencia", "soltado", "accion", "detenida", "nivel_aparecio"],
  bienestar: ["fecha", "sueno", "animo", "nota"],
};

// ---------------------------------------------------------------------------
// Funciones sin DOM
// ---------------------------------------------------------------------------

function resolverRuta(texto) {
  const limpio = typeof texto === "string" ? texto.replace(/^#/, "").trim().toLowerCase() : "";
  if (!limpio) return null;
  const exacta = TODAS_LAS_VISTAS.find((v) => v.ruta === limpio);
  if (exacta) return exacta.ruta;
  const entrada = ENTRADAS.find((e) => e.id === limpio);
  if (entrada) return entrada.vistas[0].ruta;
  const [a, b] = limpio.split("/");
  if (a === "indice") {
    const deIndice = ENTRADAS.find((e) => e.id === b);
    return deIndice ? deIndice.vistas[0].ruta : null;
  }
  const ent = ENTRADAS.find((e) => e.id === a);
  const vista = ent && b ? ent.vistas.find((v) => v.clave === b) : null;
  return vista ? vista.ruta : null;
}

/** "#indice/proceso" → "proceso"; cualquier otro texto → null. Es la ruta del índice de sección de una entrada. */
export function resolverIndice(texto) {
  const limpio = typeof texto === "string" ? texto.replace(/^#/, "").trim().toLowerCase() : "";
  const m = /^indice\/([a-z]+)$/.exec(limpio);
  return m && ENTRADAS.some((e) => e.id === m[1]) ? m[1] : null;
}

/**
 * "#mapa" → "mapa"; "#proceso/agenda" → "proceso/agenda"; "#proceso" → su primera vista.
 * Una ruta vacía o desconocida abre `vistaInicio` (config.vista_inicio); sin ella, "diario".
 */
export function vistaInicial(hash, vistaInicio) {
  return resolverRuta(hash) || resolverRuta(vistaInicio) || "diario";
}

/** Estado en memoria de la aplicación. Sin DOM. */
export function crearEstado() {
  const suscriptores = new Set();
  const estado = {
    envios: { secuencia: 0, huella_sobre: "0".repeat(64), retiros: [], bitacora_hasta: 0 },
    config: normalizarConfig(null),
    datos: { diario: [], estudio: [], sesiones: [], sesion_corta: [], bienestar: [] },
    proceso: Object.fromEntries(COLECCIONES_PROCESO.map((c) => [c, []])),
    almacen: null,
    escritor: null,
    aparato: "",
    rol: "persona",
    suscribirConfig(cb) {
      suscriptores.add(cb);
      return () => { suscriptores.delete(cb); };
    },
    fijarConfig(c) {
      estado.config = normalizarConfig(c);
      for (const cb of Array.from(suscriptores)) {
        try { cb(estado.config); } catch { /* un suscriptor roto no detiene a los demás */ }
      }
    },
  };
  return estado;
}

/** Arma el registro de una colección a partir de los valores del formulario. No valida. */
export function leerFormulario(coleccion, valores, nuevoIdFn, ahora = new Date()) {
  const campos = CAMPOS_REGISTRO[coleccion];
  if (!campos) throw new Error("COLECCION_DESCONOCIDA");
  const v = valores && typeof valores === "object" ? valores : {};
  const texto = (k) => (v[k] === undefined || v[k] === null ? "" : String(v[k]).trim());
  const registro = {};
  registro.id = coleccion === "bienestar" ? "b_" + texto("fecha") : nuevoIdFn(PREFIJOS[coleccion]);
  registro.creado = ahora.toISOString();
  for (const k of campos) registro[k] = texto(k);
  if (coleccion === "sesiones") {
    registro.marcas = Array.isArray(v.marcas)
      ? v.marcas.filter((m) => m && typeof m === "object").map((m) => ({ ...m }))
      : [];
  }
  return registro;
}

/** Puntos de las dos series de la gráfica, dentro del lienzo. Misma escala vertical para las dos. */
export function puntosGrafica(serie, ancho, alto, margen) {
  const filas = Array.isArray(serie) ? serie : [];
  const n = filas.length;
  const todos = [];
  for (const f of filas) { todos.push(Number(f.basal), Number(f.cierre)); }
  const validos = todos.filter((x) => Number.isFinite(x));
  const min = validos.length ? Math.min(...validos) : 0;
  const max = validos.length ? Math.max(...validos) : 0;
  const rango = max - min;
  const utilX = ancho - 2 * margen;
  const utilY = alto - 2 * margen;
  const px = (i) => (n <= 1 ? ancho / 2 : margen + (i * utilX) / (n - 1));
  const py = (valor) => {
    if (!Number.isFinite(valor)) return alto / 2;
    if (rango === 0) return alto / 2;
    return alto - margen - ((valor - min) / rango) * utilY;
  };
  return {
    basal: filas.map((f, i) => [px(i), py(Number(f.basal))]),
    cierre: filas.map((f, i) => [px(i), py(Number(f.cierre))]),
  };
}

function dosDigitos(n) { return String(n).padStart(2, "0"); }

/** Milisegundos → "m:ss". */
function minutoSegundo(ms) {
  const total = Math.max(0, Math.floor(Number(ms) / 1000));
  return Math.floor(total / 60) + ":" + dosDigitos(total % 60);
}

function entero(x) {
  return typeof x === "number" && Number.isFinite(x) ? String(Math.round(x)) : "";
}

// ---------------------------------------------------------------------------
// Ayudas de DOM (solo se llaman desde iniciar y sus vistas)
// ---------------------------------------------------------------------------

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

function boton(doc, texto, clase, alClick) {
  const b = crear(doc, "button", clase, texto);
  b.type = "button";
  if (alClick) b.addEventListener("click", alClick);
  return b;
}

function crearAviso(doc, clave, texto, cerrar, accion) {
  const clase = clave === "error" ? "aviso-error" : AVISOS_FIJOS.has(clave) ? "aviso-pausa" : "aviso-estado";
  const caja = crear(doc, "div", "aviso " + clase);
  if (clave === "error") caja.setAttribute("role", "alert");
  agregar(caja, crear(doc, "span", "aviso-texto", texto));
  if (accion && typeof accion.hacer === "function") agregar(caja, boton(doc, accion.texto, "btn", accion.hacer));
  if (!AVISOS_FIJOS.has(clave)) agregar(caja, boton(doc, clave === "error" ? "Cerrar" : "Entendido", "ghost", cerrar));
  return caja;
}

function opcion(doc, valor, texto) {
  const o = doc.createElement("option");
  o.value = valor;
  o.textContent = texto;
  return o;
}

/** Selector cuyo valor es el mismo texto. Con `vacio` agrega la opción «—». */
function selector(doc, opciones, vacio) {
  const s = doc.createElement("select");
  if (vacio) s.appendChild(opcion(doc, "", "—"));
  for (const t of opciones) s.appendChild(opcion(doc, t, t));
  return s;
}

function campo(doc, etiqueta, control) {
  const l = doc.createElement("label");
  l.appendChild(doc.createTextNode(etiqueta));
  l.appendChild(control);
  return l;
}

function entrada(doc, tipo, maximo) {
  const i = doc.createElement("input");
  i.type = tipo;
  if (maximo) i.maxLength = maximo;
  return i;
}

function areaTexto(doc, filas) {
  const t = doc.createElement("textarea");
  t.rows = filas || 2;
  t.maxLength = 4000;
  return t;
}

function casilla(doc, etiqueta) {
  const l = crear(doc, "label", "casilla");
  const i = doc.createElement("input");
  i.type = "checkbox";
  l.appendChild(i);
  l.appendChild(doc.createTextNode(etiqueta));
  return { etiqueta: l, input: i };
}

function tarjeta(doc, titulo, sub) {
  const t = crear(doc, "div", "tarjeta");
  const cab = crear(doc, "div");
  cab.appendChild(crear(doc, "strong", null, titulo));
  if (sub) cab.appendChild(crear(doc, "span", "sub", sub));
  t.appendChild(cab);
  return t;
}

function linea(doc, tarj, etiqueta, valor) {
  if (!valor) return;
  const p = crear(doc, "div", "linea");
  p.appendChild(crear(doc, "b", null, etiqueta + ": "));
  p.appendChild(crear(doc, "span", null, valor));
  tarj.appendChild(p);
}

function descargarTexto(app, nombre, texto, tipo) {
  const { doc, win } = app;
  const url = win.URL.createObjectURL(new win.Blob([texto], { type: tipo }));
  const a = doc.createElement("a");
  a.href = url;
  a.download = nombre;
  a.className = "oculto";
  doc.body.appendChild(a);
  a.click();
  doc.body.removeChild(a);
  win.setTimeout(() => win.URL.revokeObjectURL(url), 1500);
}

function pedirPrefiereMenosMovimiento(win) {
  try { return !!(win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch { return false; }
}

// ---------------------------------------------------------------------------
// Componentes compartidos
// ---------------------------------------------------------------------------

/** Marcapasos de respiración lenta, sin banda. Devuelve { nodo, iniciar, detener }. */
const DOC_HECHOS = "crisis_hechos";
const TOPE_HECHOS = 50;

/** Anota el hecho en «sistema/crisis_hechos»: fecha y pantalla, sin texto. «sistema» no entra al respaldo ni al paquete. */
export function crearRegistroHechos(almacen, ahora = () => new Date()) {
  return async function registrar({ pantalla }) {
    if (!almacen || typeof almacen.collection !== "function") return;
    const ref = almacen.collection("sistema").doc(DOC_HECHOS);
    const previo = await ref.get();
    const lista = previo && Array.isArray(previo.hechos) ? previo.hechos.filter((h) => h && typeof h.cuando === "string") : [];
    lista.push({ cuando: ahora().toISOString(), pantalla: /^[a-z0-9_]{1,40}$/.test(pantalla) ? pantalla : "otra" });
    await ref.set({ id: DOC_HECHOS, cuenta: (previo && Number.isInteger(previo.cuenta) ? previo.cuenta : 0) + 1, hechos: lista.slice(-TOPE_HECHOS) });
  };
}

function crearMarcapasosUI(app, duracionMs) {
  const { doc, win, estado } = app;
  const reducido = pedirPrefiereMenosMovimiento(win);
  const nodo = crear(doc, "div", "marcapasos");
  const circulo = crear(doc, "div", "marcapasos-circulo");
  const textoFase = crear(doc, "div", "texto-fase", "Listo");
  const nota = crear(doc, "div", "nota", "");
  agregar(nodo, circulo, textoFase, nota);
  let marcador = null;
  let corriendo = false;
  let inicio = 0;
  let temporizador = 0;

  function detener(mensaje) {
    corriendo = false;
    if (marcador) marcador.detener();
    if (temporizador) { win.clearTimeout(temporizador); temporizador = 0; }
    circulo.style.transform = "";
    textoFase.textContent = mensaje || "Listo";
  }

  function pintar() {
    if (!corriendo) return;
    if (!nodo.isConnected) { detener(); return; }
    const ahora = win.performance.now();
    if (duracionMs && ahora - inicio >= duracionMs) { detener("Tres minutos cumplidos."); return; }
    const f = marcador.fase();
    textoFase.textContent = f.fase === "inhalar" ? "Inhala" : "Exhala";
    if (!reducido) {
      const escala = f.fase === "inhalar" ? 0.6 + 0.4 * f.progreso : 1 - 0.4 * f.progreso;
      circulo.style.transform = "scale(" + escala.toFixed(3) + ")";
    }
    temporizador = win.setTimeout(pintar, 80);
  }

  function iniciar() {
    detener();
    marcador = crearMarcapasos({ respiraciones_por_minuto: estado.config.respiraciones_por_minuto });
    marcador.iniciar();
    inicio = win.performance.now();
    corriendo = true;
    nota.textContent = "Respira al ritmo del círculo. Tres minutos.";
    pintar();
  }

  return { nodo, iniciar, detener };
}

/** Panel de carga pesada: regular, registrar, llevar. Sin guion ni pasos de sesión. */
function crearPanelCargaPesada(app) {
  const { doc, estado } = app;
  const panel = crear(doc, "section", "panel");
  panel.appendChild(crear(doc, "h2", null, TEXTOS.carga_pesada_titulo));
  for (const paso of TEXTOS.carga_pesada_pasos) {
    panel.appendChild(crear(doc, "p", null, conPsicologo(paso, estado.config.psicologo)));
  }
  const zona = crear(doc, "div");
  let activo = null;
  const b = boton(doc, "Respirar tres minutos", "ghost", () => {
    if (activo) { activo.detener(); vaciar(zona); activo = null; return; }
    activo = crearMarcapasosUI(app, TRES_MINUTOS_MS);
    zona.appendChild(activo.nodo);
    activo.iniciar();
  });
  panel.appendChild(b);
  panel.appendChild(zona);
  panel.appendChild(crear(doc, "p", "nota", TEXTOS.ayuda_inmediata));
  return panel;
}

/** Marcapasos de tres minutos (sin banda) listo para el simulador. */
function crearMarcapasosParaContexto(app) {
  const { doc } = app;
  const caja = crear(doc, "div");
  const m = crearMarcapasosUI(app, TRES_MINUTOS_MS);
  caja.appendChild(m.nodo);
  caja.appendChild(boton(doc, "Detener", "ghost", () => m.detener()));
  m.iniciar();
  return caja;
}

/** Bloque «Sueño y ánimo de hoy». Guarda en `bienestar` con id determinista. */
function crearBloqueBienestar(app) {
  const { doc, estado } = app;
  const nodo = crear(doc, "section", "panel");
  nodo.appendChild(crear(doc, "h2", null, "Sueño y ánimo de hoy"));
  const selSueno = doc.createElement("select");
  const selAnimo = doc.createElement("select");
  for (const s of [selSueno, selAnimo]) {
    s.appendChild(opcion(doc, "", "—"));
    ESCALA_BIENESTAR.forEach((t, i) => s.appendChild(opcion(doc, String(i + 1), t)));
  }
  const rej = crear(doc, "div", "rejilla-2");
  agregar(rej, campo(doc, "Sueño", selSueno), campo(doc, "Ánimo", selAnimo));
  const msg = crear(doc, "div", "nota", "");
  const b = boton(doc, "Guardar", "btn", async () => {
    const r = await app.guardar("bienestar", { fecha: hoy(), sueno: selSueno.value, animo: selAnimo.value });
    msg.textContent = r.ok ? "Guardado." : r.errores.join(" ");
  });
  agregar(nodo, rej, b, msg);

  function repintar() {
    const de = estado.datos.bienestar.find((r) => r.fecha === hoy());
    if (de) {
      if (!selSueno.value && de.sueno) selSueno.value = de.sueno;
      if (!selAnimo.value && de.animo) selAnimo.value = de.animo;
    }
  }
  app.bloquesBienestar.push({ repintar });
  return nodo;
}

function botonEliminar(app, accion) {
  const { doc, win } = app;
  const b = crear(doc, "button", "peligro-texto", "Eliminar");
  b.type = "button";
  let armado = false;
  let reloj = 0;
  b.addEventListener("click", () => {
    if (!armado) {
      armado = true;
      b.textContent = "Toca otra vez para eliminar definitivamente";
      reloj = win.setTimeout(() => { armado = false; b.textContent = "Eliminar"; }, 4000);
      return;
    }
    win.clearTimeout(reloj);
    armado = false;
    Promise.resolve().then(accion).catch(() => app.aviso("error", "No se pudo eliminar."));
  });
  return b;
}

// ---------------------------------------------------------------------------
// Vistas
// ---------------------------------------------------------------------------

function montarDiario(app) {
  const { doc, estado } = app;
  const vista = doc.getElementById("view-diario");
  const panel = crear(doc, "section", "panel");
  panel.appendChild(crear(doc, "h2", null, "Práctica de hoy"));
  panel.appendChild(crear(doc, "p", "nota", "Un minuto: qué apareció, qué hiciste con ello y qué creencia había detrás."));
  const form = doc.createElement("form");
  const fecha = entrada(doc, "date"); fecha.required = true; fecha.value = hoy();
  const emocion = entrada(doc, "text", 200); emocion.required = true; emocion.placeholder = "Ej: rabia, miedo, tristeza";
  const nivel = selector(doc, NIVELES, true);
  const pista = crear(doc, "div", "nota hint", "");
  const carga = crear(doc, "div");
  const accion = selector(doc, ACCIONES, false);
  const creencia = areaTexto(doc, 2);
  const eleccion = selector(doc, ELECCIONES, false);
  const errores = crear(doc, "div", "nota", "");
  const guardarBtn = crear(doc, "button", "btn", "Guardar práctica");
  guardarBtn.type = "submit";
  const rej = crear(doc, "div", "rejilla-2");
  agregar(rej, campo(doc, "Fecha", fecha), campo(doc, "Emoción que apareció", emocion));
  const camposLeves = crear(doc, "div");
  agregar(camposLeves,
    campo(doc, "¿Qué hice con ella?", accion),
    campo(doc, "Creencia condicional detrás (\"estaría bien si…\")", creencia),
    campo(doc, "¿Pude elegir amor sin esa condición?", eleccion));
  agregar(form, rej,
    campo(doc, "¿Dónde vivía esto en el mapa?", nivel), pista, carga,
    camposLeves,
    guardarBtn, errores);
  panel.appendChild(form);
  const lista = crear(doc, "div");
  panel.appendChild(app.grabaciones.botonNota());
  agregar(vista, panel, crearBloqueBienestar(app), crear(doc, "h2", "titulo-seccion", "Últimas prácticas"), lista);

  function repintarPista() {
    pista.textContent = textoGuia(nivel.value, "diario", estado.config);
    vaciar(carga);
    const pesada = esCargaPesada(nivel.value);
    if (pesada) carga.appendChild(crearPanelCargaPesada(app));
    // Con carga pesada no se pide qué se hizo, la creencia ni la elección.
    camposLeves.hidden = pesada;
    accion.disabled = pesada; creencia.disabled = pesada; eleccion.disabled = pesada;
  }
  nivel.addEventListener("change", repintarPista);
  estado.suscribirConfig(repintarPista);

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    revisarTextoLibre(app, doc, "diario", emocion.value, creencia.value);
    const r = await app.guardar("diario", {
      fecha: fecha.value, emocion: emocion.value, nivel: nivel.value, accion: accion.value,
      creencia: creencia.value, eleccion: eleccion.value,
    });
    if (!r.ok) { errores.textContent = r.errores.join(" "); return; }
    errores.textContent = "Guardado.";
    form.reset();
    fecha.value = hoy();
    repintarPista();
  });

  function repintar() {
    vaciar(lista);
    if (!estado.datos.diario.length) { lista.appendChild(crear(doc, "div", "vacio", "Aún no hay prácticas registradas.")); return; }
    for (const d of estado.datos.diario.slice(0, 30)) {
      const t = tarjeta(doc, d.fecha || "", d.emocion || "");
      linea(doc, t, "En el mapa", d.nivel);
      linea(doc, t, "Qué hice", d.accion);
      linea(doc, t, "Creencia", d.creencia);
      linea(doc, t, "Amor sin condición", d.eleccion);
      t.appendChild(botonEliminar(app, () => app.eliminar("diario", d.id)));
      lista.appendChild(t);
    }
  }
  return { repintar };
}

function montarMapa(app) {
  const { doc, estado } = app;
  const vista = doc.getElementById("view-mapa");
  const intro = crear(doc, "section", "panel");
  intro.appendChild(crear(doc, "h2", null, "Mapa de temas"));
  const aviso = crear(doc, "p", "nota", "");
  intro.appendChild(aviso);
  const cuerpo = crear(doc, "div");
  const psi = crear(doc, "section", "panel");
  const psiTitulo = crear(doc, "h2", null, "");
  const psiLista = crear(doc, "div");
  agregar(psi, psiTitulo, psiLista);
  const prac = crear(doc, "section", "panel");
  prac.appendChild(crear(doc, "h2", null, "Qué práctica usar según la necesidad"));
  const pracLista = crear(doc, "div");
  prac.appendChild(pracLista);
  agregar(vista, intro, cuerpo, psi, prac);

  function repintar() {
    const nombre = estado.config.psicologo;
    aviso.textContent = conPsicologo(TEXTOS.aviso_mapa, nombre);
    vaciar(cuerpo);
    const m = temasPorNivel(estado.datos, 30);
    for (const z of ZONAS) {
      const card = crear(doc, "section", "panel");
      card.appendChild(crear(doc, "h2", null, z.nombre));
      card.appendChild(crear(doc, "p", "nota", conPsicologo(z.guia, nombre)));
      for (const n of z.niveles) {
        const temas = m[n] || [];
        const fila = crear(doc, "div", "fila-mapa");
        fila.appendChild(crear(doc, "div", temas.length ? "nivel con-registros" : "nivel", n));
        const cu = crear(doc, "div", "cuerpo");
        const txt = temas.length
          ? (temas.length === 1 ? "Un registro: " : temas.length + " registros: ") + conteo(temas).slice(0, 4).join(", ")
          : "Sin registros";
        cu.appendChild(crear(doc, "div", temas.length ? "" : "muted", txt));
        if (z.id === "carga_pesada") {
          // Carga pesada: el mapa solo ubica el tema y remite al psicólogo; no ofrece soltar ni constelar a solas.
          cu.appendChild(crear(doc, "div", "nota", conPsicologo(TEXTOS.carga_pesada_sin_practica, nombre)));
        } else if (GUIA[n]) {
          const g = GUIA[n];
          cu.appendChild(crear(doc, "div", "nota", "Soltar: " + conPsicologo(g[0], nombre) + "."));
        }
        fila.appendChild(cu);
        card.appendChild(fila);
      }
      cuerpo.appendChild(card);
    }
    psiTitulo.textContent = conPsicologo(TEXTOS.titulo_lista_psicologo, nombre);
    vaciar(psiLista);
    const lineas = paraPsicologo(estado.datos, 30);
    if (!lineas.length) psiLista.appendChild(crear(doc, "div", "muted", "Nada marcado por ahora."));
    for (const t of lineas) psiLista.appendChild(crear(doc, "div", "fila-texto", t));
    vaciar(pracLista);
    for (const p of PRACTICAS) {
      const r = crear(doc, "div", "fila-texto");
      r.appendChild(crear(doc, "div", "destacado", conPsicologo(p[0], nombre)));
      r.appendChild(crear(doc, "div", null, conPsicologo(p[1], nombre)));
      pracLista.appendChild(r);
    }
  }
  estado.suscribirConfig(repintar);
  return { repintar };
}

function montarEstudio(app) {
  const { doc, estado } = app;
  const vista = doc.getElementById("view-estudio");
  const panel = crear(doc, "section", "panel");
  panel.appendChild(crear(doc, "h2", null, "Bitácora de estudio"));
  const form = doc.createElement("form");
  const fecha = entrada(doc, "date"); fecha.required = true; fecha.value = hoy();
  const fuente = selector(doc, FUENTES_ESTUDIO, false);
  const modulo = entrada(doc, "text", 200); modulo.required = true;
  const idea = areaTexto(doc, 2);
  const aplicar = areaTexto(doc, 2);
  const errores = crear(doc, "div", "nota", "");
  const guardarBtn = crear(doc, "button", "btn", "Guardar estudio");
  guardarBtn.type = "submit";
  const rej = crear(doc, "div", "rejilla-2");
  agregar(rej, campo(doc, "Fecha", fecha), campo(doc, "Fuente", fuente));
  agregar(form, rej, campo(doc, "Módulo, audio o capítulo", modulo),
    campo(doc, "Idea central, en mis palabras", idea),
    campo(doc, "Cómo la voy a aplicar esta semana", aplicar), guardarBtn, errores);
  panel.appendChild(form);
  panel.appendChild(app.grabaciones.botonNota());
  const lista = crear(doc, "div");
  agregar(vista, panel, crear(doc, "h2", "titulo-seccion", "Lo estudiado"), lista);

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    revisarTextoLibre(app, doc, "estudio", modulo.value, idea.value, aplicar.value);
    const r = await app.guardar("estudio", {
      fecha: fecha.value, fuente: fuente.value, modulo: modulo.value, idea: idea.value, aplicar: aplicar.value,
    });
    if (!r.ok) { errores.textContent = r.errores.join(" "); return; }
    errores.textContent = "Guardado.";
    form.reset();
    fecha.value = hoy();
  });

  function repintar() {
    vaciar(lista);
    if (!estado.datos.estudio.length) { lista.appendChild(crear(doc, "div", "vacio", "Aún no hay estudio registrado.")); return; }
    for (const d of estado.datos.estudio.slice(0, 30)) {
      const t = tarjeta(doc, d.fecha || "", d.modulo || "");
      linea(doc, t, "Fuente", d.fuente);
      linea(doc, t, "Idea central", d.idea);
      linea(doc, t, "Aplicación", d.aplicar);
      t.appendChild(botonEliminar(app, () => app.eliminar("estudio", d.id)));
      lista.appendChild(t);
    }
  }
  return { repintar };
}

const PASOS_CORTA = [
  "0 a 4 · Árbol con respiración lenta",
  "4 a 8 · Sensación en el cuerpo",
  "8 a 11 · Creencia condicional",
  "11 a 14 · Soltar",
  "14 a 15 · Cierre",
];

function montarCorta(app) {
  const { doc, estado } = app;
  const vista = doc.getElementById("view-corta");
  const panel = crear(doc, "section", "panel");
  panel.appendChild(crear(doc, "h2", null, "Sesión corta, quince minutos"));
  const nivelesPermitidos = ZONAS.filter((z) => z.id !== "carga_pesada").flatMap((z) => Array.from(z.niveles));
  const form = doc.createElement("form");
  const fecha = entrada(doc, "date"); fecha.required = true; fecha.value = hoy();
  const tema = entrada(doc, "text", 200); tema.required = true; tema.placeholder = "Ej: una conversación pendiente";
  const nivel = selector(doc, nivelesPermitidos, true);
  const pista = crear(doc, "div", "nota hint", "");
  const guia = crear(doc, "div");
  PASOS_CORTA.forEach((p) => guia.appendChild(crear(doc, "div", "fila-texto", p)));
  const sensacion = areaTexto(doc, 2);
  const palabra = entrada(doc, "text", 200);
  const creencia = areaTexto(doc, 2);
  const soltado = areaTexto(doc, 2);
  const accion = areaTexto(doc, 2);
  const grupoPasos = crear(doc, "div");
  agregar(grupoPasos,
    campo(doc, "¿Dónde lo siento?", sensacion),
    campo(doc, "Palabra o imagen", palabra),
    campo(doc, "Yo estaría bien si…", creencia),
    campo(doc, "Qué solté", soltado),
    campo(doc, "Conversación, pedido o compromiso (vale «ninguna por ahora»)", accion));
  const respirar = crear(doc, "div");
  let activoMarca = null;
  const bResp = boton(doc, "Respirar tres minutos", "ghost", () => {
    if (activoMarca) { activoMarca.detener(); vaciar(respirar); activoMarca = null; return; }
    activoMarca = crearMarcapasosUI(app, TRES_MINUTOS_MS);
    respirar.appendChild(activoMarca.nodo);
    activoMarca.iniciar();
  });
  const selAparecio = selector(doc, NIVELES_CARGA_PESADA, true);
  const bloqueAparecio = crear(doc, "div", "oculto");
  bloqueAparecio.appendChild(campo(doc, "¿Qué apareció?", selAparecio));
  const cargaPesada = crear(doc, "div");
  let detenida = false;
  const bPesado = boton(doc, "Apareció algo más pesado", "ghost", () => {
    detenida = true;
    bloqueAparecio.classList.remove("oculto");
    guia.classList.add("oculto");
    grupoPasos.classList.add("oculto");
    respirar.classList.add("oculto");
    bResp.classList.add("oculto");
    bPesado.classList.add("oculto");
    vaciar(cargaPesada);
    cargaPesada.appendChild(crearPanelCargaPesada(app));
  });
  const errores = crear(doc, "div", "nota", "");
  const guardarBtn = crear(doc, "button", "btn", "Guardar sesión corta");
  guardarBtn.type = "submit";
  const rej = crear(doc, "div", "rejilla-2");
  agregar(rej, campo(doc, "Fecha", fecha), campo(doc, "Tema", tema));
  const filaBotones = crear(doc, "div", "fila");
  agregar(filaBotones, bResp, bPesado);
  agregar(form, rej, campo(doc, "Nivel (dónde vivía el tema)", nivel), pista, guia, grupoPasos,
    filaBotones, respirar, bloqueAparecio, cargaPesada, guardarBtn, errores);
  // La grabación de audio recibe el id de la sesión antes de guardarla, para quedar vinculada.
  let idPlanCorta = "";
  panel.appendChild(app.grabaciones.botonSesion("sesion_corta", () => {
    if (!idPlanCorta) idPlanCorta = nuevoId(PREFIJOS.sesion_corta);
    return idPlanCorta;
  }));
  // Con la regla de pausa activa la sesión corta no se abre: se lleva el tema al psicólogo.
  const avisoPausa = crear(doc, "div");
  panel.appendChild(avisoPausa);
  panel.appendChild(form);
  const lista = crear(doc, "div");
  agregar(vista, panel, crear(doc, "h2", "titulo-seccion", "Últimas sesiones cortas"), lista);
  function repintarPausaCorta() {
    vaciar(avisoPausa);
    const r = reglaPausa(estado.datos, estado.config);
    if (r.pausa) for (const t of r.textos) avisoPausa.appendChild(crear(doc, "div", "aviso-neutro", t));
    form.classList.toggle("oculto", r.pausa);
    return r;
  }

  nivel.addEventListener("change", () => { pista.textContent = textoGuia(nivel.value, "diario", estado.config); });
  estado.suscribirConfig(() => {
    pista.textContent = textoGuia(nivel.value, "diario", estado.config);
    if (detenida) { vaciar(cargaPesada); cargaPesada.appendChild(crearPanelCargaPesada(app)); }
  });

  function reiniciarVista() {
    detenida = false;
    for (const e of [guia, grupoPasos, respirar, bResp, bPesado]) e.classList.remove("oculto");
    bloqueAparecio.classList.add("oculto");
    vaciar(cargaPesada);
    vaciar(respirar);
    if (activoMarca) { activoMarca.detener(); activoMarca = null; }
  }

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const pausa = repintarPausaCorta();
    if (pausa.pausa) { errores.textContent = pausa.textos.join(" "); return; }
    revisarTextoLibre(app, doc, "sesion_corta", tema.value, sensacion.value, palabra.value, creencia.value, soltado.value, accion.value);
    const r = await app.guardar("sesion_corta", {
      fecha: fecha.value, tema: tema.value, nivel: nivel.value, sensacion: sensacion.value,
      palabra: palabra.value, creencia: creencia.value, soltado: soltado.value, accion: accion.value,
      detenida: detenida ? "si" : "", nivel_aparecio: detenida ? selAparecio.value : "",
    }, idPlanCorta ? () => idPlanCorta : undefined);
    if (!r.ok) { errores.textContent = r.errores.join(" "); return; }
    idPlanCorta = "";
    errores.textContent = "Guardado.";
    form.reset();
    fecha.value = hoy();
    pista.textContent = "";
    reiniciarVista();
  });

  function repintar() {
    repintarPausaCorta();
    vaciar(lista);
    if (!estado.datos.sesion_corta.length) { lista.appendChild(crear(doc, "div", "vacio", "Aún no hay sesiones cortas registradas.")); return; }
    for (const d of estado.datos.sesion_corta.slice(0, 30)) {
      const t = tarjeta(doc, d.fecha || "", d.tema || "(sin tema)");
      linea(doc, t, "Dónde vivía el tema", d.nivel);
      linea(doc, t, "Sensación", d.sensacion);
      linea(doc, t, "Palabra o imagen", d.palabra);
      linea(doc, t, "Creencia", d.creencia);
      linea(doc, t, "Qué solté", d.soltado);
      linea(doc, t, "Conversación, pedido o compromiso", d.accion);
      if (d.detenida === "si") linea(doc, t, "Se detuvo", d.nivel_aparecio ? "apareció " + d.nivel_aparecio : "sí");
      t.appendChild(botonEliminar(app, () => app.eliminar("sesion_corta", d.id)));
      lista.appendChild(t);
    }
  }
  return { repintar };
}

function montarSesion(app) {
  const { doc, win, estado } = app;
  const vista = doc.getElementById("view-sesion");

  // ----- estado de la lectura -----
  const p = {
    fuente: null, monitor: null, simulada: false, conectada: false, terminando: false,
    ultimoT: 0, marcasVistas: 0, lecturaPolar: false, marcas: [], desuscribir: [],
    grabadora: null, grabando: false, videoPendiente: null, sidPlan: "",
    marcapasos: null,
  };

  // 1. regla de pausa
  const bloquePausa = crear(doc, "div");
  // 2. bienestar
  const bienestar = crearBloqueBienestar(app);

  // 3. banda y video
  const panelBanda = crear(doc, "section", "panel");
  panelBanda.appendChild(crear(doc, "h2", null, "Banda y video"));
  const estadoBanda = crear(doc, "div", "nota", "");
  const cifras = crear(doc, "div", "rejilla-2");
  const cifraFc = crear(doc, "div", "cifra", "—");
  const cifraVfc = crear(doc, "div", "cifra", "—");
  const bFc = crear(doc, "div"); agregar(bFc, crear(doc, "div", "nota", "Pulso (latidos por minuto)"), cifraFc);
  const bVfc = crear(doc, "div"); agregar(bVfc, crear(doc, "div", "nota", "Variación RMSSD (milisegundos)"), cifraVfc);
  agregar(cifras, bFc, bVfc);
  const filaConectar = crear(doc, "div", "fila");
  const bConectar = boton(doc, "Conectar banda", "ghost", null);
  const textoSinBluetooth = crear(doc, "p", "nota", TEXTOS.sin_bluetooth);
  const filaTramos = crear(doc, "div", "fila oculto");
  const botonesTramo = {};
  for (const [et, rotulo] of [["basal", "Basal"], ["arbol", "Árbol"], ["trabajo", "Trabajo"], ["cierre", "Cierre"]]) {
    const b = boton(doc, rotulo, "ghost", () => {
      if (!p.monitor) return;
      p.monitor.abrirTramo(et, p.ultimoT);
      for (const k of Object.keys(botonesTramo)) botonesTramo[k].classList.toggle("on", k === et);
    });
    botonesTramo[et] = b;
    filaTramos.appendChild(b);
  }
  const bTerminar = boton(doc, "Terminar lectura", "ghost", null);
  filaTramos.appendChild(bTerminar);
  const resultado = crear(doc, "div", "nota", "");
  const filaMarcapasos = crear(doc, "div", "fila");
  const zonaMarcapasos = crear(doc, "div");
  const bMarcapasos = boton(doc, "Marcapasos de respiración", "ghost", () => {
    if (p.marcapasos) { p.marcapasos.detener(); vaciar(zonaMarcapasos); p.marcapasos = null; return; }
    p.marcapasos = crearMarcapasosUI(app, 0);
    zonaMarcapasos.appendChild(p.marcapasos.nodo);
    p.marcapasos.iniciar();
  });
  filaMarcapasos.appendChild(bMarcapasos);
  const prueba = casilla(doc, "Señal de prueba");
  const rotulo = crear(doc, "div", "rotulo-prueba oculto", TEXTOS.senal_prueba);
  const bloqueVideo = crear(doc, "div");
  agregar(panelBanda, estadoBanda, cifras, filaConectar, textoSinBluetooth, filaTramos, resultado,
    filaMarcapasos, zonaMarcapasos, prueba.etiqueta, rotulo, bloqueVideo,
    crear(doc, "p", "nota", TEXTOS.nota_vfc));

  // video
  const vistaPrevia = crear(doc, "video", "vista-previa oculto");
  vistaPrevia.muted = true;
  vistaPrevia.setAttribute("playsinline", "");
  const estadoVideo = crear(doc, "div", "nota", "");
  const bGrabar = boton(doc, "Grabar", "ghost", null);
  const bDetenerVideo = boton(doc, "Detener", "ghost oculto", null);
  const filaVideo = crear(doc, "div", "fila");
  agregar(filaVideo, bGrabar, bDetenerVideo);
  agregar(bloqueVideo, crear(doc, "h3", null, "Video"), filaVideo, vistaPrevia, estadoVideo,
    crear(doc, "p", "nota", "El video se queda solo en este dispositivo."));

  // audio: grabación solo de sonido, vinculada a esta sesión por un id que se fija antes de guardarla
  const bloqueAudio = crear(doc, "div");
  agregar(bloqueAudio, crear(doc, "h3", null, "Audio"), app.grabaciones.botonSesion("sesion_profunda", () => {
    if (!p.sidPlan) p.sidPlan = nuevoId("s_");
    return p.sidPlan;
  }), crear(doc, "p", "nota", "El audio se queda solo en este dispositivo."));
  panelBanda.insertBefore(bloqueAudio, panelBanda.lastChild);

  // 4. formulario
  const panelForm = crear(doc, "section", "panel");
  panelForm.appendChild(crear(doc, "h2", null, "Nueva sesión profunda"));
  const form = doc.createElement("form");
  const fecha = entrada(doc, "date"); fecha.required = true; fecha.value = hoy();
  const tema = entrada(doc, "text", 200); tema.placeholder = "Ej: una discusión reciente";
  const rejTema = crear(doc, "div", "rejilla-2");
  agregar(rejTema, campo(doc, "Fecha", fecha), campo(doc, "Tema trabajado", tema));
  const bio = {};
  const rejBio = crear(doc, "div", "rejilla-3");
  for (const [k, rot, tipo] of [
    ["fc_basal", "FC basal", "number"], ["vfc_basal", "VFC basal", "number"], ["min_pico", "Minuto del pico", "text"],
    ["fc_pico", "FC pico", "number"], ["fc_cierre", "FC cierre", "number"], ["vfc_cierre", "VFC de cierre", "number"],
  ]) {
    const i = entrada(doc, tipo, tipo === "text" ? 8 : 0);
    if (k === "min_pico") i.placeholder = "ej. 12:30";
    bio[k] = i;
    rejBio.appendChild(campo(doc, rot, i));
  }
  const selComparable = selector(doc, ["Sí", "No"], true);
  selComparable.options[1].value = "si";
  selComparable.options[2].value = "no";
  const guionWrap = crear(doc, "div");
  const guion = {};
  const guionCampo = {};
  for (const g of GUION) {
    const ta = areaTexto(doc, 1);
    guion[g.key] = ta;
    guionCampo[g.key] = campo(doc, conPsicologo(g.label, estado.config.psicologo), ta);
    guionWrap.appendChild(guionCampo[g.key]);
  }
  const notaGuion = crear(doc, "p", "nota", "Elige primero dónde vivía el tema. El guion aparece después.");
  // Las anclas y el diálogo (autoconstelación) solo se abren en la zona reactiva y con acuerdo previo.
  const chkAcuerdo = casilla(doc, conPsicologo("Esta práctica la acordé antes con {psicologo}", estado.config.psicologo));
  const GUION_CONSTELACION = ["g_anclas", "g_dialogo"];
  const antes = entrada(doc, "number"); antes.min = "1"; antes.max = "10";
  const despues = entrada(doc, "number"); despues.min = "1"; despues.max = "10";
  const rejEstado = crear(doc, "div", "rejilla-2");
  agregar(rejEstado, campo(doc, "Estado general antes (1 a 10)", antes), campo(doc, "Estado general después (1 a 10)", despues));
  const nivelInicial = selector(doc, NIVELES, true);
  const nivelFinal = selector(doc, NIVELES, true);
  const envNivelFinal = crear(doc, "div");
  const rejNivel = crear(doc, "div", "rejilla-2");
  agregar(rejNivel, campo(doc, "Dónde vivía el tema", nivelInicial), envNivelFinal);
  const pista = crear(doc, "div", "nota hint", "");
  const cargaPesada = crear(doc, "div");
  const chkPausada = casilla(doc, "La sesión se pausó");
  const errores = crear(doc, "div", "nota", "");
  const guardarBtn = crear(doc, "button", "btn", "Guardar sesión");
  guardarBtn.type = "submit";
  const avisoPausaForm = crear(doc, "div");
  agregar(form, rejTema,
    crear(doc, "h3", null, "Dónde vivía el tema"), crear(doc, "p", "nota", TEXTOS.nivel_percibido_nota),
    rejNivel, pista, cargaPesada, chkAcuerdo.etiqueta,
    crear(doc, "h3", null, "Datos biométricos (del reloj o la banda)"), rejBio,
    campo(doc, "¿Basal y cierre se midieron sentado, con respiración normal y la misma duración?", selComparable),
    crear(doc, "h3", null, "Guion de la sesión"), notaGuion, guionWrap, rejEstado,
    chkPausada.etiqueta, guardarBtn, errores);
  panelForm.appendChild(avisoPausaForm);
  panelForm.appendChild(form);

  // 5. historial, 6. gráfica, 7. exportar
  const lista = crear(doc, "div");
  const graficaWrap = crear(doc, "div");
  const bCsv = boton(doc, "Exportar CSV", "ghost", () => {
    if (!estado.datos.sesiones.length) return;
    descargarTexto(app, "autoterapia_sesiones.csv",
      csvSesiones(estado.datos.sesiones, { incluirNivelFinal: estado.config.mostrar_nivel_final }), "text/csv;charset=utf-8");
  });
  const filaCsv = crear(doc, "div", "fila"); filaCsv.appendChild(bCsv);
  agregar(vista, bloquePausa, bienestar, panelBanda, panelForm,
    crear(doc, "h2", "titulo-seccion", "Historial de sesiones"), lista, graficaWrap, filaCsv);

  // ----- lectura de pulso -----
  function pintarPulso() {
    const e = p.monitor ? p.monitor.estado() : null;
    cifraFc.textContent = e && e.fc_actual !== null ? String(Math.round(e.fc_actual)) : "—";
    cifraVfc.textContent = e && e.rmssd_ventana !== null ? String(Math.round(e.rmssd_ventana)) : "—";
  }

  function revisarMarcas() {
    const todas = p.monitor.marcas();
    for (let i = p.marcasVistas; i < todas.length; i++) {
      if (todas[i].tipo === "pico" && p.grabadora && p.grabando) p.grabadora.marcar(todas[i]);
      if (todas[i].tipo === "pico") app.grabaciones.marcarPico(todas[i]);
    }
    p.marcasVistas = todas.length;
  }

  function alMuestra(m) {
    if (!p.monitor) return;
    p.ultimoT = m.t_ms;
    p.monitor.alimentar(m);
    revisarMarcas();
    pintarPulso();
  }

  function alEstadoFuente(est, detalle) {
    if (est === "conectando") { estadoBanda.textContent = "Conectando…"; return; }
    if (est === "conectado") {
      p.conectada = true;
      estadoBanda.textContent = p.simulada ? "Leyendo la señal de prueba." : "Banda conectada.";
      filaTramos.classList.remove("oculto");
      return;
    }
    if (est === "error") {
      estadoBanda.textContent = detalle || "No se pudo conectar la banda.";
      limpiarLectura();
      return;
    }
    if (est === "desconectado" && p.conectada && !p.terminando) {
      if (p.simulada) {
        estadoBanda.textContent = "La señal de prueba terminó.";
      } else {
        if (p.monitor) p.monitor.registrarDesconexion(p.ultimoT);
        estadoBanda.textContent = "Se perdió la conexión con la banda. Lo leído hasta aquí se conserva. Puedes terminar la lectura.";
      }
    }
  }

  function limpiarLectura() {
    for (const d of p.desuscribir) { try { d(); } catch { /* ya cancelada */ } }
    p.desuscribir = [];
    p.fuente = null;
    p.conectada = false;
    p.terminando = false;
    filaTramos.classList.add("oculto");
    for (const k of Object.keys(botonesTramo)) botonesTramo[k].classList.remove("on");
    bConectar.disabled = false;
    prueba.input.disabled = false;
  }

  async function iniciarLectura(fuente, simulada) {
    limpiarLectura();
    vaciar(resultado);
    p.monitor = crearMonitorPulso({ rmssd, filtrarRR, umbral_pico_lpm: estado.config.umbral_pico_lpm });
    p.fuente = fuente;
    p.simulada = simulada;
    p.marcasVistas = 0;
    p.ultimoT = 0;
    pintarPulso();
    p.desuscribir = [fuente.alMuestra(alMuestra), fuente.alEstado(alEstadoFuente)];
    bConectar.disabled = true;
    prueba.input.disabled = !simulada;
    try {
      await fuente.conectar();
    } catch {
      if (!estadoBanda.textContent || estadoBanda.textContent === "Conectando…") {
        estadoBanda.textContent = "No se pudo conectar la banda.";
      }
      limpiarLectura();
      if (simulada) { prueba.input.checked = false; rotulo.classList.add("oculto"); guardarBtn.disabled = false; }
    }
  }

  bConectar.addEventListener("click", () => {
    if (p.fuente) return;
    iniciarLectura(crearFuentePolar(), false);
  });

  prueba.input.addEventListener("change", () => {
    if (prueba.input.checked) {
      if (p.fuente && !p.simulada) { prueba.input.checked = false; return; }
      const traza = generarTrazaFisio({ escenario: "activacion_cede", semilla: 7 });
      rotulo.classList.remove("oculto");
      guardarBtn.disabled = true;
      iniciarLectura(crearFuenteSimulada(traza.paquetes, { tiempoReal: true }), true);
    } else {
      const fuente = p.fuente;
      p.terminando = true;
      if (fuente) { Promise.resolve(fuente.desconectar()).catch(() => {}); }
      limpiarLectura();
      p.monitor = null;
      p.simulada = false;
      rotulo.classList.add("oculto");
      guardarBtn.disabled = false;
      estadoBanda.textContent = "";
      vaciar(resultado);
      pintarPulso();
    }
  });

  function textoTramo(r) {
    if (!r) return "sin datos";
    const fc = r.fc_media === null ? "—" : String(Math.round(r.fc_media));
    const v = r.rmssd === null ? "—" : String(Math.round(r.rmssd));
    return "pulso " + fc + ", variación " + v;
  }

  bTerminar.addEventListener("click", async () => {
    const m = p.monitor;
    if (!m) return;
    m.cerrarTramo(p.ultimoT);
    p.terminando = true;
    const fuente = p.fuente;
    try { if (fuente) await fuente.desconectar(); } catch { /* ya estaba cerrada */ }
    const basal = m.resumenTramo("basal");
    const cierre = m.resumenTramo("cierre");
    const pico = m.picoMaximo();
    resultado.textContent = "Basal: " + textoTramo(basal) + ". Cierre: " + textoTramo(cierre) + "."
      + (pico ? " Pico: pulso " + Math.round(pico.fc) + " en el minuto " + minutoSegundo(pico.t_ms) + "." : "");
    if (!p.simulada) {
      // Solo la banda real llena el formulario. La señal de prueba nunca lo toca.
      if (basal) { bio.fc_basal.value = entero(basal.fc_media); bio.vfc_basal.value = entero(basal.rmssd); }
      if (cierre) { bio.fc_cierre.value = entero(cierre.fc_media); bio.vfc_cierre.value = entero(cierre.rmssd); }
      if (pico) { bio.fc_pico.value = entero(pico.fc); bio.min_pico.value = minutoSegundo(pico.t_ms); }
      selComparable.value = m.comparable() ? "si" : "no";
      p.lecturaPolar = true;
      p.marcas = m.marcas();
    }
    limpiarLectura();
    estadoBanda.textContent = p.simulada ? "Señal de prueba: nada se guardó." : "Lectura terminada. Los campos quedan editables.";
  });

  // ----- video -----
  function repintarVideo() {
    const permitido = !!estado.config.grabar_video && soportaVideo();
    bloqueVideo.classList.toggle("oculto", !permitido);
  }

  bGrabar.addEventListener("click", async () => {
    if (p.grabando) return;
    estadoVideo.textContent = "";
    p.videoPendiente = null;
    try {
      p.grabadora = crearGrabadora();
      vistaPrevia.classList.remove("oculto");
      await p.grabadora.iniciar({ audio: true, vistaPrevia });
      p.grabando = true;
      bGrabar.classList.add("oculto");
      bDetenerVideo.classList.remove("oculto");
      estadoVideo.textContent = "Grabando.";
    } catch {
      vistaPrevia.classList.add("oculto");
      p.grabadora = null;
      estadoVideo.textContent = "No se pudo abrir la cámara.";
    }
  });

  async function detenerGrabacion() {
    if (!p.grabadora || !p.grabando) return;
    try {
      const r = await p.grabadora.detener();
      p.videoPendiente = r;
      estadoVideo.textContent = "Video listo. Se guarda con la sesión.";
    } catch {
      estadoVideo.textContent = "No se pudo cerrar la grabación.";
    }
    p.grabando = false;
    p.grabadora = null;
    vistaPrevia.classList.add("oculto");
    bGrabar.classList.remove("oculto");
    bDetenerVideo.classList.add("oculto");
  }
  bDetenerVideo.addEventListener("click", detenerGrabacion);

  // ----- formulario -----
  function repintarNivelFinal() {
    vaciar(envNivelFinal);
    if (estado.config.mostrar_nivel_final) envNivelFinal.appendChild(campo(doc, "Al terminar", nivelFinal));
    else nivelFinal.value = "";
  }

  function estadoGuion() {
    const nv = nivelInicial.value;
    const pesado = esCargaPesada(nv);
    const reactiva = idZonaDe(nv) === "reactiva";
    return { nv, pesado, reactiva, acuerdo: reactiva && chkAcuerdo.input.checked };
  }

  function repintarPistaSesion() {
    if (idZonaDe(nivelInicial.value) !== "reactiva") chkAcuerdo.input.checked = false;
    const e = estadoGuion();
    pista.textContent = e.pesado ? "" : textoGuia(e.nv, e.acuerdo ? "sesion" : "diario", estado.config);
    vaciar(cargaPesada);
    if (e.pesado) cargaPesada.appendChild(crearPanelCargaPesada(app));
    chkAcuerdo.etiqueta.classList.toggle("oculto", !e.reactiva);
    notaGuion.classList.toggle("oculto", e.nv !== "");
    guionWrap.classList.toggle("oculto", e.pesado || e.nv === "");
    for (const k of GUION_CONSTELACION) guionCampo[k].classList.toggle("oculto", !e.acuerdo);
  }
  nivelInicial.addEventListener("change", repintarPistaSesion);
  chkAcuerdo.input.addEventListener("change", repintarPistaSesion);

  function origenBiometria() {
    if (p.lecturaPolar) return "polar";
    return Object.values(bio).some((i) => i.value.trim() !== "") ? "manual" : "";
  }

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (p.simulada || prueba.input.checked) { errores.textContent = "Con la señal de prueba activa no se guarda la sesión."; return; }
    const pausaAhora = reglaPausa(estado.datos, estado.config);
    if (pausaAhora.pausa) { errores.textContent = pausaAhora.textos.join(" "); return; }
    guardarBtn.disabled = true;
    try {
      if (p.grabando) await detenerGrabacion();
      const sid = p.sidPlan || nuevoId("s_");
      const vid = p.videoPendiente ? nuevoId("v_") : "";
      const valores = {
        fecha: fecha.value, tema: tema.value, medicion_comparable: selComparable.value,
        origen_biometria: origenBiometria(), pausada: chkPausada.input.checked ? "si" : "",
        estado_antes: antes.value, estado_despues: despues.value, nivel_inicial: nivelInicial.value,
        nivel_final: estado.config.mostrar_nivel_final ? nivelFinal.value : "",
        marcas: p.lecturaPolar ? p.marcas.slice(0, 200) : [], video_id: vid,
      };
      for (const k of Object.keys(bio)) valores[k] = bio[k].value;
      const eg = estadoGuion();
      for (const g of GUION) {
        const abierto = !eg.pesado && eg.nv !== "" && (eg.acuerdo || !GUION_CONSTELACION.includes(g.key));
        valores[g.key] = abierto ? guion[g.key].value : "";
      }
      valores.acuerdo_previo = eg.acuerdo ? "si" : "";
      revisarTextoLibre(app, doc, "sesion_profunda", valores.tema, GUION.map((g) => valores[g.key]));
      const prep = app.preparar("sesiones", valores, () => sid);
      if (!prep.ok) { errores.textContent = prep.errores.join(" "); return; }
      let videoGuardado = false;
      if (p.videoPendiente) {
        try {
          const av = await crearAlmacenVideos();
          try {
            await av.guardar({
              id: vid, sesion_id: sid, blob: p.videoPendiente.blob, mime: p.videoPendiente.mime,
              duracion_ms: p.videoPendiente.duracion_ms, marcas: p.videoPendiente.marcas,
            });
            videoGuardado = true;
          } finally { av.cerrar(); }
        } catch {
          prep.registro.video_id = "";
          app.aviso("video", "No se pudo guardar el video. La sesión se guardó sin él.");
        }
      }
      try {
        await app.persistir("sesiones", prep.registro);
      } catch {
        if (videoGuardado) { try { const av = await crearAlmacenVideos(); await av.eliminar(vid); av.cerrar(); } catch { /* sin video huérfano si se puede */ } }
        errores.textContent = "No se pudo guardar.";
        return;
      }
      errores.textContent = "Guardado.";
      p.sidPlan = "";
      form.reset();
      fecha.value = hoy();
      p.lecturaPolar = false; p.marcas = []; p.videoPendiente = null;
      repintarNivelFinal();
      repintarPistaSesion();
      vaciar(resultado);
      estadoVideo.textContent = "";
    } finally {
      guardarBtn.disabled = prueba.input.checked;
    }
  });

  // ----- historial -----
  async function verVideo(d, caja) {
    vaciar(caja);
    try {
      const av = await crearAlmacenVideos();
      const r = await av.obtener(d.video_id);
      av.cerrar();
      if (!r) { caja.appendChild(crear(doc, "div", "nota", "El video ya no está en este dispositivo.")); return; }
      const url = win.URL.createObjectURL(r.blob);
      const v = crear(doc, "video");
      v.controls = true;
      v.setAttribute("playsinline", "");
      v.src = url;
      caja.appendChild(v);
      const picos = (r.meta.marcas || []).filter((m) => m.tipo === "pico");
      if (picos.length) {
        const ul = crear(doc, "div", "nota", "Picos de pulso: " + picos.map((m) =>
          "minuto " + minutoSegundo(m.t_ms) + (m.fc !== null && m.fc !== undefined ? " (pulso " + Math.round(m.fc) + ")" : "")).join(", "));
        caja.appendChild(ul);
      }
      caja.appendChild(boton(doc, "Cerrar video", "enlace", () => { win.URL.revokeObjectURL(url); vaciar(caja); }));
    } catch {
      caja.appendChild(crear(doc, "div", "nota", "No se pudo abrir el video."));
    }
  }

  async function quitarVideo(d) {
    const av = await crearAlmacenVideos();
    try { await av.eliminar(d.video_id); } finally { av.cerrar(); }
    const v = validarRegistro("sesiones", { ...d, video_id: "" });
    if (v.ok) await app.persistir("sesiones", v.registro);
  }

  function repintarHistorial() {
    vaciar(lista);
    if (!estado.datos.sesiones.length) { lista.appendChild(crear(doc, "div", "vacio", "Aún no hay sesiones registradas.")); return; }
    for (const d of estado.datos.sesiones) {
      const t = tarjeta(doc, d.fecha || "", d.tema || "(sin tema)");
      const cuerpo = crear(doc, "div", "oculto");
      const ver = boton(doc, "Ver detalle", "enlace", () => {
        const abierto = !cuerpo.classList.contains("oculto");
        cuerpo.classList.toggle("oculto", abierto);
        ver.textContent = abierto ? "Ver detalle" : "Ocultar";
      });
      linea(doc, cuerpo, "Dónde vivía el tema", d.nivel_inicial);
      if (estado.config.mostrar_nivel_final) linea(doc, cuerpo, "Al terminar", d.nivel_final);
      linea(doc, cuerpo, "FC y VFC basal", (d.fc_basal || "—") + " / " + (d.vfc_basal || "—"));
      linea(doc, cuerpo, "Pico", "minuto " + (d.min_pico || "—") + ", FC " + (d.fc_pico || "—"));
      linea(doc, cuerpo, "FC y VFC de cierre", (d.fc_cierre || "—") + " / " + (d.vfc_cierre || "—"));
      linea(doc, cuerpo, "Estado general", "antes " + (d.estado_antes || "—") + ", después " + (d.estado_despues || "—"));
      if (d.pausada === "si") linea(doc, cuerpo, "Pausa", "la sesión se pausó");
      for (const g of GUION) linea(doc, cuerpo, conPsicologo(g.label, estado.config.psicologo), d[g.key]);
      if (d.video_id) {
        const caja = crear(doc, "div", "video-detalle");
        const fila = crear(doc, "div", "fila");
        agregar(fila, boton(doc, "Ver video", "ghost", () => verVideo(d, caja)),
          botonEliminarVideo(d));
        agregar(cuerpo, fila, caja);
      }
      cuerpo.appendChild(botonEliminar(app, async () => {
        if (d.video_id) { try { await quitarVideoSolo(d); } catch { /* el registro se elimina igual */ } }
        await app.eliminar("sesiones", d.id);
      }));
      agregar(t, ver, cuerpo);
      lista.appendChild(t);
    }
  }

  function botonEliminarVideo(d) {
    const b = botonEliminar(app, () => quitarVideo(d));
    b.textContent = "Eliminar video";
    return b;
  }

  async function quitarVideoSolo(d) {
    const av = await crearAlmacenVideos();
    try { await av.eliminar(d.video_id); } finally { av.cerrar(); }
  }

  // ----- gráfica -----
  function repintarGrafica() {
    vaciar(graficaWrap);
    const serie = serieVFC(estado.datos.sesiones);
    if (serie.length < 2) return;
    const W = 600, H = 140, M = 14;
    const pts = puntosGrafica(serie, W, H, M);
    const panel = crear(doc, "div", "panel");
    panel.appendChild(crear(doc, "div", "nota", "Variación personal, basal y cierre, por sesión"));
    const svg = doc.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.setAttribute("class", "grafica");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Variación basal y de cierre por sesión");
    for (const [clave, punteado] of [["basal", false], ["cierre", true]]) {
      const pl = doc.createElementNS(SVG_NS, "polyline");
      pl.setAttribute("points", pts[clave].map((q) => q[0].toFixed(1) + "," + q[1].toFixed(1)).join(" "));
      pl.setAttribute("fill", "none");
      pl.setAttribute("stroke", "currentColor");
      pl.setAttribute("stroke-width", "2.5");
      if (punteado) pl.setAttribute("stroke-dasharray", "6 5");
      svg.appendChild(pl);
      for (const q of pts[clave]) {
        const c = doc.createElementNS(SVG_NS, "circle");
        c.setAttribute("cx", q[0].toFixed(1));
        c.setAttribute("cy", q[1].toFixed(1));
        c.setAttribute("r", "3");
        c.setAttribute("fill", punteado ? "none" : "currentColor");
        c.setAttribute("stroke", "currentColor");
        svg.appendChild(c);
      }
    }
    panel.appendChild(svg);
    const ley = crear(doc, "div", "leyenda");
    for (const [txt, punteado] of [["Basal", false], ["Cierre", true]]) {
      const item = crear(doc, "span");
      const mini = doc.createElementNS(SVG_NS, "svg");
      mini.setAttribute("viewBox", "0 0 28 8");
      const l = doc.createElementNS(SVG_NS, "line");
      l.setAttribute("x1", "0"); l.setAttribute("y1", "4"); l.setAttribute("x2", "28"); l.setAttribute("y2", "4");
      l.setAttribute("stroke", "currentColor"); l.setAttribute("stroke-width", "2.5");
      if (punteado) l.setAttribute("stroke-dasharray", "6 5");
      mini.appendChild(l);
      item.appendChild(mini);
      item.appendChild(doc.createTextNode(txt));
      ley.appendChild(item);
    }
    panel.appendChild(ley);
    panel.appendChild(crear(doc, "p", "nota", TEXTOS.nota_vfc));
    graficaWrap.appendChild(panel);
  }

  function repintarPausa() {
    vaciar(bloquePausa);
    vaciar(avisoPausaForm);
    const r = reglaPausa(estado.datos, estado.config);
    if (r.pausa) {
      for (const t of r.textos) bloquePausa.appendChild(crear(doc, "div", "aviso-neutro", t));
      avisoPausaForm.appendChild(crear(doc, "div", "aviso-neutro", "La sesión profunda queda cerrada mientras la regla de pausa esté activa."));
    }
    // Con la regla de pausa activa la sesión profunda no se abre (el Taller hace lo mismo con toda práctica activadora).
    form.classList.toggle("oculto", r.pausa);
  }

  function repintar() {
    repintarPausa();
    repintarHistorial();
    repintarGrafica();
    repintarVideo();
    repintarNivelFinal();
    for (const x of app.bloquesBienestar) x.repintar();
  }
  estado.suscribirConfig(() => { repintarPistaSesion(); repintar(); });
  repintarPistaSesion();
  repintarNivelFinal();
  repintarVideo();
  bConectar.classList.toggle("oculto", !soportaBluetooth());
  textoSinBluetooth.classList.toggle("oculto", soportaBluetooth());
  filaConectar.appendChild(bConectar);
  return { repintar };
}

function montarRevision(app) {
  const { doc, estado } = app;
  const vista = doc.getElementById("view-revision");
  const panel = crear(doc, "section", "panel");
  panel.appendChild(crear(doc, "h2", null, "Revisión de los últimos siete días"));
  panel.appendChild(crear(doc, "p", "nota", "Resumen calculado con lo que registraste. Llévalo a tu sesión de supervisión."));
  const cuerpo = crear(doc, "div");
  const estadoCopia = crear(doc, "div", "nota", "");
  const bCopiar = boton(doc, "Copiar resumen", "ghost", () => {
    const nav = app.win.navigator;
    if (!nav.clipboard || !nav.clipboard.writeText) { app.aviso("error", "No se pudo copiar en esta vista."); return; }
    nav.clipboard.writeText(textoRevision(estado.datos, estado.config)).then(
      () => { estadoCopia.textContent = "Copiado."; },
      () => app.aviso("error", "No se pudo copiar en esta vista."));
  });
  const bDescargar = boton(doc, "Descargar resumen", "ghost", () => {
    descargarTexto(app, "revision_semanal_" + hoy() + ".txt", textoRevision(estado.datos, estado.config), "text/plain;charset=utf-8");
  });
  const fila = crear(doc, "div", "fila"); agregar(fila, bCopiar, bDescargar);
  agregar(panel, cuerpo, fila, estadoCopia);
  vista.appendChild(panel);

  function repintar() {
    vaciar(cuerpo);
    let aviso = null;
    textoRevision(estado.datos, estado.config).split("\n").forEach((txt, i) => {
      if (txt === "Regla de pausa") { aviso = crear(doc, "div", "aviso-neutro"); cuerpo.appendChild(aviso); }
      if (!txt) { if (!aviso) cuerpo.appendChild(crear(doc, "div", null, " ")); return; }
      const esTitulo = i === 0 || txt.charAt(0) !== "-";
      const fl = crear(doc, "div", esTitulo ? "destacado fila-texto" : "", txt);
      (aviso || cuerpo).appendChild(fl);
    });
  }
  estado.suscribirConfig(repintar);
  return { repintar };
}

function montarAjustes(app) {
  const { doc, estado } = app;
  const vista = doc.getElementById("view-ajustes");
  const panel = crear(doc, "section", "panel");
  panel.appendChild(crear(doc, "h2", null, "Ajustes"));

  const psicologo = entrada(doc, "text", 40);
  psicologo.placeholder = "tu psicólogo";
  const nivelFinal = casilla(doc, "Mostrar el nivel al terminar la sesión");
  const video = casilla(doc, "Grabar video en la sesión profunda");

  const diarioActivo = casilla(doc, "Recordatorio diario");
  const diarioHora = entrada(doc, "time");
  const semActivo = casilla(doc, "Recordatorio semanal");
  const semDia = doc.createElement("select");
  DIAS_SEMANA.forEach((d, i) => semDia.appendChild(opcion(doc, String(i), d)));
  const semHora = entrada(doc, "time");
  const bPermiso = boton(doc, "Permitir avisos", "ghost", async () => {
    const r = await app.recordatorios.pedirPermiso();
    estadoPermiso.textContent = r === "granted" ? "Avisos permitidos."
      : r === "denied" ? "Avisos bloqueados en este navegador." : r === "default" ? "Aún no se decidió." : "Este navegador no permite avisos.";
  });
  const estadoPermiso = crear(doc, "div", "nota", "");

  const ritmo = entrada(doc, "number"); ritmo.min = "4"; ritmo.max = "10";

  // Proceso: calendario, ayuda y arranque (especificación del proceso, 3.12)
  const diaSesion = doc.createElement("select");
  diaSesion.appendChild(opcion(doc, "-1", "Sin día fijo"));
  DIAS_SEMANA.forEach((d, i) => diaSesion.appendChild(opcion(doc, String(i), d)));
  const tituloCal = entrada(doc, "text", 40);
  const lugarIcs = casilla(doc, "Incluir lugar y enlace en el archivo de calendario");
  const recCitas = entrada(doc, "number"); recCitas.min = "0"; recCitas.max = "10080";
  const contacto = entrada(doc, "text", 40);
  contacto.placeholder = "Número acordado";
  const inicio = doc.createElement("select");
  inicio.appendChild(opcion(doc, "hoy", "Hoy"));
  inicio.appendChild(opcion(doc, "diario", "Diario"));
  const copiaMsg = crear(doc, "div", "nota", "");
  const bCopia = boton(doc, "Descargar copia previa a la actualización", "ghost", async () => {
    try {
      const c = await estado.almacen.collection("sistema").doc("respaldo_premigracion").get();
      if (!c || !c.respaldo) { copiaMsg.textContent = "No hay una copia previa en este aparato."; return; }
      descargarTexto(app, "autoterapia_copia_previa_" + hoy() + ".json", JSON.stringify(c.respaldo), "application/json");
      copiaMsg.textContent = "Copia previa descargada.";
    } catch { copiaMsg.textContent = "No se pudo leer la copia previa."; }
  });
  const invalidosMsg = crear(doc, "div", "nota", "");

  const umbrales = [
    ["umbral_pico_lpm", "Subida de pulso que marca un pico (latidos por minuto)", 5, 60],
    ["pausa_sesiones_consecutivas", "Sesiones seguidas para la regla de pausa", 2, 5],
    ["pausa_dias_bienestar", "Días seguidos de sueño o ánimo para la regla de pausa", 2, 7],
    ["bienestar_umbral_bajo", "Valor de sueño o ánimo que cuenta como bajo (1 a 4)", 1, 4],
  ].map(([clave, rot, min, max]) => {
    const i = entrada(doc, "number"); i.min = String(min); i.max = String(max);
    const nota = crear(doc, "div", "nota", "");
    return { clave, rot, input: i, nota };
  });

  const estadoAlm = crear(doc, "div", "nota", "");
  const respaldoMsg = crear(doc, "div", "nota", "");
  const archivo = doc.createElement("input");
  archivo.type = "file";
  archivo.accept = "application/json";
  archivo.className = "oculto";

  const bDescargar = boton(doc, "Descargar respaldo", "ghost", async () => {
    try {
      const r = await estado.almacen.exportar();
      descargarTexto(app, "autoterapia_respaldo_" + hoy() + ".json", JSON.stringify(r), "application/json");
      respaldoMsg.textContent = "Respaldo descargado.";
    } catch { respaldoMsg.textContent = "No se pudo crear el respaldo."; }
  });
  const bImportar = boton(doc, "Importar respaldo", "ghost", () => archivo.click());
  archivo.addEventListener("change", async () => {
    const f = archivo.files && archivo.files[0];
    archivo.value = "";
    if (!f) return;
    if (f.size > MAX_RESPALDO_BYTES) { respaldoMsg.textContent = "El archivo pesa más de 20 MB y no se importa."; return; }
    let obj;
    try { obj = JSON.parse(await f.text()); } catch { respaldoMsg.textContent = "El archivo no es un respaldo válido."; return; }
    const opcionesImport = { modo: "fusionar", validar: (c, reg) => validarCualquiera(c, reg) };
    try {
      // Primero se cuenta lo que haría: si reemplaza registros que ya tienes, se pide confirmación antes de escribir.
      const previa = await estado.almacen.importar(obj, { ...opcionesImport, simular: true });
      if (previa.reemplazos > 0) {
        importarPendiente = { obj, opcionesImport };
        bConfirmarImport.classList.remove("oculto");
        respaldoMsg.textContent = "Este respaldo reemplaza " + previa.reemplazos + " registro(s) que ya tienes. Lo que se reemplaza queda guardado en «conflicto». Toca «Confirmar la importación» para seguir.";
        return;
      }
      await ejecutarImportacion(obj, opcionesImport);
    } catch { respaldoMsg.textContent = "El archivo no es un respaldo válido."; }
  });
  async function ejecutarImportacion(obj, opcionesImport) {
    const r = await estado.almacen.importar(obj, opcionesImport);
    respaldoMsg.textContent = "Se importaron " + r.importados + ". Se omitieron " + r.omitidos + "."
      + (r.conflictos ? " " + r.conflictos + " quedaron en «conflicto» para revisar." : "");
  }
  let importarPendiente = null;
  const bConfirmarImport = boton(doc, "Confirmar la importación", "ghost oculto", async () => {
    const p = importarPendiente;
    importarPendiente = null;
    bConfirmarImport.classList.add("oculto");
    if (!p) return;
    try { await ejecutarImportacion(p.obj, p.opcionesImport); } catch { respaldoMsg.textContent = "No se pudo importar el respaldo."; }
  });
  const filaRespaldo = crear(doc, "div", "fila"); agregar(filaRespaldo, bDescargar, bImportar, bConfirmarImport, archivo);

  agregar(panel,
    campo(doc, "¿Cómo llamas a tu psicólogo?", psicologo),
    nivelFinal.etiqueta, video.etiqueta,
    crear(doc, "h3", null, "Recordatorios"),
    diarioActivo.etiqueta, campo(doc, "Hora del diario", diarioHora),
    semActivo.etiqueta, campo(doc, "Día de la revisión semanal", semDia), campo(doc, "Hora de la revisión semanal", semHora),
    bPermiso, estadoPermiso,
    crear(doc, "p", "nota", "Los avisos solo suenan con la aplicación abierta o en segundo plano."),
    crear(doc, "h3", null, "Respiración"), campo(doc, "Respiraciones por minuto", ritmo),
    crear(doc, "h3", null, "Proceso"),
    campo(doc, "Día de la sesión", diaSesion),
    campo(doc, "Título que lleva el archivo de calendario", tituloCal), lugarIcs.etiqueta,
    campo(doc, "Aviso antes de una cita (minutos)", recCitas),
    campo(doc, "Contacto de ayuda acordado", contacto),
    campo(doc, "Pantalla con la que abre", inicio),
    crear(doc, "h3", null, "Respaldo"), filaRespaldo, respaldoMsg,
    bCopia, copiaMsg, invalidosMsg,
    crear(doc, "p", "nota", "El respaldo no incluye los videos ni el audio. Se descargan por separado en la pestaña Grabaciones."),
    crear(doc, "h3", null, "Umbrales"));
  for (const u of umbrales) agregar(panel, campo(doc, u.rot, u.input), u.nota);
  agregar(panel, crear(doc, "h3", null, "Almacenamiento"), estadoAlm);
  // Rol del aparato (especificación del proceso, 3.13): el psicólogo elige «Soy el psicólogo» una vez.
  const rolMsg = crear(doc, "div", "nota", "");
  let rolArmado = false;
  const bRol = boton(doc, "Soy el psicólogo", "ghost", async () => {
    if (!rolArmado) {
      rolArmado = true;
      rolMsg.textContent = "Este aparato pasará al modo del psicólogo. Lo que guardaste como persona sigue aquí, pero no se ve en ese modo. Toca otra vez para confirmar.";
      bRol.textContent = "Confirmar: soy el psicólogo";
      return;
    }
    try { await app.fijarRol("psicologo"); } catch { rolMsg.textContent = "No se pudo cambiar el rol."; }
  });
  agregar(panel, crear(doc, "h3", null, "Rol de este aparato"),
    crear(doc, "p", "nota", "Este aparato es de la persona. Si lo vas a usar como psicólogo para leer paquetes y armar la devolución, elige esta opción."),
    bRol, rolMsg);
  vista.appendChild(panel);

  function enfocado(n) { return doc.activeElement === n; }

  function repintar() {
    const c = estado.config;
    if (!enfocado(psicologo)) psicologo.value = c.psicologo === "tu psicólogo" ? "" : c.psicologo;
    nivelFinal.input.checked = !!c.mostrar_nivel_final;
    video.input.checked = !!c.grabar_video;
    diarioActivo.input.checked = !!c.recordatorio_diario.activo;
    if (!enfocado(diarioHora)) diarioHora.value = c.recordatorio_diario.hora;
    semActivo.input.checked = !!c.recordatorio_semanal.activo;
    semDia.value = String(c.recordatorio_semanal.dia);
    if (!enfocado(semHora)) semHora.value = c.recordatorio_semanal.hora;
    if (!enfocado(ritmo)) ritmo.value = String(c.respiraciones_por_minuto);
    diaSesion.value = String(c.dia_sesion);
    if (!enfocado(tituloCal)) tituloCal.value = c.titulo_calendario;
    lugarIcs.input.checked = !!c.ics_incluir_lugar;
    if (!enfocado(recCitas)) recCitas.value = String(c.recordatorio_citas_min);
    if (!enfocado(contacto)) contacto.value = c.contacto_ayuda;
    inicio.value = c.vista_inicio;
    const nInv = Array.isArray(estado.invalidos) ? estado.invalidos.length : 0;
    invalidosMsg.textContent = nInv ? "Hay " + nInv + " registros de antes que no pasan la validación. Se conservaron sin cambios." : "";
    for (const u of umbrales) {
      if (!enfocado(u.input)) u.input.value = String(c[u.clave]);
      u.nota.textContent = "Por validar con " + c.psicologo;
    }
    estadoAlm.textContent = estado.almacen && estado.almacen.persistente
      ? "Guardado en este dispositivo."
      : "Este navegador no deja guardar en el dispositivo. Lo que escribas se pierde al cerrar.";
  }
  estado.suscribirConfig(repintar);

  psicologo.addEventListener("change", () => app.guardarConfig({ psicologo: psicologo.value }));
  nivelFinal.input.addEventListener("change", () => app.guardarConfig({ mostrar_nivel_final: nivelFinal.input.checked }));
  video.input.addEventListener("change", () => app.guardarConfig({ grabar_video: video.input.checked }));
  const guardarDiario = () => app.guardarConfig({ recordatorio_diario: { activo: diarioActivo.input.checked, hora: diarioHora.value } });
  diarioActivo.input.addEventListener("change", guardarDiario);
  diarioHora.addEventListener("change", guardarDiario);
  const guardarSemanal = () => app.guardarConfig({
    recordatorio_semanal: { activo: semActivo.input.checked, dia: Number(semDia.value), hora: semHora.value },
  });
  semActivo.input.addEventListener("change", guardarSemanal);
  semDia.addEventListener("change", guardarSemanal);
  semHora.addEventListener("change", guardarSemanal);
  ritmo.addEventListener("change", () => app.guardarConfig({ respiraciones_por_minuto: Number(ritmo.value) }));
  diaSesion.addEventListener("change", () => app.guardarConfig({ dia_sesion: Number(diaSesion.value) }));
  tituloCal.addEventListener("change", () => app.guardarConfig({ titulo_calendario: tituloCal.value }));
  lugarIcs.input.addEventListener("change", () => app.guardarConfig({ ics_incluir_lugar: lugarIcs.input.checked }));
  recCitas.addEventListener("change", () => app.guardarConfig({ recordatorio_citas_min: Number(recCitas.value) }));
  contacto.addEventListener("change", () => app.guardarConfig({ contacto_ayuda: contacto.value }));
  inicio.addEventListener("change", () => app.guardarConfig({ vista_inicio: inicio.value }));
  for (const u of umbrales) u.input.addEventListener("change", () => app.guardarConfig({ [u.clave]: Number(u.input.value) }));
  return { repintar };
}

// ---------------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------------

/** Texto de ayuda inmediata con el contacto acordado, para Hoy y las demás pantallas del proceso. */
function crearAyudaInmediataUI(app) {
  const { doc, estado } = app;
  const caja = crear(doc, "div", "nota");
  caja.appendChild(crear(doc, "p", null, TEXTOS.ayuda_inmediata));
  const contacto = estado.config.contacto_ayuda;
  if (contacto) caja.appendChild(crear(doc, "p", null, "Contacto acordado: " + contacto));
  return caja;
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
  win.setTimeout(() => win.URL.revokeObjectURL(url), 1500);
}

const FRASE_LARGO = 6;
const FRASE_VISIBLE_MS = 5 * 60 * 1000;
const FRASE_SILABAS = ["ba", "be", "bi", "bo", "bu", "ca", "co", "cu", "da", "de", "di", "do", "fa", "fe", "fo", "ga", "go", "la", "le", "li", "lo", "ma", "me", "mi", "mo", "na", "ne", "ni", "no", "pa", "pe", "pi", "po", "ra", "re", "ri", "ro", "sa", "se", "si", "so", "ta", "te", "ti", "to", "va", "ve", "vi", "vo"];

/** Frase al azar para el sobre: seis grupos de tres sílabas. Con 48 sílabas por posición da unos 150 bits. */
function fraseAlAzar(win) {
  const bytes = new Uint8Array(FRASE_LARGO * 3);
  win.crypto.getRandomValues(bytes);
  const grupos = [];
  for (let g = 0; g < FRASE_LARGO; g++) {
    let palabra = "";
    for (let k = 0; k < 3; k++) palabra += FRASE_SILABAS[bytes[g * 3 + k] % FRASE_SILABAS.length];
    grupos.push(palabra);
  }
  return grupos.join("-");
}

// Secciones de la vista previa que se pueden quitar entera → lista del contenido y colección de sus ids.
const SECCIONES_QUITABLES = {
  "Plan": ["plan", "plan"], "Fases": ["fases", "fase"], "Tareas": ["tareas", "tarea"],
  "Entregas marcadas": ["entregas", "entrega"], "Recomendaciones y respuesta a cada una": ["recomendaciones", "recomendacion"],
  "Citas": ["citas", "cita"], "Sesiones con el psicólogo": ["sesiones_psicologo", "sesion_psicologo"],
  "Conclusiones": ["conclusiones", "conclusion"], "Seguimientos": ["seguimientos", "seguimiento"],
  "Aplicaciones de cuestionarios": ["aplicaciones_test", "aplicacion_test"],
  "Curso: notas y preguntas marcadas": ["avance_curso", "avance_curso"], "Documentos": ["documentos", "documento"],
  "Diario": ["registros:diario", "diario"], "Estudio": ["registros:estudio", "estudio"],
  "Sesiones profundas": ["registros:sesiones", "sesiones"], "Sesiones cortas": ["registros:sesion_corta", "sesion_corta"],
  "Sueño y ánimo": ["registros:bienestar", "bienestar"],
};

// Secciones de texto que también se pueden quitar entera. Retiros y bitácora no se quitan.
const TEXTOS_QUITABLES = {
  "Revisión semanal": (c) => { c.revision_texto = ""; },
  "Temas para llevar": (c) => { c.para_psicologo = []; delete c.para_llevar_texto; c.aviso_tema_retirado = true; },
  "Aviso de pausa y parámetros vigentes": (c) => { delete c.pausa; delete c.parametros; },
};

function idsDeSeccion(paquete, clave) {
  const c = paquete.contenido || {};
  const lista = clave.startsWith("registros:") ? (c.registros_compartidos || {})[clave.slice(10)] : c[clave];
  return Array.isArray(lista) ? lista.map((r) => r && r.id).filter((x) => typeof x === "string") : [];
}

/** Paquete semanal para el contexto de Compartir: arma, muestra la vista previa y sella con una frase. */
const MAX_BYTES_ADJUNTO_PAQUETE = 5 * 1024 * 1024;
const MAX_BYTES_ADJUNTOS_PAQUETE = 15 * 1024 * 1024;

/** Base64 de un Blob sin pasar de un trozo a la vez por String.fromCharCode. */
async function blobABase64(win, blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return win.btoa(bin);
}


export function crearServicioPaquete(app, adjuntos) {
  const { estado, win } = app;
  const envios = estado.envios;
  // Archivos de los documentos con permiso vigente. Se leen aparte porque armar() es síncrono; al llegar se repinta Compartir.
  const archivos = new Map();
  let leyendo = false;
  function permisoDeDocumentos() {
    return (estado.proceso.permiso || []).some((p) => p && p.coleccion === "documento" && !p.revocado);
  }
  async function leerArchivos() {
    if (leyendo || !adjuntos || !permisoDeDocumentos()) return;
    leyendo = true;
    try {
      let nuevos = 0;
      for (const d of estado.proceso.documento || []) {
        if (!d || typeof d.adjunto_id !== "string" || archivos.has(d.adjunto_id)) continue;
        const blob = await adjuntos.obtener(d.adjunto_id);
        if (!blob || blob.size > MAX_BYTES_ADJUNTO_PAQUETE) continue;
        archivos.set(d.adjunto_id, { adjunto_id: d.adjunto_id, mime: d.mime, base64: await blobABase64(win, blob), bytes: blob.size });
        nuevos++;
      }
      if (nuevos && app.avisarDatos) app.avisarDatos();
    } catch { /* sin archivos: el paquete lleva el documento sin su archivo */ } finally { leyendo = false; }
  }
  function archivosParaPaquete() {
    let total = 0;
    const salida = [];
    for (const a of archivos.values()) {
      if (total + a.bytes > MAX_BYTES_ADJUNTOS_PAQUETE) continue;
      total += a.bytes;
      salida.push({ adjunto_id: a.adjunto_id, mime: a.mime, base64: a.base64 });
    }
    return salida;
  }
  function opciones(o, extra) {
    const base = o && typeof o === "object" ? o : {};
    const quitar = base.quitar && typeof base.quitar === "object" ? base.quitar : {};
    const lineasTemas = (Array.isArray(quitar.lineas) ? quitar.lineas : [])
      .filter((q) => q && q.seccion === "Temas para llevar").map((q) => String(q.linea));
    const cadena = (estado.proceso.bitacora || []).filter((e) => e.aparato === estado.aparato)
      .sort((a, b) => a.secuencia - b.secuencia);
    const config = base.retirar_carga_pesada ? { ...(base.config || estado.config), compartir_carga_pesada: false } : (base.config || estado.config);
    return {
      tipo: "semanal",
      emisor: { rol: "persona", aparato: estado.aparato, huella_clave: "" },
      consentimiento: { version_texto: VERSION_TEXTO_CONSENTIMIENTO },
      config, hoyISO: base.hoyISO, quitar_temas: lineasTemas, bitacora: cadena, adjuntos: archivosParaPaquete(),
      // Cadena de envíos: secuencia y huella del sobre anterior, retiros ya pedidos y tramo de bitácora aún no enviado.
      secuencia: envios.secuencia + 1, previo: envios.huella_sobre, retiros_ya_enviados: envios.retiros,
      desde_secuencia: envios.bitacora_hasta + 1, ...extra,
    };
  }
  return {
    /** Lo que se puede quitar de la vista previa: secciones de registros y de texto; por línea, también los registros y la revisión semanal. */
    quitable(seccion, esLinea) {
      if (esLinea) return Boolean(SECCIONES_QUITABLES[seccion]) || seccion === "Temas para llevar" || seccion === "Revisión semanal";
      return Boolean(SECCIONES_QUITABLES[seccion]) || Boolean(TEXTOS_QUITABLES[seccion]);
    },
    armar(datos, permisos, periodo, o) {
      leerArchivos();
      const quitar = o && o.quitar && Array.isArray(o.quitar.secciones) ? o.quitar.secciones : [];
      const lineasQuitar = o && o.quitar && Array.isArray(o.quitar.lineas) ? o.quitar.lineas.filter((q) => q && typeof q === "object") : [];
      let paq = armarPaquete(datos, permisos, periodo, opciones(o, {}));
      const excluir = {};
      for (const nombre of quitar) {
        const q = SECCIONES_QUITABLES[nombre];
        if (!q) continue;
        const ids = idsDeSeccion(paq, q[0]);
        if (ids.length) excluir[q[1]] = (excluir[q[1]] || []).concat(ids);
      }
      // Quitar una línea saca del paquete el registro al que pertenece esa línea.
      const c0 = paq.contenido || {};
      for (const q of lineasQuitar) {
        const def = SECCIONES_QUITABLES[q.seccion];
        if (!def) continue;
        const items = def[0].startsWith("registros:") ? (c0.registros_compartidos || {})[def[0].slice(10)] : c0[def[0]];
        for (const r of Array.isArray(items) ? items : []) {
          if (r && typeof r.id === "string" && lineasDeRegistro(r).includes(String(q.linea))) excluir[def[1]] = (excluir[def[1]] || []).concat(r.id);
        }
      }
      if (Object.keys(excluir).length) paq = armarPaquete(datos, permisos, periodo, opciones(o, { excluir, id: paq.id, ahora: new Date(paq.creado) }));
      for (const nombre of quitar) if (TEXTOS_QUITABLES[nombre]) TEXTOS_QUITABLES[nombre](paq.contenido);
      for (const q of lineasQuitar) {
        if (q.seccion === "Revisión semanal" && typeof paq.contenido.revision_texto === "string") {
          paq.contenido.revision_texto = paq.contenido.revision_texto.split(/\r?\n/)
            .filter((l) => l.replace(/\s+$/, "") !== String(q.linea)).join("\n");
        }
      }
      return paq;
    },
    vistaPrevia: (paq) => vistaPreviaPaquete(paq),
    async sellar(paq) {
      const frase = fraseAlAzar(win);
      const sobre = await sellarPaquete(paq, { frase }, win.crypto.subtle, undefined, { vista_confirmada: huellaVista(paq) });
      // Cadena de envíos: el siguiente paquete sigue a este.
      envios.secuencia = paq.secuencia;
      envios.huella_sobre = huellaSobre(sobre);
      envios.retiros = Array.from(new Set(envios.retiros.concat((paq.contenido.retiros || []).map((r) => r.permiso_id))));
      const tramo = paq.contenido.bitacora_tramo || [];
      if (tramo.length) envios.bitacora_hasta = Math.max(envios.bitacora_hasta, ...tramo.map((e) => e.secuencia));
      try { await estado.almacen.collection("sistema").doc("envios").set({ ...envios }); } catch { app.aviso("error", "No se pudo anotar el envío."); }
      app.aviso("frase", "Frase de este paquete. Entrégasela a tu psicólogo por otro medio. La aplicación no la guarda: " + frase);
      win.setTimeout(() => app.aviso("frase", ""), FRASE_VISIBLE_MS);
      return { texto: JSON.stringify(sobre), nombre: "autoterapia-paquete-" + paq.creado.slice(0, 10) + ".atp" };
    },
  };
}

const TEXTO_VERSION_NUEVA = "Hay una versión nueva de la aplicación. Guarda lo que estás escribiendo antes de actualizar.";

// El aviso de versión nueva espera mientras hay una práctica (body.en-practica) o una grabación (body.grabando),
// no se muestra ni se anuncia al lector, y reaparece al terminar.
function avisoVersionNueva(win, app) {
  const doc = app.doc;
  const accion = { texto: "Actualizar ahora", hacer: () => aplicarActualizacion(win) };
  let visible = false;
  const ocupada = () => {
    const c = doc.body && doc.body.classList;
    return Boolean(c && typeof c.contains === "function" && (c.contains("en-practica") || c.contains("grabando")));
  };
  const sincronizar = () => {
    const mostrar = !ocupada();
    if (mostrar === visible) return;
    visible = mostrar;
    app.aviso("version_nueva", mostrar ? TEXTO_VERSION_NUEVA : "", mostrar ? accion : undefined);
  };
  if (typeof win.MutationObserver === "function" && doc.body) {
    new win.MutationObserver(sincronizar).observe(doc.body, { attributes: true, attributeFilter: ["class"] });
  } else if (typeof win.setInterval === "function") {
    win.setInterval(sincronizar, 1500);
  }
  sincronizar();
}

function registrarServiceWorker(win, app) {
  try {
    const nav = win.navigator;
    const loc = win.location;
    const seguro = loc && (loc.protocol === "https:" || loc.hostname === "localhost");
    if (nav && "serviceWorker" in nav && seguro) {
      // La actualización se vigila cuando el registro ya existe. La versión nueva espera hasta que la persona toque «Actualizar ahora».
      nav.serviceWorker.register("./sw.js").then(() => {
        if (!app) return;
        vigilarActualizacion(win, {
          alHaberNueva: () => avisoVersionNueva(win, app),
          alCambiarEnOtraVentana: () => app.aviso("version_otra", "La aplicación se actualizó en otra ventana. Recarga esta cuando termines lo que estás haciendo."),
        });
      }).catch(() => {});
    }
  } catch { /* sigue sin service worker */ }
}

/**
 * Modo del psicólogo: la misma aplicación con otra navegación (las siete vistas de ui-lector.js) y la base «autoterapia_lector».
 * No tiene Diario, Mapa ni Simulador. Volver al modo de la persona borra la base del lector, con doble confirmación.
 */
async function iniciarModoPsicologo(app) {
  const { doc, win, estado } = app;
  doc.body.classList.add("modo-psicologo");
  for (const id of ["tabs", "subtabs"]) { const n = doc.getElementById(id); if (n) n.hidden = true; }
  for (const nodo of doc.querySelectorAll(".view")) nodo.classList.toggle("on", nodo.id === "view-lector");
  const sitio = doc.getElementById("view-lector");

  const base = await abrirAlmacen({
    nombre: NOMBRE_BD_LECTOR_APP,
    colecciones: [...COLECCIONES_LECTOR],
    alVersionNueva: (m) => app.aviso("version", m),
    alBloqueo: () => app.aviso("bloqueo", "Hay otra ventana de la aplicación abierta. Ciérrala para terminar de actualizar."),
  });
  if (!base.persistente) app.aviso("persistencia", "Este navegador no deja guardar en el dispositivo. Lo que abras se pierde al cerrar.");
  const almacenLector = crearAlmacenLector(base, COLECCIONES_LECTOR);

  let modulosCurso = [];
  try {
    const ruta = (await import("./curso/ruta.json", { with: { type: "json" } })).default;
    modulosCurso = cargarRuta(ruta).modulos;
  } catch { modulosCurso = []; }

  // Barra de rol, con la salida protegida: dos confirmaciones y se borra la base del lector.
  const barra = crear(doc, "div", "nota");
  const aviso = crear(doc, "span", null, "Este aparato está en modo psicólogo. ");
  const msg = crear(doc, "p", "nota", "");
  let paso = 0;
  const bSalir = boton(doc, "Volver al modo de la persona", "ghost", async () => {
    paso += 1;
    if (paso === 1) { msg.textContent = "Se borrarán los paquetes recibidos y los borradores de este aparato. Toca otra vez para continuar."; return; }
    if (paso === 2) { msg.textContent = "Última confirmación: no se puede deshacer. Toca otra vez para borrar y volver."; return; }
    try { await almacenLector.vaciar(); await app.fijarRol("persona"); } catch { paso = 0; msg.textContent = "No se pudo cambiar el rol."; }
  });
  barra.appendChild(aviso);
  barra.appendChild(bSalir);
  barra.appendChild(msg);
  sitio.appendChild(barra);

  const contenedor = crear(doc, "div");
  sitio.appendChild(contenedor);
  const vista = montarLector(contenedor, {
    obtenerConfig: () => estado.config,
    subtle: win.crypto && win.crypto.subtle,
    azar: win.crypto,
    almacenLector,
    aparato: estado.aparato,
    ahora: () => new Date(),
    descargar: (nombre, blob) => descargarBlob(app, nombre, blob),
    modulosCurso: () => modulosCurso,
    crearAyudaInmediata: () => crearAyudaInmediataUI(app),
  });
  app.lector = vista;
  const tit = doc.querySelector("header.cabecera p");
  if (tit) tit.textContent = "Modo del psicólogo: lees lo que la persona decidió compartir";
}

// ---------------------------------------------------------------------------
// Práctica con banda desde el Taller y tendencia del cuerpo en Seguimiento
// ---------------------------------------------------------------------------

export const TEXTO_BOTON_BANDA = "Hacer con banda de pulso";
export const TEXTO_NOTA_BANDA = "Con la banda se miden dos momentos quietos, antes y después de la práctica. Es la tendencia del cuerpo: no es un dato médico.";
export const TEXTO_SIN_GUARDAR_MEDICION = "Esta versión todavía no guarda mediciones. La lectura se vio, pero no quedó anotada.";
export const TEXTO_SIN_MEDICIONES = "Todavía no hay mediciones guardadas con la banda.";

/** Fuente de pulso de la práctica con banda: la banda real o, para probar, una señal de prueba del modelo fisio-1. */
export function crearFuenteBanda({ simulada, practica_id }) {
  if (!simulada) return crearFuentePolar();
  const escenario = practica_id === "respiracion_lenta" || practica_id === "arbol" ? "respiracion_lenta" : "reposo_estable";
  const traza = generarTrazaFisio({ escenario, semilla: 7 });
  return crearFuenteSimulada(traza.paquetes, { tiempoReal: true, velocidad: VELOCIDAD_SIMULADA });
}

/**
 * Resumen de la tendencia del cuerpo por práctica y postura: la última medición frente a
 * la línea base móvil de las anteriores. Devuelve frases, nunca un valor único.
 * @param {object[]} mediciones registros de la colección «medicion»
 */
export function resumenTendenciaCuerpo(mediciones) {
  const lista = Array.isArray(mediciones) ? mediciones.filter((m) => m && typeof m === "object" && m.fuente === "banda" && typeof m.creado === "string") : [];
  const grupos = new Map();
  for (const m of lista) {
    const clave = m.practica_id + "|" + m.postura;
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(m);
  }
  const salida = [];
  for (const [, g] of grupos) {
    g.sort((a, b) => (a.creado < b.creado ? 1 : a.creado > b.creado ? -1 : 0));
    const ultima = g[0];
    const p = practicaPorId(ultima.practica_id);
    const base = lineaBase(lista, { practica_id: ultima.practica_id, postura: ultima.postura, antes_de: ultima.creado, excluir_id: ultima.id });
    const cmp = comparar({ fiable: ultima.fiable === "si", motivos: [], inicio: ultima.inicio, cierre: ultima.cierre }, base);
    salida.push({
      practica_id: ultima.practica_id,
      practica: p ? p.nombre : ultima.practica_id,
      postura: ultima.postura,
      postura_nombre: NOMBRES_POSTURA[ultima.postura] || ultima.postura,
      n: g.length,
      ultima_fecha: typeof ultima.fecha === "string" ? ultima.fecha : "",
      lineas: lineasTendencia(cmp),
    });
  }
  salida.sort((a, b) => (a.ultima_fecha < b.ultima_fecha ? 1 : a.ultima_fecha > b.ultima_fecha ? -1 : 0));
  return salida;
}

/** Panel «Tendencia del cuerpo» para Seguimiento. Solo lee; no escribe nada. */
export function montarTendenciaCuerpo(contenedor, contexto) {
  const doc = contenedor.ownerDocument;
  const panel = crear(doc, "section", "panel tendencia-cuerpo");
  const cuerpo = crear(doc, "div");
  agregar(panel, crear(doc, "h2", null, TITULO_TENDENCIA), crear(doc, "p", "nota", TEXTO_TENDENCIA), cuerpo, crear(doc, "p", "nota", AVISO_NUMERO));
  contenedor.appendChild(panel);
  function repintar() {
    vaciar(cuerpo);
    const proceso = contexto.proceso();
    const filas = resumenTendenciaCuerpo(proceso && proceso.medicion);
    if (filas.length === 0) { cuerpo.appendChild(crear(doc, "p", "muted", TEXTO_SIN_MEDICIONES)); return; }
    for (const f of filas) {
      const caja = crear(doc, "div", "fila-texto");
      caja.appendChild(crear(doc, "div", "destacado", f.practica + " · " + f.postura_nombre));
      caja.appendChild(crear(doc, "div", "muted", f.n + (f.n === 1 ? " medición" : " mediciones") + (f.ultima_fecha ? ". Última: " + f.ultima_fecha + "." : ".")));
      const ul = crear(doc, "ul", "pb-lista");
      for (const linea of f.lineas) ul.appendChild(crear(doc, "li", null, linea));
      caja.appendChild(ul);
      cuerpo.appendChild(caja);
    }
  }
  repintar();
  if (typeof contexto.suscribirDatos === "function") contexto.suscribirDatos(repintar);
  return { repintar };
}

/**
 * Pone en cada práctica del Taller un botón «Hacer con banda de pulso». El Taller no se toca: el botón se agrega
 * cuando su pantalla de detalle trae «Empezar». La práctica con banda ocupa su propio contenedor y devuelve al Taller.
 */
export function montarBandaEnTaller(app, { contenedorTaller, contenedorBanda, escritor, leerMediciones }) {
  const { doc, win } = app;
  let extra = {};
  let activa = false;

  const banda = iniciarPracticaBanda(app, {
    contenedor: contenedorBanda,
    crearFuente: crearFuenteBanda,
    escritor,
    leerMediciones,
    alVolver: () => {
      activa = false;
      contenedorBanda.hidden = true;
      contenedorTaller.hidden = false;
    },
  });

  function practicaDelDetalle() {
    const h1 = contenedorTaller.querySelector("h1");
    const nombre = h1 ? h1.textContent : "";
    return PRACTICAS_TALLER.find((p) => p.nombre === nombre) || null;
  }

  function sincronizar() {
    if (activa) return;
    const h1 = contenedorTaller.querySelector("h1");
    if (h1 && h1.textContent === "Taller de prácticas") extra = {};
    if (contenedorTaller.querySelector(".tl-btn-banda")) return;
    const empezar = Array.from(contenedorTaller.querySelectorAll("button")).find((b) => b.textContent === "Empezar");
    if (!empezar) return;
    const p = practicaDelDetalle();
    if (!p) return;
    const nota = crear(doc, "p", "tl-nota", TEXTO_NOTA_BANDA);
    const b = boton(doc, TEXTO_BOTON_BANDA, "tl-btn-sec tl-btn-banda", () => abrir(p.id));
    contenedorTaller.appendChild(b);
    contenedorTaller.appendChild(nota);
  }

  function abrir(id) {
    activa = true;
    contenedorTaller.hidden = true;
    contenedorBanda.hidden = false;
    banda.abrir(id, extra);
  }

  function salir() {
    if (!activa) return;
    banda.cerrar();
    activa = false;
    contenedorBanda.hidden = true;
    contenedorTaller.hidden = false;
  }

  const Observador = win.MutationObserver;
  if (typeof Observador === "function") {
    new Observador(sincronizar).observe(contenedorTaller, { childList: true });
  }
  sincronizar();

  return {
    recordarContexto(e) { extra = e && typeof e === "object" ? { ...e } : {}; },
    sincronizar,
    abrir,
    salir,
    activa: () => activa,
  };
}

export async function iniciar(doc = globalThis.document) {
  const win = doc.defaultView || globalThis;
  const estado = crearEstado();
  const avisos = new Map();
  const accionesAviso = new Map();
  const banner = doc.getElementById("statusBanner");
  const botonesEntrada = Array.from(doc.querySelectorAll("#tabs button[data-view]"));
  const subnav = doc.getElementById("subtabs");
  const vistas = {};
  const suscriptoresDatos = new Set();
  const ultimaPorEntrada = new Map();

  const app = {
    doc, win, estado, vistas, bloquesBienestar: [], recordatorios: null,
    guardiaCrisis: null,
    // Tres clases de aviso: estado (se cierra con «Entendido»), error (alerta; se cierra solo o a mano) y fijo (no se cierra).
    aviso(clave, texto, accion) {
      const nuevo = Boolean(texto) && avisos.get(clave) !== texto;
      if (texto) avisos.set(clave, texto); else avisos.delete(clave);
      if (texto && accion) accionesAviso.set(clave, accion); else if (!texto) accionesAviso.delete(clave);
      vaciar(banner);
      for (const [k, t] of avisos) banner.appendChild(crearAviso(doc, k, t, () => app.aviso(k, ""), accionesAviso.get(k)));
      banner.hidden = avisos.size === 0;
      if (nuevo && clave !== "error") anunciar(doc, texto, false);
      if (texto && clave === "error") win.setTimeout(() => { if (avisos.get("error") === texto) app.aviso("error", ""); }, 6000);
    },
    preparar(coleccion, valores, idFn) {
      const registro = leerFormulario(coleccion, valores, idFn || nuevoId);
      const v = validarRegistro(coleccion, registro);
      return v.ok ? { ok: true, registro: v.registro, errores: [] } : { ok: false, registro: null, errores: v.errores };
    },
    async persistir(coleccion, registro) {
      if (estado.escritor) {
        const r = await estado.escritor.guardar(coleccion, registro, "guardar_registro");
        if (!r || r.ok !== true) throw new Error("NO_GUARDADO");
        return;
      }
      if (!estado.almacen) throw new Error("SIN_ALMACEN");
      await estado.almacen.collection(coleccion).doc(registro.id).set(registro);
    },
    async guardar(coleccion, valores, idFn) {
      const prep = app.preparar(coleccion, valores, idFn);
      if (!prep.ok) return { ok: false, errores: prep.errores };
      try { await app.persistir(coleccion, prep.registro); } catch { return { ok: false, errores: ["No se pudo guardar."] }; }
      return { ok: true, registro: prep.registro, errores: [] };
    },
    async eliminar(coleccion, id) {
      if (!estado.almacen || !id) return;
      if (estado.escritor) { await estado.escritor.eliminar(coleccion, id); return; }
      await estado.almacen.collection(coleccion).doc(id).delete();
    },
    async fijarRol(rol) {
      if (!estado.almacen) throw new Error("SIN_ALMACEN");
      const ref = estado.almacen.collection("sistema").doc("aparato");
      const previo = await ref.get();
      if (!previo || typeof previo.aparato_id !== "string") throw new Error("SIN_APARATO");
      await ref.set({ ...previo, rol: rol === "psicologo" ? "psicologo" : "persona" });
      if (win.location && typeof win.location.reload === "function") win.location.reload();
    },
    async guardarConfig(parcial) {
      const nueva = normalizarConfig({ ...estado.config, ...parcial });
      estado.fijarConfig(nueva);
      try { await estado.almacen.collection("ajustes").doc("config").set(nueva); }
      catch { app.aviso("error", "No se pudo guardar el ajuste."); }
    },
  };

  // Guardia de crisis: toda pantalla con texto libre la consulta antes de guardar; el botón fijo abre el mismo protocolo.
  app.guardiaCrisis = crearGuardiaCrisis({
    doc,
    contacto: () => (estado.config && typeof estado.config.contacto_ayuda === "string" ? estado.config.contacto_ayuda : ""),
    registrar: (hecho) => (estado.almacen ? crearRegistroHechos(estado.almacen)(hecho) : Promise.resolve()),
    marcapasos: () => crearMarcapasosParaContexto(app),
  });
  conectarBotonAyuda(doc, app.guardiaCrisis);

  // ----- navegación: cinco entradas, índice de sección y las vistas de cada una -----
  const barraIndice = doc.getElementById("abrir-indice");
  let entradaActual = "";
  let rutaActual = "";
  let claveNav = "";
  let indiceAbierto = false;
  function pintarSubnav(vistaActual) {
    vaciar(subnav);
    const entrada = ENTRADAS.find((e) => e.id === vistaActual.entrada);
    const hay = Boolean(entrada) && entrada.vistas.length >= 2;
    subnav.hidden = !hay;
    doc.body.classList.toggle("con-indice", hay);
    if (barraIndice) {
      barraIndice.hidden = !hay;
      barraIndice.textContent = hay ? "‹ " + entrada.nombre : "";
    }
    if (!hay) return;
    for (const v of entrada.vistas) {
      const b = boton(doc, "", v.ruta === vistaActual.ruta ? "on" : "", () => irA(v.ruta));
      agregar(b, crear(doc, "span", "indice-nombre", v.nombre), crear(doc, "span", "indice-desc", DESCRIPCIONES_INDICE[v.ruta] || ""));
      if (v.ruta === vistaActual.ruta) b.setAttribute("aria-current", "page");
      subnav.appendChild(b);
    }
  }
  // Al cambiar de vista: arriba, foco al título y anuncio del nombre. Nunca en la primera pintura de la página.
  function alCambiarDeVista(v, conIndice) {
    if (typeof win.scrollTo === "function") { try { win.scrollTo(0, 0); } catch { /* sin desplazamiento */ } }
    if (conIndice) {
      const fila = subnav.querySelector("button.on") || subnav.querySelector("button");
      if (fila && typeof fila.focus === "function") fila.focus();
      anunciar(doc, "Índice de " + ENTRADAS.find((e) => e.id === v.entrada).nombre, false);
      return;
    }
    if (!enfocarTitulo(doc.getElementById("view-" + v.clave))) {
      const principal = doc.querySelector("main");
      if (principal && typeof principal.setAttribute === "function" && typeof principal.focus === "function") {
        if (principal.getAttribute("tabindex") === null) principal.setAttribute("tabindex", "-1");
        principal.focus({ preventScroll: true });
      }
    }
    anunciar(doc, v.nombre, false);
  }
  function abrirVista(texto, opciones) {
    const conIndice = Boolean(opciones && opciones.indice);
    const inicial = Boolean(opciones && opciones.inicial);
    const ruta = resolverRuta(texto) || "diario";
    const v = TODAS_LAS_VISTAS.find((x) => x.ruta === ruta);
    ultimaPorEntrada.set(v.entrada, ruta);
    entradaActual = v.entrada;
    rutaActual = ruta;
    indiceAbierto = conIndice;
    claveNav = conIndice ? "indice/" + v.entrada : ruta;
    for (const b of botonesEntrada) {
      const on = b.dataset.view === v.entrada;
      b.classList.toggle("on", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    }
    pintarSubnav(v);
    doc.body.classList.toggle("vista-hoy", v.clave === "hoy");
    doc.body.classList.toggle("indice-abierto", conIndice);
    if (barraIndice) barraIndice.setAttribute("aria-expanded", conIndice ? "true" : "false");
    // El modo inmersivo de una práctica se acaba con todo cambio de vista; el Taller lo repone al repintar si sigue en curso.
    doc.body.classList.remove("en-practica");
    if (v.clave !== "taller" && vistas.taller && typeof vistas.taller.salirBanda === "function") vistas.taller.salirBanda();
    for (const nodo of doc.querySelectorAll(".view")) nodo.classList.toggle("on", nodo.id === "view-" + v.clave);
    if (vistas[v.clave] && vistas[v.clave].repintar) vistas[v.clave].repintar();
    if (!inicial) alCambiarDeVista(v, conIndice);
  }
  function abrirIndice(id, inicial) {
    const e = ENTRADAS.find((x) => x.id === id);
    if (!e || e.vistas.length < 2) { abrirVista(e ? e.vistas[0].ruta : "diario", { inicial }); return; }
    abrirVista(ultimaPorEntrada.get(e.id) || e.vistas[0].ruta, { indice: true, inicial });
  }
  function irA(texto) {
    const id = resolverIndice(texto);
    const ruta = id ? "indice/" + id : resolverRuta(texto) || "diario";
    if (win.location && win.location.hash !== "#" + ruta) win.location.hash = "#" + ruta;
    if (id) abrirIndice(id, false); else abrirVista(ruta);
  }
  app.irA = irA;
  for (const b of botonesEntrada) {
    b.addEventListener("click", () => {
      const e = ENTRADAS.find((x) => x.id === b.dataset.view);
      const ultima = ultimaPorEntrada.get(e.id);
      if (e.vistas.length < 2) { irA(e.vistas[0].ruta); return; }
      // La primera vez, o al tocar otra vez la entrada activa, se abre el índice; si no, la última vista de la entrada.
      if (!ultima || (entradaActual === e.id && !indiceAbierto)) irA("indice/" + e.id);
      else irA(ultima);
    });
  }
  if (barraIndice) {
    barraIndice.addEventListener("click", () => { irA(indiceAbierto ? rutaActual : "indice/" + entradaActual); });
  }
  const rutaDeArranque = () => vistaInicial(win.location ? win.location.hash : "", estado.config.vista_inicio);
  function abrirRutaActual(inicial) {
    const hash = win.location ? win.location.hash : "";
    const id = resolverIndice(hash);
    if (id) { abrirIndice(id, inicial); return; }
    abrirVista(rutaDeArranque(), { inicial });
  }
  win.addEventListener("hashchange", () => {
    // irA ya abrió esta vista; el cambio de dirección que ella provocó no la repite.
    const hash = win.location ? win.location.hash : "";
    const id = resolverIndice(hash);
    if ((id ? "indice/" + id : rutaDeArranque()) === claveNav) return;
    abrirRutaActual(false);
  });

  app.recordatorios = crearRecordatorios({
    textos: { diario: TEXTOS.recordatorio_diario, semanal: TEXTOS.recordatorio_semanal },
  });

  // Grabaciones de audio: el servicio se crea antes que las vistas que traen botones de grabar.
  app.grabaciones = iniciarGrabaciones(app);
  vistas.grabaciones = app.grabaciones.vista;

  // Vistas de la versión 1
  vistas.diario = montarDiario(app);
  vistas.mapa = montarMapa(app);
  vistas.estudio = montarEstudio(app);
  vistas.corta = montarCorta(app);
  vistas.sesion = montarSesion(app);
  vistas.revision = montarRevision(app);
  vistas.ajustes = montarAjustes(app);

  // 1. Almacén con todas las colecciones
  estado.almacen = await abrirAlmacen({
    colecciones: [...COLECCIONES_TODAS],
    soloAgregar: [...SOLO_AGREGAR],
    alVersionNueva: (m) => app.aviso("version", m),
    alBloqueo: () => app.aviso("bloqueo", "Hay otra ventana de la aplicación abierta. Ciérrala para terminar de actualizar."),
  });
  if (!estado.almacen.persistente) {
    app.aviso("persistencia", "Este navegador no deja guardar en el dispositivo. Lo que escribas se pierde al cerrar.");
  }

  // 1b. Migración de la versión 1 a la 2, aparato y puerta única de escritura
  const subtle = win.crypto && win.crypto.subtle;
  try {
    const m = await migrar(estado.almacen, { subtle, nuevoId });
    estado.invalidos = m.invalidos;
    if (m.hecho) {
      const esq = await estado.almacen.collection("sistema").doc("esquema").get();
      const ultima = esq && Array.isArray(esq.migraciones) ? esq.migraciones[esq.migraciones.length - 1] : null;
      const total = ultima && ultima.conteos ? Object.values(ultima.conteos).reduce((a, n) => a + n, 0) : 0;
      if (total > 0) app.aviso("actualizacion", "La aplicación se actualizó. Se guardó una copia previa de lo que tenías. Descárgala en Ajustes.");
    }
    const ap = await estado.almacen.collection("sistema").doc("aparato").get();
    if (ap && typeof ap.aparato_id === "string") {
      estado.aparato = ap.aparato_id;
      estado.rol = ap.rol === "psicologo" ? "psicologo" : "persona";
      estado.escritor = crearEscritor({ almacen: estado.almacen, subtle, aparato: ap.aparato_id, rol: estado.rol });
      estado.escritor.conciliarPendientes().catch(() => {});
      const env = await estado.almacen.collection("sistema").doc("envios").get();
      if (env && Number.isInteger(env.secuencia) && /^[0-9a-f]{64}$/.test(env.huella_sobre || "")) {
        estado.envios = {
          secuencia: env.secuencia, huella_sobre: env.huella_sobre,
          retiros: Array.isArray(env.retiros) ? env.retiros.filter((x) => typeof x === "string") : [],
          bitacora_hasta: Number.isInteger(env.bitacora_hasta) ? env.bitacora_hasta : 0,
        };
      }
    }
  } catch {
    app.aviso("migracion", "No se pudo actualizar los datos. Lo que tenías sigue guardado. Cierra y abre la aplicación de nuevo.");
  }

  // 2. Configuración
  try {
    const guardada = await estado.almacen.collection("ajustes").doc("config").get();
    estado.fijarConfig(guardada);
  } catch { estado.fijarConfig(null); }
  estado.almacen.collection("ajustes").onSnapshot((snap) => {
    const d = snap.docs.find((x) => x.id === "config");
    if (d) estado.fijarConfig(d.data());
  }, () => {});
  estado.suscribirConfig((c) => { app.recordatorios.programar(c); });

  // 2b. Modo del psicólogo (especificación del proceso, 3.13): otra navegación y otra base; no monta nada de la persona.
  if (estado.rol === "psicologo") {
    registrarServiceWorker(win, app);
    await iniciarModoPsicologo(app);
    return;
  }

  // 3. Colecciones de práctica y del proceso
  function avisarDatos() {
    for (const cb of Array.from(suscriptoresDatos)) {
      try { cb(); } catch { /* una vista rota no detiene a las demás */ }
    }
  }
  app.avisarDatos = avisarDatos;
  function repintarActiva() {
    const activa = doc.querySelector(".view.on");
    const clave = activa ? activa.id.replace("view-", "") : "diario";
    if (clave !== "taller") doc.body.classList.remove("en-practica");
    if (vistas[clave] && vistas[clave].repintar) vistas[clave].repintar();
    for (const b of app.bloquesBienestar) b.repintar();
  }
  for (const c of ["diario", "estudio", "sesiones", "sesion_corta", "bienestar"]) {
    estado.almacen.collection(c).onSnapshot((snap) => {
      estado.datos[c] = normalizar(snap);
      repintarActiva();
      avisarDatos();
    }, () => app.aviso("error", "No se pudo leer lo guardado."));
  }
  for (const c of COLECCIONES_PROCESO) {
    estado.almacen.collection(c).onSnapshot((snap) => {
      estado.proceso[c] = normalizar(snap);
      avisarDatos();
    }, () => app.aviso("error", "No se pudo leer lo guardado."));
  }

  // 3b. Contexto del proceso y vistas nuevas (especificación del proceso, 5.3)
  let adjuntosPromesa = null;
  const adjuntos = {
    guardar: (x) => (adjuntosPromesa = adjuntosPromesa || crearAlmacenAdjuntos()).then((a) => a.guardar(x)),
    obtener: (id) => (adjuntosPromesa = adjuntosPromesa || crearAlmacenAdjuntos()).then((a) => a.obtener(id)),
    eliminar: (id) => (adjuntosPromesa = adjuntosPromesa || crearAlmacenAdjuntos()).then((a) => a.eliminar(id)),
    listar: () => (adjuntosPromesa = adjuntosPromesa || crearAlmacenAdjuntos()).then((a) => a.listar()),
  };
  const contexto = {
    obtenerConfig: () => estado.config,
    guardiaCrisis: app.guardiaCrisis,
    suscribirConfig: (cb) => estado.suscribirConfig(cb),
    datos: () => estado.datos,
    proceso: () => estado.proceso,
    suscribirDatos: (cb) => { suscriptoresDatos.add(cb); return () => { suscriptoresDatos.delete(cb); }; },
    escritor: estado.escritor,
    adjuntos,
    rol: () => estado.rol,
    ahora: () => new Date(),
    nuevoId,
    irA,
    descargar: (nombre, blob) => descargarBlob(app, nombre, blob),
    copiar: async (texto) => { await win.navigator.clipboard.writeText(texto); },
    crearAyudaInmediata: () => crearAyudaInmediataUI(app),
    crearMarcapasos: () => crearMarcapasosParaContexto(app),
    aplicarParametro: (clave, valor) => app.guardarConfig({ [clave]: valor }),
    cargarPlantillas: async () => (await import("./plan/plantillas.json", { with: { type: "json" } })).default,
    paquete: estado.aparato ? crearServicioPaquete(app, adjuntos) : undefined,
    almacen: estado.almacen,
    subtle,
    abrirTaller: (id, extra) => { irA("practica/taller"); if (vistas.taller && vistas.taller.abrir) vistas.taller.abrir(id, extra); },
  };
  const sitio = (clave) => doc.getElementById("view-" + clave);
  vistas.hoy = montarHoy(sitio("hoy"), contexto);
  vistas.plan = montarUIPlan("plan", sitio("plan"), contexto);
  vistas.recomendaciones = montarUIPlan("recomendaciones", sitio("recomendaciones"), contexto);
  vistas.compartir = montarUIPlan("compartir", sitio("compartir"), contexto);
  vistas.bitacora = montarUIPlan("bitacora", sitio("bitacora"), contexto);
  vistas.agenda = montarAgenda(sitio("agenda"), contexto);
  vistas.sesionps = montarSesionPsicologo(sitio("sesionps"), contexto);
  vistas.linea = montarLineaTiempo(sitio("linea"), contexto);
  vistas.seguimiento = montarSeguimiento(sitio("seguimiento"), contexto);
  vistas.tests = montarInstrumentos(sitio("tests"), contexto);
  vistas.documentos = montarDocumentos(sitio("documentos"), contexto);
  vistas.curso = montarCurso(sitio("curso"), contexto);
  vistas.intercambio = montarIntercambio(sitio("intercambio"), contexto);
  const listaTaller = doc.getElementById("taller-lista") || sitio("taller");
  const taller = iniciarTaller(app, {
    contenedor: listaTaller,
    // El retorno de una práctica ligada a una tarea llega al plan, que lo anota como entrega.
    // Devuelve true solo si el retorno queda guardado: con tarea, lo anota el plan; una práctica libre detenida con un tema
    // de carga pesada se guarda como sesión corta detenida, para que entre en «Para llevar». Lo demás no se guarda.
    alVolver: (info) => {
      if (info && info.tarea_id && vistas.plan && typeof vistas.plan.recibirRetornoTaller === "function") {
        vistas.plan.recibirRetornoTaller(info);
        return true;
      }
      const r = info && info.retorno;
      if (r && r.llevar_a_sesion && r.nivel_aparecio) {
        const p = practicaPorId(info.practica_id);
        app.guardar("sesion_corta", {
          fecha: hoy(), tema: p ? p.nombre : "Práctica del Taller", nivel: "", detenida: "si", nivel_aparecio: r.nivel_aparecio,
        }).catch(() => app.aviso("error", "No se pudo anotar el tema para llevar."));
        return true;
      }
      return false;
    },
  });
  vistas.taller = { repintar: taller.repintar, abrir: taller.abrir };
  const cajaBanda = doc.getElementById("view-practica-banda");
  if (cajaBanda && listaTaller !== sitio("taller")) {
    const enTaller = montarBandaEnTaller(app, {
      contenedorTaller: listaTaller,
      contenedorBanda: cajaBanda,
      // Una medición solo se guarda si la colección «medicion» existe en el esquema; si no, lo dice sin fingir.
      escritor: {
        guardar: async (coleccion, registro, accion) => {
          if (!COLECCIONES_TODAS.includes(coleccion)) return { ok: false, errores: [TEXTO_SIN_GUARDAR_MEDICION], registro: null };
          return estado.escritor.guardar(coleccion, registro, accion);
        },
      },
      leerMediciones: () => (estado.proceso && Array.isArray(estado.proceso.medicion) ? estado.proceso.medicion : []),
    });
    vistas.taller = {
      repintar: taller.repintar,
      abrir: (id, extra) => { enTaller.recordarContexto(extra); return taller.abrir(id, extra); },
      salirBanda: enTaller.salir,
    };
  }
  // Tendencia del cuerpo en Seguimiento: debajo de lo que ya trae esa pantalla.
  montarTendenciaCuerpo(sitio("seguimiento"), contexto);

  // 4. Service worker
  registrarServiceWorker(win, app);

  // 5. Pendientes al abrir
  const ahora = new Date();
  const previa = estado.config.ultima_apertura ? new Date(estado.config.ultima_apertura) : null;
  const ultima = previa && !Number.isNaN(previa.getTime()) ? previa : null;
  try {
    const pendientes = pendientesAlAbrir(estado.config, ultima, ahora);
    if (pendientes.length) {
      app.aviso("pendientes", pendientes.map((t) => (t === "diario" ? TEXTOS.recordatorio_diario : TEXTOS.recordatorio_semanal)).join(" "));
    }
  } catch { /* sin recordatorios */ }
  await app.guardarConfig({ ultima_apertura: ahora.toISOString() });
  app.recordatorios.programar(estado.config);

  // 5b. Grabaciones que quedaron a medias en una sesión anterior
  app.grabaciones.revisarIncompletas().catch(() => {});

  // 6. Simulador
  montarSimulador(doc.getElementById("view-simulador"), {
    obtenerConfig: () => estado.config,
    suscribirConfig: (cb) => estado.suscribirConfig(cb),
    irA,
    crearPanelCargaPesada: () => crearPanelCargaPesada(app),
    crearMarcapasos: () => crearMarcapasosParaContexto(app),
  });

  // 7. Vista inicial
  abrirRutaActual(true);
  avisarDatos();
}

if (typeof document !== "undefined") {
  iniciar();
}

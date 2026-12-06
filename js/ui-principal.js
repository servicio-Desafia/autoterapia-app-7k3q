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
import { generarTraza } from "./sim/trazas.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const VISTAS = ["diario", "mapa", "estudio", "corta", "sesion", "revision", "simulador", "ajustes"];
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

/** "#mapa" → "mapa"; vacío o desconocido → "diario". */
export function vistaInicial(hash) {
  const limpio = typeof hash === "string" ? hash.replace(/^#/, "").trim().toLowerCase() : "";
  return VISTAS.includes(limpio) ? limpio : "diario";
}

/** Estado en memoria de la aplicación. Sin DOM. */
export function crearEstado() {
  const suscriptores = new Set();
  const estado = {
    config: normalizarConfig(null),
    datos: { diario: [], estudio: [], sesiones: [], sesion_corta: [], bienestar: [] },
    almacen: null,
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
  agregar(form, rej,
    campo(doc, "¿Dónde vivía esto en el mapa?", nivel), pista, carga,
    campo(doc, "¿Qué hice con ella?", accion),
    campo(doc, "Creencia condicional detrás (\"estaría bien si…\")", creencia),
    campo(doc, "¿Pude elegir amor sin esa condición?", eleccion),
    guardarBtn, errores);
  panel.appendChild(form);
  const lista = crear(doc, "div");
  agregar(vista, panel, crearBloqueBienestar(app), crear(doc, "h2", "titulo-seccion", "Últimas prácticas"), lista);

  function repintarPista() {
    pista.textContent = textoGuia(nivel.value, "diario", estado.config);
    vaciar(carga);
    if (esCargaPesada(nivel.value)) carga.appendChild(crearPanelCargaPesada(app));
  }
  nivel.addEventListener("change", repintarPista);
  estado.suscribirConfig(repintarPista);

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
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
        if (GUIA[n]) {
          const g = GUIA[n];
          cu.appendChild(crear(doc, "div", "nota",
            "Soltar: " + conPsicologo(g[0], nombre) + (g[1] ? ". Constelar: " + conPsicologo(g[1], nombre) : "") + "."));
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
  const lista = crear(doc, "div");
  agregar(vista, panel, crear(doc, "h2", "titulo-seccion", "Lo estudiado"), lista);

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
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
  panel.appendChild(form);
  const lista = crear(doc, "div");
  agregar(vista, panel, crear(doc, "h2", "titulo-seccion", "Últimas sesiones cortas"), lista);

  nivel.addEventListener("change", () => { pista.textContent = textoGuia(nivel.value, "sesion", estado.config); });
  estado.suscribirConfig(() => {
    pista.textContent = textoGuia(nivel.value, "sesion", estado.config);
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
    const r = await app.guardar("sesion_corta", {
      fecha: fecha.value, tema: tema.value, nivel: nivel.value, sensacion: sensacion.value,
      palabra: palabra.value, creencia: creencia.value, soltado: soltado.value, accion: accion.value,
      detenida: detenida ? "si" : "", nivel_aparecio: detenida ? selAparecio.value : "",
    });
    if (!r.ok) { errores.textContent = r.errores.join(" "); return; }
    errores.textContent = "Guardado.";
    form.reset();
    fecha.value = hoy();
    pista.textContent = "";
    reiniciarVista();
  });

  function repintar() {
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
    grabadora: null, grabando: false, videoPendiente: null,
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

  // 4. formulario
  const panelForm = crear(doc, "section", "panel");
  panelForm.appendChild(crear(doc, "h2", null, "Nueva sesión profunda"));
  const form = doc.createElement("form");
  const fecha = entrada(doc, "date"); fecha.required = true; fecha.value = hoy();
  const tema = entrada(doc, "text", 200); tema.placeholder = "Ej: figura paterna";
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
  for (const g of GUION) {
    const ta = areaTexto(doc, 1);
    guion[g.key] = ta;
    guionWrap.appendChild(campo(doc, conPsicologo(g.label, estado.config.psicologo), ta));
  }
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
  agregar(form, rejTema,
    crear(doc, "h3", null, "Datos biométricos (del reloj o la banda)"), rejBio,
    campo(doc, "¿Basal y cierre se midieron sentado, con respiración normal y la misma duración?", selComparable),
    crear(doc, "h3", null, "Guion de la sesión"), guionWrap, rejEstado,
    crear(doc, "h3", null, "Dónde vivía el tema"), crear(doc, "p", "nota", TEXTOS.nivel_percibido_nota),
    rejNivel, pista, cargaPesada, chkPausada.etiqueta, guardarBtn, errores);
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
      const traza = generarTraza({ escenario: "activacion_cede", semilla: 7 });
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

  function repintarPistaSesion() {
    const pesado = esCargaPesada(nivelInicial.value);
    pista.textContent = pesado ? "" : textoGuia(nivelInicial.value, "sesion", estado.config);
    vaciar(cargaPesada);
    if (pesado) cargaPesada.appendChild(crearPanelCargaPesada(app));
    guionWrap.classList.toggle("oculto", pesado);
  }
  nivelInicial.addEventListener("change", repintarPistaSesion);

  function origenBiometria() {
    if (p.lecturaPolar) return "polar";
    return Object.values(bio).some((i) => i.value.trim() !== "") ? "manual" : "";
  }

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (p.simulada || prueba.input.checked) { errores.textContent = "Con la señal de prueba activa no se guarda la sesión."; return; }
    guardarBtn.disabled = true;
    try {
      if (p.grabando) await detenerGrabacion();
      const sid = nuevoId("s_");
      const vid = p.videoPendiente ? nuevoId("v_") : "";
      const valores = {
        fecha: fecha.value, tema: tema.value, medicion_comparable: selComparable.value,
        origen_biometria: origenBiometria(), pausada: chkPausada.input.checked ? "si" : "",
        estado_antes: antes.value, estado_despues: despues.value, nivel_inicial: nivelInicial.value,
        nivel_final: estado.config.mostrar_nivel_final ? nivelFinal.value : "",
        marcas: p.lecturaPolar ? p.marcas.slice(0, 200) : [], video_id: vid,
      };
      for (const k of Object.keys(bio)) valores[k] = bio[k].value;
      for (const g of GUION) valores[g.key] = guion[g.key].value;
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
    const r = reglaPausa(estado.datos, estado.config);
    if (r.pausa) {
      for (const t of r.textos) bloquePausa.appendChild(crear(doc, "div", "aviso-neutro", t));
    }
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
    try {
      const r = await estado.almacen.importar(obj, { modo: "fusionar", validar: (c, reg) => validarRegistro(c, reg) });
      respaldoMsg.textContent = "Se importaron " + r.importados + ". Se omitieron " + r.omitidos + ".";
    } catch { respaldoMsg.textContent = "El archivo no es un respaldo válido."; }
  });
  const filaRespaldo = crear(doc, "div", "fila"); agregar(filaRespaldo, bDescargar, bImportar, archivo);

  agregar(panel,
    campo(doc, "¿Cómo llamas a tu psicólogo?", psicologo),
    nivelFinal.etiqueta, video.etiqueta,
    crear(doc, "h3", null, "Recordatorios"),
    diarioActivo.etiqueta, campo(doc, "Hora del diario", diarioHora),
    semActivo.etiqueta, campo(doc, "Día de la revisión semanal", semDia), campo(doc, "Hora de la revisión semanal", semHora),
    bPermiso, estadoPermiso,
    crear(doc, "p", "nota", "Los avisos solo suenan con la aplicación abierta o en segundo plano."),
    crear(doc, "h3", null, "Respiración"), campo(doc, "Respiraciones por minuto", ritmo),
    crear(doc, "h3", null, "Respaldo"), filaRespaldo, respaldoMsg,
    crear(doc, "p", "nota", "El respaldo no incluye los videos."),
    crear(doc, "h3", null, "Umbrales"));
  for (const u of umbrales) agregar(panel, campo(doc, u.rot, u.input), u.nota);
  agregar(panel, crear(doc, "h3", null, "Almacenamiento"), estadoAlm);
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
  for (const u of umbrales) u.input.addEventListener("change", () => app.guardarConfig({ [u.clave]: Number(u.input.value) }));
  return { repintar };
}

// ---------------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------------

export async function iniciar(doc = globalThis.document) {
  const win = doc.defaultView || globalThis;
  const estado = crearEstado();
  const avisos = new Map();
  const banner = doc.getElementById("statusBanner");
  const botones = Array.from(doc.querySelectorAll("#tabs button"));
  const vistas = {};

  const app = {
    doc, win, estado, vistas, bloquesBienestar: [], recordatorios: null,
    aviso(clave, texto) {
      if (texto) avisos.set(clave, texto); else avisos.delete(clave);
      vaciar(banner);
      for (const t of avisos.values()) banner.appendChild(crear(doc, "div", null, t));
      banner.hidden = avisos.size === 0;
      if (texto && clave === "error") win.setTimeout(() => { if (avisos.get("error") === texto) app.aviso("error", ""); }, 6000);
    },
    preparar(coleccion, valores, idFn) {
      const registro = leerFormulario(coleccion, valores, idFn || nuevoId);
      const v = validarRegistro(coleccion, registro);
      return v.ok ? { ok: true, registro: v.registro, errores: [] } : { ok: false, registro: null, errores: v.errores };
    },
    async persistir(coleccion, registro) {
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
      await estado.almacen.collection(coleccion).doc(id).delete();
    },
    async guardarConfig(parcial) {
      const nueva = normalizarConfig({ ...estado.config, ...parcial });
      estado.fijarConfig(nueva);
      try { await estado.almacen.collection("ajustes").doc("config").set(nueva); }
      catch { app.aviso("error", "No se pudo guardar el ajuste."); }
    },
  };

  function abrirVista(nombre) {
    const v = VISTAS.includes(nombre) ? nombre : "diario";
    for (const b of botones) {
      const on = b.dataset.view === v;
      b.classList.toggle("on", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    }
    for (const nodo of doc.querySelectorAll(".view")) nodo.classList.toggle("on", nodo.id === "view-" + v);
    if (vistas[v] && vistas[v].repintar) vistas[v].repintar();
  }
  function irA(nombre) {
    const v = VISTAS.includes(nombre) ? nombre : "diario";
    if (win.location && win.location.hash !== "#" + v) win.location.hash = "#" + v;
    abrirVista(v);
  }
  for (const b of botones) b.addEventListener("click", () => irA(b.dataset.view));
  win.addEventListener("hashchange", () => abrirVista(vistaInicial(win.location.hash)));

  app.recordatorios = crearRecordatorios({
    textos: { diario: TEXTOS.recordatorio_diario, semanal: TEXTOS.recordatorio_semanal },
  });

  // Vistas
  vistas.diario = montarDiario(app);
  vistas.mapa = montarMapa(app);
  vistas.estudio = montarEstudio(app);
  vistas.corta = montarCorta(app);
  vistas.sesion = montarSesion(app);
  vistas.revision = montarRevision(app);
  vistas.ajustes = montarAjustes(app);

  // 1. Almacén
  estado.almacen = await abrirAlmacen();
  if (!estado.almacen.persistente) {
    app.aviso("persistencia", "Este navegador no deja guardar en el dispositivo. Lo que escribas se pierde al cerrar.");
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

  // 3. Colecciones
  function repintarActiva() {
    const activa = doc.querySelector(".view.on");
    const nombre = activa ? activa.id.replace("view-", "") : "diario";
    if (vistas[nombre] && vistas[nombre].repintar) vistas[nombre].repintar();
    for (const b of app.bloquesBienestar) b.repintar();
  }
  for (const c of ["diario", "estudio", "sesiones", "sesion_corta", "bienestar"]) {
    estado.almacen.collection(c).onSnapshot((snap) => {
      estado.datos[c] = normalizar(snap);
      repintarActiva();
    }, () => app.aviso("error", "No se pudo leer lo guardado."));
  }

  // 4. Service worker
  try {
    const nav = win.navigator;
    const loc = win.location;
    const seguro = loc && (loc.protocol === "https:" || loc.hostname === "localhost");
    if (nav && "serviceWorker" in nav && seguro) {
      nav.serviceWorker.register("./sw.js").catch(() => {});
    }
  } catch { /* sigue sin service worker */ }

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

  // 6. Simulador
  montarSimulador(doc.getElementById("view-simulador"), {
    obtenerConfig: () => estado.config,
    suscribirConfig: (cb) => estado.suscribirConfig(cb),
    irA,
    crearPanelCargaPesada: () => crearPanelCargaPesada(app),
    crearMarcapasos: () => crearMarcapasosParaContexto(app),
  });

  // 7. Vista inicial
  abrirVista(vistaInicial(win.location ? win.location.hash : ""));
}

if (typeof document !== "undefined") {
  iniciar();
}

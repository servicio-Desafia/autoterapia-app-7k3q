// logica.js — funciones puras de Autoterapia (propietario: NUCLEO).
// Solo importa ./datos.js. No toca DOM, almacén, red ni reloj al cargar.
// Todo lo que depende de «hoy» recibe hoyISO como último parámetro (por defecto hoy()).

import {
  NIVELES, ZONAS, GUIA, GUION, CAMPOS_SESION, ACCIONES, ELECCIONES, FUENTES_ESTUDIO,
  ESCALA_BIENESTAR, TEXTOS, PSICOLOGO_DEFECTO, conPsicologo
} from "./datos.js";

// ---------------------------------------------------------------- utilidades internas

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const RE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const RE_NUMERO = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const RE_CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
const CLAVES_PROHIBIDAS = ["__proto__", "constructor", "prototype"];

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const tieneProp = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const cad = (x) => (x === null || x === undefined ? "" : String(x));
// Una sola línea: los saltos de línea de un texto libre no rompen la estructura del informe.
const unaLinea = (x) => cad(x).replace(/\s*[\r\n]+\s*/g, " ").trim();

/** true si s es AAAA-MM-DD y existe en el calendario (no acepta 2026-02-30). */
function esFechaISO(s) {
  if (typeof s !== "string" || !RE_FECHA.test(s)) return false;
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10));
  if (m < 1 || m > 12 || d < 1) return false;
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** hoyISO inválido o ausente se reemplaza por hoy(): nunca se calcula con una fecha rota. */
function hoyValido(h) {
  return esFechaISO(h) ? h : hoy();
}

/** Lista de objetos de una colección de Datos; una clave ausente o rota es []. */
function lista(datos, clave) {
  if (!esObjeto(datos) || !Array.isArray(datos[clave])) return [];
  return datos[clave].filter(esObjeto);
}

/** Orden ascendente por fecha, creado e id (cadenas). Devuelve copia. */
function ordenAsc(arr) {
  return arr.slice().sort((a, b) =>
    cmp(cad(a.fecha), cad(b.fecha)) || cmp(cad(a.creado), cad(b.creado)) || cmp(cad(a.id), cad(b.id)));
}

/** Agrega v a la lista de k sin usar la asignación directa (protege contra claves como __proto__). */
function agregar(mapa, k, v) {
  if (!tieneProp(mapa, k)) {
    Object.defineProperty(mapa, k, { value: [], writable: true, enumerable: true, configurable: true });
  }
  mapa[k].push(v);
}

// ---------------------------------------------------------------- fechas

/** "AAAA-MM-DD" en hora local. Una fecha inválida se reemplaza por la actual. */
export function hoy(fecha) {
  const d = fecha instanceof Date && !Number.isNaN(fecha.getTime()) ? fecha : new Date();
  return String(d.getFullYear()).padStart(4, "0") + "-" +
    String(d.getMonth() + 1).padStart(2, "0") + "-" +
    String(d.getDate()).padStart(2, "0");
}

/** Suma n días a una fecha AAAA-MM-DD (aritmética de calendario, sin husos). Lanza RangeError si iso o n no sirven. */
export function sumarDias(iso, n) {
  if (!esFechaISO(iso)) throw new RangeError("sumarDias: fecha inválida: " + String(iso));
  if (typeof n !== "number" || !Number.isFinite(n)) throw new RangeError("sumarDias: n debe ser un número finito");
  const dt = new Date(0);
  dt.setUTCFullYear(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)) + Math.trunc(n));
  const y = dt.getUTCFullYear();
  if (!(y >= 0 && y <= 9999)) throw new RangeError("sumarDias: resultado fuera de rango");
  return String(y).padStart(4, "0") + "-" + String(dt.getUTCMonth() + 1).padStart(2, "0") + "-" +
    String(dt.getUTCDate()).padStart(2, "0");
}

// ---------------------------------------------------------------- ids

/**
 * Generador de ids: prefijo + ms + "_" + contador (base 36, 4 caracteres mínimo).
 * El contador sube con cada llamada y no se reinicia: dos ids del mismo milisegundo difieren.
 */
export function crearGeneradorIds(reloj = Date.now) {
  let contador = 0;
  return function nuevoIdGenerado(prefijo) {
    if (typeof prefijo !== "string") throw new TypeError("El prefijo del id debe ser texto");
    contador += 1;
    let ms = Number(reloj());
    if (!Number.isFinite(ms)) ms = Date.now();
    return prefijo + String(Math.trunc(ms)) + "_" + contador.toString(36).padStart(4, "0");
  };
}

const generadorUnico = crearGeneradorIds();
export function nuevoId(prefijo) {
  return generadorUnico(prefijo);
}

// ---------------------------------------------------------------- números y listas

/** Número finito o null. "", null, undefined, booleanos, hexadecimales e infinitos dan null. */
export function num(x) {
  if (typeof x === "number") return Number.isFinite(x) ? x : null;
  if (typeof x !== "string") return null;
  const t = x.trim();
  if (!RE_NUMERO.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Acepta un arreglo o un objeto con `docs`. Cada elemento puede ser { id, data() }, { id, data: {...} }
 * o el objeto plano. Devuelve copias planas con id, de fecha, creado e id descendentes.
 */
export function normalizar(snap) {
  let elementos = [];
  if (Array.isArray(snap)) elementos = snap;
  else if (esObjeto(snap) && Array.isArray(snap.docs)) elementos = snap.docs;
  const salida = [];
  for (const el of elementos) {
    if (!esObjeto(el)) continue;
    let base = el;
    if (typeof el.data === "function") {
      try { base = el.data(); } catch (e) { continue; }
      if (!esObjeto(base)) continue;
      base = { ...base };
      if (el.id !== undefined) base.id = el.id;
    } else if (esObjeto(el.data)) {
      base = { ...el.data };
      if (el.id !== undefined) base.id = el.id;
    } else {
      base = { ...el };
    }
    salida.push(base);
  }
  return salida.sort((a, b) =>
    cmp(cad(b.fecha), cad(a.fecha)) || cmp(cad(b.creado), cad(a.creado)) || cmp(cad(b.id), cad(a.id)));
}

/**
 * Registros de los últimos `dias` días (incluido hoy). Un registro con fecha futura entra:
 * comportamiento actual, en revisión.
 */
export function ultimos(arr, dias, hoyISO) {
  if (!Array.isArray(arr)) return [];
  if (typeof dias !== "number" || !Number.isFinite(dias)) return [];
  const desde = sumarDias(hoyValido(hoyISO), -(Math.trunc(dias) - 1));
  return arr.filter((d) => esObjeto(d) && cad(d.fecha) >= desde);
}

/** "texto (n)", recortado y en minúsculas; por cantidad descendente, empate por primera aparición. */
export function conteo(listaTextos) {
  const m = new Map();
  if (Array.isArray(listaTextos)) {
    for (const x of listaTextos) {
      const k = String(x || "").trim().toLowerCase();
      if (k) m.set(k, (m.get(k) || 0) + 1);
    }
  }
  return Array.from(m.keys())
    .sort((a, b) => m.get(b) - m.get(a)) // Array.prototype.sort es estable: el empate conserva el orden de aparición
    .map((k) => k + " (" + m.get(k) + ")");
}

// ---------------------------------------------------------------- mapa

export function zonaDe(nivel) {
  if (typeof nivel !== "string") return -1;
  return ZONAS.findIndex((z) => z.niveles.includes(nivel));
}

export function idZonaDe(nivel) {
  const i = zonaDe(nivel);
  return i < 0 ? null : ZONAS[i].id;
}

// Tolera mayúsculas, tildes, espacios y caracteres invisibles: una carga pesada escrita distinta sigue siendo carga pesada.
function claveNivel(v) {
  if (typeof v !== "string") return "";
  return v.normalize("NFD").replace(/[\u0300-\u036f\u200b-\u200f\u2060\ufeff]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function esCargaPesada(nivel) {
  if (zonaDe(nivel) === 0) return true;
  const k = claveNivel(nivel);
  return k !== "" && ZONAS[0].niveles.some((n) => claveNivel(n) === k);
}

export function textoGuia(nivel, modo, config) {
  if (typeof nivel !== "string" || (modo !== "diario" && modo !== "sesion")) return "";
  const nombre = normalizarConfig(config).psicologo;
  // Carga pesada: no se ofrece «soltar» ni «constelar» a solas; se remite al psicólogo (decisión pendiente de validar con él).
  if (esCargaPesada(nivel)) return conPsicologo(TEXTOS.carga_pesada_sin_practica, nombre);
  if (!tieneProp(GUIA, nivel)) return "";
  const g = GUIA[nivel].map((t) => conPsicologo(t, nombre));
  if (modo === "diario") return "Según el mapa, lo que toca soltar es " + g[0] + ".";
  // «Constelar» solo se propone en zona reactiva (la sesión profunda con acuerdo la pide con modo «sesion»).
  if (modo === "sesion") return "Según el mapa, hoy toca soltar " + g[0] + (g[1] && idZonaDe(nivel) === "reactiva" ? ". Constelar: " + g[1] : "") + ".";
  return "";
}

/** Temas de la ventana por nivel. Nunca usa nivel_final. */
export function temasPorNivel(datos, dias, hoyISO) {
  const h = hoyValido(hoyISO);
  const m = {};
  const ok = (n) => typeof n === "string" && n !== "";
  for (const d of ultimos(lista(datos, "diario"), dias, h)) {
    if (ok(d.nivel)) agregar(m, d.nivel, d.emocion || "sin nombre");
  }
  for (const d of ultimos(lista(datos, "sesiones"), dias, h)) {
    if (ok(d.nivel_inicial)) agregar(m, d.nivel_inicial, d.tema || "sesión profunda");
  }
  for (const d of ultimos(lista(datos, "sesion_corta"), dias, h)) {
    if (ok(d.nivel)) agregar(m, d.nivel, d.tema || "sesión corta");
  }
  for (const d of ultimos(lista(datos, "sesion_corta"), dias, h)) {
    if (ok(d.nivel_aparecio)) agregar(m, d.nivel_aparecio, d.tema || "sesión corta");
  }
  return m;
}

/** Líneas para el psicólogo, sin su nombre. */
export function paraPsicologo(datos, dias, hoyISO) {
  const h = hoyValido(hoyISO);
  const out = [];
  const diario = ultimos(lista(datos, "diario"), dias, h);
  for (const d of diario) {
    if (esCargaPesada(d.nivel)) {
      const creencia = cad(d.creencia).trim();
      out.push(cad(d.fecha) + " · " + d.nivel + " · " + cad(d.emocion) + (creencia ? " · creencia: " + creencia : ""));
    }
  }
  for (const d of ultimos(lista(datos, "sesiones"), dias, h)) {
    if (esCargaPesada(d.nivel_inicial)) {
      out.push(cad(d.fecha) + " · " + d.nivel_inicial + " · sesión sobre " + (d.tema || "tema sin nombre"));
    }
  }
  for (const d of ultimos(lista(datos, "sesion_corta"), dias, h)) {
    if (esCargaPesada(d.nivel_aparecio)) {
      out.push(cad(d.fecha) + " · " + d.nivel_aparecio + " · apareció en una sesión corta sobre " + (d.tema || "tema sin nombre"));
    }
  }
  const veces = new Map();
  for (const d of diario) {
    const k = cad(d.emocion).trim().toLowerCase();
    if (k) veces.set(k, (veces.get(k) || 0) + 1);
  }
  for (const [k, n] of veces) {
    if (n >= 4) out.push("Se repite: " + k + ", " + n + " veces");
  }
  return out;
}

// ---------------------------------------------------------------- configuración

export const CONFIG_DEFECTO = Object.freeze({
  id: "config",
  psicologo: PSICOLOGO_DEFECTO,
  mostrar_nivel_final: false,
  grabar_video: false,
  recordatorio_diario: Object.freeze({ activo: false, hora: "20:00" }),
  recordatorio_semanal: Object.freeze({ activo: false, dia: 0, hora: "18:00" }),
  ultima_apertura: "",
  respiraciones_por_minuto: 6,
  umbral_pico_lpm: 20,
  pausa_sesiones_consecutivas: 2,
  pausa_dias_bienestar: 3,
  bienestar_umbral_bajo: 2,
  vista_inicio: "hoy",
  dia_sesion: -1,
  titulo_calendario: "Cita",
  ics_incluir_lugar: false,
  recordatorio_citas_min: 60,
  recordatorio_tareas: Object.freeze({ activo: false, hora: "09:00" }),
  contacto_ayuda: "",
  compartir_carga_pesada: true
});

const VISTAS_INICIO = ["hoy", "diario"];
const RE_CONTACTO = /^[0-9 +]*$/;

const entero = (v, min, max, defecto) =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : defecto;
const booleano = (v, defecto) => (typeof v === "boolean" ? v : defecto);
const hora = (v, defecto) => (typeof v === "string" && RE_HORA.test(v) ? v : defecto);
const leer = (o, k) => (esObjeto(o) && tieneProp(o, k) ? o[k] : undefined);

function nombrePsicologo(v) {
  if (typeof v !== "string") return PSICOLOGO_DEFECTO;
  const limpio = Array.from(v.replace(RE_CONTROL, "")).slice(0, 40).join("").trim();
  return limpio || PSICOLOGO_DEFECTO;
}

function tituloCalendario(v, defecto) {
  if (typeof v !== "string") return defecto;
  const limpio = Array.from(v.replace(RE_CONTROL, "")).slice(0, 40).join("").trim();
  return limpio || defecto;
}

function contactoAyuda(v, defecto) {
  if (typeof v !== "string") return defecto;
  const limpio = v.trim();
  return limpio.length <= 40 && RE_CONTACTO.test(limpio) ? limpio : defecto;
}

/** Parte de CONFIG_DEFECTO y toma solo claves conocidas con tipo y rango válidos. Nunca lanza. */
export function normalizarConfig(parcial) {
  const p = esObjeto(parcial) ? parcial : {};
  const d = CONFIG_DEFECTO;
  const diario = leer(p, "recordatorio_diario");
  const semanal = leer(p, "recordatorio_semanal");
  const apertura = leer(p, "ultima_apertura");
  const tareas = leer(p, "recordatorio_tareas");
  const vista = leer(p, "vista_inicio");
  return {
    id: "config",
    psicologo: nombrePsicologo(leer(p, "psicologo")),
    mostrar_nivel_final: booleano(leer(p, "mostrar_nivel_final"), d.mostrar_nivel_final),
    grabar_video: booleano(leer(p, "grabar_video"), d.grabar_video),
    recordatorio_diario: {
      activo: booleano(leer(diario, "activo"), d.recordatorio_diario.activo),
      hora: hora(leer(diario, "hora"), d.recordatorio_diario.hora)
    },
    recordatorio_semanal: {
      activo: booleano(leer(semanal, "activo"), d.recordatorio_semanal.activo),
      dia: entero(leer(semanal, "dia"), 0, 6, d.recordatorio_semanal.dia),
      hora: hora(leer(semanal, "hora"), d.recordatorio_semanal.hora)
    },
    ultima_apertura: typeof apertura === "string" && apertura.length <= 40 && RE_ISO.test(apertura) &&
      !Number.isNaN(Date.parse(apertura)) ? apertura : d.ultima_apertura,
    respiraciones_por_minuto: entero(leer(p, "respiraciones_por_minuto"), 4, 10, d.respiraciones_por_minuto),
    umbral_pico_lpm: entero(leer(p, "umbral_pico_lpm"), 5, 60, d.umbral_pico_lpm),
    pausa_sesiones_consecutivas: entero(leer(p, "pausa_sesiones_consecutivas"), 2, 5, d.pausa_sesiones_consecutivas),
    pausa_dias_bienestar: entero(leer(p, "pausa_dias_bienestar"), 2, 7, d.pausa_dias_bienestar),
    bienestar_umbral_bajo: entero(leer(p, "bienestar_umbral_bajo"), 1, 4, d.bienestar_umbral_bajo),
    vista_inicio: VISTAS_INICIO.includes(vista) ? vista : d.vista_inicio,
    dia_sesion: entero(leer(p, "dia_sesion"), -1, 6, d.dia_sesion),
    titulo_calendario: tituloCalendario(leer(p, "titulo_calendario"), d.titulo_calendario),
    ics_incluir_lugar: booleano(leer(p, "ics_incluir_lugar"), d.ics_incluir_lugar),
    recordatorio_citas_min: entero(leer(p, "recordatorio_citas_min"), 0, 10080, d.recordatorio_citas_min),
    recordatorio_tareas: {
      activo: booleano(leer(tareas, "activo"), d.recordatorio_tareas.activo),
      hora: hora(leer(tareas, "hora"), d.recordatorio_tareas.hora)
    },
    contacto_ayuda: contactoAyuda(leer(p, "contacto_ayuda"), d.contacto_ayuda),
    compartir_carga_pesada: booleano(leer(p, "compartir_carga_pesada"), d.compartir_carga_pesada)
  };
}

// ---------------------------------------------------------------- variabilidad de la frecuencia cardiaca

/** RMSSD sin redondear. Menos de 2 valores, o algún valor no finito, da null. */
export function rmssd(rr_ms) {
  if (!Array.isArray(rr_ms) || rr_ms.length < 2) return null;
  let suma = 0;
  for (let i = 0; i < rr_ms.length; i++) {
    if (typeof rr_ms[i] !== "number" || !Number.isFinite(rr_ms[i])) return null;
    if (i > 0) suma += (rr_ms[i] - rr_ms[i - 1]) ** 2;
  }
  return Math.sqrt(suma / (rr_ms.length - 1));
}

/**
 * Descarta lo que está fuera de [min_ms, max_ms] y lo que salta más de salto_max (proporción) del último válido.
 * Si el salto se repite rechazos_max veces seguidas (cambio de ritmo real o referencia mala), el siguiente
 * valor dentro del rango se acepta como nueva referencia. rechazos_previos y la salida rechazos permiten
 * seguir la cuenta entre llamadas.
 */
export function filtrarRR(rr_ms, opciones) {
  const o = esObjeto(opciones) ? opciones : {};
  const pos = (v, d) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : d);
  const min = pos(o.min_ms, 300), max = pos(o.max_ms, 2000), salto = pos(o.salto_max, 0.2);
  const rechazosMax = pos(o.rechazos_max, 3);
  const validos = [];
  let descartados = 0;
  let seguidos = Math.floor(pos(o.rechazos_previos, 0));
  if (!Array.isArray(rr_ms)) return { validos, descartados, rechazos: seguidos };
  for (const v of rr_ms) {
    if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) { descartados++; continue; }
    if (validos.length) {
      const ultimo = validos[validos.length - 1];
      if (Math.abs(v - ultimo) / ultimo > salto) {
        if (seguidos < rechazosMax) { seguidos++; descartados++; continue; }
      }
    }
    if (validos.length) seguidos = 0;
    validos.push(v);
  }
  return { validos, descartados, rechazos: seguidos };
}

/** Sesiones comparables con VFC basal y de cierre; con menos de 2 devuelve []. */
export function serieVFC(sesiones) {
  if (!Array.isArray(sesiones)) return [];
  const filas = ordenAsc(sesiones.filter(esObjeto))
    .filter((s) => s.medicion_comparable === "si" && num(s.vfc_basal) !== null && num(s.vfc_cierre) !== null)
    .map((s) => ({ fecha: cad(s.fecha), basal: num(s.vfc_basal), cierre: num(s.vfc_cierre) }));
  return filas.length < 2 ? [] : filas;
}

// Una celda que empieza con =, +, - o @ (o con tabulación o retorno) se abriría como fórmula en una hoja de cálculo.
function celdaSegura(v) {
  return /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
}

/** CSV de sesiones: encabezados sin comillas, valores entre comillas, filas de fecha ascendente. */
export function csvSesiones(sesiones, opciones) {
  const incluirFinal = esObjeto(opciones) && opciones.incluirNivelFinal === true;
  const columnas = CAMPOS_SESION.filter((c) => incluirFinal || c !== "nivel_final").concat(GUION.map((g) => g.key));
  const filas = [columnas.join(",")];
  const orden = Array.isArray(sesiones) ? ordenAsc(sesiones.filter(esObjeto)) : [];
  for (const s of orden) {
    filas.push(columnas.map((c) => '"' + celdaSegura(cad(s[c])).replace(/"/g, '""') + '"').join(","));
  }
  return filas.join("\n");
}

// ---------------------------------------------------------------- regla de pausa

function motivoVFC(sesiones, N) {
  const ult = ordenAsc(sesiones).slice(-N);
  if (ult.length < N) return null;
  const cumple = ult.every((s) => {
    const b = num(s.vfc_basal), c = num(s.vfc_cierre);
    return b !== null && c !== null && s.medicion_comparable !== "no" && c < b;
  });
  return cumple ? ult.map((s) => cad(s.id)) : null;
}

function motivoBienestar(registros, D, U, hoyISO) {
  const porDia = new Map();
  for (const r of registros) {
    const f = cad(r.fecha);
    if (!esFechaISO(f) || f > hoyISO) continue;
    const previo = porDia.get(f);
    if (!previo || cmp(cad(r.creado), cad(previo.creado)) >= 0) porDia.set(f, r);
  }
  if (!porDia.size) return null;
  const reciente = Array.from(porDia.keys()).sort().pop();
  if (reciente < sumarDias(hoyISO, -1)) return null;
  const fechas = [];
  for (let i = D - 1; i >= 0; i--) fechas.push(sumarDias(reciente, -i)); // ascendente
  if (!fechas.every((f) => porDia.has(f))) return null;
  for (const variable of ["sueno", "animo"]) {
    const valores = fechas.map((f) => num(porDia.get(f)[variable]));
    if (valores.some((v) => v === null)) continue;
    const todosBajos = valores.every((v) => v <= U);
    const bajando = valores.every((v, i) => i === 0 || v < valores[i - 1]);
    if (todosBajos || bajando) return { variable, fechas };
  }
  return null;
}

/** Regla de pausa acordada: VFC de cierre bajo la basal en N sesiones seguidas, o sueño/ánimo bajos o bajando D días. */
export function reglaPausa(datos, config, hoyISO) {
  const cfg = normalizarConfig(config);
  const h = hoyValido(hoyISO);
  const N = cfg.pausa_sesiones_consecutivas, D = cfg.pausa_dias_bienestar;
  const resultado = {
    pausa: false,
    motivos: [],
    textos: [],
    detalle: { vfc: { sesiones: [] }, bienestar: { variable: null, fechas: [] } }
  };
  const ids = motivoVFC(lista(datos, "sesiones"), N);
  if (ids) {
    resultado.motivos.push("vfc");
    resultado.detalle.vfc.sesiones = ids;
    resultado.textos.push(conPsicologo(TEXTOS.pausa_vfc.split("{n}").join(String(N)), cfg.psicologo));
  }
  const bien = motivoBienestar(lista(datos, "bienestar"), D, cfg.bienestar_umbral_bajo, h);
  if (bien) {
    resultado.motivos.push("bienestar");
    resultado.detalle.bienestar = { variable: bien.variable, fechas: bien.fechas };
    resultado.textos.push(conPsicologo(TEXTOS.pausa_bienestar.split("{n}").join(String(D)), cfg.psicologo));
  }
  resultado.pausa = resultado.motivos.length > 0;
  return resultado;
}

// ---------------------------------------------------------------- revisión semanal

function etiquetaBienestar(v) {
  const n = num(v);
  return n !== null && Number.isInteger(n) && n >= 1 && n <= 5 ? ESCALA_BIENESTAR[n - 1] : "—";
}

export function textoRevision(datos, config, hoyISO) {
  const cfg = normalizarConfig(config);
  const h = hoyValido(hoyISO);
  const P = cfg.psicologo;
  const di = ultimos(lista(datos, "diario"), 7, h);
  // Los registros de carga pesada no cuentan en «Qué hice», creencias ni «Amor sin condición».
  const diLeve = di.filter((d) => !esCargaPesada(d.nivel));
  const es = ultimos(lista(datos, "estudio"), 7, h);
  const se = ultimos(lista(datos, "sesiones"), 7, h);
  const co = ultimos(lista(datos, "sesion_corta"), 7, h);
  const bi = ultimos(lista(datos, "bienestar"), 7, h);

  const bloque = (items, vacio) => (items.length ? items.map((t) => "- " + t) : ["- " + vacio]);
  const L = [];

  L.push("REVISIÓN SEMANAL — hasta " + h, "");

  L.push("Constancia",
    "- Prácticas diarias: " + di.length + " en siete días",
    "- Registros de estudio: " + es.length,
    "- Sesiones cortas: " + co.length,
    "- Sesiones profundas: " + se.length, "");

  const acciones = conteo(diLeve.map((d) => unaLinea(d.accion)));
  L.push("Qué hice con las emociones", ...bloque(acciones.length ? [acciones.join("; ")] : [], "Sin registros"), "");

  const emociones = conteo(di.map((d) => unaLinea(d.emocion))).slice(0, 6);
  L.push("Emociones más frecuentes", ...bloque(emociones.length ? [emociones.join("; ")] : [], "Sin registros"), "");

  const creencias = [
    ...diLeve.map((d) => unaLinea(d.creencia)),
    ...co.map((d) => unaLinea(d.creencia)),
    ...se.map((d) => unaLinea(d.g_creencia))
  ].filter(Boolean);
  L.push("Creencias condicionales que aparecieron", ...bloque(creencias, "Ninguna registrada"), "");

  const elecciones = conteo(diLeve.map((d) => unaLinea(d.eleccion)));
  L.push("Amor sin condición", ...bloque(elecciones.length ? [elecciones.join("; ")] : [], "Sin registros"), "");

  L.push("Estudio", ...bloque(es.map((d) => {
    const aplicar = unaLinea(d.aplicar);
    return unaLinea(d.modulo) + (aplicar ? " → aplicar: " + aplicar : "");
  }), "Sin registros"), "");

  L.push("Sesiones cortas", ...bloque(co.map((d) =>
    cad(d.fecha) + " · " + (unaLinea(d.tema) || "sin tema") + (d.nivel ? " · " + d.nivel : "") +
    (d.detenida === "si" ? " · se detuvo" : "")), "Ninguna esta semana"), "");

  L.push("Sesiones profundas", ...bloque(se.map((d) =>
    cad(d.fecha) + " · " + (unaLinea(d.tema) || "sin tema") + " · dónde vivía el tema: " + (d.nivel_inicial || "—") +
    " · VFC basal y de cierre: " + (cad(d.vfc_basal) || "—") + " / " + (cad(d.vfc_cierre) || "—") +
    (d.pausada === "si" ? " · se pausó" : "")), "Ninguna esta semana"), "");

  L.push("Sueño y ánimo", ...bloque(ordenAsc(bi).map((d) =>
    cad(d.fecha) + " · sueño: " + etiquetaBienestar(d.sueno) + " · ánimo: " + etiquetaBienestar(d.animo)), "Sin registros"), "");

  const temas = temasPorNivel(datos, 7, h);
  const zonas = [];
  for (const z of ZONAS) {
    const partes = [];
    for (const n of z.niveles) {
      if (tieneProp(temas, n) && temas[n].length) {
        partes.push(n + ": " + conteo(temas[n].map(unaLinea)).slice(0, 3).join(", "));
      }
    }
    if (partes.length) zonas.push(z.nombre + " — " + partes.join("; "));
  }
  L.push("Mapa de la semana (ubica temas, no califica)", ...bloque(zonas, "Sin temas ubicados en el mapa"), "");

  L.push("Para llevar a " + P, ...bloque(paraPsicologo(datos, 7, h).map(unaLinea), "Nada marcado esta semana"), "");

  const compromisos = [
    ...se.map((d) => unaLinea(d.g_accion)),
    ...co.map((d) => unaLinea(d.accion))
  ].filter(Boolean);
  L.push("Conversaciones y compromisos que se desprenden", ...bloque(compromisos, "Ninguno registrado"));

  const pausa = reglaPausa(datos, cfg, h);
  if (pausa.pausa) {
    L.push("", "Regla de pausa", ...pausa.textos.map((t) => "- " + t));
  }
  return L.join("\n");
}

// ---------------------------------------------------------------- validación de registros

const MAX_LIBRE = 4000;
const MAX_CORTO = 200;
const MAX_NOTA_MARCA = 120;
const TIPOS_MARCA = ["pico", "pausa", "desconexion", "tramo"];

/** Contexto de validación de un registro: acumula errores y construye la copia saneada. */
function crearContexto(r) {
  const errores = [];
  const out = {};
  const falla = (m) => { errores.push(m); };

  const texto = (clave, max, obligatorio) => {
    const v = r[clave];
    let t = "";
    if (v !== null && v !== undefined) {
      if (typeof v !== "string") { falla("«" + clave + "» debe ser texto."); out[clave] = ""; return; }
      t = v.trim().slice(0, max).trimEnd();
    }
    if (obligatorio && !t) falla("Falta «" + clave + "».");
    out[clave] = t;
  };
  const opcion = (clave, permitidos, { vacio = false } = {}) => {
    const v = r[clave];
    const t = typeof v === "string" ? v.trim() : v;
    if (t === undefined || t === null || t === "") {
      if (!vacio) falla("Falta «" + clave + "».");
      out[clave] = "";
      return;
    }
    if (typeof t !== "string" || !permitidos.includes(t)) { falla("Valor no válido en «" + clave + "»."); out[clave] = ""; return; }
    out[clave] = t;
  };
  const numero = (clave, min, max, enteroEstricto) => {
    const v = r[clave];
    if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) { out[clave] = ""; return; }
    const n = typeof v === "number" || typeof v === "string" ? num(v) : null;
    if (n === null) { falla("«" + clave + "» debe ser un número."); out[clave] = ""; return; }
    if (n < min || n > max) { falla("«" + clave + "» debe estar entre " + min + " y " + max + "."); out[clave] = ""; return; }
    if (enteroEstricto && !Number.isInteger(n)) { falla("«" + clave + "» debe ser un entero."); out[clave] = ""; return; }
    out[clave] = typeof v === "string" ? v.trim() : String(n);
  };
  return { errores, out, falla, texto, opcion, numero };
}

function validarComunes(r, ctx) {
  const { out, falla } = ctx;
  if (typeof r.id !== "string" || r.id.length < 1 || r.id.length > 80) falla("El id debe ser una cadena de 1 a 80 caracteres.");
  out.id = typeof r.id === "string" ? r.id : "";
  const creado = r.creado;
  if (typeof creado !== "string" || creado.length > 40 || !RE_ISO.test(creado) || Number.isNaN(Date.parse(creado))) {
    falla("«creado» debe ser una fecha y hora ISO 8601.");
  }
  out.creado = typeof creado === "string" ? creado : "";
  if (!esFechaISO(r.fecha)) falla("«fecha» debe ser AAAA-MM-DD y existir en el calendario.");
  out.fecha = typeof r.fecha === "string" ? r.fecha : "";
}

function validarMarcas(r, ctx) {
  const { out, falla } = ctx;
  const v = r.marcas;
  out.marcas = [];
  if (v === undefined || v === null) return;
  if (!Array.isArray(v)) { falla("«marcas» debe ser una lista."); return; }
  if (v.length > 200) { falla("«marcas» admite como máximo 200 elementos."); return; }
  v.forEach((m, i) => {
    const donde = "marcas[" + i + "]";
    if (!esObjeto(m)) { falla(donde + " debe ser un objeto."); return; }
    if (Object.getOwnPropertyNames(m).some((k) => CLAVES_PROHIBIDAS.includes(k))) { falla(donde + " trae una clave no permitida."); return; }
    const t = m.t_ms;
    if (typeof t !== "number" || !Number.isFinite(t) || t < 0) { falla(donde + ": «t_ms» debe ser un número desde 0."); return; }
    if (!TIPOS_MARCA.includes(m.tipo)) { falla(donde + ": «tipo» no válido."); return; }
    let fc = null;
    if (m.fc !== null && m.fc !== undefined) {
      if (typeof m.fc !== "number" || !Number.isFinite(m.fc)) { falla(donde + ": «fc» debe ser un número o null."); return; }
      fc = m.fc;
    }
    if (m.nota !== undefined && m.nota !== null && typeof m.nota !== "string") { falla(donde + ": «nota» debe ser texto."); return; }
    out.marcas.push({ t_ms: t, tipo: m.tipo, fc, nota: cad(m.nota).trim().slice(0, MAX_NOTA_MARCA).trimEnd() });
  });
}

const VALIDADORES = {
  diario(r, ctx) {
    validarComunes(r, ctx);
    ctx.texto("emocion", MAX_CORTO, true);
    ctx.opcion("nivel", NIVELES, { vacio: true });
    if (esCargaPesada(ctx.out.nivel)) {
      // Carga pesada: no se pide ni se guarda qué se hizo, la creencia ni la elección (se llevan al psicólogo).
      ctx.out.accion = "";
      ctx.out.creencia = "";
      ctx.out.eleccion = "";
    } else {
      ctx.opcion("accion", ACCIONES);
      ctx.texto("creencia", MAX_LIBRE, false);
      ctx.opcion("eleccion", ELECCIONES);
    }
  },
  estudio(r, ctx) {
    validarComunes(r, ctx);
    ctx.opcion("fuente", FUENTES_ESTUDIO);
    ctx.texto("modulo", MAX_CORTO, true);
    ctx.texto("idea", MAX_LIBRE, false);
    ctx.texto("aplicar", MAX_LIBRE, false);
  },
  sesiones(r, ctx) {
    validarComunes(r, ctx);
    ctx.texto("tema", MAX_CORTO, false);
    ctx.numero("fc_basal", 20, 250, false);
    ctx.numero("fc_pico", 20, 250, false);
    ctx.numero("fc_cierre", 20, 250, false);
    ctx.numero("vfc_basal", 0, 500, false);
    ctx.numero("vfc_cierre", 0, 500, false);
    const mp = r.min_pico;
    if (mp === undefined || mp === null || mp === "") ctx.out.min_pico = "";
    else if (typeof mp === "string" && mp.trim().length <= 8 && /^\d{1,3}:[0-5]\d$/.test(mp.trim())) ctx.out.min_pico = mp.trim();
    else { ctx.falla("«min_pico» debe ser m:ss o mm:ss."); ctx.out.min_pico = ""; }
    ctx.numero("estado_antes", 1, 10, true);
    ctx.numero("estado_despues", 1, 10, true);
    ctx.opcion("nivel_inicial", NIVELES, { vacio: true });
    ctx.opcion("nivel_final", NIVELES, { vacio: true });
    for (const g of GUION) ctx.texto(g.key, MAX_LIBRE, false);
    ctx.opcion("medicion_comparable", ["si", "no"], { vacio: true });
    ctx.opcion("origen_biometria", ["manual", "polar"], { vacio: true });
    ctx.opcion("pausada", ["si"], { vacio: true });
    ctx.opcion("acuerdo_previo", ["si"], { vacio: true });
    validarMarcas(r, ctx);
    const v = r.video_id;
    if (v === undefined || v === null || v === "") ctx.out.video_id = "";
    else if (typeof v === "string" && /^v_.{1,78}$/.test(v)) ctx.out.video_id = v;
    else { ctx.falla("«video_id» debe estar vacío o empezar por v_."); ctx.out.video_id = ""; }
  },
  sesion_corta(r, ctx) {
    validarComunes(r, ctx);
    ctx.texto("tema", MAX_CORTO, true);
    if (typeof r.nivel === "string" && esCargaPesada(r.nivel.trim())) {
      ctx.falla("La carga pesada no se trabaja a solas.");
      ctx.out.nivel = "";
    } else {
      ctx.opcion("nivel", NIVELES, { vacio: true });
    }
    ctx.texto("sensacion", MAX_LIBRE, false);
    ctx.texto("palabra", MAX_CORTO, false);
    ctx.texto("creencia", MAX_LIBRE, false);
    ctx.texto("soltado", MAX_LIBRE, false);
    ctx.texto("accion", MAX_LIBRE, false);
    ctx.opcion("detenida", ["si"], { vacio: true });
    ctx.opcion("nivel_aparecio", NIVELES, { vacio: true });
  },
  bienestar(r, ctx) {
    validarComunes(r, ctx);
    for (const clave of ["sueno", "animo"]) {
      const v = r[clave];
      if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) { ctx.out[clave] = ""; continue; }
      const n = typeof v === "number" || typeof v === "string" ? num(v) : null;
      if (n === null || !Number.isInteger(n) || n < 1 || n > 5) { ctx.falla("«" + clave + "» debe ser un entero de 1 a 5."); ctx.out[clave] = ""; continue; }
      ctx.out[clave] = String(n);
    }
    if (!ctx.out.sueno && !ctx.out.animo && !ctx.errores.length) ctx.falla("Debe venir lleno el sueño o el ánimo.");
    ctx.texto("nota", MAX_CORTO, false);
  }
};

/** Valida y sanea un registro. Devuelve { ok, errores, registro } con registro null si no es válido. */
export function validarRegistro(coleccion, registro) {
  const malo = (errores) => ({ ok: false, errores, registro: null });
  if (typeof coleccion !== "string" || !tieneProp(VALIDADORES, coleccion) && coleccion !== "ajustes") {
    return malo(["Colección desconocida."]);
  }
  if (!esObjeto(registro)) return malo(["El registro debe ser un objeto."]);
  if (Object.getOwnPropertyNames(registro).some((k) => CLAVES_PROHIBIDAS.includes(k))) {
    return malo(["El registro trae una clave no permitida."]);
  }
  if (registro.simulado === true) return malo(["Un registro simulado no se guarda en el almacén real."]);
  if (coleccion === "ajustes") {
    if (registro.id !== "config") return malo(["El documento de ajustes debe tener id «config»."]);
    return { ok: true, errores: [], registro: normalizarConfig(registro) };
  }
  const ctx = crearContexto(registro);
  VALIDADORES[coleccion](registro, ctx);
  if (ctx.errores.length) return malo(ctx.errores);
  return { ok: true, errores: [], registro: ctx.out };
}

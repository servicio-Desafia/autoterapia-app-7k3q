// curso.js — módulos del curso y avance de la persona (propietario: CURSO).
// Solo importa ./datos.js. Funciones puras: sin DOM, sin almacén, sin red y sin reloj al cargar.
// El curso no califica: el avance guarda lo visto, una nota y una pregunta; nunca tiempos ni cifras.

import { RUTAS_CURSO, CLASES_FUENTE, ESTADOS_CONTENIDO, TIPOS_TAREA, conPsicologo } from "./datos.js";

// ---------------------------------------------------------------- constantes

/** Vocabulario cerrado de marcos (PLAN_RAG, sección 5.4). */
export const MARCOS_CURSO = Object.freeze([
  "schmedling", "hawkins", "focusing", "gestalt_silla", "partes_internas", "constelaciones", "qigong_arbol",
  "vfc_coherencia", "coaching_ontologico", "somatica_tolerancia", "atencion_plena", "aceptacion_regulacion",
  "escritura_expresiva", "nino_interior", "simulacion_metodo", "app_diseno"
]);

/** Roles que abren módulos. "sesion" es la persona leyendo junto a su psicólogo. */
export const ROLES_CURSO = Object.freeze(["persona", "psicologo", "sesion"]);

/** Tipos de práctica que puede llevar un módulo que requiere psicólogo. */
export const TIPOS_PRACTICA_CON_PSICOLOGO = Object.freeze(["", "llevar_a_sesion"]);

export const MAX_CUERPO_MODULO = 12000;
export const MAX_FUENTES = 20;
export const MAX_ESTUDIOS_AVANCE = 20;
export const MAX_PREGUNTA = 500;
export const MAX_TEXTO_LIBRE = 4000;

/** Rótulo de un módulo en borrador. El nombre sale del ajuste, nunca de un archivo. */
export const ROTULO_BORRADOR = "Borrador sin revisar por {psicologo}";

// ---------------------------------------------------------------- utilidades internas

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const RE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const RE_ENTERO = /^[0-9]+$/;
const RE_CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u{2028}\u{2029}]/u;
const PROHIBIDAS = ["__proto__", "constructor", "prototype"];

// Lenguaje vedado en el curso (regla R7 ampliada). Se arma por pedazos para que este archivo no lo contenga.
const VEDADAS = [["pun", "taje"], ["prome", "dio"], ["ra", "cha"], ["progreso de ", "nivel"], ["porcen", "taje"],
  ["me", "ta "], ["nivel al", "canzado"], ["subió de ", "nivel"]].map((p) => p.join(""));
// Niveles de carga pesada: solo se trabajan con el psicólogo.
const CARGA_PESADA = /vergüenza|culpa|apatía|sufrimiento/i;
// Medicación y salud mental: la app solo remite.
const MEDICACION = /medicaci|medicament|psiquiatr|fármaco|antidepres/i;
const REMITE = /profesional tratante/i;

const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const tieneProp = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const esFecha = (s) => {
  if (typeof s !== "string" || !RE_FECHA.test(s)) return false;
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10));
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  return m >= 1 && m <= 12 && dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

function claveProhibida(x) {
  return Object.getOwnPropertyNames(x).some((k) => PROHIBIDAS.includes(k));
}

/** Texto: cadena sin caracteres de control (salvo saltos de línea), recortada. Devuelve null si no es cadena. */
function texto(x) {
  if (typeof x !== "string") return null;
  return x.replace(/\r\n?/g, "\n").trim();
}

function textoValido(valor, etiqueta, max, obligatorio, errores) {
  if (valor === undefined || valor === null) valor = "";
  const t = texto(valor);
  if (t === null) { errores.push(etiqueta + ": debe ser texto"); return ""; }
  if (RE_CONTROL.test(t)) errores.push(etiqueta + ": trae caracteres de control");
  if (t.length > max) errores.push(etiqueta + ": pasa de " + max + " caracteres");
  if (obligatorio && t.length === 0) errores.push(etiqueta + ": es obligatorio");
  return t;
}

function enumeracion(valor, lista, etiqueta, errores, vacioOk = false) {
  const v = valor === undefined || valor === null ? "" : valor;
  if (vacioOk && v === "") return "";
  if (typeof v !== "string" || !lista.includes(v)) { errores.push(etiqueta + ": valor no permitido"); return ""; }
  return v;
}

function bandera(valor, etiqueta, errores) {
  const v = valor === undefined || valor === null ? "" : valor;
  if (v !== "si" && v !== "") { errores.push(etiqueta + ': debe ser "si" o vacío'); return ""; }
  return v;
}

function ordenNumerico(a, b) {
  const na = RE_ENTERO.test(String(a.orden)) ? Number(a.orden) : 1000;
  const nb = RE_ENTERO.test(String(b.orden)) ? Number(b.orden) : 1000;
  if (na !== nb) return na - nb;
  const ia = String(a.id), ib = String(b.id);
  return ia < ib ? -1 : ia > ib ? 1 : 0;
}

// ---------------------------------------------------------------- módulo

function validarFuente(f, i, errores) {
  const et = "fuentes[" + i + "]";
  if (!esObjeto(f) || claveProhibida(f)) { errores.push(et + ": no es una fuente"); return null; }
  const cita = textoValido(f.cita, et + ".cita", 300, true, errores);
  const clase = enumeracion(f.clase, CLASES_FUENTE, et + ".clase", errores);
  const ubicacion = textoValido(f.ubicacion, et + ".ubicacion", 120, false, errores);
  return { cita, clase, ubicacion };
}

/**
 * Valida un módulo del curso. Exige al menos una fuente. Descarta claves no listadas.
 * creado, modificado, autor y aparato son opcionales: la ruta de fábrica no los trae y la capa de escritura los pone.
 * @returns {{ ok: boolean, errores: string[], registro: object | null }}
 */
export function validarModulo(x) {
  const errores = [];
  if (!esObjeto(x)) return { ok: false, errores: ["El módulo debe ser un objeto"], registro: null };
  if (claveProhibida(x)) return { ok: false, errores: ["El módulo trae una clave prohibida"], registro: null };

  const id = textoValido(x.id, "id", 80, true, errores);
  if (id && !/^mc_.+/.test(id)) errores.push("id: debe empezar con mc_");
  const r = { id };
  for (const campo of ["creado", "modificado"]) {
    if (x[campo] === undefined || x[campo] === "") continue;
    if (typeof x[campo] !== "string" || !RE_ISO.test(x[campo])) errores.push(campo + ": fecha y hora ISO inválida");
    else r[campo] = x[campo];
  }
  if (x.autor !== undefined && x.autor !== "") r.autor = enumeracion(x.autor, ["persona", "psicologo", "sistema"], "autor", errores);
  if (x.aparato !== undefined && x.aparato !== "") r.aparato = textoValido(x.aparato, "aparato", 200, false, errores);

  r.ruta = enumeracion(x.ruta, RUTAS_CURSO, "ruta", errores);
  const orden = typeof x.orden === "number" ? String(x.orden) : x.orden;
  if (typeof orden !== "string" || !RE_ENTERO.test(orden) || Number(orden) < 1 || Number(orden) > 999) {
    errores.push("orden: debe ser un entero de 1 a 999 escrito como cadena");
    r.orden = "";
  } else r.orden = String(Number(orden));
  r.titulo = textoValido(x.titulo, "titulo", 200, true, errores);
  r.resumen = textoValido(x.resumen, "resumen", MAX_TEXTO_LIBRE, false, errores);
  r.cuerpo = textoValido(x.cuerpo, "cuerpo", MAX_CUERPO_MODULO, false, errores);

  const fuentes = [];
  if (!Array.isArray(x.fuentes) || x.fuentes.length === 0) errores.push("fuentes: el módulo necesita al menos una fuente");
  else if (x.fuentes.length > MAX_FUENTES) errores.push("fuentes: máximo " + MAX_FUENTES);
  else x.fuentes.forEach((f, i) => { const v = validarFuente(f, i, errores); if (v) fuentes.push(v); });
  r.fuentes = fuentes;

  r.marco = enumeracion(x.marco, MARCOS_CURSO, "marco", errores);
  r.requiere_psicologo = bandera(x.requiere_psicologo, "requiere_psicologo", errores);
  r.estado_contenido = enumeracion(x.estado_contenido, ESTADOS_CONTENIDO, "estado_contenido", errores);
  r.tipo_practica = enumeracion(x.tipo_practica, TIPOS_TAREA, "tipo_practica", errores, true);
  const version = typeof x.version_contenido === "number" ? String(x.version_contenido) : x.version_contenido;
  if (typeof version !== "string" || !RE_ENTERO.test(version) || Number(version) < 1) {
    errores.push("version_contenido: debe ser un entero desde 1 escrito como cadena");
    r.version_contenido = "";
  } else r.version_contenido = String(Number(version));

  // Reglas de contenido.
  const completo = [r.titulo, r.resumen, r.cuerpo].join("\n");
  const bajo = completo.toLowerCase();
  if (VEDADAS.some((p) => bajo.includes(p))) errores.push("contenido: trae lenguaje de calificación o de avance");
  if (CARGA_PESADA.test(completo) && r.requiere_psicologo !== "si") {
    errores.push("requiere_psicologo: el módulo toca carga pesada y debe leerse con el psicólogo");
  }
  if (r.requiere_psicologo === "si" && !TIPOS_PRACTICA_CON_PSICOLOGO.includes(r.tipo_practica)) {
    errores.push("tipo_practica: un módulo con psicólogo solo puede llevar a sesión");
  }
  if (MEDICACION.test(completo) && !REMITE.test(completo)) {
    errores.push("contenido: ante medicación o salud mental debe remitir al psicólogo y al profesional tratante");
  }

  return errores.length ? { ok: false, errores, registro: null } : { ok: true, errores: [], registro: r };
}

// ---------------------------------------------------------------- avance

/** Id fijo del avance de un módulo. */
export function idAvance(moduloId) {
  return "av_" + String(moduloId);
}

/**
 * Valida el avance de un módulo. Guarda lo visto, la nota y la pregunta; descarta cualquier otra clave
 * (tiempos, intentos, cifras). id debe ser av_ + modulo_id. creado y modificado son opcionales aquí.
 * @returns {{ ok: boolean, errores: string[], registro: object | null }}
 */
export function validarAvance(x) {
  const errores = [];
  if (!esObjeto(x)) return { ok: false, errores: ["El avance debe ser un objeto"], registro: null };
  if (claveProhibida(x)) return { ok: false, errores: ["El avance trae una clave prohibida"], registro: null };

  const moduloId = textoValido(x.modulo_id, "modulo_id", 76, true, errores);
  const id = textoValido(x.id, "id", 80, true, errores);
  if (moduloId && id && id !== idAvance(moduloId)) errores.push("id: debe ser av_ + modulo_id");
  const r = { id, modulo_id: moduloId };
  for (const campo of ["creado", "modificado"]) {
    if (x[campo] === undefined || x[campo] === "") continue;
    if (typeof x[campo] !== "string" || !RE_ISO.test(x[campo])) errores.push(campo + ": fecha y hora ISO inválida");
    else r[campo] = x[campo];
  }
  r.visto = bandera(x.visto, "visto", errores);
  const fecha = x.fecha_visto === undefined || x.fecha_visto === null ? "" : x.fecha_visto;
  if (fecha !== "" && !esFecha(fecha)) errores.push("fecha_visto: debe ser AAAA-MM-DD");
  else if (fecha !== "" && r.visto !== "si") errores.push("fecha_visto: solo va si el módulo está visto");
  r.fecha_visto = fecha === "" || !esFecha(fecha) ? "" : fecha;
  r.nota = textoValido(x.nota, "nota", MAX_TEXTO_LIBRE, false, errores);
  r.pregunta_para_sesion = textoValido(x.pregunta_para_sesion, "pregunta_para_sesion", MAX_PREGUNTA, false, errores);
  r.llevar_a_sesion = bandera(x.llevar_a_sesion, "llevar_a_sesion", errores);

  const estudios = x.estudio_ids === undefined || x.estudio_ids === null ? [] : x.estudio_ids;
  const ids = [];
  if (!Array.isArray(estudios)) errores.push("estudio_ids: debe ser una lista");
  else if (estudios.length > MAX_ESTUDIOS_AVANCE) errores.push("estudio_ids: máximo " + MAX_ESTUDIOS_AVANCE);
  else {
    estudios.forEach((e, i) => {
      if (typeof e !== "string" || !/^e_.+/.test(e) || e.length > 80) errores.push("estudio_ids[" + i + "]: id de estudio inválido");
      else if (!ids.includes(e)) ids.push(e);
    });
  }
  r.estudio_ids = ids;

  return errores.length ? { ok: false, errores, registro: null } : { ok: true, errores: [], registro: r };
}

// ---------------------------------------------------------------- ruta

/**
 * Lee la ruta (objeto con `modulos`, lista de módulos o cadena JSON). Devuelve los módulos válidos,
 * marcados con autor "sistema", y un error por cada módulo rechazado. No lanza.
 * @returns {{ modulos: object[], errores: string[] }}
 */
export function cargarRuta(json) {
  let datos = json;
  if (typeof datos === "string") {
    try { datos = JSON.parse(datos); } catch { return { modulos: [], errores: ["RUTA_INVALIDA: no es JSON"] }; }
  }
  const lista = Array.isArray(datos) ? datos : esObjeto(datos) && Array.isArray(datos.modulos) ? datos.modulos : null;
  if (!lista) return { modulos: [], errores: ["RUTA_INVALIDA: falta la lista de módulos"] };
  const modulos = [];
  const errores = [];
  const vistos = new Set();
  lista.forEach((m, i) => {
    const nombre = esObjeto(m) && typeof m.id === "string" && m.id ? m.id : "módulo " + (i + 1);
    const res = validarModulo(m);
    if (!res.ok) { res.errores.forEach((e) => errores.push(nombre + ": " + e)); return; }
    if (vistos.has(res.registro.id)) { errores.push(nombre + ": id repetido"); return; }
    vistos.add(res.registro.id);
    modulos.push({ ...res.registro, autor: res.registro.autor || "sistema", aparato: res.registro.aparato || "app" });
  });
  return { modulos: modulos.sort(ordenNumerico), errores };
}

/**
 * Ordena los módulos de una ruta. "persona" trae los de persona y comunes; "psicologo" los de psicólogo
 * y comunes; "comun" solo los comunes; cualquier otro valor trae todos. Devuelve una copia.
 */
export function ordenar(modulos, ruta) {
  if (!Array.isArray(modulos)) return [];
  const lista = modulos.filter(esObjeto);
  let filtrados = lista;
  if (ruta === "persona") filtrados = lista.filter((m) => m.ruta === "persona" || m.ruta === "comun");
  else if (ruta === "psicologo") filtrados = lista.filter((m) => m.ruta === "psicologo" || m.ruta === "comun");
  else if (ruta === "comun") filtrados = lista.filter((m) => m.ruta === "comun");
  return filtrados.slice().sort(ordenNumerico);
}

/**
 * Dice si un rol puede abrir el módulo.
 * "psicologo": todos. "sesion" (persona con su psicólogo): los de persona y comunes, también los que requieren psicólogo.
 * "persona" a solas: los de persona y comunes que no requieren psicólogo. Rol o módulo desconocido: false.
 */
export function sePuedeAbrir(modulo, rol) {
  if (!esObjeto(modulo) || !ROLES_CURSO.includes(rol)) return false;
  if (!RUTAS_CURSO.includes(modulo.ruta)) return false;
  if (rol === "psicologo") return true;
  if (modulo.ruta === "psicologo") return false;
  if (rol === "persona" && modulo.requiere_psicologo === "si") return false;
  return true;
}

/** Rótulo para un módulo en borrador, con el nombre del ajuste; cadena vacía si ya fue revisado. */
export function rotuloModulo(modulo, nombre) {
  if (!esObjeto(modulo) || modulo.estado_contenido !== "borrador") return "";
  return conPsicologo(ROTULO_BORRADOR, nombre);
}

/** Cuerpo del módulo con el nombre del psicólogo tomado del ajuste. */
export function cuerpoModulo(modulo, nombre) {
  return esObjeto(modulo) && typeof modulo.cuerpo === "string" ? conPsicologo(modulo.cuerpo, nombre) : "";
}

// ---------------------------------------------------------------- para llevar a sesión

function titulos(modulos) {
  const mapa = new Map();
  if (Array.isArray(modulos)) modulos.filter(esObjeto).forEach((m) => mapa.set(m.id, m));
  return mapa;
}

function marcados(avances, modulos, campo) {
  if (!Array.isArray(avances)) return [];
  const mapa = titulos(modulos);
  return avances
    .filter((a) => esObjeto(a) && a.llevar_a_sesion === "si" && typeof a[campo] === "string" && a[campo].trim() !== "")
    .map((a) => ({ a, m: mapa.get(a.modulo_id) || null }))
    .sort((p, q) => (p.m && q.m ? ordenNumerico(p.m, q.m) : p.m ? -1 : q.m ? 1 : 0))
    .map(({ a, m }) => (m && m.titulo ? "«" + m.titulo + "»: " : "") + a[campo].trim());
}

/** Preguntas del curso marcadas para llevar a la sesión, en el orden de la ruta. */
export function preguntasParaSesion(avances, modulos) {
  return marcados(avances, modulos, "pregunta_para_sesion");
}

/** Notas del curso marcadas para llevar a la sesión, en el orden de la ruta. */
export function notasParaSesion(avances, modulos) {
  return marcados(avances, modulos, "nota");
}

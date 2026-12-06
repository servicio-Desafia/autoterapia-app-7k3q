// proceso.js — cita, sesión con el psicólogo, conclusión, seguimiento y documento (propietario: PROCESO).
// Funciones puras. Solo importa ./datos.js y ./logica.js. No toca DOM, almacén, red ni reloj al cargar.
// Todo lo que depende de «hoy» recibe la fecha por parámetro (por defecto hoy()).
// No califica a la persona: sin niveles, sin conteos comparativos, sin guía de trabajo.

import { TEXTOS, conPsicologo } from "./datos.js";
import { hoy, sumarDias, num, esCargaPesada, paraPsicologo, reglaPausa, normalizarConfig } from "./logica.js";

// ---------------------------------------------------------------- enumeraciones

const congelarLista = (a) => Object.freeze(a.slice());

export const TIPOS_CITA = congelarLista(["sesion", "seguimiento", "aplicacion_test", "revision_fase", "otra"]);
export const MODALIDADES = congelarLista(["presencial", "virtual", "telefonica"]);
export const ESTADOS_CITA = congelarLista(["propuesta", "confirmada", "realizada", "reprogramada", "cancelada", "no_asistida"]);
export const ESTADOS_SESION_PSICOLOGO = congelarLista(["borrador", "registrada", "confirmada"]);
export const ALCANCES_CONCLUSION = congelarLista(["sesion", "fase", "plan"]);
export const CLASES_DOCUMENTO = congelarLista(["acuerdo_escrito", "consentimiento", "material_psicologo", "entrega", "resultado_test", "otro"]);
export const MIME_PERMITIDOS = congelarLista(["application/pdf", "image/jpeg", "image/png", "text/plain"]);

const AUTORES = ["persona", "psicologo", "sistema"];
const RESPONSABLES = ["persona", "psicologo", "ambos"];
const INGRESADA_POR = ["psicologo", "persona_en_sesion", "persona"];
const ESTADOS_CONCLUSION = ["vigente", "reemplazada"];
const ESTADOS_SEGUIMIENTO = ["abierto", "atendido"];

const MAX_LIBRE = 4000;
const MAX_CORTO = 200;
const MAX_ENLACE = 500;
const MAX_ACUERDO = 500;
const MAX_BYTES_DOCUMENTO = 10485760;

// Prefijos de id de todas las colecciones (ESPECIFICACION_PROCESO_APP, 2.2).
const PREFIJOS = Object.freeze({
  diario: "d_", estudio: "e_", sesiones: "s_", sesion_corta: "c_", bienestar: "b_",
  plan: "p_", fase: "f_", tarea: "t_", recomendacion: "r_", entrega: "g_", permiso: "k_", pares: "x_",
  bitacora: "h_", cita: "ci_", sesion_psicologo: "sp_", conclusion: "cn_", seguimiento: "sg_",
  documento: "dc_", modulo_curso: "mc_", avance_curso: "av_", instrumento: "in_",
  aplicacion_test: "ap_", conflicto: "cf_"
});

// ---------------------------------------------------------------- utilidades internas

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const RE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const RE_ID = /^[A-Za-z0-9_.:-]{1,80}$/;
const RE_HUELLA = /^[0-9a-fA-F]{64}$/;
const SEPARADORES = String.fromCharCode(0x2028, 0x2029);
const RE_CTRL_LINEA = new RegExp("[\x00-\x1f\x7f-\x9f" + SEPARADORES + "]", "g");
const RE_CTRL_PRUEBA = new RegExp("[\x00-\x1f\x7f-\x9f" + SEPARADORES + "]");
const RE_CTRL_LIBRE = new RegExp("[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f" + SEPARADORES + "]", "g");
const CLAVES_PROHIBIDAS = ["__proto__", "constructor", "prototype"];

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const tieneProp = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const cad = (x) => (x === null || x === undefined ? "" : String(x));
const unaLinea = (x) => cad(x).replace(/\s*[\r\n]+\s*/g, " ").trim();
const tieneClaveProhibida = (o) => Object.getOwnPropertyNames(o).some((k) => CLAVES_PROHIBIDAS.includes(k));

function esFechaISO(s) {
  if (typeof s !== "string" || !RE_FECHA.test(s)) return false;
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10));
  if (m < 1 || m > 12 || d < 1) return false;
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function hoyValido(h) {
  return esFechaISO(h) ? h : hoy();
}

function diasEntre(a, b) {
  const f = (s) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  return Math.round((f(b) - f(a)) / 86400000);
}

/** Lista de objetos de una colección de proceso; una clave ausente o rota es []. */
function coleccion(proceso, clave) {
  if (!esObjeto(proceso) || !Array.isArray(proceso[clave])) return [];
  return proceso[clave].filter(esObjeto);
}

function listaDe(arr) {
  return Array.isArray(arr) ? arr.filter(esObjeto) : [];
}

function ordenarPor(arr, ...claves) {
  return arr.slice().sort((a, b) => {
    for (const k of claves) {
      const r = cmp(cad(a[k]), cad(b[k]));
      if (r) return r;
    }
    return 0;
  });
}

function parteFecha(iso) {
  return typeof iso === "string" && iso.length >= 10 && esFechaISO(iso.slice(0, 10)) ? iso.slice(0, 10) : "";
}

// ---------------------------------------------------------------- validación

function idValido(v, prefijo) {
  return typeof v === "string" && RE_ID.test(v) && v.startsWith(prefijo) && v.length > prefijo.length;
}

function crearCtx(r) {
  const errores = [];
  const out = {};
  const falla = (m) => { errores.push(m); };

  const texto = (clave, max, obligatorio, libre) => {
    const v = r[clave];
    let t = "";
    if (v !== null && v !== undefined) {
      if (typeof v !== "string") { falla("«" + clave + "» debe ser texto."); out[clave] = ""; return; }
      t = libre
        ? v.replace(/\r\n?/g, "\n").replace(RE_CTRL_LIBRE, "")
        : v.replace(/\s*[\r\n]+\s*/g, " ").replace(RE_CTRL_LINEA, "");
      t = t.trim().slice(0, max).trimEnd();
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

  const fecha = (clave, obligatoria) => {
    const v = r[clave];
    if (v === undefined || v === null || v === "") {
      if (obligatoria) falla("Falta «" + clave + "».");
      out[clave] = "";
      return;
    }
    if (!esFechaISO(v)) { falla("«" + clave + "» debe ser AAAA-MM-DD y existir en el calendario."); out[clave] = ""; return; }
    out[clave] = v;
  };

  const hora = (clave, obligatoria) => {
    const v = r[clave];
    if (v === undefined || v === null || v === "") {
      if (obligatoria) falla("Falta «" + clave + "».");
      out[clave] = "";
      return;
    }
    if (typeof v !== "string" || !RE_HORA.test(v)) { falla("«" + clave + "» debe ser HH:MM de 24 horas."); out[clave] = ""; return; }
    out[clave] = v;
  };

  // Entero guardado como cadena. Ausente: usa `defecto` (cadena; "" deja vacío).
  const entero = (clave, min, max, defecto) => {
    const v = r[clave];
    if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) { out[clave] = defecto; return; }
    const n = typeof v === "number" || typeof v === "string" ? num(v) : null;
    if (n === null || !Number.isInteger(n) || n < min || n > max) {
      falla("«" + clave + "» debe ser un entero de " + min + " a " + max + ".");
      out[clave] = defecto;
      return;
    }
    out[clave] = String(n);
  };

  const bandera = (clave) => {
    const v = r[clave];
    if (v === undefined || v === null || v === "") { out[clave] = ""; return; }
    if (v !== "si") { falla("«" + clave + "» debe ser «si» o quedar vacío."); out[clave] = ""; return; }
    out[clave] = "si";
  };

  const refId = (clave, prefijo, obligatorio) => {
    const v = r[clave];
    if (v === undefined || v === null || v === "") {
      if (obligatorio) falla("Falta «" + clave + "».");
      out[clave] = "";
      return;
    }
    if (!idValido(v, prefijo)) { falla("«" + clave + "» debe ser un id que empiece por " + prefijo + "."); out[clave] = ""; return; }
    out[clave] = v;
  };

  const listaIds = (clave, prefijo, max) => {
    const v = r[clave];
    out[clave] = [];
    if (v === undefined || v === null) return;
    if (!Array.isArray(v)) { falla("«" + clave + "» debe ser una lista."); return; }
    if (v.length > max) { falla("«" + clave + "» admite como máximo " + max + " elementos."); return; }
    const vistos = new Set();
    v.forEach((id, i) => {
      if (!idValido(id, prefijo)) { falla(clave + "[" + i + "] debe ser un id que empiece por " + prefijo + "."); return; }
      if (!vistos.has(id)) { vistos.add(id); out[clave].push(id); }
    });
  };

  const comoVinculo = (v, permitidas, donde) => {
    if (!esObjeto(v) || tieneClaveProhibida(v)) { falla(donde + " debe ser un vínculo {coleccion, id}."); return null; }
    if (typeof v.coleccion !== "string" || !permitidas.includes(v.coleccion)) { falla(donde + ": colección no válida."); return null; }
    if (!idValido(v.id, PREFIJOS[v.coleccion])) { falla(donde + ": id no válido para " + v.coleccion + "."); return null; }
    return { coleccion: v.coleccion, id: v.id };
  };

  const vinculo = (clave, permitidas) => {
    const v = r[clave];
    out[clave] = null;
    if (v === undefined || v === null) { falla("Falta «" + clave + "»."); return; }
    out[clave] = comoVinculo(v, permitidas, "«" + clave + "»");
  };

  const listaVinculos = (clave, permitidas, max) => {
    const v = r[clave];
    out[clave] = [];
    if (v === undefined || v === null) return;
    if (!Array.isArray(v)) { falla("«" + clave + "» debe ser una lista."); return; }
    if (v.length > max) { falla("«" + clave + "» admite como máximo " + max + " elementos."); return; }
    v.forEach((x, i) => {
      const ok = comoVinculo(x, permitidas, clave + "[" + i + "]");
      if (ok) out[clave].push(ok);
    });
  };

  return { errores, out, falla, texto, opcion, fecha, hora, entero, bandera, refId, listaIds, vinculo, listaVinculos };
}

/** Campos comunes. `modificado`, `version` y `aparato` son opcionales: los fija el escritor al guardar. */
function comunes(r, c, prefijo) {
  const { out, falla } = c;
  if (!idValido(r.id, prefijo)) falla("El id debe empezar por " + prefijo + " y tener de 1 a 80 caracteres válidos.");
  out.id = typeof r.id === "string" ? r.id : "";
  const creado = r.creado;
  if (typeof creado !== "string" || creado.length > 40 || !RE_ISO.test(creado) || Number.isNaN(Date.parse(creado))) {
    falla("«creado» debe ser una fecha y hora ISO 8601.");
  }
  out.creado = typeof creado === "string" ? creado : "";
  const mod = r.modificado;
  if (mod === undefined || mod === null || mod === "") out.modificado = "";
  else if (typeof mod === "string" && mod.length <= 40 && RE_ISO.test(mod) && !Number.isNaN(Date.parse(mod))) out.modificado = mod;
  else { falla("«modificado» debe ser una fecha y hora ISO 8601."); out.modificado = ""; }
  const ver = r.version;
  if (ver === undefined || ver === null || ver === "") out.version = 1;
  else {
    const n = typeof ver === "number" || typeof ver === "string" ? num(ver) : null;
    if (n === null || !Number.isInteger(n) || n < 1 || n > 1000000) { falla("«version» debe ser un entero desde 1."); out.version = 1; }
    else out.version = n;
  }
  c.opcion("autor", AUTORES);
  const ap = r.aparato;
  if (ap === undefined || ap === null || ap === "") out.aparato = "";
  else if (typeof ap === "string" && ap.trim().length <= 80 && !RE_CTRL_PRUEBA.test(ap)) out.aparato = ap.trim();
  else { falla("«aparato» debe ser un identificador de hasta 80 caracteres."); out.aparato = ""; }
}

function validar(x, cuerpo) {
  const malo = (errores) => ({ ok: false, errores, registro: null });
  if (!esObjeto(x)) return malo(["El registro debe ser un objeto."]);
  if (tieneClaveProhibida(x)) return malo(["El registro trae una clave no permitida."]);
  if (x.simulado === true) return malo(["Un registro simulado no se guarda en el almacén real."]);
  const c = crearCtx(x);
  cuerpo(x, c);
  return c.errores.length ? malo(c.errores) : { ok: true, errores: [], registro: c.out };
}

export function validarCita(x) {
  return validar(x, (r, c) => {
    comunes(r, c, "ci_");
    c.refId("plan_id", "p_");
    c.refId("fase_id", "f_");
    c.fecha("fecha", true);
    c.hora("hora", true);
    c.entero("duracion_min", 5, 480, "50");
    c.opcion("tipo", TIPOS_CITA);
    c.opcion("modalidad", MODALIDADES);
    c.texto("lugar", MAX_CORTO, false, false);
    c.texto("enlace", MAX_ENLACE, false, false);
    c.opcion("estado", ESTADOS_CITA);
    c.refId("reemplaza_a", "ci_");
    if (c.out.reemplaza_a && c.out.reemplaza_a === c.out.id) c.falla("Una cita no puede reemplazarse a sí misma.");
    c.texto("preparacion", MAX_LIBRE, false, true);
    c.texto("preparacion_generada", MAX_LIBRE, false, true);
    c.entero("recordatorio_min", 0, 10080, "");
    c.entero("ics_secuencia", 0, 1000000, "0");
    c.refId("sesion_id", "sp_");
    c.texto("nota", MAX_CORTO, false, false);
  });
}

export function validarSesionPsicologo(x) {
  return validar(x, (r, c) => {
    const { out, falla } = c;
    comunes(r, c, "sp_");
    c.refId("cita_id", "ci_");
    c.refId("plan_id", "p_");
    c.refId("fase_id", "f_");
    c.fecha("fecha", true);
    c.hora("hora", true);
    c.entero("duracion_min", 5, 480, "50");
    c.opcion("modalidad", MODALIDADES);
    c.texto("temas", MAX_LIBRE, false, true);
    c.texto("para_llevar_texto", MAX_LIBRE, false, true);
    c.listaIds("conclusion_ids", "cn_", 20);
    c.listaIds("recomendacion_ids", "r_", 20);
    out.acuerdos = [];
    const ac = r.acuerdos;
    if (ac !== undefined && ac !== null) {
      if (!Array.isArray(ac)) falla("«acuerdos» debe ser una lista.");
      else if (ac.length > 30) falla("«acuerdos» admite como máximo 30 elementos.");
      else {
        ac.forEach((a, i) => {
          const donde = "acuerdos[" + i + "]";
          if (!esObjeto(a) || tieneClaveProhibida(a)) { falla(donde + " debe ser un objeto."); return; }
          const t = typeof a.texto === "string" ? a.texto.replace(/\s*[\r\n]+\s*/g, " ").replace(RE_CTRL_LINEA, "").trim().slice(0, MAX_ACUERDO).trimEnd() : "";
          if (!t) { falla(donde + ": falta «texto»."); return; }
          if (typeof a.responsable !== "string" || !RESPONSABLES.includes(a.responsable)) { falla(donde + ": «responsable» no válido."); return; }
          let tarea = "";
          if (a.tarea_id !== undefined && a.tarea_id !== null && a.tarea_id !== "") {
            if (!idValido(a.tarea_id, "t_")) { falla(donde + ": «tarea_id» debe empezar por t_."); return; }
            tarea = a.tarea_id;
          }
          out.acuerdos.push({ texto: t, responsable: a.responsable, tarea_id: tarea });
        });
      }
    }
    c.refId("proxima_cita_id", "ci_");
    c.texto("nota_persona", MAX_LIBRE, false, true);
    c.opcion("estado", ESTADOS_SESION_PSICOLOGO);
    c.bandera("confirmada_por_psicologo");
    if (out.confirmada_por_psicologo === "si" && out.estado !== "confirmada") {
      falla("«confirmada_por_psicologo» solo va con el estado «confirmada».");
    }
    if (out.estado === "confirmada" && out.confirmada_por_psicologo !== "si") {
      falla("El estado «confirmada» exige «confirmada_por_psicologo».");
    }
  });
}

export function validarConclusion(x) {
  return validar(x, (r, c) => {
    comunes(r, c, "cn_");
    c.fecha("fecha", true);
    c.texto("texto", MAX_LIBRE, true, true);
    c.opcion("alcance", ALCANCES_CONCLUSION);
    c.vinculo("origen", ["sesion_psicologo", "fase", "plan", "aplicacion_test", "modulo_curso"]);
    c.refId("plan_id", "p_");
    c.refId("fase_id", "f_");
    c.opcion("ingresada_por", INGRESADA_POR);
    c.opcion("estado", ESTADOS_CONCLUSION);
    c.refId("reemplaza_a", "cn_");
    if (c.out.reemplaza_a && c.out.reemplaza_a === c.out.id) c.falla("Una conclusión no puede reemplazarse a sí misma.");
  });
}

export function validarSeguimiento(x) {
  return validar(x, (r, c) => {
    comunes(r, c, "sg_");
    c.fecha("fecha", true);
    c.vinculo("objeto", ["tarea", "recomendacion", "conclusion", "sesion_psicologo", "fase", "plan"]);
    c.texto("observacion", MAX_LIBRE, true, true);
    c.texto("siguiente_paso", MAX_CORTO, false, false);
    c.fecha("fecha_proxima", false);
    c.opcion("estado", ESTADOS_SEGUIMIENTO);
  });
}

export function validarDocumento(x) {
  return validar(x, (r, c) => {
    const { out, falla } = c;
    comunes(r, c, "dc_");
    c.texto("titulo", MAX_CORTO, true, false);
    c.opcion("clase", CLASES_DOCUMENTO);
    // nombre_archivo saneado: sin rutas y sin caracteres de control.
    const nom = r.nombre_archivo;
    if (typeof nom !== "string") { falla("Falta «nombre_archivo»."); out.nombre_archivo = ""; }
    else {
      const base = nom.replace(RE_CTRL_LINEA, "").split(/[\\/]/).pop().trim().slice(0, MAX_CORTO).trimEnd();
      if (!base || base === "." || base === "..") falla("«nombre_archivo» no es un nombre de archivo válido.");
      out.nombre_archivo = base;
    }
    c.opcion("mime", MIME_PERMITIDOS);
    c.entero("bytes", 1, MAX_BYTES_DOCUMENTO, "");
    if (!out.bytes) falla("Falta «bytes» (de 1 a " + MAX_BYTES_DOCUMENTO + ").");
    if (typeof r.huella !== "string" || !RE_HUELLA.test(r.huella)) { falla("«huella» debe ser un SHA-256 en hexadecimal."); out.huella = ""; }
    else out.huella = r.huella.toLowerCase();
    c.refId("adjunto_id", "aj_", true);
    c.listaVinculos("vinculos", Object.keys(PREFIJOS), 20);
    c.fecha("fecha", true);
    c.texto("nota", MAX_CORTO, false, false);
  });
}

// ---------------------------------------------------------------- transiciones

const TRANSICIONES_CITA = {
  propuesta: ["confirmada", "cancelada"],
  confirmada: ["realizada", "reprogramada", "cancelada", "no_asistida"]
};

/** Transiciones válidas de una cita. Una cita realizada (o cerrada de otro modo) no cambia de estado. */
export function transicionCita(de, a) {
  if (typeof de !== "string" || typeof a !== "string" || !tieneProp(TRANSICIONES_CITA, de)) return false;
  return TRANSICIONES_CITA[de].includes(a);
}

// ---------------------------------------------------------------- desde la última sesión

function ultimaSesion(sesiones, h) {
  let mejor = null;
  for (const s of listaDe(sesiones)) {
    if (s.estado === "borrador") continue;
    if (!esFechaISO(s.fecha) || s.fecha > h) continue;
    if (mejor === null || cmp(cad(s.fecha) + cad(s.hora) + cad(s.creado), cad(mejor.fecha) + cad(mejor.hora) + cad(mejor.creado)) > 0) mejor = s;
  }
  return mejor;
}

/**
 * Ventana de «Para llevar»: desde la fecha de la última sesión con el psicólogo (registrada o confirmada),
 * o los últimos siete días si no hay. `dias` cuenta los dos extremos, así que sirve directo para `ultimos`.
 */
export function desdeUltimaSesion(sesionesPsicologo, hoyISO) {
  const h = hoyValido(hoyISO);
  const s = ultimaSesion(sesionesPsicologo, h);
  if (s === null) return { desde: sumarDias(h, -6), dias: 7 };
  return { desde: s.fecha, dias: diasEntre(s.fecha, h) + 1 };
}

// ---------------------------------------------------------------- seguimiento vigente

/** El seguimiento más reciente sobre un objeto (fecha, luego creado, luego id). null si no hay. */
export function seguimientoVigente(seguimientos, objeto) {
  if (!esObjeto(objeto) || typeof objeto.coleccion !== "string" || typeof objeto.id !== "string") return null;
  let mejor = null;
  for (const s of listaDe(seguimientos)) {
    const o = s.objeto;
    if (!esObjeto(o) || o.coleccion !== objeto.coleccion || o.id !== objeto.id) continue;
    if (mejor === null ||
        cmp(cad(s.fecha) + "|" + cad(s.creado) + "|" + cad(s.id), cad(mejor.fecha) + "|" + cad(mejor.creado) + "|" + cad(mejor.id)) > 0) {
      mejor = s;
    }
  }
  return mejor;
}

// ---------------------------------------------------------------- reglas de lectura compartidas

const TAREA_ABIERTA = ["propuesta", "aceptada", "en_curso"];

/** Tarea abierta cuya fecha acordada pasó, o que es para llevar a sesión o conversar. Sin color de alerta. */
function esParaConversar(t, h) {
  if (!TAREA_ABIERTA.includes(t.estado)) return false;
  if (t.tipo === "llevar_a_sesion" || t.tipo === "conversacion") return true;
  return esFechaISO(t.fecha_sugerida) && t.fecha_sugerida < h;
}

function citaFutura(c, h, hh) {
  if (c.estado !== "propuesta" && c.estado !== "confirmada") return false;
  if (!esFechaISO(c.fecha)) return false;
  return c.fecha + " " + (RE_HORA.test(cad(c.hora)) ? c.hora : "00:00") >= h + " " + hh;
}

function proximaCita(citas, h, hh) {
  const futuras = listaDe(citas).filter((c) => citaFutura(c, h, hh));
  futuras.sort((a, b) =>
    cmp(a.fecha + " " + (RE_HORA.test(cad(a.hora)) ? a.hora : "00:00"), b.fecha + " " + (RE_HORA.test(cad(b.hora)) ? b.hora : "00:00")) ||
    cmp(cad(a.id), cad(b.id)));
  return futuras.length ? futuras[0] : null;
}

const PALABRAS_TAREA = {
  propuesta: "tarea propuesta", aceptada: "tarea aceptada", en_curso: "tarea en curso", entregada: "tarea entregada",
  vista_por_psicologo: "tarea vista por {psicologo}", cerrada: "tarea cerrada", pospuesta: "tarea pospuesta",
  descartada: "tarea descartada"
};

const PALABRAS_RESPONSABLE = { persona: "tú", psicologo: "{psicologo}", ambos: "los dos" };

// ---------------------------------------------------------------- «Para llevar a tu psicólogo»

/**
 * Bloques en orden fijo (ESPECIFICACION_PROCESO_APP, 3.5). No ordena por importancia, no resume y no
 * interpreta. Los bloques sin líneas no salen. Las líneas de carga pesada son las de paraPsicologo, sin cambios.
 */
export function paraLlevar(datos, proceso, config, hoyISO) {
  const h = hoyValido(hoyISO);
  const cfg = normalizarConfig(config);
  const P = cfg.psicologo;
  const sesiones = coleccion(proceso, "sesion_psicologo");
  const { desde, dias } = desdeUltimaSesion(sesiones, h);
  const anterior = ultimaSesion(sesiones, h);
  const bloques = [];
  const poner = (seccion, lineas) => {
    const l = lineas.map(unaLinea).filter(Boolean);
    if (l.length) bloques.push({ seccion, lineas: l });
  };

  // 1. Temas de carga pesada y temas que se repiten, tal como los arma paraPsicologo.
  poner("Temas para llevar", paraPsicologo(datos, dias, h));

  // 2. Regla de pausa.
  const pausa = reglaPausa(datos, cfg, h);
  if (pausa.pausa) poner("Regla de pausa", pausa.textos);

  // 3. Tareas para conversar y entregas nuevas.
  const tareas = coleccion(proceso, "tarea");
  const porId = new Map(tareas.map((t) => [t.id, t]));
  const lineas3 = [];
  for (const t of ordenarPor(tareas.filter((x) => esParaConversar(x, h)), "fecha_sugerida", "id")) {
    lineas3.push("Para conversar con " + P + ": " + cad(t.titulo) +
      (esFechaISO(t.fecha_sugerida) ? " · fecha acordada: " + t.fecha_sugerida : "") +
      (cad(t.detalle).trim() ? " · " + cad(t.detalle) : ""));
  }
  for (const e of ordenarPor(coleccion(proceso, "entrega").filter((x) => esFechaISO(x.fecha) && x.fecha >= desde && x.fecha <= h), "fecha", "id")) {
    const t = porId.get(e.tarea_id);
    lineas3.push("Entrega " + e.fecha + (t && cad(t.titulo) ? " · " + cad(t.titulo) : "") + " · " + (cad(e.nota).trim() || "sin nota"));
  }
  poner("Para conversar y entregas nuevas", lineas3);

  // 4. Preguntas del curso marcadas para llevar.
  const modulos = new Map(coleccion(proceso, "modulo_curso").map((m) => [m.id, m]));
  const lineas4 = [];
  for (const a of ordenarPor(coleccion(proceso, "avance_curso"), "modificado", "id")) {
    if (a.llevar_a_sesion !== "si" || !cad(a.pregunta_para_sesion).trim()) continue;
    const marca = parteFecha(a.modificado) || parteFecha(a.creado);
    if (marca && marca < desde) continue;
    const m = modulos.get(a.modulo_id);
    lineas4.push((m && cad(m.titulo) ? cad(m.titulo) + ": " : "") + cad(a.pregunta_para_sesion));
  }
  poner("Preguntas del curso", lineas4);

  // 5. Recomendaciones sin responder o no aplicadas, con el motivo escrito.
  const lineas5 = [];
  for (const r of ordenarPor(coleccion(proceso, "recomendacion"), "fecha", "id")) {
    if (r.estado === "recibida" || r.estado === "leida") {
      lineas5.push(cad(r.texto) + " · sin responder");
    } else if (r.estado === "no_aplicada") {
      const marca = parteFecha(r.modificado) || cad(r.fecha);
      if (marca && marca < desde) continue;
      lineas5.push(cad(r.texto) + " · no se aplicó" + (cad(r.motivo_no_aplicada).trim() ? ": " + cad(r.motivo_no_aplicada) : ""));
    }
  }
  poner("Recomendaciones sin responder o no aplicadas", lineas5);

  // 6. Seguimientos abiertos (el más reciente de cada objeto, si sigue abierto).
  const segs = coleccion(proceso, "seguimiento");
  const objetos = new Map();
  for (const s of segs) {
    if (esObjeto(s.objeto)) objetos.set(cad(s.objeto.coleccion) + "/" + cad(s.objeto.id), s.objeto);
  }
  const abiertos = [];
  for (const o of objetos.values()) {
    const v = seguimientoVigente(segs, o);
    if (v && v.estado === "abierto") abiertos.push(v);
  }
  poner("Seguimientos abiertos", ordenarPor(abiertos, "fecha", "id").map((s) =>
    cad(s.observacion) + (cad(s.siguiente_paso).trim() ? " · siguiente paso: " + cad(s.siguiente_paso) : "") +
    (esFechaISO(s.fecha_proxima) ? " · fecha: " + s.fecha_proxima : "")));

  // 7. Acuerdos de la sesión anterior, con su estado en palabras.
  const lineas7 = [];
  if (anterior && Array.isArray(anterior.acuerdos)) {
    for (const a of anterior.acuerdos) {
      if (!esObjeto(a)) continue;
      const t = a.tarea_id ? porId.get(a.tarea_id) : null;
      const estado = t && tieneProp(PALABRAS_TAREA, t.estado) ? PALABRAS_TAREA[t.estado] : "sin tarea";
      const resp = tieneProp(PALABRAS_RESPONSABLE, a.responsable) ? PALABRAS_RESPONSABLE[a.responsable] : "sin definir";
      lineas7.push(conPsicologo(cad(a.texto) + " · responsable: " + resp + " · " + estado, P));
    }
  }
  poner("Acuerdos de la sesión anterior", lineas7);

  // 8. Aplicaciones de test respondidas: solo nombre y fecha.
  const instrumentos = new Map(coleccion(proceso, "instrumento").map((i) => [i.id, i]));
  const lineas8 = [];
  for (const a of ordenarPor(coleccion(proceso, "aplicacion_test"), "fecha_respuesta", "id")) {
    if (a.estado !== "respondida" && a.estado !== "entregada") continue;
    const f = esFechaISO(a.fecha_respuesta) ? a.fecha_respuesta : "";
    if (f && (f < desde || f > h)) continue;
    const ins = instrumentos.get(a.instrumento_id);
    lineas8.push((ins && cad(ins.nombre) ? cad(ins.nombre) : "Cuestionario") + (f ? " · " + f : ""));
  }
  poner("Tests respondidos", lineas8);

  // 9. Lo que la persona escribió en la preparación de la próxima cita.
  const proxima = proximaCita(coleccion(proceso, "cita"), h, "00:00");
  if (proxima && cad(proxima.preparacion).trim()) {
    poner("Lo que quiero llevar", cad(proxima.preparacion).split(/\r?\n/));
  }

  return bloques;
}

/** Texto plano para copiar, descargar o mostrar. Título con el nombre del psicólogo; una sección por bloque. */
export function textoParaLlevar(bloques, config) {
  const P = normalizarConfig(config).psicologo;
  const L = [conPsicologo(TEXTOS.titulo_lista_psicologo, P), ""];
  let hay = false;
  if (Array.isArray(bloques)) {
    for (const b of bloques) {
      if (!esObjeto(b) || !Array.isArray(b.lineas)) continue;
      const lineas = b.lineas.filter((l) => typeof l === "string").map(unaLinea).filter(Boolean);
      if (!lineas.length) continue;
      hay = true;
      L.push(unaLinea(b.seccion));
      for (const l of lineas) L.push("- " + l);
      L.push("");
    }
  }
  if (!hay) L.push("No hay nada marcado para llevar.");
  return L.join("\n").trimEnd();
}

// ---------------------------------------------------------------- Hoy

/** Qué hay hoy, sin juzgar el día. Con pausa activa no ofrece sesión profunda. Sin conteos ni frases de logro. */
export function vistaHoy(datos, proceso, config, ahora) {
  const d = ahora instanceof Date && !Number.isNaN(ahora.getTime()) ? ahora : new Date();
  const h = hoy(d);
  const hh = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  const pausa = reglaPausa(datos, normalizarConfig(config), h);
  const sinProfunda = (t) => !(pausa.pausa && t.tipo === "sesion_profunda");
  const copia = (x) => ({ ...x });

  const cita = proximaCita(coleccion(proceso, "cita"), h, hh);
  const tareas = coleccion(proceso, "tarea");
  return {
    proxima_cita: cita ? copia(cita) : null,
    tareas_hoy: ordenarPor(tareas.filter((t) =>
      (t.estado === "aceptada" || t.estado === "en_curso") && t.fecha_sugerida === h && sinProfunda(t)), "id").map(copia),
    para_conversar: ordenarPor(tareas.filter((t) => esParaConversar(t, h) && sinProfunda(t)), "fecha_sugerida", "id").map(copia),
    recomendaciones_sin_responder: ordenarPor(coleccion(proceso, "recomendacion").filter((r) =>
      r.estado === "recibida" || r.estado === "leida"), "fecha", "id").map(copia),
    pausa,
    ofrecer_sesion_profunda: !pausa.pausa
  };
}

// ---------------------------------------------------------------- línea de tiempo

const PALABRAS_CITA = {
  propuesta: "propuesta", confirmada: "confirmada", realizada: "realizada", reprogramada: "reprogramada",
  cancelada: "cancelada", no_asistida: "no asistida"
};
const PALABRAS_CLASE_DOC = {
  acuerdo_escrito: "acuerdo escrito", consentimiento: "consentimiento", material_psicologo: "material del psicólogo",
  entrega: "entrega", resultado_test: "resultado de test", otro: "otro"
};
const PALABRAS_ALCANCE = { sesion: "Conclusión de la sesión", fase: "Conclusión de la fase", plan: "Conclusión del plan" };

/**
 * Hitos en orden cronológico ascendente: una sola línea. Ningún hito lleva nivel ni número en el título.
 * Los registros de práctica solo salen con conPractica y `datos`; los de carga pesada dicen «Tema para llevar».
 * opciones.fase_id deja solo lo que se puede ubicar en esa fase.
 */
export function lineaDeTiempo(proceso, opciones) {
  const op = esObjeto(opciones) ? opciones : {};
  const faseId = typeof op.fase_id === "string" && op.fase_id ? op.fase_id : "";
  const hitos = [];
  const hito = (fecha, hora, clase, titulo, col, id, fase) => {
    if (!esFechaISO(fecha)) return;
    if (faseId && fase !== faseId) return;
    hitos.push({ fecha, hora: RE_HORA.test(cad(hora)) ? hora : "", clase, titulo, vinculo: { coleccion: col, id: cad(id) } });
  };

  const citas = coleccion(proceso, "cita");
  const sesiones = coleccion(proceso, "sesion_psicologo");
  const tareas = coleccion(proceso, "tarea");
  const citaPorId = new Map(citas.map((c) => [c.id, c]));
  const sesionPorId = new Map(sesiones.map((s) => [s.id, s]));
  const tareaPorId = new Map(tareas.map((t) => [t.id, t]));
  const faseDe = (cita_id, sesion_id) => {
    const s = sesionPorId.get(sesion_id);
    if (s && s.fase_id) return s.fase_id;
    const c = citaPorId.get(cita_id);
    return c && c.fase_id ? c.fase_id : "";
  };

  for (const p of coleccion(proceso, "plan")) {
    hito(p.fecha_inicio, "", "ingreso", "Inicio del plan", "plan", p.id, "");
    hito(p.fecha_cierre, "", "cierre_plan", "Cierre del plan", "plan", p.id, "");
  }
  for (const f of coleccion(proceso, "fase")) {
    hito(f.fecha_cierre, "", "cierre_fase", "Cierre de fase", "fase", f.id, f.id);
  }
  for (const c of citas) {
    hito(c.fecha, c.hora, "cita", "Cita " + (PALABRAS_CITA[c.estado] || "sin estado"), "cita", c.id, cad(c.fase_id));
  }
  for (const s of sesiones) {
    hito(s.fecha, s.hora, "sesion_psicologo", "Sesión con el psicólogo", "sesion_psicologo", s.id, cad(s.fase_id));
  }
  for (const k of coleccion(proceso, "conclusion")) {
    hito(k.fecha, "", "conclusion", (PALABRAS_ALCANCE[k.alcance] || "Conclusión") + (k.estado === "reemplazada" ? " (reemplazada)" : ""),
      "conclusion", k.id, cad(k.fase_id));
  }
  for (const r of coleccion(proceso, "recomendacion")) {
    hito(r.fecha, "", "recomendacion", "Recomendación del psicólogo", "recomendacion", r.id, faseDe("", r.sesion_id));
  }
  for (const e of coleccion(proceso, "entrega")) {
    const t = tareaPorId.get(e.tarea_id);
    hito(e.fecha, "", "entrega", "Entrega", "entrega", e.id, t ? cad(t.fase_id) : "");
  }
  for (const a of coleccion(proceso, "aplicacion_test")) {
    const asignada = a.estado === "asignada" || a.estado === "aceptada";
    const titulo = a.estado === "anulada" ? "Test anulado" : a.estado === "con_resultado" ? "Test con resultado" : asignada ? "Test asignado" : "Test respondido";
    const fecha = asignada ? a.fecha_asignada : (esFechaISO(a.fecha_respuesta) ? a.fecha_respuesta : a.fecha_asignada);
    hito(esFechaISO(fecha) ? fecha : parteFecha(a.creado), "", "aplicacion_test", titulo, "aplicacion_test", a.id, faseDe(a.cita_id, a.sesion_id));
  }
  for (const d of coleccion(proceso, "documento")) {
    const vf = Array.isArray(d.vinculos) ? d.vinculos.find((v) => esObjeto(v) && v.coleccion === "fase") : null;
    hito(d.fecha, "", "documento", "Documento (" + (PALABRAS_CLASE_DOC[d.clase] || "otro") + ")", "documento", d.id, vf ? cad(vf.id) : "");
  }

  if (op.conPractica === true && esObjeto(op.datos)) {
    let desdeF = "", hastaF = "9999-12-31";
    if (faseId) {
      const f = coleccion(proceso, "fase").find((x) => x.id === faseId);
      if (!f || !esFechaISO(f.fecha_inicio)) return ordenarHitos(hitos);
      desdeF = f.fecha_inicio;
      if (esFechaISO(f.fecha_cierre)) hastaF = f.fecha_cierre;
    }
    const marca = (arr, titulo, col, pesada) => {
      for (const x of listaDe(arr)) {
        if (!esFechaISO(x.fecha)) continue;
        if (faseId && (x.fecha < desdeF || x.fecha > hastaF)) continue;
        hitos.push({
          fecha: x.fecha, hora: "", clase: "practica", titulo: pesada(x) ? "Tema para llevar" : titulo,
          vinculo: { coleccion: col, id: cad(x.id) }
        });
      }
    };
    marca(op.datos.diario, "Registro en el diario", "diario", (x) => esCargaPesada(x.nivel));
    marca(op.datos.sesiones, "Sesión profunda", "sesiones", (x) => esCargaPesada(x.nivel_inicial));
    marca(op.datos.sesion_corta, "Sesión corta", "sesion_corta", (x) => esCargaPesada(x.nivel) || esCargaPesada(x.nivel_aparecio));
    marca(op.datos.estudio, "Estudio", "estudio", () => false);
    marca(op.datos.bienestar, "Sueño y ánimo", "bienestar", () => false);
  }
  return ordenarHitos(hitos);
}

function ordenarHitos(hitos) {
  return hitos.sort((a, b) =>
    cmp(a.fecha, b.fecha) || cmp(a.hora, b.hora) || cmp(a.clase, b.clase) ||
    cmp(a.vinculo.coleccion + "/" + a.vinculo.id, b.vinculo.coleccion + "/" + b.vinculo.id));
}

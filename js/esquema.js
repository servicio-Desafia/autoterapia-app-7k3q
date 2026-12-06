// esquema.js — lista única de colecciones, prefijos y validador general (propietario: NUCLEO).
// Importa datos.js, logica.js y los validadores de plan.js, proceso.js, instrumentos.js y curso.js.
// No toca DOM, almacén, red ni reloj al cargar. Todo se resuelve dentro de funciones.
// Las colecciones sin módulo propio (bitacora, pares, conflicto, sistema) se validan aquí.

import {
  COLECCIONES, ROLES, AUTORES, CLASES_APARATO, MOTIVOS_CONFLICTO, ORIGENES_CONFLICTO
} from "./datos.js";
import { validarRegistro } from "./logica.js";
import {
  validarPlan, validarFase, validarTarea, validarRecomendacion, validarEntrega, validarPermiso
} from "./plan.js";
import {
  validarCita, validarSesionPsicologo, validarConclusion, validarSeguimiento, validarDocumento
} from "./proceso.js";
import { validarInstrumento, validarAplicacion } from "./instrumentos.js";
import { validarModulo, validarAvance } from "./curso.js";
import { validarMedicion } from "./practica-banda.js";

export const VERSION_DATOS = 2;

/** Las seis colecciones de la versión 1 (la lista vive en datos.js). */
export const COLECCIONES_V1 = Object.freeze([...COLECCIONES]);

/** Colecciones del proceso (especificación de proceso, 2.2), sin «sistema». */
export const COLECCIONES_PROCESO = Object.freeze([
  "plan", "fase", "tarea", "recomendacion", "entrega", "permiso", "pares", "bitacora",
  "cita", "sesion_psicologo", "conclusion", "seguimiento", "documento",
  "modulo_curso", "avance_curso", "instrumento", "aplicacion_test", "medicion", "conflicto"
]);

export const COLECCIONES_TODAS = Object.freeze([...COLECCIONES_V1, ...COLECCIONES_PROCESO, "sistema"]);

/** Prefijo de id por colección. «ajustes» y «sistema» llevan id fijo y por eso prefijo vacío. */
export const PREFIJOS = Object.freeze({
  diario: "d_", estudio: "e_", sesiones: "s_", sesion_corta: "c_", bienestar: "b_", ajustes: "",
  plan: "p_", fase: "f_", tarea: "t_", recomendacion: "r_", entrega: "g_", permiso: "k_", pares: "x_",
  bitacora: "h_", cita: "ci_", sesion_psicologo: "sp_", conclusion: "cn_", seguimiento: "sg_",
  documento: "dc_", modulo_curso: "mc_", avance_curso: "av_", instrumento: "in_", aplicacion_test: "ap_",
  conflicto: "cf_", medicion: "me_", sistema: ""
});

/** Colecciones cuyo cambio va a la bitácora (tabla de 2.2, columna «Va a la bitácora»). */
export const CON_BITACORA = Object.freeze([
  "plan", "fase", "tarea", "recomendacion", "entrega", "permiso", "pares", "cita", "sesion_psicologo",
  "conclusion", "seguimiento", "documento", "modulo_curso", "instrumento", "aplicacion_test", "medicion"
]);

export const SOLO_AGREGAR = Object.freeze(["bitacora"]);

// ---------------------------------------------------------------- utilidades internas

const CLAVES_PROHIBIDAS = ["__proto__", "constructor", "prototype"];
const RE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const RE_HEX64 = /^[0-9a-f]{64}$/;
const RE_APARATO = /^a_[A-Za-z0-9_-]{1,64}$/;
const RE_CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
const MAX_CORTO = 200;
const MAX_JSON = 200000;

const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const tieneProp = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const malo = (errores) => ({ ok: false, errores, registro: null });

function tieneClaveProhibida(valor, profundidad = 0) {
  if (profundidad > 12 || valor === null || typeof valor !== "object") return false;
  if (Object.getOwnPropertyNames(valor).some((k) => CLAVES_PROHIBIDAS.includes(k))) return true;
  return Object.values(valor).some((v) => tieneClaveProhibida(v, profundidad + 1));
}

function esISO(s) {
  return typeof s === "string" && s.length <= 40 && RE_ISO.test(s) && !Number.isNaN(Date.parse(s));
}

function esEnteroNoNeg(v) {
  return (typeof v === "number" && Number.isInteger(v) && v >= 0) || (typeof v === "string" && /^\d{1,9}$/.test(v));
}

/** Copia profunda por JSON; devuelve null si no se puede o si pesa demasiado. */
function copiaJSON(valor) {
  try {
    const texto = JSON.stringify(valor);
    if (typeof texto !== "string" || texto.length > MAX_JSON) return null;
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

function crearCtx(registro) {
  const errores = [];
  const out = {};
  const falla = (m) => errores.push(m);
  const leer = (k) => (tieneProp(registro, k) ? registro[k] : undefined);
  return {
    errores, out, falla, leer,
    texto(k, max, obligatorio) {
      const v = leer(k);
      const t = typeof v === "string" ? v.replace(RE_CONTROL, " ").trim() : "";
      if (v !== undefined && typeof v !== "string") { falla("«" + k + "» debe ser texto."); out[k] = ""; return; }
      if (obligatorio && !t) { falla("«" + k + "» es obligatorio."); out[k] = ""; return; }
      if (Array.from(t).length > max) { falla("«" + k + "» pasa de " + max + " caracteres."); out[k] = ""; return; }
      out[k] = t;
    },
    enumerado(k, lista, obligatorio, defecto = "") {
      const v = leer(k);
      if (v === undefined || v === "") {
        if (obligatorio) falla("«" + k + "» es obligatorio.");
        out[k] = defecto;
        return;
      }
      if (typeof v !== "string" || !lista.includes(v)) { falla("«" + k + "» no es un valor permitido."); out[k] = defecto; return; }
      out[k] = v;
    },
    iso(k, obligatorio) {
      const v = leer(k);
      if (v === undefined || v === "") {
        if (obligatorio) falla("«" + k + "» es obligatorio.");
        out[k] = "";
        return;
      }
      if (!esISO(v)) { falla("«" + k + "» debe ser fecha y hora ISO."); out[k] = ""; return; }
      out[k] = v;
    },
    hex64(k) {
      const v = leer(k);
      if (typeof v !== "string" || !RE_HEX64.test(v)) { falla("«" + k + "» debe ser una huella de 64 caracteres hexadecimales."); out[k] = ""; return; }
      out[k] = v;
    },
    id(prefijo) {
      const v = leer("id");
      if (typeof v !== "string" || v.length < 1 || v.length > 80 || (prefijo && !v.startsWith(prefijo))) {
        falla("El id debe ser una cadena de 1 a 80 caracteres" + (prefijo ? " que empiece por «" + prefijo + "»." : "."));
        out.id = "";
        return;
      }
      out.id = v;
    }
  };
}

// ---------------------------------------------------------------- validadores propios (sin módulo dedicado)

/** Entrada de la bitácora de trazabilidad (plan conjunto 2.5; proceso 2.9). */
function validarEntradaBitacora(registro) {
  const c = crearCtx(registro);
  c.id("h_");
  const secuencia = c.leer("secuencia");
  if (!esEnteroNoNeg(secuencia)) { c.falla("«secuencia» debe ser un entero desde 0."); c.out.secuencia = 0; } else c.out.secuencia = secuencia;
  c.iso("cuando", true);
  c.enumerado("quien", AUTORES, true);
  const aparato = c.leer("aparato");
  if (typeof aparato !== "string" || !RE_APARATO.test(aparato)) { c.falla("«aparato» debe ser un identificador de aparato."); c.out.aparato = ""; } else c.out.aparato = aparato;
  c.texto("accion", 60, true);
  const objeto = c.leer("objeto");
  if (!esObjeto(objeto) || typeof objeto.coleccion !== "string" || !COLECCIONES_TODAS.includes(objeto.coleccion) ||
      typeof objeto.id !== "string" || objeto.id.length < 1 || objeto.id.length > 80) {
    c.falla("«objeto» debe traer una colección conocida y un id.");
    c.out.objeto = { coleccion: "", id: "" };
  } else c.out.objeto = { coleccion: objeto.coleccion, id: objeto.id };
  const version = c.leer("version_objeto");
  if (!esEnteroNoNeg(version)) { c.falla("«version_objeto» debe ser un entero desde 0."); c.out.version_objeto = 0; } else c.out.version_objeto = version;
  c.hex64("huella_objeto");
  c.hex64("huella_previa");
  c.hex64("huella");
  // El id fija el aparato y la secuencia: h_<aparato>_<ocho dígitos>.
  if (!c.errores.length) {
    const esperado = "h_" + c.out.aparato + "_" + String(Number(c.out.secuencia)).padStart(8, "0");
    if (c.out.id !== esperado) c.falla("El id de la entrada debe ser «" + esperado + "».");
  }
  return c;
}

/** Par (la otra persona de la cadena de confianza). */
function validarPar(registro) {
  const c = crearCtx(registro);
  c.id("x_");
  c.iso("creado", false);
  c.iso("modificado", false);
  const version = c.leer("version");
  if (version !== undefined) { if (!esEnteroNoNeg(version)) c.falla("«version» debe ser un entero."); else c.out.version = version; }
  c.enumerado("rol", ROLES, true);
  c.texto("alias", MAX_CORTO, true);
  const aparato = c.leer("aparato");
  if (typeof aparato !== "string" || !RE_APARATO.test(aparato)) { c.falla("«aparato» debe ser un identificador de aparato."); c.out.aparato = ""; } else c.out.aparato = aparato;
  const clave = c.leer("clave_publica");
  if (typeof clave === "string" && clave.length >= 1 && clave.length <= 2000) c.out.clave_publica = clave;
  else if (esObjeto(clave) && !tieneClaveProhibida(clave)) {
    const copia = copiaJSON(clave);
    if (copia && JSON.stringify(copia).length <= 2000) c.out.clave_publica = copia;
    else { c.falla("«clave_publica» es demasiado grande."); c.out.clave_publica = ""; }
  } else { c.falla("«clave_publica» debe ser una clave pública."); c.out.clave_publica = ""; }
  c.hex64("huella");
  const conf = c.leer("confirmada_en_persona");
  c.out.confirmada_en_persona = conf === true || conf === "si" ? "si" : "";
  if (conf !== undefined && conf !== true && conf !== false && conf !== "si" && conf !== "") c.falla("«confirmada_en_persona» debe ser «si» o vacío.");
  return c;
}

/** Copia del registro que perdió al fusionar dos aparatos. */
function validarConflicto(registro) {
  const c = crearCtx(registro);
  c.id("cf_");
  c.iso("creado", true);
  const col = c.leer("coleccion");
  if (typeof col !== "string" || !COLECCIONES_TODAS.includes(col) || ["bitacora", "sistema", "conflicto"].includes(col)) {
    c.falla("«coleccion» debe ser una colección que se pueda fusionar.");
    c.out.coleccion = "";
  } else c.out.coleccion = col;
  const reg = c.leer("registro");
  const copia = esObjeto(reg) && !tieneClaveProhibida(reg) ? copiaJSON(reg) : null;
  if (!copia || !esObjeto(copia)) { c.falla("«registro» debe ser la copia de un registro."); c.out.registro = {}; } else c.out.registro = copia;
  c.enumerado("motivo", MOTIVOS_CONFLICTO, true);
  c.enumerado("origen", ORIGENES_CONFLICTO, true);
  return c;
}

const CLAVES_RESPALDO_PREVIO = ["creado", "respaldo", "formato", "version", "exportado", "aparato", "colecciones", "ultima_huella_bitacora"];

/** Documentos fijos de la colección «sistema»: esquema, aparato y respaldo_premigracion. */
function validarSistema(registro) {
  const c = crearCtx(registro);
  const id = c.leer("id");
  if (id === "esquema") {
    c.out.id = "esquema";
    const v = c.leer("version_datos");
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 99) { c.falla("«version_datos» debe ser un entero de 1 a 99."); c.out.version_datos = 0; } else c.out.version_datos = v;
    const lista = c.leer("migraciones");
    const salida = [];
    if (lista !== undefined && (!Array.isArray(lista) || lista.length > 50)) c.falla("«migraciones» debe ser una lista de hasta 50.");
    else for (const m of lista || []) {
      const entero = (x) => typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 99;
      if (!esObjeto(m) || !entero(m.de) || !entero(m.a) || !esISO(m.cuando) || typeof m.resultado !== "string" || m.resultado.length > 40 || (m.conteos !== undefined && !esObjeto(m.conteos))) {
        c.falla("Una migración registrada no tiene la forma correcta.");
        continue;
      }
      const conteos = {};
      for (const [k, n] of Object.entries(m.conteos || {})) {
        if (CLAVES_PROHIBIDAS.includes(k) || !COLECCIONES_TODAS.includes(k) || !Number.isInteger(n) || n < 0) { c.falla("Los conteos de la migración no son válidos."); continue; }
        conteos[k] = n;
      }
      salida.push({ de: m.de, a: m.a, cuando: m.cuando, resultado: m.resultado, conteos });
    }
    c.out.migraciones = salida;
  } else if (id === "aparato") {
    c.out.id = "aparato";
    const a = c.leer("aparato_id");
    if (typeof a !== "string" || !RE_APARATO.test(a)) { c.falla("«aparato_id» debe ser un identificador de aparato."); c.out.aparato_id = ""; } else c.out.aparato_id = a;
    c.enumerado("rol", ROLES, true);
    c.enumerado("clase", CLASES_APARATO, true);
    c.iso("creado", true);
  } else if (id === "respaldo_premigracion") {
    c.out.id = "respaldo_premigracion";
    for (const k of CLAVES_RESPALDO_PREVIO) {
      if (!tieneProp(registro, k)) continue;
      const v = registro[k];
      if (typeof v === "object" && v !== null) {
        const copia = tieneClaveProhibida(v) ? null : copiaJSON(v);
        if (copia === null) c.falla("«" + k + "» no es válido.");
        else c.out[k] = copia;
      } else if (typeof v === "string" || typeof v === "number") c.out[k] = v;
      else c.falla("«" + k + "» no es válido.");
    }
  } else {
    c.falla("En «sistema» solo existen los documentos «esquema», «aparato» y «respaldo_premigracion».");
  }
  return c;
}

// ---------------------------------------------------------------- reparto

const PROPIOS = {
  bitacora: validarEntradaBitacora,
  pares: validarPar,
  conflicto: validarConflicto,
  sistema: validarSistema
};

const DE_MODULOS = {
  plan: validarPlan, fase: validarFase, tarea: validarTarea, recomendacion: validarRecomendacion,
  entrega: validarEntrega, permiso: validarPermiso,
  cita: validarCita, sesion_psicologo: validarSesionPsicologo, conclusion: validarConclusion,
  seguimiento: validarSeguimiento, documento: validarDocumento,
  instrumento: validarInstrumento, aplicacion_test: validarAplicacion, medicion: validarMedicion,
  modulo_curso: validarModulo, avance_curso: validarAvance
};

/**
 * Valida un registro de cualquier colección. Devuelve { ok, errores, registro }, con registro null si no es válido.
 * Colecciones de la versión 1: validarRegistro. plan, fase, tarea, recomendacion, entrega y permiso: plan.js.
 * El resto, en su módulo; bitacora, pares, conflicto y sistema, aquí. Colección desconocida: ok false.
 */
export function validarCualquiera(coleccion, registro) {
  if (typeof coleccion !== "string" || !COLECCIONES_TODAS.includes(coleccion)) return malo(["Colección desconocida."]);
  if (!esObjeto(registro)) return malo(["El registro debe ser un objeto."]);
  if (Object.getOwnPropertyNames(registro).some((k) => CLAVES_PROHIBIDAS.includes(k))) return malo(["El registro trae una clave no permitida."]);
  if (registro.simulado === true) return malo(["Un registro simulado no se guarda en el almacén real."]);
  let r;
  try {
    if (COLECCIONES_V1.includes(coleccion)) r = validarRegistro(coleccion, registro);
    else if (tieneProp(DE_MODULOS, coleccion)) r = DE_MODULOS[coleccion](registro);
    else {
      const c = PROPIOS[coleccion](registro);
      r = c.errores.length ? malo(c.errores) : { ok: true, errores: [], registro: c.out };
    }
  } catch {
    return malo(["No se pudo validar el registro."]);
  }
  if (!esObjeto(r) || typeof r.ok !== "boolean") return malo(["El validador devolvió una respuesta inválida."]);
  if (!r.ok) return malo(Array.isArray(r.errores) && r.errores.length ? r.errores.map(String) : ["Registro inválido."]);
  if (!esObjeto(r.registro)) return malo(["El validador no devolvió el registro."]);
  const prefijo = PREFIJOS[coleccion];
  if (prefijo && typeof r.registro.id === "string" && !r.registro.id.startsWith(prefijo)) {
    return malo(["El id debe empezar por «" + prefijo + "»."]);
  }
  return { ok: true, errores: [], registro: r.registro };
}

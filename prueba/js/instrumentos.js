// Instrumentos y aplicaciones de test (colecciones `instrumento` e `aplicacion_test`).
//
// La aplicación guarda lo que el psicólogo carga y lo que la persona responde.
// No suma, no cuenta respuestas, no las ordena, no las convierte en números,
// no las colorea, no las grafica y no las compara. No trae instrumentos de fábrica.
// El único número que sale de aquí es el que el psicólogo escribió en `valor_psicologo`.
//
// Sin efectos al importar: no toca document, window, navigator ni indexedDB.

import { conPsicologo } from "./datos.js";

// ---------------------------------------------------------------- enumeraciones

export const LICENCIAS = Object.freeze(["dominio_publico", "libre_con_condiciones", "requiere_licencia", "por_verificar"]);
export const ESTADOS_APLICACION = Object.freeze(["asignada", "aceptada", "respondida", "entregada", "con_resultado", "anulada"]);
export const MODOS_APLICACION = Object.freeze(["en_consulta", "en_casa"]);

const AUTORES = Object.freeze(["persona", "psicologo", "sistema"]);
const INGRESADO_POR = Object.freeze(["psicologo", "persona_en_sesion"]);

// ---------------------------------------------------------------- límites

const MAX_ID = 80;
const MAX_CORTO = 200;
const MAX_LIBRE = 4000;
const MAX_REFERENCIA = 300;
const MAX_ITEMS = 120;
const MAX_CLAVE = 20;
const MAX_TEXTO_ITEM = 500;
const MAX_OPCIONES = 10;
const MAX_OPCION = 120;
const MAX_RESPUESTA = 500;
const MAX_VALOR = 40;

const PREFIJO_INSTRUMENTO = "in_";
const PREFIJO_APLICACION = "ap_";

const CLAVES_PROHIBIDAS = ["__proto__", "constructor", "prototype"];
const CLAVES_ITEM = ["clave", "texto", "opciones"];

const ROTULO_RESULTADO = "Resultado anotado por {psicologo}. La aplicación no lo calculó y no lo interpreta.";

// ---------------------------------------------------------------- utilidades

const RE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const RE_CTRL_CORTO = /[\u0000-\u001f\u007f]/g;
const RE_CTRL_LIBRE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const tieneProp = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const tieneClaveProhibida = (o) => Object.getOwnPropertyNames(o).some((k) => CLAVES_PROHIBIDAS.includes(k));
const enLista = (lista, v) => typeof v === "string" && lista.includes(v);

function esFecha(s) {
  if (typeof s !== "string" || !RE_FECHA.test(s)) return false;
  const t = Date.parse(s + "T00:00:00.000Z");
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

function esMomentoISO(s) {
  return typeof s === "string" && s.length <= 40 && RE_ISO.test(s) && !Number.isNaN(Date.parse(s));
}

/** Contexto de validación de un registro: acumula errores y arma el registro limpio. */
function contexto(r) {
  const errores = [];
  const out = {};
  const falla = (m) => { errores.push(m); };

  /** Texto: quita controles, recorta y rechaza lo que pasa del máximo (no corta contenido clínico). */
  const texto = (origen, clave, max, { obligatorio = false, libre = false } = {}) => {
    const v = origen[clave];
    let t = "";
    if (v !== null && v !== undefined) {
      if (typeof v !== "string") { falla("«" + clave + "» debe ser texto."); return ""; }
      t = v.replace(libre ? RE_CTRL_LIBRE : RE_CTRL_CORTO, "").trim();
      if (t.length > max) { falla("«" + clave + "» admite como máximo " + max + " caracteres."); return ""; }
    }
    if (obligatorio && !t) falla("Falta «" + clave + "».");
    return t;
  };

  const opcion = (clave, permitidos, { vacio = false, defecto = "" } = {}) => {
    const v = r[clave];
    const t = typeof v === "string" ? v.trim() : v;
    if (t === undefined || t === null || t === "") {
      if (!vacio) falla("Falta «" + clave + "».");
      return defecto;
    }
    if (!enLista(permitidos, t)) { falla("«" + clave + "» no es válido."); return defecto; }
    return t;
  };

  const bandera = (clave) => {
    const v = r[clave];
    const t = typeof v === "string" ? v.trim() : v;
    if (t === undefined || t === null || t === "") return "";
    if (t !== "si") { falla("«" + clave + "» debe ser «si» o quedar vacío."); return ""; }
    return "si";
  };

  const identificador = (clave, prefijo, { vacio = false } = {}) => {
    const v = r[clave];
    if (v === undefined || v === null || v === "") {
      if (!vacio) falla("Falta «" + clave + "».");
      return "";
    }
    if (typeof v !== "string" || v.length < 1 || v.length > MAX_ID || !v.startsWith(prefijo)) {
      falla("«" + clave + "» debe ser una cadena de 1 a " + MAX_ID + " caracteres que empiece por " + prefijo + ".");
      return "";
    }
    return v;
  };

  const fecha = (clave) => {
    const v = r[clave];
    if (v === undefined || v === null || v === "") return "";
    if (!esFecha(v)) { falla("«" + clave + "» debe ser AAAA-MM-DD y existir en el calendario."); return ""; }
    return v;
  };

  return { errores, out, falla, texto, opcion, bandera, identificador, fecha };
}

/** Campos comunes: id, creado y aparato. Devuelve el `creado` válido o "". */
function comunes(r, ctx, prefijo) {
  const { out, falla } = ctx;
  out.id = ctx.identificador("id", prefijo);
  if (!esMomentoISO(r.creado)) { falla("«creado» debe ser una fecha y hora ISO 8601."); out.creado = ""; }
  else out.creado = r.creado;
  out.autor = ctx.opcion("autor", AUTORES);
  out.aparato = ctx.texto(r, "aparato", MAX_CORTO);
}

// ---------------------------------------------------------------- reglas de contenido

// Una opción es un rótulo. No puede llevar un número pegado (valor, posición o clave de calificación).
const RE_NUM = "[-+]?\\d+(?:[.,]\\d+)?";
const RE_OPCION_NUMERICA = [
  new RegExp("^\\s*" + RE_NUM + "\\s*$"),                                  // solo un número
  new RegExp("^\\s*" + RE_NUM + "\\s*(?:[=:.)\\u2013\\u2014-])\\s"),         // «1 = Nunca», «2. A veces», «3) Casi siempre»
  new RegExp("^\\s*" + RE_NUM + "\\s*[=:)]\\S"),                           // «1=Nunca»
  new RegExp("[=:]\\s*" + RE_NUM + "\\s*$"),                               // «Nunca = 0»
  new RegExp("\\(\\s*" + RE_NUM + "\\s*(?:pts?\\.?|puntos?)?\\s*\\)\\s*$", "i"), // «Nunca (0)»
  new RegExp("\\s" + RE_NUM + "\\s*(?:pts?\\.?|puntos?)\\s*$", "i")          // «Nunca 0 puntos»
];

function opcionConNumeroAdjunto(texto) {
  return RE_OPCION_NUMERICA.some((re) => re.test(texto));
}

// Ítems que preguntan por hacerse daño: obligan a marcar `pregunta_sensible`.
const RE_DANO = /(hacer(?:me|te|se)\s+(?:dano|mal)|suicid|quitar(?:me|te|se)\s+la\s+vida|acabar\s+con\s+(?:mi|tu|su)\s+vida|mejor\s+muert[oa]|lastimar(?:me|te|se)|autolesi|autoagred)/;

function textoSinTildes(t) {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function preguntaPorHacerseDano(texto) {
  return RE_DANO.test(textoSinTildes(texto));
}

function validarItem(it, i, claves, ctx) {
  const donde = "items[" + i + "]";
  const { falla } = ctx;
  if (!esObjeto(it)) { falla(donde + " debe ser un objeto."); return null; }
  if (tieneClaveProhibida(it)) { falla(donde + " trae una clave no permitida."); return null; }
  let bien = true;

  // Un ítem lleva solo clave, texto y opciones. Cualquier número agregado se rechaza.
  for (const k of Object.getOwnPropertyNames(it)) {
    if (CLAVES_ITEM.includes(k)) continue;
    const v = it[k];
    const numerico = typeof v === "number" || (Array.isArray(v) && v.some((e) => typeof e === "number" || esObjeto(e)));
    if (numerico) { falla(donde + " trae un valor numérico agregado. La aplicación no guarda claves de calificación."); bien = false; }
  }

  let clave = "";
  if (typeof it.clave !== "string" || !it.clave.trim()) { falla(donde + ": falta la clave."); bien = false; }
  else {
    clave = it.clave.replace(RE_CTRL_CORTO, "").trim();
    if (clave.length > MAX_CLAVE) { falla(donde + ": la clave admite como máximo " + MAX_CLAVE + " caracteres."); bien = false; }
    else if (claves.has(clave)) { falla(donde + ": la clave «" + clave + "» está repetida."); bien = false; }
    else claves.add(clave);
  }

  let texto = "";
  if (typeof it.texto !== "string" || !it.texto.replace(RE_CTRL_LIBRE, "").trim()) { falla(donde + ": falta el texto."); bien = false; }
  else {
    texto = it.texto.replace(RE_CTRL_LIBRE, "").trim();
    if (texto.length > MAX_TEXTO_ITEM) { falla(donde + ": el texto admite como máximo " + MAX_TEXTO_ITEM + " caracteres."); bien = false; }
  }

  const opciones = [];
  const o = it.opciones;
  if (o !== undefined && o !== null) {
    if (!Array.isArray(o)) { falla(donde + ": «opciones» debe ser una lista."); bien = false; }
    else if (o.length > MAX_OPCIONES) { falla(donde + ": admite como máximo " + MAX_OPCIONES + " opciones."); bien = false; }
    else {
      o.forEach((op, j) => {
        const dop = donde + ".opciones[" + j + "]";
        if (typeof op !== "string") { falla(dop + " debe ser un rótulo de texto, sin valor numérico adjunto."); bien = false; return; }
        const t = op.replace(RE_CTRL_CORTO, "").trim();
        if (!t) { falla(dop + " no puede quedar vacía."); bien = false; return; }
        if (t.length > MAX_OPCION) { falla(dop + " admite como máximo " + MAX_OPCION + " caracteres."); bien = false; return; }
        if (opcionConNumeroAdjunto(t)) { falla(dop + " lleva un número adjunto. Las opciones son solo rótulos."); bien = false; return; }
        opciones.push(t);
      });
    }
  }

  if (texto && preguntaPorHacerseDano(texto)) ctx.sensibleDetectado = true;
  return bien ? { clave, texto, opciones } : null;
}

// ---------------------------------------------------------------- instrumento

/** Valida y sanea un instrumento. Devuelve { ok, errores, registro } con registro null si no es válido. */
export function validarInstrumento(x) {
  const malo = (errores) => ({ ok: false, errores, registro: null });
  if (!esObjeto(x)) return malo(["El instrumento debe ser un objeto."]);
  if (tieneClaveProhibida(x)) return malo(["El instrumento trae una clave no permitida."]);

  const ctx = contexto(x);
  const { out, falla } = ctx;
  comunes(x, ctx, PREFIJO_INSTRUMENTO);

  out.nombre = ctx.texto(x, "nombre", MAX_CORTO, { obligatorio: true });
  out.sigla = ctx.texto(x, "sigla", MAX_CORTO);
  out.edicion = ctx.texto(x, "edicion", MAX_CORTO);
  out.referencia = ctx.texto(x, "referencia", MAX_REFERENCIA);
  out.licencia = ctx.opcion("licencia", LICENCIAS, { vacio: true, defecto: "por_verificar" });
  out.licencia_nota = ctx.texto(x, "licencia_nota", MAX_CORTO);
  out.solo_ficha = ctx.bandera("solo_ficha");
  out.instrucciones = ctx.texto(x, "instrucciones", MAX_LIBRE, { libre: true });
  out.permite_en_casa = ctx.bandera("permite_en_casa");
  out.pregunta_sensible = ctx.bandera("pregunta_sensible");

  // Ítems.
  out.items = [];
  let hayItems = false;
  const crudos = x.items;
  if (crudos !== undefined && crudos !== null) {
    if (!Array.isArray(crudos)) falla("«items» debe ser una lista.");
    else if (crudos.length > MAX_ITEMS) falla("«items» admite como máximo " + MAX_ITEMS + " elementos.");
    else {
      hayItems = crudos.length > 0;
      const claves = new Set();
      crudos.forEach((it, i) => {
        const v = validarItem(it, i, claves, ctx);
        if (v) out.items.push(v);
      });
    }
  }

  // Un instrumento sin ítems es una ficha. Con ítems, no.
  if (out.solo_ficha === "si" && hayItems) falla("Una ficha sin ítems no puede traer ítems.");
  if (out.solo_ficha !== "si" && !hayItems) falla("Un instrumento sin ítems se guarda como ficha («solo_ficha»).");

  // Derechos: con licencia reservada solo se guarda la ficha.
  if (out.licencia === "requiere_licencia" && (hayItems || out.solo_ficha !== "si")) {
    falla("Un instrumento que requiere licencia se guarda solo como ficha, sin ítems.");
  }

  // Autoría: la persona solo crea fichas sin ítems.
  if (out.autor === "persona" && (out.solo_ficha !== "si" || hayItems)) {
    falla("La persona solo puede crear fichas sin ítems.");
  }

  // Seguridad: lo que pregunta por hacerse daño solo se responde en consulta.
  if (ctx.sensibleDetectado && out.pregunta_sensible !== "si") {
    falla("Un ítem pregunta por hacerse daño: marque «pregunta_sensible».");
  }
  if (out.pregunta_sensible === "si" && out.permite_en_casa === "si") {
    falla("Un instrumento con pregunta sensible solo se responde en consulta: «permite_en_casa» debe quedar vacío.");
  }
  if (out.solo_ficha === "si" && out.permite_en_casa === "si") {
    falla("Una ficha sin ítems no se responde en casa.");
  }

  if (ctx.errores.length) return malo(ctx.errores);
  return { ok: true, errores: [], registro: out };
}

// ---------------------------------------------------------------- reglas de uso

/** Verdadero solo si el psicólogo lo permitió, tiene ítems y ninguno pregunta por hacerse daño. */
export function puedeResponderEnCasa(instrumento) {
  if (!esObjeto(instrumento)) return false;
  if (instrumento.pregunta_sensible === "si") return false;
  if (instrumento.solo_ficha === "si") return false;
  if (!Array.isArray(instrumento.items) || instrumento.items.length === 0) return false;
  return instrumento.permite_en_casa === "si";
}

// ---------------------------------------------------------------- aplicación de test

function validarRespuestas(x, instrumento, ctx) {
  const { falla } = ctx;
  const salida = [];
  const crudas = x.respuestas;
  if (crudas === undefined || crudas === null) return salida;
  if (!Array.isArray(crudas)) { falla("«respuestas» debe ser una lista."); return salida; }
  if (crudas.length > MAX_ITEMS) { falla("«respuestas» admite como máximo " + MAX_ITEMS + " elementos."); return salida; }

  if (esObjeto(instrumento) && instrumento.solo_ficha === "si" && crudas.length > 0) {
    falla("Una ficha sin ítems no lleva respuestas.");
    return salida;
  }

  const itemsPorClave = new Map();
  if (esObjeto(instrumento) && Array.isArray(instrumento.items)) {
    for (const it of instrumento.items) if (esObjeto(it) && typeof it.clave === "string") itemsPorClave.set(it.clave, it);
  }
  const vistas = new Set();

  crudas.forEach((r, i) => {
    const donde = "respuestas[" + i + "]";
    if (!esObjeto(r)) { falla(donde + " debe ser un objeto."); return; }
    if (tieneClaveProhibida(r)) { falla(donde + " trae una clave no permitida."); return; }
    if (typeof r.clave !== "string" || !r.clave.trim()) { falla(donde + ": falta la clave."); return; }
    const clave = r.clave.trim();
    if (clave.length > MAX_CLAVE) { falla(donde + ": la clave admite como máximo " + MAX_CLAVE + " caracteres."); return; }
    if (vistas.has(clave)) { falla(donde + ": la clave «" + clave + "» está repetida."); return; }
    if (typeof r.respuesta !== "string") { falla(donde + ": la respuesta debe ser el rótulo elegido o un texto, nunca un número."); return; }
    const respuesta = r.respuesta.replace(RE_CTRL_LIBRE, "").trim();
    if (!respuesta) { falla(donde + ": la respuesta no puede quedar vacía."); return; }
    if (respuesta.length > MAX_RESPUESTA) { falla(donde + ": la respuesta admite como máximo " + MAX_RESPUESTA + " caracteres."); return; }
    if (instrumento !== undefined && instrumento !== null) {
      const item = itemsPorClave.get(clave);
      if (!item) { falla(donde + ": la clave «" + clave + "» no existe en el instrumento."); return; }
      const opciones = Array.isArray(item.opciones) ? item.opciones : [];
      if (opciones.length > 0 && !opciones.includes(respuesta)) {
        falla(donde + ": la respuesta debe ser uno de los rótulos del ítem."); return;
      }
    }
    vistas.add(clave);
    salida.push({ clave, respuesta });
  });
  return salida;
}

/**
 * Valida y sanea una aplicación de test. Con `instrumento` también revisa las claves y rótulos de las
 * respuestas, la ficha sin ítems y la regla de «en casa». Sin él solo revisa la forma.
 */
export function validarAplicacion(x, instrumento) {
  const malo = (errores) => ({ ok: false, errores, registro: null });
  if (!esObjeto(x)) return malo(["La aplicación debe ser un objeto."]);
  if (tieneClaveProhibida(x)) return malo(["La aplicación trae una clave no permitida."]);
  if (instrumento !== undefined && instrumento !== null && !esObjeto(instrumento)) {
    return malo(["El instrumento de referencia debe ser un objeto."]);
  }

  const ctx = contexto(x);
  const { out, falla } = ctx;
  comunes(x, ctx, PREFIJO_APLICACION);

  // Campos de las colecciones que se editan.
  if (x.modificado === undefined || x.modificado === null || x.modificado === "") out.modificado = out.creado;
  else if (!esMomentoISO(x.modificado)) { falla("«modificado» debe ser una fecha y hora ISO 8601."); out.modificado = ""; }
  else out.modificado = x.modificado;
  if (x.version === undefined || x.version === null || x.version === "") out.version = 1;
  else if (typeof x.version !== "number" || !Number.isInteger(x.version) || x.version < 1) {
    falla("«version» debe ser un entero desde 1."); out.version = 1;
  } else out.version = x.version;

  out.instrumento_id = ctx.identificador("instrumento_id", PREFIJO_INSTRUMENTO);
  out.cita_id = ctx.identificador("cita_id", "ci_", { vacio: true });
  out.sesion_id = ctx.identificador("sesion_id", "sp_", { vacio: true });
  out.modo = ctx.opcion("modo", MODOS_APLICACION);
  out.fecha_asignada = ctx.fecha("fecha_asignada");
  out.fecha_respuesta = ctx.fecha("fecha_respuesta");
  out.estado = ctx.opcion("estado", ESTADOS_APLICACION);
  out.respuestas = validarRespuestas(x, instrumento, ctx);
  out.resultado_psicologo = ctx.texto(x, "resultado_psicologo", MAX_LIBRE, { libre: true });
  out.valor_psicologo = ctx.texto(x, "valor_psicologo", MAX_VALOR);
  out.valor_psicologo_nota = ctx.texto(x, "valor_psicologo_nota", MAX_CORTO);
  out.mostrar_valor_a_persona = ctx.bandera("mostrar_valor_a_persona");
  out.ingresado_por = ctx.opcion("ingresado_por", INGRESADO_POR, { vacio: true });
  out.documento_id = ctx.identificador("documento_id", "dc_", { vacio: true });

  if (out.valor_psicologo && !out.valor_psicologo_nota) {
    falla("Con «valor_psicologo» hace falta «valor_psicologo_nota»: qué es y en qué escala.");
  }

  // Reglas que dependen del instrumento.
  if (instrumento !== undefined && instrumento !== null) {
    if (out.instrumento_id && typeof instrumento.id === "string" && instrumento.id !== out.instrumento_id) {
      falla("«instrumento_id» no corresponde al instrumento recibido.");
    }
    if (out.modo === "en_casa" && !puedeResponderEnCasa(instrumento)) {
      falla("Este cuestionario se responde en consulta.");
    }
  }

  if (ctx.errores.length) return malo(ctx.errores);
  return { ok: true, errores: [], registro: out };
}

// ---------------------------------------------------------------- transiciones

// Estados finales: con_resultado y anulada. De ahí no se sale.
const TRANSICIONES = [
  // [de, a, quienes]
  ["asignada", "aceptada", ["persona", "persona_en_sesion"]],
  ["aceptada", "respondida", ["persona", "persona_en_sesion"]],
  ["asignada", "respondida", ["persona_en_sesion", "psicologo"]],        // en consulta no se acepta por separado
  ["respondida", "entregada", ["persona"]],
  ["entregada", "con_resultado", ["psicologo"]],
  ["respondida", "con_resultado", ["psicologo"]],                         // en consulta no hay entrega
  ["asignada", "anulada", ["psicologo", "persona"]],
  ["aceptada", "anulada", ["psicologo", "persona"]],
  ["respondida", "anulada", ["psicologo", "persona"]],
  ["entregada", "anulada", ["psicologo"]]
];

/** `quien`: «persona», «persona_en_sesion» o «psicologo». Cualquier otro valor da falso. */
export function transicionAplicacion(de, a, quien) {
  if (typeof de !== "string" || typeof a !== "string" || typeof quien !== "string") return false;
  return TRANSICIONES.some((t) => t[0] === de && t[1] === a && t[2].includes(quien));
}

// ---------------------------------------------------------------- vista del resultado

/**
 * Líneas de texto para mostrar el resultado anotado por el psicólogo.
 * Solo reproduce lo que él escribió; no calcula, no compara ni interpreta.
 * La persona ve algo solo si «mostrar_valor_a_persona» es «si». El rol desconocido se trata como persona.
 */
export function vistaResultado(aplicacion, config, rol) {
  const vacio = { lineas: [] };
  if (!esObjeto(aplicacion)) return vacio;
  if (aplicacion.estado !== "con_resultado") return vacio;
  const esPsicologo = rol === "psicologo";
  if (!esPsicologo && aplicacion.mostrar_valor_a_persona !== "si") return vacio;

  const texto = (clave) => (typeof aplicacion[clave] === "string" ? aplicacion[clave].trim() : "");
  const valor = texto("valor_psicologo");
  const nota = texto("valor_psicologo_nota");
  const lectura = texto("resultado_psicologo");
  const nombre = esObjeto(config) ? config.psicologo : undefined;

  const lineas = [];
  if (valor) {
    lineas.push(conPsicologo(ROTULO_RESULTADO, nombre));
    lineas.push("Valor anotado: " + valor);
    if (nota) lineas.push("Qué es y en qué escala: " + nota);
  }
  if (lectura) {
    lineas.push(conPsicologo("Lectura de {psicologo}: ", nombre) + lectura);
  }
  return { lineas };
}

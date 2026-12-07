// paquete.js — paquete de intercambio entre la persona y su psicólogo (propietario: PAQUETE).
// Arma, cifra, firma, abre y verifica el paquete del formato 4.3 de la especificación del proceso.
// Importa esquema.js, plan.js, bitacora.js, cripto.js, logica.js y datos.js. No toca DOM, almacén, red ni reloj al cargar.
// Todo lo que depende de «hoy» o de «ahora» se recibe por opciones; sin ellas se lee el reloj dentro de la función.
//
// Reglas que este módulo sostiene:
//  - Nada sale sin consentimiento con versión de texto y sin que la persona haya visto la vista previa.
//  - Lo sensible sale solo con un permiso vigente; un permiso revocado saca el contenido y pide su retiro.
//  - Nunca salen videos, registros simulados, claves ni el simulador. El pulso sale solo si se pide aparte.
//  - Un byte cambiado en el sobre impide abrirlo.
//  - La aplicación no calcula nada sobre lo que lleva el paquete: lo copia, lo valida y lo muestra.

import { canonico, sha256Bytes, HUELLA_CEROS } from "./bitacora.js";
import {
  ALGORITMO_FIRMA, ALGORITMO_DERIVACION_FRASE, ALGORITMO_ACUERDO, ITERACIONES_FRASE, ITERACIONES_MINIMAS, LARGO_SAL,
  aBase64, deBase64, bytesAlAzar, cifrar, descifrar, derivarDeFrase, derivarClaveAcuerdo, generarParAcuerdo,
  verificarFirma, huellaClavePublica
} from "./cripto.js";
import {
  PARAMETROS_AJUSTABLES, COLECCIONES_COMPARTIBLES, permitido, filtrarCompartible, bloqueRevision, validarTarea
} from "./plan.js";
import { validarCualquiera } from "./esquema.js";
import { hoy, nuevoId, normalizarConfig, reglaPausa, paraPsicologo } from "./logica.js";

// ---------------------------------------------------------------- constantes

export const FORMATO_PAQUETE = "autoterapia-paquete";
export const VERSION_PAQUETE = 1;
export const FORMATO_SOBRE = "autoterapia-sobre";
export const VERSION_SOBRE = 1;
export const TIPOS_PAQUETE = Object.freeze(["semanal", "devolucion", "traslado"]);
export const MODOS_SOBRE = Object.freeze(["frase", "par"]);
export const MAX_BYTES_ADJUNTO = 5 * 1024 * 1024;
export const MAX_BYTES_ADJUNTOS = 15 * 1024 * 1024;
export const MAX_ITERACIONES = 5000000;
export const MAX_BYTES_SOBRE = 40 * 1024 * 1024;
export const TEXTO_AVISO_TEMA_RETIRADO = "La persona retiró un tema de esta semana.";

const MIME_ADJUNTO = Object.freeze(["application/pdf", "image/jpeg", "image/png", "text/plain"]);
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const RE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const RE_HEX64 = /^[0-9a-f]{64}$/;
const CLAVES_PROHIBIDAS = ["__proto__", "constructor", "prototype"];
const MAX_TEXTO = 20000;

/** Campos de sesión profunda que son pulso o variabilidad: solo salen si la persona lo pide aparte. */
const CAMPOS_PULSO = Object.freeze([
  "fc_basal", "fc_pico", "fc_cierre", "vfc_basal", "vfc_cierre", "min_pico", "marcas", "origen_biometria", "medicion_comparable"
]);

/** Clave del contenido → colección del almacén. */
const LISTAS = Object.freeze({
  plan: "plan", fases: "fase", tareas: "tarea", entregas: "entrega", recomendaciones: "recomendacion",
  citas: "cita", sesiones_psicologo: "sesion_psicologo", conclusiones: "conclusion", seguimientos: "seguimiento",
  aplicaciones_test: "aplicacion_test", instrumentos: "instrumento", modulos_curso: "modulo_curso",
  avance_curso: "avance_curso", documentos: "documento"
});
const LISTAS_REGISTROS = Object.freeze({
  diario: "diario", estudio: "estudio", sesiones: "sesiones", sesion_corta: "sesion_corta", bienestar: "bienestar"
});
const LISTAS_SIMPLES = Object.freeze(["tareas_vistas", "respuestas_validacion", "retiros_confirmados", "retiros", "bitacora_tramo", "adjuntos", "para_psicologo"]);

const ETIQUETA_PARAMETRO = Object.freeze({
  umbral_pico_lpm: "Umbral de pico, en latidos por minuto",
  pausa_sesiones_consecutivas: "Sesiones seguidas para la pausa",
  pausa_dias_bienestar: "Días seguidos de sueño o ánimo bajos para la pausa",
  bienestar_umbral_bajo: "Valor desde el cual el sueño o el ánimo cuentan como bajos"
});
const TEXTO_MOTIVO = Object.freeze({
  vfc: "La variabilidad de cierre quedó por debajo de la basal en sesiones profundas seguidas.",
  bienestar: "El sueño o el ánimo vienen bajos o bajando en días seguidos."
});

// ---------------------------------------------------------------- utilidades internas

const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const tieneProp = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const lista = (a) => (Array.isArray(a) ? a.filter(esObjeto) : []);
const cad = (x) => (x === null || x === undefined ? "" : String(x));
const unaLinea = (x) => cad(x).replace(/\s*[\r\n]+\s*/g, " ").trim();
const copia = (x) => JSON.parse(JSON.stringify(x));
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const codificador = new TextEncoder();

function fallo(codigo, extra) {
  const e = new Error(codigo);
  e.codigo = codigo;
  if (extra !== undefined) e.detalle = extra;
  return e;
}

function esFechaISO(s) {
  if (typeof s !== "string" || !RE_FECHA.test(s)) return false;
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10));
  if (m < 1 || m > 12 || d < 1) return false;
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const esMomento = (s) => typeof s === "string" && s.length <= 40 && RE_ISO.test(s) && !Number.isNaN(Date.parse(s));
const periodoValido = (p) => esObjeto(p) && esFechaISO(p.desde) && esFechaISO(p.hasta) && p.desde <= p.hasta;
const tieneClaveProhibida = (o) => esObjeto(o) && Object.getOwnPropertyNames(o).some((k) => CLAVES_PROHIBIDAS.includes(k));

function hex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** SHA-256 de un texto UTF-8, en hexadecimal. Síncrono: sirve para armar el manifiesto sin esperar. */
export function huellaTexto(texto) {
  return hex(sha256Bytes(codificador.encode(texto)));
}

/** Huella de un objeto en su forma canónica (la misma que usa la bitácora). */
export function huellaDe(objeto) {
  return huellaTexto(canonico(objeto));
}

/** Huella de un sobre completo. El siguiente paquete del mismo emisor la lleva en `previo`. */
export function huellaSobre(sobre) {
  return huellaDe(sobre);
}

/** Nombre del archivo del paquete: sin nombres propios. */
export function nombreArchivo(fechaISO) {
  const f = esFechaISO(fechaISO) ? fechaISO : hoy();
  return "paquete_" + f + ".atp";
}

// ---------------------------------------------------------------- manifiesto

/** Todos los objetos del contenido, con su colección. */
function objetosDeContenido(contenido) {
  const salida = [];
  if (!esObjeto(contenido)) return salida;
  for (const [clave, coleccion] of Object.entries(LISTAS)) {
    if (Array.isArray(contenido[clave])) for (const r of contenido[clave]) if (esObjeto(r)) salida.push({ coleccion, registro: r });
  }
  const rc = contenido.registros_compartidos;
  if (esObjeto(rc)) {
    for (const [clave, coleccion] of Object.entries(LISTAS_REGISTROS)) {
      if (Array.isArray(rc[clave])) for (const r of rc[clave]) if (esObjeto(r)) salida.push({ coleccion, registro: r });
    }
  }
  return salida;
}

function bytesDeAdjunto(a) {
  try {
    return deBase64(cad(a.base64));
  } catch {
    return null;
  }
}

/** Entradas del manifiesto que salen del contenido, ordenadas por colección e id. */
function entradasManifiesto(contenido) {
  const e = objetosDeContenido(contenido).map(({ coleccion, registro }) => ({
    coleccion,
    id: cad(registro.id),
    version: Number.isInteger(registro.version) ? registro.version : 1,
    huella: huellaDe(registro)
  }));
  for (const a of lista(esObjeto(contenido) ? contenido.adjuntos : [])) {
    const b = bytesDeAdjunto(a);
    e.push({ coleccion: "adjunto", id: cad(a.adjunto_id), version: 1, huella: b ? hex(sha256Bytes(b)) : "" });
  }
  return e.sort((a, b) => cmp(a.coleccion, b.coleccion) || cmp(a.id, b.id));
}

/**
 * Compara el manifiesto del paquete con su contenido, objeto por objeto.
 * Devuelve { ok, errores } con una línea por cada diferencia. Se reporta; no abre ni cierra nada por sí solo.
 */
export function comprobarManifiesto(paquete) {
  const errores = [];
  if (!esObjeto(paquete) || !Array.isArray(paquete.manifiesto)) return { ok: false, errores: ["Falta el manifiesto."] };
  const reales = entradasManifiesto(paquete.contenido);
  const clave = (e) => cad(e.coleccion) + "/" + cad(e.id);
  const declarado = new Map();
  for (const m of paquete.manifiesto) {
    if (!esObjeto(m)) { errores.push("Una entrada del manifiesto no es un objeto."); continue; }
    if (declarado.has(clave(m))) errores.push("El manifiesto repite " + clave(m) + ".");
    declarado.set(clave(m), m);
  }
  const vistos = new Set();
  for (const r of reales) {
    const k = clave(r);
    if (vistos.has(k)) errores.push("El contenido repite " + k + ".");
    vistos.add(k);
    const m = declarado.get(k);
    if (!m) { errores.push("El manifiesto no lista " + k + "."); continue; }
    if (m.huella !== r.huella) errores.push("La huella de " + k + " no coincide con el contenido.");
    if (m.version !== r.version) errores.push("La versión de " + k + " no coincide con el contenido.");
  }
  for (const k of declarado.keys()) if (!vistos.has(k)) errores.push("El manifiesto lista " + k + " y el contenido no lo trae.");
  return { ok: errores.length === 0, errores };
}

// ---------------------------------------------------------------- permisos y retiros

/** ¿Algún permiso revocado cubriría este registro, y ninguno vigente lo cubre? Sirve para lo que sale por defecto. */
function retiradoPorRevocacion(permisos, coleccion, registro, h) {
  if (permitido(permisos, coleccion, registro, h)) return false;
  return lista(permisos).some((p) => cad(p.revocado) !== "" && p.coleccion === coleccion &&
    permitido([{ ...p, revocado: "" }], coleccion, registro, h));
}

/** Solicitudes de retiro: un permiso revocado, sin el contenido que cubría. */
function armarRetiros(permisos, yaEnviados) {
  const ya = new Set(Array.isArray(yaEnviados) ? yaEnviados.filter((x) => typeof x === "string") : []);
  return lista(permisos)
    .filter((p) => cad(p.revocado) !== "" && COLECCIONES_COMPARTIBLES.includes(p.coleccion) && typeof p.id === "string" && !ya.has(p.id))
    .sort((a, b) => cmp(cad(a.revocado), cad(b.revocado)) || cmp(cad(a.id), cad(b.id)))
    .map((p) => ({
      permiso_id: p.id,
      coleccion: p.coleccion,
      alcance: p.alcance === "periodo" ? "periodo" : "registro",
      registro_id: p.alcance === "registro" ? cad(p.registro_id) : "",
      desde: p.alcance === "periodo" ? cad(p.desde) : "",
      hasta: p.alcance === "periodo" ? cad(p.hasta) : "",
      revocado: cad(p.revocado)
    }));
}

// ---------------------------------------------------------------- armado

function dentroDe(periodo, fecha) {
  if (periodo === null) return true;
  return esFechaISO(fecha) && fecha >= periodo.desde && fecha <= periodo.hasta;
}

function quitarClaves(r, claves) {
  const c = copia(r);
  for (const k of claves) delete c[k];
  return c;
}

function limpiarSesion(r, cfg, incluirPulso) {
  const quitar = ["video_id"];
  if (!incluirPulso) quitar.push(...CAMPOS_PULSO);
  if (!cfg.mostrar_nivel_final) quitar.push("nivel_final");
  return quitarClaves(r, quitar);
}

function aplicarExcluir(registros, excluir, coleccion) {
  const ids = esObjeto(excluir) && Array.isArray(excluir[coleccion]) ? new Set(excluir[coleccion]) : null;
  return ids ? registros.filter((r) => !ids.has(r.id)) : registros;
}

function validarEmisor(emisor, rol) {
  const e = esObjeto(emisor) ? emisor : {};
  const huella = e.huella_clave === undefined ? "" : e.huella_clave;
  if (e.rol !== rol || typeof e.aparato !== "string" || !/^a_[A-Za-z0-9_-]{1,64}$/.test(e.aparato) ||
    typeof huella !== "string" || (huella !== "" && !RE_HEX64.test(huella))) {
    throw fallo("EMISOR_INVALIDO");
  }
  return { rol, aparato: e.aparato, huella_clave: huella };
}

function validarDestinatario(d, rol) {
  const x = esObjeto(d) ? d : {};
  const huella = x.huella_clave === undefined ? "" : x.huella_clave;
  if (typeof huella !== "string" || (huella !== "" && !RE_HEX64.test(huella))) throw fallo("DESTINATARIO_INVALIDO");
  return { rol, huella_clave: huella };
}

function cabecera(tipo, o, rolEmisor, rolDestino, periodo) {
  const ahora = o.ahora instanceof Date && !Number.isNaN(o.ahora.getTime()) ? o.ahora : new Date();
  const secuencia = o.secuencia === undefined ? 1 : o.secuencia;
  const previo = o.previo === undefined ? HUELLA_CEROS : o.previo;
  if (!Number.isInteger(secuencia) || secuencia < 1) throw fallo("SECUENCIA_INVALIDA");
  if (typeof previo !== "string" || !RE_HEX64.test(previo)) throw fallo("PREVIO_INVALIDO");
  if (o.id !== undefined && (typeof o.id !== "string" || !/^pq_.{1,76}$/.test(o.id))) throw fallo("ID_INVALIDO");
  return {
    formato: FORMATO_PAQUETE,
    version: VERSION_PAQUETE,
    tipo,
    id: o.id !== undefined ? o.id : nuevoId("pq_"),
    secuencia,
    previo,
    creado: ahora.toISOString(),
    emisor: validarEmisor(o.emisor, rolEmisor),
    destinatario: validarDestinatario(o.destinatario, rolDestino),
    periodo: periodo === null ? null : { desde: periodo.desde, hasta: periodo.hasta }
  };
}

function normalizarPeriodo(periodo) {
  if (periodo === undefined || periodo === null) return null;
  if (!periodoValido(periodo)) throw fallo("PERIODO_INVALIDO");
  return { desde: periodo.desde, hasta: periodo.hasta };
}

function armarAdjuntos(entrada, documentos) {
  const pedidos = lista(entrada);
  const salida = [];
  let total = 0;
  for (const d of documentos) {
    if (typeof d.adjunto_id !== "string" || d.adjunto_id === "") continue;
    const a = pedidos.find((x) => x.adjunto_id === d.adjunto_id);
    if (!a) continue;
    const bytes = bytesDeAdjunto(a);
    if (!bytes) throw fallo("ADJUNTO_INVALIDO");
    if (!MIME_ADJUNTO.includes(a.mime) || a.mime !== d.mime) throw fallo("ADJUNTO_TIPO_NO_COINCIDE");
    if (bytes.length > MAX_BYTES_ADJUNTO) throw fallo("ADJUNTO_DEMASIADO_GRANDE");
    total += bytes.length;
    if (total > MAX_BYTES_ADJUNTOS) throw fallo("ADJUNTOS_DEMASIADO_GRANDES");
    const huella = hex(sha256Bytes(bytes));
    if (d.huella && d.huella !== huella) throw fallo("ADJUNTO_NO_COINCIDE");
    salida.push({ adjunto_id: d.adjunto_id, mime: a.mime, bytes: bytes.length, huella, base64: a.base64 });
  }
  return salida;
}

function quitarTemas(lineas, quitar) {
  if (!Array.isArray(quitar) || quitar.length === 0) return { lineas, retirado: false };
  const fuera = new Set(quitar.filter((x) => typeof x === "string").map(unaLinea));
  const quedan = lineas.filter((l) => !fuera.has(unaLinea(l)));
  return { lineas: quedan, retirado: quedan.length !== lineas.length };
}

function planVigente(planes, planId) {
  if (typeof planId === "string" && planId) return planes.find((p) => p.id === planId) || null;
  const activos = planes.filter((p) => p.estado === "activo" || p.estado === "en_pausa");
  activos.sort((a, b) => cmp(cad(b.modificado), cad(a.modificado)) || cmp(cad(a.id), cad(b.id)));
  return activos[0] || null;
}

function armarSemanal(datos, permisos, periodo, o) {
  const consentimiento = esObjeto(o.consentimiento) ? unaLinea(o.consentimiento.version_texto) : "";
  if (!consentimiento) throw fallo("SIN_CONSENTIMIENTO");
  const h = esFechaISO(o.hoyISO) ? o.hoyISO : hoy();
  const d = esObjeto(datos) ? datos : {};
  const cfg = normalizarConfig(o.config);
  const cab = cabecera("semanal", o, "persona", "psicologo", periodo);
  const excluir = o.excluir;

  // Lo que sale por permiso o por estar marcado: filtrarCompartible, y después la fecha de hoy de esta llamada.
  const base = filtrarCompartible(d, permisos, periodo);
  const sale = (col, r) => (col === "entrega" && r.compartir === "si") || permitido(permisos, col, r, h);
  const porDefecto = ["plan", "fase", "tarea", "recomendacion"];
  const deBase = (col) => lista(base[col]).filter((r) => porDefecto.includes(col) || sale(col, r));

  const contenido = {
    plan: aplicarExcluir(deBase("plan"), excluir, "plan"),
    fases: aplicarExcluir(deBase("fase"), excluir, "fase"),
    tareas: aplicarExcluir(deBase("tarea"), excluir, "tarea"),
    entregas: aplicarExcluir(deBase("entrega"), excluir, "entrega"),
    recomendaciones: aplicarExcluir(deBase("recomendacion"), excluir, "recomendacion"),
    revision_texto: "",
    para_psicologo: [],
    pausa: { activa: false, motivos: [] },
    parametros: {},
    registros_compartidos: { diario: [], estudio: [], sesiones: [], sesion_corta: [], bienestar: [] },
    retiros: [],
    aviso_tema_retirado: false,
    bitacora_tramo: []
  };

  // Revisión semanal: el bloque del plan, sin registros de práctica.
  const plan = planVigente(contenido.plan, o.plan_id);
  contenido.revision_texto = bloqueRevision(plan, contenido.tareas, contenido.recomendaciones, h, contenido.entregas);

  // Temas de carga pesada para llevar: salen por defecto, la persona puede quitarlos.
  const temas = paraPsicologo(d, 7, h).map(unaLinea).filter((l) => l !== "" && !l.startsWith("Se repite"));
  const q = quitarTemas(cfg.compartir_carga_pesada ? temas : [], o.quitar_temas);
  contenido.para_psicologo = q.lineas;
  contenido.aviso_tema_retirado = q.retirado || (!cfg.compartir_carga_pesada && temas.length > 0);
  if (typeof o.para_llevar_texto === "string" && o.para_llevar_texto.trim()) {
    contenido.para_llevar_texto = o.para_llevar_texto.trim().slice(0, MAX_TEXTO);
  }

  // Aviso de pausa y parámetros vigentes.
  const pausa = reglaPausa(d, cfg, h);
  contenido.pausa = { activa: pausa.pausa === true, motivos: pausa.motivos.slice() };
  for (const k of Object.keys(PARAMETROS_AJUSTABLES)) contenido.parametros[k] = cfg[k];

  // Registros de práctica: solo con permiso. Pulso y nivel final solo si se piden.
  const incluirPulso = o.incluir_pulso === true;
  for (const col of Object.keys(LISTAS_REGISTROS)) {
    let regs = deBase(col);
    if (col === "sesiones") regs = regs.map((r) => limpiarSesion(r, cfg, incluirPulso));
    contenido.registros_compartidos[col] = aplicarExcluir(regs, excluir, col);
  }

  // Lo que va por defecto del proceso con el psicólogo (especificación del proceso, 3.11).
  // Las citas llevan fecha, estado y preparación; sin lugar, enlace ni nota.
  const propios = (col) => lista(d[col]).filter((r) => r.simulado !== true && typeof r.id === "string" && r.id !== "")
    .filter((r) => !retiradoPorRevocacion(permisos, col, r, h));
  const desde = periodo === null ? null : periodo.desde;
  const defecto = {
    cita: propios("cita").filter((r) => periodo === null || (esFechaISO(r.fecha) && r.fecha >= desde))
      .map((r) => quitarClaves(r, ["lugar", "enlace", "nota", "preparacion_generada"])),
    sesion_psicologo: propios("sesion_psicologo").filter((r) => dentroDe(periodo, r.fecha)).map(copia),
    conclusion: propios("conclusion").filter((r) => dentroDe(periodo, r.fecha)).map(copia),
    seguimiento: propios("seguimiento").filter((r) => dentroDe(periodo, r.fecha)).map(copia),
    aplicacion_test: propios("aplicacion_test")
      .filter((r) => r.estado === "entregada" && dentroDe(periodo, r.fecha_respuesta || r.fecha_asignada)).map(copia)
  };
  for (const [clave, col] of [
    ["citas", "cita"], ["sesiones_psicologo", "sesion_psicologo"], ["conclusiones", "conclusion"],
    ["seguimientos", "seguimiento"], ["aplicaciones_test", "aplicacion_test"]
  ]) {
    const mapa = new Map(defecto[col].map((r) => [r.id, r]));
    for (const r of deBase(col)) mapa.set(r.id, r); // lo permitido a propósito va completo
    contenido[clave] = aplicarExcluir([...mapa.values()].sort((a, b) => cmp(cad(a.id), cad(b.id))), excluir, col);
  }
  // Curso: solo la nota y la pregunta marcadas para llevar.
  contenido.avance_curso = aplicarExcluir(propios("avance_curso")
    .filter((r) => r.llevar_a_sesion === "si")
    .map((r) => ({
      id: r.id, modulo_id: cad(r.modulo_id), visto: cad(r.visto), fecha_visto: cad(r.fecha_visto), nota: cad(r.nota),
      pregunta_para_sesion: cad(r.pregunta_para_sesion), llevar_a_sesion: "si"
    })), excluir, "avance_curso").sort((a, b) => cmp(a.id, b.id));
  // Documentos: solo con permiso.
  contenido.documentos = aplicarExcluir(deBase("documento"), excluir, "documento");
  const adjuntos = armarAdjuntos(o.adjuntos, contenido.documentos);
  if (adjuntos.length) contenido.adjuntos = adjuntos;

  // Retiros y bitácora.
  contenido.retiros = armarRetiros(permisos, o.retiros_ya_enviados);
  let ultima = HUELLA_CEROS;
  if (Array.isArray(o.bitacora) && o.bitacora.length) {
    const desdeSecuencia = Number.isInteger(o.desde_secuencia) && o.desde_secuencia >= 1 ? o.desde_secuencia : 1;
    contenido.bitacora_tramo = o.bitacora.filter((e) => esObjeto(e) && e.secuencia >= desdeSecuencia).map(copia);
    const fin = o.bitacora[o.bitacora.length - 1];
    if (esObjeto(fin) && typeof fin.huella === "string" && RE_HEX64.test(fin.huella)) ultima = fin.huella;
  }

  // Permisos que respaldan lo que salió.
  const incluidos = objetosDeContenido(contenido);
  const usados = lista(permisos)
    .filter((p) => typeof p.id === "string" && incluidos.some(({ coleccion, registro }) => permitido([p], coleccion, registro, h)))
    .map((p) => p.id)
    .sort();

  const paquete = {
    ...cab,
    consentimiento: { version_texto: consentimiento },
    permisos: usados,
    contenido,
    manifiesto: [],
    ultima_huella_bitacora: ultima
  };
  paquete.manifiesto = entradasManifiesto(contenido);
  return paquete;
}

function armarDevolucion(datos, periodo, o) {
  const d = esObjeto(datos) ? datos : {};
  const cab = cabecera("devolucion", o, "psicologo", "persona", periodo);
  const excluir = o.excluir;
  const delPsicologo = (col) => lista(d[col]).filter((r) => r.simulado !== true && r.autor === "psicologo" && typeof r.id === "string" && r.id !== "").map(copia);
  const ordenar = (a) => a.sort((x, y) => cmp(cad(x.id), cad(y.id)));
  const enPeriodo = (r) => dentroDe(periodo, r.fecha);

  const aplicaciones = delPsicologo("aplicacion_test").filter((r) => r.estado === "asignada" || r.estado === "con_resultado");
  const idsInstrumento = new Set(aplicaciones.map((a) => a.instrumento_id));
  const pedidosModulos = Array.isArray(o.modulos_ids) ? new Set(o.modulos_ids) : null;

  const contenido = {
    recomendaciones: ordenar(delPsicologo("recomendacion").filter(enPeriodo)),
    tareas: ordenar(delPsicologo("tarea").filter((r) => r.estado === "propuesta")),
    citas: ordenar(delPsicologo("cita").filter((r) => r.estado === "propuesta")),
    sesiones_psicologo: ordenar(delPsicologo("sesion_psicologo").filter(enPeriodo)),
    conclusiones: ordenar(delPsicologo("conclusion").filter(enPeriodo)),
    instrumentos: ordenar(delPsicologo("instrumento").filter((r) => idsInstrumento.has(r.id))),
    aplicaciones_test: ordenar(aplicaciones),
    modulos_curso: ordenar(delPsicologo("modulo_curso").filter((r) => !pedidosModulos || pedidosModulos.has(r.id))),
    documentos: ordenar(delPsicologo("documento").filter((r) => r.clase === "material_psicologo")),
    tareas_vistas: Array.isArray(o.tareas_vistas) ? o.tareas_vistas.filter((x) => typeof x === "string").map((id) => ({ tarea_id: id })) : [],
    respuestas_validacion: lista(o.respuestas_validacion)
      .filter((x) => typeof x.tarea_id === "string" && typeof x.texto === "string")
      .map((x) => ({ tarea_id: x.tarea_id, texto: x.texto.trim().slice(0, 4000) })),
    retiros_confirmados: Array.isArray(o.retiros_confirmados)
      ? o.retiros_confirmados.filter((x) => typeof x === "string" && x.startsWith("k_")).map((id) => ({ permiso_id: id }))
      : []
  };
  for (const [clave, col] of Object.entries(LISTAS)) {
    if (Array.isArray(contenido[clave])) contenido[clave] = aplicarExcluir(contenido[clave], excluir, col);
  }
  const adjuntos = armarAdjuntos(o.adjuntos, contenido.documentos);
  if (adjuntos.length) contenido.adjuntos = adjuntos;
  const paquete = { ...cab, permisos: [], contenido, manifiesto: [], ultima_huella_bitacora: HUELLA_CEROS };
  paquete.manifiesto = entradasManifiesto(contenido);
  return paquete;
}

/**
 * Arma el paquete (puro: no guarda ni envía). `datos` trae las listas por colección del aparato que arma.
 * Semanal (persona): solo sale lo que tiene permiso vigente, lo marcado para compartir y lo que va por defecto,
 * con consentimiento de versión conocida. Devolución (psicólogo): solo lo que el psicólogo escribió.
 * opciones: { tipo, emisor, destinatario, consentimiento: { version_texto }, config, hoyISO, ahora, id, secuencia, previo,
 *   plan_id, excluir: { coleccion: [ids] }, quitar_temas: [líneas], para_llevar_texto, incluir_pulso, adjuntos: [{ adjunto_id, mime, base64 }],
 *   retiros_ya_enviados: [ids de permiso], bitacora: cadena, desde_secuencia,
 *   modulos_ids, tareas_vistas, respuestas_validacion, retiros_confirmados }
 * `traslado` no se arma aquí.
 */
export function armar(datos, permisos, periodo, opciones) {
  const o = esObjeto(opciones) ? opciones : {};
  const tipo = o.tipo === undefined ? "semanal" : o.tipo;
  if (!TIPOS_PAQUETE.includes(tipo)) throw fallo("TIPO_INVALIDO");
  if (tipo === "traslado") throw fallo("TIPO_NO_SOPORTADO");
  const p = normalizarPeriodo(periodo);
  return tipo === "semanal" ? armarSemanal(datos, permisos, p, o) : armarDevolucion(datos, p, o);
}

// ---------------------------------------------------------------- validación

function esArregloDeObjetos(x) {
  return Array.isArray(x) && x.every(esObjeto);
}

/** Solo la forma del paquete, sin comparar el manifiesto. */
function validarEstructura(x) {
  const errores = [];
  const falla = (m) => errores.push(m);
  if (!esObjeto(x)) return ["El paquete debe ser un objeto."];
  if (tieneClaveProhibida(x) || tieneClaveProhibida(x.contenido)) return ["El paquete trae una clave no permitida."];
  if (x.formato !== FORMATO_PAQUETE) falla("El formato no es de esta aplicación.");
  if (x.version !== VERSION_PAQUETE) falla("La versión del paquete no se reconoce.");
  if (!TIPOS_PAQUETE.includes(x.tipo)) falla("El tipo del paquete no es válido.");
  if (typeof x.id !== "string" || !/^pq_.{1,76}$/.test(x.id)) falla("El id del paquete no es válido.");
  if (!Number.isInteger(x.secuencia) || x.secuencia < 1) falla("La secuencia debe ser un entero desde 1.");
  if (typeof x.previo !== "string" || !RE_HEX64.test(x.previo)) falla("«previo» debe ser una huella.");
  if (!esMomento(x.creado)) falla("«creado» debe ser una fecha y hora ISO 8601.");
  const rol = x.tipo === "devolucion" ? "psicologo" : "persona";
  if (!esObjeto(x.emisor) || x.emisor.rol !== rol || typeof x.emisor.aparato !== "string" || x.emisor.aparato === "" ||
    typeof x.emisor.huella_clave !== "string" || (x.emisor.huella_clave !== "" && !RE_HEX64.test(x.emisor.huella_clave))) {
    falla("El emisor no es válido para este tipo de paquete.");
  }
  if (x.destinatario !== undefined && (!esObjeto(x.destinatario) || !["persona", "psicologo"].includes(x.destinatario.rol))) {
    falla("El destinatario no es válido.");
  }
  if (x.periodo !== null && x.periodo !== undefined && !periodoValido(x.periodo)) falla("El periodo no es válido.");
  if (x.permisos !== undefined && (!Array.isArray(x.permisos) || x.permisos.some((p) => typeof p !== "string" || !p.startsWith("k_")))) {
    falla("La lista de permisos no es válida.");
  }
  if (x.tipo === "semanal" && !(esObjeto(x.consentimiento) && unaLinea(x.consentimiento.version_texto) !== "")) {
    falla("Un paquete semanal lleva la versión del texto de consentimiento.");
  }
  if (typeof x.ultima_huella_bitacora !== "string" || !RE_HEX64.test(x.ultima_huella_bitacora)) falla("«ultima_huella_bitacora» debe ser una huella.");
  if (!esArregloDeObjetos(x.manifiesto) || x.manifiesto.some((m) => typeof m.coleccion !== "string" || typeof m.id !== "string" ||
    !Number.isInteger(m.version) || typeof m.huella !== "string")) {
    falla("El manifiesto no es válido.");
  }
  const c = x.contenido;
  if (!esObjeto(c)) { falla("Falta el contenido."); return errores; }
  for (const clave of Object.keys(LISTAS)) {
    if (c[clave] !== undefined && !esArregloDeObjetos(c[clave])) falla("«" + clave + "» debe ser una lista de objetos.");
  }
  for (const clave of LISTAS_SIMPLES) {
    if (c[clave] !== undefined && !Array.isArray(c[clave])) falla("«" + clave + "» debe ser una lista.");
  }
  if (c.registros_compartidos !== undefined) {
    if (!esObjeto(c.registros_compartidos)) falla("«registros_compartidos» debe ser un objeto.");
    else for (const clave of Object.keys(LISTAS_REGISTROS)) {
      if (c.registros_compartidos[clave] !== undefined && !esArregloDeObjetos(c.registros_compartidos[clave])) falla("«" + clave + "» debe ser una lista de objetos.");
    }
  }
  if (c.pausa !== undefined && !(esObjeto(c.pausa) && typeof c.pausa.activa === "boolean" && Array.isArray(c.pausa.motivos))) falla("«pausa» no es válida.");
  for (const clave of ["revision_texto", "para_llevar_texto"]) {
    if (c[clave] !== undefined && typeof c[clave] !== "string") falla("«" + clave + "» debe ser texto.");
  }
  if (errores.length) return errores;
  // Lo que nunca viaja: registros simulados y videos.
  for (const { coleccion, registro } of objetosDeContenido(c)) {
    if (tieneClaveProhibida(registro)) falla("Un objeto de " + coleccion + " trae una clave no permitida.");
    if (registro.simulado === true) falla("Un registro simulado no puede viajar en un paquete.");
    if (coleccion === "sesiones" && cad(registro.video_id) !== "") falla("Un video no puede viajar en un paquete.");
    if (typeof registro.id !== "string" || registro.id === "") falla("Un objeto de " + coleccion + " no trae id.");
  }
  let total = 0;
  for (const a of lista(c.adjuntos)) {
    if (typeof a.adjunto_id !== "string" || !MIME_ADJUNTO.includes(a.mime) || typeof a.base64 !== "string") { falla("Un adjunto no es válido."); continue; }
    const b = bytesDeAdjunto(a);
    if (!b) falla("Un adjunto no está bien codificado.");
    else if (b.length > MAX_BYTES_ADJUNTO) falla("Un adjunto pasa de 5 MB.");
    else if (a.bytes !== b.length || a.huella !== hex(sha256Bytes(b))) falla("Un adjunto no coincide con su huella.");
    total += b ? b.length : 0;
  }
  if (total > MAX_BYTES_ADJUNTOS) falla("Los adjuntos pasan de 15 MB.");
  return errores;
}

/** Revisa la forma del paquete y que su manifiesto cuadre con el contenido. Devuelve { ok, errores }. */
export function validarPaquete(x) {
  const errores = validarEstructura(x);
  if (!errores.length) errores.push(...comprobarManifiesto(x).errores);
  return { ok: errores.length === 0, errores };
}

// ---------------------------------------------------------------- vista previa

const TECNICOS_VISTA = new Set(["id", "creado", "modificado", "version", "autor", "aparato", "simulado", "huella", "vinculos", "objeto", "marcas"]);
const omitirEnVista = (k) => TECNICOS_VISTA.has(k) || /_ids?$/.test(k);

function textoValor(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return unaLinea(v);
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return v.map(textoValor).filter(Boolean).join("; ");
  if (esObjeto(v)) {
    return Object.keys(v).filter((k) => !omitirEnVista(k)).sort()
      .map((k) => {
        const t = textoValor(v[k]);
        return t ? k.split("_").join(" ") + ": " + t : "";
      }).filter(Boolean).join("; ");
  }
  return "";
}

const CLAVES_TITULO = ["titulo", "nombre", "emocion", "tema", "modulo"];

/** Un registro en líneas: una de cabecera y una por campo con contenido. Todo lo que viaja se ve aquí. */
export function lineasDeRegistro(r) {
  const titulo = CLAVES_TITULO.find((k) => unaLinea(r[k]) !== "");
  const cabeza = [unaLinea(r.fecha), titulo ? unaLinea(r[titulo]) : ""].filter(Boolean).join(" · ") || "Registro";
  const salida = [cabeza];
  for (const k of Object.keys(r).sort()) {
    if (omitirEnVista(k) || k === "fecha" || k === titulo) continue;
    const t = textoValor(r[k]);
    if (t) salida.push("    " + k.split("_").join(" ") + ": " + t);
  }
  return salida;
}

function lineasDeTexto(texto) {
  return cad(texto).split(/\r?\n/).map((l) => l.replace(/\s+$/, "")).filter((l) => l.trim() !== "");
}

function lineaRetiro(r) {
  const que = r.alcance === "periodo" ? r.coleccion + " del " + cad(r.desde) + " al " + cad(r.hasta) : r.coleccion + " " + cad(r.registro_id);
  return "Se pide retirar: " + que + " · revocado el " + cad(r.revocado).slice(0, 10) + ".";
}

/**
 * Lo mismo que verá el lector, en secciones de texto. Cada campo del contenido aparece aquí; lo que no aparece, no viaja.
 * Sin secciones vacías. No lleva niveles, conteos ni comparaciones.
 */
export function vistaPrevia(paquete) {
  const c = esObjeto(paquete) && esObjeto(paquete.contenido) ? paquete.contenido : {};
  const rc = esObjeto(c.registros_compartidos) ? c.registros_compartidos : {};
  const secciones = [];
  const poner = (seccion, lineas) => {
    const l = lineas.filter((x) => typeof x === "string" && x.trim() !== "");
    if (l.length) secciones.push({ seccion, lineas: l });
  };
  const registros = (titulo, items) => {
    const l = [];
    for (const r of lista(items)) l.push(...lineasDeRegistro(r));
    poner(titulo, l);
  };

  registros("Plan", c.plan);
  registros("Fases", c.fases);
  registros("Tareas", c.tareas);
  registros("Entregas marcadas", c.entregas);
  registros("Recomendaciones y respuesta a cada una", c.recomendaciones);
  poner("Revisión semanal", lineasDeTexto(c.revision_texto));
  const temas = Array.isArray(c.para_psicologo) ? c.para_psicologo.map(unaLinea) : [];
  if (c.aviso_tema_retirado === true) temas.push(TEXTO_AVISO_TEMA_RETIRADO);
  temas.push(...lineasDeTexto(c.para_llevar_texto));
  poner("Temas para llevar", temas);
  if (esObjeto(c.pausa)) {
    const l = [];
    if (c.pausa.activa === true) {
      l.push("Hay una pausa activa en la práctica profunda.");
      for (const m of c.pausa.motivos) l.push(tieneProp(TEXTO_MOTIVO, m) ? TEXTO_MOTIVO[m] : "Motivo: " + unaLinea(m));
    }
    if (esObjeto(c.parametros)) {
      for (const k of Object.keys(c.parametros).sort()) {
        l.push((tieneProp(ETIQUETA_PARAMETRO, k) ? ETIQUETA_PARAMETRO[k] : k.split("_").join(" ")) + ": " + textoValor(c.parametros[k]));
      }
    }
    poner("Aviso de pausa y parámetros vigentes", l);
  }
  registros("Citas", c.citas);
  registros("Sesiones con el psicólogo", c.sesiones_psicologo);
  registros("Conclusiones", c.conclusiones);
  registros("Seguimientos", c.seguimientos);
  registros("Cuestionarios", c.instrumentos);
  registros("Aplicaciones de cuestionarios", c.aplicaciones_test);
  registros("Módulos del curso", c.modulos_curso);
  registros("Curso: notas y preguntas marcadas", c.avance_curso);
  registros("Documentos", c.documentos);
  poner("Archivos adjuntos", lista(c.adjuntos).map((a) => cad(a.mime) + " · " + cad(a.bytes) + " bytes"));
  registros("Diario", rc.diario);
  registros("Estudio", rc.estudio);
  registros("Sesiones profundas", rc.sesiones);
  registros("Sesiones cortas", rc.sesion_corta);
  registros("Sueño y ánimo", rc.bienestar);
  poner("Tareas vistas", lista(c.tareas_vistas).map((t) => "Tarea " + cad(t.tarea_id)));
  poner("Respuestas a tareas de validación", lista(c.respuestas_validacion).map((t) => "Tarea " + cad(t.tarea_id) + ": " + unaLinea(t.texto)));
  poner("Retiros confirmados", lista(c.retiros_confirmados).map((t) => "Permiso " + cad(t.permiso_id)));
  poner("Retiros pedidos", lista(c.retiros).map(lineaRetiro));
  poner("Bitácora del periodo", lista(c.bitacora_tramo).map((e) =>
    cad(e.secuencia) + " · " + cad(e.accion) + " · " + cad(esObjeto(e.objeto) ? e.objeto.coleccion : "") + " · " + cad(e.cuando).slice(0, 10)));
  if (esObjeto(paquete) && paquete.tipo === "semanal") {
    poner("Lo que no sale de tu aparato", [
      "Videos y simulador.",
      "Claves del aparato.",
      "Respaldo completo.",
      "Lo que no marcaste ni permitiste."
    ]);
  }
  if (!secciones.length) secciones.push({ seccion: "Paquete", lineas: ["No hay nada para enviar."] });
  return secciones;
}

/** Huella de lo que la persona vio: la vista previa más el contenido. Es la «confirmación» que pide `sellar`. */
export function huellaVista(paquete) {
  return huellaDe({ vista: vistaPrevia(paquete), contenido: esObjeto(paquete) ? paquete.contenido : null });
}

// ---------------------------------------------------------------- sobre: sellar y abrir

function aadDe(sobre) {
  const base = { formato: sobre.formato, version: sobre.version, modo: sobre.modo };
  if (sobre.modo === "par") base.efimera = sobre.derivacion.efimera;
  return canonico(base);
}

const esJwk = (j) => esObjeto(j) && j.kty === "EC" && j.crv === "P-256" && typeof j.x === "string" && typeof j.y === "string";

function largoBase64(s) {
  try {
    return deBase64(s).length;
  } catch {
    return -1;
  }
}

/** Forma del sobre. Devuelve { ok, errores }. */
export function validarSobre(x) {
  const errores = [];
  const falla = (m) => errores.push(m);
  if (!esObjeto(x)) return { ok: false, errores: ["El sobre debe ser un objeto."] };
  if (tieneClaveProhibida(x) || tieneClaveProhibida(x.derivacion) || tieneClaveProhibida(x.firma)) return { ok: false, errores: ["El sobre trae una clave no permitida."] };
  if (x.formato !== FORMATO_SOBRE) falla("El formato del sobre no es de esta aplicación.");
  if (x.version !== VERSION_SOBRE) falla("La versión del sobre no se reconoce.");
  if (!MODOS_SOBRE.includes(x.modo)) falla("El modo del sobre no es válido.");
  if (largoBase64(x.vector) !== 12) falla("El vector no es válido.");
  if (largoBase64(x.cifrado) < 16) falla("El contenido cifrado no es válido.");
  const d = x.derivacion;
  if (!esObjeto(d)) falla("Falta la derivación de la clave.");
  else if (x.modo === "frase") {
    if (d.algoritmo !== ALGORITMO_DERIVACION_FRASE) falla("El algoritmo de derivación no se reconoce.");
    if (!Number.isInteger(d.iteraciones) || d.iteraciones < ITERACIONES_MINIMAS || d.iteraciones > MAX_ITERACIONES) falla("Las iteraciones no son válidas.");
    if (largoBase64(d.sal) < LARGO_SAL) falla("La sal no es válida.");
    if (x.firma !== undefined) falla("Un sobre con frase no lleva firma.");
  } else if (x.modo === "par") {
    if (d.algoritmo !== ALGORITMO_ACUERDO) falla("El algoritmo de acuerdo no se reconoce.");
    if (!esJwk(d.efimera)) falla("La clave efímera no es válida.");
    if (largoBase64(d.sal) < LARGO_SAL) falla("La sal no es válida.");
    const f = x.firma;
    if (!esObjeto(f) || f.algoritmo !== ALGORITMO_FIRMA || typeof f.huella_clave !== "string" || !RE_HEX64.test(f.huella_clave) || typeof f.valor !== "string") {
      falla("Falta la firma o no es válida.");
    }
  }
  return { ok: errores.length === 0, errores };
}

function exigirVista(paquete, o) {
  if (!esObjeto(o) || typeof o.vista_confirmada !== "string" || o.vista_confirmada !== huellaVista(paquete)) throw fallo("SIN_VISTA_PREVIA");
}

/**
 * Cifra el paquete y lo envuelve en un sobre. Sin vista previa confirmada no hay sobre:
 * `opciones.vista_confirmada` debe ser `huellaVista(paquete)` del paquete tal como se mostró.
 * claves: { frase, iteraciones? }  (etapa 1)
 *     o  { modo: "par", para: JWK de acuerdo del destinatario, firmar: (texto) => Promise<string>, huella_firma }  (etapa 2)
 */
export async function sellar(paquete, claves, subtle, azar, opciones) {
  const v = validarPaquete(paquete);
  if (!v.ok) throw fallo("PAQUETE_INVALIDO", v.errores);
  if (paquete.tipo === "traslado") throw fallo("TIPO_NO_SOPORTADO");
  exigirVista(paquete, opciones);
  const k = esObjeto(claves) ? claves : {};
  const modo = k.modo === "par" ? "par" : typeof k.frase === "string" ? "frase" : "";
  const sal = bytesAlAzar(LARGO_SAL, azar);
  let sobre;
  let clave;
  if (modo === "frase") {
    const iteraciones = k.iteraciones === undefined ? ITERACIONES_FRASE : k.iteraciones;
    if (!Number.isInteger(iteraciones) || iteraciones < ITERACIONES_MINIMAS || iteraciones > MAX_ITERACIONES) throw fallo("ITERACIONES_INSUFICIENTES");
    clave = await derivarDeFrase(k.frase, sal, iteraciones, subtle);
    sobre = {
      formato: FORMATO_SOBRE, version: VERSION_SOBRE, modo,
      derivacion: { algoritmo: ALGORITMO_DERIVACION_FRASE, iteraciones, sal: aBase64(sal) }
    };
  } else if (modo === "par") {
    if (!esJwk(k.para) || typeof k.firmar !== "function" || typeof k.huella_firma !== "string" || !RE_HEX64.test(k.huella_firma)) throw fallo("CLAVES_INVALIDAS");
    if (paquete.destinatario && paquete.destinatario.huella_clave &&
      paquete.destinatario.huella_clave !== (await huellaClavePublica(k.para, subtle))) throw fallo("DESTINATARIO_NO_COINCIDE");
    if (paquete.emisor.huella_clave && paquete.emisor.huella_clave !== k.huella_firma) throw fallo("EMISOR_NO_COINCIDE");
    const efimera = await generarParAcuerdo(subtle);
    clave = await derivarClaveAcuerdo(efimera.privada, k.para, sal, subtle);
    sobre = {
      formato: FORMATO_SOBRE, version: VERSION_SOBRE, modo,
      derivacion: { algoritmo: ALGORITMO_ACUERDO, efimera: efimera.publica, sal: aBase64(sal) }
    };
  } else {
    throw fallo("CLAVES_INVALIDAS");
  }
  const cifrado = await cifrar(canonico(paquete), clave, subtle, azar, aadDe(sobre));
  sobre.vector = cifrado.vector;
  sobre.cifrado = cifrado.cifrado;
  if (modo === "par") {
    sobre.firma = { algoritmo: ALGORITMO_FIRMA, huella_clave: k.huella_firma, valor: await k.firmar(canonico(sobre)) };
  }
  return sobre;
}

/** Texto del archivo `.atp`. */
export function sobreATexto(sobre) {
  return JSON.stringify(sobre);
}

/** Lee el texto de un archivo `.atp`. Falla con SOBRE_INVALIDO si no es un sobre. */
export function textoASobre(texto) {
  if (typeof texto !== "string" || texto.length > MAX_BYTES_SOBRE) throw fallo("SOBRE_INVALIDO");
  let x;
  try {
    x = JSON.parse(texto);
  } catch {
    throw fallo("SOBRE_INVALIDO");
  }
  const v = validarSobre(x);
  if (!v.ok) throw fallo("SOBRE_INVALIDO", v.errores);
  return x;
}

/**
 * Estado de la secuencia frente al último paquete recibido del mismo emisor: ok, salto, repetido o previo_distinto.
 * Un salto o una repetición se avisan; no bloquean. `ultimo`: { secuencia, huella_sobre } o null.
 */
export function revisarSecuencia(paquete, ultimo) {
  const seq = paquete.secuencia;
  if (!esObjeto(ultimo)) {
    return seq === 1 && paquete.previo === HUELLA_CEROS
      ? { estado: "ok", texto: "Es el primer paquete de este emisor." }
      : { estado: "salto", texto: "Este paquete no es el primero y no se tiene el anterior. Puede faltar uno." };
  }
  if (seq <= ultimo.secuencia) return { estado: "repetido", texto: "Este paquete ya se había recibido o es anterior a otro que ya se recibió." };
  if (seq > ultimo.secuencia + 1) return { estado: "salto", texto: "Falta al menos un paquete entre el último recibido y este." };
  if (paquete.previo !== ultimo.huella_sobre) return { estado: "previo_distinto", texto: "El paquete anterior que este indica no es el que se recibió." };
  return { estado: "ok", texto: "Sigue al último paquete recibido." };
}

/**
 * Abre un sobre: descifra, comprueba la firma si la hay, valida el paquete y compara el manifiesto.
 * claves: { frase }  (etapa 1)  o  { derivar: (efimera, sal) => Promise<CryptoKey>, publicaFirma?: JWK del emisor }  (etapa 2)
 * opciones: { ultimo: { secuencia, huella_sobre } }
 * Falla con DESCIFRADO_FALLIDO si la clave no es la correcta o si cualquier byte cambió.
 * Devuelve { paquete, firma_valida, firma, manifiesto, secuencia, huella_sobre, modo }.
 */
export async function abrir(sobre, claves, subtle, opciones) {
  const vs = validarSobre(sobre);
  if (!vs.ok) throw fallo("SOBRE_INVALIDO", vs.errores);
  const k = esObjeto(claves) ? claves : {};
  let clave;
  if (sobre.modo === "frase") {
    if (typeof k.frase !== "string" || k.frase === "") throw fallo("FRASE_INVALIDA");
    clave = await derivarDeFrase(k.frase, deBase64(sobre.derivacion.sal), sobre.derivacion.iteraciones, subtle);
  } else {
    if (typeof k.derivar !== "function") throw fallo("CLAVES_INVALIDAS");
    clave = await k.derivar(sobre.derivacion.efimera, deBase64(sobre.derivacion.sal));
  }
  const texto = await descifrar({ vector: sobre.vector, cifrado: sobre.cifrado }, clave, subtle, aadDe(sobre));
  let paquete;
  try {
    paquete = JSON.parse(texto);
  } catch {
    throw fallo("PAQUETE_INVALIDO");
  }
  const errores = validarEstructura(paquete);
  if (errores.length) throw fallo("PAQUETE_INVALIDO", errores);

  let firma = "sin_firma";
  if (sobre.modo === "par") {
    if (!esJwk(k.publicaFirma)) firma = "sin_clave";
    else {
      const { firma: f, ...sinFirma } = sobre;
      const coincide = (await huellaClavePublica(k.publicaFirma, subtle)) === f.huella_clave && paquete.emisor.huella_clave === f.huella_clave;
      firma = coincide && (await verificarFirma(canonico(sinFirma), f.valor, k.publicaFirma, subtle)) ? "valida" : "invalida";
    }
  }
  const o = esObjeto(opciones) ? opciones : {};
  return {
    paquete,
    firma_valida: firma === "valida",
    firma,
    manifiesto: comprobarManifiesto(paquete),
    secuencia: revisarSecuencia(paquete, o.ultimo === undefined ? null : o.ultimo),
    huella_sobre: huellaSobre(sobre),
    modo: sobre.modo
  };
}

// ---------------------------------------------------------------- lo que llega

/**
 * Objetos de un paquete semanal escritos por el psicólogo. Solo se aceptan si su huella es la que el psicólogo ya tiene.
 * conocidas: { "coleccion/id": huella }. Devuelve { coinciden, no_coinciden } con "coleccion/id".
 */
export function objetosDelPsicologo(paquete, conocidas) {
  const sabidas = esObjeto(conocidas) ? conocidas : {};
  const coinciden = [];
  const noCoinciden = [];
  for (const { coleccion, registro } of objetosDeContenido(esObjeto(paquete) ? paquete.contenido : null)) {
    if (registro.autor !== "psicologo") continue;
    const k = coleccion + "/" + registro.id;
    (tieneProp(sabidas, k) && sabidas[k] === huellaDe(registro) ? coinciden : noCoinciden).push(k);
  }
  return { coinciden: coinciden.sort(), no_coinciden: noCoinciden.sort() };
}

function prepararObjeto(coleccion, r, paquete) {
  switch (coleccion) {
    case "recomendacion": return { ...r, estado: "recibida", ingresada_por: "psicologo", paquete_origen: paquete.id };
    case "cita": return { ...r, estado: "propuesta" };
    case "tarea": return { ...r, estado: "propuesta", origen: "psicologo" };
    case "conclusion": return { ...r, ingresada_por: "psicologo" };
    case "aplicacion_test": {
      const conResultado = r.estado === "con_resultado" && (unaLinea(r.resultado_psicologo) !== "" || unaLinea(r.valor_psicologo) !== "");
      return { ...r, estado: conResultado ? "con_resultado" : "asignada", ingresado_por: "psicologo" };
    }
    case "documento": return { ...r, clase: "material_psicologo" };
    default: return { ...r };
  }
}

/**
 * Revisa una devolución sin guardar nada. Todo objeto entra como propuesta o recepción; el autor debe ser el psicólogo;
 * todo pasa por la validación de su colección; una tarea de práctica sobre carga pesada o sobre medicación no se crea:
 * queda como texto para la sesión.
 * Devuelve { aceptados: { coleccion: [registros] }, rechazados: [{ coleccion, id, motivo }], para_sesion: [texto],
 *   tareas_vistas: [id], respuestas_validacion: [{ tarea_id, texto }], retiros_confirmados: [permiso_id], manifiesto, adjuntos }.
 */
export function clasificarDevolucion(paquete) {
  if (!esObjeto(paquete) || paquete.tipo !== "devolucion") throw fallo("TIPO_INVALIDO");
  const aceptados = {};
  const rechazados = [];
  const paraSesion = [];
  for (const { coleccion, registro } of objetosDeContenido(paquete.contenido)) {
    const id = cad(registro.id);
    if (registro.autor !== "psicologo") { rechazados.push({ coleccion, id, motivo: "El autor no es el psicólogo." }); continue; }
    const r = prepararObjeto(coleccion, registro, paquete);
    const v = validarCualquiera(coleccion, r);
    if (v.ok) {
      (aceptados[coleccion] = aceptados[coleccion] || []).push(v.registro);
      continue;
    }
    if (coleccion === "tarea" && !validarTarea(r).ok && validarTarea({ ...r, tipo: "llevar_a_sesion" }).ok) {
      paraSesion.push(unaLinea(r.titulo));
      continue;
    }
    rechazados.push({ coleccion, id, motivo: v.errores.join(" ") });
  }
  const c = esObjeto(paquete.contenido) ? paquete.contenido : {};
  const adjuntos = [];
  for (const a of lista(c.adjuntos)) {
    const b = bytesDeAdjunto(a);
    if (b && a.huella === hex(sha256Bytes(b)) && a.bytes === b.length) adjuntos.push({ adjunto_id: a.adjunto_id, mime: a.mime, bytes: b.length, huella: a.huella, base64: a.base64 });
    else rechazados.push({ coleccion: "adjunto", id: cad(a.adjunto_id), motivo: "La huella del adjunto no coincide." });
  }
  return {
    aceptados,
    rechazados,
    para_sesion: paraSesion,
    tareas_vistas: lista(c.tareas_vistas).map((t) => cad(t.tarea_id)).filter(Boolean),
    respuestas_validacion: lista(c.respuestas_validacion).filter((t) => typeof t.tarea_id === "string" && typeof t.texto === "string")
      .map((t) => ({ tarea_id: t.tarea_id, texto: t.texto })),
    retiros_confirmados: lista(c.retiros_confirmados).map((t) => cad(t.permiso_id)).filter((x) => x.startsWith("k_")),
    manifiesto: comprobarManifiesto(paquete),
    adjuntos
  };
}

/**
 * Aplica una devolución: guarda lo aceptado con `escritor.guardar(coleccion, registro, accion)` (la única vía de escritura).
 * Nunca toca los ajustes ni crea tareas por su cuenta: las tareas entran como propuesta.
 * Devuelve lo mismo que `clasificarDevolucion`, más `guardados` (cuántos por colección).
 */
export async function aplicarDevolucion(paquete, escritor) {
  if (!esObjeto(escritor) || typeof escritor.guardar !== "function") throw fallo("ESCRITOR_INVALIDO");
  const clasificado = clasificarDevolucion(paquete);
  const guardados = {};
  for (const coleccion of Object.keys(clasificado.aceptados)) {
    for (const r of clasificado.aceptados[coleccion]) {
      let res;
      try {
        res = await escritor.guardar(coleccion, r, "recibir_devolucion");
      } catch {
        res = { ok: false, errores: ["No se pudo guardar."] };
      }
      if (res && res.ok) guardados[coleccion] = (guardados[coleccion] || 0) + 1;
      else clasificado.rechazados.push({ coleccion, id: cad(r.id), motivo: Array.isArray(res && res.errores) ? res.errores.join(" ") : "No se pudo guardar." });
    }
  }
  return { ...clasificado, guardados };
}

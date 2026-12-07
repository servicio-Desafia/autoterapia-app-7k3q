// ui-plan.js — Plan y tareas, Recomendaciones, Compartir con el psicólogo y Bitácora (propietario: UI-PLAN).
// Las vistas reciben todo por el contexto: no importan el almacén, no usan red y no escriben en él
// por su cuenta: toda escritura pasa por contexto.escritor.guardar(coleccion, registro, accion).
// Todo texto entra con textContent y los nodos se crean con createElement.
// El mapa ubica temas y no califica: no hay conteos, proporciones ni comparaciones entre semanas.
// Importar el módulo no toca el navegador.

import { TEXTOS, NIVELES, conPsicologo } from "./datos.js";
import { hoy, sumarDias, nuevoId, esCargaPesada, reglaPausa, normalizarConfig } from "./logica.js";
import {
  TIPOS_TAREA, PARAMETROS_AJUSTABLES,
  validarPlan, validarFase, validarTarea, validarEntrega, validarPermiso,
  transicionValida, tareasDeLaSemana, tareasDeSistema, bloqueoPorPausa,
  recomendacionATarea, filtrarCompartible, instanciarPlantilla
} from "./plan.js";
import { TEXTOS_RESULTADO } from "./taller-datos.js";
import { idDesdeReferencia } from "./taller.js";
import { revisarTextoLibre } from "./ui-crisis.js";

// ---------------------------------------------------------------- constantes

export const VISTAS_PLAN = Object.freeze(["plan", "recomendaciones", "compartir", "bitacora"]);
export const VERSION_TEXTO_CONSENTIMIENTO = "consentimiento-v1";
export const MAX_LINEAS_BITACORA = 50;

/** Acciones que esta pantalla le pasa al escritor (quedan en la bitácora, sin contenido). */
export const ACCIONES_PLAN = Object.freeze({
  crear: "crear",
  cambiar_estado: "cambiar_estado",
  cerrar: "cerrar",
  entregar: "entregar_tarea",
  marcar_leida: "marcar_leida",
  aceptar_recomendacion: "aceptar_recomendacion",
  convertir_en_tarea: "convertir_en_tarea",
  no_aplicar_recomendacion: "no_aplicar_recomendacion",
  aplicar_parametro: "aplicar_parametro",
  otorgar_permiso: "otorgar_permiso",
  revocar_permiso: "revocar_permiso",
  compartir_entrega: "marcar_entrega_compartir",
  quitar_compartir_entrega: "quitar_entrega_compartir"
});

const TXT_SIN_ESCRITOR = "Este aparato no puede guardar cambios ahora.";
const TXT_NO_GUARDO = "No se pudo guardar. Intenta de nuevo.";
const TXT_SOLO_PERSONA = "Esta pantalla es de la persona que usa la aplicación.";

const TXT_CONSENTIMIENTO = [
  "Compartir es voluntario. Puedes decir que no y la aplicación sigue igual.",
  "Solo sale lo que ves en la vista previa. Puedes quitar una sección o una línea; al quitar una línea sale el registro completo al que pertenece.",
  "Revocar no borra lo que ya recibió {psicologo}. Se le pide que lo retire.",
  "Esto no es un canal de urgencias."
];

const PALABRAS_ESTADO_TAREA = {
  propuesta: "Propuesta", aceptada: "Aceptada", en_curso: "En curso", entregada: "Entregada",
  vista_por_psicologo: "Vista por {psicologo}", cerrada: "Cerrada", pospuesta: "Pospuesta", descartada: "Descartada"
};
const PALABRAS_TIPO_TAREA = {
  practica: "Práctica", estudio: "Estudio", sesion_corta: "Sesión corta", sesion_profunda: "Sesión profunda",
  ensayo_simulador: "Ensayo del simulador", conversacion: "Conversación", llevar_a_sesion: "Para llevar a la sesión",
  validacion: "Para validar", otra: "Otra"
};
const PALABRAS_ESTADO_PLAN = { borrador: "Borrador", activo: "Activo", en_pausa: "En pausa", cerrado: "Cerrado" };
const PALABRAS_ESTADO_FASE = { por_iniciar: "Por iniciar", en_curso: "En curso", cerrada: "Cerrada" };
const PALABRAS_ESTADO_REC = {
  recibida: "Recibida", leida: "Leída", aceptada: "Aceptada", convertida_en_tarea: "Convertida en tarea", no_aplicada: "No se aplicó"
};
const PALABRAS_CLASE_REC = {
  indicacion: "Indicación", ajuste_de_parametro: "Ajuste de un valor", pausa: "Pausa", observacion: "Observación"
};
const PALABRAS_PARAMETRO = {
  umbral_pico_lpm: "Umbral de pico de pulso",
  pausa_sesiones_consecutivas: "Sesiones seguidas para la pausa",
  pausa_dias_bienestar: "Días de sueño o ánimo bajos para la pausa",
  bienestar_umbral_bajo: "Valor que se toma como bajo en sueño y ánimo"
};

// ---------------------------------------------------------------- utilidades puras

const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const cad = (x) => (x === null || x === undefined ? "" : String(x));
const lista = (a) => (Array.isArray(a) ? a.filter(esObjeto) : []);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

function esFecha(s) {
  if (typeof s !== "string" || !RE_FECHA.test(s)) return false;
  const d = new Date(0);
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), dia = Number(s.slice(8, 10));
  d.setUTCFullYear(y, m - 1, dia);
  return d.getUTCFullYear() === y && d.getUTCMonth() === m - 1 && d.getUTCDate() === dia;
}

function plano(t) {
  return cad(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function conRaiz(texto, raices) {
  const t = plano(texto);
  return raices.some((r) => {
    let i = t.indexOf(r);
    while (i !== -1) {
      if (i === 0 || !/[a-z]/.test(t[i - 1])) return true;
      i = t.indexOf(r, i + 1);
    }
    return false;
  });
}

const RAICES_MEDICACION = ["medicaci", "medicament", "pastilla", "psiquiatr", "antidepres", "ansiolit", "farmac", "dosis", "tratante"];
const RAICES_CARGA = ["verguenza", "culpa", "apatia", "sufrimiento", "avergonz", "sufr", "apati"];

/** true si el texto habla de medicación o de atención psiquiátrica: eso se conversa con el psicólogo y con el profesional que trata. */
export function tocaMedicacion(texto) {
  return conRaiz(texto, RAICES_MEDICACION);
}

/** true si el texto toca vergüenza, culpa, apatía o sufrimiento. */
export function tocaCargaPesada(texto) {
  return conRaiz(texto, RAICES_CARGA);
}

function recortar(texto, max) {
  const t = cad(texto).replace(/\s*[\r\n]+\s*/g, " ").trim();
  return t.length > max ? t.slice(0, max).trimEnd() + "…" : t;
}

function fechaHoraLocal(iso) {
  const d = new Date(cad(iso));
  if (Number.isNaN(d.getTime())) return cad(iso).slice(0, 16).replace("T", " ");
  return hoy(d) + " " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

function ordenarPorFecha(arr, desc) {
  return arr.slice().sort((a, b) => {
    const r = cmp(cad(a.fecha || a.creado), cad(b.fecha || b.creado)) || cmp(cad(a.id), cad(b.id));
    return desc ? -r : r;
  });
}

class ErrorUI extends Error {
  constructor(errores) {
    super("ERROR_UI");
    this.errores = errores;
  }
}

// ---------------------------------------------------------------- lógica de la pantalla (sin DOM)

/**
 * Reparte las tareas en cuatro listas, cada una en una sola: «Esta semana», «Siguen», «Para conversar» y «Cerradas».
 * Una fecha acordada que pasó manda la tarea a «Para conversar», sin alerta. No cuenta nada.
 */
export function clasificarTareas(tareas, hoyISO) {
  const h = esFecha(hoyISO) ? hoyISO : hoy();
  const todas = lista(tareas).slice().sort((a, b) =>
    cmp(cad(a.fecha_sugerida) || "9999-99-99", cad(b.fecha_sugerida) || "9999-99-99") || cmp(cad(a.id), cad(b.id)));
  const sem = tareasDeLaSemana(todas, h);
  const hechas = new Set(sem.hechas.map((t) => t.id));
  const conversar = new Set(sem.para_conversar.map((t) => t.id));
  const siguen = new Set(sem.siguen.map((t) => t.id));
  const fin = sumarDias(h, 6);
  const salida = { esta_semana: [], siguen: [], para_conversar: [], cerradas: [] };
  for (const t of todas) {
    if (hechas.has(t.id)) salida.esta_semana.push(t);
    else if (conversar.has(t.id)) salida.para_conversar.push(t);
    else if (siguen.has(t.id)) {
      const f = t.fecha_sugerida;
      if (t.estado === "en_curso" || (esFecha(f) && f >= h && f <= fin)) salida.esta_semana.push(t);
      else salida.siguen.push(t);
    } else salida.cerradas.push(t);
  }
  return salida;
}

/** Tipos de tarea que se pueden elegir. Con un tema de carga pesada solo queda «llevar a la sesión». */
export function tiposPermitidos(nivel) {
  if (esCargaPesada(cad(nivel))) return ["llevar_a_sesion"];
  return TIPOS_TAREA.filter((t) => t !== "validacion");
}

const ETIQUETAS_ACCION = {
  aceptada: "Aceptar", en_curso: "Empezar", pospuesta: "Dejar para conversar", cerrada: "Cerrar", descartada: "Descartar"
};

/**
 * Botones de estado que ofrece una tarea. Con la regla de pausa activa, las sesiones profundas no se pueden iniciar:
 * solo se pueden dejar para conversar o descartar. «Dejar una entrega» va aparte (abre el formulario).
 */
export function accionesDeTarea(tarea, rol, resultadoPausa) {
  const t = esObjeto(tarea) ? tarea : {};
  const quien = rol === "psicologo" ? "psicologo" : "persona";
  const bloqueada = bloqueoPorPausa(t, resultadoPausa);
  const salida = [];
  for (const a of ["aceptada", "en_curso", "pospuesta", "cerrada", "descartada"]) {
    if (!transicionValida("tarea", t.estado, a, quien)) continue;
    if (bloqueada && (a === "aceptada" || a === "en_curso")) continue;
    salida.push({ a, etiqueta: ETIQUETAS_ACCION[a] });
  }
  const puedeEntregar = transicionValida("tarea", t.estado, "entregada", quien) && !bloqueada;
  return { estados: salida, puede_entregar: puedeEntregar, bloqueada };
}

/**
 * Arma y valida una tarea hecha por la persona. valores: { titulo, detalle, tipo, nivel, fecha_sugerida, plan_id, fase_id, evidencia_esperada }.
 * Si el tema es de carga pesada (o el texto toca medicación) no se crea como práctica a solas:
 * devuelve ofrecer_llevar_a_sesion y la alternativa lista para guardar.
 * opciones: { ahora, id, aparato, psicologo }.
 */
export function armarTarea(valores, opciones) {
  const v = esObjeto(valores) ? valores : {};
  const o = esObjeto(opciones) ? opciones : {};
  const ahora = o.ahora instanceof Date && !Number.isNaN(o.ahora.getTime()) ? o.ahora : new Date();
  const iso = ahora.toISOString();
  const P = typeof o.psicologo === "string" ? o.psicologo : undefined;
  const nivel = typeof v.nivel === "string" ? v.nivel : "";
  const registro = {
    id: typeof o.id === "string" && o.id ? o.id : nuevoId("t_"),
    creado: iso, modificado: iso, version: 1, autor: "persona", aparato: cad(o.aparato),
    plan_id: cad(v.plan_id), fase_id: cad(v.fase_id),
    titulo: cad(v.titulo), detalle: cad(v.detalle),
    origen: "persona", responsable: "persona", tipo: cad(v.tipo), estado: "aceptada",
    fecha_propuesta: hoy(ahora), fecha_sugerida: cad(v.fecha_sugerida),
    recomendacion_id: "", referencia: "", evidencia_esperada: cad(v.evidencia_esperada), sesion_id: "", modulo_id: ""
  };
  const r = validarTarea(registro, { nivel });
  if (r.ok) return { ok: true, errores: [], registro: r.registro, ofrecer_llevar_a_sesion: false, alternativa: null };
  const alt = validarTarea({ ...registro, tipo: "llevar_a_sesion" }, { nivel });
  const errores = r.errores.map((e) => {
    if (e.startsWith("Lo que toca medicación")) return conPsicologo(TEXTOS.medicacion_remision, P);
    if (e.startsWith("La carga pesada")) return conPsicologo(TEXTOS.carga_pesada_sin_practica, P);
    return e;
  });
  const ofrecer = alt.ok && registro.tipo !== "llevar_a_sesion";
  return { ok: false, errores, registro: null, ofrecer_llevar_a_sesion: ofrecer, alternativa: ofrecer ? alt.registro : null };
}

/** Arma y valida la entrega de una tarea: una nota corta, y si la persona quiere, marcada para compartir. */
export function armarEntrega(valores, opciones) {
  const v = esObjeto(valores) ? valores : {};
  const o = esObjeto(opciones) ? opciones : {};
  const ahora = o.ahora instanceof Date && !Number.isNaN(o.ahora.getTime()) ? o.ahora : new Date();
  const iso = ahora.toISOString();
  if (!cad(v.nota).trim()) return { ok: false, errores: ["Escribe una nota corta para dejar la entrega."], registro: null };
  return validarEntrega({
    id: typeof o.id === "string" && o.id ? o.id : nuevoId("g_"),
    creado: iso, modificado: iso, version: 1, autor: "persona", aparato: cad(o.aparato),
    tarea_id: cad(v.tarea_id), fecha: hoy(ahora), nota: cad(v.nota), clase: "nota",
    documento_ids: [], compartir: v.compartir === true ? "si" : "", vinculos: []
  });
}

/**
 * Entrega que nace del retorno del Taller. info es lo que devuelve el Taller al volver de una práctica
 * ligada a la tarea: { referencia: "taller:<id>", retorno: { resultado, ... }, nota }.
 * Las cuatro descripciones son las del Taller (la hice completa, a medias, la detuve, hoy no la hice): sin escala ni conteo.
 * Devuelve { ok, errores, registro, marcar_entregada }: solo «completa» pasa la tarea a entregada.
 */
export function armarEntregaDeRetorno(info, tarea, opciones) {
  const i = esObjeto(info) ? info : {};
  const t = esObjeto(tarea) ? tarea : {};
  const retorno = esObjeto(i.retorno) ? i.retorno : null;
  const descripcion = retorno ? TEXTOS_RESULTADO[retorno.resultado] : undefined;
  if (typeof descripcion !== "string") return { ok: false, errores: ["El retorno del Taller no es válido."], registro: null, marcar_entregada: false };
  if (idDesdeReferencia(i.referencia) === null || (cad(t.referencia) && t.referencia !== i.referencia)) {
    return { ok: false, errores: ["El retorno no corresponde a esta tarea."], registro: null, marcar_entregada: false };
  }
  const nota = cad(i.nota).trim() || (descripcion + ".");
  const r = armarEntrega({ tarea_id: t.id, nota, compartir: false }, opciones);
  return { ok: r.ok, errores: r.errores, registro: r.registro, marcar_entregada: r.ok && retorno.resultado === "completa" };
}

/** «Vigente», «Vencido» o «Revocado». Un permiso por periodo vence cuando termina su periodo. */
export function estadoPermiso(permiso, hoyISO) {
  const p = esObjeto(permiso) ? permiso : {};
  if (cad(p.revocado)) return "Revocado";
  const h = esFecha(hoyISO) ? hoyISO : hoy();
  if (p.alcance === "periodo" && esFecha(p.hasta) && p.hasta < h) return "Vencido";
  return "Vigente";
}

const SUSTANTIVOS = {
  plan: "un plan", fase: "una fase", tarea: "una tarea", recomendacion: "una recomendación", entrega: "una entrega",
  permiso: "un permiso para compartir", pares: "la clave de un aparato", cita: "una cita",
  sesion_psicologo: "una sesión con {psicologo}", conclusion: "una conclusión", seguimiento: "un seguimiento",
  documento: "un documento", modulo_curso: "un módulo del curso", instrumento: "un instrumento", aplicacion_test: "un test",
  paquete: "un paquete"
};
const FRASES_EXACTAS = {
  inicio_cadena: "Se inició la bitácora de este aparato.",
  armar_paquete: "Se armó un paquete.",
  sellar_paquete: "Se selló un paquete.",
  enviar_paquete: "Se envió un paquete.",
  abrir_paquete: "Se abrió un paquete.",
  importar_paquete: "Se importó un paquete.",
  exportar_ics: "Se exportó una cita al calendario.",
  migrar: "Se actualizó la versión de los datos.",
  importar_respaldo: "Se importó un respaldo.",
  resolver_conflicto: "Se resolvió un conflicto entre dos copias.",
  aplicar_parametro: "Se aplicó un valor propuesto por {psicologo}.",
  confirmar_clave: "Se confirmó la clave de un aparato.",
  otorgar_permiso: "Se otorgó un permiso para compartir.",
  revocar_permiso: "Se revocó un permiso para compartir.",
  marcar_entrega_compartir: "Se marcó una entrega para compartir.",
  quitar_entrega_compartir: "Se quitó la marca de compartir de una entrega.",
  convertir_en_tarea: "Se convirtió una recomendación en tarea.",
  aceptar_recomendacion: "Se aceptó una recomendación.",
  no_aplicar_recomendacion: "Se dejó escrito por qué una recomendación no se aplica.",
  marcar_leida: "Se leyó una recomendación.",
  entregar_tarea: "Se dejó una entrega en una tarea."
};
const VERBOS = [
  ["cambiar_estado", "Se cambió el estado de"], ["crear", "Se creó"], ["confirmar", "Se confirmó"],
  ["cancelar", "Se canceló"], ["reprogramar", "Se reprogramó"], ["cerrar", "Se cerró"], ["marcar", "Se marcó"],
  ["registrar", "Se registró"], ["agregar", "Se agregó"], ["eliminar", "Se eliminó"], ["aceptar", "Se aceptó"],
  ["asignar", "Se asignó"], ["entregar", "Se entregó"], ["anular", "Se anuló"], ["cargar", "Se cargó"],
  ["vincular", "Se vinculó"], ["reemplazar", "Se reemplazó"], ["anotar", "Se anotó"]
];

/** Una entrada de la bitácora en palabras. No muestra identificadores ni huellas. */
export function fraseBitacora(entrada, psicologo) {
  const e = esObjeto(entrada) ? entrada : {};
  const accion = cad(e.accion);
  if (Object.prototype.hasOwnProperty.call(FRASES_EXACTAS, accion)) return conPsicologo(FRASES_EXACTAS[accion], psicologo);
  const col = esObjeto(e.objeto) ? cad(e.objeto.coleccion) : "";
  const sust = Object.prototype.hasOwnProperty.call(SUSTANTIVOS, col) ? SUSTANTIVOS[col] : "un registro";
  for (const [pref, pasado] of VERBOS) {
    if (accion === pref || accion.startsWith(pref + "_")) {
      return conPsicologo(pasado + " " + sust + ".", psicologo);
    }
  }
  return conPsicologo("Se registró un cambio en " + sust + ".", psicologo);
}

function quienEnPalabras(quien, psicologo) {
  if (quien === "persona") return "Tú";
  if (quien === "psicologo") return cad(psicologo) || "Tu psicólogo";
  return "La aplicación";
}

const SECCIONES_LOCALES = [
  ["plan", "Plan"], ["fase", "Fases"], ["tarea", "Tareas"], ["recomendacion", "Recomendaciones y tu respuesta"],
  ["entrega", "Entregas"], ["cita", "Citas"], ["sesion_psicologo", "Sesiones con {psicologo}"],
  ["conclusion", "Conclusiones"], ["seguimiento", "Seguimientos"], ["documento", "Documentos"],
  ["aplicacion_test", "Tests entregados"], ["diario", "Diario"], ["estudio", "Estudio"],
  ["sesiones", "Sesión profunda"], ["sesion_corta", "Sesión corta"], ["bienestar", "Sueño y ánimo"]
];
const PALABRAS_POR_COLECCION = {
  plan: PALABRAS_ESTADO_PLAN, fase: PALABRAS_ESTADO_FASE, tarea: PALABRAS_ESTADO_TAREA, recomendacion: PALABRAS_ESTADO_REC
};

function lineaLocal(coleccion, r) {
  const base = ["titulo", "tema", "texto", "nota", "observacion", "emocion"].map((k) => recortar(r[k], 160)).find(Boolean) || "Registro";
  const estados = PALABRAS_POR_COLECCION[coleccion];
  const estado = estados && estados[r.estado] ? estados[r.estado] : "";
  return [cad(r.fecha), base, estado].filter(Boolean).join(" · ");
}

const esDeCargaPesada = (r) => esCargaPesada(cad(r.nivel)) || esCargaPesada(cad(r.nivel_inicial)) || esCargaPesada(cad(r.nivel_aparecio));

/**
 * Vista previa de reserva, usada solo cuando el contexto no trae el módulo del paquete.
 * Muestra lo que dejan pasar los permisos vigentes: nunca registros simulados ni videos.
 * opciones: { retirar_carga_pesada, quitar: { secciones: string[], lineas: Array<{seccion, linea}> }, psicologo }.
 */
export function vistaPreviaLocal(datos, permisos, periodo, opciones) {
  const o = esObjeto(opciones) ? opciones : {};
  const P = typeof o.psicologo === "string" ? o.psicologo : undefined;
  const quitar = esObjeto(o.quitar) ? o.quitar : {};
  const sinSecciones = Array.isArray(quitar.secciones) ? quitar.secciones : [];
  const sinLineas = Array.isArray(quitar.lineas) ? quitar.lineas : [];
  const compartible = filtrarCompartible(datos, permisos, periodo || null);
  const bloques = [];
  let retirado = false;
  for (const [col, nombre] of SECCIONES_LOCALES) {
    const seccion = conPsicologo(nombre, P);
    if (sinSecciones.includes(seccion)) continue;
    const lineas = [];
    for (const r of ordenarPorFecha(lista(compartible[col]), false)) {
      if (o.retirar_carga_pesada === true && esDeCargaPesada(r)) { retirado = true; continue; }
      const linea = conPsicologo(lineaLocal(col, r), P);
      if (sinLineas.some((q) => q && q.seccion === seccion && q.linea === linea)) continue;
      lineas.push(linea);
    }
    if (lineas.length) bloques.push({ seccion, lineas });
  }
  if (retirado) bloques.push({ seccion: "Aviso", lineas: ["Se retiró un tema de este paquete."] });
  return bloques;
}

// ---------------------------------------------------------------- ayudas de DOM

function el(doc, etiqueta, clase, texto) {
  const nodo = doc.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto !== undefined && texto !== null) nodo.textContent = String(texto);
  return nodo;
}

function boton(doc, texto, clase, alTocar) {
  const b = el(doc, "button", clase, texto);
  b.type = "button";
  b.addEventListener("click", alTocar);
  return b;
}

function campo(doc, etiqueta, tipo, valor, alCambiar, opciones) {
  const op = opciones || {};
  const lab = el(doc, "label", "pl-campo");
  lab.appendChild(el(doc, "span", "pl-campo-nombre", etiqueta));
  let ctl;
  if (tipo === "area") {
    ctl = el(doc, "textarea", "pl-control");
    ctl.rows = op.filas || 3;
  } else if (tipo === "select") {
    ctl = el(doc, "select", "pl-control");
    for (const par of op.opciones || []) {
      const o = el(doc, "option", "", par[1]);
      o.value = par[0];
      ctl.appendChild(o);
    }
  } else {
    ctl = el(doc, "input", "pl-control");
    ctl.type = tipo;
  }
  if (op.max) ctl.maxLength = op.max;
  ctl.value = valor === undefined || valor === null ? "" : String(valor);
  const aviso = () => alCambiar(ctl.value);
  ctl.addEventListener("input", aviso);
  ctl.addEventListener("change", aviso);
  lab.appendChild(ctl);
  return lab;
}

function casilla(doc, etiqueta, valor, alCambiar) {
  const lab = el(doc, "label", "casilla pl-casilla");
  const ctl = el(doc, "input", "pl-control");
  ctl.type = "checkbox";
  ctl.checked = valor === true;
  ctl.addEventListener("change", () => alCambiar(ctl.checked === true));
  lab.appendChild(ctl);
  lab.appendChild(el(doc, "span", "", etiqueta));
  return lab;
}

/** Ciclo de vida común: pinta, repinta con los datos y las preferencias, y se desmonta. */
function montar(contenedor, contexto, construir) {
  const doc = contenedor.ownerDocument;
  let destruido = false;
  let enfocar = false;
  const pedirFoco = () => { enfocar = true; };

  const U = {
    doc,
    contexto,
    el: (e, c, t) => el(doc, e, c, t),
    boton: (t, c, f) => boton(doc, t, c, f),
    campo: (...a) => campo(doc, ...a),
    casilla: (...a) => casilla(doc, ...a),
    config: () => normalizarConfig(typeof contexto.obtenerConfig === "function" ? contexto.obtenerConfig() : {}),
    t: (texto) => conPsicologo(cad(texto), U.config().psicologo),
    ahora: () => (typeof contexto.ahora === "function" ? contexto.ahora() : new Date()),
    hoyISO: () => hoy(U.ahora()),
    rol: () => (typeof contexto.rol === "function" ? contexto.rol() : "persona"),
    datos: () => (typeof contexto.datos === "function" && esObjeto(contexto.datos()) ? contexto.datos() : {}),
    proceso: () => (typeof contexto.proceso === "function" && esObjeto(contexto.proceso()) ? contexto.proceso() : {}),
    nuevoId: (p) => (typeof contexto.nuevoId === "function" ? contexto.nuevoId(p) : nuevoId(p)),
    foco: pedirFoco,
    // Crisis: se consulta antes de guardar texto libre; nunca bloquea el guardado.
    revisarCrisis: (...textos) => revisarTextoLibre(contexto, doc, "plan", ...textos),
    async escribir(coleccion, registro, accion) {
      const esc = contexto.escritor;
      if (!esc || typeof esc.guardar !== "function") throw new ErrorUI([TXT_SIN_ESCRITOR]);
      let r;
      try {
        r = await esc.guardar(coleccion, registro, accion);
      } catch (e) {
        throw new ErrorUI([TXT_NO_GUARDO]);
      }
      if (!r || r.ok !== true) throw new ErrorUI(Array.isArray(r && r.errores) && r.errores.length ? r.errores : [TXT_NO_GUARDO]);
      return r.registro || registro;
    }
  };

  const vista = construir(U, { repintar: () => pintar() });

  function pintar() {
    if (destruido) return;
    const raiz = el(doc, "div", "pl-raiz");
    if (U.rol() === "psicologo") raiz.appendChild(el(doc, "p", "aviso-neutro pl-aviso", TXT_SOLO_PERSONA));
    else vista.pintar(raiz);
    contenedor.replaceChildren(raiz);
    if (enfocar) {
      enfocar = false;
      const foco = typeof raiz.querySelector === "function" ? raiz.querySelector(".pl-titulo-foco") : null;
      if (foco && typeof foco.focus === "function") foco.focus();
    }
  }

  pintar();

  const bajas = [];
  if (typeof contexto.suscribirDatos === "function") bajas.push(contexto.suscribirDatos(() => pintar()));
  if (typeof contexto.suscribirConfig === "function") bajas.push(contexto.suscribirConfig(() => pintar()));
  if (typeof vista.iniciar === "function") vista.iniciar();

  return {
    recibirRetornoTaller: typeof vista.recibirRetornoTaller === "function" ? (info) => vista.recibirRetornoTaller(info) : undefined,
    destruir() {
      if (destruido) return;
      destruido = true;
      for (const b of bajas) if (typeof b === "function") b();
      if (typeof vista.destruir === "function") vista.destruir();
      contenedor.replaceChildren();
    }
  };
}

/** Bloque de mensajes y errores que comparten las cuatro vistas. */
function pintarMensajes(U, raiz, estado) {
  if (estado.errores.length) {
    const caja = U.el("div", "aviso-neutro pl-errores");
    for (const e of estado.errores) caja.appendChild(U.el("p", "pl-error", U.t(e)));
    raiz.appendChild(caja);
  }
  if (estado.mensaje) raiz.appendChild(U.el("p", "nota pl-mensaje", U.t(estado.mensaje)));
}

function nuevoEstado() {
  return { mensaje: "", errores: [] };
}

function ejecutar(estado, repintar, U, fn) {
  return Promise.resolve()
    .then(fn)
    .then((m) => { estado.mensaje = typeof m === "string" ? m : ""; estado.errores = []; })
    .catch((e) => {
      estado.mensaje = "";
      estado.errores = e instanceof ErrorUI ? e.errores : [TXT_NO_GUARDO];
    })
    .then(() => { U.foco(); repintar(); });
}

// ---------------------------------------------------------------- Plan y tareas

function elegirPlan(planes, idElegido) {
  const todos = lista(planes);
  const elegido = todos.find((p) => p.id === idElegido);
  if (elegido) return elegido;
  const orden = todos.slice().sort((a, b) => cmp(cad(b.creado), cad(a.creado)));
  return orden.find((p) => p.estado !== "cerrado") || orden[0] || null;
}

function faseSugerida(fases) {
  const ordenadas = lista(fases).slice().sort((a, b) => (a.orden || 0) - (b.orden || 0));
  return ordenadas.find((f) => f.estado === "en_curso") || ordenadas.find((f) => f.estado !== "cerrada") || null;
}

export function montarPlan(contenedor, contexto) {
  return montar(contenedor, contexto, (U, { repintar }) => {
    const estado = nuevoEstado();
    const st = {
      planId: null,
      panel: null, // { tipo, id }
      form: {},
      plantillas: [],
      alternativa: null
    };
    let cargaPlantillas = false;

    function abrir(tipo, id, valores) {
      st.panel = { tipo, id: id || "" };
      st.form = Object.assign({}, valores || {});
      st.alternativa = null;
      estado.errores = [];
      estado.mensaje = "";
      U.foco();
      repintar();
    }
    function cerrarPanel() {
      st.panel = null;
      st.form = {};
      st.alternativa = null;
      repintar();
    }
    const abierto = (tipo, id) => st.panel && st.panel.tipo === tipo && (id === undefined || st.panel.id === id);
    const guardarForm = (clave) => (v) => { st.form[clave] = v; };

    // ----- escrituras -----

    function cambiarEstado(coleccion, registro, nuevo, extra, accion) {
      const entidad = coleccion;
      if (!transicionValida(entidad, registro.estado, nuevo, U.rol() === "psicologo" ? "psicologo" : "persona")) {
        return Promise.reject(new ErrorUI(["Ese cambio no se puede hacer desde aquí."]));
      }
      return U.escribir(coleccion, Object.assign({}, registro, { estado: nuevo }, extra || {}), accion || ACCIONES_PLAN.cambiar_estado);
    }

    function crearPlanEnBlanco() {
      const titulo = cad(st.form.titulo).trim();
      U.revisarCrisis(st.form.titulo, st.form.proposito);
      if (!titulo) return ejecutar(estado, repintar, U, () => { throw new ErrorUI(["Escribe un nombre para el plan."]); });
      const iso = U.ahora().toISOString();
      const r = validarPlan({
        id: U.nuevoId("p_"), creado: iso, modificado: iso, version: 1, autor: "persona", aparato: "",
        titulo, proposito: cad(st.form.proposito), origen_plan: "libre", estado: "borrador", focos: [],
        fecha_inicio: "", fecha_cierre: "", nota_cierre: ""
      });
      return ejecutar(estado, repintar, U, async () => {
        if (!r.ok) throw new ErrorUI(r.errores);
        const guardado = await U.escribir("plan", r.registro, ACCIONES_PLAN.crear);
        st.planId = guardado.id;
        st.panel = null;
        st.form = {};
        return "El plan quedó como borrador. Se ajusta con " + U.config().psicologo + ".";
      });
    }

    function crearDesdePlantilla() {
      const pl = st.plantillas.find((p) => p.id === st.form.plantilla);
      if (!pl) return ejecutar(estado, repintar, U, () => { throw new ErrorUI(["Elige una plantilla."]); });
      return ejecutar(estado, repintar, U, async () => {
        const dev = instanciarPlantilla(pl, { creado: U.ahora().toISOString(), hoyISO: U.hoyISO() });
        const rp = validarPlan(dev.plan);
        if (!rp.ok) throw new ErrorUI(rp.errores);
        const plan = await U.escribir("plan", rp.registro, ACCIONES_PLAN.crear);
        for (const f of dev.fases) await U.escribir("fase", f, ACCIONES_PLAN.crear);
        for (const t of dev.tareas) await U.escribir("tarea", t, ACCIONES_PLAN.crear);
        st.planId = plan.id;
        st.panel = null;
        st.form = {};
        return "El plan quedó como borrador. Se ajusta con " + U.config().psicologo + ".";
      });
    }

    function crearFase(plan, fases) {
      U.revisarCrisis(st.form.titulo, st.form.acuerdo);
      const iso = U.ahora().toISOString();
      const orden = lista(fases).reduce((m, f) => Math.max(m, Number(f.orden) || 0), 0) + 1;
      const r = validarFase({
        id: U.nuevoId("f_"), creado: iso, modificado: iso, version: 1, autor: "persona", aparato: "",
        plan_id: plan.id, orden, titulo: cad(st.form.titulo), acuerdo_de_paso: cad(st.form.acuerdo),
        estado: "por_iniciar", fecha_inicio: "", fecha_cierre: "", nota_cierre: ""
      });
      return ejecutar(estado, repintar, U, async () => {
        if (!r.ok) throw new ErrorUI(r.errores);
        await U.escribir("fase", r.registro, ACCIONES_PLAN.crear);
        st.panel = null;
        st.form = {};
        return "Fase agregada.";
      });
    }

    function cerrarConNota(coleccion, registro) {
      const nota = cad(st.form.nota).trim();
      U.revisarCrisis(st.form.nota);
      return ejecutar(estado, repintar, U, async () => {
        if (!nota) throw new ErrorUI(["Escribe la nota de cierre."]);
        const nuevo = coleccion === "plan" ? "cerrado" : "cerrada";
        await cambiarEstado(coleccion, registro, nuevo, { nota_cierre: nota, fecha_cierre: U.hoyISO() }, ACCIONES_PLAN.cerrar);
        st.panel = null;
        st.form = {};
        return coleccion === "plan" ? "El plan quedó cerrado." : "La fase quedó cerrada.";
      });
    }

    function guardarTarea(plan) {
      U.revisarCrisis(st.form.titulo, st.form.detalle);
      const r = armarTarea({
        titulo: st.form.titulo, detalle: st.form.detalle, tipo: st.form.tipo || tiposPermitidos(st.form.nivel)[0],
        nivel: st.form.nivel, fecha_sugerida: st.form.fecha, plan_id: plan ? plan.id : "", fase_id: st.form.fase_id,
        evidencia_esperada: st.form.evidencia
      }, { ahora: U.ahora(), id: U.nuevoId("t_"), psicologo: U.config().psicologo });
      return ejecutar(estado, repintar, U, async () => {
        if (!r.ok) {
          st.alternativa = r.ofrecer_llevar_a_sesion ? r.alternativa : null;
          throw new ErrorUI(r.errores);
        }
        await U.escribir("tarea", r.registro, ACCIONES_PLAN.crear);
        st.panel = null;
        st.form = {};
        st.alternativa = null;
        return "Tarea guardada.";
      });
    }

    function guardarAlternativa() {
      const alt = st.alternativa;
      return ejecutar(estado, repintar, U, async () => {
        if (!alt) throw new ErrorUI([TXT_NO_GUARDO]);
        await U.escribir("tarea", alt, ACCIONES_PLAN.crear);
        st.panel = null;
        st.form = {};
        st.alternativa = null;
        return "Quedó como tema para llevar a la sesión.";
      });
    }

    function guardarEntrega(tarea) {
      U.revisarCrisis(st.form.nota);
      const r = armarEntrega({ tarea_id: tarea.id, nota: st.form.nota, compartir: st.form.compartir === true }, { ahora: U.ahora(), id: U.nuevoId("g_") });
      return ejecutar(estado, repintar, U, async () => {
        if (!r.ok) throw new ErrorUI(r.errores);
        await U.escribir("entrega", r.registro, ACCIONES_PLAN.crear);
        await cambiarEstado("tarea", tarea, "entregada", {}, ACCIONES_PLAN.entregar);
        st.panel = null;
        st.form = {};
        return "Entrega guardada.";
      });
    }

    /** Lo llama la app cuando el Taller devuelve el retorno de una práctica ligada a una tarea. */
    function recibirRetornoTaller(info) {
      const tareas = lista(U.proceso().tarea);
      const ref = esObjeto(info) ? info.referencia : "";
      const tarea = tareas.find((x) => esObjeto(info) && info.tarea_id && x.id === info.tarea_id) ||
        tareas.find((x) => cad(ref) && x.referencia === ref && ["aceptada", "en_curso"].includes(x.estado)) || null;
      return ejecutar(estado, repintar, U, async () => {
        if (!tarea) throw new ErrorUI(["No hay una tarea abierta para ese retorno."]);
        const r = armarEntregaDeRetorno(info, tarea, { ahora: U.ahora(), id: U.nuevoId("g_") });
        if (!r.ok) throw new ErrorUI(r.errores);
        await U.escribir("entrega", r.registro, ACCIONES_PLAN.crear);
        if (r.marcar_entregada && transicionValida("tarea", tarea.estado, "entregada", "persona")) {
          await cambiarEstado("tarea", tarea, "entregada", {}, ACCIONES_PLAN.entregar);
        }
        return "Quedó anotado en la tarea.";
      });
    }

    function guardarSistema(tarea) {
      return ejecutar(estado, repintar, U, async () => {
        const r = validarTarea(tarea);
        if (!r.ok) throw new ErrorUI(r.errores);
        await U.escribir("tarea", r.registro, ACCIONES_PLAN.crear);
        return "Quedó guardada en tu lista.";
      });
    }

    function alternarCompartir(entrega) {
      const activa = entrega.compartir === "si";
      return ejecutar(estado, repintar, U, async () => {
        await U.escribir("entrega", Object.assign({}, entrega, { compartir: activa ? "" : "si" }),
          activa ? ACCIONES_PLAN.quitar_compartir_entrega : ACCIONES_PLAN.compartir_entrega);
        return activa ? "Esta entrega ya no se comparte." : "Esta entrega queda marcada para compartir.";
      });
    }

    // ----- piezas -----

    function pintarPausa(raiz, pausa) {
      if (!pausa.pausa) return;
      const caja = U.el("div", "aviso-neutro pl-pausa");
      for (const txt of pausa.textos) caja.appendChild(U.el("p", "", txt));
      caja.appendChild(U.el("p", "nota", U.t("Las sesiones profundas quedan en pausa hasta hablar con {psicologo}.")));
      raiz.appendChild(caja);
    }

    function pintarSinPlan(raiz) {
      const caja = U.el("section", "panel pl-sin-plan");
      caja.appendChild(U.el("h3", "titulo-seccion", "Todavía no hay un plan"));
      caja.appendChild(U.el("p", "", U.t("El plan se acuerda con {psicologo}. Aquí lo guardas y lo ajustas.")));
      raiz.appendChild(caja);
      pintarFormPlan(caja);
    }

    function pintarFormPlan(padre) {
      if (!abierto("plan_nuevo")) {
        padre.appendChild(U.boton("Crear un plan", "btn", () => abrir("plan_nuevo", "", { plantilla: st.plantillas[0] ? st.plantillas[0].id : "" })));
        return;
      }
      const f = U.el("div", "pl-formulario");
      f.appendChild(U.campo("Nombre del plan", "text", st.form.titulo, guardarForm("titulo"), { max: 200 }));
      f.appendChild(U.campo("Para qué es (opcional)", "area", st.form.proposito, guardarForm("proposito"), { max: 4000 }));
      const fila = U.el("div", "fila");
      fila.appendChild(U.boton("Crear un plan en blanco", "btn", () => crearPlanEnBlanco()));
      f.appendChild(fila);
      if (st.plantillas.length) {
        f.appendChild(U.el("h4", "pl-subtitulo", "O parte de una plantilla"));
        f.appendChild(U.campo("Plantilla", "select", st.form.plantilla, guardarForm("plantilla"),
          { opciones: st.plantillas.map((p) => [p.id, cad(p.titulo)]) }));
        f.appendChild(U.boton("Crear desde esta plantilla", "btn", () => crearDesdePlantilla()));
      }
      f.appendChild(U.boton("Cancelar", "btn ghost", cerrarPanel));
      padre.appendChild(f);
    }

    function pintarFases(padre, plan, fases) {
      const ordenadas = lista(fases).slice().sort((a, b) => (a.orden || 0) - (b.orden || 0));
      const sec = U.el("div", "pl-fases");
      sec.appendChild(U.el("h4", "pl-subtitulo", "Fases"));
      sec.appendChild(U.el("p", "nota", U.t("Una fase se cierra por acuerdo con {psicologo}, no por conteo.")));
      if (!ordenadas.length) sec.appendChild(U.el("p", "muted", "Todavía no hay fases."));
      for (const f of ordenadas) {
        const tarj = U.el("div", "tarjeta pl-fase");
        tarj.appendChild(U.el("strong", "", cad(f.titulo)));
        tarj.appendChild(U.el("span", "sub", PALABRAS_ESTADO_FASE[f.estado] || ""));
        if (cad(f.acuerdo_de_paso)) tarj.appendChild(U.el("p", "linea", "Para pasar a la siguiente, acordaron: " + U.t(f.acuerdo_de_paso)));
        if (cad(f.nota_cierre)) tarj.appendChild(U.el("p", "linea", "Nota de cierre: " + U.t(f.nota_cierre)));
        const fila = U.el("div", "fila");
        if (transicionValida("fase", f.estado, "en_curso", "persona") && plan.estado !== "cerrado") {
          fila.appendChild(U.boton("Iniciar la fase", "ghost", () => ejecutar(estado, repintar, U, async () => {
            await cambiarEstado("fase", f, "en_curso", { fecha_inicio: U.hoyISO() });
            return "La fase está en curso.";
          })));
        }
        if (transicionValida("fase", f.estado, "cerrada", "persona")) {
          fila.appendChild(U.boton("Cerrar la fase", "ghost", () => abrir("cerrar_fase", f.id, { nota: "" })));
        }
        if (fila.children.length) tarj.appendChild(fila);
        if (abierto("cerrar_fase", f.id)) pintarFormCierre(tarj, "fase", f);
        sec.appendChild(tarj);
      }
      if (plan.estado !== "cerrado") {
        if (abierto("fase_nueva")) {
          const f = U.el("div", "pl-formulario");
          f.appendChild(U.campo("Nombre de la fase", "text", st.form.titulo, guardarForm("titulo"), { max: 200 }));
          f.appendChild(U.campo("Qué acordaron mirar para pasar a la siguiente", "area", st.form.acuerdo, guardarForm("acuerdo"), { max: 4000 }));
          const fila = U.el("div", "fila");
          fila.appendChild(U.boton("Guardar la fase", "btn", () => crearFase(plan, fases)));
          fila.appendChild(U.boton("Cancelar", "btn ghost", cerrarPanel));
          f.appendChild(fila);
          sec.appendChild(f);
        } else {
          sec.appendChild(U.boton("Agregar una fase", "ghost", () => abrir("fase_nueva", "", { titulo: "", acuerdo: "" })));
        }
      }
      padre.appendChild(sec);
    }

    function pintarFormCierre(padre, coleccion, registro) {
      const f = U.el("div", "pl-formulario");
      f.appendChild(U.el("p", "nota", U.t("Cerrar se acuerda con {psicologo}. Escribe la nota de cierre.")));
      f.appendChild(U.campo("Nota de cierre", "area", st.form.nota, guardarForm("nota"), { max: 4000 }));
      const fila = U.el("div", "fila");
      fila.appendChild(U.boton("Confirmar el cierre", "btn", () => cerrarConNota(coleccion, registro)));
      fila.appendChild(U.boton("Cancelar", "btn ghost", cerrarPanel));
      f.appendChild(fila);
      padre.appendChild(f);
    }

    function pintarPlan(raiz, planes, fases) {
      const plan = elegirPlan(planes, st.planId);
      st.planId = plan.id;
      const sec = U.el("section", "panel pl-plan");
      if (lista(planes).length > 1) {
        const fila = U.el("div", "fila pl-planes");
        for (const p of lista(planes).slice().sort((a, b) => cmp(cad(b.creado), cad(a.creado)))) {
          fila.appendChild(U.boton(cad(p.titulo), "ghost" + (p.id === plan.id ? " on" : ""), () => { st.planId = p.id; st.panel = null; repintar(); }));
        }
        sec.appendChild(fila);
      }
      const titulo = U.el("h3", "titulo-seccion pl-titulo-foco", cad(plan.titulo));
      titulo.tabIndex = -1;
      sec.appendChild(titulo);
      sec.appendChild(U.el("p", "nota", PALABRAS_ESTADO_PLAN[plan.estado] || ""));
      if (cad(plan.proposito)) sec.appendChild(U.el("p", "", U.t(plan.proposito)));
      if (Array.isArray(plan.focos) && plan.focos.length) {
        sec.appendChild(U.el("h4", "pl-subtitulo", "Temas de trabajo acordados"));
        const ul = U.el("ul", "pl-lista");
        for (const f of plan.focos) ul.appendChild(U.el("li", "", U.t(f)));
        sec.appendChild(ul);
      }
      if (cad(plan.nota_cierre)) sec.appendChild(U.el("p", "linea", "Nota de cierre: " + U.t(plan.nota_cierre)));
      const fila = U.el("div", "fila");
      if (transicionValida("plan", plan.estado, "activo", "persona")) {
        const etiqueta = plan.estado === "en_pausa" ? "Reanudar el plan" : "Activar el plan";
        fila.appendChild(U.boton(etiqueta, "btn", () => ejecutar(estado, repintar, U, async () => {
          const extra = plan.estado === "borrador" ? { fecha_inicio: U.hoyISO() } : {};
          await cambiarEstado("plan", plan, "activo", extra);
          return "El plan está activo.";
        })));
      }
      if (transicionValida("plan", plan.estado, "en_pausa", "persona")) {
        fila.appendChild(U.boton("Poner el plan en pausa", "ghost", () => ejecutar(estado, repintar, U, async () => {
          await cambiarEstado("plan", plan, "en_pausa");
          return "El plan está en pausa.";
        })));
      }
      if (transicionValida("plan", plan.estado, "cerrado", "persona")) {
        fila.appendChild(U.boton("Cerrar el plan", "ghost", () => abrir("cerrar_plan", plan.id, { nota: "" })));
      }
      if (fila.children.length) sec.appendChild(fila);
      if (abierto("cerrar_plan", plan.id)) pintarFormCierre(sec, "plan", plan);
      pintarFases(sec, plan, lista(fases).filter((f) => f.plan_id === plan.id));
      if (!abierto("plan_nuevo")) sec.appendChild(U.boton("Crear otro plan", "enlace", () => abrir("plan_nuevo", "", { plantilla: st.plantillas[0] ? st.plantillas[0].id : "" })));
      else pintarFormPlan(sec);
      raiz.appendChild(sec);
      return plan;
    }

    function pintarEntregas(padre, entregas) {
      for (const e of ordenarPorFecha(entregas, false)) {
        const caja = U.el("div", "pl-entrega");
        caja.appendChild(U.el("p", "linea", "Entrega · " + cad(e.fecha) + (cad(e.nota) ? " · " + U.t(e.nota) : "")));
        const etiqueta = e.compartir === "si" ? "Dejar de compartir con {psicologo}" : "Compartir con {psicologo}";
        caja.appendChild(U.boton(U.t(etiqueta), "enlace", () => alternarCompartir(e)));
        padre.appendChild(caja);
      }
    }

    function pintarTarea(padre, tarea, ctx) {
      const tarj = U.el("div", "tarjeta pl-tarea");
      tarj.appendChild(U.el("strong", "", U.t(tarea.titulo)));
      const detalleEstado = U.t(PALABRAS_ESTADO_TAREA[tarea.estado] || "");
      tarj.appendChild(U.el("span", "sub", (PALABRAS_TIPO_TAREA[tarea.tipo] || "") + (detalleEstado ? " · " + detalleEstado : "")));
      const fase = ctx.fasesPorId.get(tarea.fase_id);
      if (fase) tarj.appendChild(U.el("p", "linea", "Fase: " + cad(fase.titulo)));
      if (cad(tarea.detalle)) tarj.appendChild(U.el("p", "linea", U.t(tarea.detalle)));
      if (cad(tarea.evidencia_esperada)) tarj.appendChild(U.el("p", "linea", "Se acordó dejar: " + U.t(tarea.evidencia_esperada)));
      if (esFecha(tarea.fecha_sugerida)) tarj.appendChild(U.el("p", "linea", U.t(TEXTOS.rotulo_fecha_acordada) + ": " + tarea.fecha_sugerida));
      if (tarea.origen === "sistema") tarj.appendChild(U.el("p", "nota", "La aplicación lo sugiere. No propone técnicas."));
      if (tarea.tipo === "llevar_a_sesion") tarj.appendChild(U.el("p", "nota pl-carga", U.t(TEXTOS.carga_pesada_sin_practica)));
      if (ctx.lista === "para_conversar" && esFecha(tarea.fecha_sugerida) && tarea.fecha_sugerida < ctx.hoy) {
        tarj.appendChild(U.el("p", "nota", U.t(TEXTOS.nota_fecha_acordada)));
      }
      const acc = accionesDeTarea(tarea, U.rol(), ctx.pausa);
      if (acc.bloqueada) tarj.appendChild(U.el("p", "aviso-neutro pl-en-pausa", U.t("En pausa hasta hablar con {psicologo}")));
      pintarEntregas(tarj, ctx.entregas.filter((e) => e.tarea_id === tarea.id));
      if (ctx.virtuales.has(tarea.id)) {
        tarj.appendChild(U.boton("Guardar en mi lista", "ghost", () => guardarSistema(tarea)));
      } else {
        const fila = U.el("div", "fila pl-acciones");
        for (const a of acc.estados) {
          fila.appendChild(U.boton(a.etiqueta, "ghost", () => {
            if (a.a === "cerrada") return ejecutar(estado, repintar, U, async () => { await cambiarEstado("tarea", tarea, "cerrada"); return "La tarea quedó cerrada."; });
            return ejecutar(estado, repintar, U, async () => { await cambiarEstado("tarea", tarea, a.a); return ""; });
          }));
        }
        if (acc.puede_entregar) fila.appendChild(U.boton("Dejar una entrega", "ghost", () => abrir("entrega", tarea.id, { nota: "", compartir: false })));
        const idPractica = idDesdeReferencia(tarea.referencia);
        if (idPractica !== null && acc.puede_entregar && typeof contexto.abrirTaller === "function") {
          fila.appendChild(U.boton("Hacer la práctica en el Taller", "ghost", () => contexto.abrirTaller(idPractica, { tarea_id: tarea.id, referencia: tarea.referencia })));
        }
        if (fila.children.length) tarj.appendChild(fila);
      }
      if (abierto("entrega", tarea.id)) {
        const f = U.el("div", "pl-formulario");
        f.appendChild(U.campo("Una nota corta", "area", st.form.nota, guardarForm("nota"), { max: 4000 }));
        f.appendChild(U.casilla(U.t("Compartir esta entrega con {psicologo}"), st.form.compartir === true, guardarForm("compartir")));
        const fila = U.el("div", "fila");
        fila.appendChild(U.boton("Guardar la entrega", "btn", () => guardarEntrega(tarea)));
        fila.appendChild(U.boton("Cancelar", "btn ghost", cerrarPanel));
        f.appendChild(fila);
        tarj.appendChild(f);
      }
      padre.appendChild(tarj);
    }

    function pintarListas(raiz, tareas, ctx) {
      const grupos = clasificarTareas(tareas, ctx.hoy);
      const defs = [
        ["esta_semana", "Esta semana"],
        ["siguen", "Siguen"],
        ["para_conversar", U.t(TEXTOS.rotulo_para_conversar)],
        ["cerradas", "Cerradas"]
      ];
      for (const [clave, nombre] of defs) {
        const sec = U.el("section", "pl-lista-tareas pl-lista-" + clave);
        sec.appendChild(U.el("h3", "titulo-seccion", nombre));
        if (!grupos[clave].length) sec.appendChild(U.el("p", "muted", "Nada por ahora."));
        for (const t of grupos[clave]) pintarTarea(sec, t, Object.assign({ lista: clave }, ctx));
        raiz.appendChild(sec);
      }
    }

    function pintarFormTarea(raiz, plan, fases) {
      const sec = U.el("section", "panel pl-nueva-tarea");
      if (!abierto("tarea_nueva")) {
        sec.appendChild(U.boton("Agregar una tarea", "btn", () => abrir("tarea_nueva", "", { tipo: "practica", nivel: "", titulo: "", detalle: "", fecha: "", fase_id: "" })));
        raiz.appendChild(sec);
        return;
      }
      sec.appendChild(U.el("h3", "titulo-seccion", "Nueva tarea"));
      const tipos = tiposPermitidos(st.form.nivel);
      if (!tipos.includes(st.form.tipo)) st.form.tipo = tipos[0];
      sec.appendChild(U.campo("Qué vas a hacer", "text", st.form.titulo, guardarForm("titulo"), { max: 200 }));
      sec.appendChild(U.campo("Detalle (opcional)", "area", st.form.detalle, guardarForm("detalle"), { max: 4000 }));
      sec.appendChild(U.campo("Tema del mapa (opcional)", "select", st.form.nivel, (v) => { st.form.nivel = v; st.alternativa = null; repintar(); },
        { opciones: [["", "Sin tema del mapa"]].concat(NIVELES.map((n) => [n, n])) }));
      sec.appendChild(U.campo("Tipo", "select", st.form.tipo, guardarForm("tipo"),
        { opciones: tipos.map((t) => [t, PALABRAS_TIPO_TAREA[t] || t]) }));
      if (esCargaPesada(cad(st.form.nivel))) sec.appendChild(U.el("p", "nota pl-carga", U.t(TEXTOS.carga_pesada_sin_practica)));
      sec.appendChild(U.campo(U.t(TEXTOS.rotulo_fecha_acordada) + " (opcional)", "date", st.form.fecha, guardarForm("fecha")));
      const fasesPlan = plan ? lista(fases).filter((f) => f.plan_id === plan.id && f.estado !== "cerrada") : [];
      if (fasesPlan.length) {
        sec.appendChild(U.campo("Fase", "select", st.form.fase_id, guardarForm("fase_id"),
          { opciones: [["", "Sin fase"]].concat(fasesPlan.map((f) => [f.id, cad(f.titulo)])) }));
      }
      const fila = U.el("div", "fila");
      fila.appendChild(U.boton("Guardar la tarea", "btn", () => guardarTarea(plan)));
      if (st.alternativa) fila.appendChild(U.boton("Dejarla para llevar a la sesión", "btn", () => guardarAlternativa()));
      fila.appendChild(U.boton("Cancelar", "btn ghost", cerrarPanel));
      sec.appendChild(fila);
      raiz.appendChild(sec);
    }

    return {
      pintar(raiz) {
        const proceso = U.proceso();
        const datos = U.datos();
        const cfg = U.config();
        const h = U.hoyISO();
        const pausa = reglaPausa(datos, cfg, h);
        const planes = lista(proceso.plan);
        const fases = lista(proceso.fase);
        const guardadas = lista(proceso.tarea);
        const idsGuardados = new Set(guardadas.map((t) => t.id));
        const virtualesLista = lista(tareasDeSistema(datos, cfg, h)).filter((t) => !idsGuardados.has(t.id));
        const virtuales = new Set(virtualesLista.map((t) => t.id));
        const tareas = guardadas.concat(virtualesLista);

        raiz.appendChild(U.el("h2", "", "Plan y tareas"));
        pintarMensajes(U, raiz, estado);
        pintarPausa(raiz, pausa);
        let plan = null;
        if (!planes.length) pintarSinPlan(raiz);
        else plan = pintarPlan(raiz, planes, fases);
        pintarListas(raiz, tareas, {
          hoy: h, pausa, virtuales, entregas: lista(proceso.entrega),
          fasesPorId: new Map(fases.map((f) => [f.id, f]))
        });
        pintarFormTarea(raiz, plan, fases);
      },
      recibirRetornoTaller,
      iniciar() {
        if (typeof contexto.cargarPlantillas !== "function" || cargaPlantillas) return;
        cargaPlantillas = true;
        Promise.resolve()
          .then(() => contexto.cargarPlantillas())
          .then((p) => { st.plantillas = lista(Array.isArray(p) ? p : p && p.plantillas); repintar(); })
          .catch(() => {});
      }
    };
  });
}

// ---------------------------------------------------------------- Recomendaciones

export function montarRecomendaciones(contenedor, contexto) {
  return montar(contenedor, contexto, (U, { repintar }) => {
    const estado = nuevoEstado();
    const st = { noAplica: null, motivo: "" };

    function cambiar(rec, nuevo, extra, accion) {
      if (!transicionValida("recomendacion", rec.estado, nuevo, "persona")) {
        return Promise.reject(new ErrorUI(["Ese cambio no se puede hacer desde aquí."]));
      }
      return U.escribir("recomendacion", Object.assign({}, rec, { estado: nuevo }, extra || {}), accion);
    }

    function convertir(rec) {
      return ejecutar(estado, repintar, U, async () => {
        const proceso = U.proceso();
        const planes = lista(proceso.plan);
        const plan = planes.find((p) => p.estado === "activo") || planes.find((p) => p.estado !== "cerrado") || null;
        const fase = plan ? faseSugerida(lista(proceso.fase).filter((f) => f.plan_id === plan.id)) : null;
        const tarea = recomendacionATarea(rec, plan ? plan.id : "", fase ? fase.id : "", { id: U.nuevoId("t_"), creado: U.ahora().toISOString() });
        const r = validarTarea(tarea);
        if (!r.ok) throw new ErrorUI(r.errores);
        await U.escribir("tarea", r.registro, ACCIONES_PLAN.crear);
        await cambiar(rec, "convertida_en_tarea", {}, ACCIONES_PLAN.convertir_en_tarea);
        return r.registro.tipo === "llevar_a_sesion"
          ? "Quedó como tema para llevar a la sesión."
          : "Quedó como una tarea propuesta. Tú decides si la aceptas.";
      });
    }

    function noAplicar(rec) {
      const motivo = cad(st.motivo).trim();
      return ejecutar(estado, repintar, U, async () => {
        if (!motivo) throw new ErrorUI(["Escribe por qué no la aplicas. Eso también le llega a " + U.config().psicologo + "."]);
        await cambiar(rec, "no_aplicada", { motivo_no_aplicada: motivo }, ACCIONES_PLAN.no_aplicar_recomendacion);
        st.noAplica = null;
        st.motivo = "";
        return "Quedó escrito.";
      });
    }

    function aplicarValor(rec) {
      return ejecutar(estado, repintar, U, async () => {
        const p = rec.parametro;
        if (!p || typeof contexto.aplicarParametro !== "function") throw new ErrorUI(["Este aparato no puede aplicar el valor ahora."]);
        await contexto.aplicarParametro(p.clave, Number(p.valor));
        await cambiar(rec, "aceptada", {}, ACCIONES_PLAN.aplicar_parametro);
        return "El valor quedó aplicado.";
      });
    }

    function pintarRec(padre, rec, respondida) {
      const tarj = U.el("div", "tarjeta pl-recomendacion");
      tarj.appendChild(U.el("strong", "", cad(rec.fecha)));
      tarj.appendChild(U.el("span", "sub", (PALABRAS_CLASE_REC[rec.clase] || "") + " · " + (PALABRAS_ESTADO_REC[rec.estado] || "")));
      tarj.appendChild(U.el("p", "pl-texto", U.t(rec.texto)));
      if (tocaMedicacion(rec.texto)) tarj.appendChild(U.el("p", "aviso-neutro pl-remision", U.t(TEXTOS.medicacion_remision)));
      else if (tocaCargaPesada(rec.texto) || rec.clase === "pausa") tarj.appendChild(U.el("p", "nota pl-carga", U.t(TEXTOS.carga_pesada_sin_practica)));
      if (rec.clase === "ajuste_de_parametro" && rec.parametro && Object.prototype.hasOwnProperty.call(PARAMETROS_AJUSTABLES, rec.parametro.clave)) {
        const actual = U.config()[rec.parametro.clave];
        tarj.appendChild(U.el("p", "linea", (PALABRAS_PARAMETRO[rec.parametro.clave] || "Valor") + ": propuesto " + rec.parametro.valor + ", actual " + cad(actual)));
      }
      if (respondida) {
        if (rec.estado === "no_aplicada" && cad(rec.motivo_no_aplicada)) tarj.appendChild(U.el("p", "linea", "Por qué no se aplicó: " + U.t(rec.motivo_no_aplicada)));
        padre.appendChild(tarj);
        return;
      }
      const fila = U.el("div", "fila pl-acciones");
      if (rec.estado === "recibida") {
        fila.appendChild(U.boton("Marcar como leída", "ghost", () => ejecutar(estado, repintar, U, async () => { await cambiar(rec, "leida", {}, ACCIONES_PLAN.marcar_leida); return ""; })));
      }
      if (rec.clase === "ajuste_de_parametro" && rec.parametro && typeof contexto.aplicarParametro === "function" && transicionValida("recomendacion", rec.estado, "aceptada", "persona")) {
        fila.appendChild(U.boton("Aplicar el valor propuesto", "ghost", () => aplicarValor(rec)));
      }
      if (transicionValida("recomendacion", rec.estado, "aceptada", "persona")) {
        fila.appendChild(U.boton("Aceptar", "ghost", () => ejecutar(estado, repintar, U, async () => { await cambiar(rec, "aceptada", {}, ACCIONES_PLAN.aceptar_recomendacion); return "Aceptada."; })));
      }
      if (transicionValida("recomendacion", rec.estado, "convertida_en_tarea", "persona")) {
        fila.appendChild(U.boton("Convertir en tarea", "ghost", () => convertir(rec)));
      }
      if (transicionValida("recomendacion", rec.estado, "no_aplicada", "persona")) {
        fila.appendChild(U.boton("No la aplico", "ghost", () => { st.noAplica = rec.id; st.motivo = ""; estado.errores = []; U.foco(); repintar(); }));
      }
      if (fila.children.length) tarj.appendChild(fila);
      if (st.noAplica === rec.id) {
        const f = U.el("div", "pl-formulario");
        f.appendChild(U.campo("Por qué no la aplicas", "area", st.motivo, (v) => { st.motivo = v; }, { max: 4000 }));
        const fila2 = U.el("div", "fila");
        fila2.appendChild(U.boton("Guardar el motivo", "btn", () => noAplicar(rec)));
        fila2.appendChild(U.boton("Cancelar", "btn ghost", () => { st.noAplica = null; repintar(); }));
        f.appendChild(fila2);
        tarj.appendChild(f);
      }
      padre.appendChild(tarj);
    }

    return {
      pintar(raiz) {
        const recs = ordenarPorFecha(lista(U.proceso().recomendacion), true);
        const titulo = U.el("h2", "pl-titulo-foco", "Recomendaciones");
        titulo.tabIndex = -1;
        raiz.appendChild(titulo);
        raiz.appendChild(U.el("p", "nota", "Las recomendaciones no se aplican solas. Tú decides qué hacer con cada una."));
        raiz.appendChild(U.el("p", "nota", U.t("Si no aplicas una, escribe por qué. Eso también le llega a {psicologo}.")));
        pintarMensajes(U, raiz, estado);
        const pendientes = recs.filter((r) => r.estado === "recibida" || r.estado === "leida");
        const respondidas = recs.filter((r) => !(r.estado === "recibida" || r.estado === "leida"));
        const a = U.el("section", "pl-lista-recs");
        a.appendChild(U.el("h3", "titulo-seccion", "Para responder"));
        if (!pendientes.length) a.appendChild(U.el("p", "muted", "Nada por ahora."));
        for (const r of pendientes) pintarRec(a, r, false);
        raiz.appendChild(a);
        const b = U.el("section", "pl-lista-recs");
        b.appendChild(U.el("h3", "titulo-seccion", "Ya respondidas"));
        if (!respondidas.length) b.appendChild(U.el("p", "muted", "Nada por ahora."));
        for (const r of respondidas) pintarRec(b, r, true);
        raiz.appendChild(b);
      }
    };
  });
}

// ---------------------------------------------------------------- Bitácora

export function montarBitacora(contenedor, contexto) {
  return montar(contenedor, contexto, (U, { repintar }) => {
    const estado = nuevoEstado();
    const st = { limite: MAX_LINEAS_BITACORA, resultado: null, verificando: false };

    function verificar() {
      const esc = contexto.escritor;
      if (!esc || typeof esc.verificarCadena !== "function") {
        st.resultado = { sinVerificar: true };
        U.foco();
        repintar();
        return Promise.resolve();
      }
      st.verificando = true;
      repintar();
      return Promise.resolve()
        .then(() => esc.verificarCadena())
        .then((r) => { st.resultado = r && typeof r === "object" ? r : { sinVerificar: true }; })
        .catch(() => { st.resultado = { sinVerificar: true }; })
        .then(() => { st.verificando = false; U.foco(); repintar(); });
    }

    return {
      pintar(raiz) {
        const titulo = U.el("h2", "pl-titulo-foco", "Bitácora");
        titulo.tabIndex = -1;
        raiz.appendChild(titulo);
        raiz.appendChild(U.el("p", "nota", U.t(TEXTOS.bitacora_limite)));
        pintarMensajes(U, raiz, estado);
        const fila = U.el("div", "fila");
        const b = U.boton("Verificar la cadena", "btn", verificar);
        b.disabled = st.verificando;
        fila.appendChild(b);
        raiz.appendChild(fila);
        if (st.resultado) {
          const r = st.resultado;
          let texto;
          if (r.sinVerificar) texto = "No se pudo verificar en este aparato.";
          else if (r.ok === true) texto = "La cadena cuadra";
          else texto = "La cadena no cuadra desde la entrada " + cad(r.rota_en);
          raiz.appendChild(U.el("p", "aviso-neutro pl-resultado", texto));
        }
        const entradas = lista(U.proceso().bitacora).slice()
          .sort((a, c) => cmp(cad(c.cuando), cad(a.cuando)) || (Number(c.secuencia) || 0) - (Number(a.secuencia) || 0));
        const sec = U.el("section", "pl-bitacora");
        if (!entradas.length) sec.appendChild(U.el("p", "muted", "Todavía no hay entradas."));
        const P = U.config().psicologo;
        for (const e of entradas.slice(0, st.limite)) {
          const linea = U.el("div", "fila-texto pl-entrada");
          linea.appendChild(U.el("span", "destacado", fraseBitacora(e, P)));
          linea.appendChild(U.el("span", "muted pl-entrada-detalle", " " + fechaHoraLocal(e.cuando) + " · " + quienEnPalabras(e.quien, P) + " · entrada " + cad(e.secuencia)));
          sec.appendChild(linea);
        }
        raiz.appendChild(sec);
        if (entradas.length > st.limite) {
          raiz.appendChild(U.boton("Ver entradas anteriores", "ghost", () => { st.limite += MAX_LINEAS_BITACORA; repintar(); }));
        }
      }
    };
  });
}

// ---------------------------------------------------------------- Compartir con el psicólogo

const SUMABLES = [
  ["diario", "Diario"], ["estudio", "Estudio"], ["sesiones", "Sesión profunda"], ["sesion_corta", "Sesión corta"],
  ["bienestar", "Sueño y ánimo"], ["documento", "Documentos"]
];
const POR_DEFECTO = [
  "Plan, fases y tareas",
  "Tus respuestas a las recomendaciones",
  "Entregas marcadas para compartir",
  "Citas y sesiones con {psicologo} que registraste",
  "Conclusiones y seguimientos",
  "Tests entregados",
  "Temas de carga pesada «para llevar a {psicologo}»"
];
const NUNCA_SALE = ["Videos", "Simulador", "Claves del aparato", "Respaldo completo"];

export function montarCompartir(contenedor, contexto) {
  return montar(contenedor, contexto, (U, { repintar }) => {
    const estado = nuevoEstado();
    const h0 = U.hoyISO();
    const st = {
      desde: sumarDias(h0, -6), hasta: h0,
      acepta: false,
      retirarCarga: U.config().compartir_carga_pesada === false,
      quitarSecciones: [], quitarLineas: [],
      confirmoVista: false,
      revocando: null,
      paquete: null,
      // Pasos plegables: el periodo y la vista previa llegan abiertos; lo demás, plegado. Se conserva al repintar.
      abiertos: new Set(["periodo", "vista"])
    };

    // Paso plegable nativo (details). El cuerpo conserva las clases de siempre de cada bloque.
    function paso(clave, titulo, cuerpo) {
      const d = U.el("details", "panel pl-plegable");
      d.open = st.abiertos.has(clave);
      d.addEventListener("toggle", () => { if (d.open) st.abiertos.add(clave); else st.abiertos.delete(clave); });
      d.appendChild(U.el("summary", "pl-resumen", titulo));
      d.appendChild(cuerpo);
      return d;
    }

    const periodoValido = () => esFecha(st.desde) && esFecha(st.hasta) && st.desde <= st.hasta;
    const reiniciarVista = () => { st.confirmoVista = false; };
    const hayPaquete = () => contexto.paquete && typeof contexto.paquete.armar === "function" && typeof contexto.paquete.vistaPrevia === "function";
    // Solo se ofrece quitar lo que el armado del paquete sabe quitar de verdad (la vista previa de reserva quita cualquier línea).
    const puedeQuitar = (seccion, esLinea) => !(hayPaquete() && typeof contexto.paquete.quitable === "function") || contexto.paquete.quitable(seccion, esLinea);

    function todosLosDatos() {
      return Object.assign({}, U.datos(), U.proceso());
    }
    function opcionesPaquete() {
      return {
        config: U.config(), hoyISO: U.hoyISO(), retirar_carga_pesada: st.retirarCarga,
        quitar: { secciones: st.quitarSecciones.slice(), lineas: st.quitarLineas.map((q) => ({ seccion: q.seccion, linea: q.linea })) }
      };
    }

    function calcularVista() {
      if (!periodoValido()) { st.paquete = null; return { bloques: [], error: "El periodo no es válido." }; }
      const permisos = lista(U.proceso().permiso);
      const periodo = { desde: st.desde, hasta: st.hasta };
      try {
        if (hayPaquete()) {
          const paq = contexto.paquete.armar(todosLosDatos(), permisos, periodo, opcionesPaquete());
          st.paquete = paq;
          const bloques = contexto.paquete.vistaPrevia(paq);
          return { bloques: Array.isArray(bloques) ? bloques : [], error: "" };
        }
        st.paquete = null;
        return { bloques: vistaPreviaLocal(todosLosDatos(), permisos, periodo, {
          retirar_carga_pesada: st.retirarCarga, quitar: opcionesPaquete().quitar, psicologo: U.config().psicologo
        }), error: "" };
      } catch (e) {
        st.paquete = null;
        return { bloques: [], error: "No se pudo armar la vista previa." };
      }
    }

    function otorgar(coleccion) {
      return ejecutar(estado, repintar, U, async () => {
        if (!st.acepta) throw new ErrorUI(["Para compartir, marca que lo entiendes y que es voluntario."]);
        if (!periodoValido()) throw new ErrorUI(["El periodo no es válido."]);
        const iso = U.ahora().toISOString();
        const r = validarPermiso({
          id: U.nuevoId("k_"), creado: iso, modificado: iso, version: 1, autor: "persona", aparato: "",
          alcance: "periodo", coleccion, desde: st.desde, hasta: st.hasta, otorgado: iso, revocado: "",
          version_texto: VERSION_TEXTO_CONSENTIMIENTO
        });
        if (!r.ok) throw new ErrorUI(r.errores);
        await U.escribir("permiso", r.registro, ACCIONES_PLAN.otorgar_permiso);
        reiniciarVista();
        st.abiertos.add("vista");
        return "Listo. Mira la vista previa antes de sellar.";
      });
    }

    function revocar(permiso) {
      return ejecutar(estado, repintar, U, async () => {
        await U.escribir("permiso", Object.assign({}, permiso, { revocado: U.ahora().toISOString() }), ACCIONES_PLAN.revocar_permiso);
        st.revocando = null;
        reiniciarVista();
        st.abiertos.add("vista");
        return U.t("Se revocó. El siguiente paquete le pide a {psicologo} que retire lo que ya recibió.");
      });
    }

    function sellar() {
      st.abiertos.add("vista");
      return ejecutar(estado, repintar, U, async () => {
        if (!st.confirmoVista) throw new ErrorUI(["Primero revisa la vista previa y marca que la revisaste."]);
        if (!hayPaquete() || typeof contexto.paquete.sellar !== "function") throw new ErrorUI(["Este aparato no puede sellar el paquete ahora."]);
        if (!st.paquete) throw new ErrorUI(["No hay un paquete para sellar."]);
        let sobre;
        try {
          sobre = await contexto.paquete.sellar(st.paquete, opcionesPaquete());
        } catch (e) {
          throw new ErrorUI(["No se pudo sellar el paquete."]);
        }
        const texto = typeof sobre === "string" ? sobre : sobre && typeof sobre.texto === "string" ? sobre.texto : JSON.stringify(sobre);
        const nombre = sobre && typeof sobre.nombre === "string" && sobre.nombre ? sobre.nombre : "autoterapia-paquete-" + U.hoyISO() + ".json";
        if (typeof contexto.descargar !== "function") throw new ErrorUI(["Este aparato no puede descargar el archivo ahora."]);
        contexto.descargar(nombre, new Blob([texto], { type: "application/json" }));
        reiniciarVista();
        return U.t("El paquete quedó sellado y descargado. Se lo llevas a {psicologo} como acordaron.");
      });
    }

    function pintarPermisos(raiz, permisos) {
      const sec = U.el("div", "pl-permisos");
      if (!permisos.length) sec.appendChild(U.el("p", "muted", "Todavía no diste ningún permiso."));
      const nombres = new Map(SUMABLES.concat([["entrega", "Entregas"]]));
      const h = U.hoyISO();
      for (const p of ordenarPorFecha(permisos.map((x) => Object.assign({}, x, { fecha: cad(x.otorgado).slice(0, 10) })), true)) {
        const tarj = U.el("div", "tarjeta pl-permiso");
        const nombre = nombres.get(p.coleccion) || cad(p.coleccion);
        tarj.appendChild(U.el("strong", "", nombre));
        tarj.appendChild(U.el("span", "sub", estadoPermiso(p, h)));
        const alcance = p.alcance === "periodo" ? "Del " + cad(p.desde) + " al " + cad(p.hasta) : "Un registro";
        tarj.appendChild(U.el("p", "linea", alcance + " · texto aceptado: " + cad(p.version_texto)));
        if (!cad(p.revocado)) {
          if (st.revocando === p.id) {
            tarj.appendChild(U.el("p", "aviso-neutro", U.t("Revocar no borra lo que ya recibió {psicologo}. Se le pide que lo retire.")));
            const fila = U.el("div", "fila");
            fila.appendChild(U.boton("Sí, revocar", "btn", () => revocar(p)));
            fila.appendChild(U.boton("No", "btn ghost", () => { st.revocando = null; repintar(); }));
            tarj.appendChild(fila);
          } else {
            tarj.appendChild(U.boton("Revocar", "ghost", () => { st.revocando = p.id; U.foco(); repintar(); }));
          }
        }
        sec.appendChild(tarj);
      }
      raiz.appendChild(paso("permisos", "4. Permisos", sec));
    }

    function pintarVista(raiz) {
      const vista = calcularVista();
      const sec = U.el("div", "pl-vista-previa");
      const titulo = U.el("h3", "titulo-seccion pl-titulo-foco", U.t("Esto es exactamente lo que va a ver {psicologo}."));
      titulo.tabIndex = -1;
      sec.appendChild(titulo);
      sec.appendChild(U.el("p", "nota", "Puedes quitar una sección o una línea. Al quitar una línea sale el registro completo al que pertenece."));
      if (!hayPaquete()) sec.appendChild(U.el("p", "nota pl-sin-paquete", "Este aparato todavía no arma el paquete. Esta es una vista de reserva y no se puede sellar."));
      if (vista.error) sec.appendChild(U.el("p", "aviso-neutro pl-error", vista.error));
      else if (!vista.bloques.length) sec.appendChild(U.el("p", "muted", "No hay nada para compartir en este periodo."));
      for (const b of vista.bloques) {
        const caja = U.el("div", "pl-bloque");
        const cab = U.el("div", "fila");
        cab.appendChild(U.el("h4", "pl-subtitulo", U.t(cad(b.seccion))));
        if (b.seccion !== "Aviso" && puedeQuitar(b.seccion, false)) {
          cab.appendChild(U.boton("Quitar esta sección", "enlace", () => { st.quitarSecciones.push(b.seccion); reiniciarVista(); repintar(); }));
        }
        caja.appendChild(cab);
        for (const linea of Array.isArray(b.lineas) ? b.lineas : []) {
          const fila = U.el("div", "fila pl-linea");
          fila.appendChild(U.el("span", "pl-linea-texto", U.t(cad(linea))));
          if (b.seccion !== "Aviso" && puedeQuitar(b.seccion, true)) {
            fila.appendChild(U.boton("Quitar", "enlace", () => { st.quitarLineas.push({ seccion: b.seccion, linea: cad(linea) }); reiniciarVista(); repintar(); }));
          }
          caja.appendChild(fila);
        }
        sec.appendChild(caja);
      }
      if (st.quitarSecciones.length || st.quitarLineas.length) {
        const quitadas = U.el("div", "pl-quitadas");
        quitadas.appendChild(U.el("h4", "pl-subtitulo", "Lo que quitaste"));
        st.quitarSecciones.forEach((s, i) => {
          const fila = U.el("div", "fila");
          fila.appendChild(U.el("span", "", "Sección: " + U.t(s)));
          fila.appendChild(U.boton("Volver a incluir", "enlace", () => { st.quitarSecciones.splice(i, 1); reiniciarVista(); repintar(); }));
          quitadas.appendChild(fila);
        });
        st.quitarLineas.forEach((q, i) => {
          const fila = U.el("div", "fila");
          fila.appendChild(U.el("span", "", "Línea: " + U.t(recortar(q.linea, 80))));
          fila.appendChild(U.boton("Volver a incluir", "enlace", () => { st.quitarLineas.splice(i, 1); reiniciarVista(); repintar(); }));
          quitadas.appendChild(fila);
        });
        sec.appendChild(quitadas);
      }
      const puedeSellar = !vista.error && hayPaquete() && typeof contexto.paquete.sellar === "function" && st.paquete !== null;
      sec.appendChild(U.casilla("Revisé esta vista previa", st.confirmoVista, (v) => { st.confirmoVista = v; repintar(); }));
      const sello = U.boton("Sellar el paquete", "btn", () => sellar());
      sello.disabled = !(puedeSellar && st.confirmoVista);
      sec.appendChild(sello);
      raiz.appendChild(paso("vista", "5. Vista previa y sellado", sec));
    }

    return {
      pintar(raiz) {
        raiz.appendChild(U.el("h2", "", U.t("Compartir con {psicologo}")));
        for (const t of TXT_CONSENTIMIENTO) raiz.appendChild(U.el("p", "nota pl-consentimiento", U.t(t)));
        pintarMensajes(U, raiz, estado);

        const per = U.el("div", "pl-periodo");
        const rej = U.el("div", "rejilla-2");
        rej.appendChild(U.campo("Desde", "date", st.desde, (v) => { st.desde = v; reiniciarVista(); repintar(); }));
        rej.appendChild(U.campo("Hasta", "date", st.hasta, (v) => { st.hasta = v; reiniciarVista(); repintar(); }));
        per.appendChild(rej);
        if (!periodoValido()) per.appendChild(U.el("p", "nota pl-error", "Elige un periodo con fechas válidas."));
        raiz.appendChild(paso("periodo", "1. Periodo", per));

        const defecto = U.el("div", "pl-defecto");
        const ul = U.el("ul", "pl-lista");
        for (const t of POR_DEFECTO) ul.appendChild(U.el("li", "", U.t(t)));
        defecto.appendChild(ul);
        defecto.appendChild(U.casilla(U.t("Retirar de este paquete los temas de carga pesada «para llevar a {psicologo}»"), st.retirarCarga,
          (v) => { st.retirarCarga = v; reiniciarVista(); repintar(); }));
        defecto.appendChild(U.el("p", "nota", "Si los retiras, el paquete solo dice que se retiró un tema, sin decir cuál."));
        defecto.appendChild(U.el("p", "nota", "Nunca sale: " + NUNCA_SALE.join(", ") + "."));
        raiz.appendChild(paso("defecto", "2. Lo que va por defecto", defecto));

        const sum = U.el("div", "pl-sumar");
        sum.appendChild(U.el("p", "nota", "Está apagado hasta que tú lo enciendes."));
        sum.appendChild(U.casilla("Entiendo que compartir es voluntario y que puedo revocarlo", st.acepta, (v) => { st.acepta = v; repintar(); }));
        for (const [col, nombre] of SUMABLES) {
          const fila = U.el("div", "fila pl-sumable");
          fila.appendChild(U.el("span", "", nombre));
          const b = U.boton("Compartir del " + st.desde + " al " + st.hasta, "ghost", () => otorgar(col));
          b.disabled = !(st.acepta && periodoValido());
          fila.appendChild(b);
          sum.appendChild(fila);
        }
        raiz.appendChild(paso("sumar", "3. Lo que puedes sumar", sum));

        pintarPermisos(raiz, lista(U.proceso().permiso));
        pintarVista(raiz);

        raiz.appendChild(U.el("p", "aviso-neutro pl-urgencias", "Esto no es un canal de urgencias."));
        raiz.appendChild(U.el("p", "aviso-neutro", U.t(TEXTOS.ayuda_inmediata)));
        if (typeof contexto.crearAyudaInmediata === "function") raiz.appendChild(contexto.crearAyudaInmediata());
      }
    };
  });
}

// ---------------------------------------------------------------- puerta única

/** Monta una de las cuatro vistas: "plan", "recomendaciones", "compartir" o "bitacora". */
export function montarUIPlan(vista, contenedor, contexto) {
  if (vista === "recomendaciones") return montarRecomendaciones(contenedor, contexto);
  if (vista === "compartir") return montarCompartir(contenedor, contexto);
  if (vista === "bitacora") return montarBitacora(contenedor, contexto);
  return montarPlan(contenedor, contexto);
}

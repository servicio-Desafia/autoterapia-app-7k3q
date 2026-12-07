// ui-lector.js · Modo del psicólogo (propietario: UI-LECTOR). Especificación del proceso, 3.13 y 4.5.
// Abre un paquete semanal recibido, comprueba su firma, su cifrado y su lista de control, muestra solo lo que la persona compartió,
// y arma la devolución firmada (recomendaciones, citas, sesión, cuestionarios y curso). No edita nada de la persona.
// Todo texto entra con textContent y los nodos se crean con createElement. Sin red y sin analítica.
// Importar el módulo no toca el navegador. Las vistas reciben todo por el contexto y no importan storage.js.
// Este modo no tiene Diario, Mapa ni Simulador. El mapa ubica temas y no califica: aquí no hay conteos ni comparaciones.
// La carga pesada se trabaja con el psicólogo en sesión. Ningún texto de esta pantalla habla de medicación ni de salud mental:
// ante esos temas se remite al profesional que trata a la persona.
//
// Contexto que lee (ContextoLector). Todo lo que no se nombra como opcional es obligatorio:
//   obtenerConfig(): Config
//   subtle: SubtleCrypto, azar: { getRandomValues }
//   almacenLector: { listar(col), guardar(col, id, datos), borrar(col, id) }   base «autoterapia_lector» (COLECCIONES_LECTOR)
//   aparato: string «a_…»                    id de este aparato
//   ahora(): Date                            opcional
//   descargar(nombre: string, contenido: Blob): void
//   llavero: { huellas(), publicas(), firmar(texto), derivarCon(publicaAjena, sal) }   opcional; solo para el modo de par de claves
//   pares(): Promise<Array<{ huella_firma, firma: JWK, acuerdo: JWK }>> | Array   opcional; aparatos emparejados en persona
//   modulosCurso(): object[]                 opcional; módulos validados de la ruta del curso
//   iteraciones: number                      opcional; iteraciones de la frase al sellar (por defecto ITERACIONES_FRASE)
//   crearAyudaInmediata(): HTMLElement       opcional
//   anotar(accion: string, objeto: object): Promise|void   opcional; deja la entrada en la bitácora
// Cada montar devuelve { destruir(), listo, irA(vista), repintar() }.

import { hoy, nuevoId } from "./logica.js";
import { revisarTextoLibre } from "./ui-crisis.js";
import { validarCualquiera } from "./esquema.js";
import { ITERACIONES_FRASE, huellaClavePublica } from "./cripto.js";
import {
  MAX_BYTES_SOBRE, textoASobre, sobreATexto, abrir, sellar, armar, vistaPrevia, huellaVista,
  revisarSecuencia, objetosDelPsicologo, nombreArchivo, huellaSobre, huellaTexto
} from "./paquete.js";
import { CLASES_RECOMENDACION, PARAMETROS_AJUSTABLES } from "./plan.js";
import { TIPOS_CITA, MODALIDADES } from "./proceso.js";

// ---------------------------------------------------------------- constantes y textos

export const NOMBRE_BD_LECTOR = "autoterapia_lector";
export const COLECCIONES_LECTOR = Object.freeze(["paquete_recibido", "borrador_devolucion", "devolucion_enviada"]);
export const VISTAS_LECTOR = Object.freeze(["paquetes", "para_la_sesion", "plan", "sesion", "tests", "curso", "devolucion"]);

const ID_BORRADOR = "bd_actual";
const OCULTAR_SECCION = "Lo que no sale de tu aparato";

export const TEXTO_NO_URGENCIAS = "Esta pantalla y el paquete no son un canal de urgencias.";
export const TEXTO_SOLO_LECTURA = "Aquí lees lo que la persona decidió compartir. No puedes cambiar nada suyo.";
export const TEXTO_SIN_PAQUETE = "Aún no has abierto ningún paquete.";
export const TEXTO_SIN_ESCRITOR = "Este aparato no puede guardar cambios ahora.";
export const TEXTO_NO_GUARDO = "No se pudo guardar. Intenta de nuevo.";
export const TEXTO_RETIRADO = "La persona pidió retirar una parte de lo que ya habías recibido. Esa parte no se muestra.";
export const TEXTO_SIN_FIRMA = "Este paquete se abrió con la frase acordada. No lleva firma.";
export const TEXTO_FIRMA_VALIDA = "La firma coincide con el aparato emparejado.";
export const TEXTO_MANIFIESTO_OK = "El contenido coincide con la lista de control del paquete.";
export const TEXTO_YA_ABIERTO = "Este paquete ya estaba abierto. No se guardó de nuevo.";
export const TEXTO_GUARDADO = "Paquete abierto y guardado en este aparato.";
export const TEXTO_FRASE_NO_SE_GUARDA = "La frase no se guarda. Se pide cada vez.";
export const TEXTO_MEDICACION =
  "Si la persona pregunta por medicación o por su salud mental, remítela al profesional que la trata.";
export const TEXTO_DEVOLUCION_PROPUESTA =
  "Todo lo que va en la devolución llega a la persona como propuesta. Ella decide qué acepta.";
export const TEXTO_LECTURA_PROPIA = "La lectura de un cuestionario es tuya. La aplicación no calcula nada con las respuestas.";

export const AVISOS = Object.freeze({
  no_es_paquete: "Este archivo no es un paquete de la aplicación. No se abrió.",
  pide_frase: "Este paquete se abre con una frase. Escríbela y vuelve a intentar.",
  alterado: "No se pudo abrir este paquete. La frase puede no coincidir o el archivo pudo dañarse en el camino. No se muestra nada de su contenido. Pide que lo envíen de nuevo.",
  invalido: "El contenido de este paquete no tiene la forma esperada. No se muestra. Pide que lo envíen de nuevo.",
  contenido_alterado: "El contenido de este paquete no coincide con su lista de control. No se muestra. Pide que lo envíen de nuevo.",
  firma_no_valida: "La firma de este paquete no coincide con el aparato emparejado. No se muestra. Pide que lo envíen de nuevo.",
  par_desconocido: "Este paquete viene de un aparato que aún no está emparejado en este aparato. Empareja primero en persona.",
  sin_claves_propias: "Este aparato no tiene claves propias para abrir este paquete.",
  tipo_no_admitido: "Este modo recibe paquetes semanales de la persona. Este paquete es de otro tipo y no se abrió.",
  demasiado_grande: "El archivo es demasiado grande para ser un paquete. No se abrió.",
  no_abre: "No se pudo abrir este paquete. No se muestra nada de su contenido."
});

const PALABRAS_ESTADO_TAREA = {
  propuesta: "Propuesta", aceptada: "Aceptada", en_curso: "En curso", entregada: "Entregada",
  vista_por_psicologo: "Vista", cerrada: "Cerrada", pospuesta: "Pospuesta", descartada: "Descartada"
};
const ROTULO_CLASE = {
  indicacion: "Indicación", ajuste_de_parametro: "Ajuste de un umbral", pausa: "Pausa", observacion: "Observación"
};
const ROTULO_TIPO_CITA = {
  sesion: "Sesión", seguimiento: "Seguimiento", aplicacion_test: "Aplicación de un cuestionario", revision_fase: "Revisión de fase", otra: "Otra"
};
const ROTULO_MODALIDAD = { presencial: "Presencial", virtual: "Virtual", telefonica: "Telefónica" };
const ROTULO_VISTA = {
  paquetes: "Paquetes", para_la_sesion: "Para la sesión", plan: "Plan", sesion: "Sesión", tests: "Cuestionarios", curso: "Curso", devolucion: "Devolución"
};
const ROTULO_PARAMETRO = {
  umbral_pico_lpm: "Umbral de pico, en latidos por minuto",
  pausa_sesiones_consecutivas: "Sesiones seguidas para la pausa",
  pausa_dias_bienestar: "Días seguidos de sueño o ánimo bajos para la pausa",
  bienestar_umbral_bajo: "Valor desde el cual el sueño o el ánimo cuentan como bajos"
};

/** Clave de la lista del contenido → colección. Igual que en paquete.js. */
const COLECCION_DE_LISTA = Object.freeze({
  plan: "plan", fases: "fase", tareas: "tarea", entregas: "entrega", recomendaciones: "recomendacion",
  citas: "cita", sesiones_psicologo: "sesion_psicologo", conclusiones: "conclusion", seguimientos: "seguimiento",
  aplicaciones_test: "aplicacion_test", instrumentos: "instrumento", modulos_curso: "modulo_curso",
  avance_curso: "avance_curso", documentos: "documento"
});
const COLECCION_DE_REGISTROS = Object.freeze({
  diario: "diario", estudio: "estudio", sesiones: "sesiones", sesion_corta: "sesion_corta", bienestar: "bienestar"
});

// ---------------------------------------------------------------- utilidades puras

const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const lista = (x) => (Array.isArray(x) ? x.filter(esObjeto) : []);
const cad = (x) => (x === null || x === undefined ? "" : String(x));
const copia = (x) => JSON.parse(JSON.stringify(x));
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function rechazo(estado) {
  return { ok: false, estado, aviso: AVISOS[estado] || AVISOS.no_abre, paquete: null };
}

/** Todas las solicitudes de retiro que traen los paquetes guardados, sin repetir el permiso. */
export function retirosDe(entradas) {
  const vistos = new Map();
  for (const e of lista(entradas)) {
    const c = esObjeto(e.paquete) && esObjeto(e.paquete.contenido) ? e.paquete.contenido : {};
    for (const r of lista(c.retiros)) {
      if (typeof r.permiso_id === "string" && !vistos.has(r.permiso_id)) vistos.set(r.permiso_id, copia(r));
    }
  }
  return [...vistos.values()].sort((a, b) => cmp(cad(a.revocado), cad(b.revocado)) || cmp(cad(a.permiso_id), cad(b.permiso_id)));
}

/**
 * Quita de una copia del paquete lo que una solicitud de retiro cubre. Solo aplica a lo recibido
 * en paquetes creados hasta el momento de la revocación. Devuelve { paquete, quitados }.
 */
export function quitarRetirados(paquete, retiros) {
  const copiaPaquete = copia(paquete);
  const creado = Date.parse(cad(copiaPaquete.creado));
  const aplican = lista(retiros).filter((r) => {
    const rev = Date.parse(cad(r.revocado));
    return Number.isFinite(rev) && Number.isFinite(creado) && creado <= rev;
  });
  let quitados = 0;
  const adjuntosFuera = new Set();
  const cubre = (coleccion, reg) => aplican.some((r) => r.coleccion === coleccion && (r.alcance === "registro"
    ? cad(r.registro_id) === cad(reg.id)
    : typeof reg.fecha === "string" && reg.fecha >= cad(r.desde) && reg.fecha <= cad(r.hasta)));
  const filtrar = (items, coleccion) => lista(items).filter((reg) => {
    if (!cubre(coleccion, reg)) return true;
    quitados += 1;
    if (coleccion === "documento" && typeof reg.adjunto_id === "string") adjuntosFuera.add(reg.adjunto_id);
    return false;
  });
  const c = esObjeto(copiaPaquete.contenido) ? copiaPaquete.contenido : {};
  for (const [clave, coleccion] of Object.entries(COLECCION_DE_LISTA)) if (Array.isArray(c[clave])) c[clave] = filtrar(c[clave], coleccion);
  if (esObjeto(c.registros_compartidos)) {
    for (const [clave, coleccion] of Object.entries(COLECCION_DE_REGISTROS)) {
      if (Array.isArray(c.registros_compartidos[clave])) c.registros_compartidos[clave] = filtrar(c.registros_compartidos[clave], coleccion);
    }
  }
  if (Array.isArray(c.adjuntos)) c.adjuntos = c.adjuntos.filter((a) => !adjuntosFuera.has(a.adjunto_id));
  copiaPaquete.contenido = c;
  return { paquete: copiaPaquete, quitados };
}

/** Lo que ve el psicólogo: lo mismo que la vista previa de la persona, sin lo retirado y sin el aviso dirigido a la persona. */
export function vistaDeLectura(paquete, retiros) {
  const q = quitarRetirados(paquete, retiros);
  return { secciones: vistaPrevia(q.paquete).filter((s) => s.seccion !== OCULTAR_SECCION), quitados: q.quitados };
}

/** Abre un paquete recibido. Nunca lanza: devuelve { ok, estado, aviso, paquete, ... }. Sin contenido si algo no cuadra. */
export async function abrirRecibido(texto, entrada, deps) {
  const e = esObjeto(entrada) ? entrada : {};
  const d = esObjeto(deps) ? deps : {};
  if (typeof texto === "string" && texto.length > MAX_BYTES_SOBRE) return rechazo("demasiado_grande");
  let sobre;
  try {
    sobre = textoASobre(texto);
  } catch {
    return rechazo("no_es_paquete");
  }
  let claves;
  if (sobre.modo === "frase") {
    if (typeof e.frase !== "string" || e.frase === "") return rechazo("pide_frase");
    claves = { frase: e.frase };
  } else {
    let pares = [];
    try {
      pares = typeof d.pares === "function" ? await d.pares() : [];
    } catch {
      pares = [];
    }
    const par = lista(pares).find((p) => p.huella_firma === sobre.firma.huella_clave);
    if (!par) return rechazo("par_desconocido");
    if (!d.llavero || typeof d.llavero.derivarCon !== "function") return rechazo("sin_claves_propias");
    claves = { derivar: (efimera, sal) => d.llavero.derivarCon(efimera, sal), publicaFirma: par.firma };
  }
  let r;
  try {
    r = await abrir(sobre, claves, d.subtle, {});
  } catch (err) {
    const c = err && err.codigo;
    if (c === "FRASE_INVALIDA") return rechazo("pide_frase");
    if (c === "DESCIFRADO_FALLIDO") return rechazo("alterado");
    if (c === "PAQUETE_INVALIDO" || c === "SOBRE_INVALIDO") return rechazo("invalido");
    return rechazo("no_abre");
  }
  if (r.paquete.tipo !== "semanal") return rechazo("tipo_no_admitido");
  if (!r.manifiesto.ok) return rechazo("contenido_alterado");
  if (r.modo === "par" && r.firma !== "valida") return rechazo("firma_no_valida");
  let ultimo = null;
  try {
    ultimo = typeof d.ultimo === "function" ? await d.ultimo(r.paquete.emisor.aparato) : null;
  } catch {
    ultimo = null;
  }
  const avisos = [];
  const propios = objetosDelPsicologo(r.paquete, esObjeto(d.conocidas) ? d.conocidas : {});
  if (propios.no_coinciden.length) {
    avisos.push("Hay objetos marcados como tuyos con una versión distinta de la que enviaste. Se muestran como los registró la persona.");
  }
  return {
    ok: true,
    estado: "abierto",
    aviso: "",
    paquete: r.paquete,
    firma: r.firma,
    modo: r.modo,
    secuencia: revisarSecuencia(r.paquete, ultimo),
    huella_sobre: r.huella_sobre,
    manifiesto: r.manifiesto,
    avisos
  };
}

/** Líneas de verificación para mostrar junto al paquete. Sin cifras que califiquen. */
export function lineasDeVerificacion(entrada) {
  const l = [];
  l.push(entrada.firma === "valida" ? TEXTO_FIRMA_VALIDA : TEXTO_SIN_FIRMA);
  l.push(TEXTO_MANIFIESTO_OK);
  if (esObjeto(entrada.secuencia) && entrada.secuencia.texto) l.push(entrada.secuencia.texto);
  for (const a of lista(entrada.avisos).length ? entrada.avisos : []) l.push(a);
  return l;
}

/** Borrador vacío de la devolución. */
export function borradorVacio(ahoraISO) {
  return {
    id: ID_BORRADOR, creado: ahoraISO, modificado: ahoraISO,
    recomendaciones: [], citas: [],
    sesion: { id: "", fecha: "", hora: "", duracion_min: "50", modalidad: "presencial", temas: "", acuerdos: [], conclusiones: [] },
    tests: [], modulos_ids: [], modulos_revisados: [], tareas_vistas: [], respuestas_validacion: [], retiros_confirmados: []
  };
}

function normalizarBorrador(b, ahoraISO) {
  const v = borradorVacio(ahoraISO);
  if (!esObjeto(b)) return v;
  const s = esObjeto(b.sesion) ? b.sesion : {};
  return {
    ...v, ...b,
    recomendaciones: lista(b.recomendaciones), citas: lista(b.citas), tests: lista(b.tests),
    sesion: { ...v.sesion, ...s, acuerdos: lista(s.acuerdos), conclusiones: lista(s.conclusiones) },
    modulos_ids: Array.isArray(b.modulos_ids) ? b.modulos_ids.filter((x) => typeof x === "string") : [],
    modulos_revisados: Array.isArray(b.modulos_revisados) ? b.modulos_revisados.filter((x) => typeof x === "string") : [],
    tareas_vistas: Array.isArray(b.tareas_vistas) ? b.tareas_vistas.filter((x) => typeof x === "string") : [],
    respuestas_validacion: lista(b.respuestas_validacion),
    retiros_confirmados: Array.isArray(b.retiros_confirmados) ? b.retiros_confirmados.filter((x) => typeof x === "string") : []
  };
}

const haySesion = (s) => cad(s.fecha) !== "" || cad(s.temas).trim() !== "" || lista(s.acuerdos).length > 0 || lista(s.conclusiones).length > 0;

/**
 * Convierte el borrador en registros de colecciones, todos con autor «psicologo». Cada uno pasa por su validación.
 * Devuelve { datos: { coleccion: [registro] }, problemas: [texto], vacio: boolean }.
 */
export function datosDeDevolucion(borrador, opciones) {
  const o = esObjeto(opciones) ? opciones : {};
  const b = normalizarBorrador(borrador, "");
  const ahora = o.ahora instanceof Date ? o.ahora : new Date();
  const iso = ahora.toISOString();
  const aparato = typeof o.aparato === "string" && o.aparato !== "" ? o.aparato : "a_lector";
  const com = (item) => ({ creado: cad(item.creado) || iso, modificado: iso, version: 1, autor: "psicologo", aparato });
  const datos = {};
  const problemas = [];
  const poner = (coleccion, registro, rotulo) => {
    const v = validarCualquiera(coleccion, registro);
    if (!v.ok) { problemas.push(rotulo + " no está completa y no va en la devolución. " + cad(v.errores[0])); return false; }
    (datos[coleccion] = datos[coleccion] || []).push(v.registro);
    return true;
  };
  const fechaHoy = hoy(ahora);

  const idsRecomendacion = [];
  b.recomendaciones.forEach((r, i) => {
    const reg = {
      ...com(r), id: r.id, fecha: cad(r.fecha) || fechaHoy, texto: cad(r.texto), clase: cad(r.clase) || "indicacion",
      estado: "recibida", ingresada_por: "psicologo"
    };
    if (reg.clase === "ajuste_de_parametro") reg.parametro = { clave: cad(r.param_clave), valor: cad(r.param_valor) };
    if (poner("recomendacion", reg, "La recomendación " + (i + 1))) idsRecomendacion.push(r.id);
  });
  b.citas.forEach((c, i) => {
    poner("cita", {
      ...com(c), id: c.id, fecha: cad(c.fecha), hora: cad(c.hora), duracion_min: cad(c.duracion_min) || "50",
      tipo: cad(c.tipo) || "sesion", modalidad: cad(c.modalidad) || "presencial", lugar: "", enlace: "", estado: "propuesta",
      preparacion: "", nota: ""
    }, "La cita " + (i + 1));
  });
  if (haySesion(b.sesion) && b.sesion.id) {
    const s = b.sesion;
    const idsConclusion = [];
    s.conclusiones.forEach((c, i) => {
      if (poner("conclusion", {
        ...com(c), id: c.id, fecha: cad(s.fecha) || fechaHoy, texto: cad(c.texto), alcance: "sesion", estado: "vigente", ingresada_por: "psicologo",
        origen: { coleccion: "sesion_psicologo", id: s.id }
      }, "La conclusión " + (i + 1))) idsConclusion.push(c.id);
    });
    poner("sesion_psicologo", {
      ...com(s), id: s.id, fecha: cad(s.fecha), hora: cad(s.hora), duracion_min: cad(s.duracion_min) || "50",
      modalidad: cad(s.modalidad) || "presencial", temas: cad(s.temas), acuerdos: s.acuerdos.map((a) => ({ texto: cad(a.texto), responsable: cad(a.responsable) || "persona", tarea_id: "" })),
      conclusion_ids: idsConclusion, recomendacion_ids: idsRecomendacion, estado: "registrada"
    }, "La sesión");
  }
  b.tests.forEach((t, i) => {
    const ins = esObjeto(t.instrumento) ? t.instrumento : {};
    const ap = esObjeto(t.aplicacion) ? t.aplicacion : {};
    const lectura = cad(ap.resultado_psicologo).trim() !== "" || cad(ap.valor_psicologo).trim() !== "";
    const okIns = poner("instrumento", {
      ...com(ins), id: ins.id, nombre: cad(ins.nombre), sigla: cad(ins.sigla), instrucciones: cad(ins.instrucciones),
      licencia: "por_verificar", solo_ficha: "si", items: []
    }, "El cuestionario " + (i + 1));
    if (okIns) {
      poner("aplicacion_test", {
        ...com(ap), id: ap.id, instrumento_id: ins.id, modo: cad(ap.modo) || "en_consulta", fecha_asignada: cad(ap.fecha_asignada) || fechaHoy,
        fecha_respuesta: lectura ? fechaHoy : "", estado: lectura ? "con_resultado" : "asignada", respuestas: [],
        resultado_psicologo: cad(ap.resultado_psicologo), valor_psicologo: cad(ap.valor_psicologo),
        valor_psicologo_nota: cad(ap.valor_psicologo_nota)
      }, "La asignación " + (i + 1));
    }
  });
  const modulos = typeof o.modulosCurso === "function" ? lista(o.modulosCurso()) : lista(o.modulosCurso);
  for (const id of b.modulos_ids) {
    const m = modulos.find((x) => x.id === id);
    if (m) poner("modulo_curso", { ...m, autor: "psicologo", aparato, modificado: cad(m.modificado) || iso, creado: cad(m.creado) || iso }, "El módulo «" + cad(m.titulo) + "»");
  }
  const extras = b.tareas_vistas.length + b.respuestas_validacion.length + b.retiros_confirmados.length;
  const vacio = Object.keys(datos).length === 0 && extras === 0;
  return { datos, problemas, vacio };
}

// ---------------------------------------------------------------- ayudas de DOM

function el(doc, tag, clase, texto) {
  const e = doc.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined && texto !== null) e.textContent = texto;
  return e;
}
function agregar(padre, ...hijos) {
  for (const h of hijos) if (h) padre.appendChild(h);
  return padre;
}
function boton(doc, texto, clase, alClick) {
  const b = el(doc, "button", clase || "ghost lc-boton", texto);
  b.type = "button";
  if (alClick) b.addEventListener("click", alClick);
  return b;
}
function campo(doc, rotulo, control) {
  const l = el(doc, "label", "lc-campo");
  agregar(l, el(doc, "span", "lc-rotulo", rotulo), control);
  return l;
}
function entrada(doc, tipo, valor, alCambiar, maximo) {
  const i = el(doc, "input", "lc-control");
  i.type = tipo;
  i.value = valor === undefined || valor === null ? "" : String(valor);
  if (maximo) i.maxLength = maximo;
  const f = () => alCambiar(i.value);
  i.addEventListener("input", f);
  i.addEventListener("change", f);
  return i;
}
function areaTexto(doc, valor, alCambiar, maximo) {
  const a = el(doc, "textarea", "lc-control lc-area");
  a.value = valor === undefined || valor === null ? "" : String(valor);
  if (maximo) a.maxLength = maximo;
  const f = () => alCambiar(a.value);
  a.addEventListener("input", f);
  a.addEventListener("change", f);
  return a;
}
function selector(doc, opciones, valor, alCambiar) {
  const s = el(doc, "select", "lc-control");
  for (const [v, rotulo] of opciones) {
    const o = el(doc, "option", "", rotulo);
    o.value = v;
    s.appendChild(o);
  }
  s.value = valor;
  s.addEventListener("change", () => alCambiar(s.value));
  return s;
}
function casilla(doc, rotulo, marcada, alCambiar) {
  const l = el(doc, "label", "lc-casilla");
  const c = el(doc, "input", "");
  c.type = "checkbox";
  c.checked = !!marcada;
  c.addEventListener("change", () => alCambiar(!!c.checked));
  agregar(l, c, el(doc, "span", "", rotulo));
  return l;
}
function seccionLineas(doc, titulo, lineas) {
  const s = el(doc, "section", "lc-bloque");
  agregar(s, el(doc, "h3", "lc-subtitulo", titulo));
  const ul = el(doc, "ul", "lc-lista");
  for (const l of lineas) agregar(ul, el(doc, "li", "", l));
  return agregar(s, ul);
}
// Sección plegable nativa (details). Cada resumen hace de fila del índice: un toque la abre. El estado abierto vive en `abiertas`.
function seccionPlegable(doc, titulo, lineas, abiertas) {
  const d = el(doc, "details", "lc-plegable");
  d.open = abiertas.has(titulo);
  d.addEventListener("toggle", () => { if (d.open) abiertas.add(titulo); else abiertas.delete(titulo); });
  agregar(d, el(doc, "summary", "lc-resumen", titulo));
  const cuerpo = el(doc, "div", "lc-plegable-cuerpo");
  const ul = el(doc, "ul", "lc-lista");
  for (const l of lineas) agregar(ul, el(doc, "li", "", l));
  agregar(cuerpo, ul);
  return agregar(d, cuerpo);
}
const fechaCorta = (iso) => cad(iso).slice(0, 10);

// ---------------------------------------------------------------- montaje

/**
 * Monta el modo del psicólogo con su navegación de siete vistas.
 * @param {HTMLElement} contenedor
 * @param {object} contexto ContextoLector (ver arriba)
 * @param {string} [vistaInicial] una de VISTAS_LECTOR
 */
export function montarLector(contenedor, contexto, vistaInicial) {
  const doc = contenedor.ownerDocument;
  const ctx = esObjeto(contexto) ? contexto : {};
  const reloj = () => (typeof ctx.ahora === "function" ? ctx.ahora() : new Date());
  const almacen = ctx.almacenLector;
  const st = {
    vista: VISTAS_LECTOR.includes(vistaInicial) ? vistaInicial : "paquetes",
    entradas: [], enviadas: [], borrador: normalizarBorrador(null, reloj().toISOString()),
    actualId: "", texto: "", nombreArchivo: "", frase: "", resultado: null, mensaje: "", errores: [],
    f: { rec: null, cita: null, acuerdo: null, conclusion: null, test: null, respuestas: {} },
    devol: null, vioVista: false, modo: "frase", fraseSello: "", construyendo: false, destruido: false,
    abiertas: new Set(), lecturaIniciada: false
  };
  const nuevoFormulario = () => ({
    rec: { texto: "", clase: "indicacion", param_clave: "umbral_pico_lpm", param_valor: "" },
    cita: { fecha: "", hora: "", tipo: "sesion", modalidad: "presencial" },
    acuerdo: { texto: "", responsable: "persona" },
    conclusion: { texto: "" },
    test: { nombre: "", sigla: "", instrucciones: "" },
    respuestas: {}
  });
  st.f = nuevoFormulario();

  const raiz = el(doc, "div", "lc-raiz");
  contenedor.appendChild(raiz);

  const puedeGuardar = () => esObjeto(almacen) && typeof almacen.guardar === "function" && typeof almacen.listar === "function";

  async function cargar() {
    if (!puedeGuardar()) return;
    const [entradas, enviadas, borradores] = await Promise.all([
      almacen.listar("paquete_recibido"), almacen.listar("devolucion_enviada"), almacen.listar("borrador_devolucion")
    ]);
    st.entradas = lista(entradas).sort((a, b) => cmp(cad(a.paquete && a.paquete.creado), cad(b.paquete && b.paquete.creado)) || cmp(a.secuencia, b.secuencia));
    st.enviadas = lista(enviadas).sort((a, b) => a.secuencia - b.secuencia);
    st.borrador = normalizarBorrador(lista(borradores).find((x) => x.id === ID_BORRADOR), reloj().toISOString());
    if (!st.actualId && st.entradas.length) st.actualId = st.entradas[st.entradas.length - 1].id;
  }

  // Textos del borrador que la guardia ya revisó: cada texto se revisa una vez, no cada vez que se guarda el borrador.
  const revisados = new Set();
  function textosSinRevisar(v, salida = []) {
    if (typeof v === "string") {
      if (v.trim() !== "" && !revisados.has(v)) { revisados.add(v); salida.push(v); }
    } else if (Array.isArray(v)) {
      for (const x of v) textosSinRevisar(x, salida);
    } else if (esObjeto(v)) {
      for (const k of Object.keys(v)) textosSinRevisar(v[k], salida);
    }
    return salida;
  }

  async function guardarBorrador() {
    try { revisarTextoLibre(ctx, doc, "lector", textosSinRevisar(st.borrador)); } catch { /* la guardia no frena el guardado */ }
    st.borrador.modificado = reloj().toISOString();
    st.devol = null;
    st.vioVista = false;
    if (!puedeGuardar()) { st.errores = [TEXTO_SIN_ESCRITOR]; return false; }
    try {
      await almacen.guardar("borrador_devolucion", ID_BORRADOR, copia(st.borrador));
      return true;
    } catch {
      st.errores = [TEXTO_NO_GUARDO];
      return false;
    }
  }

  // Retiro real: reescribe lo guardado sin lo retirado (registros y adjuntos). Si no se puede escribir, devuelve false y nada se da por retirado.
  async function retirarDeLoGuardado() {
    if (!puedeGuardar()) { st.errores = [TEXTO_SIN_ESCRITOR]; return false; }
    const rs = retiros();
    try {
      for (const e of st.entradas) {
        const q = quitarRetirados(e.paquete, rs);
        if (q.quitados > 0) {
          await almacen.guardar("paquete_recibido", e.id, copia({ ...e, paquete: q.paquete }));
          e.paquete = q.paquete;
        }
      }
      return true;
    } catch {
      st.errores = [TEXTO_NO_GUARDO];
      return false;
    }
  }

  const entradaActual = () => st.entradas.find((e) => e.id === st.actualId) || null;
  const retiros = () => retirosDe(st.entradas);

  function repintar() {
    if (st.destruido) return;
    raiz.textContent = "";
    pintarNavegacion();
    const p = el(doc, "div", "lc-pantalla");
    if (st.errores.length) {
      const c = el(doc, "div", "tarjeta lc-errores");
      for (const e of st.errores) agregar(c, el(doc, "p", "lc-error", e));
      agregar(p, c);
    }
    if (st.mensaje) agregar(p, el(doc, "p", "aviso-neutro lc-mensaje", st.mensaje));
    const vistas = {
      paquetes: pintarPaquetes, para_la_sesion: pintarLectura, plan: pintarPlan, sesion: pintarSesion,
      tests: pintarTests, curso: pintarCurso, devolucion: pintarDevolucion
    };
    vistas[st.vista](p);
    agregar(raiz, p);
    agregar(raiz, el(doc, "p", "aviso-neutro lc-urgencias", TEXTO_NO_URGENCIAS));
    agregar(raiz, el(doc, "p", "aviso-neutro lc-medicacion", TEXTO_MEDICACION));
    if (typeof ctx.crearAyudaInmediata === "function") agregar(raiz, ctx.crearAyudaInmediata());
  }

  function ir(vista) {
    if (!VISTAS_LECTOR.includes(vista)) return;
    st.vista = vista;
    st.errores = [];
    st.mensaje = "";
    repintar();
  }

  function pintarNavegacion() {
    const nav = el(doc, "nav", "lc-nav");
    nav.setAttribute("aria-label", "Modo del psicólogo");
    for (const v of VISTAS_LECTOR) {
      const b = boton(doc, ROTULO_VISTA[v], "ghost lc-nav-boton" + (v === st.vista ? " lc-activa" : ""), () => ir(v));
      if (v === st.vista) b.setAttribute("aria-current", "page");
      agregar(nav, b);
    }
    agregar(raiz, nav);
  }

  function encabezado(p, titulo) {
    agregar(p, el(doc, "h2", "titulo-seccion lc-titulo", titulo));
  }

  function sinPaquete(p) {
    agregar(p, el(doc, "p", "vacio lc-vacio", TEXTO_SIN_PAQUETE));
    agregar(p, boton(doc, "Ir a Paquetes", "ghost lc-boton", () => ir("paquetes")));
  }

  // ---- Paquetes

  async function procesarArchivo() {
    st.errores = [];
    st.mensaje = "";
    if (!st.texto) { st.errores = ["Elige primero el archivo del paquete."]; repintar(); return; }
    const frase = st.frase;
    st.frase = "";
    const deps = {
      subtle: ctx.subtle,
      llavero: ctx.llavero,
      pares: async () => (typeof ctx.pares === "function" ? ctx.pares() : []),
      ultimo: async (aparato) => {
        const prev = st.entradas.filter((e) => e.emisor_aparato === aparato).sort((a, b) => b.secuencia - a.secuencia)[0];
        return prev ? { secuencia: prev.secuencia, huella_sobre: prev.huella_sobre } : null;
      },
      conocidas: conocidasDeEnviadas()
    };
    const r = await abrirRecibido(st.texto, { frase }, deps);
    st.resultado = r;
    if (!r.ok) { repintar(); return; }
    const id = "pr_" + r.huella_sobre.slice(0, 40);
    if (st.entradas.some((e) => e.id === id)) {
      st.actualId = id;
      st.mensaje = TEXTO_YA_ABIERTO;
      st.texto = ""; st.nombreArchivo = "";
      repintar();
      return;
    }
    const entradaNueva = {
      id, huella_sobre: r.huella_sobre, paquete_id: r.paquete.id, secuencia: r.paquete.secuencia,
      emisor_aparato: r.paquete.emisor.aparato, recibido: reloj().toISOString(), firma: r.firma, modo: r.modo,
      verificacion: lineasDeVerificacion(r), paquete: r.paquete
    };
    if (!puedeGuardar()) { st.errores = [TEXTO_SIN_ESCRITOR]; repintar(); return; }
    try {
      await almacen.guardar("paquete_recibido", id, copia(entradaNueva));
    } catch {
      st.errores = [TEXTO_NO_GUARDO];
      repintar();
      return;
    }
    st.entradas.push(entradaNueva);
    st.entradas.sort((a, b) => cmp(cad(a.paquete.creado), cad(b.paquete.creado)) || a.secuencia - b.secuencia);
    st.actualId = id;
    st.texto = ""; st.nombreArchivo = "";
    st.mensaje = TEXTO_GUARDADO;
    if (typeof ctx.anotar === "function") {
      try { await ctx.anotar("abrir_paquete", { coleccion: "paquete", id: r.paquete.id }); } catch { /* la bitácora no frena la lectura */ }
    }
    repintar();
  }

  function conocidasDeEnviadas() {
    const m = {};
    for (const e of st.enviadas) for (const x of lista(e.manifiesto)) m[cad(x.coleccion) + "/" + cad(x.id)] = cad(x.huella);
    return m;
  }

  function pintarPaquetes(p) {
    encabezado(p, "Paquetes");
    agregar(p, el(doc, "p", "lc-texto", TEXTO_SOLO_LECTURA));
    const caja = el(doc, "div", "tarjeta lc-abrir");
    const archivo = el(doc, "input", "lc-control");
    archivo.type = "file";
    archivo.addEventListener("change", async () => {
      const f = archivo.files && archivo.files[0];
      if (!f) return;
      st.errores = [];
      if (typeof f.size === "number" && f.size > MAX_BYTES_SOBRE) { st.texto = ""; st.resultado = rechazo("demasiado_grande"); repintar(); return; }
      try {
        st.texto = await f.text();
        st.nombreArchivo = cad(f.name);
        st.resultado = null;
      } catch {
        st.texto = "";
        st.errores = ["No se pudo leer el archivo."];
      }
      repintar();
    });
    agregar(caja, campo(doc, "Archivo del paquete", archivo));
    if (st.nombreArchivo) agregar(caja, el(doc, "p", "lc-texto", "Archivo listo para abrir."));
    const frase = entrada(doc, "password", st.frase, (v) => { st.frase = v; });
    frase.autocomplete = "off";
    agregar(caja, campo(doc, "Frase acordada en persona (si el paquete la pide)", frase));
    agregar(caja, el(doc, "p", "lc-nota", TEXTO_FRASE_NO_SE_GUARDA));
    agregar(caja, boton(doc, "Abrir el paquete", "btn lc-boton", procesarArchivo));
    agregar(p, caja);

    const r = st.resultado;
    if (r && !r.ok) agregar(p, el(doc, "p", "aviso-neutro lc-aviso", r.aviso));
    if (r && r.ok) {
      const c = el(doc, "div", "tarjeta lc-verificacion");
      agregar(c, seccionLineas(doc, "Comprobación", lineasDeVerificacion(r)));
      agregar(p, c);
    }

    agregar(p, el(doc, "h3", "lc-subtitulo", "Paquetes abiertos"));
    if (!st.entradas.length) { agregar(p, el(doc, "p", "vacio lc-vacio", TEXTO_SIN_PAQUETE)); return; }
    const ul = el(doc, "ul", "lc-lista lc-paquetes");
    for (const e of st.entradas.slice().reverse()) {
      const li = el(doc, "li", "lc-paquete" + (e.id === st.actualId ? " lc-actual" : ""));
      agregar(li, el(doc, "span", "", "Paquete " + e.secuencia + " del " + fechaCorta(e.paquete.creado) + ". "));
      agregar(li, boton(doc, "Ver", "ghost lc-boton", () => { st.actualId = e.id; ir("para_la_sesion"); }));
      agregar(ul, li);
    }
    agregar(p, ul);
  }

  // ---- Para la sesión

  function pintarLectura(p) {
    encabezado(p, "Para la sesión");
    const e = entradaActual();
    if (!e) return sinPaquete(p);
    agregar(p, el(doc, "p", "lc-texto", TEXTO_SOLO_LECTURA));
    agregar(p, el(doc, "p", "lc-texto", "Paquete " + e.secuencia + " del " + fechaCorta(e.paquete.creado) + "."));
    const v = vistaDeLectura(e.paquete, retiros());
    if (v.quitados > 0) agregar(p, el(doc, "p", "aviso-neutro lc-aviso", TEXTO_RETIRADO));
    // Primera vez: se abre la primera sección y la comprobación, que dice si el paquete trae firma o si puede faltar uno.
    if (!st.lecturaIniciada) {
      st.lecturaIniciada = true;
      if (v.secciones.length) st.abiertas.add(v.secciones[0].seccion);
      st.abiertas.add("Comprobación");
    }
    agregar(p, el(doc, "p", "lc-indice-nota", "Toca una sección para abrirla. La comprobación va al final."));
    for (const s of v.secciones) agregar(p, seccionPlegable(doc, s.seccion, s.lineas, st.abiertas));
    agregar(p, seccionPlegable(doc, "Comprobación", Array.isArray(e.verificacion) ? e.verificacion : [], st.abiertas));
  }

  // ---- Plan

  function pintarPlan(p) {
    encabezado(p, "Plan");
    const e = entradaActual();
    if (!e) return sinPaquete(p);
    const v = vistaDeLectura(e.paquete, retiros());
    if (v.quitados > 0) agregar(p, el(doc, "p", "aviso-neutro lc-aviso", TEXTO_RETIRADO));
    for (const s of v.secciones.filter((x) => ["Plan", "Fases", "Entregas marcadas", "Recomendaciones y respuesta a cada una"].includes(x.seccion))) {
      agregar(p, seccionLineas(doc, s.seccion, s.lineas));
    }
    const tareas = lista(quitarRetirados(e.paquete, retiros()).paquete.contenido.tareas);
    agregar(p, el(doc, "h3", "lc-subtitulo", "Tareas"));
    if (!tareas.length) agregar(p, el(doc, "p", "vacio lc-vacio", "No hay tareas en este paquete."));
    for (const t of tareas) {
      const c = el(doc, "div", "tarjeta lc-tarea");
      agregar(c, el(doc, "p", "lc-texto", cad(t.titulo)));
      agregar(c, el(doc, "p", "lc-nota", PALABRAS_ESTADO_TAREA[t.estado] || cad(t.estado)));
      if (cad(t.detalle)) agregar(c, el(doc, "p", "lc-texto", cad(t.detalle)));
      const vista = st.borrador.tareas_vistas.includes(t.id);
      agregar(c, boton(doc, vista ? "Quitar la marca de vista" : "Marcar como vista", "ghost lc-boton", async () => {
        st.borrador.tareas_vistas = vista ? st.borrador.tareas_vistas.filter((x) => x !== t.id) : [...st.borrador.tareas_vistas, t.id];
        await guardarBorrador();
        repintar();
      }));
      if (t.tipo === "validacion") {
        const previa = st.borrador.respuestas_validacion.find((x) => x.tarea_id === t.id);
        const area = areaTexto(doc, previa ? previa.texto : "", (x) => { st.f.respuestas[t.id] = x; }, 4000);
        agregar(c, campo(doc, "Tu respuesta a esta tarea de validación", area));
        agregar(c, boton(doc, "Guardar la respuesta", "ghost lc-boton", async () => {
          const texto = cad(st.f.respuestas[t.id] !== undefined ? st.f.respuestas[t.id] : area.value).trim();
          st.borrador.respuestas_validacion = st.borrador.respuestas_validacion.filter((x) => x.tarea_id !== t.id);
          if (texto) st.borrador.respuestas_validacion.push({ tarea_id: t.id, texto });
          await guardarBorrador();
          repintar();
        }));
      }
      agregar(p, c);
    }
    const sinConfirmar = retiros().filter((r) => !st.borrador.retiros_confirmados.includes(r.permiso_id));
    if (sinConfirmar.length) {
      agregar(p, el(doc, "h3", "lc-subtitulo", "Retiros pedidos"));
      for (const r of sinConfirmar) {
        const c = el(doc, "div", "tarjeta lc-retiro");
        agregar(c, el(doc, "p", "lc-texto", "La persona pidió retirar una parte de lo que recibiste."));
        agregar(c, boton(doc, "Ya la retiré", "ghost lc-boton", async () => {
          if (!(await retirarDeLoGuardado())) { repintar(); return; }
          st.borrador.retiros_confirmados = [...st.borrador.retiros_confirmados, r.permiso_id];
          await guardarBorrador();
          repintar();
        }));
        agregar(p, c);
      }
    }
  }

  // ---- Sesión

  function listaEditable(p, titulo, items, rotulo, quitar) {
    if (!items.length) return;
    agregar(p, el(doc, "h3", "lc-subtitulo", titulo));
    const ul = el(doc, "ul", "lc-lista");
    items.forEach((it, i) => {
      const li = el(doc, "li", "lc-item");
      agregar(li, el(doc, "span", "", rotulo(it)));
      agregar(li, boton(doc, "Quitar", "ghost lc-boton", async () => { quitar(i); await guardarBorrador(); repintar(); }));
      agregar(ul, li);
    });
    agregar(p, ul);
  }

  function pintarSesion(p) {
    encabezado(p, "Sesión");
    agregar(p, el(doc, "p", "lc-texto", TEXTO_DEVOLUCION_PROPUESTA));
    const b = st.borrador;
    const s = b.sesion;
    const guardarSesion = async () => {
      if (!s.id && haySesion(s)) s.id = nuevoId("sp_");
      await guardarBorrador();
    };

    const c1 = el(doc, "div", "tarjeta lc-form");
    agregar(c1, el(doc, "h3", "lc-subtitulo", "La sesión"));
    agregar(c1, campo(doc, "Fecha", entrada(doc, "date", s.fecha, (v) => { s.fecha = v; })));
    agregar(c1, campo(doc, "Hora", entrada(doc, "time", s.hora, (v) => { s.hora = v; })));
    agregar(c1, campo(doc, "Modalidad", selector(doc, MODALIDADES.map((m) => [m, ROTULO_MODALIDAD[m]]), s.modalidad, (v) => { s.modalidad = v; })));
    agregar(c1, campo(doc, "Temas conversados", areaTexto(doc, s.temas, (v) => { s.temas = v; }, 4000)));
    agregar(c1, boton(doc, "Guardar la sesión", "btn lc-boton", async () => { await guardarSesion(); repintar(); }));
    agregar(p, c1);

    const c2 = el(doc, "div", "tarjeta lc-form");
    agregar(c2, el(doc, "h3", "lc-subtitulo", "Conclusiones"));
    agregar(c2, campo(doc, "Conclusión de la sesión", areaTexto(doc, st.f.conclusion.texto, (v) => { st.f.conclusion.texto = v; }, 4000)));
    agregar(c2, boton(doc, "Agregar la conclusión", "ghost lc-boton", async () => {
      const texto = st.f.conclusion.texto.trim();
      if (!texto) { st.errores = ["Escribe la conclusión antes de agregarla."]; repintar(); return; }
      if (!s.id) s.id = nuevoId("sp_");
      s.conclusiones.push({ id: nuevoId("cn_"), texto });
      st.f.conclusion.texto = "";
      await guardarBorrador();
      repintar();
    }));
    agregar(p, c2);
    listaEditable(p, "Conclusiones de esta devolución", s.conclusiones, (x) => x.texto, (i) => s.conclusiones.splice(i, 1));

    const c3 = el(doc, "div", "tarjeta lc-form");
    agregar(c3, el(doc, "h3", "lc-subtitulo", "Acuerdos"));
    agregar(c3, campo(doc, "Acuerdo", entrada(doc, "text", st.f.acuerdo.texto, (v) => { st.f.acuerdo.texto = v; }, 300)));
    agregar(c3, campo(doc, "Responsable", selector(doc, [["persona", "La persona"], ["psicologo", "Yo"], ["ambos", "Los dos"]], st.f.acuerdo.responsable, (v) => { st.f.acuerdo.responsable = v; })));
    agregar(c3, boton(doc, "Agregar el acuerdo", "ghost lc-boton", async () => {
      const texto = st.f.acuerdo.texto.trim();
      if (!texto) { st.errores = ["Escribe el acuerdo antes de agregarlo."]; repintar(); return; }
      if (!s.id) s.id = nuevoId("sp_");
      s.acuerdos.push({ texto, responsable: st.f.acuerdo.responsable });
      st.f.acuerdo.texto = "";
      await guardarBorrador();
      repintar();
    }));
    agregar(p, c3);
    listaEditable(p, "Acuerdos de esta devolución", s.acuerdos, (x) => x.texto, (i) => s.acuerdos.splice(i, 1));

    const c4 = el(doc, "div", "tarjeta lc-form");
    agregar(c4, el(doc, "h3", "lc-subtitulo", "Recomendaciones"));
    agregar(c4, campo(doc, "Recomendación", areaTexto(doc, st.f.rec.texto, (v) => { st.f.rec.texto = v; }, 4000)));
    agregar(c4, campo(doc, "Clase", selector(doc, CLASES_RECOMENDACION.map((x) => [x, ROTULO_CLASE[x] || x]), st.f.rec.clase, (v) => { st.f.rec.clase = v; repintar(); })));
    if (st.f.rec.clase === "ajuste_de_parametro") {
      agregar(c4, campo(doc, "Umbral", selector(doc, Object.keys(PARAMETROS_AJUSTABLES).map((k) => [k, ROTULO_PARAMETRO[k] || k]), st.f.rec.param_clave, (v) => { st.f.rec.param_clave = v; })));
      agregar(c4, campo(doc, "Valor", entrada(doc, "text", st.f.rec.param_valor, (v) => { st.f.rec.param_valor = v; }, 3)));
    }
    agregar(c4, boton(doc, "Agregar la recomendación", "ghost lc-boton", async () => {
      const r = st.f.rec;
      if (!r.texto.trim()) { st.errores = ["Escribe la recomendación antes de agregarla."]; repintar(); return; }
      b.recomendaciones.push({ id: nuevoId("r_"), texto: r.texto.trim(), clase: r.clase, param_clave: r.param_clave, param_valor: r.param_valor.trim(), fecha: hoy(reloj()) });
      st.f.rec = { texto: "", clase: "indicacion", param_clave: "umbral_pico_lpm", param_valor: "" };
      await guardarBorrador();
      repintar();
    }));
    agregar(p, c4);
    listaEditable(p, "Recomendaciones de esta devolución", b.recomendaciones, (x) => (ROTULO_CLASE[x.clase] || "") + ": " + x.texto, (i) => b.recomendaciones.splice(i, 1));

    const c5 = el(doc, "div", "tarjeta lc-form");
    agregar(c5, el(doc, "h3", "lc-subtitulo", "Próxima cita"));
    agregar(c5, campo(doc, "Fecha", entrada(doc, "date", st.f.cita.fecha, (v) => { st.f.cita.fecha = v; })));
    agregar(c5, campo(doc, "Hora", entrada(doc, "time", st.f.cita.hora, (v) => { st.f.cita.hora = v; })));
    agregar(c5, campo(doc, "Tipo", selector(doc, TIPOS_CITA.map((x) => [x, ROTULO_TIPO_CITA[x] || x]), st.f.cita.tipo, (v) => { st.f.cita.tipo = v; })));
    agregar(c5, campo(doc, "Modalidad", selector(doc, MODALIDADES.map((m) => [m, ROTULO_MODALIDAD[m]]), st.f.cita.modalidad, (v) => { st.f.cita.modalidad = v; })));
    agregar(c5, boton(doc, "Proponer la cita", "ghost lc-boton", async () => {
      const c = st.f.cita;
      if (!c.fecha || !c.hora) { st.errores = ["La cita necesita fecha y hora."]; repintar(); return; }
      b.citas.push({ id: nuevoId("ci_"), fecha: c.fecha, hora: c.hora, tipo: c.tipo, modalidad: c.modalidad });
      st.f.cita = { fecha: "", hora: "", tipo: "sesion", modalidad: "presencial" };
      await guardarBorrador();
      repintar();
    }));
    agregar(p, c5);
    listaEditable(p, "Citas propuestas", b.citas, (x) => (ROTULO_TIPO_CITA[x.tipo] || "") + " el " + x.fecha + " a las " + x.hora, (i) => b.citas.splice(i, 1));
  }

  // ---- Cuestionarios

  function pintarTests(p) {
    encabezado(p, "Cuestionarios");
    agregar(p, el(doc, "p", "lc-texto", TEXTO_LECTURA_PROPIA));
    const e = entradaActual();
    if (e) {
      const v = vistaDeLectura(e.paquete, retiros());
      for (const s of v.secciones.filter((x) => ["Cuestionarios", "Aplicaciones de cuestionarios"].includes(x.seccion))) agregar(p, seccionLineas(doc, "De la persona: " + s.seccion, s.lineas));
    }
    const b = st.borrador;
    const c = el(doc, "div", "tarjeta lc-form");
    agregar(c, el(doc, "h3", "lc-subtitulo", "Asignar un cuestionario"));
    agregar(c, campo(doc, "Nombre", entrada(doc, "text", st.f.test.nombre, (v) => { st.f.test.nombre = v; }, 200)));
    agregar(c, campo(doc, "Sigla", entrada(doc, "text", st.f.test.sigla, (v) => { st.f.test.sigla = v; }, 200)));
    agregar(c, campo(doc, "Instrucciones para la persona", areaTexto(doc, st.f.test.instrucciones, (v) => { st.f.test.instrucciones = v; }, 4000)));
    agregar(c, boton(doc, "Asignar", "ghost lc-boton", async () => {
      const t = st.f.test;
      if (!t.nombre.trim()) { st.errores = ["El cuestionario necesita un nombre."]; repintar(); return; }
      const idIns = nuevoId("in_");
      b.tests.push({
        instrumento: { id: idIns, nombre: t.nombre.trim(), sigla: t.sigla.trim(), instrucciones: t.instrucciones.trim() },
        aplicacion: { id: nuevoId("ap_"), instrumento_id: idIns, modo: "en_consulta", fecha_asignada: hoy(reloj()), resultado_psicologo: "", valor_psicologo: "" }
      });
      st.f.test = { nombre: "", sigla: "", instrucciones: "" };
      await guardarBorrador();
      repintar();
    }));
    agregar(p, c);
    if (b.tests.length) agregar(p, el(doc, "h3", "lc-subtitulo", "Asignados en esta devolución"));
    b.tests.forEach((t, i) => {
      const tarjeta = el(doc, "div", "tarjeta lc-test");
      agregar(tarjeta, el(doc, "p", "lc-texto", cad(t.instrumento.nombre)));
      agregar(tarjeta, campo(doc, "Tu lectura", areaTexto(doc, t.aplicacion.resultado_psicologo, (v) => { t.aplicacion.resultado_psicologo = v; }, 4000)));
      agregar(tarjeta, campo(doc, "Valor que anotas", entrada(doc, "text", t.aplicacion.valor_psicologo, (v) => { t.aplicacion.valor_psicologo = v; }, 200)));
      agregar(tarjeta, campo(doc, "Qué es ese valor y en qué escala", entrada(doc, "text", t.aplicacion.valor_psicologo_nota, (v) => { t.aplicacion.valor_psicologo_nota = v; }, 200)));
      agregar(tarjeta, boton(doc, "Guardar la lectura", "ghost lc-boton", async () => { await guardarBorrador(); repintar(); }));
      agregar(tarjeta, boton(doc, "Quitar", "ghost lc-boton", async () => { b.tests.splice(i, 1); await guardarBorrador(); repintar(); }));
      agregar(p, tarjeta);
    });
  }

  // ---- Curso

  function pintarCurso(p) {
    encabezado(p, "Curso");
    const e = entradaActual();
    if (e) {
      const v = vistaDeLectura(e.paquete, retiros());
      for (const s of v.secciones.filter((x) => x.seccion === "Curso: notas y preguntas marcadas")) agregar(p, seccionLineas(doc, s.seccion, s.lineas));
    }
    const modulos = typeof ctx.modulosCurso === "function" ? lista(ctx.modulosCurso()) : [];
    agregar(p, el(doc, "h3", "lc-subtitulo", "Ruta del curso"));
    if (!modulos.length) { agregar(p, el(doc, "p", "vacio lc-vacio", "No hay módulos cargados en este aparato.")); return; }
    const b = st.borrador;
    for (const m of modulos) {
      const c = el(doc, "div", "tarjeta lc-modulo");
      agregar(c, el(doc, "p", "lc-texto", cad(m.titulo)));
      agregar(c, casilla(doc, "Asignar a la persona", b.modulos_ids.includes(m.id), async (v) => {
        b.modulos_ids = v ? [...b.modulos_ids, m.id] : b.modulos_ids.filter((x) => x !== m.id);
        await guardarBorrador();
        repintar();
      }));
      agregar(c, casilla(doc, "Lo revisé (solo para mí)", b.modulos_revisados.includes(m.id), async (v) => {
        b.modulos_revisados = v ? [...b.modulos_revisados, m.id] : b.modulos_revisados.filter((x) => x !== m.id);
        await guardarBorrador();
      }));
      agregar(p, c);
    }
  }

  // ---- Devolución

  async function construirDevolucion() {
    const par = await parDePersona();
    const modoPar = st.modo === "par" && par !== null;
    const { datos, problemas, vacio } = datosDeDevolucion(st.borrador, {
      aparato: ctx.aparato, ahora: reloj(), modulosCurso: ctx.modulosCurso
    });
    if (vacio) return { vacio: true, problemas, paquete: null, vista: [] };
    const previo = st.enviadas.length ? st.enviadas[st.enviadas.length - 1] : null;
    let huellaPropia = "";
    let huellaDestino = "";
    if (modoPar) {
      huellaPropia = (await ctx.llavero.huellas()).huella_firma;
      huellaDestino = await huellaClavePublica(par.acuerdo, ctx.subtle);
    }
    const paquete = armar(datos, [], null, {
      tipo: "devolucion", ahora: reloj(),
      emisor: { rol: "psicologo", aparato: typeof ctx.aparato === "string" && ctx.aparato ? ctx.aparato : "a_lector", huella_clave: huellaPropia },
      destinatario: { rol: "persona", huella_clave: huellaDestino },
      secuencia: previo ? previo.secuencia + 1 : 1,
      previo: previo ? previo.huella_sobre : undefined,
      modulos_ids: st.borrador.modulos_ids,
      tareas_vistas: st.borrador.tareas_vistas,
      respuestas_validacion: st.borrador.respuestas_validacion,
      retiros_confirmados: st.borrador.retiros_confirmados
    });
    return { vacio: false, problemas, paquete, vista: vistaPrevia(paquete), par: modoPar ? par : null };
  }

  async function parDePersona() {
    if (!ctx.llavero || typeof ctx.pares !== "function") return null;
    try {
      const pares = lista(await ctx.pares());
      return pares[0] && esObjeto(pares[0].acuerdo) ? pares[0] : null;
    } catch {
      return null;
    }
  }

  async function sellarYDescargar() {
    st.errores = [];
    const d = st.devol;
    if (!d || !d.paquete) return;
    if (!st.vioVista) { st.errores = ["Marca que viste lo que se envía antes de sellar."]; repintar(); return; }
    let claves;
    if (d.par) {
      claves = {
        modo: "par", para: d.par.acuerdo, firmar: (t) => ctx.llavero.firmar(t), huella_firma: d.paquete.emisor.huella_clave
      };
    } else {
      if (!st.fraseSello) { st.errores = ["Escribe la frase acordada con la persona."]; repintar(); return; }
      claves = { frase: st.fraseSello, iteraciones: Number.isInteger(ctx.iteraciones) ? ctx.iteraciones : ITERACIONES_FRASE };
    }
    let sobre;
    try {
      sobre = await sellar(d.paquete, claves, ctx.subtle, ctx.azar, { vista_confirmada: huellaVista(d.paquete) });
    } catch (err) {
      st.errores = ["No se pudo sellar la devolución (" + cad(err && err.codigo ? err.codigo : "error") + ")."];
      repintar();
      return;
    }
    st.fraseSello = "";
    const texto = sobreATexto(sobre);
    const huella = huellaTexto(texto);
    ctx.descargar(nombreArchivo(hoy(reloj())), new Blob([texto], { type: "application/octet-stream" }));
    const registro = {
      id: "de_" + huella.slice(0, 40), secuencia: d.paquete.secuencia, huella_sobre: huellaSobre(sobre),
      creado: d.paquete.creado, manifiesto: copia(d.paquete.manifiesto), modo: sobre.modo
    };
    try {
      if (puedeGuardar()) {
        await almacen.guardar("devolucion_enviada", registro.id, copia(registro));
        const limpio = borradorVacio(reloj().toISOString());
        limpio.modulos_revisados = st.borrador.modulos_revisados;
        st.borrador = limpio;
        await almacen.guardar("borrador_devolucion", ID_BORRADOR, copia(limpio));
      }
    } catch {
      st.errores = [TEXTO_NO_GUARDO];
    }
    st.enviadas.push(registro);
    st.devol = null;
    st.vioVista = false;
    st.mensaje = "La devolución quedó sellada y descargada. Entrégala a la persona por el medio acordado.";
    if (typeof ctx.anotar === "function") {
      try { await ctx.anotar("sellar_devolucion", { coleccion: "paquete", id: d.paquete.id }); } catch { /* no frena */ }
    }
    repintar();
  }

  function pintarDevolucion(p) {
    encabezado(p, "Devolución");
    agregar(p, el(doc, "p", "lc-texto", TEXTO_DEVOLUCION_PROPUESTA));
    if (!st.devol && !st.construyendo) {
      st.construyendo = true;
      construirDevolucion().then((r) => { st.devol = r; st.construyendo = false; repintar(); }, () => {
        st.construyendo = false;
        st.devol = { vacio: true, problemas: ["No se pudo armar la devolución."], paquete: null, vista: [] };
        repintar();
      });
      agregar(p, el(doc, "p", "vacio lc-vacio", "Armando la vista previa."));
      return;
    }
    const d = st.devol;
    if (!d) { agregar(p, el(doc, "p", "vacio lc-vacio", "Armando la vista previa.")); return; }
    for (const pr of d.problemas) agregar(p, el(doc, "p", "aviso-neutro lc-aviso", pr));
    if (d.vacio) { agregar(p, el(doc, "p", "vacio lc-vacio", "No hay nada para devolver.")); return; }
    agregar(p, el(doc, "h3", "lc-subtitulo", "Esto es exactamente lo que va a recibir la persona"));
    for (const s of d.vista) agregar(p, seccionLineas(doc, s.seccion, s.lineas));
    const c = el(doc, "div", "tarjeta lc-sello");
    agregar(c, casilla(doc, "Vi lo que se envía", st.vioVista, (v) => { st.vioVista = v; }));
    const hayPar = !!(ctx.llavero && typeof ctx.pares === "function");
    agregar(c, campo(doc, "Cómo se sella", selector(doc, [["frase", "Con una frase acordada en persona"], ...(hayPar ? [["par", "Con las claves del aparato"]] : [])], st.modo, (v) => {
      st.modo = v; st.devol = null; st.vioVista = false; repintar();
    })));
    if (st.modo !== "par") {
      const f = entrada(doc, "password", st.fraseSello, (v) => { st.fraseSello = v; });
      f.autocomplete = "off";
      agregar(c, campo(doc, "Frase", f));
      agregar(c, el(doc, "p", "lc-nota", TEXTO_FRASE_NO_SE_GUARDA));
    }
    agregar(c, boton(doc, "Sellar y descargar", "btn lc-boton", sellarYDescargar));
    agregar(p, c);
  }

  // ---- arranque

  const listo = (async () => {
    try {
      await cargar();
    } catch {
      st.errores = [TEXTO_NO_GUARDO];
    }
    repintar();
  })();
  raiz.textContent = "";
  agregar(raiz, el(doc, "p", "vacio lc-vacio", "Cargando."));

  return {
    listo,
    repintar,
    irA: ir,
    destruir() {
      st.destruido = true;
      st.frase = ""; st.fraseSello = ""; st.texto = "";
      if (raiz.parentNode) raiz.parentNode.removeChild(raiz);
    }
  };
}

/** Puerta única para el integrador: una de las siete vistas del modo del psicólogo. */
export function montarUILector(vista, contenedor, contexto) {
  return montarLector(contenedor, contexto, vista);
}

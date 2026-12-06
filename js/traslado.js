// traslado.js — traslado de los datos entre el teléfono y la tableta de la misma persona (propietario: TRASLADO).
// Capa delgada sobre storage.js (exportar e importar con fusión), cripto.js y paquete.js. No los modifica.
// Importa sin efectos: no toca DOM, red, reloj ni almacén al cargar. Lo que depende de «ahora» se recibe por opciones.
//
// Reglas que este módulo sostiene (especificación del proceso, 4.5 y 2.12):
//  - El paquete `traslado` lleva todo lo de la persona: ni videos, ni registros simulados, ni claves, ni el emparejamiento.
//  - Va cifrado con una frase que la persona acuerda consigo misma; la frase no se guarda ni viaja. Sin servidor.
//  - Al abrirlo se fusiona por identificador. Si el mismo registro cambió en los dos lados gana el más reciente
//    y el otro queda en «conflicto». Nada se pierde y nada se reescribe.
//  - Los ajustes no se pisan sin confirmación explícita.
//  - Un byte cambiado o una frase equivocada impiden abrirlo.

import { canonico, HUELLA_CEROS } from "./bitacora.js";
import {
  ALGORITMO_DERIVACION_FRASE, ITERACIONES_FRASE, ITERACIONES_MINIMAS, LARGO_SAL,
  aBase64, bytesAlAzar, cifrar, derivarDeFrase
} from "./cripto.js";
import {
  FORMATO_PAQUETE, VERSION_PAQUETE, FORMATO_SOBRE, VERSION_SOBRE, MAX_ITERACIONES,
  huellaDe, nombreArchivo, validarPaquete, sobreATexto, textoASobre, abrir
} from "./paquete.js";
import { validarCualquiera } from "./esquema.js";

// ---------------------------------------------------------------- constantes

export const TIPO_TRASLADO = "traslado";
export const LARGO_MINIMO_FRASE = 8;
/** Colecciones que no viajan: el identificador del aparato y el emparejamiento con el psicólogo (las claves no se trasladan). */
export const COLECCIONES_FUERA = Object.freeze(["sistema", "pares"]);

const RE_HEX64 = /^[0-9a-f]{64}$/;
const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const esEntero = (x) => typeof x === "number" && Number.isInteger(x);

function fallo(codigo, detalle) {
  const e = new Error(codigo);
  e.codigo = codigo;
  if (detalle !== undefined) e.detalle = detalle;
  return e;
}

function hex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function fraseValida(frase) {
  return typeof frase === "string" && frase.trim().length >= LARGO_MINIMO_FRASE;
}

/** Dato autenticado del sobre: el mismo que usa `paquete.js`, para que `abrir` lo lea igual. */
function aadFrase() {
  return canonico({ formato: FORMATO_SOBRE, version: VERSION_SOBRE, modo: "frase" });
}

const instante = (r) => {
  const t = Date.parse(r && r.modificado);
  return Number.isFinite(t) ? t : null;
};

/**
 * Decide qué registro se queda cuando el mismo id cambió en los dos aparatos.
 * Mayor «version»; si empatan, el instante más reciente; si el instante es el mismo, el local.
 * Los registros de las colecciones originales no llevan versión ni fecha de cambio: ahí no hay con qué decidir
 * y se queda el que llega (regla de la importación, 2.12), y el local va a «conflicto».
 */
export function elegirVersion(local, entrante) {
  const conVersion = esEntero(local && local.version) && esEntero(entrante && entrante.version);
  if (conVersion && local.version !== entrante.version) return entrante.version > local.version ? "entrante" : "local";
  const tl = instante(local);
  const te = instante(entrante);
  if (tl !== null && te !== null) return te > tl ? "entrante" : "local";
  return conVersion ? "local" : "entrante";
}

// ---------------------------------------------------------------- armar

/**
 * Arma el paquete `traslado` con todo lo que hay en el almacén, menos lo que no viaja.
 * opciones: { ahora?: Date, azar? }. Falla con ALMACEN_SIMULADO si el almacén es el simulado.
 */
export async function armarTraslado(almacen, opciones) {
  if (!almacen || typeof almacen.exportar !== "function") throw fallo("ALMACEN_INVALIDO");
  const o = esObjeto(opciones) ? opciones : {};
  const bruto = await almacen.exportar();
  const colecciones = {};
  const conteo = {};
  let sinVideo = 0;
  for (const col of Object.keys(bruto.colecciones || {})) {
    if (COLECCIONES_FUERA.includes(col)) continue;
    const lista = (bruto.colecciones[col] || []).filter((r) => esObjeto(r) && r.simulado !== true);
    colecciones[col] = JSON.parse(JSON.stringify(lista));
    conteo[col] = lista.length;
    if (col === "sesiones") sinVideo = lista.filter((r) => typeof r.video_id === "string" && r.video_id !== "").length;
  }
  const ultima = typeof bruto.ultima_huella_bitacora === "string" && RE_HEX64.test(bruto.ultima_huella_bitacora)
    ? bruto.ultima_huella_bitacora : HUELLA_CEROS;
  const respaldo = {
    formato: bruto.formato, version: bruto.version, exportado: bruto.exportado, colecciones, ultima_huella_bitacora: ultima
  };
  if (typeof bruto.aparato === "string") respaldo.aparato = bruto.aparato;
  const creado = (o.ahora instanceof Date ? o.ahora : new Date()).toISOString();
  const paquete = {
    formato: FORMATO_PAQUETE,
    version: VERSION_PAQUETE,
    tipo: TIPO_TRASLADO,
    id: "pq_" + hex(bytesAlAzar(12, o.azar)),
    secuencia: 1,
    previo: HUELLA_CEROS,
    creado,
    emisor: { rol: "persona", aparato: typeof bruto.aparato === "string" ? bruto.aparato : "a_sin_id", huella_clave: "" },
    destinatario: { rol: "persona" },
    periodo: null,
    permisos: [],
    ultima_huella_bitacora: ultima,
    manifiesto: [],
    contenido: { respaldo, conteo, sin_video: sinVideo, huella_respaldo: huellaDe(respaldo) }
  };
  const v = validarPaquete(paquete);
  if (!v.ok) throw fallo("PAQUETE_INVALIDO", v.errores);
  return paquete;
}

// ---------------------------------------------------------------- sellar y abrir

/**
 * Cifra el paquete con una frase y lo envuelve en un sobre. claves: { frase, iteraciones? }.
 * La frase tiene al menos 8 caracteres. Sin ella, o con menos iteraciones que el mínimo, no hay sobre.
 */
export async function sellarTraslado(paquete, claves, subtle, azar) {
  const v = validarPaquete(paquete);
  if (!v.ok) throw fallo("PAQUETE_INVALIDO", v.errores);
  if (paquete.tipo !== TIPO_TRASLADO) throw fallo("TIPO_NO_ES_TRASLADO");
  const k = esObjeto(claves) ? claves : {};
  if (!fraseValida(k.frase)) throw fallo("FRASE_INVALIDA");
  const iteraciones = k.iteraciones === undefined ? ITERACIONES_FRASE : k.iteraciones;
  if (!esEntero(iteraciones) || iteraciones < ITERACIONES_MINIMAS || iteraciones > MAX_ITERACIONES) throw fallo("ITERACIONES_INSUFICIENTES");
  const sal = bytesAlAzar(LARGO_SAL, azar);
  const clave = await derivarDeFrase(k.frase, sal, iteraciones, subtle);
  const sobre = {
    formato: FORMATO_SOBRE, version: VERSION_SOBRE, modo: "frase",
    derivacion: { algoritmo: ALGORITMO_DERIVACION_FRASE, iteraciones, sal: aBase64(sal) }
  };
  const cifrado = await cifrar(canonico(paquete), clave, subtle, azar, aadFrase());
  sobre.vector = cifrado.vector;
  sobre.cifrado = cifrado.cifrado;
  return sobre;
}

/** Forma del contenido de un traslado ya descifrado. Devuelve { ok, errores }. */
export function validarContenidoTraslado(paquete) {
  const errores = [];
  const c = esObjeto(paquete) ? paquete.contenido : null;
  if (!esObjeto(paquete) || paquete.tipo !== TIPO_TRASLADO) return { ok: false, errores: ["No es un paquete de traslado."] };
  if (!esObjeto(c) || !esObjeto(c.respaldo) || !esObjeto(c.respaldo.colecciones)) return { ok: false, errores: ["El traslado no trae datos."] };
  for (const col of Object.keys(c.respaldo.colecciones)) {
    if (COLECCIONES_FUERA.includes(col)) errores.push("El traslado trae «" + col + "», que no viaja.");
    else if (!Array.isArray(c.respaldo.colecciones[col])) errores.push("«" + col + "» no es una lista.");
  }
  if (c.huella_respaldo !== huellaDe(c.respaldo)) errores.push("Los datos no coinciden con su huella.");
  return { ok: errores.length === 0, errores };
}

/**
 * Abre el sobre del traslado con la frase. Acepta el sobre o el texto del archivo.
 * Falla con DESCIFRADO_FALLIDO si la frase no es la correcta o si cualquier byte cambió,
 * con SOBRE_INVALIDO si no es un sobre y con TRASLADO_INVALIDO si el contenido no es un traslado íntegro.
 * Devuelve { paquete, resumen }.
 */
export async function abrirTraslado(sobreOTexto, claves, subtle) {
  const sobre = typeof sobreOTexto === "string" ? textoASobre(sobreOTexto) : sobreOTexto;
  const k = esObjeto(claves) ? claves : {};
  if (!fraseValida(k.frase)) throw fallo("FRASE_INVALIDA");
  const abierto = await abrir(sobre, { frase: k.frase }, subtle);
  const v = validarContenidoTraslado(abierto.paquete);
  if (!v.ok) throw fallo("TRASLADO_INVALIDO", v.errores);
  return { paquete: abierto.paquete, resumen: resumenTraslado(abierto.paquete) };
}

// ---------------------------------------------------------------- vista y aplicación

/** Lo que trae el traslado, para mostrarlo antes de aplicarlo. */
export function resumenTraslado(paquete) {
  const v = validarContenidoTraslado(paquete);
  if (!v.ok) throw fallo("TRASLADO_INVALIDO", v.errores);
  const cols = paquete.contenido.respaldo.colecciones;
  const porColeccion = {};
  let total = 0;
  for (const col of Object.keys(cols).sort()) {
    porColeccion[col] = cols[col].length;
    total += cols[col].length;
  }
  return {
    creado: paquete.creado,
    aparato: paquete.emisor.aparato,
    total,
    por_coleccion: porColeccion,
    sin_video: Number.isInteger(paquete.contenido.sin_video) ? paquete.contenido.sin_video : 0,
    trae_ajustes: (cols.ajustes || []).length > 0
  };
}

/**
 * Fusiona el traslado con lo que hay en el aparato, por identificador.
 * opciones: { confirmarAjustes?: boolean }  (sin confirmación los ajustes del aparato no se pisan).
 * Devuelve { importados, fusionados, omitidos, conflictos, errores, ajustes_sin_aplicar }.
 * `fusionados`: registros que existían aquí con otro contenido; el que no ganó queda en «conflicto».
 */
export async function aplicarTraslado(paquete, almacen, opciones) {
  if (!almacen || typeof almacen.importar !== "function") throw fallo("ALMACEN_INVALIDO");
  const o = esObjeto(opciones) ? opciones : {};
  const p = validarPaquete(paquete);
  if (!p.ok) throw fallo("PAQUETE_INVALIDO", p.errores);
  const v = validarContenidoTraslado(paquete);
  if (!v.ok) throw fallo("TRASLADO_INVALIDO", v.errores);
  const confirmarAjustes = o.confirmarAjustes === true;
  const entrantesAjustes = paquete.contenido.respaldo.colecciones.ajustes || [];
  let ajustesPrevios = [];
  if (!confirmarAjustes && entrantesAjustes.length > 0) {
    try {
      ajustesPrevios = (await almacen.collection("ajustes").get()).docs.map((d) => d.data());
    } catch {
      ajustesPrevios = [];
    }
  }
  let fusionados = 0;
  const res = await almacen.importar(paquete.contenido.respaldo, {
    modo: "fusionar",
    origen: "traslado",
    confirmarAjustes,
    validar: (col, reg) => validarCualquiera(col, reg),
    fusion: (col, local, entrante) => {
      fusionados++;
      // Con la confirmación de la persona, los ajustes del traslado reemplazan a los del aparato.
      if (col === "ajustes") return "entrante";
      return elegirVersion(local, entrante);
    }
  });
  // Ajustes que traía el traslado, distintos de los del aparato, y que quedaron sin aplicar.
  const sinAplicar = confirmarAjustes ? 0 : entrantesAjustes.filter((a) => {
    const norm = validarCualquiera("ajustes", a);
    const previo = ajustesPrevios.find((l) => l.id === a.id);
    return previo !== undefined && norm.ok && canonico(previo) !== canonico(norm.registro);
  }).length;
  return {
    importados: res.importados,
    fusionados,
    omitidos: res.omitidos,
    conflictos: res.conflictos,
    errores: res.errores,
    ajustes_sin_aplicar: sinAplicar
  };
}

// ---------------------------------------------------------------- de punta a punta

/**
 * Exporta el traslado listo para descargar: { texto, nombre, resumen }.
 * claves: { frase, iteraciones? }. opciones: { ahora?: Date, azar? }.
 */
export async function exportarTraslado(almacen, claves, subtle, opciones) {
  const o = esObjeto(opciones) ? opciones : {};
  const paquete = await armarTraslado(almacen, o);
  const sobre = await sellarTraslado(paquete, claves, subtle, o.azar);
  return {
    texto: sobreATexto(sobre),
    nombre: nombreArchivo(paquete.creado.slice(0, 10)),
    resumen: resumenTraslado(paquete)
  };
}

/** Abre el texto de un archivo `.atp` con la frase y lo fusiona. Devuelve { resumen, resultado }. */
export async function importarTraslado(texto, claves, almacen, subtle, opciones) {
  const { paquete, resumen } = await abrirTraslado(texto, claves, subtle);
  const resultado = await aplicarTraslado(paquete, almacen, opciones);
  return { resumen, resultado };
}

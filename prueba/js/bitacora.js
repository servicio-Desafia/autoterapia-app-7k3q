// bitacora.js · Bitácora de trazabilidad con cadena de huellas, una cadena por aparato.
// Sin importaciones. Sin red. Importar este archivo no hace nada: solo declara funciones.
// Registra quién, qué, cuándo y qué versión. Nunca guarda contenido: solo identificadores y huellas.
//
// Límite honesto: hace evidente una alteración (entrada cambiada, quitada o movida); no la hace
// imposible. Quien tenga el aparato en la mano puede reescribir toda la cadena. Por eso cada paquete
// lleva la última huella: la otra persona queda de testigo. No es prueba judicial.
//
// La huella usa SubtleCrypto del navegador. Todas las funciones reciben `subtle` por parámetro para
// poder probarlas en Node. Si no llega, se usa globalThis.crypto.subtle y, si tampoco existe,
// el sustituto en JavaScript puro de este archivo (`subtleSustituto`).

export const ACCION_INICIO = "inicio_cadena";
export const QUIENES = ["persona", "psicologo", "sistema"];
export const HUELLA_CEROS = "0".repeat(64);

const CAMPOS_ENTRADA = [
  "id", "secuencia", "cuando", "quien", "aparato", "accion",
  "objeto", "version_objeto", "huella_objeto", "huella_previa", "huella",
];
const CAMPOS_ENTRADA_NUEVA = [
  "cuando", "quien", "aparato", "accion", "objeto", "version_objeto", "huella_objeto",
];
const CAMPOS_FIRMADOS = [
  "secuencia", "cuando", "quien", "aparato", "accion", "objeto",
  "version_objeto", "huella_objeto", "huella_previa",
];
const RE_HEX64 = /^[0-9a-f]{64}$/;
const RE_ACCION = /^[a-z0-9_]{1,64}$/;
const RE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;

// ---------------------------------------------------------------- forma canónica

/**
 * JSON con claves en orden alfabético, sin espacios, cadenas en Unicode NFC. Las listas conservan su orden.
 * Las propiedades con valor `undefined` se omiten.
 */
export function canonico(objeto) {
  if (objeto === null) return "null";
  switch (typeof objeto) {
    case "string":
      return JSON.stringify(objeto.normalize("NFC"));
    case "boolean":
      return objeto ? "true" : "false";
    case "number":
      if (!Number.isFinite(objeto)) throw new TypeError("BITACORA_NUMERO_NO_VALIDO");
      return JSON.stringify(objeto);
    case "object": {
      if (Array.isArray(objeto)) {
        return "[" + objeto.map((x) => (x === undefined ? "null" : canonico(x))).join(",") + "]";
      }
      const proto = Object.getPrototypeOf(objeto);
      if (proto !== Object.prototype && proto !== null) throw new TypeError("BITACORA_TIPO_NO_VALIDO");
      const claves = Object.keys(objeto)
        .filter((k) => objeto[k] !== undefined)
        .map((k) => [k.normalize("NFC"), k])
        .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
      return "{" + claves.map(([n, k]) => JSON.stringify(n) + ":" + canonico(objeto[k])).join(",") + "}";
    }
    default:
      throw new TypeError("BITACORA_TIPO_NO_VALIDO");
  }
}

// ---------------------------------------------------------------- SHA-256 de respaldo (JavaScript puro)

const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** SHA-256 de una serie de bytes. Devuelve 32 bytes. */
export function sha256Bytes(bytes) {
  const datos = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const largo = datos.length;
  const total = (((largo + 9 + 63) >> 6) << 6);
  const bloque = new Uint8Array(total);
  bloque.set(datos);
  bloque[largo] = 0x80;
  const vista = new DataView(bloque.buffer);
  vista.setUint32(total - 8, Math.floor((largo * 8) / 0x100000000));
  vista.setUint32(total - 4, (largo * 8) >>> 0);
  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let pos = 0; pos < total; pos += 64) {
    for (let i = 0; i < 16; i++) w[i] = vista.getUint32(pos + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K256[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  const salida = new Uint8Array(32);
  const vs = new DataView(salida.buffer);
  for (let i = 0; i < 8; i++) vs.setUint32(i * 4, h[i]);
  return salida;
}

/** Sustituto de SubtleCrypto con la sola función `digest("SHA-256", datos)`. Sirve donde no hay crypto.subtle. */
export const subtleSustituto = {
  async digest(algoritmo, datos) {
    const nombre = typeof algoritmo === "string" ? algoritmo : algoritmo && algoritmo.name;
    if (String(nombre).toUpperCase() !== "SHA-256") throw new Error("BITACORA_ALGORITMO_NO_SOPORTADO");
    const bytes = datos instanceof ArrayBuffer ? new Uint8Array(datos)
      : ArrayBuffer.isView(datos) ? new Uint8Array(datos.buffer, datos.byteOffset, datos.byteLength)
      : null;
    if (!bytes) throw new TypeError("BITACORA_DATOS_NO_VALIDOS");
    return sha256Bytes(bytes).buffer;
  },
};

function elegirSubtle(subtle) {
  if (subtle && typeof subtle.digest === "function") return subtle;
  const del_entorno = globalThis.crypto && globalThis.crypto.subtle;
  if (del_entorno && typeof del_entorno.digest === "function") return del_entorno;
  return subtleSustituto;
}

/** SHA-256 de un texto (UTF-8), en hexadecimal minúscula. */
export async function huella(texto, subtle) {
  if (typeof texto !== "string") throw new TypeError("BITACORA_TEXTO_REQUERIDO");
  const bytes = new TextEncoder().encode(texto);
  const resumen = await elegirSubtle(subtle).digest("SHA-256", bytes);
  return Array.from(new Uint8Array(resumen), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Huella de un objeto en su forma canónica. */
export function huellaObjeto(objeto, subtle) {
  return huella(canonico(objeto), subtle);
}

/**
 * Huella del estado que ya existía al migrar: lista ordenada de [coleccion, id, huella].
 * Compromete el estado inicial sin revelar contenido.
 * @param {Array<{coleccion: string, id: string, huella: string}>} registros
 */
export function huellaEstadoInicial(registros, subtle) {
  if (!Array.isArray(registros)) throw new TypeError("BITACORA_LISTA_REQUERIDA");
  const lista = registros
    .map((r) => [String(r.coleccion), String(r.id), String(r.huella)])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return huella(canonico(lista), subtle);
}

// ---------------------------------------------------------------- entradas

/** Identificador fijo de una entrada: `h_` + aparato + `_` + secuencia con ocho dígitos. */
export function idEntrada(aparato, secuencia) {
  return "h_" + aparato + "_" + String(secuencia).padStart(8, "0");
}

const esObjetoPlano = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const esEnteroNoNegativo = (n) => Number.isInteger(n) && n >= 0;

function fechaIsoValida(texto) {
  return typeof texto === "string" && RE_ISO.test(texto) && !Number.isNaN(Date.parse(texto));
}

/** Revisa los campos que comparten la entrada nueva y la guardada. Devuelve un código de error o `null`. */
function errorDeCampos(e) {
  if (!esObjetoPlano(e)) return "ENTRADA_NO_ES_OBJETO";
  if (!fechaIsoValida(e.cuando)) return "CUANDO_NO_ES_ISO";
  if (!QUIENES.includes(e.quien)) return "QUIEN_NO_VALIDO";
  if (typeof e.aparato !== "string" || e.aparato === "") return "APARATO_NO_VALIDO";
  if (typeof e.accion !== "string" || !RE_ACCION.test(e.accion)) return "ACCION_NO_VALIDA";
  if (!esObjetoPlano(e.objeto) || typeof e.objeto.coleccion !== "string" || typeof e.objeto.id !== "string") {
    return "OBJETO_NO_VALIDO";
  }
  if (Object.keys(e.objeto).some((k) => k !== "coleccion" && k !== "id")) return "OBJETO_CON_CAMPOS_EXTRA";
  if (!esEnteroNoNegativo(e.version_objeto)) return "VERSION_NO_VALIDA";
  if (typeof e.huella_objeto !== "string" || !RE_HEX64.test(e.huella_objeto)) return "HUELLA_OBJETO_NO_VALIDA";
  return null;
}

function datosFirmados(e) {
  const salida = {};
  for (const c of CAMPOS_FIRMADOS) salida[c] = c === "objeto" ? { coleccion: e.objeto.coleccion, id: e.objeto.id } : e[c];
  return salida;
}

function calcularHuella(e, subtle) {
  return huella(canonico(datosFirmados(e)), subtle);
}

function clonar(x) {
  return JSON.parse(JSON.stringify(x));
}

/**
 * Crea la siguiente entrada de la cadena de un aparato. No modifica `cadena`: quien llama la guarda.
 * La entrada nueva trae: cuando, quien, aparato, accion, objeto {coleccion, id}, version_objeto, huella_objeto.
 * La primera entrada de una cadena es `inicio_cadena`; esa acción no se acepta en ningún otro lugar.
 * Cualquier campo fuera de esa lista se rechaza: la bitácora no lleva contenido.
 */
export async function agregar(cadena, entrada, subtle) {
  if (!Array.isArray(cadena)) throw new TypeError("BITACORA_CADENA_REQUERIDA");
  if (!esObjetoPlano(entrada)) throw new Error("BITACORA_ENTRADA_NO_VALIDA");
  for (const c of Object.keys(entrada)) {
    if (!CAMPOS_ENTRADA_NUEVA.includes(c)) throw new Error("BITACORA_CAMPO_NO_PERMITIDO:" + c);
  }
  const falla = errorDeCampos(entrada);
  if (falla) throw new Error("BITACORA_" + falla);

  const ultima = cadena.length ? cadena[cadena.length - 1] : null;
  if (ultima) {
    if (!esObjetoPlano(ultima) || ultima.aparato !== entrada.aparato) throw new Error("BITACORA_APARATO_DISTINTO");
    if (!esEnteroNoNegativo(ultima.secuencia) || ultima.secuencia !== cadena.length) {
      throw new Error("BITACORA_CADENA_ROTA");
    }
    if (typeof ultima.huella !== "string" || (await calcularHuella(ultima, subtle)) !== ultima.huella) {
      throw new Error("BITACORA_CADENA_ROTA");
    }
    if (entrada.accion === ACCION_INICIO) throw new Error("BITACORA_INICIO_SOLO_AL_PRINCIPIO");
  } else if (entrada.accion !== ACCION_INICIO) {
    throw new Error("BITACORA_PRIMERA_DEBE_SER_INICIO");
  }

  const secuencia = ultima ? ultima.secuencia + 1 : 1;
  const base = {
    id: idEntrada(entrada.aparato, secuencia),
    secuencia,
    cuando: entrada.cuando,
    quien: entrada.quien,
    aparato: entrada.aparato,
    accion: entrada.accion,
    objeto: { coleccion: entrada.objeto.coleccion, id: entrada.objeto.id },
    version_objeto: entrada.version_objeto,
    huella_objeto: entrada.huella_objeto,
    huella_previa: ultima ? ultima.huella : HUELLA_CEROS,
  };
  base.huella = await calcularHuella(base, subtle);
  return Object.freeze(base);
}

/**
 * Revisa una cadena entrada por entrada. `rota_en` es la secuencia esperada de la primera entrada que no cuadra
 * (la que se cambió, o el lugar donde falta una o hay otra fuera de orden).
 * Opciones:
 * - `testigo`: `{ secuencia, huella }` de una huella conocida por otro lado (por ejemplo, la del último paquete).
 *   Si la cadena es más corta o esa posición tiene otra huella, la cadena no cuadra: así se nota que quitaron el final.
 * - `parcial`: `true` para revisar un tramo que no empieza en la secuencia 1 (la primera entrada fija el punto de partida).
 */
export async function verificar(cadena, subtle, opciones = {}) {
  if (!Array.isArray(cadena)) return { ok: false, rota_en: 1 };
  const parcial = Boolean(opciones && opciones.parcial);
  const testigo = opciones && opciones.testigo;
  let previa = null;
  let esperada = 1;
  let aparato = null;
  for (let i = 0; i < cadena.length; i++) {
    const e = cadena[i];
    if (i === 0) {
      esperada = parcial && esObjetoPlano(e) && esEnteroNoNegativo(e.secuencia) && e.secuencia >= 1 ? e.secuencia : 1;
    }
    const falla = () => ({ ok: false, rota_en: esperada });
    if (!esObjetoPlano(e)) return falla();
    if (Object.keys(e).length !== CAMPOS_ENTRADA.length || !CAMPOS_ENTRADA.every((c) => c in e)) return falla();
    if (errorDeCampos(e)) return falla();
    if (e.secuencia !== esperada) return falla();
    if (i === 0) aparato = e.aparato;
    if (e.aparato !== aparato) return falla();
    if (e.id !== idEntrada(e.aparato, e.secuencia)) return falla();
    if (i === 0 && !parcial) {
      if (e.accion !== ACCION_INICIO || e.huella_previa !== HUELLA_CEROS) return falla();
    } else {
      if (e.accion === ACCION_INICIO) return falla();
      if (previa !== null && e.huella_previa !== previa) return falla();
      if (previa === null && (typeof e.huella_previa !== "string" || !RE_HEX64.test(e.huella_previa))) return falla();
    }
    if (typeof e.huella !== "string" || (await calcularHuella(e, subtle)) !== e.huella) return falla();
    previa = e.huella;
    esperada += 1;
  }
  if (testigo && typeof testigo === "object") {
    const { secuencia, huella: h } = testigo;
    const primera = cadena.length && esObjetoPlano(cadena[0]) ? cadena[0].secuencia : 1;
    const ultima_sec = cadena.length ? esperada - 1 : primera - 1;
    if (!esEnteroNoNegativo(secuencia) || secuencia < 1) return { ok: false, rota_en: esperada };
    if (secuencia > ultima_sec) return { ok: false, rota_en: esperada };
    const e = cadena.find((x) => x.secuencia === secuencia);
    if (e && e.huella !== h) return { ok: false, rota_en: secuencia };
  }
  return { ok: true, rota_en: null };
}

/** Entradas desde una secuencia en adelante (copia). Es el tramo que viaja en un paquete. */
export function tramo(cadena, desde_secuencia) {
  if (!Array.isArray(cadena)) throw new TypeError("BITACORA_CADENA_REQUERIDA");
  if (!Number.isInteger(desde_secuencia) || desde_secuencia < 1) throw new RangeError("BITACORA_DESDE_NO_VALIDO");
  return cadena.filter((e) => e && e.secuencia >= desde_secuencia).map(clonar);
}

function formaBasica(e) {
  return esObjetoPlano(e)
    && Object.keys(e).length === CAMPOS_ENTRADA.length
    && CAMPOS_ENTRADA.every((c) => c in e)
    && !errorDeCampos(e)
    && esEnteroNoNegativo(e.secuencia) && e.secuencia >= 1
    && e.id === idEntrada(e.aparato, e.secuencia)
    && typeof e.huella_previa === "string" && RE_HEX64.test(e.huella_previa)
    && typeof e.huella === "string" && RE_HEX64.test(e.huella);
}

/**
 * Une entradas nuevas a las cadenas por aparato y explica qué pasó con cada una. No modifica lo recibido.
 * Del mismo aparato solo entran las que continúan la cadena local. De otro aparato entran como cadena aparte.
 * Nada se reescribe y nada se mezcla: cada cadena se verifica por separado después.
 * @returns {{ cadenas: object, aceptadas: object[], repetidas: object[], rechazadas: Array<{entrada: *, motivo: string}> }}
 */
export function unirConInforme(cadenas_por_aparato, nuevas) {
  const base = esObjetoPlano(cadenas_por_aparato) ? cadenas_por_aparato : {};
  const cadenas = {};
  for (const [aparato, lista] of Object.entries(base)) cadenas[aparato] = Array.isArray(lista) ? lista.slice() : [];
  const lista_nueva = Array.isArray(nuevas) ? nuevas
    : esObjetoPlano(nuevas) ? Object.values(nuevas).flatMap((l) => (Array.isArray(l) ? l : []))
    : [];
  const aceptadas = [];
  const repetidas = [];
  const rechazadas = [];

  const grupos = new Map();
  for (const e of lista_nueva) {
    if (!formaBasica(e)) {
      rechazadas.push({ entrada: e, motivo: "FORMA_NO_VALIDA" });
      continue;
    }
    if (!grupos.has(e.aparato)) grupos.set(e.aparato, []);
    grupos.get(e.aparato).push(e);
  }

  for (const [aparato, entradas] of grupos) {
    entradas.sort((a, b) => a.secuencia - b.secuencia);
    const existe = Object.prototype.hasOwnProperty.call(cadenas, aparato);
    const destino = existe ? cadenas[aparato] : [];
    for (const e of entradas) {
      const ultima = destino.length ? destino[destino.length - 1] : null;
      const igual = destino.find((x) => x && x.secuencia === e.secuencia);
      if (igual) {
        if (igual.huella === e.huella) repetidas.push(e);
        else rechazadas.push({ entrada: e, motivo: "DISTINTA_DE_LA_LOCAL" });
        continue;
      }
      if (!ultima) {
        if (e.secuencia === 1 && (e.accion !== ACCION_INICIO || e.huella_previa !== HUELLA_CEROS)) {
          rechazadas.push({ entrada: e, motivo: "INICIO_NO_VALIDO" });
          continue;
        }
        destino.push(clonar(e));
        aceptadas.push(e);
        continue;
      }
      if (e.secuencia !== ultima.secuencia + 1) {
        rechazadas.push({ entrada: e, motivo: "NO_CONTINUA_LA_CADENA" });
        continue;
      }
      if (e.huella_previa !== ultima.huella) {
        rechazadas.push({ entrada: e, motivo: "HUELLA_PREVIA_NO_CUADRA" });
        continue;
      }
      destino.push(clonar(e));
      aceptadas.push(e);
    }
    if (destino.length) cadenas[aparato] = destino;
  }
  return { cadenas, aceptadas, repetidas, rechazadas };
}

/** Une entradas nuevas a las cadenas por aparato. Devuelve las cadenas resultantes (ver `unirConInforme`). */
export function unir(cadenas_por_aparato, nuevas) {
  return unirConInforme(cadenas_por_aparato, nuevas).cadenas;
}

/** Revisa cada cadena por separado. Devuelve, por aparato, el resultado de `verificar`. */
export async function verificarTodas(cadenas_por_aparato, subtle, opciones = {}) {
  const salida = {};
  for (const [aparato, lista] of Object.entries(cadenas_por_aparato || {})) {
    const op = { ...opciones };
    if (opciones.testigos && opciones.testigos[aparato]) op.testigo = opciones.testigos[aparato];
    delete op.testigos;
    salida[aparato] = await verificar(lista, subtle, op);
  }
  return salida;
}

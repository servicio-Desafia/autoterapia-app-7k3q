// cripto.js — cifrado, firma y huellas de claves con las funciones criptográficas del navegador.
// Propietario: CRIPTO. Sin importaciones. Sin red. Sin bibliotecas.
// Todas las funciones reciben `subtle` (y la fuente de azar) por parámetro para poder probarse en Node.
// Claves privadas: siempre no exportables. Las públicas viajan como JWK mínimo { kty, crv, x, y }.

export const ALGORITMO_FIRMA = "ECDSA-P256-SHA-256";
export const ALGORITMO_DERIVACION_FRASE = "PBKDF2-SHA-256";
export const ALGORITMO_ACUERDO = "ECDH-P256-HKDF-SHA-256";
export const ITERACIONES_FRASE = 600000;
export const ITERACIONES_MINIMAS = 100000;
export const LARGO_SAL = 16;
export const LARGO_VECTOR = 12;
export const LARGO_ETIQUETA = 16;
export const INFO_ACUERDO = "autoterapia-paquete-v1";

const CURVA = "P-256";
const REINTENTOS_VECTOR = 8;
const MAX_TEXTO_BYTES = 64 * 1024 * 1024;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

const codificador = new TextEncoder();
const vectoresUsados = new WeakMap();

// ---------- utilidades ----------

function fallo(codigo) {
  const e = new Error(codigo);
  e.codigo = codigo;
  return e;
}

function exigirSubtle(subtle) {
  if (!subtle || typeof subtle.importKey !== "function" || typeof subtle.generateKey !== "function") {
    throw fallo("SIN_CRIPTO");
  }
}

function esBytes(x) {
  return x instanceof Uint8Array;
}

/** Bytes a Base64 estándar. Por trozos para no desbordar la pila con textos grandes. */
export function aBase64(bytes) {
  if (!esBytes(bytes)) throw fallo("BYTES_INVALIDOS");
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

/** Base64 estándar a bytes. Rechaza cualquier carácter fuera del alfabeto. */
export function deBase64(texto) {
  if (typeof texto !== "string" || texto.length % 4 !== 0 || !BASE64.test(texto)) throw fallo("BASE64_INVALIDO");
  const s = atob(texto);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
}

function aHex(buffer) {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

function leerAzar(azar, n) {
  const salida = new Uint8Array(n);
  if (typeof azar === "function") {
    const r = azar(n);
    if (!esBytes(r) || r.length !== n) throw fallo("AZAR_INVALIDO");
    salida.set(r);
    return salida;
  }
  const fuente = azar ?? globalThis.crypto;
  if (!fuente || typeof fuente.getRandomValues !== "function") throw fallo("SIN_AZAR");
  fuente.getRandomValues(salida);
  return salida;
}

/** Bytes al azar con la misma fuente que usa el cifrado (útil para la sal). */
export function bytesAlAzar(n, azar) {
  if (!Number.isInteger(n) || n <= 0 || n > 1024) throw fallo("LARGO_INVALIDO");
  return leerAzar(azar, n);
}

function aadABytes(aad) {
  if (aad === undefined || aad === null) return undefined;
  if (typeof aad !== "string") throw fallo("DATO_ADICIONAL_INVALIDO");
  return codificador.encode(aad);
}

// ---------- claves públicas y huellas ----------

function jwkPublicoMinimo(jwk) {
  if (!jwk || typeof jwk !== "object" || jwk.kty !== "EC" || jwk.crv !== CURVA
    || typeof jwk.x !== "string" || typeof jwk.y !== "string") {
    throw fallo("CLAVE_PUBLICA_INVALIDA");
  }
  return { kty: "EC", crv: CURVA, x: jwk.x, y: jwk.y };
}

/** Huella de una clave pública: SHA-256, en hexadecimal, del JWK mínimo con claves en orden alfabético. */
export async function huellaClavePublica(jwk, subtle) {
  exigirSubtle(subtle);
  const m = jwkPublicoMinimo(jwk);
  const texto = '{"crv":"' + m.crv + '","kty":"' + m.kty + '","x":"' + m.x + '","y":"' + m.y + '"}';
  return aHex(await subtle.digest("SHA-256", codificador.encode(texto)));
}

async function generarPar(subtle, algoritmo, usos) {
  exigirSubtle(subtle);
  const par = await subtle.generateKey({ name: algoritmo, namedCurve: CURVA }, false, usos);
  const publica = jwkPublicoMinimo(await subtle.exportKey("jwk", par.publicKey));
  return { publica, privada: par.privateKey, huella: await huellaClavePublica(publica, subtle) };
}

/** Par para firmar (ECDSA P-256). La privada es no exportable. */
export function generarClavesAparato(subtle) {
  return generarPar(subtle, "ECDSA", ["sign", "verify"]);
}

/** Par para acordar la clave de cifrado (ECDH P-256). La privada es no exportable. */
export function generarParAcuerdo(subtle) {
  return generarPar(subtle, "ECDH", ["deriveBits"]);
}

// ---------- derivación de claves de cifrado ----------

/**
 * Clave AES-GCM de 256 bits a partir de una frase acordada en persona (PBKDF2 con SHA-256).
 * La frase se normaliza a NFC para que dé lo mismo en cualquier teclado.
 */
export async function derivarDeFrase(frase, sal, iteraciones, subtle) {
  exigirSubtle(subtle);
  if (typeof frase !== "string" || frase.length === 0) throw fallo("FRASE_INVALIDA");
  if (!esBytes(sal) || sal.length < LARGO_SAL) throw fallo("SAL_INVALIDA");
  if (!Number.isInteger(iteraciones) || iteraciones < ITERACIONES_MINIMAS) throw fallo("ITERACIONES_INSUFICIENTES");
  const base = await subtle.importKey("raw", codificador.encode(frase.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  return subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: iteraciones },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Clave AES-GCM de 256 bits a partir del acuerdo ECDH entre una privada propia y una pública ajena,
 * pasado por HKDF con SHA-256 y la sal del sobre. Los dos lados obtienen la misma clave.
 */
export async function derivarClaveAcuerdo(privada, publicaAjena, sal, subtle) {
  exigirSubtle(subtle);
  if (!privada || typeof privada !== "object" || privada.type !== "private") throw fallo("CLAVE_PRIVADA_INVALIDA");
  if (!esBytes(sal) || sal.length < LARGO_SAL) throw fallo("SAL_INVALIDA");
  const jwk = jwkPublicoMinimo(publicaAjena);
  const ajena = await subtle.importKey("jwk", jwk, { name: "ECDH", namedCurve: CURVA }, false, []);
  const secreto = await subtle.deriveBits({ name: "ECDH", public: ajena }, privada, 256);
  const base = await subtle.importKey("raw", secreto, "HKDF", false, ["deriveKey"]);
  return subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: sal, info: codificador.encode(INFO_ACUERDO) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

// ---------- cifrado ----------

function vectorNuevo(clave, azar) {
  let usados = vectoresUsados.get(clave);
  if (!usados) {
    usados = new Set();
    vectoresUsados.set(clave, usados);
  }
  for (let i = 0; i < REINTENTOS_VECTOR; i++) {
    const v = leerAzar(azar, LARGO_VECTOR);
    const k = aBase64(v);
    if (!usados.has(k)) {
      usados.add(k);
      return v;
    }
  }
  throw fallo("VECTOR_REPETIDO");
}

/**
 * Cifra con AES-GCM. Vector de 12 bytes al azar, que no se repite con la misma clave en esta sesión.
 * `aad` (opcional) es el dato autenticado adicional: debe darse igual al descifrar.
 * Devuelve { vector, cifrado } en Base64.
 */
export async function cifrar(texto, clave, subtle, azar, aad) {
  exigirSubtle(subtle);
  if (typeof texto !== "string") throw fallo("TEXTO_INVALIDO");
  const datos = codificador.encode(texto);
  if (datos.length > MAX_TEXTO_BYTES) throw fallo("TEXTO_DEMASIADO_GRANDE");
  if (!clave || typeof clave !== "object" || clave.type !== "secret") throw fallo("CLAVE_INVALIDA");
  const adicional = aadABytes(aad);
  const vector = vectorNuevo(clave, azar);
  const parametros = { name: "AES-GCM", iv: vector, tagLength: LARGO_ETIQUETA * 8 };
  if (adicional) parametros.additionalData = adicional;
  const cifrado = new Uint8Array(await subtle.encrypt(parametros, clave, datos));
  return { vector: aBase64(vector), cifrado: aBase64(cifrado) };
}

/**
 * Descifra un sobre { vector, cifrado }. Falla con DESCIFRADO_FALLIDO si la clave no es la correcta,
 * si el dato adicional no coincide o si cualquier byte cambió.
 */
export async function descifrar(sobre, clave, subtle, aad) {
  exigirSubtle(subtle);
  if (!sobre || typeof sobre !== "object") throw fallo("SOBRE_INVALIDO");
  if (!clave || typeof clave !== "object" || clave.type !== "secret") throw fallo("CLAVE_INVALIDA");
  let vector;
  let cifrado;
  try {
    vector = deBase64(sobre.vector);
    cifrado = deBase64(sobre.cifrado);
  } catch {
    throw fallo("SOBRE_INVALIDO");
  }
  if (vector.length !== LARGO_VECTOR || cifrado.length < LARGO_ETIQUETA) throw fallo("SOBRE_INVALIDO");
  const adicional = aadABytes(aad);
  const parametros = { name: "AES-GCM", iv: vector, tagLength: LARGO_ETIQUETA * 8 };
  if (adicional) parametros.additionalData = adicional;
  let claro;
  try {
    claro = await subtle.decrypt(parametros, clave, cifrado);
  } catch {
    throw fallo("DESCIFRADO_FALLIDO");
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(claro);
  } catch {
    throw fallo("DESCIFRADO_FALLIDO");
  }
}

// ---------- firma ----------

/** Firma ECDSA P-256 con SHA-256. Devuelve la firma en Base64 (formato crudo r‖s, 64 bytes). */
export async function firmar(texto, privada, subtle) {
  exigirSubtle(subtle);
  if (typeof texto !== "string") throw fallo("TEXTO_INVALIDO");
  if (!privada || typeof privada !== "object" || privada.type !== "private") throw fallo("CLAVE_PRIVADA_INVALIDA");
  const firma = await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privada, codificador.encode(texto));
  return aBase64(new Uint8Array(firma));
}

/** Verifica una firma. `publica` es un JWK o una CryptoKey. Cualquier defecto da `false`, nunca un error. */
export async function verificarFirma(texto, firma, publica, subtle) {
  exigirSubtle(subtle);
  if (typeof texto !== "string" || typeof firma !== "string") return false;
  try {
    const bytes = deBase64(firma);
    if (bytes.length !== 64) return false;
    let clave = publica;
    if (!clave || typeof clave.type !== "string") {
      clave = await subtle.importKey("jwk", jwkPublicoMinimo(publica), { name: "ECDSA", namedCurve: CURVA }, false, ["verify"]);
    }
    return (await subtle.verify({ name: "ECDSA", hash: "SHA-256" }, clave, bytes, codificador.encode(texto))) === true;
  } catch {
    return false;
  }
}

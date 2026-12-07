// llavero.js — base de claves del aparato (IndexedDB "autoterapia_llavero").
// Propietario: CRIPTO. Solo importa cripto.js (mismo propietario). Sin red.
// Dos pares por aparato: uno para firmar y otro para acordar la clave de cifrado.
// Las privadas se crean como no exportables: no hay forma de leerlas, solo de usarlas.
// Esta base no entra en el respaldo ni en los paquetes.

import { generarClavesAparato, generarParAcuerdo, firmar, derivarClaveAcuerdo } from "./cripto.js";

export const NOMBRE_BD_LLAVERO = "autoterapia_llavero";
export const VERSION_BD_LLAVERO = 1;

const ALMACEN = "claves";
const ID_FIRMA = "firma";
const ID_ACUERDO = "acuerdo";

function fallo(codigo) {
  const e = new Error(codigo);
  e.codigo = codigo;
  return e;
}

function comoError(e) {
  return e instanceof Error ? e : new Error(String(e));
}

function abrirBase(fabrica, nombre) {
  return new Promise((resolve, reject) => {
    let req;
    try {
      req = fabrica.open(nombre, VERSION_BD_LLAVERO);
    } catch (e) {
      reject(comoError(e));
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames || !db.objectStoreNames.contains(ALMACEN)) {
        db.createObjectStore(ALMACEN, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(comoError(req.error ?? "ERROR_INDEXEDDB"));
  });
}

function pedir(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(comoError(req.error ?? "ERROR_INDEXEDDB"));
  });
}

function finDeTransaccion(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = (ev) => reject((ev && ev.target && ev.target.error) || tx.error || new Error("ERROR_INDEXEDDB"));
    tx.onabort = () => reject(tx.error ?? new Error("TRANSACCION_ABORTADA"));
  });
}

function validarRegistro(fila, id) {
  if (!fila || fila.id !== id || !fila.privada || fila.privada.type !== "private"
    || !fila.publica || typeof fila.huella !== "string") {
    throw fallo("LLAVERO_CORRUPTO");
  }
  // Una privada exportable rompe la promesa del llavero: se rechaza en vez de usarse.
  if (fila.privada.extractable !== false) throw fallo("LLAVERO_CORRUPTO");
  return fila;
}

export async function crearLlavero({ indexedDB = globalThis.indexedDB, subtle = globalThis.crypto?.subtle } = {}) {
  if (!indexedDB) throw fallo("SIN_INDEXEDDB");
  if (!subtle) throw fallo("SIN_CRIPTO");
  const db = await abrirBase(indexedDB, NOMBRE_BD_LLAVERO);
  db.onversionchange = () => { try { db.close(); } catch { /* ya cerrada */ } };

  async function leer(id) {
    const tx = db.transaction(ALMACEN, "readonly");
    const fila = await pedir(tx.objectStore(ALMACEN).get(id));
    return fila ? validarRegistro(fila, id) : null;
  }

  async function leerPar() {
    const [f, a] = await Promise.all([leer(ID_FIRMA), leer(ID_ACUERDO)]);
    if (!f && !a) return null;
    if (!f || !a) throw fallo("LLAVERO_CORRUPTO");
    return { firma: f, acuerdo: a };
  }

  async function exigirPar() {
    const par = await leerPar();
    if (!par) throw fallo("SIN_CLAVES");
    return par;
  }

  return {
    /** ¿Ya hay claves en este aparato? */
    async tiene() {
      return (await leerPar()) !== null;
    },

    /**
     * Crea los dos pares y los guarda juntos en una sola transacción.
     * Si ya existen, falla con CLAVES_YA_EXISTEN y no toca nada: para renovarlas hay que llamar antes a `borrar`.
     */
    async crear() {
      const [firma, acuerdo] = await Promise.all([generarClavesAparato(subtle), generarParAcuerdo(subtle)]);
      const creada = new Date().toISOString();
      const tx = db.transaction(ALMACEN, "readwrite");
      const fin = finDeTransaccion(tx);
      const almacen = tx.objectStore(ALMACEN);
      for (const [id, par] of [[ID_FIRMA, firma], [ID_ACUERDO, acuerdo]]) {
        const req = almacen.add({ id, privada: par.privada, publica: par.publica, huella: par.huella, creada });
        req.onerror = () => { /* la transacción aborta y `fin` rechaza */ };
      }
      try {
        await fin;
      } catch (e) {
        if (e && e.name === "ConstraintError") throw fallo("CLAVES_YA_EXISTEN");
        throw comoError(e);
      }
      return { huella_firma: firma.huella, huella_acuerdo: acuerdo.huella };
    },

    /** Las dos huellas, sin crear nada. */
    async huellas() {
      const par = await exigirPar();
      return { huella_firma: par.firma.huella, huella_acuerdo: par.acuerdo.huella };
    },

    /** Las dos claves públicas, en JWK, listas para compartir. */
    async publicas() {
      const par = await exigirPar();
      return { firma: { ...par.firma.publica }, acuerdo: { ...par.acuerdo.publica } };
    },

    /** Firma un texto con la clave de firma del aparato. Devuelve la firma en Base64. */
    async firmar(texto) {
      const par = await exigirPar();
      return firmar(texto, par.firma.privada, subtle);
    },

    /** Clave AES-GCM de 256 bits que sale del acuerdo entre la clave de acuerdo propia y una pública ajena. */
    async derivarCon(publicaAjena, sal) {
      const par = await exigirPar();
      return derivarClaveAcuerdo(par.acuerdo.privada, publicaAjena, sal, subtle);
    },

    /** Borra las claves del aparato. Los paquetes cifrados para ellas ya no se podrán abrir. */
    async borrar() {
      const tx = db.transaction(ALMACEN, "readwrite");
      const fin = finDeTransaccion(tx);
      const almacen = tx.objectStore(ALMACEN);
      almacen.delete(ID_FIRMA);
      almacen.delete(ID_ACUERDO);
      await fin;
    },

    cerrar() {
      try { db.close(); } catch { /* ya cerrada */ }
    },
  };
}

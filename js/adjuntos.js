// Base de archivos adjuntos (IndexedDB propio, solo en este dispositivo).
// No importa nada de otros módulos. Sin red.

export const NOMBRE_BD_ADJUNTOS = "autoterapia_adjuntos";
export const MAX_BYTES_ADJUNTO = 10485760;
export const TIPOS_ADJUNTO = Object.freeze(["application/pdf", "image/jpeg", "image/png", "text/plain"]);

const ALMACEN = "adjuntos";
const ID_ADJUNTO = /^aj_[A-Za-z0-9_-]{1,64}$/;

function pedir(solicitud) {
  return new Promise((resolver, rechazar) => {
    solicitud.onsuccess = () => resolver(solicitud.result);
    solicitud.onerror = () => rechazar(solicitud.error || new Error("ALMACEN_FALLIDO"));
  });
}

function terminarTransaccion(tx) {
  return new Promise((resolver, rechazar) => {
    tx.oncomplete = () => resolver();
    tx.onerror = () => rechazar(tx.error || new Error("ALMACEN_FALLIDO"));
    tx.onabort = () => rechazar(tx.error || new Error("ALMACEN_FALLIDO"));
  });
}

function esFalloDeEspacio(err) {
  return Boolean(err) && (err.name === "QuotaExceededError" || err.code === 22);
}

function ficha(registro) {
  return { id: registro.id, bytes: registro.bytes, mime: registro.mime };
}

export async function crearAlmacenAdjuntos(opciones = {}) {
  const fabrica = opciones.indexedDB || globalThis.indexedDB;
  if (!fabrica || typeof fabrica.open !== "function") throw new Error("SIN_INDEXEDDB");
  const nombre = typeof opciones.nombre === "string" && opciones.nombre ? opciones.nombre : NOMBRE_BD_ADJUNTOS;

  const bd = await new Promise((resolver, rechazar) => {
    const apertura = fabrica.open(nombre, 1);
    apertura.onupgradeneeded = () => {
      const base = apertura.result;
      if (!base.objectStoreNames.contains(ALMACEN)) base.createObjectStore(ALMACEN, { keyPath: "id" });
    };
    apertura.onsuccess = () => resolver(apertura.result);
    apertura.onerror = () => rechazar(apertura.error || new Error("ALMACEN_FALLIDO"));
  });

  async function todos() {
    const tx = bd.transaction(ALMACEN, "readonly");
    return pedir(tx.objectStore(ALMACEN).getAll());
  }

  return {
    async guardar(entrada) {
      const e = entrada || {};
      if (typeof Blob === "undefined" || !(e.blob instanceof Blob) || typeof e.id !== "string" || !ID_ADJUNTO.test(e.id)) {
        throw new Error("ADJUNTO_INVALIDO");
      }
      if (e.blob.size === 0) throw new Error("ADJUNTO_INVALIDO");
      const mime = typeof e.mime === "string" && e.mime ? e.mime : e.blob.type;
      if (!TIPOS_ADJUNTO.includes(mime)) throw new Error("TIPO_NO_PERMITIDO");
      if (e.blob.size > MAX_BYTES_ADJUNTO) throw new Error("ADJUNTO_DEMASIADO_GRANDE");
      const registro = { id: e.id, mime, bytes: e.blob.size };
      try {
        const tx = bd.transaction(ALMACEN, "readwrite");
        const fin = terminarTransaccion(tx);
        tx.objectStore(ALMACEN).put({ ...registro, blob: e.blob });
        await fin;
      } catch (err) {
        if (esFalloDeEspacio(err)) throw new Error("SIN_ESPACIO");
        throw err;
      }
      return registro;
    },
    async obtener(id) {
      if (typeof id !== "string") return null;
      const tx = bd.transaction(ALMACEN, "readonly");
      const registro = await pedir(tx.objectStore(ALMACEN).get(id));
      return registro ? registro.blob : null;
    },
    async eliminar(id) {
      if (typeof id !== "string") return;
      const tx = bd.transaction(ALMACEN, "readwrite");
      const fin = terminarTransaccion(tx);
      tx.objectStore(ALMACEN).delete(id);
      await fin;
    },
    async listar() {
      const lista = await todos();
      return lista.map(ficha).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    },
    /** Suma de bytes de todos los adjuntos guardados. */
    async tamanoTotal() {
      const lista = await todos();
      return lista.reduce((suma, r) => suma + (Number.isFinite(r.bytes) ? r.bytes : 0), 0);
    },
    /** Uso y cuota del navegador. Valores nulos si el navegador no los informa. */
    async cuota() {
      const almacenamiento = opciones.almacenamiento || (globalThis.navigator && globalThis.navigator.storage);
      if (!almacenamiento || typeof almacenamiento.estimate !== "function") return { uso: null, cuota: null };
      try {
        const est = await almacenamiento.estimate();
        return {
          uso: Number.isFinite(est && est.usage) ? est.usage : null,
          cuota: Number.isFinite(est && est.quota) ? est.quota : null,
        };
      } catch (_) {
        return { uso: null, cuota: null };
      }
    },
    cerrar() {
      try { bd.close(); } catch (_) { /* nada */ }
    },
  };
}

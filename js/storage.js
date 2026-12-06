// storage.js — almacenamiento local de Autoterapia (IndexedDB + memoria).
// Propietario: ALMACEN. Sin importaciones. Sin red. Los datos no salen del dispositivo.
// Forma compatible con el prototipo: collection(nombre).doc(id).set/get/delete y onSnapshot.

export const NOMBRE_BD_REAL = "autoterapia";
export const VERSION_BD = 1;
export const COLECCIONES_VALIDAS = Object.freeze(["diario", "estudio", "sesiones", "sesion_corta", "bienestar", "ajustes"]);
export const FORMATO_RESPALDO = "autoterapia-respaldo";
export const VERSION_RESPALDO = 1;

const LARGO_MAX_ID = 80;
const MAX_REGISTROS_RESPALDO = 20000;
const MAX_ERRORES_REPORTADOS = 50;
const PROFUNDIDAD_MAX = 64;
const CANAL = "autoterapia";
const ALMACEN_OBJETOS = "docs";

// ---------- utilidades ----------

function fallo(codigo) {
  return new Error(codigo);
}

function comoError(e) {
  return e instanceof Error ? e : new Error(String(e));
}

function esObjetoPlano(v) {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}

function idValido(id) {
  return typeof id === "string" && id.length >= 1 && id.length <= LARGO_MAX_ID;
}

function coleccionValida(nombre) {
  return typeof nombre === "string" && COLECCIONES_VALIDAS.includes(nombre);
}

function porId(a, b) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

// Copia profunda que solo admite lo que JSON puede representar. Las propiedades
// undefined se omiten (igual que JSON). Una clave como "__proto__" se guarda como
// propiedad propia, sin tocar el prototipo.
function clonarJSON(v, prof = 0) {
  if (prof > PROFUNDIDAD_MAX) throw fallo("DATOS_INVALIDOS");
  if (v === null) return null;
  switch (typeof v) {
    case "string":
    case "boolean":
      return v;
    case "number":
      if (!Number.isFinite(v)) throw fallo("DATOS_INVALIDOS");
      return v;
    case "object": {
      if (Array.isArray(v)) {
        const sal = [];
        for (let i = 0; i < v.length; i++) sal.push(v[i] === undefined ? null : clonarJSON(v[i], prof + 1));
        return sal;
      }
      if (!esObjetoPlano(v)) throw fallo("DATOS_INVALIDOS");
      const o = {};
      for (const k of Object.keys(v)) {
        if (v[k] === undefined) continue;
        Object.defineProperty(o, k, { value: clonarJSON(v[k], prof + 1), enumerable: true, writable: true, configurable: true });
      }
      return o;
    }
    default:
      throw fallo("DATOS_INVALIDOS");
  }
}

function instantanea(filas) {
  const copias = filas.map((f) => structuredClone(f)).sort(porId);
  return {
    docs: copias.map((c) => ({ id: c.id, data: () => structuredClone(c) })),
  };
}

// ---------- núcleo común (comportamiento igual en memoria e IndexedDB) ----------
// El "backend" aporta solo: listar(col), obtener(col,id), guardar(col,id,datos),
// borrar(col,id), aplicarLote({vaciar, poner}), avisar?(col), registrarAviso?(fn), cerrar?().

function construirAlmacen(backend, meta) {
  const oyentes = new Map(COLECCIONES_VALIDAS.map((c) => [c, new Set()]));

  async function entregar(o) {
    if (o.cancelado || !o.activo) return;
    let filas;
    try {
      filas = await backend.listar(o.col);
    } catch (e) {
      if (!o.cancelado && o.alError) {
        try { o.alError(comoError(e)); } catch { /* el oyente falló: no se propaga */ }
      }
      return;
    }
    if (o.cancelado) return;
    try { o.alCambiar(instantanea(filas)); } catch { /* el oyente falló: no se propaga */ }
  }

  function encolar(o) {
    o.cola = o.cola.then(() => entregar(o));
    return o.cola;
  }

  async function avisarLocal(col) {
    const grupo = oyentes.get(col);
    if (!grupo) return;
    await Promise.all([...grupo].filter((o) => o.activo).map(encolar));
  }

  async function cambiado(col) {
    if (backend.avisar) backend.avisar(col);
    await avisarLocal(col);
  }

  if (backend.registrarAviso) backend.registrarAviso((col) => { avisarLocal(col); });

  function coleccion(nombre) {
    if (!coleccionValida(nombre)) throw fallo("COLECCION_DESCONOCIDA");
    return {
      doc(id) {
        return {
          async set(datos) {
            if (!idValido(id)) throw fallo("ID_INVALIDO");
            if (!esObjetoPlano(datos)) throw fallo("DATOS_INVALIDOS");
            if (!meta.simulado && datos.simulado === true) throw fallo("REGISTRO_SIMULADO");
            const copia = clonarJSON(datos);
            copia.id = id;
            if (meta.simulado) copia.simulado = true;
            await backend.guardar(nombre, id, copia);
            await cambiado(nombre);
          },
          async get() {
            if (!idValido(id)) return null;
            const d = await backend.obtener(nombre, id);
            return d ? structuredClone(d) : null;
          },
          async delete() {
            if (!idValido(id)) return;
            await backend.borrar(nombre, id);
            await cambiado(nombre);
          },
        };
      },
      async get() {
        return instantanea(await backend.listar(nombre));
      },
      onSnapshot(alCambiar, alError) {
        if (typeof alCambiar !== "function") throw fallo("OYENTE_INVALIDO");
        const o = { col: nombre, alCambiar, alError, activo: false, cancelado: false, cola: Promise.resolve() };
        oyentes.get(nombre).add(o);
        o.cola = Promise.resolve().then(() => {
          o.activo = true;
          return entregar(o);
        });
        return () => {
          o.cancelado = true;
          oyentes.get(nombre).delete(o);
        };
      },
    };
  }

  async function exportar() {
    if (meta.simulado) throw fallo("ALMACEN_SIMULADO");
    const colecciones = {};
    for (const col of COLECCIONES_VALIDAS) {
      colecciones[col] = (await backend.listar(col)).map((d) => structuredClone(d)).sort(porId);
    }
    return {
      formato: FORMATO_RESPALDO,
      version: VERSION_RESPALDO,
      exportado: new Date().toISOString(),
      colecciones,
    };
  }

  async function importar(respaldo, opciones = {}) {
    if (meta.simulado) throw fallo("ALMACEN_SIMULADO");
    if (
      !esObjetoPlano(respaldo) ||
      respaldo.formato !== FORMATO_RESPALDO ||
      respaldo.version !== VERSION_RESPALDO ||
      !esObjetoPlano(respaldo.colecciones)
    ) {
      throw fallo("RESPALDO_INVALIDO");
    }
    const modo = opciones.modo === "reemplazar" ? "reemplazar" : "fusionar";
    const validar = typeof opciones.validar === "function" ? opciones.validar : null;

    // Conteo previo: nada se toca si el respaldo es demasiado grande.
    let total = 0;
    for (const col of COLECCIONES_VALIDAS) {
      const lista = respaldo.colecciones[col];
      if (Array.isArray(lista)) total += lista.length;
    }
    if (total > MAX_REGISTROS_RESPALDO) throw fallo("RESPALDO_DEMASIADO_GRANDE");

    const errores = [];
    const anotar = (m) => { if (errores.length < MAX_ERRORES_REPORTADOS) errores.push(m); };
    let omitidos = 0;
    let importados = 0;
    const poner = [];
    const presentes = [];

    for (const col of COLECCIONES_VALIDAS) {
      const lista = respaldo.colecciones[col];
      if (lista === undefined) continue;
      if (!Array.isArray(lista)) {
        anotar(`${col}: no es una lista`);
        continue;
      }
      presentes.push(col);
      lista.forEach((reg, i) => {
        const donde = `${col}[${i}]`;
        if (!esObjetoPlano(reg)) { omitidos++; anotar(`${donde}: no es un registro`); return; }
        if (!idValido(reg.id)) { omitidos++; anotar(`${donde}: id inválido`); return; }
        if (reg.simulado === true) { omitidos++; anotar(`${donde}: registro simulado`); return; }
        let final = reg;
        if (validar) {
          let r;
          try { r = validar(col, structuredClone(reg)); } catch { r = null; }
          if (!r || r.ok !== true) { omitidos++; anotar(`${donde}: no pasó la validación`); return; }
          if (r.registro !== undefined && r.registro !== null) {
            final = r.registro;
            if (!esObjetoPlano(final) || !idValido(final.id) || final.simulado === true) {
              omitidos++; anotar(`${donde}: registro validado inválido`); return;
            }
          }
        }
        let copia;
        try { copia = clonarJSON(final); } catch { omitidos++; anotar(`${donde}: datos no serializables`); return; }
        poner.push({ col, datos: copia });
        importados++;
      });
    }

    const vaciar = modo === "reemplazar" ? presentes : [];
    await backend.aplicarLote({ vaciar, poner });
    const tocadas = new Set([...vaciar, ...poner.map((p) => p.col)]);
    for (const col of tocadas) await cambiado(col);
    return { importados, omitidos, errores };
  }

  return {
    tipo: meta.tipo,
    persistente: meta.persistente,
    simulado: meta.simulado,
    collection: coleccion,
    exportar,
    importar,
    cerrar() {
      for (const grupo of oyentes.values()) {
        for (const o of grupo) o.cancelado = true;
        grupo.clear();
      }
      if (backend.cerrar) backend.cerrar();
    },
  };
}

// ---------- memoria ----------

export function crearAlmacenMemoria(opciones = {}) {
  const simulado = opciones.simulado === true;
  const datos = new Map(COLECCIONES_VALIDAS.map((c) => [c, new Map()]));
  const backend = {
    async listar(col) { return [...datos.get(col).values()]; },
    async obtener(col, id) { return datos.get(col).get(id) ?? null; },
    async guardar(col, id, d) { datos.get(col).set(id, structuredClone(d)); },
    async borrar(col, id) { datos.get(col).delete(id); },
    async aplicarLote({ vaciar, poner }) {
      for (const col of vaciar) datos.get(col).clear();
      for (const { col, datos: d } of poner) datos.get(col).set(d.id, structuredClone(d));
    },
  };
  return construirAlmacen(backend, { tipo: "memoria", persistente: false, simulado });
}

// ---------- IndexedDB ----------

function pedir(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(comoError(req.error ?? "ERROR_INDEXEDDB"));
  });
}

function finDeTransaccion(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(comoError(tx.error ?? "ERROR_INDEXEDDB"));
    tx.onabort = () => reject(comoError(tx.error ?? "TRANSACCION_ABORTADA"));
  });
}

function abrirBase(fabrica, nombre) {
  return new Promise((resolve, reject) => {
    let req;
    try {
      req = fabrica.open(nombre, VERSION_BD);
    } catch (e) {
      reject(comoError(e));
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames || !db.objectStoreNames.contains(ALMACEN_OBJETOS)) {
        const store = db.createObjectStore(ALMACEN_OBJETOS, { keyPath: ["col", "id"] });
        store.createIndex("col", "col", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(comoError(req.error ?? "ERROR_INDEXEDDB"));
  });
}

export async function crearAlmacenIndexedDB({ nombre = NOMBRE_BD_REAL, indexedDB = globalThis.indexedDB } = {}) {
  if (!indexedDB) throw fallo("SIN_INDEXEDDB");
  const db = await abrirBase(indexedDB, nombre);
  db.onversionchange = () => { try { db.close(); } catch { /* ya cerrada */ } };

  let alRecibirAviso = null;
  let canal = null;
  const Canal = globalThis.BroadcastChannel;
  if (typeof Canal === "function") {
    try {
      canal = new Canal(CANAL);
      canal.onmessage = (ev) => {
        const col = ev && ev.data && ev.data.col;
        if (coleccionValida(col) && alRecibirAviso) alRecibirAviso(col);
      };
      if (typeof canal.unref === "function") canal.unref();
    } catch {
      canal = null;
    }
  }

  const backend = {
    async listar(col) {
      const tx = db.transaction(ALMACEN_OBJETOS, "readonly");
      const filas = await pedir(tx.objectStore(ALMACEN_OBJETOS).index("col").getAll(col));
      return filas.map((f) => f.datos);
    },
    async obtener(col, id) {
      const tx = db.transaction(ALMACEN_OBJETOS, "readonly");
      const fila = await pedir(tx.objectStore(ALMACEN_OBJETOS).get([col, id]));
      return fila ? fila.datos : null;
    },
    async guardar(col, id, datos) {
      const tx = db.transaction(ALMACEN_OBJETOS, "readwrite");
      const fin = finDeTransaccion(tx);
      tx.objectStore(ALMACEN_OBJETOS).put({ col, id, datos });
      await fin;
    },
    async borrar(col, id) {
      const tx = db.transaction(ALMACEN_OBJETOS, "readwrite");
      const fin = finDeTransaccion(tx);
      tx.objectStore(ALMACEN_OBJETOS).delete([col, id]);
      await fin;
    },
    async aplicarLote({ vaciar, poner }) {
      const tx = db.transaction(ALMACEN_OBJETOS, "readwrite");
      const fin = finDeTransaccion(tx);
      const store = tx.objectStore(ALMACEN_OBJETOS);
      const escribir = () => {
        for (const { col, datos } of poner) store.put({ col, id: datos.id, datos });
      };
      if (vaciar.length === 0) {
        escribir();
      } else {
        let pendientes = vaciar.length;
        for (const col of vaciar) {
          const r = store.index("col").getAllKeys(col);
          r.onsuccess = () => {
            for (const clave of r.result) store.delete(clave);
            pendientes--;
            if (pendientes === 0) escribir();
          };
        }
      }
      await fin;
    },
    avisar(col) {
      if (canal) { try { canal.postMessage({ col }); } catch { /* sin aviso entre pestañas */ } }
    },
    registrarAviso(fn) { alRecibirAviso = fn; },
    cerrar() {
      alRecibirAviso = null;
      if (canal) { try { canal.close(); } catch { /* ya cerrado */ } canal = null; }
      try { db.close(); } catch { /* ya cerrada */ }
    },
  };
  return construirAlmacen(backend, { tipo: "indexeddb", persistente: true, simulado: false });
}

// ---------- apertura con respaldo en memoria ----------

export async function abrirAlmacen(opciones = {}) {
  let almacen;
  try {
    almacen = await crearAlmacenIndexedDB(opciones.indexedDB === undefined ? {} : { indexedDB: opciones.indexedDB });
  } catch {
    almacen = crearAlmacenMemoria();
  }
  try {
    const nav = globalThis.navigator;
    if (nav && nav.storage && typeof nav.storage.persist === "function") {
      Promise.resolve(nav.storage.persist()).catch(() => {});
    }
  } catch { /* sin almacenamiento persistente garantizado */ }
  return almacen;
}

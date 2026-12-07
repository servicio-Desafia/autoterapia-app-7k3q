// storage.js — almacenamiento local de Autoterapia (IndexedDB + memoria).
// Propietario: ALMACEN. Sin importaciones. Sin red. Los datos no salen del dispositivo.
// Forma compatible con el prototipo: collection(nombre).doc(id).set/get/delete y onSnapshot.

export const NOMBRE_BD_REAL = "autoterapia";
// VERSION_BD sube a 2 para que un código viejo en caché no abra la base nueva (la estructura de «docs» no cambia).
export const VERSION_BD = 2;
export const COLECCIONES_VALIDAS = Object.freeze(["diario", "estudio", "sesiones", "sesion_corta", "bienestar", "ajustes"]);
export const FORMATO_RESPALDO = "autoterapia-respaldo";
export const VERSION_RESPALDO = 2;
export const VERSIONES_RESPALDO_ADMITIDAS = Object.freeze([1, 2]);
export const AVISO_VERSION_NUEVA = "Hay una versión nueva. Cierra las otras ventanas de la aplicación.";

const LARGO_MAX_ID = 80;
const MAX_REGISTROS_RESPALDO = 20000;
const MAX_ERRORES_REPORTADOS = 50;
const PROFUNDIDAD_MAX = 64;
const CANAL = "autoterapia";
const ALMACEN_OBJETOS = "docs";
const RE_NOMBRE_COLECCION = /^[a-z][a-z0-9_]{0,39}$/;
const COLECCION_SISTEMA = "sistema";
const COLECCION_CONFLICTO = "conflicto";
// El respaldo exportado no lleva estas colecciones: «sistema» es del aparato y «medios» pesa y no es dato de la persona.
const COLECCIONES_FUERA_DEL_RESPALDO = Object.freeze(["sistema", "medios"]);
const ORIGENES_CONFLICTO = ["traslado", "respaldo", "devolucion"];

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

// Convierte las opciones de creación en la configuración del almacén.
// Por defecto: las seis colecciones actuales, nada de solo agregar y «sistema» fuera de la importación.
function configurar(opciones = {}) {
  const op = opciones && typeof opciones === "object" ? opciones : {};
  const lista = (v, defecto) => {
    if (v === undefined) return defecto;
    if (!Array.isArray(v) || v.some((n) => typeof n !== "string" || !RE_NOMBRE_COLECCION.test(n)) || new Set(v).size !== v.length) {
      throw fallo("COLECCIONES_INVALIDAS");
    }
    return [...v];
  };
  const colecciones = lista(op.colecciones, [...COLECCIONES_VALIDAS]);
  if (colecciones.length === 0) throw fallo("COLECCIONES_INVALIDAS");
  const soloAgregar = lista(op.soloAgregar, colecciones.includes("bitacora") ? ["bitacora"] : []);
  if (soloAgregar.some((n) => !colecciones.includes(n))) throw fallo("COLECCIONES_INVALIDAS");
  const noImportar = new Set(lista(op.noImportar, [COLECCION_SISTEMA]));
  noImportar.add(COLECCION_SISTEMA); // «sistema» nunca se importa
  return {
    colecciones: Object.freeze(colecciones),
    soloAgregar: new Set(soloAgregar),
    noImportar,
    alVersionNueva: typeof op.alVersionNueva === "function" ? op.alVersionNueva : null,
    alBloqueo: typeof op.alBloqueo === "function" ? op.alBloqueo : null,
  };
}

// Forma canónica para comparar registros (claves en orden alfabético).
function canon(v) {
  if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
  if (v !== null && typeof v === "object") {
    return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";
  }
  return JSON.stringify(v);
}

let contadorConflictos = 0;
function idConflicto() {
  contadorConflictos++;
  return "cf_" + Date.now().toString(36) + "_" + contadorConflictos.toString(36) + "_" + Math.random().toString(36).slice(2, 8);
}

function entero(v) {
  return typeof v === "number" && Number.isInteger(v);
}

// Decide quién gana entre un registro local y uno entrante en colecciones con «version».
// Devuelve { gana: "local" | "entrante", motivo }.
function decidirPorVersion(local, entrante) {
  if (!entero(local.version) || !entero(entrante.version)) return { gana: "entrante", motivo: "version_menor" };
  if (entrante.version > local.version) return { gana: "entrante", motivo: "version_menor" };
  if (entrante.version < local.version) return { gana: "local", motivo: "version_menor" };
  const tl = Date.parse(local.modificado);
  const te = Date.parse(entrante.modificado);
  if (Number.isFinite(tl) && Number.isFinite(te) && te !== tl) {
    return { gana: te > tl ? "entrante" : "local", motivo: "version_menor" };
  }
  return { gana: "local", motivo: "mismo_instante" };
}

// Colecciones originales: si no hay con qué comparar, se conserva lo local. El importado queda en «conflicto», sin pérdida.
function decidirOriginal(local, entrante) {
  if (entero(local.version) && entero(entrante.version)) return decidirPorVersion(local, entrante);
  const tl = Date.parse(local.modificado);
  const te = Date.parse(entrante.modificado);
  if (Number.isFinite(tl) && Number.isFinite(te) && te !== tl) {
    return { gana: te > tl ? "entrante" : "local", motivo: "version_menor" };
  }
  return { gana: "local", motivo: "mismo_instante" };
}

// Regla de «solo agregar» para el respaldo: del mismo aparato solo entran las entradas que continúan
// la cadena local; de un aparato nuevo entra su tramo como cadena aparte. Nada se reescribe.
function filtrarSoloAgregar(locales, entrantes) {
  const porId = new Map(locales.map((l) => [l.id, l]));
  const estado = new Map();
  for (const l of locales) {
    if (typeof l.aparato !== "string" || !entero(l.secuencia)) continue;
    const e = estado.get(l.aparato);
    if (!e || l.secuencia > e.secuencia) estado.set(l.aparato, { secuencia: l.secuencia, huella: l.huella });
  }
  const ordenados = [...entrantes].sort((a, b) => {
    const aa = typeof a.aparato === "string" ? a.aparato : "";
    const bb = typeof b.aparato === "string" ? b.aparato : "";
    if (aa !== bb) return aa < bb ? -1 : 1;
    return (entero(a.secuencia) ? a.secuencia : 0) - (entero(b.secuencia) ? b.secuencia : 0);
  });
  const aceptadas = [];
  const igualesYaPresentes = [];
  const rechazadas = [];
  for (const reg of ordenados) {
    const previo = porId.get(reg.id);
    if (previo) {
      if (canon(previo) === canon(reg)) igualesYaPresentes.push(reg);
      else rechazadas.push({ reg, motivo: "ya existe y es distinta; no se reescribe" });
      continue;
    }
    if (typeof reg.aparato !== "string" || !entero(reg.secuencia)) {
      rechazadas.push({ reg, motivo: "sin aparato o secuencia" });
      continue;
    }
    const e = estado.get(reg.aparato);
    if (e && (reg.secuencia !== e.secuencia + 1 || (typeof e.huella === "string" && reg.huella_previa !== e.huella))) {
      rechazadas.push({ reg, motivo: "no continúa la cadena local" });
      continue;
    }
    estado.set(reg.aparato, { secuencia: reg.secuencia, huella: reg.huella });
    aceptadas.push(reg);
  }
  return { aceptadas, igualesYaPresentes, rechazadas };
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
// agregarNuevo(col,id,datos) -> boolean, borrar(col,id), aplicarLote({vaciar, poner}),
// avisar?(col), registrarAviso?(fn), cerrar?().

function construirAlmacen(backend, meta, cfg) {
  const { colecciones, soloAgregar, noImportar } = cfg;
  const oyentes = new Map(colecciones.map((c) => [c, new Set()]));
  const coleccionValida = (nombre) => typeof nombre === "string" && oyentes.has(nombre);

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

  if (backend.registrarAviso) backend.registrarAviso((col) => { if (coleccionValida(col)) avisarLocal(col); });

  function coleccion(nombre) {
    if (!coleccionValida(nombre)) throw fallo("COLECCION_DESCONOCIDA");
    const soloAgrega = soloAgregar.has(nombre);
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
            if (soloAgrega) {
              // Atómico en el backend: si el id ya existe no se escribe nada.
              const agregado = await backend.agregarNuevo(nombre, id, copia);
              if (!agregado) throw fallo("BITACORA_SOLO_AGREGA");
            } else {
              await backend.guardar(nombre, id, copia);
            }
            await cambiado(nombre);
          },
          async get() {
            if (!idValido(id)) return null;
            const d = await backend.obtener(nombre, id);
            return d ? structuredClone(d) : null;
          },
          async delete() {
            if (soloAgrega) throw fallo("BITACORA_SOLO_AGREGA");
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
    const lista = {};
    for (const col of colecciones) {
      if (COLECCIONES_FUERA_DEL_RESPALDO.includes(col)) continue;
      lista[col] = (await backend.listar(col)).map((d) => structuredClone(d)).sort(porId);
    }
    const respaldo = {
      formato: FORMATO_RESPALDO,
      version: VERSION_RESPALDO,
      exportado: new Date().toISOString(),
      colecciones: lista,
    };
    // Datos de trazabilidad, solo si el almacén los tiene.
    const sistema = colecciones.includes(COLECCION_SISTEMA) ? await backend.listar(COLECCION_SISTEMA) : [];
    const aparato = sistema.find((d) => d.id === "aparato");
    if (aparato && typeof aparato.aparato_id === "string") {
      respaldo.aparato = aparato.aparato_id;
      let ultima = null;
      for (const e of lista.bitacora || []) {
        if (e.aparato === aparato.aparato_id && entero(e.secuencia) && (!ultima || e.secuencia > ultima.secuencia)) ultima = e;
      }
      if (ultima && typeof ultima.huella === "string") respaldo.ultima_huella_bitacora = ultima.huella;
    }
    return respaldo;
  }

  async function importar(respaldo, opciones = {}) {
    if (meta.simulado) throw fallo("ALMACEN_SIMULADO");
    if (
      !esObjetoPlano(respaldo) ||
      respaldo.formato !== FORMATO_RESPALDO ||
      !VERSIONES_RESPALDO_ADMITIDAS.includes(respaldo.version) ||
      !esObjetoPlano(respaldo.colecciones)
    ) {
      throw fallo("RESPALDO_INVALIDO");
    }
    const op = esObjetoPlano(opciones) ? opciones : {};
    const modo = op.modo === "reemplazar" ? "reemplazar" : "fusionar";
    const validar = typeof op.validar === "function" ? op.validar : null;
    const fusion = typeof op.fusion === "function" ? op.fusion : null;
    const confirmarAjustes = op.confirmarAjustes === true;
    const simular = op.simular === true; // cuenta lo que haría, sin escribir nada
    const origen = ORIGENES_CONFLICTO.includes(op.origen) ? op.origen : "respaldo";
    const importables = colecciones.filter((c) => !noImportar.has(c));

    // Conteo previo: nada se toca si el respaldo es demasiado grande.
    let total = 0;
    for (const col of importables) {
      const lista = respaldo.colecciones[col];
      if (Array.isArray(lista)) total += lista.length;
    }
    if (total > MAX_REGISTROS_RESPALDO) throw fallo("RESPALDO_DEMASIADO_GRANDE");

    const errores = [];
    const anotar = (m) => { if (errores.length < MAX_ERRORES_REPORTADOS) errores.push(m); };
    let omitidos = 0;
    let importados = 0;
    let conflictos = 0;
    let reemplazos = 0; // registros locales distintos que el respaldo reemplaza
    const presentes = [];
    const validosPorCol = new Map();

    for (const col of importables) {
      const lista = respaldo.colecciones[col];
      if (lista === undefined) continue; // en un respaldo de versión 1 las colecciones nuevas no vienen
      if (!Array.isArray(lista)) {
        anotar(`${col}: no es una lista`);
        continue;
      }
      presentes.push(col);
      const validos = [];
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
        // El validador deja solo los campos de la colección: se conservan la versión, la fecha de cambio y el aparato del respaldo.
        if (final !== reg) {
          if (copia.version === undefined && entero(reg.version)) copia.version = reg.version;
          if (copia.modificado === undefined && typeof reg.modificado === "string") copia.modificado = reg.modificado;
          if (copia.aparato === undefined && typeof reg.aparato === "string") copia.aparato = reg.aparato;
        }
        validos.push({ donde, datos: copia });
      });
      validosPorCol.set(col, validos);
    }

    // Lo que hay hoy, solo donde hace falta decidir.
    const locales = new Map();
    for (const col of presentes) {
      const necesita = modo === "fusionar" || soloAgregar.has(col) || col === "ajustes";
      if (!necesita) continue;
      locales.set(col, new Map((await backend.listar(col)).map((d) => [d.id, d])));
    }

    const poner = [];
    const aParquear = []; // { coleccion, registro, motivo }
    const vaciar = [];
    for (const col of presentes) {
      const validos = validosPorCol.get(col) || [];
      const local = locales.get(col) || new Map();

      if (soloAgregar.has(col)) {
        const r = filtrarSoloAgregar([...local.values()], validos.map((v) => v.datos));
        for (const reg of r.aceptadas) { poner.push({ col, datos: reg }); importados++; }
        importados += r.igualesYaPresentes.length;
        for (const x of r.rechazadas) { omitidos++; anotar(`${col}: ${x.reg.id}: ${x.motivo}`); }
        continue;
      }

      if (col === "ajustes" && !confirmarAjustes) {
        // Los ajustes no se pisan sin confirmación explícita.
        for (const v of validos) {
          if (local.has(v.datos.id)) { omitidos++; anotar(`${v.donde}: ajustes no se pisan sin confirmación`); }
          else { poner.push({ col, datos: v.datos }); importados++; }
        }
        continue;
      }

      if (modo === "reemplazar") {
        vaciar.push(col);
        for (const v of validos) { poner.push({ col, datos: v.datos }); importados++; }
        continue;
      }

      // fusionar
      for (const v of validos) {
        const previo = local.get(v.datos.id);
        if (!previo) { poner.push({ col, datos: v.datos }); importados++; continue; }
        if (canon(previo) === canon(v.datos)) { importados++; continue; }
        let gana;
        let motivo;
        if (fusion) {
          let eleccion;
          try { eleccion = fusion(col, structuredClone(previo), structuredClone(v.datos)); } catch { eleccion = "local"; }
          gana = eleccion === "entrante" ? "entrante" : "local";
          motivo = decidirPorVersion(previo, v.datos).motivo;
        } else if (!COLECCIONES_VALIDAS.includes(col)) {
          ({ gana, motivo } = decidirPorVersion(previo, v.datos));
        } else if (col === "ajustes") {
          gana = "entrante"; // la persona confirmó que los ajustes se pisan (sin confirmación no se llega aquí)
          motivo = "version_menor";
        } else {
          ({ gana, motivo } = decidirOriginal(previo, v.datos));
        }
        if (gana === "entrante") {
          poner.push({ col, datos: v.datos });
          importados++;
          reemplazos++;
          aParquear.push({ coleccion: col, registro: previo, motivo });
        } else {
          omitidos++;
          anotar(`${v.donde}: se conserva el local`);
          aParquear.push({ coleccion: col, registro: v.datos, motivo });
        }
      }
    }

    if (aParquear.length > 0) {
      if (coleccionValida(COLECCION_CONFLICTO)) {
        const creado = new Date().toISOString();
        for (const p of aParquear) {
          poner.push({
            col: COLECCION_CONFLICTO,
            datos: { id: idConflicto(), creado, coleccion: p.coleccion, registro: clonarJSON(p.registro), motivo: p.motivo, origen },
          });
          conflictos++;
        }
      } else {
        anotar("conflicto: este almacén no tiene la colección «conflicto»; se perdió la copia del registro que no ganó");
      }
    }

    if (simular) return { importados, omitidos, errores, conflictos, reemplazos, simulado: true };
    await backend.aplicarLote({ vaciar, poner });
    const tocadas = new Set([...vaciar, ...poner.map((p) => p.col)]);
    for (const col of tocadas) await cambiado(col);
    return { importados, omitidos, errores, conflictos, reemplazos };
  }

  return {
    tipo: meta.tipo,
    persistente: meta.persistente,
    simulado: meta.simulado,
    colecciones: [...colecciones],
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
  const cfg = configurar(opciones);
  const simulado = opciones.simulado === true;
  const datos = new Map(cfg.colecciones.map((c) => [c, new Map()]));
  const backend = {
    async listar(col) { return [...datos.get(col).values()]; },
    async obtener(col, id) { return datos.get(col).get(id) ?? null; },
    async guardar(col, id, d) { datos.get(col).set(id, structuredClone(d)); },
    async agregarNuevo(col, id, d) {
      const m = datos.get(col);
      if (m.has(id)) return false;
      m.set(id, structuredClone(d));
      return true;
    },
    async borrar(col, id) { datos.get(col).delete(id); },
    async aplicarLote({ vaciar, poner }) {
      for (const col of vaciar) datos.get(col).clear();
      for (const { col, datos: d } of poner) datos.get(col).set(d.id, structuredClone(d));
    },
  };
  return construirAlmacen(backend, { tipo: "memoria", persistente: false, simulado }, cfg);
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

function abrirBase(fabrica, nombre, alBloqueo) {
  return new Promise((resolve, reject) => {
    let req;
    try {
      req = fabrica.open(nombre, VERSION_BD);
    } catch (e) {
      reject(comoError(e));
      return;
    }
    // De la versión 1 a la 2 la estructura de «docs» no cambia: solo se crea si falta.
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames || !db.objectStoreNames.contains(ALMACEN_OBJETOS)) {
        const store = db.createObjectStore(ALMACEN_OBJETOS, { keyPath: ["col", "id"] });
        store.createIndex("col", "col", { unique: false });
      }
    };
    req.onblocked = () => { if (alBloqueo) { try { alBloqueo(); } catch { /* el aviso falló: no se propaga */ } } };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(comoError(req.error ?? "ERROR_INDEXEDDB"));
  });
}

export async function crearAlmacenIndexedDB(opciones = {}) {
  const { nombre = NOMBRE_BD_REAL, indexedDB = globalThis.indexedDB } = opciones;
  const cfg = configurar(opciones);
  if (!indexedDB) throw fallo("SIN_INDEXEDDB");
  const db = await abrirBase(indexedDB, nombre, cfg.alBloqueo);
  const estado = { versionNueva: false };
  // Otra pestaña pide subir la versión: se cierra esta conexión y se avisa.
  db.onversionchange = () => {
    try { db.close(); } catch { /* ya cerrada */ }
    estado.versionNueva = true;
    if (cfg.alVersionNueva) {
      try { cfg.alVersionNueva(AVISO_VERSION_NUEVA); } catch { /* el aviso falló: no se propaga */ }
    }
  };

  let alRecibirAviso = null;
  let canal = null;
  const Canal = globalThis.BroadcastChannel;
  if (typeof Canal === "function") {
    try {
      canal = new Canal(CANAL);
      canal.onmessage = (ev) => {
        const col = ev && ev.data && ev.data.col;
        if (typeof col === "string" && cfg.colecciones.includes(col) && alRecibirAviso) alRecibirAviso(col);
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
    // Lee y escribe dentro de una sola transacción: dos escritores no pueden agregar el mismo id.
    async agregarNuevo(col, id, datos) {
      const tx = db.transaction(ALMACEN_OBJETOS, "readwrite");
      const fin = finDeTransaccion(tx);
      const store = tx.objectStore(ALMACEN_OBJETOS);
      let agregado = false;
      const lectura = store.get([col, id]);
      lectura.onsuccess = () => {
        if (lectura.result === undefined || lectura.result === null) {
          store.put({ col, id, datos });
          agregado = true;
        }
      };
      await fin;
      return agregado;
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
  const almacen = construirAlmacen(backend, { tipo: "indexeddb", persistente: true, simulado: false }, cfg);
  almacen.versionNuevaDetectada = () => estado.versionNueva;
  return almacen;
}

// ---------- apertura con respaldo en memoria ----------

export async function abrirAlmacen(opciones = {}) {
  const { indexedDB, nombre, ...resto } = opciones;
  const base = { ...resto };
  if (indexedDB !== undefined) base.indexedDB = indexedDB;
  if (nombre !== undefined) base.nombre = nombre;
  let almacen;
  try {
    almacen = await crearAlmacenIndexedDB(base);
  } catch (e) {
    // Una configuración inválida es un error de quien llama, no un motivo para caer a memoria.
    if (e instanceof Error && e.message === "COLECCIONES_INVALIDAS") throw e;
    almacen = crearAlmacenMemoria(resto);
  }
  try {
    const nav = globalThis.navigator;
    if (nav && nav.storage && typeof nav.storage.persist === "function") {
      Promise.resolve(nav.storage.persist()).catch(() => {});
    }
  } catch { /* sin almacenamiento persistente garantizado */ }
  return almacen;
}

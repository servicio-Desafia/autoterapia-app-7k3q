// grabacion.js · Motor de grabación de audio con guardado progresivo. Todo queda en este dispositivo.
// Sin importaciones. Sin red. No hay función de subir ni de compartir. Sin dictado ni transcripción.
// Importar este módulo en Node no toca document, window, navigator ni indexedDB: todo ocurre dentro de funciones.

export const NOMBRE_BD_GRABACIONES = "autoterapia_grabaciones";
export const VERSION_BD_GRABACIONES = 1;
export const TROZO_MS = 5000;
export const MAX_DURACION_MS = 2 * 60 * 60 * 1000;
export const UMBRAL_CUOTA = 0.9;
export const MAX_MARCAS = 200;
export const MAX_NOTA_MARCA = 60;
export const MAX_ETIQUETA = 80;
export const ESPERA_PARADA_MS = 3000;

export const MIMES_AUDIO = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];

const TIPOS_MARCA = ["pico", "pausa", "desconexion", "tramo", "manual"];
const ORIGENES = ["sesion_corta", "sesion_profunda", "nota"];
const ID_GRABACION = /^g_[A-Za-z0-9_-]{1,64}$/;
const MAX_INTERRUPCIONES = 50;

export const TEXTOS_GRABACION = {
  consentimiento: "La grabación queda solo en este aparato. Si grabas una sesión con tu psicólogo u otra persona, necesitas su permiso.",
  aviso_android: "En Android el micrófono puede cortarse si se apaga la pantalla o cambias de aplicación. Deja la pantalla encendida mientras grabas.",
  segundo_plano: "La aplicación quedó en segundo plano. El micrófono puede haberse cortado. Vuelve a esta pantalla.",
  silencio: "El micrófono dejó de captar sonido. Lo grabado hasta ahora está guardado.",
  interrumpida: "La grabación se interrumpió. Se conservó lo grabado.",
  maximo: "Se llegó al máximo de dos horas. La grabación se cerró y quedó guardada.",
  cuota: "Queda poco espacio en este aparato. Descarga o borra grabaciones.",
  sin_espacio: "Se acabó el espacio. Se conservó lo grabado hasta ahí.",
  error_almacen: "No se pudo escribir en el aparato. Se conservó lo grabado hasta ahí.",
  sin_pantalla_activa: "No se pudo mantener la pantalla encendida. Evita apagarla.",
};

export const ERRORES_GRABACION = {
  MICROFONO_DENEGADO: "No hay permiso para el micrófono. Actívalo en los ajustes del navegador para este sitio.",
  MICROFONO_NO_DISPONIBLE: "Este aparato no permite grabar audio aquí.",
  MICROFONO_OCUPADO: "El micrófono está en uso por otra aplicación.",
  FORMATO_NO_SOPORTADO: "Este navegador no tiene un formato de audio compatible.",
  SIN_ESPACIO: "No hay espacio para grabar. Libera espacio o borra grabaciones.",
  SIN_INDEXEDDB: "Este navegador no deja guardar en el aparato.",
  GRABACION_ACTIVA: "Ya hay una grabación en marcha.",
  GRABACION_FALLIDA: "No se pudo iniciar la grabación.",
  ENSAMBLADO_FALLIDO: "No se pudo armar el archivo. Los trozos siguen guardados y se pueden recuperar.",
};

// ---------------------------------------------------------------------------
// Utilidades puras

export function soportaAudio(entorno) {
  const nav = entorno && "navigator" in entorno ? entorno.navigator : globalThis.navigator;
  const Ctor = entorno && "MediaRecorder" in entorno ? entorno.MediaRecorder : globalThis.MediaRecorder;
  return Boolean(
    nav && nav.mediaDevices && typeof nav.mediaDevices.getUserMedia === "function" && typeof Ctor === "function",
  );
}

/**
 * Primer formato de audio admitido. Si el constructor no sabe responder (sin isTypeSupported)
 * devuelve "" y el navegador elige. Si sabe responder y ninguno sirve, devuelve null.
 */
export function elegirMimeAudio(MediaRecorderCtor = globalThis.MediaRecorder) {
  if (!MediaRecorderCtor) return null;
  if (typeof MediaRecorderCtor.isTypeSupported !== "function") return "";
  for (const mime of MIMES_AUDIO) {
    try {
      if (MediaRecorderCtor.isTypeSupported(mime)) return mime;
    } catch (_) { /* se prueba el siguiente */ }
  }
  return null;
}

export function extensionDeMime(mime) {
  const m = String(mime || "").toLowerCase();
  if (m.startsWith("audio/webm")) return "webm";
  if (m.startsWith("video/webm")) return "webm";
  if (m.startsWith("audio/mp4")) return "m4a";
  if (m.startsWith("video/mp4")) return "mp4";
  if (m.startsWith("audio/ogg")) return "ogg";
  return "webm";
}

export function limpiarEtiqueta(texto) {
  if (typeof texto !== "string") return "";
  // eslint-disable-next-line no-control-regex
  return texto.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_ETIQUETA);
}

export function nombreArchivo(ficha, fechaISO) {
  const base = limpiarEtiqueta(ficha && ficha.etiqueta ? ficha.etiqueta : "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  const tipo = ficha && ficha.tipo === "video" ? "video" : "audio";
  const dia = String(fechaISO || (ficha && ficha.creado) || "").slice(0, 10) || "sin_fecha";
  return "autoterapia_" + (base || tipo) + "_" + dia + "." + extensionDeMime(ficha && ficha.mime);
}

/** Milisegundos → "m:ss" o "h:mm:ss". */
export function formatoDuracion(ms) {
  const total = Math.max(0, Math.floor(Number(ms) / 1000)) || 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const dos = (n) => String(n).padStart(2, "0");
  return h > 0 ? h + ":" + dos(m) + ":" + dos(s) : m + ":" + dos(s);
}

export function formatoTamano(bytes) {
  const b = Number(bytes);
  if (!Number.isFinite(b) || b < 0) return "—";
  if (b < 1024) return Math.round(b) + " B";
  if (b < 1024 * 1024) return (b / 1024).toFixed(1).replace(".", ",") + " KB";
  if (b < 1024 * 1024 * 1024) return (b / (1024 * 1024)).toFixed(1).replace(".", ",") + " MB";
  return (b / (1024 * 1024 * 1024)).toFixed(2).replace(".", ",") + " GB";
}

/** Texto del vínculo de una grabación con su sesión. `datos` = { sesiones: [], sesion_corta: [] }. */
export function describirVinculo(ficha, datos) {
  if (!ficha || ficha.origen === "nota" || !ficha.sesion_id) return "Sin sesión";
  const d = datos || {};
  const prof = (d.sesiones || []).find((x) => x && x.id === ficha.sesion_id);
  if (prof) return "Sesión profunda del " + (prof.fecha || "—") + (prof.tema ? " · " + prof.tema : "");
  const corta = (d.sesion_corta || []).find((x) => x && x.id === ficha.sesion_id);
  if (corta) return "Sesión corta del " + (corta.fecha || "—") + (corta.tema ? " · " + corta.tema : "");
  return ficha.origen === "sesion_corta" ? "Sesión corta aún sin guardar o eliminada" : "Sesión profunda aún sin guardar o eliminada";
}

function copiarMarca(marca, t_ms) {
  const tipo = TIPOS_MARCA.includes(marca && marca.tipo) ? marca.tipo : "manual";
  return {
    t_ms: Math.max(0, Math.round(t_ms)),
    tipo,
    fc: marca && Number.isFinite(marca.fc) ? marca.fc : null,
    nota: typeof (marca && marca.nota) === "string" ? limpiarEtiqueta(marca.nota).slice(0, MAX_NOTA_MARCA) : "",
  };
}

function copiarFicha(f) {
  return {
    ...f,
    marcas: Array.isArray(f.marcas) ? f.marcas.map((x) => ({ ...x })) : [],
    interrupciones: Array.isArray(f.interrupciones) ? f.interrupciones.map((x) => ({ ...x })) : [],
  };
}

// ---------------------------------------------------------------------------
// Cuota y persistencia

/** Uso del almacenamiento del navegador. `alerta` es verdadero desde el 90 % de la cuota. */
export async function leerCuota(storage) {
  const st = storage !== undefined ? storage : (globalThis.navigator && globalThis.navigator.storage);
  if (!st || typeof st.estimate !== "function") return { soportado: false, usado: null, cuota: null, fraccion: null, alerta: false };
  try {
    const e = await st.estimate();
    const usado = Number(e && e.usage);
    const cuota = Number(e && e.quota);
    if (!Number.isFinite(usado) || !Number.isFinite(cuota) || cuota <= 0) {
      return { soportado: true, usado: Number.isFinite(usado) ? usado : null, cuota: null, fraccion: null, alerta: false };
    }
    const fraccion = usado / cuota;
    return { soportado: true, usado, cuota, fraccion, alerta: fraccion >= UMBRAL_CUOTA };
  } catch (_) {
    return { soportado: false, usado: null, cuota: null, fraccion: null, alerta: false };
  }
}

/** Estado real del almacenamiento permanente, sin pedirlo. */
export async function leerPersistencia(storage) {
  const st = storage !== undefined ? storage : (globalThis.navigator && globalThis.navigator.storage);
  if (!st || typeof st.persisted !== "function") return { soportado: false, persistente: false };
  try {
    return { soportado: true, persistente: (await st.persisted()) === true };
  } catch (_) {
    return { soportado: false, persistente: false };
  }
}

/** Pide almacenamiento permanente y devuelve el resultado real. */
export async function pedirPersistencia(storage) {
  const st = storage !== undefined ? storage : (globalThis.navigator && globalThis.navigator.storage);
  if (!st || typeof st.persist !== "function") return { soportado: false, persistente: false, ya: false };
  try {
    if (typeof st.persisted === "function" && (await st.persisted()) === true) {
      return { soportado: true, persistente: true, ya: true };
    }
    return { soportado: true, persistente: (await st.persist()) === true, ya: false };
  } catch (_) {
    return { soportado: true, persistente: false, ya: false };
  }
}

// ---------------------------------------------------------------------------
// Almacén (IndexedDB propio: base «autoterapia_grabaciones», versión 1)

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
  return Boolean(err) && (err.name === "QuotaExceededError" || err.code === 22 || err.message === "SIN_ESPACIO");
}

function traducir(err) {
  if (esFalloDeEspacio(err)) return new Error("SIN_ESPACIO");
  if (err instanceof Error && /^[A-Z_]+$/.test(err.message)) return err;
  return new Error("ALMACEN_FALLIDO");
}

export function claveTrozo(id, n) {
  return id + ":" + String(n).padStart(6, "0");
}

export async function crearAlmacenGrabaciones(opciones = {}) {
  const fabrica = opciones.indexedDB || globalThis.indexedDB;
  if (!fabrica || typeof fabrica.open !== "function") throw new Error("SIN_INDEXEDDB");
  const nombre = typeof opciones.nombre === "string" && opciones.nombre ? opciones.nombre : NOMBRE_BD_GRABACIONES;

  const bd = await new Promise((resolver, rechazar) => {
    const apertura = fabrica.open(nombre, VERSION_BD_GRABACIONES);
    // Migración aditiva: solo crea lo que falta y nunca borra almacenes ni datos.
    apertura.onupgradeneeded = () => {
      const base = apertura.result;
      const claves = { grabaciones: "id", trozos: "clave", archivos: "id", preferencias: "id" };
      for (const [almacen, keyPath] of Object.entries(claves)) {
        if (!base.objectStoreNames.contains(almacen)) base.createObjectStore(almacen, { keyPath });
      }
    };
    apertura.onsuccess = () => resolver(apertura.result);
    apertura.onerror = () => rechazar(apertura.error || new Error("ALMACEN_FALLIDO"));
  });

  async function escribir(almacenes, accion) {
    try {
      const tx = bd.transaction(almacenes, "readwrite");
      const fin = terminarTransaccion(tx);
      accion((n) => tx.objectStore(n));
      await fin;
    } catch (err) {
      throw traducir(err);
    }
  }

  async function leerUno(almacen, clave) {
    const tx = bd.transaction(almacen, "readonly");
    return pedir(tx.objectStore(almacen).get(clave));
  }

  function validarId(id) {
    if (typeof id !== "string" || !ID_GRABACION.test(id)) throw new Error("GRABACION_INVALIDA");
  }

  const api = {
    async crearFicha(ficha) {
      validarId(ficha && ficha.id);
      await escribir("grabaciones", (s) => s("grabaciones").put(copiarFicha(ficha)));
      return ficha;
    },
    async actualizarFicha(ficha) {
      validarId(ficha && ficha.id);
      await escribir("grabaciones", (s) => s("grabaciones").put(copiarFicha(ficha)));
    },
    /** Escribe el trozo y la ficha al día en una sola transacción: nunca quedan desfasados. */
    async guardarTrozo(id, n, blob, ficha) {
      validarId(id);
      if (typeof Blob === "undefined" || !(blob instanceof Blob)) throw new Error("TROZO_INVALIDO");
      await escribir(["trozos", "grabaciones"], (s) => {
        s("trozos").put({ clave: claveTrozo(id, n), grabacion_id: id, n, blob });
        s("grabaciones").put(copiarFicha(ficha));
      });
    },
    async obtenerFicha(id) {
      const f = await leerUno("grabaciones", id);
      return f ? copiarFicha(f) : null;
    },
    async listarFichas() {
      const tx = bd.transaction("grabaciones", "readonly");
      const todas = await pedir(tx.objectStore("grabaciones").getAll());
      return todas.map(copiarFicha).sort((a, b) => (a.creado < b.creado ? 1 : a.creado > b.creado ? -1 : 0));
    },
    /** Grabaciones que quedaron a medias: «en_curso» sin motor activo o «incompleta». */
    async listarIncompletas(excluirId) {
      const todas = await api.listarFichas();
      return todas.filter((f) => f.estado !== "lista" && f.id !== excluirId);
    },
    /**
     * Junta los trozos en un archivo, lo guarda, comprueba que quedó bien guardado y solo entonces
     * borra los trozos sueltos. Si algo falla, los trozos se conservan.
     */
    async ensamblar(id, extra = {}) {
      validarId(id);
      const ficha = await api.obtenerFicha(id);
      if (!ficha) throw new Error("GRABACION_NO_ENCONTRADA");
      const total = Number.isFinite(ficha.trozos) ? ficha.trozos : 0;
      let registros;
      try {
        const tx = bd.transaction("trozos", "readonly");
        const tienda = tx.objectStore("trozos");
        const pedidos = [];
        for (let i = 0; i < total; i++) pedidos.push(pedir(tienda.get(claveTrozo(id, i))));
        registros = await Promise.all(pedidos);
      } catch (_) {
        throw new Error("ENSAMBLADO_FALLIDO");
      }
      const partes = [];
      for (const r of registros) {
        if (!r || typeof Blob === "undefined" || !(r.blob instanceof Blob)) break;
        partes.push(r.blob);
      }
      if (partes.length === 0) throw new Error("SIN_DATOS");
      const blob = new Blob(partes, { type: ficha.mime || "" });
      const lista = {
        ...ficha,
        ...extra,
        estado: "lista",
        trozos: partes.length,
        bytes: blob.size,
      };
      await escribir(["archivos", "grabaciones"], (s) => {
        s("archivos").put({ id, blob });
        s("grabaciones").put(copiarFicha(lista));
      });
      let verificado = false;
      try {
        const guardado = await leerUno("archivos", id);
        const fichaGuardada = await leerUno("grabaciones", id);
        verificado = Boolean(
          guardado && guardado.blob instanceof Blob && guardado.blob.size === blob.size &&
          fichaGuardada && fichaGuardada.estado === "lista" && fichaGuardada.bytes === blob.size,
        );
      } catch (_) { verificado = false; }
      if (!verificado) {
        try { await api.actualizarFicha({ ...ficha, ...extra, estado: "incompleta" }); } catch (_) { /* nada */ }
        throw new Error("ENSAMBLADO_FALLIDO");
      }
      try {
        await escribir("trozos", (s) => { for (let i = 0; i < total; i++) s("trozos").delete(claveTrozo(id, i)); });
      } catch (_) { /* quedan trozos sueltos sin daño; se limpian al descartar */ }
      return copiarFicha(lista);
    },
    async obtenerArchivo(id) {
      const f = await api.obtenerFicha(id);
      if (!f) return null;
      const a = await leerUno("archivos", id);
      if (!a || !a.blob) return null;
      return { ficha: f, blob: a.blob };
    },
    async renombrar(id, etiqueta) {
      const f = await api.obtenerFicha(id);
      if (!f) throw new Error("GRABACION_NO_ENCONTRADA");
      f.etiqueta = limpiarEtiqueta(etiqueta);
      await api.actualizarFicha(f);
      return f;
    },
    async eliminar(id) {
      validarId(id);
      const f = await api.obtenerFicha(id);
      const total = f && Number.isFinite(f.trozos) ? f.trozos : 0;
      await escribir(["grabaciones", "archivos", "trozos"], (s) => {
        s("grabaciones").delete(id);
        s("archivos").delete(id);
        for (let i = 0; i < total; i++) s("trozos").delete(claveTrozo(id, i));
      });
    },
    async leerPreferencia(clave) {
      const r = await leerUno("preferencias", clave);
      return r ? r.valor : undefined;
    },
    async guardarPreferencia(clave, valor) {
      await escribir("preferencias", (s) => s("preferencias").put({ id: clave, valor }));
    },
    async borrarPreferencia(clave) {
      await escribir("preferencias", (s) => s("preferencias").delete(clave));
    },
    cerrar() {
      try { bd.close(); } catch (_) { /* nada */ }
    },
  };
  return api;
}

// ---------------------------------------------------------------------------
// Motor de grabación

function detenerPistas(flujo) {
  if (!flujo || typeof flujo.getTracks !== "function") return;
  for (const pista of flujo.getTracks()) {
    try { pista.stop(); } catch (_) { /* nada */ }
  }
}

let contadorIds = 0;
function idNuevoPorDefecto() {
  contadorIds += 1;
  return "g_" + Date.now().toString(36) + "_" + contadorIds.toString(36);
}

function codigoDeErrorMicrofono(err) {
  const n = err && err.name;
  if (n === "NotAllowedError" || n === "SecurityError" || n === "PermissionDeniedError") return "MICROFONO_DENEGADO";
  if (n === "NotReadableError" || n === "TrackStartError" || n === "AbortError") return "MICROFONO_OCUPADO";
  return "MICROFONO_NO_DISPONIBLE";
}

/**
 * Opciones: almacen (o obtenerAlmacen: () => Promise<Almacen>), mediaDevices, MediaRecorderCtor, reloj,
 * ahoraISO, nuevoId, documento, ventana, navegador, storage, temporizador { cada, parar }, esperar,
 * trozoMs, maxDuracionMs, alEvento(ev).
 * Eventos: tick, inicio, marca, aviso, cuota, terminada, error.
 */
export function crearGrabadorAudio(opciones = {}) {
  const reloj = typeof opciones.reloj === "function" ? opciones.reloj : () => globalThis.performance.now();
  const ahoraISO = typeof opciones.ahoraISO === "function" ? opciones.ahoraISO : () => new Date().toISOString();
  const nuevoId = typeof opciones.nuevoId === "function" ? opciones.nuevoId : idNuevoPorDefecto;
  const trozoMs = Number.isFinite(opciones.trozoMs) && opciones.trozoMs > 0 ? opciones.trozoMs : TROZO_MS;
  const maxDuracion = Number.isFinite(opciones.maxDuracionMs) && opciones.maxDuracionMs > 0 ? opciones.maxDuracionMs : MAX_DURACION_MS;
  const temporizador = opciones.temporizador || {
    cada: (fn, ms) => globalThis.setInterval(fn, ms),
    parar: (id) => globalThis.clearInterval(id),
  };
  const esperar = typeof opciones.esperar === "function"
    ? opciones.esperar
    : (ms) => new Promise((r) => {
      const t = globalThis.setTimeout(r, ms);
      if (t && typeof t.unref === "function") t.unref();
    });

  let activo = false;
  let almacen = null;
  let ficha = null;
  let flujo = null;
  let grabador = null;
  let cola = Promise.resolve();
  let siguienteTrozo = 0;
  let inicio = 0;
  let idTemporizador = null;
  let cuentaTics = 0;
  let avisoCuotaDado = false;
  let falloAlmacen = false;
  let terminando = null;
  let paradaPedida = false;
  let bloqueo = null;
  let doc = null;
  let ven = null;
  let anotadoSilencio = false;

  function emitir(ev) {
    if (typeof opciones.alEvento !== "function") return;
    try { opciones.alEvento(ev); } catch (_) { /* la interfaz no detiene la grabación */ }
  }

  function transcurrido() {
    return activo ? Math.max(0, reloj() - inicio) : 0;
  }

  function encolar(tarea) {
    cola = cola.then(tarea).catch((err) => {
      if (falloAlmacen) return;
      falloAlmacen = true;
      const codigo = esFalloDeEspacio(err) || (err && err.message === "SIN_ESPACIO") ? "SIN_ESPACIO" : "ALMACEN_FALLIDO";
      emitir({
        tipo: "aviso",
        codigo,
        mensaje: codigo === "SIN_ESPACIO" ? TEXTOS_GRABACION.sin_espacio : TEXTOS_GRABACION.error_almacen,
      });
      // Se cierra limpio: lo ya escrito se conserva y se arma con lo que haya.
      terminar(codigo === "SIN_ESPACIO" ? "sin_espacio" : "error_almacen").catch(() => {});
    });
    return cola;
  }

  function registrarInterrupcion(motivo) {
    if (!ficha || ficha.interrupciones.length >= MAX_INTERRUPCIONES) return;
    ficha.interrupciones.push({ t_ms: Math.round(transcurrido()), motivo });
    encolar(() => almacen.actualizarFicha(ficha));
  }

  async function pedirPantalla() {
    const nav = opciones.navegador || globalThis.navigator;
    if (!nav || !nav.wakeLock || typeof nav.wakeLock.request !== "function") return false;
    try {
      const s = await nav.wakeLock.request("screen");
      bloqueo = s;
      if (s && typeof s.addEventListener === "function") {
        s.addEventListener("release", () => { if (bloqueo === s) bloqueo = null; });
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  async function soltarPantalla() {
    const b = bloqueo;
    bloqueo = null;
    if (b && typeof b.release === "function") {
      try { await b.release(); } catch (_) { /* nada */ }
    }
  }

  async function revisarCuota() {
    const c = await leerCuota(opciones.storage);
    if (c.alerta && !avisoCuotaDado) {
      avisoCuotaDado = true;
      emitir({ tipo: "cuota", cuota: c, mensaje: TEXTOS_GRABACION.cuota });
    }
    return c;
  }

  function alVisibilidad() {
    if (!activo || !doc) return;
    if (doc.visibilityState === "hidden") {
      // Se guarda lo que haya en el trozo en curso antes de que el sistema congele la página.
      try { if (grabador && grabador.state === "recording") grabador.requestData(); } catch (_) { /* nada */ }
      emitir({ tipo: "aviso", codigo: "segundo_plano", mensaje: TEXTOS_GRABACION.segundo_plano });
      return;
    }
    // Vuelve a primer plano: el bloqueo de pantalla se pierde al ocultar y se pide de nuevo.
    if (!bloqueo) pedirPantalla().then((ok) => emitir({ tipo: "pantalla", activa: ok }));
    const cortada = !grabador || grabador.state === "inactive" ||
      (flujo && typeof flujo.getTracks === "function" && flujo.getTracks().some((p) => p.readyState === "ended"));
    if (cortada) terminar("interrumpida").catch(() => {});
  }

  function alOcultarPagina() {
    if (!activo) return;
    terminar("pagehide").catch(() => {});
  }

  function quitarEscuchas() {
    if (doc && typeof doc.removeEventListener === "function") doc.removeEventListener("visibilitychange", alVisibilidad);
    if (ven && typeof ven.removeEventListener === "function") ven.removeEventListener("pagehide", alOcultarPagina);
    doc = null;
    ven = null;
  }

  function alTic() {
    cuentaTics += 1;
    const ms = transcurrido();
    emitir({ tipo: "tick", ms });
    if (ms >= maxDuracion) {
      emitir({ tipo: "aviso", codigo: "maximo", mensaje: TEXTOS_GRABACION.maximo });
      terminar("maximo").catch(() => {});
      return;
    }
    if (cuentaTics % 30 === 0) revisarCuota().catch(() => {});
  }

  async function terminar(motivo) {
    if (terminando) return terminando;
    if (!activo) throw new Error("NO_GRABANDO");
    terminando = (async () => {
      const rec = grabador;
      const pistas = flujo;
      quitarEscuchas();
      if (idTemporizador !== null) { temporizador.parar(idTemporizador); idTemporizador = null; }
      paradaPedida = true;
      if (rec && rec.state !== "inactive") {
        await Promise.race([
          new Promise((resolver) => {
            rec.onstop = () => resolver();
            try { rec.stop(); } catch (_) { resolver(); }
          }),
          esperar(ESPERA_PARADA_MS),
        ]);
      }
      detenerPistas(pistas);
      await soltarPantalla();
      await cola.catch(() => {});
      const id = ficha.id;
      const final = copiarFicha(ficha);
      final.duracion_ms = Math.round(Math.min(transcurrido() || (reloj() - inicio), maxDuracion + trozoMs));
      final.motivo_fin = motivo;
      if (motivo !== "usuario") {
        final.interrumpida = true;
        final.interrupciones.push({ t_ms: final.duracion_ms, motivo });
      }
      const alm = almacen;
      activo = false;
      grabador = null;
      flujo = null;
      try {
        if (final.trozos === 0) {
          await alm.eliminar(id);
          emitir({ tipo: "terminada", ficha: null, motivo, vacia: true });
          return { ficha: null, motivo, vacia: true };
        }
        await alm.actualizarFicha({ ...final, estado: "en_curso" });
        const lista = await alm.ensamblar(id, {
          duracion_ms: final.duracion_ms, motivo_fin: motivo, interrumpida: final.interrumpida === true,
          interrupciones: final.interrupciones,
        });
        const res = { ficha: lista, motivo, vacia: false };
        emitir({ tipo: "terminada", ficha: lista, motivo, vacia: false });
        return res;
      } catch (err) {
        try { await alm.actualizarFicha({ ...final, estado: "incompleta" }); } catch (_) { /* nada */ }
        const e = new Error(err && err.message === "SIN_DATOS" ? "SIN_DATOS" : "ENSAMBLADO_FALLIDO");
        emitir({ tipo: "error", codigo: e.message, mensaje: ERRORES_GRABACION.ENSAMBLADO_FALLIDO, id });
        throw e;
      }
    })();
    const limpiar = () => { terminando = null; };
    terminando.then(limpiar, limpiar);
    return terminando;
  }

  return {
    async iniciar(op = {}) {
      if (activo || terminando) throw new Error("GRABACION_ACTIVA");
      const dispositivos = opciones.mediaDevices || (globalThis.navigator && globalThis.navigator.mediaDevices);
      const Ctor = opciones.MediaRecorderCtor || globalThis.MediaRecorder;
      if (!dispositivos || typeof dispositivos.getUserMedia !== "function" || typeof Ctor !== "function") {
        throw new Error("MICROFONO_NO_DISPONIBLE");
      }
      const mime = elegirMimeAudio(Ctor);
      if (mime === null) throw new Error("FORMATO_NO_SOPORTADO");
      let alm;
      try {
        alm = opciones.almacen || (typeof opciones.obtenerAlmacen === "function" ? await opciones.obtenerAlmacen() : null);
      } catch (err) {
        throw err && /^[A-Z_]+$/.test(err.message) ? err : new Error("GRABACION_FALLIDA");
      }
      if (!alm) throw new Error("GRABACION_FALLIDA");

      let obtenido;
      try {
        obtenido = await dispositivos.getUserMedia({ audio: true });
      } catch (err) {
        throw new Error(codigoDeErrorMicrofono(err));
      }

      const origen = ORIGENES.includes(op.origen) ? op.origen : "nota";
      let creada = false;
      let f = null;
      try {
        const rec = mime ? new Ctor(obtenido, { mimeType: mime }) : new Ctor(obtenido);
        f = {
          id: nuevoId(),
          tipo: "audio",
          origen,
          sesion_id: origen === "nota" ? "" : (typeof op.sesion_id === "string" ? op.sesion_id : ""),
          etiqueta: limpiarEtiqueta(op.etiqueta),
          creado: ahoraISO(),
          mime: rec.mimeType || mime || "",
          duracion_ms: 0,
          bytes: 0,
          trozos: 0,
          estado: "en_curso",
          recuperada: false,
          interrumpida: false,
          motivo_fin: "",
          marcas: [],
          interrupciones: [],
        };
        await alm.crearFicha(f);
        creada = true;

        almacen = alm;
        ficha = f;
        flujo = obtenido;
        grabador = rec;
        cola = Promise.resolve();
        siguienteTrozo = 0;
        falloAlmacen = false;
        terminando = null;
        paradaPedida = false;
        avisoCuotaDado = false;
        anotadoSilencio = false;
        cuentaTics = 0;

        rec.ondataavailable = (ev) => {
          const dato = ev && ev.data;
          if (!dato || !(dato.size > 0) || falloAlmacen) return;
          const n = siguienteTrozo++;
          encolar(async () => {
            if (falloAlmacen) return;
            const antes = { trozos: ficha.trozos, bytes: ficha.bytes, duracion_ms: ficha.duracion_ms };
            ficha.trozos = n + 1;
            ficha.bytes += dato.size;
            ficha.duracion_ms = Math.round(transcurrido());
            try {
              await almacen.guardarTrozo(ficha.id, n, dato, ficha);
            } catch (err) {
              Object.assign(ficha, antes);
              throw err;
            }
          });
        };
        rec.onerror = () => {
          if (!activo) return;
          emitir({ tipo: "aviso", codigo: "interrumpida", mensaje: TEXTOS_GRABACION.interrumpida });
          terminar("error").catch(() => {});
        };
        rec.onstop = () => {
          // Si el navegador detuvo la grabación por su cuenta, se cierra y se conserva lo grabado.
          if (!activo || paradaPedida) return;
          emitir({ tipo: "aviso", codigo: "interrumpida", mensaje: TEXTOS_GRABACION.interrumpida });
          terminar("interrumpida").catch(() => {});
        };
        if (typeof obtenido.getTracks === "function") {
          for (const pista of obtenido.getTracks()) {
            pista.onended = () => {
              if (!activo) return;
              emitir({ tipo: "aviso", codigo: "interrumpida", mensaje: TEXTOS_GRABACION.interrumpida });
              terminar("interrumpida").catch(() => {});
            };
            pista.onmute = () => {
              if (!activo) return;
              anotadoSilencio = true;
              registrarInterrupcion("silencio");
              emitir({ tipo: "aviso", codigo: "silencio", mensaje: TEXTOS_GRABACION.silencio });
            };
            pista.onunmute = () => {
              if (!activo || !anotadoSilencio) return;
              anotadoSilencio = false;
              registrarInterrupcion("silencio_fin");
              emitir({ tipo: "aviso", codigo: "sonido_vuelve", mensaje: "" });
            };
          }
        }

        rec.start(trozoMs);
        inicio = reloj();
        activo = true;

        doc = opciones.documento || globalThis.document || null;
        ven = opciones.ventana || globalThis.window || null;
        if (doc && typeof doc.addEventListener === "function") doc.addEventListener("visibilitychange", alVisibilidad);
        if (ven && typeof ven.addEventListener === "function") ven.addEventListener("pagehide", alOcultarPagina);
        idTemporizador = temporizador.cada(alTic, 1000);
      } catch (err) {
        detenerPistas(obtenido);
        if (creada) { try { await alm.eliminar(f.id); } catch (_) { /* nada */ } }
        quitarEscuchas();
        ficha = null;
        grabador = null;
        flujo = null;
        activo = false;
        if (err && /^(SIN_ESPACIO|ALMACEN_FALLIDO|GRABACION_INVALIDA)$/.test(err.message)) {
          throw new Error(err.message === "SIN_ESPACIO" ? "SIN_ESPACIO" : "GRABACION_FALLIDA");
        }
        throw new Error("GRABACION_FALLIDA");
      }

      const pantalla = await pedirPantalla();
      if (!pantalla) emitir({ tipo: "aviso", codigo: "sin_pantalla_activa", mensaje: TEXTOS_GRABACION.sin_pantalla_activa });
      revisarCuota().catch(() => {});
      emitir({ tipo: "inicio", id: ficha.id, origen, pantalla_activa: pantalla, mime: ficha.mime });
      return { id: ficha.id, mime: ficha.mime, pantalla_activa: pantalla };
    },

    /** Guarda una marca con el segundo exacto. Acepta { tipo, fc, nota }; sin tipo es «manual». */
    marcar(marca) {
      if (!activo || !ficha || terminando || ficha.marcas.length >= MAX_MARCAS) return null;
      const m = copiarMarca(marca, transcurrido());
      ficha.marcas.push(m);
      encolar(() => almacen.actualizarFicha(ficha));
      emitir({ tipo: "marca", marca: { ...m } });
      return { ...m };
    },

    activa() {
      return activo;
    },

    estado() {
      return {
        activa: activo,
        id: ficha ? ficha.id : "",
        origen: ficha ? ficha.origen : "",
        sesion_id: ficha ? ficha.sesion_id : "",
        transcurrido_ms: transcurrido(),
        marcas: ficha ? ficha.marcas.length : 0,
        pantalla_activa: bloqueo !== null,
        mime: ficha ? ficha.mime : "",
      };
    },

    /** Detiene, arma el archivo y lo verifica. Resuelve con { ficha, motivo, vacia }. */
    detener() {
      if (!activo && !terminando) return Promise.reject(new Error("NO_GRABANDO"));
      return terminar("usuario");
    },
  };
}

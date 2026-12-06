// dispositivo.js · Video local y recordatorios locales.
// Sin importaciones. Sin red. Nada sale del dispositivo: no hay función de subir ni de compartir.

export const NOMBRE_BD_VIDEOS = "autoterapia_videos";

const MIMES_VIDEO = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
const MAX_MARCAS = 200;
const MAX_NOTA = 120;
const MAX_RETRASO_MS = 2147000000;
const TIPOS_MARCA = ["pico", "pausa", "desconexion", "tramo"];

// ---------------------------------------------------------------------------
// Video: soporte y formato

export function soportaVideo(entorno) {
  const nav = entorno && "navigator" in entorno ? entorno.navigator : globalThis.navigator;
  const Ctor = entorno && "MediaRecorder" in entorno ? entorno.MediaRecorder : globalThis.MediaRecorder;
  return Boolean(
    nav && nav.mediaDevices && typeof nav.mediaDevices.getUserMedia === "function" && typeof Ctor === "function",
  );
}

export function elegirMime(MediaRecorderCtor = globalThis.MediaRecorder) {
  if (!MediaRecorderCtor || typeof MediaRecorderCtor.isTypeSupported !== "function") return "";
  for (const mime of MIMES_VIDEO) {
    try {
      if (MediaRecorderCtor.isTypeSupported(mime)) return mime;
    } catch (_) { /* se prueba el siguiente */ }
  }
  return "";
}

function copiarMarca(marca, t_ms) {
  const tipo = TIPOS_MARCA.includes(marca && marca.tipo) ? marca.tipo : "pausa";
  return {
    t_ms,
    tipo,
    fc: marca && Number.isFinite(marca.fc) ? marca.fc : null,
    nota: typeof (marca && marca.nota) === "string" ? marca.nota.slice(0, MAX_NOTA) : "",
  };
}

function detenerPistas(flujo) {
  if (!flujo || typeof flujo.getTracks !== "function") return;
  for (const pista of flujo.getTracks()) {
    try { pista.stop(); } catch (_) { /* nada */ }
  }
}

// ---------------------------------------------------------------------------
// Grabadora

export function crearGrabadora(opciones = {}) {
  const reloj = typeof opciones.reloj === "function" ? opciones.reloj : () => globalThis.performance.now();

  let flujo = null;
  let grabador = null;
  let trozos = [];
  let marcas = [];
  let inicio = 0;
  let mime = "";
  let enMarcha = false;

  function limpiar() {
    detenerPistas(flujo);
    flujo = null;
    grabador = null;
    trozos = [];
    enMarcha = false;
  }

  return {
    async iniciar(op = {}) {
      if (enMarcha) throw new Error("GRABACION_ACTIVA");
      const dispositivos = opciones.mediaDevices || (globalThis.navigator && globalThis.navigator.mediaDevices);
      const Ctor = opciones.MediaRecorderCtor || globalThis.MediaRecorder;
      if (!dispositivos || typeof dispositivos.getUserMedia !== "function" || typeof Ctor !== "function") {
        throw new Error("CAMARA_NO_DISPONIBLE");
      }
      let obtenido;
      try {
        obtenido = await dispositivos.getUserMedia({
          video: { facingMode: "user" },
          audio: op.audio === undefined ? true : Boolean(op.audio),
        });
      } catch (_) {
        throw new Error("CAMARA_NO_DISPONIBLE");
      }
      try {
        flujo = obtenido;
        if (op.vistaPrevia) {
          op.vistaPrevia.srcObject = flujo;
          op.vistaPrevia.muted = true;
          if (typeof op.vistaPrevia.play === "function") {
            try {
              const p = op.vistaPrevia.play();
              if (p && typeof p.catch === "function") p.catch(() => {});
            } catch (_) { /* la vista previa es opcional */ }
          }
        }
        mime = elegirMime(Ctor);
        trozos = [];
        marcas = [];
        grabador = mime ? new Ctor(flujo, { mimeType: mime }) : new Ctor(flujo);
        grabador.ondataavailable = (ev) => {
          if (ev && ev.data && ev.data.size > 0) trozos.push(ev.data);
        };
        grabador.start(1000);
        inicio = reloj();
        enMarcha = true;
      } catch (_) {
        limpiar();
        throw new Error("CAMARA_NO_DISPONIBLE");
      }
    },
    marcar(marca) {
      if (!enMarcha || marcas.length >= MAX_MARCAS) return;
      marcas.push(copiarMarca(marca, reloj() - inicio));
    },
    activa() {
      return enMarcha;
    },
    detener() {
      if (!enMarcha || !grabador) return Promise.reject(new Error("NO_GRABANDO"));
      const rec = grabador;
      const duracion_ms = reloj() - inicio;
      const marcasFinal = marcas.map((x) => ({ ...x }));
      const tipoFinal = rec.mimeType || mime;
      return new Promise((resolver, rechazar) => {
        let listo = false;
        const terminar = () => {
          if (listo) return;
          listo = true;
          const blob = new Blob(trozos, { type: tipoFinal });
          limpiar();
          resolver({ blob, mime: tipoFinal, duracion_ms, marcas: marcasFinal });
        };
        rec.onstop = terminar;
        rec.onerror = () => {
          if (listo) return;
          listo = true;
          limpiar();
          rechazar(new Error("GRABACION_FALLIDA"));
        };
        try {
          if (rec.state === "inactive") terminar();
          else rec.stop();
        } catch (_) {
          if (!listo) {
            listo = true;
            limpiar();
            rechazar(new Error("GRABACION_FALLIDA"));
          }
        }
      });
    },
    cancelar() {
      if (grabador) {
        grabador.ondataavailable = null;
        grabador.onstop = null;
        grabador.onerror = null;
        try {
          if (grabador.state !== "inactive") grabador.stop();
        } catch (_) { /* nada */ }
      }
      marcas = [];
      limpiar();
    },
  };
}

// ---------------------------------------------------------------------------
// Almacén de videos (IndexedDB propio, solo en este dispositivo)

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

function sinBlob(registro) {
  const { blob, ...ficha } = registro;
  return ficha;
}

const ID_VIDEO = /^v_[A-Za-z0-9_-]{1,64}$/;

export async function crearAlmacenVideos(opciones = {}) {
  const fabrica = opciones.indexedDB || globalThis.indexedDB;
  if (!fabrica || typeof fabrica.open !== "function") throw new Error("SIN_INDEXEDDB");
  const nombre = typeof opciones.nombre === "string" && opciones.nombre ? opciones.nombre : NOMBRE_BD_VIDEOS;

  const bd = await new Promise((resolver, rechazar) => {
    const apertura = fabrica.open(nombre, 1);
    apertura.onupgradeneeded = () => {
      const base = apertura.result;
      if (!base.objectStoreNames.contains("videos")) base.createObjectStore("videos", { keyPath: "id" });
    };
    apertura.onsuccess = () => resolver(apertura.result);
    apertura.onerror = () => rechazar(apertura.error || new Error("ALMACEN_FALLIDO"));
  });

  return {
    async guardar(entrada) {
      const e = entrada || {};
      if (typeof Blob === "undefined" || !(e.blob instanceof Blob) || typeof e.id !== "string" || !ID_VIDEO.test(e.id)) {
        throw new Error("VIDEO_INVALIDO");
      }
      const ficha = {
        id: e.id,
        sesion_id: typeof e.sesion_id === "string" ? e.sesion_id : "",
        creado: new Date().toISOString(),
        mime: typeof e.mime === "string" ? e.mime : "",
        duracion_ms: Number.isFinite(e.duracion_ms) ? e.duracion_ms : 0,
        bytes: e.blob.size,
        marcas: Array.isArray(e.marcas)
          ? e.marcas.slice(0, MAX_MARCAS).map((x) => copiarMarca(x, Number.isFinite(x && x.t_ms) ? x.t_ms : 0))
          : [],
      };
      try {
        const tx = bd.transaction("videos", "readwrite");
        const fin = terminarTransaccion(tx);
        tx.objectStore("videos").put({ ...ficha, blob: e.blob });
        await fin;
      } catch (err) {
        if (esFalloDeEspacio(err)) throw new Error("SIN_ESPACIO");
        throw err;
      }
      return ficha;
    },
    async listar() {
      const tx = bd.transaction("videos", "readonly");
      const todos = await pedir(tx.objectStore("videos").getAll());
      return todos.map(sinBlob).sort((a, b) => (a.creado < b.creado ? 1 : a.creado > b.creado ? -1 : 0));
    },
    async obtener(id) {
      const tx = bd.transaction("videos", "readonly");
      const registro = await pedir(tx.objectStore("videos").get(id));
      if (!registro) return null;
      return { meta: sinBlob(registro), blob: registro.blob };
    },
    async eliminar(id) {
      const tx = bd.transaction("videos", "readwrite");
      const fin = terminarTransaccion(tx);
      tx.objectStore("videos").delete(id);
      await fin;
    },
    cerrar() {
      try { bd.close(); } catch (_) { /* nada */ }
    },
  };
}

// ---------------------------------------------------------------------------
// Recordatorios

export function validarHora(hora) {
  return typeof hora === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(hora);
}

function aFecha(valor) {
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor;
  if (typeof valor === "string" && valor) {
    const f = new Date(valor);
    return Number.isNaN(f.getTime()) ? null : f;
  }
  return null;
}

/** Próximo momento (estrictamente posterior a `ahora`), en hora local. `null` si no aplica. */
export function calcularProximo(recordatorio, ahora) {
  const base = aFecha(ahora);
  if (!recordatorio || recordatorio.activo !== true || !validarHora(recordatorio.hora) || !base) return null;
  const [h, min] = recordatorio.hora.split(":").map(Number);
  const a = base.getFullYear();
  const m = base.getMonth();
  const d = base.getDate();
  const semanal = recordatorio.dia !== undefined && recordatorio.dia !== null;
  if (!semanal) {
    const hoy = new Date(a, m, d, h, min, 0, 0);
    return hoy > base ? hoy : new Date(a, m, d + 1, h, min, 0, 0);
  }
  const dia = recordatorio.dia;
  if (!Number.isInteger(dia) || dia < 0 || dia > 6) return null;
  const salto = (dia - base.getDay() + 7) % 7;
  const candidato = new Date(a, m, d + salto, h, min, 0, 0);
  return candidato > base ? candidato : new Date(a, m, d + salto + 7, h, min, 0, 0);
}

function recordatorioDe(config, tipo) {
  if (!config) return null;
  if (tipo === "diario") {
    const r = config.recordatorio_diario;
    return r ? { activo: r.activo === true, hora: r.hora } : null;
  }
  const r = config.recordatorio_semanal;
  // Sin día válido no hay revisión semanal (un día ausente la volvería diaria).
  return r ? { activo: r.activo === true, hora: r.hora, dia: r.dia === undefined || r.dia === null ? -1 : r.dia } : null;
}

/** Tipos activos con al menos una hora programada en el intervalo (ultimaApertura, ahora]. */
export function pendientesAlAbrir(config, ultimaApertura, ahora) {
  const ultima = aFecha(ultimaApertura);
  const fin = aFecha(ahora);
  if (!ultima || !fin) return [];
  const pendientes = [];
  for (const tipo of ["diario", "semanal"]) {
    const proximo = calcularProximo(recordatorioDe(config, tipo), ultima);
    if (proximo && proximo <= fin) pendientes.push(tipo);
  }
  return pendientes;
}

const TEXTOS_POR_DEFECTO = {
  diario: "Un minuto para la práctica de hoy.",
  semanal: "Hoy toca la revisión semanal.",
};
const TITULO_AVISO = "Registro de Autoterapia";

export function crearRecordatorios(opciones = {}) {
  const textos = { ...TEXTOS_POR_DEFECTO, ...(opciones.textos || {}) };
  const reloj = typeof opciones.reloj === "function" ? opciones.reloj : () => new Date();
  const programarFn = typeof opciones.programar === "function" ? opciones.programar : (fn, ms) => setTimeout(fn, ms);
  const cancelarFn = typeof opciones.cancelar === "function" ? opciones.cancelar : (id) => clearTimeout(id);

  const obtenerCtor = () => opciones.NotificationCtor || globalThis.Notification;
  const manijas = new Map();
  let generacion = 0;

  function permiso() {
    const Ctor = obtenerCtor();
    if (typeof Ctor !== "function") return "no-soportado";
    const valor = Ctor.permission;
    return valor === "granted" || valor === "denied" || valor === "default" ? valor : "default";
  }

  async function pedirPermiso() {
    const Ctor = obtenerCtor();
    if (typeof Ctor !== "function" || typeof Ctor.requestPermission !== "function") return permiso();
    try {
      const respuesta = await Ctor.requestPermission();
      return respuesta === "granted" || respuesta === "denied" ? respuesta : "default";
    } catch (_) {
      return permiso();
    }
  }

  function avisar(tipo) {
    if (permiso() !== "granted") return;
    const Ctor = obtenerCtor();
    const datos = { body: textos[tipo], tag: "autoterapia-" + tipo };
    try {
      new Ctor(TITULO_AVISO, datos);
    } catch (_) {
      // Algunos navegadores de teléfono solo permiten avisos desde el service worker.
      try {
        const sw = globalThis.navigator && globalThis.navigator.serviceWorker;
        if (sw && sw.ready) sw.ready.then((reg) => reg.showNotification(TITULO_AVISO, datos)).catch(() => {});
      } catch (_2) { /* sin aviso */ }
    }
  }

  function planificar(tipo, recordatorio, destino, miGeneracion) {
    const retraso = destino.getTime() - reloj().getTime();
    if (retraso > MAX_RETRASO_MS) {
      manijas.set(tipo, programarFn(() => {
        if (miGeneracion !== generacion) return;
        planificar(tipo, recordatorio, destino, miGeneracion);
      }, MAX_RETRASO_MS));
      return;
    }
    manijas.set(tipo, programarFn(() => {
      if (miGeneracion !== generacion) return;
      avisar(tipo);
      const ahora = reloj();
      const desde = ahora > destino ? ahora : destino;
      const siguiente = calcularProximo(recordatorio, desde);
      if (siguiente) planificar(tipo, recordatorio, siguiente, miGeneracion);
    }, Math.max(0, retraso)));
  }

  function cancelar() {
    generacion += 1;
    for (const manija of manijas.values()) {
      try { cancelarFn(manija); } catch (_) { /* nada */ }
    }
    manijas.clear();
  }

  function programar(config) {
    cancelar();
    const miGeneracion = generacion;
    for (const tipo of ["diario", "semanal"]) {
      const r = recordatorioDe(config, tipo);
      const destino = r ? calcularProximo(r, reloj()) : null;
      if (destino) planificar(tipo, r, destino, miGeneracion);
    }
  }

  return { permiso, pedirPermiso, programar, cancelar };
}

// polar.js · Lectura de pulso por Bluetooth (perfil estándar de frecuencia cardíaca).
// Sin importaciones. Sin red. Nada se guarda aquí: solo se lee y se calcula en memoria.
// El cálculo de RMSSD y el filtro de artefactos se reciben por parámetro (vienen de logica.js).
// Los datos del reloj son una variación personal, no un dato médico.

export const SERVICIO_FC = 0x180D;
export const CARACTERISTICA_FC = 0x2A37;

const MS_POR_UNIDAD_RR = 1000 / 1024;

/** `true` si el navegador ofrece Web Bluetooth. */
export function soportaBluetooth(nav = globalThis.navigator) {
  return Boolean(nav && nav.bluetooth && typeof nav.bluetooth.requestDevice === "function");
}

/**
 * Convierte la característica 0x2A37 en un objeto simple.
 * @param {DataView} vista
 * @returns {{ fc: number, rr_ms: number[], contacto: boolean | null, energia: number | null }}
 */
export function parsearMedicionFC(vista) {
  if (!vista || typeof vista.byteLength !== "number" || vista.byteLength < 2) {
    throw new Error("PAQUETE_INVALIDO");
  }
  const total = vista.byteLength;
  const banderas = vista.getUint8(0);
  const pulso16 = (banderas & 0x01) !== 0;
  const bitsContacto = (banderas >> 1) & 0x03;
  const hayEnergia = (banderas & 0x08) !== 0;
  const hayIntervalos = (banderas & 0x10) !== 0;

  let pos = 1;
  let fc;
  if (pulso16) {
    if (total < pos + 2) throw new Error("PAQUETE_INVALIDO");
    fc = vista.getUint16(pos, true);
    pos += 2;
  } else {
    fc = vista.getUint8(pos);
    pos += 1;
  }

  let contacto = null;
  if (bitsContacto === 0x03) contacto = true;
  else if (bitsContacto === 0x02) contacto = false;

  let energia = null;
  if (hayEnergia) {
    if (total < pos + 2) throw new Error("PAQUETE_INVALIDO");
    energia = vista.getUint16(pos, true);
    pos += 2;
  }

  const rr_ms = [];
  if (hayIntervalos) {
    // Pares de 2 bytes hasta el final; un byte suelto al final se ignora.
    while (pos + 2 <= total) {
      rr_ms.push(vista.getUint16(pos, true) * MS_POR_UNIDAD_RR);
      pos += 2;
    }
  }
  return { fc, rr_ms, contacto, energia };
}

// ---------------------------------------------------------------------------
// Utilidades internas

function crearEmisor() {
  const oyentes = new Set();
  return {
    suscribir(cb) {
      if (typeof cb !== "function") return () => {};
      oyentes.add(cb);
      return () => { oyentes.delete(cb); };
    },
    emitir(...args) {
      for (const cb of [...oyentes]) {
        try { cb(...args); } catch (_) { /* un oyente roto no detiene la lectura */ }
      }
    },
  };
}

function relojPorDefecto() {
  return globalThis.performance.now();
}

function aMuestra(paquete, t_ms) {
  const lectura = parsearMedicionFC(paquete);
  return { t_ms, fc: lectura.fc, rr_ms: lectura.rr_ms, contacto: lectura.contacto };
}

function textoDeError(err) {
  const nombre = err && err.name;
  if (nombre === "NotFoundError") return "No se eligió ningún dispositivo.";
  if (nombre === "SecurityError" || nombre === "NotAllowedError") return "Falta el permiso de Bluetooth.";
  if (nombre === "NetworkError") return "Se perdió la conexión con el reloj.";
  return "No se pudo conectar con el reloj.";
}

// ---------------------------------------------------------------------------
// Fuente Polar (Web Bluetooth)

export function crearFuentePolar(opciones = {}) {
  const reloj = typeof opciones.reloj === "function" ? opciones.reloj : relojPorDefecto;
  const muestras = crearEmisor();
  const estados = crearEmisor();

  let actual = "desconectado";
  let dispositivo = null;
  let caracteristica = null;
  let inicio = 0;
  let enCurso = null;

  function cambiarEstado(estado, detalle) {
    actual = estado;
    estados.emitir(estado, detalle);
  }

  function alAviso(evento) {
    const vista = (evento && evento.target && evento.target.value) || (caracteristica && caracteristica.value);
    let muestra;
    try {
      muestra = aMuestra(vista, reloj() - inicio);
    } catch (_) {
      return; // paquete inválido: se descarta y la lectura sigue
    }
    muestras.emitir(muestra);
  }

  function alCortarse() {
    soltar();
    cambiarEstado("desconectado");
  }

  function soltar() {
    if (caracteristica) {
      try { caracteristica.removeEventListener("characteristicvaluechanged", alAviso); } catch (_) { /* nada */ }
    }
    if (dispositivo) {
      try { dispositivo.removeEventListener("gattserverdisconnected", alCortarse); } catch (_) { /* nada */ }
    }
  }

  async function conectarInterno() {
    const bluetooth = opciones.bluetooth || (globalThis.navigator && globalThis.navigator.bluetooth);
    if (!bluetooth || typeof bluetooth.requestDevice !== "function") {
      throw Object.assign(new Error("SIN_BLUETOOTH"), { name: "NotSupportedError" });
    }
    dispositivo = await bluetooth.requestDevice({ filters: [{ services: [SERVICIO_FC] }] });
    dispositivo.addEventListener("gattserverdisconnected", alCortarse);
    const servidor = await dispositivo.gatt.connect();
    const servicio = await servidor.getPrimaryService(SERVICIO_FC);
    caracteristica = await servicio.getCharacteristic(CARACTERISTICA_FC);
    caracteristica.addEventListener("characteristicvaluechanged", alAviso);
    inicio = reloj();
    await caracteristica.startNotifications();
  }

  return {
    tipo: "polar",
    async conectar() {
      if (actual === "conectado") return;
      if (enCurso) return enCurso;
      cambiarEstado("conectando");
      enCurso = (async () => {
        try {
          await conectarInterno();
          cambiarEstado("conectado");
        } catch (err) {
          soltar();
          cambiarEstado("error", textoDeError(err));
          throw err;
        } finally {
          enCurso = null;
        }
      })();
      return enCurso;
    },
    async desconectar() {
      soltar();
      if (caracteristica) {
        try { await caracteristica.stopNotifications(); } catch (_) { /* ya estaba detenida */ }
      }
      if (dispositivo && dispositivo.gatt && dispositivo.gatt.connected) {
        try { dispositivo.gatt.disconnect(); } catch (_) { /* nada */ }
      }
      caracteristica = null;
      dispositivo = null;
      if (actual !== "desconectado") cambiarEstado("desconectado");
    },
    alMuestra: muestras.suscribir,
    alEstado: estados.suscribir,
  };
}

// ---------------------------------------------------------------------------
// Fuente simulada (paquetes en bytes con su tiempo)

export function crearFuenteSimulada(paquetes, opciones = {}) {
  const tiempoReal = opciones.tiempoReal === true;
  const velocidad = Number.isFinite(opciones.velocidad) && opciones.velocidad > 0 ? opciones.velocidad : 1;
  const temporizador = typeof opciones.temporizador === "function" ? opciones.temporizador : (fn, ms) => setTimeout(fn, ms);
  const anular = typeof opciones.cancelar === "function" ? opciones.cancelar : (id) => clearTimeout(id);
  const lista = Array.isArray(paquetes) ? paquetes : [];
  const muestras = crearEmisor();
  const estados = crearEmisor();

  let actual = "desconectado";
  let pendientes = [];

  function cambiarEstado(estado, detalle) {
    actual = estado;
    estados.emitir(estado, detalle);
  }

  function entregar(paquete) {
    let muestra;
    try {
      const bytes = paquete.bytes instanceof Uint8Array ? paquete.bytes : Uint8Array.from(paquete.bytes);
      const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      muestra = aMuestra(vista, paquete.t_ms);
    } catch (_) {
      return;
    }
    muestras.emitir(muestra);
  }

  function terminar() {
    pendientes = [];
    if (actual !== "desconectado") cambiarEstado("desconectado");
  }

  return {
    tipo: "simulada",
    async conectar() {
      cambiarEstado("conectando");
      cambiarEstado("conectado");
      if (!tiempoReal) {
        for (const paquete of lista) entregar(paquete);
        terminar();
        return;
      }
      lista.forEach((paquete) => {
        pendientes.push(temporizador(() => entregar(paquete), paquete.t_ms / velocidad));
      });
      const ultimo = lista.length ? lista[lista.length - 1].t_ms : 0;
      pendientes.push(temporizador(terminar, ultimo / velocidad));
    },
    async desconectar() {
      for (const id of pendientes) {
        try { anular(id); } catch (_) { /* nada */ }
      }
      terminar();
    },
    alMuestra: muestras.suscribir,
    alEstado: estados.suscribir,
  };
}

// ---------------------------------------------------------------------------
// Monitor de pulso: ventana de RMSSD, tramos, picos y comparabilidad

export function crearMonitorPulso(opciones) {
  const rmssd = opciones && opciones.rmssd;
  const filtrarRR = opciones && opciones.filtrarRR;
  if (typeof rmssd !== "function" || typeof filtrarRR !== "function") {
    throw new Error("MONITOR_SIN_FUNCIONES");
  }
  const ventana_ms = (Number.isFinite(opciones.ventana_s) && opciones.ventana_s > 0 ? opciones.ventana_s : 60) * 1000;
  const umbral = Number.isFinite(opciones.umbral_pico_lpm) && opciones.umbral_pico_lpm > 0 ? opciones.umbral_pico_lpm : 20;

  let muestras;      // { t_ms, fc, tramo: number (índice) | -1 }
  let intervalos;    // { t_ms, rr, tramo }
  let tramos;        // { etiqueta, t_ini, t_fin }
  let listaMarcas;
  let ultimoValido;
  let rechazosSeguidos = 0;
  let descartados;
  let fcActual;
  let tUltimo;
  let armado;

  function reiniciar() {
    muestras = [];
    intervalos = [];
    tramos = [];
    listaMarcas = [];
    ultimoValido = null;
    rechazosSeguidos = 0;
    descartados = 0;
    fcActual = null;
    tUltimo = 0;
    armado = true;
  }
  reiniciar();

  function tramoAbierto() {
    const i = tramos.length - 1;
    return i >= 0 && tramos[i].t_fin === null ? i : -1;
  }

  function ultimoTramo(etiqueta) {
    for (let i = tramos.length - 1; i >= 0; i--) if (tramos[i].etiqueta === etiqueta) return i;
    return -1;
  }

  function fcBasal() {
    for (let i = tramos.length - 1; i >= 0; i--) {
      if (tramos[i].etiqueta === "basal" && tramos[i].t_fin !== null) {
        const r = resumir(i);
        if (r.fc_media !== null) return r.fc_media;
      }
    }
    return null;
  }

  function resumir(indice) {
    const t = tramos[indice];
    const delTramo = muestras.filter((m) => m.tramo === indice);
    const rr = intervalos.filter((x) => x.tramo === indice).map((x) => x.rr);
    const fc_media = delTramo.length ? delTramo.reduce((s, m) => s + m.fc, 0) / delTramo.length : null;
    const fin = t.t_fin !== null ? t.t_fin : Math.max(tUltimo, t.t_ini);
    return {
      fc_media,
      rmssd: rr.length >= 2 ? rmssd(rr) : null,
      n_rr: rr.length,
      duracion_ms: Math.max(0, fin - t.t_ini),
    };
  }

  function evaluarPico(m, indiceTramo) {
    if (indiceTramo < 0 || tramos[indiceTramo].etiqueta !== "trabajo") return;
    const base = fcBasal();
    if (base === null || !Number.isFinite(m.fc)) return;
    if (armado) {
      if (m.fc >= base + umbral) {
        listaMarcas.push({ t_ms: m.t_ms, tipo: "pico", fc: m.fc, nota: "" });
        armado = false;
      }
    } else if (m.fc < base + umbral / 2) {
      armado = true;
    }
  }

  return {
    alimentar(m) {
      if (!m || !Number.isFinite(m.t_ms)) return;
      const indiceTramo = tramoAbierto();
      tUltimo = Math.max(tUltimo, m.t_ms);

      // Intervalos: el último válido anterior más los nuevos pasan por el filtro.
      const nuevos = Array.isArray(m.rr_ms) ? m.rr_ms.filter((v) => Number.isFinite(v)) : [];
      if (nuevos.length) {
        const cola = ultimoValido === null ? nuevos : [ultimoValido, ...nuevos];
        const resultado = filtrarRR(cola, { rechazos_previos: rechazosSeguidos }) || { validos: [] };
        rechazosSeguidos = Number.isFinite(resultado.rechazos) ? resultado.rechazos : 0;
        let validos = Array.isArray(resultado.validos) ? resultado.validos : [];
        if (ultimoValido !== null && validos.length && validos[0] === ultimoValido) validos = validos.slice(1);
        descartados += Math.max(0, nuevos.length - validos.length);
        for (const rr of validos) intervalos.push({ t_ms: m.t_ms, rr, tramo: indiceTramo });
        if (validos.length) ultimoValido = validos[validos.length - 1];
      }

      if (Number.isFinite(m.fc)) {
        fcActual = m.fc;
        muestras.push({ t_ms: m.t_ms, fc: m.fc, tramo: indiceTramo });
        evaluarPico(m, indiceTramo);
      }
    },
    abrirTramo(etiqueta, t_ms) {
      const i = tramoAbierto();
      if (i >= 0) tramos[i].t_fin = t_ms;
      ultimoValido = null; rechazosSeguidos = 0;
      tramos.push({ etiqueta, t_ini: t_ms, t_fin: null });
      if (etiqueta === "trabajo") armado = true;
      listaMarcas.push({ t_ms, tipo: "tramo", fc: null, nota: etiqueta });
    },
    cerrarTramo(t_ms) {
      const i = tramoAbierto();
      if (i >= 0) tramos[i].t_fin = t_ms;
    },
    registrarDesconexion(t_ms) {
      ultimoValido = null; rechazosSeguidos = 0;
      listaMarcas.push({ t_ms, tipo: "desconexion", fc: null, nota: "" });
    },
    estado() {
      const limite = tUltimo - ventana_ms;
      const enVentana = intervalos.filter((x) => x.t_ms > limite).map((x) => x.rr);
      const i = tramoAbierto();
      return {
        fc_actual: fcActual,
        rmssd_ventana: enVentana.length >= 2 ? rmssd(enVentana) : null,
        n_rr: intervalos.length,
        descartados,
        tramo: i >= 0 ? tramos[i].etiqueta : null,
      };
    },
    resumenTramo(etiqueta) {
      const i = ultimoTramo(etiqueta);
      return i < 0 ? null : resumir(i);
    },
    picoMaximo() {
      let mejor = null;
      for (const m of muestras) {
        if (m.tramo < 0 || tramos[m.tramo].etiqueta !== "trabajo") continue;
        if (mejor === null || m.fc > mejor.fc) mejor = { t_ms: m.t_ms, fc: m.fc };
      }
      return mejor;
    },
    marcas() {
      return listaMarcas.map((x) => ({ ...x }));
    },
    comparable() {
      const ib = ultimoTramo("basal");
      const ic = ultimoTramo("cierre");
      if (ib < 0 || ic < 0) return false;
      const a = resumir(ib);
      const b = resumir(ic);
      if (a.n_rr < 30 || b.n_rr < 30) return false;
      const mayor = Math.max(a.duracion_ms, b.duracion_ms);
      if (!(mayor > 0)) return false;
      return Math.abs(a.duracion_ms - b.duracion_ms) / mayor < 0.2;
    },
    reiniciar,
  };
}

// ---------------------------------------------------------------------------
// Marcapasos de respiración lenta (sin temporizadores: la pantalla lo consulta al pintar)

export function crearMarcapasos(opciones = {}) {
  const r = opciones.respiraciones_por_minuto;
  const porMinuto = Number.isFinite(r) && r >= 4 && r <= 10 ? r : 6;
  const reloj = typeof opciones.reloj === "function" ? opciones.reloj : relojPorDefecto;
  const periodo_ms = 60000 / porMinuto;
  const mitad = periodo_ms / 2;

  let inicio = null;
  let activo = false;

  return {
    periodo_ms,
    iniciar() {
      inicio = reloj();
      activo = true;
    },
    detener() {
      activo = false;
    },
    activo() {
      return activo;
    },
    fase(t) {
      if (inicio === null) return { fase: "inhalar", progreso: 0, ciclo: 0 };
      const ahora = Number.isFinite(t) ? t : reloj();
      const pasado = Math.max(0, ahora - inicio);
      const ciclo = Math.floor(pasado / periodo_ms);
      const dentro = pasado - ciclo * periodo_ms;
      if (dentro < mitad) return { fase: "inhalar", progreso: dentro / mitad, ciclo };
      return { fase: "exhalar", progreso: (dentro - mitad) / mitad, ciclo };
    },
  };
}

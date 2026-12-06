// Trazas sintéticas de pulso para ensayar la lectura de la banda sin una banda real.
// Todo es de prueba: ninguna traza imita arritmias ni eventos clínicos (BUILD_SPEC 10.1).
// Sin importaciones. Importar este archivo no toca el navegador.

export const ESCENARIOS = Object.freeze([
  "reposo_estable",
  "respiracion_lenta",
  "cambio_posicion",
  "activacion_cede",
  "activacion_no_cede",
  "cierre_bajo_basal",
  "latidos_anomalos",
  "desconexion",
  "paquetes_variados",
]);

// Tramos fijos: basal y cierre de 60 s cada uno. Total simulado: 9 minutos (máximo permitido: 10).
const DURACION_MS = 540000;
const TRAMOS = Object.freeze([
  Object.freeze({ etiqueta: "basal", desde_ms: 0, hasta_ms: 60000 }),
  Object.freeze({ etiqueta: "arbol", desde_ms: 60000, hasta_ms: 120000 }),
  Object.freeze({ etiqueta: "trabajo", desde_ms: 120000, hasta_ms: 480000 }),
  Object.freeze({ etiqueta: "cierre", desde_ms: 480000, hasta_ms: 540000 }),
]);

// Variación latido a latido (fracción del intervalo). Más amplitud = más RMSSD.
const AMP_BASAL = 0.045;
const AMP_TRABAJO = 0.04;
const AMP_CIERRE_ALTA = 0.07;
const AMP_CIERRE_BAJA = 0.02;

// Lo que cada escenario debe producir con umbral_pico_lpm = 20 (tabla de 10.1).
// `anomalos` no va aquí: se cuenta sobre los datos generados.
const ESPERADO = Object.freeze({
  reposo_estable: { picos: 0, cierre_bajo_basal: false, sugerir_parar: false },
  respiracion_lenta: { picos: 0, cierre_bajo_basal: false, sugerir_parar: false },
  cambio_posicion: { picos: 1, cierre_bajo_basal: false, sugerir_parar: false },
  activacion_cede: { picos: 1, cierre_bajo_basal: false, sugerir_parar: false },
  activacion_no_cede: { picos: 1, cierre_bajo_basal: true, sugerir_parar: true },
  cierre_bajo_basal: { picos: 0, cierre_bajo_basal: true, sugerir_parar: false },
  latidos_anomalos: { picos: 0, cierre_bajo_basal: false, sugerir_parar: false },
  desconexion: { picos: 0, cierre_bajo_basal: false, sugerir_parar: false },
  paquetes_variados: { picos: 0, cierre_bajo_basal: false, sugerir_parar: false },
});

// Latidos imposibles (menores de 300 ms o mayores de 2000 ms), no ritmos patológicos.
const ANOMALOS = Object.freeze([
  Object.freeze({ t: 150000, valor_ms: 250 }),
  Object.freeze({ t: 200000, valor_ms: 2300 }),
  Object.freeze({ t: 260000, valor_ms: 280 }),
  Object.freeze({ t: 330000, valor_ms: 2100 }),
]);

const HUECO = Object.freeze({ desde_ms: 300000, hasta_ms: 325000 });

// mulberry32: valores en [0, 1).
export function crearAzar(semilla) {
  if (typeof semilla !== "number" || !Number.isFinite(semilla)) {
    throw new Error("SEMILLA_INVALIDA");
  }
  let a = Math.trunc(semilla) >>> 0;
  return function azar() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Formato de 8.2, pequeño extremo. Intervalos en unidades de 1/1024 s.
export function empaquetar(fc, rr_ms, opciones) {
  const intervalos = Array.isArray(rr_ms) ? rr_ms : [];
  const pulso = Math.round(Number(fc));
  if (!Number.isFinite(pulso) || pulso < 0 || pulso > 65535) {
    throw new RangeError("PULSO_FUERA_DE_RANGO");
  }
  const usa16 = Boolean(opciones && opciones.fc16) || pulso > 255;
  const hay = intervalos.length > 0;
  const bytes = [(usa16 ? 0x01 : 0x00) | (hay ? 0x10 : 0x00)];
  bytes.push(pulso & 0xff);
  if (usa16) bytes.push((pulso >> 8) & 0xff);
  for (const ms of intervalos) {
    const valor = Math.round((Number(ms) * 1024) / 1000);
    if (!Number.isFinite(valor) || valor < 0 || valor > 65535) {
      throw new RangeError("INTERVALO_FUERA_DE_RANGO");
    }
    bytes.push(valor & 0xff, (valor >> 8) & 0xff);
  }
  return Uint8Array.from(bytes);
}

// Intervalos de un paquete ya armado (para reconstruir la serie exacta).
function intervalosDe(bytes) {
  const banderas = bytes[0];
  const usa16 = (banderas & 0x01) !== 0;
  const hay = (banderas & 0x10) !== 0;
  if (!hay) return [];
  const salida = [];
  for (let i = usa16 ? 3 : 2; i + 1 < bytes.length; i += 2) {
    salida.push(((bytes[i] | (bytes[i + 1] << 8)) * 1000) / 1024);
  }
  return salida;
}

function cuantizar(ms) {
  return (Math.round((ms * 1024) / 1000) * 1000) / 1024;
}

function trapecio(t, t0, subida, meseta, bajada, alto) {
  if (t <= t0) return 0;
  if (t < t0 + subida) return (alto * (t - t0)) / subida;
  if (t < t0 + subida + meseta) return alto;
  if (t < t0 + subida + meseta + bajada) {
    return (alto * (t0 + subida + meseta + bajada - t)) / bajada;
  }
  return 0;
}

// Cada escenario: desviación del pulso (lpm) en el tiempo, respiración, y amplitud del cierre.
function perfilDe(escenario) {
  const plano = () => 0;
  switch (escenario) {
    case "respiracion_lenta":
      return { desvio: plano, respira: true, cierre: AMP_CIERRE_ALTA };
    case "cambio_posicion":
      // Una subida breve y regreso inmediato (movimiento, no emoción).
      return { desvio: (t) => trapecio(t, 240000, 12000, 8000, 12000, 32), cierre: AMP_CIERRE_ALTA };
    case "activacion_cede":
      return { desvio: (t) => trapecio(t, 180000, 40000, 30000, 60000, 32), cierre: AMP_CIERRE_ALTA };
    case "activacion_no_cede":
      // Sube, se queda arriba hasta el final del trabajo y casi no baja en el cierre.
      return {
        desvio: (t) => {
          if (t <= 200000) return 0;
          if (t < 240000) return (34 * (t - 200000)) / 40000;
          if (t < 480000) return 34;
          return 34 - (10 * (t - 480000)) / 60000;
        },
        cierre: AMP_CIERRE_BAJA,
      };
    case "cierre_bajo_basal":
      return { desvio: plano, cierre: AMP_CIERRE_BAJA };
    case "latidos_anomalos":
      return { desvio: plano, anomalos: true, cierre: AMP_CIERRE_ALTA };
    case "desconexion":
      return { desvio: plano, hueco: true, cierre: AMP_CIERRE_ALTA };
    case "paquetes_variados":
      return { desvio: plano, variados: true, cierre: AMP_CIERRE_ALTA };
    default:
      return { desvio: plano, cierre: AMP_CIERRE_ALTA };
  }
}

const PATRON_VARIADO = Object.freeze([1, 0, 0, 3, 1, 0, 2, 3]);

export function generarTraza(opciones) {
  const escenario = opciones && opciones.escenario;
  if (!ESCENARIOS.includes(escenario)) throw new Error("ESCENARIO_DESCONOCIDO");
  const semilla = opciones.semilla;
  const azar = crearAzar(semilla);
  const perfil = perfilDe(escenario);

  // Pulso de reposo propio de cada semilla: 66 a 73 lpm.
  const base = 66 + Math.floor(azar() * 8);

  const objetivo = (t) => {
    let lpm = base + perfil.desvio(t);
    if (perfil.respira && t >= 60000 && t < 480000) {
      lpm += 4 * Math.sin((2 * Math.PI * t) / 10000);
    }
    return lpm;
  };
  const amplitud = (t) => {
    if (t < 60000) return AMP_BASAL;
    if (t < 480000) return AMP_TRABAJO;
    return perfil.cierre;
  };

  // Latidos: cada uno termina en `fin`. Los anómalos reemplazan al latido que empieza después de su hora.
  const latidos = [];
  const anomalosPendientes = perfil.anomalos ? ANOMALOS.slice() : [];
  let t = 0;
  for (;;) {
    let rr;
    if (anomalosPendientes.length > 0 && t >= anomalosPendientes[0].t) {
      rr = cuantizar(anomalosPendientes.shift().valor_ms);
    } else {
      const medio = 60000 / objetivo(t);
      rr = cuantizar(medio + (azar() * 2 - 1) * amplitud(t) * medio);
    }
    const fin = t + rr;
    if (fin >= DURACION_MS) break;
    latidos.push({ fin, rr });
    t = fin;
  }

  const enHueco = (ms) => perfil.hueco === true && ms >= HUECO.desde_ms && ms < HUECO.hasta_ms;

  // Un paquete por segundo. Cada paquete trae los latidos que terminaron en el segundo anterior.
  const paquetes = [];
  const pendientes = [];
  let siguiente = 0;
  for (let k = 0; k * 1000 < DURACION_MS; k++) {
    const tk = k * 1000;
    while (siguiente < latidos.length && latidos[siguiente].fin <= tk) {
      if (!enHueco(latidos[siguiente].fin) && !enHueco(tk)) pendientes.push(latidos[siguiente].rr);
      siguiente++;
    }
    if (enHueco(tk)) {
      pendientes.length = 0;
      continue;
    }
    const fc = Math.round(objetivo(tk) + (azar() * 2 - 1) * 1.5);
    let tomar = pendientes.length;
    if (perfil.variados) {
      const pedido = PATRON_VARIADO[k % PATRON_VARIADO.length];
      tomar = pendientes.length >= pedido ? pedido : 0;
      if (pendientes.length > 5) tomar = 3;
    }
    const intervalos = pendientes.splice(0, tomar);
    const fc16 = perfil.variados === true && k % 50 === 7;
    paquetes.push({ t_ms: tk, bytes: empaquetar(fc, intervalos, { fc16 }) });
  }

  // La serie es exactamente lo que viaja en los paquetes: ni más ni menos.
  const rr_ms = [];
  for (const p of paquetes) {
    for (const v of intervalosDe(p.bytes)) rr_ms.push(v);
  }

  const anomalos = rr_ms.filter((v) => v < 300 || v > 2000).length;
  const tabla = ESPERADO[escenario];

  return {
    simulado: true,
    semilla,
    escenario,
    rr_ms,
    tramos: TRAMOS.map((x) => ({ etiqueta: x.etiqueta, desde_ms: x.desde_ms, hasta_ms: x.hasta_ms })),
    paquetes,
    desconexiones: perfil.hueco === true ? [{ desde_ms: HUECO.desde_ms, hasta_ms: HUECO.hasta_ms }] : [],
    esperado: {
      picos: tabla.picos,
      anomalos,
      cierre_bajo_basal: tabla.cierre_bajo_basal,
      sugerir_parar: tabla.sugerir_parar,
    },
  };
}

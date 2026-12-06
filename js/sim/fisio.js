// Generador fisiológico de intervalos RR sintéticos (modelo "fisio-1"), BORRADOR sin validar por el psicólogo.
// Complementa a trazas.js sin tocarlo: esas trazas siguen siendo las de las pruebas con resultado conocido.
// Todo es señal de prueba. Nada aquí imita arritmias ni eventos clínicos, y ninguna cifra es normal ni meta.
// Sin importaciones, sin red, sin DOM. Importar este archivo no hace nada. Misma semilla, misma traza.
//
// Método (diseño propio, no copia código de terceros): la serie es la suma de
//   1. pulso medio con tendencia lenta y picos de activación,
//   2. arritmia sinusal respiratoria: banda angosta a la frecuencia de respiración (fase integrada, así
//      la frecuencia puede cambiar de un tramo a otro),
//   3. onda lenta en la banda de baja frecuencia (centro 0,1 Hz),
//   4. deriva muy lenta,
//   5. ruido blanco pequeño latido a latido.
// La variación se reparte por espectro como en el modelo publicado de ECG sintético (IEEE Trans. Biomed. Eng.,
// 2003, 50(3), 289-294; programa ECGSYN en PhysioNet): desviación total fija y razón entre baja y alta frecuencia.
// Después se simula lo que ve un detector: latidos no detectados (intervalo doble o triple), latidos de más
// (intervalo corto), ráfagas de movimiento y pérdida de contacto.
//
// PARÁMETROS Y FUENTE (ver también PARAMETROS_DOC, que es la misma tabla en datos):
//   fc_media            66 a 73 lpm por sorteo (mismo criterio que trazas.js); decisión de diseño.
//   sdnn_ms             35. Decisión de diseño; rango de reposo corto por verificar contra el resumen de métricas de VFC
//                       (Front. Public Health, 2017, 5, 258; marca B del análisis: no se leyó el texto completo).
//   razon_lf_hf         0,5. Valor por defecto del modelo de ECG sintético mencionado; por verificar (se recuerda, no se releyó).
//   resp_por_min        12 por defecto; configurable de 6 a 15. Con 6 por minuto la frecuencia cae en 0,1 Hz.
//   centro baja frec.   0,1 Hz. Banda de baja frecuencia 0,04 a 0,15 Hz y de alta 0,15 a 0,40 Hz: descritas en el
//                       resumen de métricas de VFC citado (marca B).
//   ganancia_rsa_lenta  1,6 de amplitud a 0,1 Hz, 1 desde 0,25 Hz, lineal en medio. Expresa que la amplitud crece con
//                       la respiración lenta y la resonancia cerca de 0,1 Hz (Front. Psychol., 2014, 5, 756; marca B).
//                       El valor 1,6 es de diseño: por verificar.
//   ancho banda resp.   0,006 Hz (desviación). Decisión de diseño: por verificar contra datos abiertos.
//   ancho banda lenta   0,012 Hz. Decisión de diseño: por verificar.
//   ruido_ms            3 ms (ruido latido a latido). Decisión de diseño: por verificar.
//   tendencia_lpm_min   -0,5 lpm por minuto. Decisión de diseño: por verificar.
//   tasas de artefacto  0,2 % de latidos perdidos y 0,2 % de latidos de más, solo en los tramos «arbol» y «trabajo»
//                       (sentado y quieto en basal y cierre). Orden de magnitud: la banda de pecho estudiada detectó
//                       bien 99,6 % de los intervalos (Eur. J. Appl. Physiol., 2019, 119(7), 1525-1532; marca B).
//   activación          sube hasta 32 a 34 lpm sobre el basal y baja la variación hasta la mitad; la recuperación es
//                       exponencial (constante de 10 a 22 s), no en rampa recta. Forma de diseño: por verificar.
//   cierre              RMSSD del cierre = 1,3 veces el del basal (recupera) o 0,5 veces (queda bajo). Se calibra la
//                       ganancia por semilla, en hasta 6 pasos, para cumplir lo esperado de cada escenario. Diseño: por verificar.
//   pulso del aparato   media de los últimos 8 intervalos verdaderos. Con menos, la arritmia respiratoria se cuela al
//                       pulso y aparecen picos falsos. Por verificar contra la banda real.
// Validación: estos criterios son internos (nivel 1 del análisis). No se contrastó con datos abiertos ni con
// grabaciones propias (niveles 2 y 3); eso queda por hacer.

export const MODELO = "fisio-1";
export const ROTULO = "Señal de prueba";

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

export const PARAMETROS_DOC = Object.freeze({
  fc_media: { defecto: "66 a 73 por sorteo", fuente: "diseño" },
  sdnn_ms: { defecto: 35, fuente: "diseño; por verificar" },
  razon_lf_hf: { defecto: 0.5, fuente: "modelo de ECG sintético publicado; por verificar" },
  resp_por_min: { defecto: 12, rango: [6, 15], fuente: "diseño" },
  amp_rsa_ms: { defecto: "derivado de sdnn_ms y razon_lf_hf", fuente: "diseño" },
  ruido_ms: { defecto: 3, fuente: "diseño; por verificar" },
  tendencia_lpm_min: { defecto: -0.5, fuente: "diseño; por verificar" },
  artefactos: { defecto: true, fuente: "orden de magnitud de un estudio de banda de pecho; por verificar" },
});

const DURACION_MS = 540000;
const TRAMOS = Object.freeze([
  Object.freeze({ etiqueta: "basal", desde_ms: 0, hasta_ms: 60000 }),
  Object.freeze({ etiqueta: "arbol", desde_ms: 60000, hasta_ms: 120000 }),
  Object.freeze({ etiqueta: "trabajo", desde_ms: 120000, hasta_ms: 480000 }),
  Object.freeze({ etiqueta: "cierre", desde_ms: 480000, hasta_ms: 540000 }),
]);
const HUECO = Object.freeze({ desde_ms: 300000, hasta_ms: 325000 });

// Misma tabla que trazas.js (BUILD_SPEC 10.1) con umbral_pico_lpm = 20.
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

const PATRON_VARIADO = Object.freeze([1, 0, 0, 3, 1, 0, 2, 3]);
// RMSSD del cierre sobre el RMSSD del basal que se busca en cada escenario. El generador calibra la ganancia del
// cierre por semilla para lograrlo, porque un tramo de 60 s tiene demasiada dispersión para dejarlo al azar.
const RATIO_CIERRE_ALTO = 1.3;
const RATIO_CIERRE_BAJO = 0.5;
const ANCHO_RESP_HZ = 0.006;
const ANCHO_LENTA_HZ = 0.012;
const CENTRO_LENTA_HZ = 0.1;
const FRACCION_DERIVA = 0.05;

// ---------------------------------------------------------------- utilidades

// mulberry32: valores en [0, 1). Misma función que trazas.js, copiada para no importar nada.
function crearAzar(semilla) {
  let a = Math.trunc(semilla) >>> 0;
  return function azar() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(azar) {
  let u = azar();
  if (u < 1e-12) u = 1e-12;
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * azar());
}

const TAU = 2 * Math.PI;
const acotar = (x, a, b) => (x < a ? a : x > b ? b : x);
function suave(x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return x * x * (3 - 2 * x);
}

// Formato de 8.2, pequeño extremo, intervalos en 1/1024 s. Misma salida que trazas.js (la prueba lo comprueba).
function empaquetar(fc, rr_ms, fc16) {
  const pulso = Math.round(Number(fc));
  if (!Number.isFinite(pulso) || pulso < 0 || pulso > 65535) throw new RangeError("PULSO_FUERA_DE_RANGO");
  const usa16 = Boolean(fc16) || pulso > 255;
  const bytes = [(usa16 ? 0x01 : 0x00) | (rr_ms.length > 0 ? 0x10 : 0x00), pulso & 0xff];
  if (usa16) bytes.push((pulso >> 8) & 0xff);
  for (const ms of rr_ms) {
    const valor = Math.round((Number(ms) * 1024) / 1000);
    if (!Number.isFinite(valor) || valor < 0 || valor > 65535) throw new RangeError("INTERVALO_FUERA_DE_RANGO");
    bytes.push(valor & 0xff, (valor >> 8) & 0xff);
  }
  return Uint8Array.from(bytes);
}

function intervalosDe(bytes) {
  const usa16 = (bytes[0] & 0x01) !== 0;
  if ((bytes[0] & 0x10) === 0) return [];
  const salida = [];
  for (let i = usa16 ? 3 : 2; i + 1 < bytes.length; i += 2) salida.push(((bytes[i] | (bytes[i + 1] << 8)) * 1000) / 1024);
  return salida;
}

// ---------------------------------------------------------------- estadísticos y espectro (también para las pruebas)

/** Espectro de Lomb-Scargle de una serie de intervalos (tacograma sin remuestrear). Frecuencias en Hz. */
export function espectro(rr_ms, opciones) {
  const o = opciones && typeof opciones === "object" ? opciones : {};
  const fMin = typeof o.f_min === "number" ? o.f_min : 0.04;
  const fMax = typeof o.f_max === "number" ? o.f_max : 0.5;
  const paso = typeof o.paso_hz === "number" && o.paso_hz > 0 ? o.paso_hz : 0.002;
  if (!Array.isArray(rr_ms) || rr_ms.length < 8) return { f: [], p: [] };
  const n = rr_ms.length;
  const t = new Array(n);
  let acum = 0;
  for (let i = 0; i < n; i++) {
    acum += rr_ms[i] / 1000;
    t[i] = acum;
  }
  // Tendencia lineal fuera, para que la deriva no se cuele en las bajas frecuencias.
  const tm = t.reduce((a, b) => a + b, 0) / n;
  const ym = rr_ms.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (t[i] - tm) * (rr_ms[i] - ym);
    sxx += (t[i] - tm) ** 2;
  }
  const b = sxx > 0 ? sxy / sxx : 0;
  const y = rr_ms.map((v, i) => v - ym - b * (t[i] - tm));
  const f = [];
  const p = [];
  for (let fr = fMin; fr <= fMax + 1e-12; fr += paso) {
    const w = TAU * fr;
    let s2 = 0, c2 = 0;
    for (let i = 0; i < n; i++) {
      s2 += Math.sin(2 * w * t[i]);
      c2 += Math.cos(2 * w * t[i]);
    }
    const tau = Math.atan2(s2, c2) / (2 * w);
    let yc = 0, ys = 0, cc = 0, ss = 0;
    for (let i = 0; i < n; i++) {
      const c = Math.cos(w * (t[i] - tau));
      const s = Math.sin(w * (t[i] - tau));
      yc += y[i] * c;
      ys += y[i] * s;
      cc += c * c;
      ss += s * s;
    }
    f.push(fr);
    p.push(0.5 * ((cc > 0 ? (yc * yc) / cc : 0) + (ss > 0 ? (ys * ys) / ss : 0)));
  }
  return { f, p };
}

/** SDNN, RMSSD, correlación entre latidos vecinos (r1) y frecuencia del pico espectral. Series cortas dan null. */
export function estadisticos(rr_ms, opciones) {
  const vacio = { n: 0, media_ms: null, sdnn: null, rmssd: null, r1: null, pico_hz: null };
  if (!Array.isArray(rr_ms) || rr_ms.length < 8) return vacio;
  for (const v of rr_ms) if (typeof v !== "number" || !Number.isFinite(v)) return vacio;
  const n = rr_ms.length;
  const m = rr_ms.reduce((a, b) => a + b, 0) / n;
  let ss = 0, sd = 0, c1 = 0;
  for (let i = 0; i < n; i++) {
    ss += (rr_ms[i] - m) ** 2;
    if (i > 0) {
      sd += (rr_ms[i] - rr_ms[i - 1]) ** 2;
      c1 += (rr_ms[i] - m) * (rr_ms[i - 1] - m);
    }
  }
  const e = espectro(rr_ms, opciones);
  let pico = null, mejor = -1;
  for (let i = 0; i < e.f.length; i++) {
    if (e.p[i] > mejor) {
      mejor = e.p[i];
      pico = e.f[i];
    }
  }
  return {
    n,
    media_ms: m,
    sdnn: Math.sqrt(ss / (n - 1)),
    rmssd: Math.sqrt(sd / (n - 1)),
    r1: ss > 0 ? c1 / ss : null,
    pico_hz: pico,
  };
}

/** Intervalos de un tramo (por hora de fin del latido). `limpio: true` usa la serie sin artefactos. */
export function rrDeTramo(traza, etiqueta, opciones) {
  const tr = traza.tramos.find((x) => x.etiqueta === etiqueta);
  if (!tr) return [];
  const limpio = Boolean(opciones && opciones.limpio);
  const t = limpio ? traza.t_fin_limpio_ms : traza.t_det_ms;
  const rr = limpio ? traza.rr_limpio_ms : traza.rr_det_ms;
  const salida = [];
  for (let i = 0; i < t.length; i++) if (t[i] > tr.desde_ms && t[i] <= tr.hasta_ms) salida.push(rr[i]);
  return salida;
}

// ---------------------------------------------------------------- parámetros

function numeroEn(valor, nombre, min, max, defecto) {
  if (valor === undefined || valor === null) return defecto;
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor < min || valor > max) {
    throw new RangeError("PARAMETRO_FUERA_DE_RANGO:" + nombre);
  }
  return valor;
}

function resolverParametros(p, escenario, azar) {
  const o = p && typeof p === "object" ? p : {};
  let resp = o.resp_por_min;
  if (resp === undefined && typeof o.resp_hz === "number") resp = o.resp_hz * 60;
  const lento = escenario === "respiracion_lenta";
  const resp_por_min = numeroEn(resp, "resp_por_min", 6, 15, lento ? 6 : 12);
  let art = o.artefactos;
  if (art === undefined) art = true;
  if (typeof art === "boolean") art = art ? { tasa_perdidos: 0.002, tasa_extra: 0.002 } : { tasa_perdidos: 0, tasa_extra: 0 };
  else if (typeof art === "object" && art !== null) {
    art = {
      tasa_perdidos: numeroEn(art.tasa_perdidos, "tasa_perdidos", 0, 0.2, 0.002),
      tasa_extra: numeroEn(art.tasa_extra, "tasa_extra", 0, 0.2, 0.002),
    };
  } else throw new RangeError("PARAMETRO_FUERA_DE_RANGO:artefactos");
  // El sorteo del pulso se hace siempre, para que cambiar un parámetro no desplace el resto del azar.
  const sorteo = 66 + Math.floor(azar() * 8);
  return {
    fc_media: numeroEn(o.fc_media, "fc_media", 45, 120, sorteo),
    sdnn_ms: numeroEn(o.sdnn_ms, "sdnn_ms", 5, 150, 35),
    razon_lf_hf: numeroEn(o.razon_lf_hf, "razon_lf_hf", 0.05, 5, 0.5),
    resp_por_min,
    amp_rsa_ms: o.amp_rsa_ms === undefined || o.amp_rsa_ms === null ? null : numeroEn(o.amp_rsa_ms, "amp_rsa_ms", 1, 150, null),
    ruido_ms: numeroEn(o.ruido_ms, "ruido_ms", 0, 30, 3),
    tendencia_lpm_min: numeroEn(o.tendencia_lpm_min, "tendencia_lpm_min", -10, 10, -0.5),
    artefactos: art,
  };
}

// ---------------------------------------------------------------- perfiles por escenario

// Desviación del pulso (lpm) sobre el basal, en el tiempo. Subidas suaves y bajadas exponenciales.
function perfilDe(escenario) {
  const plano = () => 0;
  switch (escenario) {
    case "respiracion_lenta":
      return { desvio: plano, lenta: true, cierre_ratio: RATIO_CIERRE_ALTO };
    case "cambio_posicion":
      // Subida rápida, pico y asentamiento en un valor algo más alto (movimiento, no emoción).
      return {
        desvio: (t) => {
          if (t <= 240000) return 0;
          if (t < 248000) return 34 * suave((t - 240000) / 8000);
          return 4 + 30 * Math.exp(-(t - 248000) / 10000);
        },
        rafagas: [{ desde_ms: 240000, hasta_ms: 246000 }],
        cierre_ratio: RATIO_CIERRE_ALTO,
      };
    case "activacion_cede":
      return {
        desvio: (t) => {
          if (t <= 180000) return 0;
          if (t < 220000) return 32 * suave((t - 180000) / 40000);
          if (t < 250000) return 32;
          return 32 * Math.exp(-(t - 250000) / 22000);
        },
        cierre_ratio: RATIO_CIERRE_ALTO,
      };
    case "activacion_no_cede":
      return {
        desvio: (t) => {
          if (t <= 200000) return 0;
          if (t < 240000) return 34 * suave((t - 200000) / 40000);
          if (t < 480000) return 34;
          return 34 - 10 * suave((t - 480000) / 60000);
        },
        cierre_ratio: RATIO_CIERRE_BAJO,
      };
    case "cierre_bajo_basal":
      return { desvio: plano, cierre_ratio: RATIO_CIERRE_BAJO };
    case "latidos_anomalos":
      return {
        desvio: plano,
        fijos: [
          { t: 150000, tipo: "extra", frac: 0.25 },
          { t: 200000, tipo: "perdido", n: 2 },
          { t: 260000, tipo: "extra", frac: 0.28 },
          { t: 330000, tipo: "perdido", n: 2 },
        ],
        cierre_ratio: RATIO_CIERRE_ALTO,
      };
    case "desconexion":
      return { desvio: plano, hueco: true, cierre_ratio: RATIO_CIERRE_ALTO };
    case "paquetes_variados":
      return { desvio: plano, variados: true, cierre_ratio: RATIO_CIERRE_ALTO };
    default:
      return { desvio: plano, cierre_ratio: RATIO_CIERRE_ALTO };
  }
}

// ---------------------------------------------------------------- componentes de variación

// Banda gaussiana en frecuencia hecha de n senos con fase al azar. Potencia total = varianza.
function crearBanda(azar, anchoHz, varianza, n) {
  const pesos = [];
  let suma = 0;
  for (let k = 0; k < n; k++) {
    const z = -2.5 + (5 * k) / (n - 1);
    pesos.push({ z, w: Math.exp((-z * z) / 2) });
    suma += pesos[k].w;
  }
  return pesos.map(({ z, w }) => ({
    d: z * anchoHz,
    a: Math.sqrt((2 * varianza * w) / suma),
    fase: TAU * azar(),
  }));
}

function crearFase(frecuencia, duracion_ms) {
  const dt = 50;
  const n = Math.ceil(duracion_ms / dt) + 2;
  const tabla = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) tabla[i + 1] = tabla[i] + (TAU * frecuencia((i + 0.5) * dt) * dt) / 1000;
  return (t) => {
    const x = Math.max(0, t) / dt;
    const i = Math.min(n - 1, Math.floor(x));
    return tabla[i] + (tabla[i + 1] - tabla[i]) * (x - i);
  };
}

// ---------------------------------------------------------------- artefactos de detección

function tramoDe(t) {
  for (const x of TRAMOS) if (t >= x.desde_ms && t < x.hasta_ms) return x.etiqueta;
  return null;
}

// `fines`: horas de fin de los latidos verdaderos (el latido 0 está en t = 0). Devuelve los latidos detectados.
function detectar(fines, perfil, art, azar, eventos) {
  const det = [0];
  const fijos = (perfil.fijos || []).map((f) => ({ ...f, hecho: false }));
  const rafagas = perfil.rafagas || [];
  let omitir = 0;
  const agregar = (t, tipo, extraAntes) => {
    if (extraAntes !== undefined) {
      det.push(extraAntes);
      eventos.push({ tipo: "extra", t_ms: Math.round(extraAntes) });
    }
    det.push(t);
    if (tipo) eventos.push({ tipo, t_ms: Math.round(t) });
  };
  for (let i = 1; i < fines.length; i++) {
    const t = fines[i];
    const previo = fines[i - 1];
    if (omitir > 0) {
      omitir--;
      continue;
    }
    const fijo = fijos.find((f) => !f.hecho && t >= f.t);
    if (fijo) {
      fijo.hecho = true;
      if (fijo.tipo === "perdido") {
        eventos.push({ tipo: "perdido", t_ms: Math.round(t), n: fijo.n });
        omitir = fijo.n - 1;
        continue;
      }
      det.push(previo + fijo.frac * (t - previo));
      eventos.push({ tipo: "extra", t_ms: Math.round(det[det.length - 1]) });
      det.push(t);
      continue;
    }
    const raf = rafagas.find((r) => t >= r.desde_ms && t < r.hasta_ms);
    if (raf) {
      const r = azar();
      if (r < 0.3) {
        eventos.push({ tipo: "movimiento", t_ms: Math.round(t) });
      } else if (r < 0.55) {
        det.push(previo + (0.3 + 0.3 * azar()) * (t - previo));
        eventos.push({ tipo: "movimiento", t_ms: Math.round(det[det.length - 1]) });
        det.push(t);
      } else {
        det.push(Math.max(det[det.length - 1] + 120, t + gauss(azar) * 50));
        eventos.push({ tipo: "movimiento", t_ms: Math.round(t) });
      }
      continue;
    }
    const tr = tramoDe(t);
    if ((tr === "arbol" || tr === "trabajo") && (art.tasa_perdidos > 0 || art.tasa_extra > 0)) {
      const r = azar();
      if (r < art.tasa_perdidos) {
        eventos.push({ tipo: "perdido", t_ms: Math.round(t), n: 1 });
        continue;
      }
      if (r < art.tasa_perdidos + art.tasa_extra) {
        agregar(t, null, previo + (0.3 + 0.3 * azar()) * (t - previo));
        continue;
      }
    }
    det.push(t);
  }
  return det;
}

// ---------------------------------------------------------------- generador

export function generarTrazaFisio(opciones) {
  const escenario = opciones && opciones.escenario;
  if (!ESCENARIOS.includes(escenario)) throw new Error("ESCENARIO_DESCONOCIDO");
  const semilla = opciones.semilla;
  if (typeof semilla !== "number" || !Number.isFinite(semilla)) throw new Error("SEMILLA_INVALIDA");
  const azar = crearAzar(semilla);
  const azarArt = crearAzar((Math.trunc(semilla) + 0x85ebca6b) >>> 0);
  const parametros = resolverParametros(opciones.parametros, escenario, azar);
  const perfil = perfilDe(escenario);

  // Reparto de la varianza: deriva fija, el resto entre alta y baja frecuencia por la razón pedida.
  const varTotal = parametros.sdnn_ms ** 2;
  let varHF, varLF;
  if (parametros.amp_rsa_ms !== null) {
    varHF = parametros.amp_rsa_ms ** 2;
    varLF = varHF * parametros.razon_lf_hf;
  } else {
    varHF = (varTotal * (1 - FRACCION_DERIVA)) / (1 + parametros.razon_lf_hf);
    varLF = varHF * parametros.razon_lf_hf;
  }
  const bandaHF = crearBanda(azar, ANCHO_RESP_HZ, varHF, 11);
  const bandaLF = crearBanda(azar, ANCHO_LENTA_HZ, varLF, 11);
  const bandaVLF = crearBanda(azar, 0.008, varTotal * FRACCION_DERIVA, 5);

  // Frecuencia de respiración en el tiempo. En «respiracion_lenta» pasa de la espontánea a la pedida entre
  // 60 y 480 s, con rampas de 12 s.
  const fBase = (perfil.lenta ? 12 : parametros.resp_por_min) / 60;
  const fLenta = parametros.resp_por_min / 60;
  const frecResp = (t) => {
    if (!perfil.lenta) return fBase;
    const k = suave((t - 60000) / 12000) - suave((t - 480000) / 12000);
    return fBase + (fLenta - fBase) * k;
  };
  const fase = crearFase(frecResp, DURACION_MS);
  const gananciaRSA = (f) => 1 + 0.6 * acotar((0.25 - f) / 0.15, 0, 1);

  const oscilacion = (t) => {
    const s = t / 1000;
    let hf = 0;
    const ph = fase(t);
    for (const c of bandaHF) hf += c.a * Math.sin(ph + TAU * c.d * s + c.fase);
    let lf = 0;
    for (const c of bandaLF) lf += c.a * Math.sin(TAU * (CENTRO_LENTA_HZ + c.d) * s + c.fase);
    let vlf = 0;
    for (const c of bandaVLF) vlf += c.a * Math.sin(TAU * (0.025 + c.d) * s + c.fase);
    return hf * gananciaRSA(frecResp(t)) + lf + vlf;
  };

  // Con la activación baja la variación hasta la mitad; en el cierre se aplica la ganancia calibrada.
  const gananciaVFC = (t, gCierre) => {
    const act = 1 - 0.5 * Math.min(1, Math.max(0, perfil.desvio(t)) / 30);
    const cierre = 1 + (gCierre - 1) * suave((t - 480000) / 15000);
    return act * cierre;
  };
  const fcObjetivo = (t) => parametros.fc_media + (parametros.tendencia_lpm_min * t) / 60000 + perfil.desvio(t);

  // Latidos verdaderos para una ganancia de cierre dada. El ruido se repite igual en cada pasada.
  const construir = (gCierre) => {
    const ruido = crearAzar((Math.trunc(semilla) + 0x9e3779b1) >>> 0);
    const fines = [0];
    const rrLimpio = [];
    let t = 0;
    for (;;) {
      const medio = 60000 / fcObjetivo(t);
      const rr = acotar(medio + oscilacion(t) * gananciaVFC(t, gCierre) + gauss(ruido) * parametros.ruido_ms, 350, 1800);
      const fin = t + rr;
      if (fin >= DURACION_MS) break;
      fines.push(fin);
      rrLimpio.push(rr);
      t = fin;
    }
    return { fines, rrLimpio };
  };
  const rmssdEntre = (r, desde, hasta) => {
    const v = [];
    for (let i = 0; i < r.rrLimpio.length; i++) if (r.fines[i + 1] > desde && r.fines[i + 1] <= hasta) v.push(r.rrLimpio[i]);
    let s = 0;
    for (let i = 1; i < v.length; i++) s += (v[i] - v[i - 1]) ** 2;
    return Math.sqrt(s / Math.max(1, v.length - 1));
  };
  let gCierre = 1;
  let serie = construir(gCierre);
  for (let paso = 0; paso < 6; paso++) {
    const rb = rmssdEntre(serie, 0, 60000);
    const rc = rmssdEntre(serie, 480000, 540000);
    if (!(rb > 0) || !(rc > 0)) break;
    const razon = rc / rb;
    if (Math.abs(razon / perfil.cierre_ratio - 1) < 0.03) break;
    gCierre = acotar(gCierre * (perfil.cierre_ratio / razon), 0.1, 4);
    serie = construir(gCierre);
  }
  const { fines, rrLimpio } = serie;
  parametros.ganancia_cierre = gCierre;

  // Latidos detectados, con sus artefactos.
  const artefactos = [];
  const detectados = detectar(fines, perfil, parametros.artefactos, azarArt, artefactos);
  const rrDet = [];
  const tDet = [];
  for (let i = 1; i < detectados.length; i++) {
    rrDet.push(detectados[i] - detectados[i - 1]);
    tDet.push(detectados[i]);
  }

  const enHueco = (ms) => perfil.hueco === true && ms >= HUECO.desde_ms && ms < HUECO.hasta_ms;

  // Pulso del aparato: media de los últimos ocho intervalos verdaderos (no ve los artefactos). Una media
  // más corta deja pasar la arritmia respiratoria al pulso y inventa picos. Por verificar contra la banda real.
  const VENTANA_FC = 8;
  let apunta = 0;
  const fcAparato = (tk) => {
    while (apunta + 1 < fines.length && fines[apunta + 1] <= tk) apunta++;
    if (apunta < VENTANA_FC) return fcObjetivo(tk);
    const suma = fines[apunta] - fines[apunta - VENTANA_FC];
    return (VENTANA_FC * 60000) / suma;
  };

  // Un paquete por segundo. Cada paquete trae los latidos detectados que terminaron en el segundo anterior.
  const paquetes = [];
  const pendientes = [];
  let siguiente = 0;
  for (let k = 0; k * 1000 < DURACION_MS; k++) {
    const tk = k * 1000;
    while (siguiente < tDet.length && tDet[siguiente] <= tk) {
      if (!enHueco(tDet[siguiente]) && !enHueco(tk)) pendientes.push(rrDet[siguiente]);
      siguiente++;
    }
    if (enHueco(tk)) {
      pendientes.length = 0;
      continue;
    }
    const fc = Math.round(fcAparato(tk));
    let tomar = pendientes.length;
    if (perfil.variados) {
      const pedido = PATRON_VARIADO[k % PATRON_VARIADO.length];
      tomar = pendientes.length >= pedido ? pedido : 0;
      if (pendientes.length > 5) tomar = 3;
    }
    const intervalos = pendientes.splice(0, tomar);
    paquetes.push({ t_ms: tk, bytes: empaquetar(fc, intervalos, perfil.variados === true && k % 50 === 7) });
  }

  // La serie es exactamente lo que viaja en los paquetes.
  const rr_ms = [];
  for (const p of paquetes) for (const v of intervalosDe(p.bytes)) rr_ms.push(v);

  const tabla = ESPERADO[escenario];
  return {
    simulado: true,
    modelo: MODELO,
    rotulo: ROTULO,
    semilla,
    escenario,
    parametros,
    rr_ms,
    rr_limpio_ms: rrLimpio,
    t_fin_limpio_ms: fines.slice(1),
    rr_det_ms: rrDet,
    t_det_ms: tDet,
    artefactos,
    tramos: TRAMOS.map((x) => ({ etiqueta: x.etiqueta, desde_ms: x.desde_ms, hasta_ms: x.hasta_ms })),
    paquetes,
    desconexiones: perfil.hueco === true ? [{ desde_ms: HUECO.desde_ms, hasta_ms: HUECO.hasta_ms }] : [],
    esperado: {
      picos: tabla.picos,
      anomalos: rr_ms.filter((v) => v < 300 || v > 2000).length,
      cierre_bajo_basal: tabla.cierre_bajo_basal,
      sugerir_parar: tabla.sugerir_parar,
    },
  };
}

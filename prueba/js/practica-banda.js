// practica-banda.js · Práctica del Taller con la banda de pulso: protocolo fijo, medición y tendencia del cuerpo.
// Lógica pura. Importa polar.js (monitor de pulso) y logica.js (RMSSD y filtro de latidos). Sin red.
// Importar este archivo no hace nada: solo declara funciones y constantes.
//
// Lo que hace: toma el pulso de una fuente (banda o simulada), mide dos ventanas quietas (inicio y cierre)
// alrededor de una práctica, y describe el cambio con palabras: más alta, más baja o parecida.
// Lo que no hace: no da calificaciones, no suma variables en un índice, no fija valores a alcanzar, no califica
// y no dice que algo sea bueno o malo. El pulso y su variación se dicen por separado.
// La medición real se guarda por la puerta de escritura (escritura.js) en la colección «medicion».
// Una lectura simulada nunca se guarda. Los datos del reloj son una variación personal, no un dato médico.

import { rmssd as rmssdLogica, filtrarRR as filtrarRRLogica, nuevoId } from "./logica.js";
import { crearMonitorPulso } from "./polar.js";

// ---------------------------------------------------------------- constantes del protocolo

export const COLECCION_MEDICION = "medicion";
export const PREFIJO_MEDICION = "me_";
/** Acción de bitácora al guardar una medición nueva (la lista de colecciones con bitácora la fija esquema.js). */
export const ACCION_MEDICION = "medicion_registrada";

export const POSTURAS = Object.freeze(["sentado", "de_pie", "acostado"]);
export const NOMBRES_POSTURA = Object.freeze({ sentado: "Sentado", de_pie: "De pie", acostado: "Acostado" });

/** Respiración durante la práctica. Las ventanas de inicio y cierre siempre se miden con respiración normal. */
export const RESPIRACIONES = Object.freeze(["libre", "lenta_marcapasos", "abdominal_lenta"]);
export const NOMBRES_RESPIRACION = Object.freeze({
  libre: "Libre, sin controlarla",
  lenta_marcapasos: "Lenta, con el marcapasos",
  abdominal_lenta: "Lenta, con el abdomen",
});

/** Cada ventana (inicio y cierre) dura al menos esto. Con menos, la medición es poco fiable. */
export const MIN_VENTANA_S = 120;
/** Latidos válidos mínimos por ventana (el mismo criterio de polar.js). */
export const MIN_LATIDOS_VENTANA = 30;
/** Diferencia máxima de duración entre las dos ventanas, como fracción de la mayor (el mismo criterio de polar.js). */
export const DIFERENCIA_MAX_DURACION = 0.2;

/** Prácticas que muestran el marcapasos de polar.js. */
export const PRACTICAS_CON_MARCAPASOS = Object.freeze(["respiracion_lenta", "arbol"]);
/** Ritmo del marcapasos en el árbol, que no trae uno propio (el más usado en las fuentes, no el único). */
export const RITMO_MARCAPASOS_ARBOL = 6;

export const RESPIRACION_POR_PRACTICA = Object.freeze({
  respiracion_lenta: "lenta_marcapasos",
  arbol: "abdominal_lenta",
});

/** Cuántas mediciones anteriores forman la línea base móvil y cuántas hacen falta para usarla. */
export const BASE_MAXIMO = 7;
export const BASE_MINIMO = 3;
/**
 * Banda en la que dos valores se dicen «parecidos». Es una convención de descripción de este módulo
 * (evita leer ruido como cambio); no es un umbral clínico y se puede cambiar por parámetro.
 */
export const MARGEN_DEFECTO = Object.freeze({ fc_lpm: 3, variacion_relativa: 0.15 });

// ---------------------------------------------------------------- textos de interfaz

export const TITULO_TENDENCIA = "Tendencia del cuerpo";
export const TEXTO_TENDENCIA =
  "Esta práctica mira la tendencia de tu cuerpo: cómo cambian tu pulso y su variación entre el inicio y el cierre, " +
  "y frente a tus propias veces anteriores. No es un dato médico ni un diagnóstico.";
export const AVISO_NUMERO =
  "No hay un número bueno ni un valor que alcanzar. Un número suelto dice poco: la tendencia se ve en varias veces. " +
  "Si te descubres persiguiendo el número, suelta la pantalla y vuelve a respirar.";
export const AVISO_PROTOCOLO =
  "Para poder comparar, repite siempre lo mismo: la misma postura, a una hora parecida y con la misma respiración. " +
  "Las dos mediciones, la del inicio y la del cierre, se hacen quieto y con respiración normal.";
export const AVISO_DURACION = "Menos de 2 minutos es poco fiable. Tómate el tiempo completo.";
export const AVISO_SIMULADA =
  "Estás usando una lectura simulada: son datos de prueba, no son tu cuerpo. Nada de esto se guarda.";
export const AVISO_SIN_BANDA =
  "Si no tienes la banda a mano, puedes ver cómo funciona con una lectura simulada. Es de prueba y no se guarda.";
export const AVISO_PSICOLOGO =
  "Si algo de lo que notas te inquieta, llévalo a {psicologo}. Si el pulso te preocupa por tu salud, consulta a tu profesional de salud.";
export const TEXTO_SIN_BASE =
  "Aún no hay suficientes mediciones de esta práctica en esta postura para compararte contigo mismo. Hacen falta {minimo}.";
export const TEXTO_NO_SE_GUARDA_INCOMPLETA = "La medición no se completó, así que no se guarda.";

export const NOMBRES_VARIABLE = Object.freeze({ fc: "pulso", variacion: "variación del pulso" });

const MOTIVOS = Object.freeze({
  inicio_corto: "La medición del inicio duró menos de 2 minutos.",
  cierre_corto: "La medición del cierre duró menos de 2 minutos.",
  pocos_latidos: "Una de las dos mediciones tiene pocos latidos válidos.",
  duracion_distinta: "Las dos mediciones duraron tiempos distintos.",
  lectura_cortada: "La lectura se cortó durante una medición.",
});

// ---------------------------------------------------------------- utilidades

const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const esNumero = (x) => typeof x === "number" && Number.isFinite(x);
const r1 = (x) => Math.round(x * 10) / 10;
const enLista = (lista, v) => typeof v === "string" && lista.includes(v);
const CLAVES_PROHIBIDAS = ["__proto__", "constructor", "prototype"];
const tieneClaveProhibida = (o) => Object.getOwnPropertyNames(o).some((k) => CLAVES_PROHIBIDAS.includes(k));

const RE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const RE_PRACTICA = /^[a-z0-9_]{1,64}$/;
const RE_CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;

function esMomentoISO(s) {
  return typeof s === "string" && s.length <= 40 && RE_ISO.test(s) && !Number.isNaN(Date.parse(s));
}
function esFecha(s) {
  if (typeof s !== "string" || !RE_FECHA.test(s)) return false;
  const t = Date.parse(s + "T00:00:00.000Z");
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

function mediana(valores) {
  const v = valores.filter(esNumero).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Fecha «AAAA-MM-DD» y hora «HH:MM» en hora local. */
export function fechaHoraLocal(fecha) {
  const d = fecha instanceof Date && !Number.isNaN(fecha.getTime()) ? fecha : new Date();
  const dos = (n) => String(n).padStart(2, "0");
  return {
    fecha: String(d.getFullYear()).padStart(4, "0") + "-" + dos(d.getMonth() + 1) + "-" + dos(d.getDate()),
    hora: dos(d.getHours()) + ":" + dos(d.getMinutes()),
  };
}

/** Segundos como «m:ss». */
export function formatoReloj(segundos) {
  const n = Math.max(0, Math.round(esNumero(segundos) ? segundos : 0));
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}

// ---------------------------------------------------------------- protocolo

/** Respiración declarada que se propone según la práctica. */
export function respiracionSugerida(practica_id) {
  return Object.prototype.hasOwnProperty.call(RESPIRACION_POR_PRACTICA, practica_id)
    ? RESPIRACION_POR_PRACTICA[practica_id]
    : "libre";
}

/**
 * Valida el protocolo fijo: práctica, postura y respiración declaradas.
 * @returns {{ ok: boolean, errores: string[], protocolo: object|null }}
 */
export function validarProtocolo(p) {
  const errores = [];
  const x = esObjeto(p) ? p : {};
  if (typeof x.practica_id !== "string" || !RE_PRACTICA.test(x.practica_id)) errores.push("Falta la práctica.");
  if (!enLista(POSTURAS, x.postura)) errores.push("Elige la postura: sentado, de pie o acostado.");
  if (!enLista(RESPIRACIONES, x.respiracion)) errores.push("Elige cómo vas a respirar durante la práctica.");
  if (errores.length) return { ok: false, errores, protocolo: null };
  return { ok: true, errores: [], protocolo: { practica_id: x.practica_id, postura: x.postura, respiracion: x.respiracion } };
}

/** El marcapasos que corresponde a un paso: ritmo por minuto, o null si ese paso no lleva marcapasos. */
export function marcapasosDePaso(practica, paso) {
  if (!esObjeto(practica) || !esObjeto(paso)) return null;
  if (!PRACTICAS_CON_MARCAPASOS.includes(practica.id)) return null;
  const a = paso.ayuda;
  if (esObjeto(a) && a.tipo === "marcapasos") {
    return { respiraciones_por_minuto: esNumero(a.respiraciones_por_minuto) ? a.respiraciones_por_minuto : RITMO_MARCAPASOS_ARBOL };
  }
  if (practica.id === "arbol" && typeof paso.texto === "string" && /respira lento/i.test(paso.texto)) {
    return { respiraciones_por_minuto: RITMO_MARCAPASOS_ARBOL };
  }
  return null;
}

/** Aviso si una ventana lleva menos del mínimo; cadena vacía si ya lo cumple. */
export function avisoDuracion(segundos) {
  return esNumero(segundos) && segundos >= MIN_VENTANA_S ? "" : AVISO_DURACION;
}

// ---------------------------------------------------------------- medición en vivo

const ETIQUETA_TRAMO = Object.freeze({ basal: "inicio", trabajo: "practica", cierre: "cierre" });

/**
 * Crea la medición de una práctica con banda.
 * Fases: preparada → inicio → practica → cierre → terminada.
 * El tiempo es el de la fuente (el de cada muestra), no el del reloj de la pantalla.
 *
 * @param {{ fuente?: object, practica_id: string, postura: string, respiracion: string,
 *           rmssd?: Function, filtrarRR?: Function, umbral_pico_lpm?: number, ventana_s?: number }} opciones
 */
export function crearMedicionBanda(opciones) {
  const o = esObjeto(opciones) ? opciones : {};
  const val = validarProtocolo(o);
  if (!val.ok) throw new TypeError("MEDICION_PROTOCOLO_INVALIDO");
  const protocolo = val.protocolo;
  const fuente = o.fuente || null;
  const monitor = crearMonitorPulso({
    rmssd: typeof o.rmssd === "function" ? o.rmssd : rmssdLogica,
    filtrarRR: typeof o.filtrarRR === "function" ? o.filtrarRR : filtrarRRLogica,
    umbral_pico_lpm: o.umbral_pico_lpm,
    ventana_s: o.ventana_s,
  });

  let fase = "preparada";
  let tUltimo = 0;
  let vistas = 0;
  let contacto = null;
  let conectada = false;
  let pendientes = [];
  let notas = [];
  let cortes = [];                 // t_ms de cada corte de lectura durante una fase activa
  const limites = {};              // etiqueta del monitor → { ini, fin }
  let final = null;
  let desuscribir = [];

  let etiquetaAbierta = null;
  function abrir(etiqueta) {
    if (vistas === 0) { pendientes.push(etiqueta); limites[etiqueta] = { ini: null, fin: null }; return; }
    monitor.abrirTramo(etiqueta, tUltimo);
    if (etiquetaAbierta && limites[etiquetaAbierta]) limites[etiquetaAbierta].fin = tUltimo;
    limites[etiqueta] = { ini: tUltimo, fin: null };
    etiquetaAbierta = etiqueta;
  }

  function alimentar(m) {
    if (!esObjeto(m) || !esNumero(m.t_ms)) return;
    if (m.contacto === true || m.contacto === false) contacto = m.contacto;
    if (vistas === 0 && pendientes.length) {
      for (const etiqueta of pendientes) {
        monitor.abrirTramo(etiqueta, m.t_ms);
        limites[etiqueta] = { ini: m.t_ms, fin: null };
        etiquetaAbierta = etiqueta;
      }
      pendientes = [];
    }
    vistas += 1;
    tUltimo = Math.max(tUltimo, m.t_ms);
    monitor.alimentar(m);
  }

  function alEstado(estado) {
    if (estado === "conectado") { conectada = true; return; }
    if (estado === "desconectado" || estado === "error") {
      const eraActiva = conectada;
      conectada = false;
      if (eraActiva && (fase === "inicio" || fase === "practica" || fase === "cierre")) {
        monitor.registrarDesconexion(tUltimo);
        cortes.push(tUltimo);
      }
    }
  }

  function fueraDeFase(esperada) {
    return { ok: false, motivo: "Ahora no toca eso: la fase es «" + fase + "», y se esperaba «" + esperada + "»." };
  }

  function resumenVentana(etiqueta) {
    const r = monitor.resumenTramo(etiqueta);
    if (r === null) return null;
    return {
      fc_media: r.fc_media === null ? null : r1(r.fc_media),
      rmssd: r.rmssd === null ? null : r1(r.rmssd),
      n_rr: r.n_rr,
      duracion_s: Math.round(r.duracion_ms / 1000),
      _duracion_ms: r.duracion_ms,
    };
  }

  function publica(v) {
    if (v === null) return null;
    const { _duracion_ms, ...resto } = v;
    return resto;
  }

  function marcasConvertidas() {
    const del_monitor = monitor.marcas().map((x) => ({
      t_s: r1(x.t_ms / 1000),
      tipo: x.tipo,
      nota: x.tipo === "tramo" ? (ETIQUETA_TRAMO[x.nota] || "") : "",
    }));
    return [...del_monitor, ...notas].sort((a, b) => a.t_s - b.t_s);
  }

  function evaluar(ini, cie) {
    const motivos = [];
    if (ini === null || ini._duracion_ms / 1000 < MIN_VENTANA_S) motivos.push(MOTIVOS.inicio_corto);
    if (cie === null || cie._duracion_ms / 1000 < MIN_VENTANA_S) motivos.push(MOTIVOS.cierre_corto);
    if (ini !== null && cie !== null) {
      if (ini.n_rr < MIN_LATIDOS_VENTANA || cie.n_rr < MIN_LATIDOS_VENTANA) motivos.push(MOTIVOS.pocos_latidos);
      const mayor = Math.max(ini._duracion_ms, cie._duracion_ms);
      if (!(mayor > 0) || Math.abs(ini._duracion_ms - cie._duracion_ms) / mayor >= DIFERENCIA_MAX_DURACION) {
        motivos.push(MOTIVOS.duracion_distinta);
      }
    }
    const dentro = (etiqueta) => {
      const l = limites[etiqueta];
      if (!l || l.ini === null) return false;
      const fin = l.fin === null ? tUltimo : l.fin;
      return cortes.some((t) => t >= l.ini && t <= fin);
    };
    if (dentro("basal") || dentro("cierre")) motivos.push(MOTIVOS.lectura_cortada);
    return motivos;
  }

  function calcularResultado() {
    const ini = resumenVentana("basal");
    const cie = resumenVentana("cierre");
    const motivos = evaluar(ini, cie);
    return {
      fuente: fuente && fuente.tipo === "simulada" ? "simulada" : fuente ? "polar" : "manual",
      completa: fase === "terminada" && ini !== null && cie !== null,
      inicio: publica(ini),
      cierre: publica(cie),
      fiable: motivos.length === 0,
      motivos,
      descartados: monitor.estado().descartados,
      marcas: marcasConvertidas(),
    };
  }

  const control = {
    protocolo: Object.freeze({ ...protocolo }),
    esSimulada: () => Boolean(fuente && fuente.tipo === "simulada"),

    /** Entrega una muestra {t_ms, fc, rr_ms, contacto}. La fuente lo hace sola tras `conectar`. */
    alimentar,

    async conectar() {
      if (!fuente) throw new Error("MEDICION_SIN_FUENTE");
      desuscribir = [fuente.alMuestra(alimentar), fuente.alEstado(alEstado)];
      await fuente.conectar();
    },
    async desconectar() {
      for (const f of desuscribir) { try { f(); } catch (_) { /* nada */ } }
      desuscribir = [];
      conectada = false;
      if (fuente) { try { await fuente.desconectar(); } catch (_) { /* ya estaba cerrada */ } }
    },

    comenzar() {
      if (fase !== "preparada") return fueraDeFase("preparada");
      fase = "inicio";
      abrir("basal");
      return { ok: true, motivo: "" };
    },
    pasarAPractica() {
      if (fase !== "inicio") return fueraDeFase("inicio");
      fase = "practica";
      abrir("trabajo");
      return { ok: true, motivo: "" };
    },
    pasarACierre() {
      if (fase !== "practica") return fueraDeFase("practica");
      fase = "cierre";
      abrir("cierre");
      return { ok: true, motivo: "" };
    },
    terminar() {
      if (fase !== "cierre") return fueraDeFase("cierre");
      monitor.cerrarTramo(tUltimo);
      if (limites.cierre) limites.cierre.fin = tUltimo;
      fase = "terminada";
      final = calcularResultado();
      return { ok: true, motivo: "" };
    },

    /** Marca de tiempo escrita por la persona (hasta 120 caracteres, máximo 50 por medición). */
    marcar(texto) {
      if (fase === "preparada" || fase === "terminada") return { ok: false, motivo: "No hay una medición en curso." };
      if (notas.length >= 50) return { ok: false, motivo: "Ya hay 50 marcas." };
      const nota = typeof texto === "string" ? texto.replace(RE_CONTROL, " ").trim().slice(0, 120) : "";
      notas.push({ t_s: r1(tUltimo / 1000), tipo: "nota", nota });
      return { ok: true, motivo: "" };
    },

    estado() {
      const e = monitor.estado();
      const l = limites[fase === "inicio" ? "basal" : fase === "practica" ? "trabajo" : fase === "cierre" ? "cierre" : ""];
      const t_fase_s = l && l.ini !== null ? Math.max(0, (tUltimo - l.ini) / 1000) : 0;
      const ventanaQuieta = fase === "inicio" || fase === "cierre";
      return {
        fase,
        conectada,
        sin_contacto: contacto === false,
        fc_actual: e.fc_actual,
        rmssd_ventana: e.rmssd_ventana === null ? null : r1(e.rmssd_ventana),
        descartados: e.descartados,
        t_fase_s,
        minimo_s: MIN_VENTANA_S,
        falta_s: ventanaQuieta ? Math.max(0, MIN_VENTANA_S - t_fase_s) : 0,
        poco_fiable: ventanaQuieta && t_fase_s < MIN_VENTANA_S,
      };
    },

    /** Resultado de la medición. Antes de terminar es una vista parcial y `completa` es false. */
    resultado() {
      return final !== null ? final : calcularResultado();
    },
  };
  return control;
}

// ---------------------------------------------------------------- línea base móvil y tendencia

const direccion = (valor, ref, margenAbs, margenRel) => {
  if (!esNumero(valor) || !esNumero(ref)) return null;
  const diff = valor - ref;
  const tolerancia = margenAbs !== null ? margenAbs : Math.abs(ref) * margenRel;
  if (Math.abs(diff) <= tolerancia) return "parecida";
  return diff > 0 ? "mas_alta" : "mas_baja";
};

/**
 * Línea base móvil: la mediana de las últimas mediciones fiables de la misma práctica y la misma postura,
 * hechas con banda. Por cada ventana (inicio y cierre) y por cada variable, por separado.
 * Con menos de `minimo` mediciones no se usa (`suficiente` false).
 *
 * @param {object[]} mediciones registros de la colección «medicion»
 * @param {{ practica_id: string, postura: string, antes_de?: string, excluir_id?: string }} filtro
 * @param {{ max?: number, minimo?: number }} [opciones]
 */
export function lineaBase(mediciones, filtro, opciones = {}) {
  const f = esObjeto(filtro) ? filtro : {};
  const ent = (v, d) => (Number.isInteger(v) && v >= 1 && v <= 60 ? v : d);
  const max = ent(esObjeto(opciones) ? opciones.max : undefined, BASE_MAXIMO);
  const minimo = ent(esObjeto(opciones) ? opciones.minimo : undefined, BASE_MINIMO);
  const lista = Array.isArray(mediciones) ? mediciones : [];
  const aptas = lista.filter((m) =>
    esObjeto(m) && m.practica_id === f.practica_id && m.postura === f.postura &&
    m.fuente === "banda" && m.fiable === "si" && esObjeto(m.inicio) && esObjeto(m.cierre) &&
    typeof m.creado === "string" && m.id !== f.excluir_id &&
    (typeof f.antes_de !== "string" || m.creado < f.antes_de));
  aptas.sort((a, b) => (a.creado < b.creado ? 1 : a.creado > b.creado ? -1 : 0));
  const usadas = aptas.slice(0, max);
  const suficiente = usadas.length >= minimo;
  const de = (ventana, campo) => (suficiente ? mediana(usadas.map((m) => m[ventana][campo])) : null);
  return {
    n: usadas.length,
    minimo,
    suficiente,
    inicio: { fc_media: de("inicio", "fc_media"), rmssd: de("inicio", "rmssd") },
    cierre: { fc_media: de("cierre", "fc_media"), rmssd: de("cierre", "rmssd") },
  };
}

/**
 * Compara el resultado con su inicio y con la línea base. Solo dice más alta, más baja o parecida.
 * No suma el pulso con su variación y no da un valor único.
 */
export function comparar(resultado, base, opciones = {}) {
  const margen = { ...MARGEN_DEFECTO, ...(esObjeto(opciones) && esObjeto(opciones.margen) ? opciones.margen : {}) };
  const r = esObjeto(resultado) ? resultado : {};
  const ini = esObjeto(r.inicio) ? r.inicio : null;
  const cie = esObjeto(r.cierre) ? r.cierre : null;
  const par = (a, b) => ({
    fc: direccion(a && a.fc_media, b && b.fc_media, margen.fc_lpm, 0),
    variacion: direccion(a && a.rmssd, b && b.rmssd, null, margen.variacion_relativa),
  });
  const inicio_a_cierre = ini && cie ? par(cie, ini) : null;
  let contra_base = null;
  if (r.fiable === true && esObjeto(base) && base.suficiente === true && ini && cie) {
    contra_base = { n: base.n, inicio: par(ini, base.inicio), cierre: par(cie, base.cierre) };
  }
  return {
    fiable: r.fiable === true,
    motivos: Array.isArray(r.motivos) ? r.motivos.slice() : [],
    inicio_a_cierre,
    contra_base,
    base_suficiente: esObjeto(base) ? base.suficiente === true : false,
    base_minimo: esObjeto(base) && Number.isInteger(base.minimo) ? base.minimo : BASE_MINIMO,
  };
}

const PALABRA = Object.freeze({
  fc: { mas_alta: "más alto", mas_baja: "más bajo", parecida: "parecido" },
  variacion: { mas_alta: "más alta", mas_baja: "más baja", parecida: "parecida" },
});

/** Frases de la tendencia, en este orden: avisos de fiabilidad, inicio frente a cierre, frente a tus veces anteriores. */
export function lineasTendencia(cmp) {
  const c = esObjeto(cmp) ? cmp : null;
  if (c === null) return [];
  const lineas = [];
  if (!c.fiable) {
    lineas.push("Esta medición es poco fiable, así que se lee con cuidado y no se compara con tus veces anteriores.");
    for (const m of c.motivos) lineas.push(m);
  }
  if (c.inicio_a_cierre) {
    for (const v of ["fc", "variacion"]) {
      const d = c.inicio_a_cierre[v];
      if (d) {
        lineas.push("Al cierre, tu " + NOMBRES_VARIABLE[v] + " estuvo " + PALABRA[v][d] +
          (d === "parecida" ? " al inicio." : " que al inicio."));
      }
    }
  }
  if (c.fiable) {
    if (c.contra_base) {
      const cb = c.contra_base;
      for (const [ventana, nombre] of [["inicio", "el inicio de hoy"], ["cierre", "el cierre de hoy"]]) {
        for (const v of ["fc", "variacion"]) {
          const d = cb[ventana][v];
          if (d) {
            lineas.push("Frente a tus últimas " + cb.n + " veces con esta práctica y esta postura, en " + nombre + " tu " +
              NOMBRES_VARIABLE[v] + " estuvo " + PALABRA[v][d] + (d === "parecida" ? "." : " que lo habitual."));
          }
        }
      }
    } else {
      lineas.push(TEXTO_SIN_BASE.replace("{minimo}", String(c.base_minimo)));
    }
  }
  return lineas;
}

// ---------------------------------------------------------------- registro «medicion»

function validarVentana(x, nombre, falla) {
  if (!esObjeto(x)) { falla("Falta «" + nombre + "»."); return null; }
  if (tieneClaveProhibida(x)) { falla("«" + nombre + "» trae una clave no permitida."); return null; }
  const out = {};
  const numeroONulo = (campo, min, max) => {
    const v = x[campo];
    if (v === null || v === undefined) return null;
    if (!esNumero(v) || v < min || v > max) { falla("«" + nombre + "." + campo + "» debe ser un número entre " + min + " y " + max + "."); return null; }
    return r1(v);
  };
  const enteroEntre = (campo, max) => {
    const v = x[campo];
    if (!Number.isInteger(v) || v < 0 || v > max) { falla("«" + nombre + "." + campo + "» debe ser un entero entre 0 y " + max + "."); return 0; }
    return v;
  };
  out.fc_media = numeroONulo("fc_media", 20, 300);
  out.rmssd = numeroONulo("rmssd", 0, 2000);
  out.n_rr = enteroEntre("n_rr", 100000);
  out.duracion_s = enteroEntre("duracion_s", 43200);
  return out;
}

/**
 * Valida un registro de la colección «medicion» y devuelve una copia limpia.
 * Lo importa esquema.js. Una lectura simulada no se acepta.
 * @returns {{ ok: boolean, errores: string[], registro: object|null }}
 */
export function validarMedicion(x) {
  const malo = (errores) => ({ ok: false, errores, registro: null });
  if (!esObjeto(x)) return malo(["La medición debe ser un objeto."]);
  if (tieneClaveProhibida(x)) return malo(["La medición trae una clave no permitida."]);
  if (x.simulado === true || x.fuente === "simulada") return malo(["Una medición simulada no se guarda."]);

  const errores = [];
  const falla = (m) => { errores.push(m); };
  const out = {};

  if (typeof x.id !== "string" || x.id.length < 1 || x.id.length > 80 || !x.id.startsWith(PREFIJO_MEDICION)) {
    falla("«id» debe ser una cadena de 1 a 80 caracteres que empiece por " + PREFIJO_MEDICION + ".");
    out.id = "";
  } else out.id = x.id;
  if (!esMomentoISO(x.creado)) { falla("«creado» debe ser una fecha y hora ISO 8601."); out.creado = ""; } else out.creado = x.creado;
  if (!enLista(["persona", "psicologo"], x.autor)) { falla("«autor» no es válido."); out.autor = ""; } else out.autor = x.autor;
  if (x.aparato === undefined || x.aparato === null) out.aparato = "";
  else if (typeof x.aparato !== "string" || x.aparato.length > 200) { falla("«aparato» debe ser texto de hasta 200 caracteres."); out.aparato = ""; }
  else out.aparato = x.aparato.replace(RE_CONTROL, "").trim();
  if (x.modificado === undefined || x.modificado === null || x.modificado === "") out.modificado = out.creado;
  else if (!esMomentoISO(x.modificado)) { falla("«modificado» debe ser una fecha y hora ISO 8601."); out.modificado = ""; }
  else out.modificado = x.modificado;
  if (x.version === undefined || x.version === null || x.version === "") out.version = 1;
  else if (!Number.isInteger(x.version) || x.version < 1) { falla("«version» debe ser un entero desde 1."); out.version = 1; }
  else out.version = x.version;

  const proto = validarProtocolo(x);
  for (const e of proto.errores) falla(e);
  out.practica_id = proto.ok ? proto.protocolo.practica_id : "";
  out.postura = proto.ok ? proto.protocolo.postura : "";
  out.respiracion = proto.ok ? proto.protocolo.respiracion : "";

  if (!esFecha(x.fecha)) { falla("«fecha» debe ser AAAA-MM-DD y existir en el calendario."); out.fecha = ""; } else out.fecha = x.fecha;
  if (typeof x.hora !== "string" || !RE_HORA.test(x.hora)) { falla("«hora» debe ser HH:MM."); out.hora = ""; } else out.hora = x.hora;
  if (x.fuente !== "banda") { falla("«fuente» debe ser «banda»."); out.fuente = ""; } else out.fuente = "banda";

  out.inicio = validarVentana(x.inicio, "inicio", falla);
  out.cierre = validarVentana(x.cierre, "cierre", falla);
  if (x.fiable !== "si" && x.fiable !== "no") { falla("«fiable» debe ser «si» o «no»."); out.fiable = ""; } else out.fiable = x.fiable;
  if (!Number.isInteger(x.descartados) || x.descartados < 0 || x.descartados > 100000) {
    falla("«descartados» debe ser un entero entre 0 y 100000."); out.descartados = 0;
  } else out.descartados = x.descartados;

  const marcas = [];
  if (x.marcas === undefined || x.marcas === null) { /* sin marcas */ }
  else if (!Array.isArray(x.marcas) || x.marcas.length > 100) falla("«marcas» debe ser una lista de hasta 100 elementos.");
  else {
    x.marcas.forEach((m, i) => {
      const donde = "marcas[" + i + "]";
      if (!esObjeto(m) || tieneClaveProhibida(m)) { falla(donde + " no es válida."); return; }
      if (!esNumero(m.t_s) || m.t_s < 0 || m.t_s > 43200) { falla(donde + ".t_s debe ser un número entre 0 y 43200."); return; }
      if (!enLista(["tramo", "pico", "desconexion", "nota"], m.tipo)) { falla(donde + ".tipo no es válido."); return; }
      let nota = "";
      if (m.nota !== undefined && m.nota !== null) {
        if (typeof m.nota !== "string") { falla(donde + ".nota debe ser texto."); return; }
        nota = m.nota.replace(RE_CONTROL, " ").trim();
        if (nota.length > 120) { falla(donde + ".nota admite hasta 120 caracteres."); return; }
      }
      if (m.tipo === "tramo" && !["inicio", "practica", "cierre"].includes(nota)) { falla(donde + ": un tramo es inicio, practica o cierre."); return; }
      marcas.push({ t_s: r1(m.t_s), tipo: m.tipo, nota });
    });
  }
  out.marcas = marcas;

  if (x.nota === undefined || x.nota === null) out.nota = "";
  else if (typeof x.nota !== "string") { falla("«nota» debe ser texto."); out.nota = ""; }
  else {
    const t = x.nota.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/g, "").trim();
    if (t.length > 500) { falla("«nota» admite hasta 500 caracteres."); out.nota = ""; } else out.nota = t;
  }

  if (errores.length) return malo(errores);
  return { ok: true, errores: [], registro: out };
}

/**
 * Arma el registro de una medición a partir del resultado de `crearMedicionBanda`, y lo valida.
 * Una lectura simulada o una medición incompleta no se arma.
 * @param {{ resultado: object, practica_id: string, postura: string, respiracion: string, fecha?: string, hora?: string,
 *           ahora?: Date, id?: string, nota?: string, aparato?: string, autor?: string }} entrada
 * @returns {{ ok: boolean, errores: string[], registro: object|null }}
 */
export function armarMedicion(entrada) {
  const malo = (errores) => ({ ok: false, errores, registro: null });
  if (!esObjeto(entrada) || !esObjeto(entrada.resultado)) return malo(["Falta el resultado de la medición."]);
  const r = entrada.resultado;
  if (r.fuente === "simulada") return malo(["Una medición simulada no se guarda."]);
  if (r.fuente !== "polar") return malo(["La medición no viene de la banda."]);
  if (r.completa !== true || !esObjeto(r.inicio) || !esObjeto(r.cierre)) return malo([TEXTO_NO_SE_GUARDA_INCOMPLETA]);
  const ahora = entrada.ahora instanceof Date && !Number.isNaN(entrada.ahora.getTime()) ? entrada.ahora : new Date();
  const local = fechaHoraLocal(ahora);
  const iso = ahora.toISOString();
  const copia = (v) => ({ fc_media: v.fc_media, rmssd: v.rmssd, n_rr: v.n_rr, duracion_s: v.duracion_s });
  return validarMedicion({
    id: typeof entrada.id === "string" ? entrada.id : nuevoId(PREFIJO_MEDICION),
    creado: iso,
    modificado: iso,
    version: 1,
    autor: entrada.autor === "psicologo" ? "psicologo" : "persona",
    aparato: entrada.aparato,
    practica_id: entrada.practica_id,
    postura: entrada.postura,
    respiracion: entrada.respiracion,
    fecha: typeof entrada.fecha === "string" ? entrada.fecha : local.fecha,
    hora: typeof entrada.hora === "string" ? entrada.hora : local.hora,
    fuente: "banda",
    inicio: copia(r.inicio),
    cierre: copia(r.cierre),
    fiable: r.fiable === true ? "si" : "no",
    descartados: r.descartados,
    marcas: Array.isArray(r.marcas) ? r.marcas.slice(0, 100) : [],
    nota: entrada.nota,
  });
}

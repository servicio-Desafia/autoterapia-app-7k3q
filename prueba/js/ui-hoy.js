// ui-hoy.js · Pantallas Hoy, Línea de tiempo y Seguimiento (propietario: UI-PROCESO).
// ESPECIFICACION_PROCESO_APP, 3.2, 3.7 y 3.8. Todo texto entra con textContent. Sin red y sin almacenamiento.
// Las vistas reciben todo por el contexto: no importan storage.js ni escriben datos. Estas tres pantallas solo leen.
// No muestran niveles, proporciones, series de días, objetivos, flechas ni comparaciones entre periodos.
//
// Contexto que leen (ContextoProceso, 5.3). Todo lo que no se nombra como opcional es obligatorio:
//   datos(): Datos                      registros de práctica (diario, sesiones, sesion_corta, estudio, bienestar)
//   proceso(): DatosProceso             colecciones del proceso (plan, fase, tarea, cita, ...)
//   obtenerConfig(): Config
//   suscribirDatos(cb): () => void      opcional; también suscribirConfig(cb)
//   irA(ruta: string): void             opcional; las rutas están en RUTAS
//   crearMarcapasos(): HTMLElement      opcional; respiración de tres minutos
//   abrirTaller(id, extra): void        opcional; abre la hoja de una práctica del Taller (botón «Hacer la práctica»)
//   crearAyudaInmediata(): HTMLElement  opcional; si falta, la pantalla Hoy pone el texto y el contacto acordado
//   rol(): "persona" | "psicologo"      opcional; por defecto "persona"
//   ahora(): Date                       opcional; por defecto la hora del aparato
//
// Cada función montarX(contenedor, contexto) devuelve { destruir() }.

import { TEXTOS, ZONAS, ESCALA_BIENESTAR, conPsicologo } from "./datos.js";
import {
  hoy, sumarDias, num, ultimos, conteo, esCargaPesada, paraPsicologo, serieVFC, temasPorNivel,
  reglaPausa, normalizarConfig
} from "./logica.js";
import { vistaHoy, lineaDeTiempo, seguimientoVigente } from "./proceso.js";
import { vistaResultado } from "./instrumentos.js";
import { transicionValida, bloqueoPorPausa } from "./plan.js";
import { idDesdeReferencia } from "./taller.js";
import { conFocoConservado } from "./accesible.js";

/** Rutas que usan los botones. Si la navegación las nombra distinto, se cambian aquí y solo aquí. */
export const RUTAS = Object.freeze({
  diario: "diario",
  bienestar: "diario",
  agenda: "proceso/agenda",
  sesion: "proceso/sesion",
  plan: "proceso/plan",
  taller: "practica/taller"
});

/**
 * Respiración de tres minutos en «Hoy» cuando no hay pausa activa. Con pausa activa el botón siempre está.
 * Se publica apagada: se enciende solo con el visto del psicólogo (cambiar este valor y nada más).
 */
export const RESPIRACION_FUERA_DE_PAUSA = false;

export const TEXTO_SIN_NADA = "No hay nada agendado hoy.";
export const TEXTO_MAPA = "Esto ubica temas. No mide a la persona.";
export const TEXTO_LINEA = "Línea de tiempo del proceso. Muestra qué pasó y cuándo.";
export const TEXTO_SIN_PLAN = "Todavía no hay un plan de trabajo. Se arma con {psicologo}.";
export const TEXTO_PARA_LLEVAR = "Hay un tema para llevar a {psicologo}.";

const SVG_NS = "http://www.w3.org/2000/svg";
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const RE_MES = /^\d{4}-\d{2}$/;
const REGISTROS_PRACTICA = ["diario", "sesiones", "sesion_corta", "estudio", "bienestar"];
const AUTORES_VALIDOS = ["persona", "psicologo", "sistema"];
const SEMANAS = 4;

/** Clases de hito que ofrece el filtro por tipo. «practica» se controla con el interruptor. */
export const TIPOS_HITO = Object.freeze([
  ["ingreso", "Inicio del plan"],
  ["cierre_plan", "Cierre del plan"],
  ["cierre_fase", "Cierre de fase"],
  ["cita", "Citas"],
  ["sesion_psicologo", "Sesiones con {psicologo}"],
  ["conclusion", "Conclusiones"],
  ["recomendacion", "Recomendaciones"],
  ["entrega", "Entregas"],
  ["aplicacion_test", "Tests"],
  ["documento", "Documentos"]
]);

// ---------------------------------------------------------------------------
// Funciones puras (sin DOM)
// ---------------------------------------------------------------------------

const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const cad = (x) => (x === null || x === undefined ? "" : String(x));
const lista = (arr) => (Array.isArray(arr) ? arr.filter(esObjeto) : []);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** «10 de diciembre de 2026». Una fecha que no sirve se devuelve tal cual. */
export function fechaLarga(iso) {
  if (typeof iso !== "string" || !RE_FECHA.test(iso)) return cad(iso);
  const m = Number(iso.slice(5, 7));
  if (m < 1 || m > 12) return iso;
  return Number(iso.slice(8, 10)) + " de " + MESES[m - 1] + " de " + iso.slice(0, 4);
}

/** «diciembre de 2026» a partir de «2026-12». */
export function mesLargo(mes) {
  if (typeof mes !== "string" || !RE_MES.test(mes)) return cad(mes);
  const m = Number(mes.slice(5, 7));
  if (m < 1 || m > 12) return mes;
  return MESES[m - 1] + " de " + mes.slice(0, 4);
}

function horaDe(d) {
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

/** Citas confirmadas cuya hora ya pasó: falta anotar la sesión. Sin alerta, solo la lista. */
export function citasSinRegistrar(citas, ahora) {
  const d = ahora instanceof Date && !Number.isNaN(ahora.getTime()) ? ahora : new Date();
  const ahoraTexto = hoy(d) + " " + horaDe(d);
  return lista(citas)
    .filter((c) => c.estado === "confirmada" && RE_FECHA.test(cad(c.fecha)) && /^\d{2}:\d{2}$/.test(cad(c.hora)) &&
      c.fecha + " " + c.hora < ahoraTexto)
    .sort((a, b) => cmp(a.fecha + " " + a.hora + a.id, b.fecha + " " + b.hora + b.id));
}

/** Quién hizo el registro detrás de un hito: «persona», «psicologo», «sistema» o «» si no consta. */
export function autorDeHito(hito, proceso) {
  if (!esObjeto(hito) || !esObjeto(hito.vinculo)) return "";
  const col = hito.vinculo.coleccion;
  if (REGISTROS_PRACTICA.includes(col)) return "persona";
  const fila = lista(esObjeto(proceso) ? proceso[col] : []).find((x) => x.id === hito.vinculo.id);
  return fila && AUTORES_VALIDOS.includes(fila.autor) ? fila.autor : "";
}

/** Hitos filtrados por tipo y por autor. La fase y la práctica las resuelve lineaDeTiempo. */
export function filtrarHitos(hitos, proceso, filtros) {
  const f = esObjeto(filtros) ? filtros : {};
  return lista(hitos).filter((h) => {
    if (f.tipo && h.clase !== f.tipo) return false;
    if (f.autor && autorDeHito(h, proceso) !== f.autor) return false;
    return true;
  });
}

function mesDe(fecha) {
  return typeof fecha === "string" && RE_FECHA.test(fecha) ? fecha.slice(0, 7) : "";
}

/** Meses con registros de práctica (más reciente primero). Siempre incluye el mes de hoy. */
export function mesesDisponibles(datos, hoyISO) {
  const set = new Set([mesDe(hoyISO)].filter(Boolean));
  const d = esObjeto(datos) ? datos : {};
  for (const col of ["diario", "sesiones", "sesion_corta"]) {
    for (const x of lista(d[col])) {
      const m = mesDe(x.fecha);
      if (m) set.add(m);
    }
  }
  return Array.from(set).sort().reverse();
}

/**
 * Mapa de temas de un mes, el mismo del mapa de práctica. Los temas de carga pesada salen solo como
 * «para llevar»: sin nombre del tema y sin conteo.
 * Devuelve [{ zona: {id, nombre}, pesada: boolean, filas: [{ nivel, texto }] }] en el orden de ZONAS.
 */
export function mapaDelMes(datos, mes, hoyISO) {
  const d = esObjeto(datos) ? datos : {};
  const delMes = (arr) => lista(arr).filter((x) => mesDe(x.fecha) === mes);
  const filtrados = { diario: delMes(d.diario), sesiones: delMes(d.sesiones), sesion_corta: delMes(d.sesion_corta) };
  const temas = temasPorNivel(filtrados, 20000, hoyISO);
  return ZONAS.map((z) => {
    const pesada = z.id === "carga_pesada";
    const filas = [];
    for (const nivel of z.niveles) {
      const t = Object.prototype.hasOwnProperty.call(temas, nivel) ? temas[nivel] : [];
      if (!t.length) continue;
      if (pesada) filas.push({ nivel, texto: "tema para llevar" });
      else filas.push({ nivel, texto: (t.length === 1 ? "Un registro: " : t.length + " registros: ") + conteo(t).slice(0, 4).join(", ") });
    }
    return { zona: { id: z.id, nombre: z.nombre }, pesada, filas };
  });
}

function cargaPesadaDe(tipo, x) {
  if (tipo === "diario") return esCargaPesada(x.nivel);
  if (tipo === "sesiones") return esCargaPesada(x.nivel_inicial);
  return esCargaPesada(x.nivel) || esCargaPesada(x.nivel_aparecio);
}

/**
 * Temas de las últimas semanas, una semana por bloque, la más reciente primero.
 * Cada semana trae los conteos de `conteo` (sin los temas de carga pesada) y una marca «hayParaLlevar».
 * Una semana sin registros no sale.
 */
export function temasPorSemana(datos, hoyISO, semanas) {
  const d = esObjeto(datos) ? datos : {};
  const n = Number.isInteger(semanas) && semanas > 0 ? semanas : SEMANAS;
  const salida = [];
  for (let i = 0; i < n; i++) {
    const hasta = sumarDias(hoyISO, -7 * i);
    const desde = sumarDias(hasta, -6);
    const textos = [];
    let pesado = false;
    let hay = false;
    for (const [tipo, campo] of [["diario", "emocion"], ["sesiones", "tema"], ["sesion_corta", "tema"]]) {
      for (const x of lista(d[tipo])) {
        if (!RE_FECHA.test(cad(x.fecha)) || x.fecha < desde || x.fecha > hasta) continue;
        hay = true;
        if (cargaPesadaDe(tipo, x)) { pesado = true; continue; }
        const t = cad(x[campo]).trim();
        if (t) textos.push(t);
      }
    }
    if (!hay) continue;
    salida.push({ desde, hasta, conteos: conteo(textos), hayParaLlevar: pesado });
  }
  return salida;
}

/**
 * Líneas «Se repite» que calcula paraPsicologo. Si la emoción que se repite está en registros de carga
 * pesada, la línea dice solo que hay un tema para llevar.
 */
export function lineasSeRepite(datos, config, hoyISO) {
  const P = normalizarConfig(config).psicologo;
  const pesadas = new Set(
    ultimos(lista(esObjeto(datos) ? datos.diario : []), 30, hoyISO)
      .filter((x) => esCargaPesada(x.nivel))
      .map((x) => cad(x.emocion).trim().toLowerCase())
  );
  const salida = [];
  for (const l of paraPsicologo(datos, 30, hoyISO)) {
    if (!l.startsWith("Se repite:")) continue;
    const m = /^Se repite: (.*), \d+ veces$/.exec(l);
    if (m && pesadas.has(m[1].trim().toLowerCase())) salida.push(conPsicologo(TEXTO_PARA_LLEVAR, P));
    else salida.push(l);
  }
  return Array.from(new Set(salida));
}

/** Etiqueta en palabras de un valor de sueño o ánimo (1 a 5). Cualquier otro valor da «—». */
export function etiquetaBienestar(v) {
  const n = num(v);
  return n !== null && Number.isInteger(n) && n >= 1 && n <= 5 ? ESCALA_BIENESTAR[n - 1] : "—";
}

/** Sueño y ánimo por día, del más antiguo al más reciente, con su etiqueta. */
export function lineasBienestar(datos, hoyISO, dias) {
  const filas = ultimos(lista(esObjeto(datos) ? datos.bienestar : []), dias || 30, hoyISO)
    .filter((x) => RE_FECHA.test(cad(x.fecha)))
    .sort((a, b) => cmp(a.fecha + cad(a.id), b.fecha + cad(b.id)));
  return filas.map((x) => fechaLarga(x.fecha) + " · sueño: " + etiquetaBienestar(x.sueno) + " · ánimo: " + etiquetaBienestar(x.animo));
}

function recortar(texto, max) {
  const t = cad(texto).replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max).trimEnd() + "…" : t;
}

const ROTULO_OBJETO = {
  tarea: "Tarea", recomendacion: "Recomendación", conclusion: "Conclusión", sesion_psicologo: "Sesión", fase: "Fase", plan: "Plan"
};

function tituloDeObjeto(objeto, proceso) {
  const rotulo = ROTULO_OBJETO[objeto.coleccion] || "Registro";
  const fila = lista(esObjeto(proceso) ? proceso[objeto.coleccion] : []).find((x) => x.id === objeto.id);
  if (!fila) return rotulo;
  const base = objeto.coleccion === "tarea" || objeto.coleccion === "fase" || objeto.coleccion === "plan"
    ? fila.titulo
    : objeto.coleccion === "sesion_psicologo" ? fechaLarga(fila.fecha) : fila.texto;
  const t = recortar(base, 140);
  return t ? rotulo + ": " + t : rotulo;
}

/**
 * «Lo acordado»: cada seguimiento con el objeto al que se refiere, del más reciente al más antiguo.
 * `vigente` marca el último de cada objeto. Sin proporciones.
 */
export function lineasAcordado(proceso) {
  const segs = lista(esObjeto(proceso) ? proceso.seguimiento : []).filter((s) => esObjeto(s.objeto));
  segs.sort((a, b) => cmp(cad(b.fecha) + "|" + cad(b.creado) + "|" + cad(b.id), cad(a.fecha) + "|" + cad(a.creado) + "|" + cad(a.id)));
  return segs.map((s) => {
    const v = seguimientoVigente(segs, s.objeto);
    return {
      id: cad(s.id),
      fecha: cad(s.fecha),
      objeto: tituloDeObjeto(s.objeto, proceso),
      observacion: cad(s.observacion),
      siguientePaso: cad(s.siguiente_paso).trim(),
      fechaProxima: RE_FECHA.test(cad(s.fecha_proxima)) ? s.fecha_proxima : "",
      estado: s.estado === "atendido" ? "atendido" : "abierto",
      vigente: !!v && v.id === s.id
    };
  });
}

/** Conclusiones vigentes y resultados de test visibles para el rol, por fecha (la más reciente primero). */
export function lecturasDelPsicologo(proceso, config, rol) {
  const P = normalizarConfig(config).psicologo;
  const p = esObjeto(proceso) ? proceso : {};
  const items = [];
  const ALCANCE = { sesion: "Conclusión de la sesión", fase: "Conclusión de la fase", plan: "Conclusión del plan" };
  for (const c of lista(p.conclusion)) {
    if (c.estado === "reemplazada" || !RE_FECHA.test(cad(c.fecha))) continue;
    // Lo que escribió la persona en la sesión no es una lectura del psicólogo: ya está en Sesión y en la línea de tiempo.
    if (c.ingresada_por === "persona_en_sesion" || c.ingresada_por === "persona") continue;
    items.push({ fecha: c.fecha, id: cad(c.id), titulo: ALCANCE[c.alcance] || "Conclusión", lineas: [cad(c.texto)] });
  }
  const instrumentos = new Map(lista(p.instrumento).map((i) => [i.id, i]));
  for (const a of lista(p.aplicacion_test)) {
    const v = vistaResultado(a, normalizarConfig(config), rol === "psicologo" ? "psicologo" : "persona");
    if (!v.lineas.length) continue;
    const fecha = RE_FECHA.test(cad(a.fecha_respuesta)) ? a.fecha_respuesta : RE_FECHA.test(cad(a.fecha_asignada)) ? a.fecha_asignada : "";
    if (!fecha) continue;
    const ins = instrumentos.get(a.instrumento_id);
    items.push({ fecha, id: cad(a.id), titulo: "Test: " + (ins && cad(ins.nombre) ? cad(ins.nombre) : "cuestionario"), lineas: v.lineas.map((l) => conPsicologo(l, P)) });
  }
  return items.sort((a, b) => cmp(b.fecha + b.id, a.fecha + a.id));
}

/** Puntos de la gráfica de variación: la misma escala vertical para las dos series. */
export function puntosVariacion(serie, ancho, alto, margen) {
  const filas = Array.isArray(serie) ? serie : [];
  const n = filas.length;
  const validos = [];
  for (const f of filas) { validos.push(Number(f.basal), Number(f.cierre)); }
  const ok = validos.filter((x) => Number.isFinite(x));
  const min = ok.length ? Math.min(...ok) : 0;
  const max = ok.length ? Math.max(...ok) : 0;
  const rango = max - min;
  const utilX = ancho - 2 * margen;
  const utilY = alto - 2 * margen;
  const px = (i) => (n <= 1 ? ancho / 2 : margen + (i * utilX) / (n - 1));
  const py = (v) => (!Number.isFinite(v) || rango === 0 ? alto / 2 : alto - margen - ((v - min) / rango) * utilY);
  return {
    basal: filas.map((f, i) => [px(i), py(Number(f.basal))]),
    cierre: filas.map((f, i) => [px(i), py(Number(f.cierre))])
  };
}

// ---------------------------------------------------------------------------
// Ayudas de DOM
// ---------------------------------------------------------------------------

function el(doc, tag, clase, texto) {
  const e = doc.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined && texto !== null) e.textContent = texto;
  return e;
}

function agregar(padre, ...hijos) {
  for (const h of hijos) { if (h) padre.appendChild(h); }
  return padre;
}

function vaciar(nodo) { nodo.textContent = ""; }

function boton(doc, texto, clase, alClick) {
  const b = el(doc, "button", clase, texto);
  b.type = "button";
  if (alClick) b.addEventListener("click", alClick);
  return b;
}

function opcion(doc, valor, texto) {
  const o = el(doc, "option", null, texto);
  o.value = valor;
  return o;
}

function campoSelect(doc, rotulo, onChange) {
  const caja = el(doc, "label", "pro-campo");
  caja.appendChild(el(doc, "span", "pro-campo-rotulo", rotulo));
  const sel = el(doc, "select", "pro-select");
  sel.addEventListener("change", () => onChange(sel.value));
  caja.appendChild(sel);
  return { caja, sel };
}

function llenarSelect(doc, sel, opciones, valorActual) {
  vaciar(sel);
  for (const [v, t] of opciones) sel.appendChild(opcion(doc, v, t));
  const hay = opciones.some(([v]) => v === valorActual);
  const valor = hay ? valorActual : (opciones.length ? opciones[0][0] : "");
  sel.value = valor;
  return valor;
}

/** Lee del contexto sin que un fallo de la fuente rompa la pantalla. */
function leerContexto(contexto) {
  const seguro = (nombre, defecto) => {
    try { return typeof contexto[nombre] === "function" ? contexto[nombre]() : defecto; } catch { return defecto; }
  };
  const objeto = (v) => (esObjeto(v) ? v : {});
  const reloj = seguro("ahora", null);
  return {
    datos: objeto(seguro("datos", {})),
    proceso: objeto(seguro("proceso", {})),
    config: normalizarConfig(seguro("obtenerConfig", null)),
    rol: seguro("rol", "persona") === "psicologo" ? "psicologo" : "persona",
    ahora: reloj instanceof Date && !Number.isNaN(reloj.getTime()) ? reloj : new Date()
  };
}

function suscribir(contexto, repintar) {
  const bajas = [];
  for (const nombre of ["suscribirDatos", "suscribirConfig"]) {
    if (typeof contexto[nombre] !== "function") continue;
    try {
      const baja = contexto[nombre](() => repintar());
      if (typeof baja === "function") bajas.push(baja);
    } catch { /* sin suscripción, la pantalla se repinta al volver a montarla */ }
  }
  return () => { for (const b of bajas) { try { b(); } catch { /* ya estaba dada de baja */ } } };
}

function ir(contexto, ruta) {
  if (typeof contexto.irA === "function") contexto.irA(ruta);
}

function bloquePausa(doc, textos) {
  const caja = el(doc, "div", "pro-pausa aviso-neutro");
  for (const t of textos) caja.appendChild(el(doc, "p", "pro-pausa-texto", t));
  return caja;
}

// ---------------------------------------------------------------------------
// Hoy (3.2)
// ---------------------------------------------------------------------------

/** Id de la práctica del Taller ligada a una tarea de hoy, o null si no se debe ofrecer el botón. */
function practicaDeTarea(tarea, rol, pausa, contexto) {
  if (rol === "psicologo" || typeof contexto.abrirTaller !== "function") return null;
  const id = idDesdeReferencia(tarea.referencia);
  if (id === null) return null;
  if (bloqueoPorPausa(tarea, pausa) || !transicionValida("tarea", tarea.estado, "entregada", "persona")) return null;
  return id;
}

/** Bloque de vacío con el patrón de tres partes: qué es la pantalla, qué hace que aparezca algo y, si la persona puede, un botón. */
function bloqueVacio(doc, texto, queAparece, botonVacio) {
  const caja = el(doc, "div", "pro-vacio-caja");
  caja.appendChild(el(doc, "p", "pro-vacio vacio", texto));
  if (queAparece) caja.appendChild(el(doc, "p", "pro-nota pro-vacio-guia", queAparece));
  if (botonVacio) caja.appendChild(botonVacio);
  return caja;
}

export function montarHoy(contenedor, contexto, opciones) {
  const doc = contenedor.ownerDocument;
  const ajustes = esObjeto(opciones) ? opciones : {};
  // Sin opciones (como la monta la aplicación) manda la constante RESPIRACION_FUERA_DE_PAUSA.
  const respiracionFuera = typeof ajustes.respiracionFueraDePausa === "boolean" ? ajustes.respiracionFueraDePausa : RESPIRACION_FUERA_DE_PAUSA;
  let destruido = false;
  // La zona de respiración se conserva entre repintados para no reiniciar el ejercicio.
  const zonaRespiracion = el(doc, "div", "pro-respiracion");
  let respirando = false;
  let botonAhora = null;

  const rotuloAhora = () => (respirando ? "Detener" : "Respirar tres minutos");

  function alternarRespiracion() {
    if (respirando) {
      vaciar(zonaRespiracion);
      respirando = false;
    } else if (typeof contexto.crearMarcapasos === "function") {
      zonaRespiracion.appendChild(contexto.crearMarcapasos());
      respirando = true;
    }
    if (botonAhora) botonAhora.textContent = rotuloAhora();
  }

  function seccion(titulo) {
    const s = el(doc, "section", "pro-seccion");
    s.appendChild(el(doc, "h3", "pro-subtitulo", titulo));
    return s;
  }

  function pie(cfg) {
    const p = el(doc, "section", "pro-pie");
    if (typeof contexto.crearAyudaInmediata === "function") {
      p.appendChild(contexto.crearAyudaInmediata());
      return p;
    }
    p.appendChild(el(doc, "p", "pro-ayuda aviso-neutro", conPsicologo(TEXTOS.ayuda_inmediata, cfg.psicologo)));
    if (cfg.contacto_ayuda) p.appendChild(el(doc, "p", "pro-contacto", "Contacto acordado: " + cfg.contacto_ayuda));
    return p;
  }

  // Bloque «Ahora»: un toque y el marcapasos arranca en la misma pantalla. El mismo botón pasa a «Detener».
  function bloqueAhora() {
    const s = seccion("Ahora");
    s.className = "pro-seccion pro-ahora";
    botonAhora = boton(doc, rotuloAhora(), "btn pro-boton pro-principal", alternarRespiracion);
    agregar(s, botonAhora, zonaRespiracion);
    return s;
  }

  function pintar() {
    if (destruido) return;
    const { datos, proceso, config: cfg, rol, ahora } = leerContexto(contexto);
    const P = cfg.psicologo;
    const v = vistaHoy(datos, proceso, cfg, ahora);
    botonAhora = null;
    const raiz = el(doc, "div", "pro-raiz pro-hoy");
    raiz.appendChild(el(doc, "h2", "pro-titulo", "Hoy"));
    raiz.appendChild(el(doc, "p", "pro-fecha muted", fechaLarga(hoy(ahora))));

    // Pausa activa: texto de pausa y tres salidas. No se ofrece sesión profunda.
    if (v.pausa.pausa) {
      const caja = bloquePausa(doc, v.pausa.textos);
      const fila = el(doc, "div", "pro-acciones");
      agregar(fila,
        boton(doc, "Respirar tres minutos", "btn pro-boton pro-principal", alternarRespiracion),
        boton(doc, "Ir al diario", "btn ghost pro-boton", () => ir(contexto, RUTAS.diario)),
        boton(doc, "Ver agenda", "btn ghost pro-boton", () => ir(contexto, RUTAS.agenda)));
      caja.appendChild(fila);
      caja.appendChild(zonaRespiracion);
      raiz.appendChild(caja);
    }

    // Columna de acciones: Ahora, lo acordado para hoy, atajos y, si falta, el plan.
    const izquierda = el(doc, "div", "pro-col pro-col-acciones");
    // Columna de agenda: próxima cita, pendientes al abrir, para conversar y recomendaciones.
    const derecha = el(doc, "div", "pro-col pro-col-agenda");

    if (!v.pausa.pausa && respiracionFuera && typeof contexto.crearMarcapasos === "function") {
      izquierda.appendChild(bloqueAhora());
    }

    const pendientes = citasSinRegistrar(proceso.cita, ahora);
    const hayAlgo = !!v.proxima_cita || v.tareas_hoy.length > 0 || v.para_conversar.length > 0 ||
      v.recomendaciones_sin_responder.length > 0 || pendientes.length > 0;

    if (v.tareas_hoy.length) {
      const s = seccion(TEXTOS.rotulo_fecha_acordada + ": hoy");
      const ul = el(doc, "ul", "pro-lista pro-lista-tareas");
      for (const t of v.tareas_hoy) {
        const li = el(doc, "li", "pro-item pro-tarea");
        li.appendChild(el(doc, "span", "pro-tarea-titulo", cad(t.titulo)));
        const idPractica = practicaDeTarea(t, rol, v.pausa, contexto);
        if (idPractica !== null) {
          li.appendChild(boton(doc, "Hacer la práctica", "ghost pro-boton",
            () => contexto.abrirTaller(idPractica, { tarea_id: t.id, referencia: t.referencia })));
        }
        ul.appendChild(li);
      }
      s.appendChild(ul);
      izquierda.appendChild(s);
    }

    // Atajos de práctica. Con pausa activa ya están las tres salidas de arriba.
    if (v.ofrecer_sesion_profunda) {
      const s = el(doc, "section", "pro-seccion pro-atajos");
      s.appendChild(el(doc, "p", "pro-texto", TEXTOS.recordatorio_diario));
      const fila = el(doc, "div", "pro-acciones");
      agregar(fila,
        boton(doc, "Ir al diario", "btn pro-boton", () => ir(contexto, RUTAS.diario)),
        boton(doc, "Sueño y ánimo", "btn ghost pro-boton", () => ir(contexto, RUTAS.bienestar)),
        boton(doc, "Abrir el Taller", "btn ghost pro-boton", () => ir(contexto, RUTAS.taller)));
      s.appendChild(fila);
      izquierda.appendChild(s);
    }

    const planes = lista(proceso.plan);
    if (!planes.some((p) => p.estado === "activo" || p.estado === "en_pausa" || p.estado === "borrador")) {
      const s = el(doc, "section", "pro-seccion pro-sin-plan");
      s.appendChild(el(doc, "p", "pro-texto", conPsicologo(TEXTO_SIN_PLAN, P)));
      s.appendChild(boton(doc, "Ir a Plan y tareas", "btn ghost pro-boton", () => ir(contexto, RUTAS.plan)));
      izquierda.appendChild(s);
    }

    if (v.proxima_cita) {
      const c = v.proxima_cita;
      const s = seccion("Próxima cita");
      s.appendChild(el(doc, "p", "pro-texto pro-cita", "Próxima cita: " + fechaLarga(c.fecha) + ", " + c.hora + "."));
      s.appendChild(boton(doc, "Ver agenda", "btn ghost pro-boton", () => ir(contexto, RUTAS.agenda)));
      derecha.appendChild(s);
    }

    if (pendientes.length) {
      const s = seccion("Al abrir");
      const ul = el(doc, "ul", "pro-lista");
      for (const c of pendientes) {
        ul.appendChild(el(doc, "li", "pro-item", "Cita del " + fechaLarga(c.fecha) + ", " + c.hora + ": falta anotar la sesión."));
      }
      s.appendChild(ul);
      s.appendChild(boton(doc, "Anotar la sesión", "btn ghost pro-boton", () => ir(contexto, RUTAS.sesion)));
      derecha.appendChild(s);
    }

    if (v.para_conversar.length) {
      const s = seccion("Para conversar con " + P + ".");
      const ul = el(doc, "ul", "pro-lista");
      const h = hoy(ahora);
      let vencida = false;
      for (const t of v.para_conversar) {
        const pasada = RE_FECHA.test(cad(t.fecha_sugerida)) && t.fecha_sugerida < h;
        if (pasada) vencida = true;
        ul.appendChild(el(doc, "li", "pro-item", cad(t.titulo) + (pasada ? " · " + TEXTOS.rotulo_fecha_acordada + ": " + fechaLarga(t.fecha_sugerida) : "")));
      }
      s.appendChild(ul);
      if (vencida) s.appendChild(el(doc, "p", "nota pro-nota", TEXTOS.nota_fecha_acordada));
      derecha.appendChild(s);
    }

    if (v.recomendaciones_sin_responder.length) {
      const s = seccion("Recomendaciones sin responder");
      const ul = el(doc, "ul", "pro-lista");
      for (const r of v.recomendaciones_sin_responder) {
        ul.appendChild(el(doc, "li", "pro-item", recortar(r.texto, 200) + " · de " + P + ", " + fechaLarga(r.fecha)));
      }
      s.appendChild(ul);
      s.appendChild(boton(doc, "Ver recomendaciones", "btn ghost pro-boton", () => ir(contexto, RUTAS.plan)));
      derecha.appendChild(s);
    }

    if (!hayAlgo) {
      derecha.appendChild(bloqueVacio(doc, TEXTO_SIN_NADA,
        "Aquí aparecen la próxima cita, lo acordado para hoy y lo que queda para conversar con " + P + "."));
    }

    const columnas = el(doc, "div", "pro-columnas");
    if (izquierda.children.length) columnas.appendChild(izquierda);
    if (derecha.children.length) columnas.appendChild(derecha);
    raiz.appendChild(columnas);
    raiz.appendChild(pie(cfg));
    conFocoConservado(contenedor, () => {
      contenedor.textContent = "";
      contenedor.appendChild(raiz);
    });
  }

  pintar();
  const baja = suscribir(contexto, pintar);
  return {
    destruir() { destruido = true; baja(); vaciar(contenedor); }
  };
}

// ---------------------------------------------------------------------------
// Línea de tiempo (3.8)
// ---------------------------------------------------------------------------

export function montarLineaTiempo(contenedor, contexto) {
  const doc = contenedor.ownerDocument;
  let destruido = false;
  const filtro = { fase: "", tipo: "", autor: "", practica: false };

  const raiz = el(doc, "div", "pro-raiz pro-tiempo");
  raiz.appendChild(el(doc, "h2", "pro-titulo", "Línea de tiempo"));
  raiz.appendChild(el(doc, "p", "pro-texto pro-intro", TEXTO_LINEA));

  const controles = el(doc, "div", "pro-filtros");
  const cFase = campoSelect(doc, "Fase", (v) => { filtro.fase = v; pintarLinea(); });
  const cTipo = campoSelect(doc, "Tipo", (v) => { filtro.tipo = v; pintarLinea(); });
  const cAutor = campoSelect(doc, "Autor", (v) => { filtro.autor = v; pintarLinea(); });
  const etiquetaPractica = el(doc, "label", "pro-campo pro-interruptor");
  const casilla = el(doc, "input", "pro-casilla");
  casilla.type = "checkbox";
  casilla.checked = false;
  casilla.addEventListener("change", () => { filtro.practica = !!casilla.checked; pintarLinea(); });
  agregar(etiquetaPractica, casilla, el(doc, "span", "pro-campo-rotulo", "Incluir registros de práctica"));
  agregar(controles, cFase.caja, cTipo.caja, cAutor.caja, etiquetaPractica);
  const zona = el(doc, "div", "pro-zona-linea");
  agregar(raiz, controles, zona);
  contenedor.textContent = "";
  contenedor.appendChild(raiz);

  function llenarOpciones(proceso, cfg) {
    const P = cfg.psicologo;
    const fases = lista(proceso.fase).slice().sort((a, b) => (Number(a.orden) || 0) - (Number(b.orden) || 0) || cmp(cad(a.id), cad(b.id)));
    filtro.fase = llenarSelect(doc, cFase.sel,
      [["", "Todas las fases"], ...fases.map((f) => [cad(f.id), cad(f.titulo) || "Fase"])], filtro.fase);
    filtro.tipo = llenarSelect(doc, cTipo.sel,
      [["", "Todos los tipos"], ...TIPOS_HITO.map(([k, t]) => [k, conPsicologo(t, P)])], filtro.tipo);
    filtro.autor = llenarSelect(doc, cAutor.sel,
      [["", "Todos"], ["persona", "Tú"], ["psicologo", P], ["sistema", "Sistema"]], filtro.autor);
  }

  function pintarLinea() {
    if (destruido) return;
    const { datos, proceso, config: cfg } = leerContexto(contexto);
    const opciones = { fase_id: filtro.fase || undefined };
    if (filtro.practica) { opciones.conPractica = true; opciones.datos = datos; }
    const hitos = filtrarHitos(lineaDeTiempo(proceso, opciones), proceso, filtro);
    conFocoConservado(raiz, () => pintarHitos(hitos, cfg));
  }

  function pintarHitos(hitos, cfg) {
    vaciar(zona);
    if (!hitos.length) {
      const hayFiltro = !!(filtro.fase || filtro.tipo || filtro.autor);
      if (hayFiltro) {
        zona.appendChild(bloqueVacio(doc, "No hay hitos con estos filtros.", "Prueba con otra fase, otro tipo u otro autor.",
          boton(doc, "Quitar filtros", "btn ghost pro-boton", () => { filtro.fase = ""; filtro.tipo = ""; filtro.autor = ""; pintarTodo(); if (typeof cFase.sel.focus === "function") cFase.sel.focus(); })));
      } else {
        zona.appendChild(bloqueVacio(doc, "Todavía no hay hitos en la línea de tiempo.",
          "Aquí aparecen las citas, las sesiones, las conclusiones, las entregas y los documentos a medida que ocurren."));
      }
      return;
    }
    const ol = el(doc, "ol", "pro-linea");
    ol.setAttribute("aria-label", "Línea de tiempo del proceso, de lo más antiguo a lo más reciente");
    ol.setAttribute("tabindex", "0");
    for (const h of hitos) {
      const marca = h.clase === "practica";
      const li = el(doc, "li", "pro-hito pro-hito-" + h.clase + (marca ? " pro-hito-marca" : ""));
      li.appendChild(el(doc, "span", "pro-hito-fecha", fechaLarga(h.fecha) + (h.hora ? ", " + h.hora : "")));
      li.appendChild(el(doc, "span", "pro-hito-titulo", conPsicologo(cad(h.titulo), cfg.psicologo)));
      ol.appendChild(li);
    }
    zona.appendChild(ol);
    try { if (typeof ol.scrollWidth === "number") ol.scrollLeft = ol.scrollWidth; } catch { /* sin desplazamiento */ }
  }

  function pintarTodo() {
    if (destruido) return;
    const { proceso, config: cfg } = leerContexto(contexto);
    llenarOpciones(proceso, cfg);
    pintarLinea();
  }

  pintarTodo();
  const baja = suscribir(contexto, pintarTodo);
  return {
    destruir() { destruido = true; baja(); vaciar(contenedor); }
  };
}

// ---------------------------------------------------------------------------
// Seguimiento (3.7)
// ---------------------------------------------------------------------------

export function montarSeguimiento(contenedor, contexto) {
  const doc = contenedor.ownerDocument;
  let destruido = false;
  let mes = "";

  const raiz = el(doc, "div", "pro-raiz pro-seguimiento");
  raiz.appendChild(el(doc, "h2", "pro-titulo", "Seguimiento"));
  const zonaPausa = el(doc, "div", "pro-zona-pausa");
  raiz.appendChild(zonaPausa);
  raiz.appendChild(el(doc, "p", "pro-texto pro-intro", TEXTO_MAPA));

  let tituloLecturas = null;
  function contenedorSeccion(titulo) {
    const s = el(doc, "section", "pro-seccion");
    const h = el(doc, "h3", "pro-subtitulo", titulo);
    s.appendChild(h);
    const c = el(doc, "div", "pro-cuerpo");
    s.appendChild(c);
    raiz.appendChild(s);
    tituloLecturas = h;
    return c;
  }

  const zonaAcordado = contenedorSeccion("Lo acordado");
  const zonaRepite = contenedorSeccion("Temas que se repiten");
  const zonaMapa = contenedorSeccion("Mapa por mes");
  const selMes = campoSelect(doc, "Mes", (v) => { mes = v; pintarMapa(); });
  zonaMapa.appendChild(selMes.caja);
  const cuerpoMapa = el(doc, "div", "pro-mapa");
  zonaMapa.appendChild(cuerpoMapa);
  const zonaPulso = contenedorSeccion("Variación de pulso");
  const zonaBienestar = contenedorSeccion("Sueño y ánimo");
  const zonaLecturas = contenedorSeccion("Lecturas del psicólogo");

  contenedor.textContent = "";
  contenedor.appendChild(raiz);

  function vacio(texto, queAparece, botonVacio) { return bloqueVacio(doc, texto, queAparece, botonVacio); }

  function pintarAcordado(proceso, cfg) {
    vaciar(zonaAcordado);
    const filas = lineasAcordado(proceso);
    if (!filas.length) {
      zonaAcordado.appendChild(vacio("Todavía no hay seguimientos anotados.",
        "Aquí aparece lo que se acuerda con " + cfg.psicologo + " en cada tema, con su siguiente paso."));
      return;
    }
    for (const f of filas) {
      const caja = el(doc, "article", "pro-seg" + (f.vigente ? " pro-seg-vigente" : ""));
      caja.appendChild(el(doc, "p", "pro-seg-objeto", f.objeto));
      caja.appendChild(el(doc, "p", "pro-seg-fecha muted", fechaLarga(f.fecha) + " · " + (f.estado === "atendido" ? "atendido" : "abierto") + (f.vigente ? " · el más reciente de este tema" : "")));
      caja.appendChild(el(doc, "p", "pro-texto", f.observacion));
      if (f.siguientePaso) caja.appendChild(el(doc, "p", "pro-texto", "Siguiente paso: " + f.siguientePaso));
      if (f.fechaProxima) caja.appendChild(el(doc, "p", "pro-texto", "Fecha acordada: " + fechaLarga(f.fechaProxima)));
      zonaAcordado.appendChild(caja);
    }
  }

  function pintarRepite(datos, cfg, h) {
    vaciar(zonaRepite);
    const repite = lineasSeRepite(datos, cfg, h);
    if (repite.length) {
      const ul = el(doc, "ul", "pro-lista");
      for (const l of repite) ul.appendChild(el(doc, "li", "pro-item", l));
      zonaRepite.appendChild(ul);
    }
    const semanas = temasPorSemana(datos, h, SEMANAS);
    for (const s of semanas) {
      const caja = el(doc, "div", "pro-semana");
      caja.appendChild(el(doc, "p", "pro-semana-titulo", "Semana del " + fechaLarga(s.desde) + " al " + fechaLarga(s.hasta)));
      if (s.conteos.length) caja.appendChild(el(doc, "p", "pro-texto", s.conteos.join(", ")));
      if (s.hayParaLlevar) caja.appendChild(el(doc, "p", "pro-texto pro-para-llevar", conPsicologo(TEXTO_PARA_LLEVAR, cfg.psicologo)));
      zonaRepite.appendChild(caja);
    }
    if (!repite.length && !semanas.length) {
      zonaRepite.appendChild(vacio("Todavía no hay temas registrados en estas semanas.",
        "Aparecen cuando se anotan temas en el diario o en las sesiones.",
        boton(doc, "Ir al diario", "btn ghost pro-boton", () => ir(contexto, RUTAS.diario))));
    }
  }

  function pintarMapa() {
    if (destruido) return;
    const { datos, config: cfg, ahora } = leerContexto(contexto);
    const h = hoy(ahora);
    const meses = mesesDisponibles(datos, h);
    mes = llenarSelect(doc, selMes.sel, meses.map((m) => [m, mesLargo(m)]), mes || mesDe(h));
    vaciar(cuerpoMapa);
    const zonas = mapaDelMes(datos, mes, h);
    const hay = zonas.some((z) => z.filas.length);
    if (!hay) cuerpoMapa.appendChild(vacio("No hay temas ubicados en este mes.", "Se ubican a partir de los temas que se anotan en el diario y en las sesiones."));
    for (const z of zonas) {
      if (!z.filas.length) continue;
      const caja = el(doc, "div", "pro-zona" + (z.pesada ? " pro-zona-pesada" : ""));
      caja.appendChild(el(doc, "p", "pro-zona-nombre", z.zona.nombre));
      if (z.pesada) caja.appendChild(el(doc, "p", "nota pro-nota", conPsicologo(TEXTOS.carga_pesada_sin_practica, cfg.psicologo)));
      for (const f of z.filas) {
        const fila = el(doc, "div", "pro-fila-mapa");
        fila.appendChild(el(doc, "span", "pro-nivel", f.nivel));
        fila.appendChild(el(doc, "span", "pro-nivel-texto", f.texto));
        caja.appendChild(fila);
      }
      cuerpoMapa.appendChild(caja);
    }
  }

  function pintarPulso(datos) {
    vaciar(zonaPulso);
    const serie = serieVFC(datos.sesiones);
    if (serie.length < 2) {
      zonaPulso.appendChild(vacio("Todavía no hay dos sesiones con medición comparable.", "La variación aparece cuando hay dos sesiones con la misma medición."));
      zonaPulso.appendChild(el(doc, "p", "nota pro-nota", TEXTOS.nota_vfc));
      return;
    }
    const W = 600, H = 140, M = 14;
    const pts = puntosVariacion(serie, W, H, M);
    zonaPulso.appendChild(el(doc, "p", "nota pro-nota", "Variación personal, basal y cierre, por sesión"));
    const svg = doc.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.setAttribute("class", "pro-grafica");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Variación basal y de cierre por sesión");
    for (const [clave, punteado] of [["basal", false], ["cierre", true]]) {
      const pl = doc.createElementNS(SVG_NS, "polyline");
      pl.setAttribute("points", pts[clave].map((q) => q[0].toFixed(1) + "," + q[1].toFixed(1)).join(" "));
      pl.setAttribute("fill", "none");
      pl.setAttribute("stroke", "currentColor");
      pl.setAttribute("stroke-width", "2.5");
      if (punteado) pl.setAttribute("stroke-dasharray", "6 5");
      svg.appendChild(pl);
      for (const q of pts[clave]) {
        const c = doc.createElementNS(SVG_NS, "circle");
        c.setAttribute("cx", q[0].toFixed(1));
        c.setAttribute("cy", q[1].toFixed(1));
        c.setAttribute("r", "3");
        c.setAttribute("fill", punteado ? "none" : "currentColor");
        c.setAttribute("stroke", "currentColor");
        svg.appendChild(c);
      }
    }
    zonaPulso.appendChild(svg);
    const ley = el(doc, "p", "pro-leyenda muted", "Línea continua: basal. Línea punteada: cierre.");
    zonaPulso.appendChild(ley);
    zonaPulso.appendChild(el(doc, "p", "nota pro-nota", TEXTOS.nota_vfc));
  }

  function pintarBienestar(datos, h) {
    vaciar(zonaBienestar);
    const filas = lineasBienestar(datos, h, 30);
    if (!filas.length) {
      zonaBienestar.appendChild(vacio("Sin registros de sueño y ánimo en los últimos treinta días.",
        "Aparecen cuando se anota el sueño y el ánimo del día.",
        boton(doc, "Anotar sueño y ánimo", "btn ghost pro-boton", () => ir(contexto, RUTAS.bienestar))));
      return;
    }
    const ul = el(doc, "ul", "pro-lista");
    for (const l of filas) ul.appendChild(el(doc, "li", "pro-item", l));
    zonaBienestar.appendChild(ul);
  }

  function pintarLecturas(proceso, cfg, rol) {
    vaciar(zonaLecturas);
    tituloLecturas.textContent = "Lecturas de " + cfg.psicologo;
    const items = lecturasDelPsicologo(proceso, cfg, rol);
    if (!items.length) {
      zonaLecturas.appendChild(vacio("Todavía no hay lecturas para mostrar.",
        "Aparecen las conclusiones y los resultados de tests que " + cfg.psicologo + " decide mostrar."));
      return;
    }
    for (const it of items) {
      const caja = el(doc, "article", "pro-lectura");
      caja.appendChild(el(doc, "p", "pro-lectura-titulo", it.titulo));
      caja.appendChild(el(doc, "p", "pro-seg-fecha muted", fechaLarga(it.fecha)));
      for (const l of it.lineas) caja.appendChild(el(doc, "p", "pro-texto", l));
      zonaLecturas.appendChild(caja);
    }
  }

  function pintar() {
    if (destruido) return;
    const { datos, proceso, config: cfg, rol, ahora } = leerContexto(contexto);
    const h = hoy(ahora);
    vaciar(zonaPausa);
    const pausa = reglaPausa(datos, cfg, h);
    if (pausa.pausa) zonaPausa.appendChild(bloquePausa(doc, pausa.textos));
    conFocoConservado(raiz, () => {
      pintarAcordado(proceso, cfg);
      pintarRepite(datos, cfg, h);
      pintarMapa();
      pintarPulso(datos);
      pintarBienestar(datos, h);
      pintarLecturas(proceso, cfg, rol);
    });
  }

  pintar();
  const baja = suscribir(contexto, pintar);
  return {
    destruir() { destruido = true; baja(); vaciar(contenedor); }
  };
}

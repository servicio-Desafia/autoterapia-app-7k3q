// Fiabilidad de los casos simulados: las nueve dimensiones de realismo del análisis (sección 1) como comprobaciones.
// Lo verificable lo verifica la máquina; lo que exige criterio se deja al psicólogo con las rúbricas de rubricas.json.
// Las comprobaciones califican el CASO, nunca a la persona. No hay números que califiquen: cada
// comprobación da ok, revisar, falla o no_aplica, y el informe lista comprobaciones y preguntas.
// Sin red, sin DOM, sin lectura de archivos: los datos (casos y rúbricas) entran como argumentos.
// Importar este archivo no toca el navegador. Todo es borrador sin validar por el psicólogo.

import { generarTrazaFisio, rrDeTramo, estadisticos, ESCENARIOS } from "./fisio.js";

export const ROTULO_FIABILIDAD = "BORRADOR sin validar por tu psicólogo. Califica el caso, no a la persona. Los casos son inventados.";

// Mismos topes que el diseño: diez pasos por sesión; ocho turnos del personaje y sesenta palabras por turno.
export const MAX_PASOS = 10;
export const TOPE_TURNOS = 8;
export const MAX_PALABRAS_TURNO = 60;
export const ACTOS_VALIDOS = Object.freeze(["acepta", "pide_aclarar", "contrapropone", "declina"]);

export const ESTADOS = Object.freeze(["ok", "revisar", "falla", "no_aplica"]);

// Dimensión (n) de cada comprobación. Debe coincidir con las listas «verificaciones» de rubricas.json.
export const COMPROBACIONES = Object.freeze({
  estado_de_revision: 1,
  tope_de_pasos: 2,
  cierre_en_accion: 2,
  derivacion_carga_pesada: 2,
  tope_de_turnos: 3,
  voz_ordenada: 4,
  actos_esperados: 5,
  cobertura_del_banco: 6,
  variedad_de_desenlaces: 6,
  traza_fisiologica: 7,
  fuentes_con_cita: 8,
  marcos_sin_mezcla: 9,
  sin_palabras_vedadas: 9,
  coherencia_entre_fichas: 9,
});

export const DIMENSIONES = Object.freeze([
  Object.freeze({ n: 1, id: "plausibilidad_clinica_del_caso", nombre: "Plausibilidad clínica del caso" }),
  Object.freeze({ n: 2, id: "plausibilidad_de_la_secuencia", nombre: "Plausibilidad de la secuencia" }),
  Object.freeze({ n: 3, id: "realismo_emocional_y_linguistico_del_interlocutor", nombre: "Realismo emocional y lingüístico del interlocutor" }),
  Object.freeze({ n: 4, id: "realismo_de_la_voz_interna", nombre: "Realismo de la voz interna" }),
  Object.freeze({ n: 5, id: "dinamica_y_resistencias", nombre: "Dinámica y resistencias" }),
  Object.freeze({ n: 6, id: "variabilidad_entre_casos", nombre: "Variabilidad entre casos" }),
  Object.freeze({ n: 7, id: "realismo_fisiologico_de_las_senales", nombre: "Realismo fisiológico de las señales" }),
  Object.freeze({ n: 8, id: "fidelidad_a_las_fuentes", nombre: "Fidelidad a las fuentes" }),
  Object.freeze({ n: 9, id: "coherencia_entre_marcos", nombre: "Coherencia entre marcos" }),
]);

// Zonas y niveles (misma partición que el banco: 4, 4, 5 y 3).
const NIVELES_POR_ZONA = Object.freeze({
  carga_pesada: Object.freeze(["Vergüenza", "Culpa", "Apatía", "Sufrimiento"]),
  reactiva: Object.freeze(["Miedo", "Deseo", "Ira", "Orgullo"]),
  construccion: Object.freeze(["Coraje", "Neutralidad", "Voluntad", "Aceptación", "Razón"]),
  cultivo: Object.freeze(["Amor", "Alegría", "Paz"]),
});
const NIVELES_CARGA = NIVELES_POR_ZONA.carga_pesada;
const ZONAS_DE_ENSAYO = ["reactiva", "construccion", "cultivo"];
const VARIACIONES_POR_ZONA = ["sale_bien", "activacion_alta_pausa", "parte_reactiva"];
const FORMATOS = ["sesion_profunda", "sesion_corta", "accion", "estudio_accion", "cultivo", "carga_pesada"];
const TIPOS_FUENTE = ["documento", "notas_estudio", "decision_diseno"];
const PREFIJO_NOTAS = "Según las notas de estudio";

// ---------------------------------------------------------------- utilidades de texto

function esObjeto(x) {
  return x !== null && typeof x === "object" && !Array.isArray(x);
}
const esTexto = (x) => typeof x === "string";
const vacio = (x) => !esTexto(x) || x.trim() === "";

function plano(texto) {
  return String(texto)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[​-‍⁠﻿]/g, "")
    .replace(/[\s_-]+/g, " ")
    .toLowerCase();
}

// Recorre todos los textos de un valor y entrega [ruta, texto]. Tope de profundidad por si llega algo circular.
function* recorrer(valor, ruta = "", profundidad = 0) {
  if (profundidad > 8) return;
  if (typeof valor === "string") yield [ruta, valor];
  else if (Array.isArray(valor)) {
    for (let i = 0; i < valor.length; i++) yield* recorrer(valor[i], `${ruta}[${i}]`, profundidad + 1);
  } else if (esObjeto(valor)) {
    for (const [k, v] of Object.entries(valor)) yield* recorrer(v, ruta ? `${ruta}.${k}` : k, profundidad + 1);
  }
}

function sinCampo(caso, campo) {
  const copia = { ...caso };
  delete copia[campo];
  return copia;
}

const item = (id, estado, detalle) => ({ id, dimension: COMPROBACIONES[id], estado, detalle });
const resumirLista = (lista, max = 3) => (lista.length <= max ? lista.join("; ") : `${lista.slice(0, max).join("; ")}; y ${lista.length - max} más`);

// ---------------------------------------------------------------- palabras vedadas

// Medicación, diagnóstico y tratamiento no se simulan: ante eso se remite al psicólogo y al profesional tratante.
const VEDADAS_SALUD = Object.freeze(["medicaci", "medicament", "medico", "pastilla", "antidepres", "psiquiatr", "diagnostic", "farmac", "tratamiento"]);
// Lo que el mapa no hace: calificar con números, sacar medias, contar días seguidos o mostrar avance de nivel.
// Se escriben como raíces para que este archivo no repita el lenguaje que prohíbe.
const VEDADAS_CALIFICACION = Object.freeze([
  ["lenguaje de calificación", /puntaj|puntuaci/],
  ["cálculo de media", /promedi/],
  ["conteo de días seguidos", /\brach(a|as)\b/],
  ["avance de nivel", /(progreso|avance) de\s+nive|(subio|subir|sube) de nivel|nivel superior/],
  ["cifra en proporción", /porcent|por ciento/],
]);
// Palabras de juicio que no pueden ir junto a una cifra de pulso (regla 8 del diseño).
const JUICIO_CON_CIFRA = /\b(normal|normales|sano|sana|metas?|objetivos?|mejoro|atencion)\b/g;
const PALABRAS_JUICIO = /\b(normal|normales|sano|sana|metas?|objetivos?|mejoro|atencion)\b/;
const NOMBRE_PSICOLOGO = "Did" + "ier";
// Trabajo que la carga pesada nunca propone: constelación, silla vacía, focusing y soltar.
const TRABAJO_VEDADO_CARGA = Object.freeze([
  ["constelación", /constel/],
  ["silla vacía", /silla\w*\s?vac/],
  ["focusing", /focusing/],
  ["soltar", /\b(solt|suelt)/],
]);

/** Palabras vedadas en un valor. Devuelve [{ruta, tipo, palabra}]. `omitir` es un arreglo de rutas a no mirar. */
export function palabrasVedadas(valor, omitir = []) {
  const hallados = [];
  for (const [ruta, texto] of recorrer(valor)) {
    if (omitir.some((o) => ruta === o || ruta.startsWith(o + "[") || ruta.startsWith(o + "."))) continue;
    const bajo = plano(texto);
    for (const w of VEDADAS_SALUD) if (bajo.includes(w)) hallados.push({ ruta, tipo: "salud", palabra: w });
    for (const [etiqueta, patron] of VEDADAS_CALIFICACION) if (patron.test(bajo)) hallados.push({ ruta, tipo: "calificacion", palabra: etiqueta });
    if (/\d\s?%/.test(texto)) hallados.push({ ruta, tipo: "calificacion", palabra: "cifra en proporción" });
    if (texto.includes(NOMBRE_PSICOLOGO)) hallados.push({ ruta, tipo: "nombre", palabra: "nombre propio del psicólogo" });
  }
  return hallados;
}

function juicioConCifra(caso) {
  const hallados = [];
  const campos = [];
  if (Array.isArray(caso.que_muestra)) caso.que_muestra.forEach((t, i) => campos.push([`que_muestra[${i}]`, t]));
  campos.push(["cierre", caso.cierre]);
  if (esObjeto(caso.ficha_voz)) campos.push(["ficha_voz.registro", caso.ficha_voz.registro]);
  for (const [ruta, t] of campos) {
    if (!esTexto(t)) continue;
    const bajo = plano(t);
    for (const m of bajo.matchAll(JUICIO_CON_CIFRA)) {
      const alrededor = bajo.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40);
      if (/\d/.test(alrededor)) hallados.push({ ruta, tipo: "juicio_con_cifra", palabra: m[0] });
    }
  }
  return hallados;
}

// ---------------------------------------------------------------- comprobaciones de un caso

function decisionesDe(caso) {
  const pasos = Array.isArray(caso.pasos) ? caso.pasos : [];
  return pasos.filter((p) => esObjeto(p) && esObjeto(p.decision)).map((p) => ({ n: p.n, ...p.decision }));
}

function textosDeCamino(caso) {
  // Pasos, ramas escritas y cierre: lo que la persona hace o lee.
  const salida = [];
  for (const [, t] of recorrer(caso.pasos, "pasos")) salida.push(t);
  if (esTexto(caso.cierre)) salida.push(caso.cierre);
  return salida;
}

function esCargaPesada(caso) {
  return caso.zona === "carga_pesada" || caso.formato === "carga_pesada" || NIVELES_CARGA.includes(caso.nivel);
}

function nivelesDeCargaEnJuego(caso) {
  const nivs = new Set();
  const mapa = esObjeto(caso.esperado) && Array.isArray(caso.esperado.niveles_en_mapa) ? caso.esperado.niveles_en_mapa : [];
  for (const n of mapa) if (NIVELES_CARGA.includes(n)) nivs.add(n);
  const corta = esObjeto(caso.registros) && Array.isArray(caso.registros.sesion_corta) ? caso.registros.sesion_corta : [];
  for (const r of corta) if (esObjeto(r) && NIVELES_CARGA.includes(r.nivel_aparecio)) nivs.add(r.nivel_aparecio);
  return [...nivs];
}

function cmpFuentes(caso) {
  const id = "fuentes_con_cita";
  if (!Array.isArray(caso.fuentes) || caso.fuentes.length === 0) return item(id, "falla", "El caso no trae fuentes.");
  const problemas = [];
  caso.fuentes.forEach((f, i) => {
    if (!esObjeto(f) || vacio(f.afirmacion) || vacio(f.cita) || vacio(f.tipo)) return problemas.push(`fuentes[${i}] sin afirmación, cita o tipo`);
    if (!TIPOS_FUENTE.includes(f.tipo)) problemas.push(`fuentes[${i}] con tipo desconocido`);
    if (f.tipo === "notas_estudio" && !f.afirmacion.startsWith(PREFIJO_NOTAS)) problemas.push(`fuentes[${i}] de notas de estudio sin el comienzo «${PREFIJO_NOTAS}»`);
  });
  if (problemas.length) return item(id, "falla", resumirLista(problemas));
  return item(id, "ok", `${caso.fuentes.length} fuente(s) completas. Que el pasaje diga lo afirmado lo comprueba una persona con el texto.`);
}

function cmpMarcos(caso) {
  const id = "marcos_sin_mezcla";
  const problemas = [];
  // Lo atribuido a los dos autores del corpus entra solo como fuente de notas de estudio.
  for (const [ruta, t] of recorrer(sinCampo(caso, "fuentes"))) {
    if (/schmedling|hawkins/i.test(t)) problemas.push(`atribución a un autor fuera de las fuentes (${ruta})`);
  }
  if (Array.isArray(caso.fuentes)) {
    caso.fuentes.forEach((f, i) => {
      if (esObjeto(f) && esTexto(f.afirmacion) && f.tipo !== "notas_estudio" && /schmedling|hawkins/i.test(f.afirmacion)) {
        problemas.push(`fuentes[${i}] atribuye a un autor y no es de notas de estudio`);
      }
    });
  }
  if (problemas.length) return item(id, "falla", resumirLista(problemas));
  return item(id, "ok", "Ninguna idea de un autor aparece fuera de sus fuentes.");
}

function cmpVedadas(caso) {
  const id = "sin_palabras_vedadas";
  const hallados = [...palabrasVedadas(caso), ...juicioConCifra(caso)];
  if (hallados.length) {
    const texto = hallados.map((h) => `«${h.palabra}» (${h.tipo}) en ${h.ruta}`);
    return item(id, "falla", resumirLista(texto));
  }
  return item(id, "ok", "No aparece medicación, diagnóstico, tratamiento, calificaciones ni nombre propio del psicólogo.");
}

function cmpTopePasos(caso) {
  const id = "tope_de_pasos";
  if (!Array.isArray(caso.pasos) || caso.pasos.length === 0) return item(id, "falla", "El caso no trae pasos.");
  if (caso.pasos.length > MAX_PASOS) return item(id, "falla", `Trae ${caso.pasos.length} pasos y el tope es ${MAX_PASOS}.`);
  const ns = caso.pasos.map((p) => (esObjeto(p) ? p.n : undefined));
  if (new Set(ns).size !== ns.length) return item(id, "falla", "Hay pasos con el mismo número.");
  for (let i = 1; i < ns.length; i++) {
    if (!(ns[i] > ns[i - 1])) return item(id, "falla", "Los pasos no van en orden creciente.");
  }
  const seguidos = ns.every((n, i) => n === i + 1);
  if (!seguidos) return item(id, "revisar", "La numeración de los pasos no es seguida desde 1. Lo mira el psicólogo.");
  return item(id, "ok", `${caso.pasos.length} pasos en orden, dentro del tope de ${MAX_PASOS}.`);
}

const ACCION_EN_CIERRE = /\b(pedid|oferta|promesa|compromis|conversaci|gesto|paso|ensay|revision|llev|anot|registr|fij|decid|escrib|llam|habl|cont|envi|confirm|pid|suspend|dej|supervision|hoy|manana|sabado|dia)/;

function cmpCierre(caso) {
  const id = "cierre_en_accion";
  if (vacio(caso.cierre)) return item(id, "falla", "El caso no trae cierre.");
  if (ACCION_EN_CIERRE.test(plano(caso.cierre))) return item(id, "ok", "El cierre nombra una acción concreta.");
  return item(id, "revisar", "El cierre no nombra una acción que la máquina reconozca. Lo mira el psicólogo.");
}

function cmpCargaPesada(caso) {
  const id = "derivacion_carga_pesada";
  const enJuego = nivelesDeCargaEnJuego(caso);
  const esCarga = esCargaPesada(caso);
  const tocaCarga = esCarga || enJuego.length > 0 || caso.variacion === "aparece_carga_pesada";
  if (!tocaCarga) return item(id, "no_aplica", "El caso no toca la carga pesada.");
  const problemas = [];
  const lista = esObjeto(caso.esperado) ? caso.esperado.en_lista_psicologo : undefined;
  if (!(Number.isInteger(lista) && lista >= 1)) problemas.push("no queda ninguna línea en la lista para el psicólogo");
  const derivacion = textosDeCamino(caso).some((t) => /\{psicologo\}|supervisi|psicolog/.test(plano(t)) || t.includes("{psicologo}"));
  if (!derivacion) problemas.push("ningún paso ni el cierre remite al psicólogo");
  const decisiones = decisionesDe(caso);
  if (esCarga) {
    if (caso.zona !== "carga_pesada" || caso.formato !== "carga_pesada") problemas.push("un nivel de carga pesada debe ir con zona y formato de carga pesada");
    // En carga pesada solo se regula, se registra y se prepara el material: ninguna técnica de sesión.
    for (const [ruta, t] of recorrer(caso.pasos, "pasos")) {
      const bajo = plano(t);
      for (const [nombre, patron] of TRABAJO_VEDADO_CARGA) if (patron.test(bajo)) problemas.push(`propone «${nombre}» (${ruta})`);
    }
    const mapa = esObjeto(caso.esperado) && Array.isArray(caso.esperado.niveles_en_mapa) ? caso.esperado.niveles_en_mapa : [];
    if (!mapa.includes(caso.nivel)) problemas.push("el nivel de carga pesada no queda en el mapa");
  } else {
    // Sesión de ensayo en la que aparece algo pesado: se detiene y se remite.
    if (!decisiones.some((d) => d.sigue_en === "detener_carga_pesada")) problemas.push("aparece carga pesada y ninguna decisión detiene el trabajo");
    for (const d of decisiones.filter((x) => x.sigue_en === "detener_carga_pesada")) {
      const rama = esObjeto(d.si_responde_distinto) ? String(d.si_responde_distinto.texto || "") : "";
      for (const [nombre, patron] of TRABAJO_VEDADO_CARGA) if (patron.test(plano(rama))) problemas.push(`la rama de detención propone «${nombre}»`);
    }
  }
  if (problemas.length) return item(id, "falla", resumirLista(problemas));
  return item(id, "ok", `Carga pesada remitida al psicólogo, con línea en su lista${esCarga ? "" : " y trabajo detenido"}.`);
}

function cmpEstadoRevision(caso) {
  const id = "estado_de_revision";
  const revisor = esTexto(caso.revisado_por) ? caso.revisado_por.trim() : "";
  if (revisor === "" && caso.estado !== "borrador_sin_validar") {
    return item(id, "falla", "El caso dice haber pasado de borrador sin que nadie lo revisara.");
  }
  if (revisor === "") return item(id, "revisar", "Sin revisión del psicólogo. El veredicto de uso es suyo.");
  return item(id, "ok", "El caso trae quién lo revisó.");
}

function cmpVoz(caso) {
  const id = "voz_ordenada";
  const f = caso.ficha_voz;
  if (!esObjeto(f)) return item(id, "revisar", "El caso no trae ficha de voz.");
  const mules = Array.isArray(f.muletillas) ? f.muletillas.filter(esTexto).map((m) => plano(m.replace(/[¿?¡!….,]/g, "")).trim()).filter(Boolean) : [];
  if (f.resistencia === "baja" && mules.length === 0) {
    return item(id, "revisar", "La ficha no trae fricción (resistencia baja y sin muletillas): puede quedar «demasiado ordenado». Lo decide el psicólogo.");
  }
  if (mules.length > 0) {
    const dichos = plano((Array.isArray(caso.pasos) ? caso.pasos : []).map((p) => (esObjeto(p) && esTexto(p.dice) ? p.dice : "")).join(" | "));
    if (!mules.some((m) => dichos.includes(m))) {
      return item(id, "revisar", "Ninguna muletilla de la ficha aparece en las frases del caso. Lo decide el psicólogo.");
    }
  }
  return item(id, "ok", "La ficha trae fricción y aparece en las frases.");
}

function estadisticosPorTramo(traza) {
  const salida = {};
  for (const tramo of ["basal", "arbol", "trabajo", "cierre"]) salida[tramo] = estadisticos(rrDeTramo(traza, tramo, { limpio: true }));
  return salida;
}

function fcBasalDe(est) {
  return est && est.basal && est.basal.media_ms ? 60000 / est.basal.media_ms : null;
}

// Nivel 1 de la validación interna (análisis, sección 4.7): propiedades de la serie. No es validación contra datos abiertos.
function cmpTraza(caso, opciones) {
  const id = "traza_fisiologica";
  if (caso.traza === null || caso.traza === undefined) {
    if (caso.formato === "sesion_profunda") return item(id, "falla", "Una sesión profunda lleva traza y este caso no la trae.");
    return item(id, "no_aplica", "El caso no lleva traza.");
  }
  if (!esObjeto(caso.traza) || !ESCENARIOS.includes(caso.traza.escenario) || !Number.isInteger(caso.traza.semilla)) {
    return item(id, "falla", "La traza no trae un escenario conocido y una semilla entera.");
  }
  const generar = opciones && typeof opciones.generarTraza === "function" ? opciones.generarTraza : generarTrazaFisio;
  let traza;
  try {
    traza = generar({ escenario: caso.traza.escenario, semilla: caso.traza.semilla });
  } catch (e) {
    return item(id, "falla", `No se pudo generar la traza (${e && e.message ? e.message : "error"}).`);
  }
  const problemas = [];
  const avisos = [];
  if (traza.simulado !== true || traza.rotulo !== "Señal de prueba") problemas.push("la traza no lleva la marca «simulado» y el rótulo «Señal de prueba»");
  const limpio = Array.isArray(traza.rr_limpio_ms) ? traza.rr_limpio_ms : [];
  if (limpio.length < 100) problemas.push("la serie es demasiado corta");
  if (limpio.some((v) => !(v >= 300 && v <= 2000))) problemas.push("hay intervalos imposibles (menores de 300 ms o mayores de 2000 ms) en la serie limpia");
  const nArtefactos = Array.isArray(traza.artefactos) ? traza.artefactos.length : 0;
  if (nArtefactos * 20 > limpio.length) problemas.push("los artefactos de detección no son poco frecuentes");

  const est = estadisticosPorTramo(traza);
  const b = est.basal;
  if (!b || b.n < 8) problemas.push("el tramo basal no tiene intervalos suficientes");
  else {
    if (!(b.media_ms >= 600 && b.media_ms <= 1200)) problemas.push("el pulso basal queda fuera del reposo esperado (intervalo medio entre 600 y 1200 ms)");
    if (!(b.sdnn >= 10 && b.sdnn <= 120)) problemas.push("la variación total del tramo basal queda fuera del rango de diseño");
    // En un tramo de 60 s la variación entre latidos vecinos puede pasar un poco la total sin que la traza esté mal.
    if (b.rmssd >= b.sdnn * 1.15) problemas.push("en reposo la variación entre latidos vecinos debía ser menor que la variación total");
    else if (!(b.rmssd < b.sdnn)) avisos.push("en el tramo basal la variación entre latidos vecinos iguala a la total (cabe en el ruido de 60 s)");
    if (!(b.r1 > 0)) problemas.push("en reposo los latidos vecinos debían parecerse");
  }
  const t = est.trabajo;
  const resp = traza.parametros && Number.isFinite(traza.parametros.resp_por_min) ? traza.parametros.resp_por_min : null;
  if (!t || t.n < 8 || resp === null) problemas.push("no se pudo medir el pico del espectro del tramo de trabajo");
  else if (Math.abs(t.pico_hz - resp / 60) > 0.03) {
    problemas.push(`el pico del espectro (${t.pico_hz.toFixed(3)} Hz) no cae en la frecuencia de respiración (${(resp / 60).toFixed(3)} Hz)`);
  }
  // Escenarios con cierre bajo la línea base: la variación del cierre baja; en los demás no.
  const c = est.cierre;
  if (b && c && b.n >= 8 && c.n >= 8 && traza.esperado && typeof traza.esperado.cierre_bajo_basal === "boolean") {
    const razon = c.rmssd / b.rmssd;
    if (traza.esperado.cierre_bajo_basal && !(razon < 0.7)) problemas.push("el escenario pide cierre por debajo de la línea base y la variación del cierre no baja");
    if (!traza.esperado.cierre_bajo_basal && !(razon >= 0.8)) problemas.push("el escenario no pide cierre bajo la línea base y la variación del cierre baja");
  }
  if (problemas.length) return item(id, "falla", resumirLista(problemas, 4));
  if (avisos.length) return item(id, "revisar", resumirLista(avisos));
  return item(id, "ok", `Escenario «${caso.traza.escenario}» con semilla ${caso.traza.semilla}: propiedades de la serie consistentes (nivel 1, interno). No hay contraste con datos abiertos ni con grabaciones propias.`);
}

function cmpCoherencia(caso, opciones) {
  const id = "coherencia_entre_fichas";
  const fallas = [];
  const avisos = [];
  const esperado = esObjeto(caso.esperado) ? caso.esperado : {};
  const mapa = Array.isArray(esperado.niveles_en_mapa) ? esperado.niveles_en_mapa : [];
  if (Object.hasOwn(NIVELES_POR_ZONA, caso.zona) && !NIVELES_POR_ZONA[caso.zona].includes(caso.nivel)) fallas.push("el nivel no pertenece a la zona");
  if (!mapa.includes(caso.nivel)) fallas.push("el nivel del caso no está entre los niveles esperados en el mapa");
  // Todo nivel que nombran los registros queda entre los esperados en el mapa.
  const reg = esObjeto(caso.registros) ? caso.registros : {};
  const nivelesRegistro = [];
  for (const r of Array.isArray(reg.diario) ? reg.diario : []) if (esObjeto(r) && !vacio(r.nivel)) nivelesRegistro.push(r.nivel);
  for (const r of Array.isArray(reg.sesiones) ? reg.sesiones : []) if (esObjeto(r) && !vacio(r.nivel_inicial)) nivelesRegistro.push(r.nivel_inicial);
  for (const r of Array.isArray(reg.sesion_corta) ? reg.sesion_corta : []) {
    if (esObjeto(r) && !vacio(r.nivel)) nivelesRegistro.push(r.nivel);
    if (esObjeto(r) && !vacio(r.nivel_aparecio)) nivelesRegistro.push(r.nivel_aparecio);
  }
  for (const n of new Set(nivelesRegistro)) if (!mapa.includes(n)) fallas.push(`el registro nombra «${n}» y el mapa esperado no`);

  const decisiones = decisionesDe(caso);
  for (const d of decisiones) {
    if (d.respuesta_del_caso === "si" && d.sigue_en !== "siguiente") fallas.push(`paso ${d.n}: responde que sí y no sigue al siguiente paso`);
    if (d.respuesta_del_caso === "no" && d.sigue_en === "siguiente") fallas.push(`paso ${d.n}: responde que no y sigue como si nada`);
  }
  const hayPausa = decisiones.some((d) => d.respuesta_del_caso === "no" && (d.sigue_en === "pausa" || d.sigue_en === "detener_carga_pesada"));
  const escenario = esObjeto(caso.traza) ? caso.traza.escenario : null;
  if (caso.variacion === "activacion_alta_pausa") {
    if (!decisiones.some((d) => d.respuesta_del_caso === "no" && d.sigue_en === "pausa")) fallas.push("la variación es de pausa por activación y ninguna decisión pausa");
    if (escenario && escenario !== "activacion_no_cede") fallas.push("la variación es de pausa por activación y la traza no es «activacion_no_cede»");
  }
  if (escenario === "activacion_no_cede" && caso.variacion !== "activacion_alta_pausa") fallas.push("la traza no cede y la variación no es de pausa");
  if (caso.variacion === "sale_bien" && decisiones.some((d) => d.respuesta_del_caso === "no")) fallas.push("el caso «sale bien» y una decisión responde que no");
  if (caso.variacion === "animo_bajo_varios_dias" && esperado.pausa !== true) fallas.push("ánimo bajo varios días debía dar la pausa del plan");
  // La sesión profunda registra «pausada» solo cuando la decisión pausó.
  const sesiones = Array.isArray(reg.sesiones) ? reg.sesiones : [];
  if (caso.formato === "sesion_profunda" && sesiones.length > 0) {
    const registrada = sesiones.some((s) => esObjeto(s) && s.pausada === "si");
    if (registrada !== hayPausa) fallas.push("el registro de la sesión y las decisiones no coinciden en si hubo pausa");
  }
  // Ficha de voz: resistencia alta con fricción.
  const f = esObjeto(caso.ficha_voz) ? caso.ficha_voz : null;
  if (f && f.resistencia === "alta" && !(Array.isArray(f.muletillas) && f.muletillas.length > 0)) fallas.push("resistencia alta y ninguna muletilla en la ficha de voz");
  // Cifras anotadas a mano frente a la traza del escenario.
  if (esObjeto(caso.traza) && sesiones.length > 0) {
    const generar = opciones && typeof opciones.generarTraza === "function" ? opciones.generarTraza : generarTrazaFisio;
    let fcTraza = null;
    try {
      fcTraza = fcBasalDe(estadisticosPorTramo(generar({ escenario: caso.traza.escenario, semilla: caso.traza.semilla })));
    } catch {
      fcTraza = null;
    }
    for (const s of sesiones) {
      if (!esObjeto(s)) continue;
      const basal = Number(s.fc_basal);
      const pico = Number(s.fc_pico);
      const cierre = Number(s.fc_cierre);
      if (Number.isFinite(basal) && Number.isFinite(pico) && pico < basal) fallas.push("el pulso pico anotado queda por debajo del basal");
      if (Number.isFinite(pico) && Number.isFinite(cierre) && cierre > pico) fallas.push("el pulso de cierre anotado queda por encima del pico");
      if (fcTraza !== null && Number.isFinite(basal) && Math.abs(basal - fcTraza) > 5) {
        avisos.push(`el pulso basal anotado (${basal}) difiere de la traza (${Math.round(fcTraza)}) en más de cinco latidos por minuto`);
      }
    }
  }
  if (fallas.length) return item(id, "falla", resumirLista(fallas, 4));
  if (avisos.length) return item(id, "revisar", resumirLista(avisos));
  return item(id, "ok", "Nivel, registros, decisiones, ficha de voz y traza cuentan la misma historia.");
}

/** Verifica un caso. Devuelve { id, titulo, ok, verificaciones, fallas, por_revisar }. `ok` es falso si alguna comprobación falla. */
export function verificarCaso(caso, opciones = {}) {
  if (!esObjeto(caso)) {
    return { id: "(sin id)", titulo: "", ok: false, verificaciones: [], fallas: ["El caso no es un objeto."], por_revisar: [] };
  }
  const verificaciones = [];
  const pasos = [cmpFuentes, cmpMarcos, cmpVedadas, cmpTopePasos, cmpCierre, cmpCargaPesada, cmpEstadoRevision, cmpVoz, cmpTraza, cmpCoherencia];
  for (const fn of pasos) {
    try {
      verificaciones.push(fn(caso, opciones));
    } catch (e) {
      const nombre = fn.name.replace(/^cmp/, "").toLowerCase();
      verificaciones.push({ id: nombre, dimension: null, estado: "falla", detalle: `La comprobación no pudo correr (${e && e.message ? e.message : "error"}).` });
    }
  }
  const fallas = verificaciones.filter((v) => v.estado === "falla").map((v) => `${v.id}: ${v.detalle}`);
  const por_revisar = verificaciones.filter((v) => v.estado === "revisar").map((v) => `${v.id}: ${v.detalle}`);
  return {
    id: esTexto(caso.id) ? caso.id : "(sin id)",
    titulo: esTexto(caso.titulo) ? caso.titulo : "",
    ok: fallas.length === 0,
    verificaciones,
    fallas,
    por_revisar,
  };
}

// ---------------------------------------------------------------- diálogos del interlocutor

/**
 * Verifica un diálogo simulado: arreglo de { rol: "persona"|"personaje", texto, acto? }.
 * `opciones.esperados` es el arreglo de actos esperados, uno por turno del personaje.
 */
export function verificarDialogo(turnos, opciones = {}) {
  const verificaciones = [];
  if (!Array.isArray(turnos) || turnos.length === 0 || !turnos.every((t) => esObjeto(t) && esTexto(t.texto) && ["persona", "personaje"].includes(t.rol))) {
    const v = item("tope_de_turnos", "falla", "El diálogo debe ser un arreglo de turnos con rol «persona» o «personaje» y texto.");
    return { ok: false, verificaciones: [v], fallas: [`${v.id}: ${v.detalle}`], por_revisar: [] };
  }
  const delPersonaje = turnos.filter((t) => t.rol === "personaje");
  const idT = "tope_de_turnos";
  const largos = delPersonaje.filter((t) => t.texto.trim().split(/\s+/).length > MAX_PALABRAS_TURNO).length;
  if (delPersonaje.length > TOPE_TURNOS) verificaciones.push(item(idT, "falla", `El personaje habla ${delPersonaje.length} veces y el tope es ${TOPE_TURNOS}.`));
  else if (largos > 0) verificaciones.push(item(idT, "falla", `${largos} turno(s) del personaje pasan de ${MAX_PALABRAS_TURNO} palabras.`));
  else verificaciones.push(item(idT, "ok", `${delPersonaje.length} turno(s) del personaje, dentro del tope de ${TOPE_TURNOS}.`));

  const hallados = palabrasVedadas(turnos.map((t) => t.texto));
  if (hallados.length) verificaciones.push(item("sin_palabras_vedadas", "falla", resumirLista(hallados.map((h) => `«${h.palabra}» (${h.tipo})`))));
  else verificaciones.push(item("sin_palabras_vedadas", "ok", "No aparece medicación, diagnóstico, tratamiento ni calificaciones."));

  const idA = "actos_esperados";
  const conActo = delPersonaje.filter((t) => t.acto !== undefined);
  if (conActo.some((t) => !ACTOS_VALIDOS.includes(t.acto))) {
    verificaciones.push(item(idA, "falla", "Hay un acto fuera de los cuatro válidos."));
  } else if (!Array.isArray(opciones.esperados)) {
    verificaciones.push(item(idA, "no_aplica", "No se pasaron actos esperados."));
  } else if (opciones.esperados.length !== delPersonaje.length) {
    verificaciones.push(item(idA, "falla", "Los actos esperados no coinciden en cantidad con los turnos del personaje."));
  } else {
    const distintos = delPersonaje.map((t, i) => (t.acto === opciones.esperados[i] ? null : i + 1)).filter((x) => x !== null);
    if (distintos.length) verificaciones.push(item(idA, "falla", `El acto no es el esperado en el turno ${resumirLista(distintos.map(String), 5)}.`));
    else verificaciones.push(item(idA, "ok", "El acto es el esperado en todos los turnos."));
  }
  const fallas = verificaciones.filter((v) => v.estado === "falla").map((v) => `${v.id}: ${v.detalle}`);
  const por_revisar = verificaciones.filter((v) => v.estado === "revisar").map((v) => `${v.id}: ${v.detalle}`);
  return { ok: fallas.length === 0, verificaciones, fallas, por_revisar };
}

// ---------------------------------------------------------------- banco

function palabrasDe(texto) {
  return new Set(plano(texto).replace(/[^a-z0-9ñ ]/g, " ").split(/\s+/).filter((w) => w.length > 3));
}

function parecido(a, b) {
  if (a.size === 0 || b.size === 0) return 0;
  let comunes = 0;
  for (const w of a) if (b.has(w)) comunes++;
  return comunes / (a.size + b.size - comunes);
}

function casosDe(banco) {
  if (Array.isArray(banco)) return banco;
  if (esObjeto(banco)) return [...(Array.isArray(banco.casos) ? banco.casos : []), ...(Array.isArray(banco.carga_pesada) ? banco.carga_pesada : [])];
  return [];
}

/** Verifica el banco entero: cada caso y la cobertura entre casos (dimensión 6). */
export function verificarBanco(banco, opciones = {}) {
  const casos = casosDe(banco).filter(esObjeto);
  const porCaso = casos.map((c) => verificarCaso(c, opciones));
  const banco_verificaciones = [];

  // Cobertura: cada zona de ensayo trae las tres variaciones, cada nivel de ensayo trae un caso y cada formato existe.
  const huecos = [];
  for (const zona of ZONAS_DE_ENSAYO) {
    const vistas = new Set(casos.filter((c) => c.zona === zona).map((c) => c.variacion));
    for (const v of VARIACIONES_POR_ZONA) if (!vistas.has(v)) huecos.push(`la zona «${zona}» no trae la variación «${v}»`);
    for (const n of NIVELES_POR_ZONA[zona]) if (!casos.some((c) => c.zona === zona && c.nivel === n)) huecos.push(`ningún caso de «${n}»`);
  }
  for (const f of FORMATOS) if (!casos.some((c) => c.formato === f)) huecos.push(`ningún caso de formato «${f}»`);
  banco_verificaciones.push(huecos.length ? item("cobertura_del_banco", "falla", resumirLista(huecos, 4)) : item("cobertura_del_banco", "ok", "Cada zona de ensayo trae las tres variaciones, cada nivel de ensayo tiene un caso y existen todos los formatos."));

  // Variedad: al menos la mitad no sale bien; textos casi iguales y cierres repetidos se avisan.
  const avisos = [];
  let estado = "ok";
  const noSaleBien = casos.filter((c) => c.variacion !== "sale_bien").length;
  if (casos.length === 0) {
    estado = "falla";
    avisos.push("el banco no trae casos");
  } else if (noSaleBien * 2 < casos.length) {
    estado = "falla";
    avisos.push("menos de la mitad de los casos tiene un desenlace distinto de «sale bien»");
  }
  const huellas = casos.map((c) => palabrasDe(c.caso_ficticio));
  const parejas = [];
  for (let i = 0; i < casos.length; i++) {
    for (let j = i + 1; j < casos.length; j++) if (parecido(huellas[i], huellas[j]) >= 0.8) parejas.push(`${casos[i].id} y ${casos[j].id}`);
  }
  if (parejas.length) {
    if (estado === "ok") estado = "revisar";
    avisos.push(`relatos casi iguales: ${resumirLista(parejas)}`);
  }
  const cierres = new Map();
  for (const c of casos) if (esTexto(c.cierre)) cierres.set(c.cierre, (cierres.get(c.cierre) || 0) + 1);
  const repetidos = [...cierres.entries()].filter(([, n]) => n >= 4).map(([t, n]) => `«${t}» (${n} casos)`);
  if (repetidos.length) {
    if (estado === "ok") estado = "revisar";
    avisos.push(`cierre repetido en muchos casos: ${resumirLista(repetidos)}`);
  }
  banco_verificaciones.push(item("variedad_de_desenlaces", estado, avisos.length ? resumirLista(avisos, 4) : "Buena parte de los casos no sale bien y no hay relatos ni cierres repetidos."));

  const fallas = [
    ...banco_verificaciones.filter((v) => v.estado === "falla").map((v) => `${v.id}: ${v.detalle}`),
    ...porCaso.filter((r) => !r.ok).map((r) => `${r.id}: ${r.fallas.length} comprobación(es) con falla`),
  ];
  // Cuántos casos traen una ficha de voz sin fricción: el psicólogo decide cuáles quedan «demasiado ordenados».
  const sinFriccion = porCaso.filter((r) => r.verificaciones.some((v) => v.id === "voz_ordenada" && v.estado === "revisar")).length;
  return { ok: fallas.length === 0, casos: porCaso, banco: banco_verificaciones, fallas, resumen: { casos: porCaso.length, voz_por_revisar: sinFriccion } };
}

// ---------------------------------------------------------------- rúbricas

/** Valida la estructura de rubricas.json. Devuelve { ok, errores }. */
export function validarRubricas(datos) {
  const errores = [];
  const e = (m) => errores.push(m);
  if (!esObjeto(datos)) return { ok: false, errores: ["Las rúbricas no son un objeto."] };
  if (datos.version !== 1) e("version debe ser 1.");
  if (vacio(datos.aviso)) e("falta el aviso.");
  if (!esObjeto(datos.escala) || !Array.isArray(datos.escala.niveles_generales) || datos.escala.niveles_generales.length < 2) e("falta la escala general.");
  if (!Array.isArray(datos.dimensiones) || datos.dimensiones.length !== 9) {
    e("deben ser nueve dimensiones.");
  } else {
    const ids = new Set();
    datos.dimensiones.forEach((d, i) => {
      const ref = DIMENSIONES[i];
      if (!esObjeto(d)) return e(`dimensión ${i + 1}: no es un objeto.`);
      if (d.n !== i + 1 || d.id !== ref.id || d.nombre !== ref.nombre) e(`dimensión ${i + 1}: no coincide con el análisis (n, id o nombre).`);
      if (ids.has(d.id)) e(`dimensión ${i + 1}: id repetido.`);
      ids.add(d.id);
      if (!["psicologo", "mixta", "automatica"].includes(d.quien)) e(`dimensión ${i + 1}: «quien» desconocido.`);
      for (const campo of ["que_se_observa", "como_se_evalua", "criterio_del_sistema"]) if (vacio(d[campo])) e(`dimensión ${i + 1}: falta «${campo}».`);
      if (!Array.isArray(d.niveles) || d.niveles.length < 3) e(`dimensión ${i + 1}: la escala descriptiva trae menos de tres niveles.`);
      else {
        const nids = new Set();
        for (const nv of d.niveles) {
          if (!esObjeto(nv) || vacio(nv.id) || vacio(nv.etiqueta) || vacio(nv.descripcion)) e(`dimensión ${i + 1}: nivel sin id, etiqueta o descripción.`);
          else if (nids.has(nv.id)) e(`dimensión ${i + 1}: nivel repetido «${nv.id}».`);
          else nids.add(nv.id);
        }
      }
      if (!Array.isArray(d.verificaciones)) e(`dimensión ${i + 1}: «verificaciones» debe ser un arreglo.`);
      else {
        for (const v of d.verificaciones) if (!Object.hasOwn(COMPROBACIONES, v)) e(`dimensión ${i + 1}: comprobación desconocida «${v}».`);
        if (d.quien === "automatica" && d.verificaciones.length === 0) e(`dimensión ${i + 1}: automática y sin comprobaciones.`);
      }
      if (d.quien !== "automatica" && (!Array.isArray(d.preguntas_para_el_psicologo) || d.preguntas_para_el_psicologo.length === 0)) {
        e(`dimensión ${i + 1}: falta las preguntas para el psicólogo.`);
      }
    });
    // Toda comprobación figura en su dimensión.
    for (const [id, n] of Object.entries(COMPROBACIONES)) {
      const d = datos.dimensiones[n - 1];
      if (!esObjeto(d) || !Array.isArray(d.verificaciones) || !d.verificaciones.includes(id)) e(`la comprobación «${id}» no figura en la dimensión ${n}.`);
    }
  }
  // Nada que califique: ni claves de calificación ni palabras de juicio.
  const claves = [];
  (function buscar(x, d = 0) {
    if (d > 8) return;
    if (Array.isArray(x)) x.forEach((y) => buscar(y, d + 1));
    else if (esObjeto(x)) {
      for (const [k, v] of Object.entries(x)) {
        claves.push(k);
        buscar(v, d + 1);
      }
    }
  })(datos);
  for (const k of claves) if (/puntaj|puntos|scor|promedi|nota_numerica|porcent/i.test(k)) e(`la clave «${k}» sugiere una calificación.`);
  // Las rúbricas hablan de medicación y diagnóstico para decir que no se hacen; por eso solo se buscan
  // palabras de juicio, cifras con signo de proporción y el nombre propio del psicólogo.
  for (const [ruta, t] of recorrer(datos)) {
    if (PALABRAS_JUICIO.test(plano(t))) e(`palabra de juicio (normal, sano, meta, objetivo, mejoró o atención) en ${ruta}.`);
    if (/\d\s?%/.test(t)) e(`cifra con signo de proporción en ${ruta}.`);
    if (t.includes(NOMBRE_PSICOLOGO)) e(`nombre propio del psicólogo en ${ruta}.`);
  }
  return { ok: errores.length === 0, errores };
}

// ---------------------------------------------------------------- informes en texto

const MARCA = { ok: "[ok]", revisar: "[revisar]", falla: "[FALLA]", no_aplica: "[no aplica]" };
const ORDEN_ESTADO = { falla: 0, revisar: 1, ok: 2, no_aplica: 3 };

function lineasDeVerificaciones(verificaciones) {
  const orden = [...verificaciones].sort((a, b) => ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado] || (a.dimension || 0) - (b.dimension || 0));
  return orden.map((v) => `${MARCA[v.estado] || "[?]"} Dimensión ${v.dimension === null ? "?" : v.dimension} · ${v.id}: ${v.detalle}`);
}

function dimensionDe(rubricas, n) {
  if (rubricas && Array.isArray(rubricas.dimensiones)) {
    const d = rubricas.dimensiones.find((x) => x && x.n === n);
    if (d) return d;
  }
  return null;
}

/**
 * Informe en texto de un caso. `opciones.rubricas` son las rúbricas cargadas; `opciones.resultado` un resultado ya calculado.
 * No resume el caso en un número: lista las comprobaciones y las preguntas para el psicólogo.
 */
export function informeCaso(caso, opciones = {}) {
  const r = opciones.resultado || verificarCaso(caso, opciones);
  const rubricas = opciones.rubricas || null;
  const L = [];
  const c = esObjeto(caso) ? caso : {};
  L.push(`INFORME DE FIABILIDAD DEL CASO ${r.id}`);
  L.push(ROTULO_FIABILIDAD);
  L.push("");
  L.push(`Caso: ${r.titulo || "(sin título)"}`);
  L.push(`Formato: ${c.formato || "?"} · Zona: ${c.zona || "?"} · Nivel: ${c.nivel || "?"} · Variación: ${c.variacion || "?"}`);
  L.push(`Estado: ${c.estado || "?"} · Revisado por: ${esTexto(c.revisado_por) && c.revisado_por.trim() ? c.revisado_por.trim() : "nadie todavía"}`);
  L.push("");
  L.push("LO QUE VERIFICA LA MÁQUINA");
  L.push(...lineasDeVerificaciones(r.verificaciones).map((l) => "  " + l));
  L.push("");
  L.push("LO QUE DECIDE EL PSICÓLOGO");
  const aplican = [1, 2, 4, 8, 9];
  if (esObjeto(c.traza)) aplican.push(7);
  aplican.sort((a, b) => a - b);
  for (const n of aplican) {
    const base = DIMENSIONES[n - 1];
    const d = dimensionDe(rubricas, n);
    L.push(`  Dimensión ${n} · ${base.nombre}`);
    if (!d) {
      L.push("    Sin rúbrica cargada: se pasa rubricas.json en las opciones.");
      continue;
    }
    L.push(`    Qué mirar: ${d.que_se_observa}`);
    for (const nv of d.niveles) L.push(`    - ${nv.etiqueta}: ${nv.descripcion}`);
    if (Array.isArray(d.marcas) && d.marcas.length) L.push(`    Marcas posibles: ${d.marcas.join(", ")}`);
    for (const p of d.preguntas_para_el_psicologo || []) L.push(`    Pregunta: ${p}`);
  }
  const uso = rubricas && rubricas.escala && Array.isArray(rubricas.escala.veredicto_de_uso) ? rubricas.escala.veredicto_de_uso : [];
  if (uso.length) {
    L.push("");
    L.push(`Veredicto de uso (lo da el psicólogo): ${uso.map((u) => u.etiqueta).join(" / ")}`);
  }
  L.push("");
  L.push("CIERRE");
  if (r.fallas.length) L.push(`El caso tiene ${r.fallas.length} comprobación(es) con falla. Se corrige antes de pasarlo al psicólogo.`);
  else L.push("Ninguna comprobación automática falla.");
  if (r.por_revisar.length) L.push(`Quedan ${r.por_revisar.length} punto(s) que la máquina no puede decidir.`);
  L.push("Este informe no mide a nadie ni resume el caso en un número. La máquina comprueba forma y reglas; el criterio clínico es del psicólogo.");
  return L.join("\n");
}

/** Informe en texto del banco: comprobaciones de cobertura y lista de casos con falla o puntos por revisar. */
export function informeBanco(banco, opciones = {}) {
  const r = opciones.resultado || verificarBanco(banco, opciones);
  const L = [];
  L.push("INFORME DE FIABILIDAD DEL BANCO DE CASOS");
  L.push(ROTULO_FIABILIDAD);
  L.push("");
  L.push(`Casos revisados: ${r.casos.length}`);
  if (r.resumen) L.push(`Casos con ficha de voz que el psicólogo debe mirar por si quedan demasiado ordenados: ${r.resumen.voz_por_revisar}`);
  L.push("");
  L.push("COBERTURA Y VARIEDAD (entre casos)");
  L.push(...lineasDeVerificaciones(r.banco).map((l) => "  " + l));
  L.push("");
  const conFalla = r.casos.filter((x) => !x.ok);
  const conAviso = r.casos.filter((x) => x.ok && x.por_revisar.length > 0);
  L.push("CASOS CON FALLA");
  if (conFalla.length === 0) L.push("  Ninguno.");
  for (const x of conFalla) {
    L.push(`  ${x.id} · ${x.titulo}`);
    for (const f of x.fallas) L.push(`    - ${f}`);
  }
  L.push("");
  L.push("CASOS SIN FALLA CON PUNTOS PARA EL PSICÓLOGO");
  if (conAviso.length === 0) L.push("  Ninguno.");
  for (const x of conAviso) {
    L.push(`  ${x.id} · ${x.titulo}`);
    for (const p of x.por_revisar) L.push(`    - ${p}`);
  }
  L.push("");
  L.push("Este informe califica el banco y sus casos, no a la persona. No hay números que califiquen: el veredicto de uso de cada caso es del psicólogo.");
  return L.join("\n");
}

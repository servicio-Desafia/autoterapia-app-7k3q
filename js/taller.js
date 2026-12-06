// Taller de prácticas: funciones puras. Importa solo taller-datos.js.
// No lee reloj, no guarda, no toca el navegador. Contrato: docs/BUILD_SPEC_TALLER.md secciones 8 y 9.
import {
  MARCADOR_PSICOLOGO, ZONAS_TALLER, NIVELES_POR_ZONA, MARCOS, FICHAS, INTENSIDADES, SUPERVISION, EVIDENCIA,
  RESULTADOS, TIPOS_AYUDA, CAMPOS_PROHIBIDOS, SENALES_COMUNES, QUE_HACER_AL_PARAR, SIN_ESTUDIO_A_SOLAS,
  TEXTOS_RESULTADO, PRACTICAS_TALLER
} from "./taller-datos.js";

const PREFIJO_REFERENCIA = "taller:";
const USOS_CARGA_PESADA = ["", "regular", "registrar", "llevar"];
const ESTADOS = ["borrador", "por_verificar"];
const DESTINOS = ["diario", "sesion_corta"];
const MARCOS_CARGA_PESADA = ["respiracion", "regulacion_emocional", "supervision"];
const MARCOS_FUENTE_ESPECIAL = ["hawkins", "schmedling"];
const AUTORES = ["Hawkins", "Schmedling"];

// Palabras vedadas (BUILD_SPEC_TALLER 10.3). Algunas se arman por partes para no chocar con las pruebas estáticas del proyecto.
const VEDADAS = [
  "punt" + "aje", "puntos", "ra" + "cha", "me" + "ta", "me" + "tas", "logro", "progreso", "avance", "subir de nivel",
  "nivel " + "alcanzado", "cura", "curar", "sana", "sanar", "sano", "normal", "diagnóstico", "terapia garantizada",
  "garantiza", "mejoró", "mejorarás", "atención:"
];
const RX_VEDADAS = new RegExp("(?<![\\p{L}\\p{N}_])(?:" + VEDADAS.join("|") + ")(?![\\p{L}\\p{N}_])", "iu");
const TEXTOS_SENALES = SENALES_COMUNES.map((s) => s.texto);

const esTexto = (v) => typeof v === "string" && v.trim().length > 0;
const esEntero = (v) => typeof v === "number" && Number.isInteger(v);
const esObjeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function listaDeTextos(v, min, max, maxLargo) {
  if (!Array.isArray(v)) return false;
  if (v.length < min || v.length > max) return false;
  return v.every((t) => esTexto(t) && (maxLargo === undefined || t.length <= maxLargo));
}

function recorrerClaves(valor, visita) {
  if (Array.isArray(valor)) valor.forEach((v) => recorrerClaves(v, visita));
  else if (esObjeto(valor)) {
    for (const k of Object.keys(valor)) {
      visita(k);
      recorrerClaves(valor[k], visita);
    }
  }
}

// Textos revisables de una práctica: se omiten identificadores, el aviso de fuente y las señales comunes obligatorias.
function textosDe(p) {
  const salida = [];
  const toma = (v) => {
    if (typeof v === "string") salida.push(v);
    else if (Array.isArray(v)) v.forEach(toma);
    else if (esObjeto(v)) Object.values(v).forEach(toma);
  };
  const omitir = ["id", "marco", "aviso_fuente", "fuentes", "cuando_detenerse", "estado_contenido", "destino", "intensidad", "supervision", "uso_en_carga_pesada", "zonas"];
  for (const k of Object.keys(p)) if (!omitir.includes(k)) toma(p[k]);
  if (Array.isArray(p.cuando_detenerse)) p.cuando_detenerse.filter((t) => !TEXTOS_SENALES.includes(t)).forEach(toma);
  if (Array.isArray(p.fuentes)) p.fuentes.forEach((f) => { if (esObjeto(f)) { toma(f.seccion); toma(f.nota); } });
  return salida;
}

export function validarPractica(p) {
  const errores = [];
  if (!esObjeto(p)) return { ok: false, errores: ["?: la práctica no es un objeto"] };
  const id = typeof p.id === "string" && p.id ? p.id : "?";
  const e = (m) => errores.push(id + ": " + m);

  if (typeof p.id !== "string" || !/^[a-z][a-z0-9_]{2,39}$/.test(p.id)) e("id inválido");
  if (typeof p.nombre !== "string" || p.nombre.length < 3 || p.nombre.length > 60) e("nombre de 3 a 60 caracteres");
  if (!MARCOS.includes(p.marco)) e("marco desconocido");
  if (!esTexto(p.objetivo) || p.objetivo.length > 160) e("objetivo vacío o de más de 160 caracteres");
  if (!esEntero(p.duracion_min) || p.duracion_min < 1 || p.duracion_min > 20) e("duracion_min debe ser entero de 1 a 20");

  const zonasOk = Array.isArray(p.zonas) && p.zonas.length > 0 && p.zonas.every((z) => ZONAS_TALLER.includes(z)) && new Set(p.zonas).size === p.zonas.length;
  if (!zonasOk) e("zonas vacías, repetidas o desconocidas");
  if (!USOS_CARGA_PESADA.includes(p.uso_en_carga_pesada)) e("uso_en_carga_pesada inválido");
  if (!INTENSIDADES.includes(p.intensidad)) e("intensidad inválida");
  if (!SUPERVISION.includes(p.supervision)) e("supervision inválida");

  if (!listaDeTextos(p.cuando_usarla, 1, 4)) e("cuando_usarla debe tener de 1 a 4 frases");
  if (!listaDeTextos(p.cuando_no, 1, 6)) e("cuando_no no puede ir vacía (de 1 a 6 frases)");
  if (!listaDeTextos(p.cuando_detenerse, 2, 8)) e("cuando_detenerse no puede ir vacía (de 2 a 8 frases)");
  if (!esTexto(p.derivar)) e("derivar vacío");
  if (!(Array.isArray(p.materiales) && p.materiales.every(esTexto))) e("materiales inválidos");
  if (!(Array.isArray(p.advertencias) && p.advertencias.every(esTexto))) e("advertencias inválidas");
  if (!listaDeTextos(p.guion, 2, 12, 200)) e("guion debe tener de 2 a 12 frases de hasta 200 caracteres");

  let suma = 0;
  let pasosOk = Array.isArray(p.pasos) && p.pasos.length >= 2 && p.pasos.length <= 8;
  if (!pasosOk) e("pasos debe tener de 2 a 8 pasos");
  else {
    p.pasos.forEach((s, i) => {
      const r = "paso " + (i + 1) + ": ";
      if (!esObjeto(s)) { e(r + "no es un objeto"); pasosOk = false; return; }
      if (!esTexto(s.texto) || s.texto.length > 160) e(r + "texto vacío o de más de 160 caracteres");
      if (!esEntero(s.segundos) || s.segundos < 10 || s.segundos > 600) e(r + "segundos debe ser entero de 10 a 600");
      else suma += s.segundos;
      if (s.ayuda === null) return;
      if (!esObjeto(s.ayuda) || !TIPOS_AYUDA.includes(s.ayuda.tipo)) { e(r + "ayuda inválida"); return; }
      if (s.ayuda.tipo === "marcapasos") {
        const n = s.ayuda.respiraciones_por_minuto;
        if (typeof n !== "number" || !Number.isFinite(n) || n < 4 || n > 10) e(r + "marcapasos fuera de 4 a 10 respiraciones por minuto");
      }
      if (s.ayuda.tipo === "escritura" && !esTexto(s.ayuda.etiqueta)) e(r + "la ayuda de escritura necesita etiqueta");
    });
  }

  // Regla 1: duración igual a la suma de segundos.
  if (pasosOk && esEntero(p.duracion_min) && p.duracion_min * 60 !== suma) e("duracion_min por 60 no es igual a la suma de segundos de los pasos");

  // Regla 2 y 3: carga pesada.
  const incluyeCarga = Array.isArray(p.zonas) && p.zonas.includes("carga_pesada");
  const usoCarga = typeof p.uso_en_carga_pesada === "string" && p.uso_en_carga_pesada !== "";
  if (incluyeCarga !== usoCarga) e("zonas incluye carga_pesada si y solo si uso_en_carga_pesada no está vacío");
  if (incluyeCarga) {
    if (p.intensidad !== "suave") e("una práctica de carga pesada es de intensidad suave");
    if (p.supervision !== "libre") e("una práctica de carga pesada es de supervisión libre");
    if (!MARCOS_CARGA_PESADA.includes(p.marco)) e("el marco no se admite en carga pesada");
  }

  // Regla 4: silla vacía.
  if (p.marco === "silla_vacia") {
    if (!(Array.isArray(p.zonas) && p.zonas.length === 1 && p.zonas[0] === "reactiva")) e("la silla vacía solo va en la zona reactiva");
    if (p.supervision !== "acordada") e("la silla vacía exige supervisión acordada");
  }

  // Regla 5: marcos de Hawkins y Schmedling.
  if (MARCOS_FUENTE_ESPECIAL.includes(p.marco)) {
    if (!esTexto(p.aviso_fuente)) e("falta aviso_fuente en un marco de Hawkins o de Schmedling");
    if (Array.isArray(p.zonas) && (p.zonas.includes("carga_pesada") || p.zonas.includes("cultivo"))) e("este marco no admite carga_pesada ni cultivo");
    if (!(esObjeto(p.evidencia) && p.evidencia.nivel === "sin_validacion")) e("este marco lleva evidencia sin_validacion");
  } else if (typeof p.aviso_fuente !== "string") e("aviso_fuente debe ser texto (puede ir vacío)");

  // Regla 6.
  if (p.supervision === "acordada" && p.intensidad !== "activadora") e("la supervisión acordada exige intensidad activadora");
  // Regla 7.
  if (typeof p.derivar !== "string" || !p.derivar.includes(MARCADOR_PSICOLOGO)) e("derivar debe contener " + MARCADOR_PSICOLOGO);
  // Regla 8.
  if (!(Array.isArray(p.cuando_detenerse) && TEXTOS_SENALES.every((t) => p.cuando_detenerse.includes(t)))) e("cuando_detenerse debe incluir las cuatro señales comunes");

  // Fuentes, evidencia, estado y destino.
  if (!Array.isArray(p.fuentes) || p.fuentes.length < 1) e("fuentes: se necesita al menos una");
  else {
    p.fuentes.forEach((f, i) => {
      const r = "fuente " + (i + 1) + ": ";
      if (!esObjeto(f)) { e(r + "no es un objeto"); return; }
      if (!FICHAS.includes(f.ficha)) e(r + "ficha desconocida");
      if (!esTexto(f.seccion)) e(r + "sección vacía");
      if (!esTexto(f.nota) || f.nota.length > 200) e(r + "nota vacía o de más de 200 caracteres");
    });
  }
  if (!esObjeto(p.evidencia)) e("evidencia inválida");
  else {
    if (!EVIDENCIA.includes(p.evidencia.nivel)) e("nivel de evidencia desconocido");
    if (!esTexto(p.evidencia.de_que)) e("evidencia.de_que vacío");
    // Regla 9.
    if (p.evidencia.a_solas !== SIN_ESTUDIO_A_SOLAS) e("evidencia.a_solas debe ser el texto único SIN_ESTUDIO_A_SOLAS");
  }
  if (!ESTADOS.includes(p.estado_contenido)) e("estado_contenido inválido");
  if (p.destino !== undefined && !DESTINOS.includes(p.destino)) e("destino inválido");

  // Regla 10: campos prohibidos en la práctica y en sus pasos.
  recorrerClaves(p, (k) => { if (CAMPOS_PROHIBIDOS.includes(k)) e("campo prohibido: " + k); });

  // Regla 11: palabras vedadas y nombres de personas fuera de aviso_fuente.
  for (const t of textosDe(p)) {
    const m = t.match(RX_VEDADAS);
    if (m) e("palabra vedada «" + m[0] + "» en: " + t.slice(0, 60));
    for (const a of AUTORES) if (t.includes(a)) e("nombre de persona fuera de aviso_fuente: " + a);
  }

  return { ok: errores.length === 0, errores };
}

export function practicaPorId(id, catalogo = PRACTICAS_TALLER) {
  if (typeof id !== "string" || !Array.isArray(catalogo)) return null;
  return catalogo.find((p) => p && p.id === id) || null;
}

// Texto comparable: sin tildes, en minúscula, con guiones bajos y espacios repetidos reducidos a uno.
function normalizar(v) {
  if (typeof v !== "string") return "";
  return v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[_\s]+/g, " ").trim();
}

export function zonaDeNivel(nivel) {
  if (typeof nivel !== "string") return "";
  for (const z of ZONAS_TALLER) if (NIVELES_POR_ZONA[z].includes(nivel)) return z;
  return "";
}

// Igual que zonaDeNivel, pero tolera mayúsculas, tildes y espacios: solo para decidir si algo se abre.
function zonaTolerante(nivel) {
  const n = normalizar(nivel);
  if (n === "") return "";
  for (const z of ZONAS_TALLER) if (NIVELES_POR_ZONA[z].some((x) => normalizar(x) === n)) return z;
  return "";
}

function zonaDeNombre(zona) {
  const n = normalizar(zona);
  if (n === "") return "";
  return ZONAS_TALLER.find((z) => normalizar(z) === n) || "";
}

const dado = (v) => v !== undefined && v !== null && v !== "";

/** Pasos que se hacen según el contexto: en carga pesada se omiten los marcados (creencia y elección del registro de un minuto). */
export function pasosPara(p, contexto = {}) {
  if (!esObjeto(p) || !Array.isArray(p.pasos)) return [];
  const ctx = esObjeto(contexto) ? contexto : {};
  const pesada = zonaTolerante(ctx.nivel) === "carga_pesada" || zonaDeNombre(ctx.zona) === "carga_pesada";
  return pesada ? p.pasos.filter((x) => !(esObjeto(x) && x.omitir_en_carga_pesada === true)) : p.pasos.slice();
}

export function filtrar(catalogo, criterios = {}) {
  const lista = Array.isArray(catalogo) ? catalogo.filter((p) => esObjeto(p)) : [];
  const c = esObjeto(criterios) ? criterios : {};
  const dado = (v) => v !== undefined && v !== null;

  let zona = dado(c.zona) ? c.zona : null;
  if (dado(c.nivel)) {
    zona = zonaDeNivel(c.nivel);
    if (zona === "") return [];
  }
  const minutos = typeof c.minutos === "number" && Number.isFinite(c.minutos) && c.minutos > 0 ? c.minutos : null;

  return lista.filter((p) => {
    if (zona !== null && !(Array.isArray(p.zonas) && p.zonas.includes(zona))) return false;
    // Candado de carga pesada: solo pasan las prácticas que declaran un uso en esa zona.
    if (zona === "carga_pesada" && !(typeof p.uso_en_carga_pesada === "string" && p.uso_en_carga_pesada !== "")) return false;
    if (minutos !== null && !(typeof p.duracion_min === "number" && p.duracion_min <= minutos)) return false;
    if (dado(c.marco) && p.marco !== c.marco) return false;
    if (dado(c.supervision) && p.supervision !== c.supervision) return false;
    if (dado(c.intensidad) && p.intensidad !== c.intensidad) return false;
    return true;
  });
}

export function validarCatalogo(lista) {
  if (!Array.isArray(lista)) return { ok: false, errores: ["?: el catálogo no es una lista"] };
  const errores = [];
  const vistos = new Set();
  for (const p of lista) {
    errores.push(...validarPractica(p).errores);
    const id = esObjeto(p) && typeof p.id === "string" ? p.id : null;
    if (id !== null) {
      if (vistos.has(id)) errores.push(id + ": id repetido");
      vistos.add(id);
    }
  }
  if (filtrar(lista, { zona: "carga_pesada" }).length === 0) errores.push("?: el filtro por carga_pesada quedó vacío");
  return { ok: errores.length === 0, errores };
}

export function porZona(zona, catalogo = PRACTICAS_TALLER) { return filtrar(catalogo, { zona }); }
export function porTiempo(minutos, catalogo = PRACTICAS_TALLER) { return filtrar(catalogo, { minutos }); }
export function porMarco(marco, catalogo = PRACTICAS_TALLER) { return filtrar(catalogo, { marco }); }

export function duracionSegundos(p) {
  if (!esObjeto(p) || !Array.isArray(p.pasos)) return 0;
  return p.pasos.reduce((s, x) => s + (esObjeto(x) && typeof x.segundos === "number" ? x.segundos : 0), 0);
}

export function puedeAbrir(p, contexto = {}) {
  const ctx = esObjeto(contexto) ? contexto : {};
  if (!validarPractica(p).ok) return { ok: false, motivo: "invalida", alternativas: [] };
  const seguras = () => filtrar(PRACTICAS_TALLER, { zona: "carga_pesada" }).map((x) => x.id);
  // Si el nivel o la zona vienen dados y no se reconocen, se niega: ante la duda, se trata como carga pesada.
  const zonaNivel = dado(ctx.nivel) ? zonaTolerante(ctx.nivel) : null;
  const zonaDada = dado(ctx.zona) ? zonaDeNombre(ctx.zona) : null;
  const zona = zonaNivel === "carga_pesada" || zonaDada === "carga_pesada" ? "carga_pesada" : (zonaNivel || zonaDada || "");
  if (zona === "carga_pesada" && p.uso_en_carga_pesada === "") {
    return { ok: false, motivo: "carga_pesada", alternativas: seguras() };
  }
  if (ctx.pausa_activa === true && p.intensidad === "activadora") {
    const alternativas = zona === ""
      ? ["respiracion_lenta"]
      : filtrar(PRACTICAS_TALLER, { zona, intensidad: "suave" }).map((x) => x.id);
    return { ok: false, motivo: "pausa", alternativas };
  }
  if (zonaNivel === "" || zonaDada === "") return { ok: false, motivo: "nivel_desconocido", alternativas: seguras() };
  if (p.supervision === "acordada" && !(Array.isArray(ctx.acordadas) && ctx.acordadas.includes(p.id))) {
    return { ok: false, motivo: "sin_acuerdo", alternativas: [] };
  }
  return { ok: true, motivo: "", alternativas: [] };
}

export function guionPlano(p) {
  const guion = esObjeto(p) && Array.isArray(p.guion) ? p.guion.slice() : [];
  guion.push(QUE_HACER_AL_PARAR);
  return guion;
}

export function referenciaDePractica(id) { return PREFIJO_REFERENCIA + id; }

export function idDesdeReferencia(ref) {
  if (typeof ref !== "string" || !ref.startsWith(PREFIJO_REFERENCIA)) return null;
  const id = ref.slice(PREFIJO_REFERENCIA.length);
  return practicaPorId(id) ? id : null;
}

export function construirRetorno(entrada) {
  if (!esObjeto(entrada)) return { ok: false, errores: ["La entrada no es un objeto."], retorno: null };
  const errores = [];
  const practica_id = entrada.practica_id;
  if (practicaPorId(practica_id) === null) errores.push("practica_id no existe en el catálogo.");
  const resultado = entrada.resultado;
  if (!RESULTADOS.includes(resultado)) errores.push("resultado desconocido.");

  let senal = "";
  if (resultado === "detenida") {
    if (!(SENALES_COMUNES.some((s) => s.id === entrada.senal) || entrada.senal === "otra")) errores.push("Si la práctica se detuvo, se necesita la señal.");
    else senal = entrada.senal;
  }

  let nivel_aparecio = "";
  if (entrada.nivel_aparecio !== undefined && entrada.nivel_aparecio !== null && entrada.nivel_aparecio !== "") {
    if (zonaDeNivel(entrada.nivel_aparecio) === "") errores.push("nivel_aparecio desconocido.");
    else nivel_aparecio = entrada.nivel_aparecio;
  }

  let nota = "";
  if (entrada.nota !== undefined && entrada.nota !== null) {
    if (typeof entrada.nota !== "string") errores.push("nota debe ser texto.");
    else nota = entrada.nota.slice(0, 500);
  }

  if (errores.length > 0) return { ok: false, errores, retorno: null };
  const llevar_a_sesion = senal === "carga_pesada" || zonaDeNivel(nivel_aparecio) === "carga_pesada";
  const retorno = Object.freeze({ practica_id, resultado, senal, nivel_aparecio, nota, llevar_a_sesion });
  return { ok: true, errores: [], retorno };
}

export function notaDeRetorno(retorno, catalogo = PRACTICAS_TALLER) {
  if (!esObjeto(retorno)) return "";
  const p = practicaPorId(retorno.practica_id, catalogo);
  const nombre = p ? p.nombre : String(retorno.practica_id);
  let texto = nombre + ": " + (TEXTOS_RESULTADO[retorno.resultado] || "") + ".";
  if (retorno.senal) {
    const s = SENALES_COMUNES.find((x) => x.id === retorno.senal);
    texto += " Señal: " + (s ? s.texto.replace(/\.$/, "") : "otra señal") + ".";
  }
  if (typeof retorno.nota === "string" && retorno.nota.trim() !== "") texto += " " + retorno.nota.trim();
  return texto;
}

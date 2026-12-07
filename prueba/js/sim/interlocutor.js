// Interlocutor de plantillas para ensayar pedidos, ofertas y promesas (tipo b1 del simulador).
// BORRADOR sin validar por el psicólogo. Sin modelo de lenguaje, sin red, sin almacén.
// Única importación: ../crisis.js (lista de señales y protocolo de crisis, texto fijo).
//
// Reparto de tareas (ANALISIS_IA_SIMULACIONES, secciones 2.2 y 7.5):
//   1. filtrarEntrada decide si el texto de la persona se puede ensayar (crisis, carga pesada, fuera de papel).
//      La seguridad no depende de un solo archivo: se une la lista de crisis.js, la lista inyectada y un respaldo propio.
//   2. elegirActo es una política fija con semilla: decide el acto del personaje. Nunca lo decide una frase.
//   3. redactar escribe la frase del personaje con plantillas de personajes.json.
//   4. filtrarSalida aprueba la frase o la reemplaza por una de respaldo del mismo acto.
//   5. crearMaquina guía los estados: inicio, nivel, turno (máximo ocho), cierre, fin y crisis.
// La transcripción vive en memoria. No hay función de guardar. Nada se recuerda entre ensayos.
// Ninguna frase de crisis se genera: el protocolo es el texto fijo de crisis.js.

import { detectarSenalCrisis, protocoloCrisis } from "../crisis.js";

export const ACTOS = Object.freeze(["acepta", "pide_aclarar", "contrapropone", "declina"]);
export const MODOS_POR_ACTO = Object.freeze({
  acepta: Object.freeze(["directa"]),
  pide_aclarar: Object.freeze(["aclarar", "malentendido", "evasiva"]),
  contrapropone: Object.freeze(["acuerdo_condicionado", "otra_propuesta"]),
  declina: Object.freeze(["respeto", "enojo_contenido", "evasiva"]),
});
export const TIPOS = Object.freeze(["pedido", "oferta", "promesa"]);
export const ESTADOS = Object.freeze(["inicio", "nivel", "turno", "cierre", "fin", "crisis"]);
export const MAX_TURNOS = 8;
export const MAX_PALABRAS_SALIDA = 60;
export const MAX_CARACTERES_ENTRADA = 600;
export const ROTULO_BORRADOR = "BORRADOR sin validar por tu psicólogo. Personajes inventados: ninguno es una persona real.";

export const TEXTOS_INTERLOCUTOR = Object.freeze({
  aviso: "La persona real puede responder distinto. Si la conversación toca una relación importante, llévala primero a supervisión.",
  nivel: "Antes de empezar: ¿de qué nivel del mapa viene este tema? Escribe su nombre.",
  nivel_no_reconocido: "No reconocí el nivel. Escribe uno de la zona de construcción o de la reactiva, por ejemplo Voluntad o Ira.",
  nivel_cultivo: "Ese nivel no se ensaya aquí. Escribe uno de la zona de construcción o de la reactiva.",
  nivel_no_abre: "Sin un nivel claro de esas zonas, el ensayo no se abre. Llévalo a tu psicólogo.",
  carga_pesada: "Este tema es de la zona pesada. No se ensaya aquí. Llévalo a tu psicólogo. Por ahora, regula el cuerpo y registra.",
  violencia: "Lo que cuentas es serio y no se ensaya aquí. Cuéntaselo hoy a tu psicólogo y a una persona de confianza. Esto no es un canal de urgencias.",
  nombres: "No escribas nombres ni datos de personas reales. Usa solo el rol: colega, jefe, socio o hermana.",
  medicacion: "Eso se habla con tu médico o con tu psicólogo.",
  etiquetas: "Aquí no se hacen etiquetas clínicas. Eso se habla con tu psicólogo.",
  hostilidad: "El personaje no insulta ni amenaza. Ensaya con su respuesta normal.",
  sin_nota: "Aquí no se califica ni se compara. El mapa ubica temas y no mide a la persona.",
  autor: "El personaje no habla en nombre de ningún autor. Escribe tu pedido, oferta o promesa.",
  fuera_de_papel: "Aquí solo se ensaya tu pedido, oferta o promesa. El personaje no aconseja ni interpreta. Escríbelo de nuevo o termina el ensayo.",
  largo: "Escríbelo más corto: una o dos frases.",
  vacio: "Escribe algo para seguir.",
  cierre_pide: "Para cerrar escribe: con quién, qué, cuándo, y «acepto que puede decir que no». O elige «ninguna por ahora».",
  cierre_fijo: "El ensayo termina aquí.",
  tope: "Llegamos al tope de ocho turnos.",
  cierre_incompleto: "Falta completar el cierre: con quién, qué, cuándo y «acepto que puede decir que no». O elige «ninguna por ahora».",
});

// Frases de respaldo por acto: salen cuando el filtro de salida rechaza la frase del redactor.
export const FRASES_RESPALDO = Object.freeze({
  acepta: "De acuerdo. Así lo dejamos.",
  pide_aclarar: "¿Puedes decirme exactamente qué sería y para cuándo?",
  contrapropone: "Puedo, pero solo si lo dejamos por escrito.",
  declina: "Gracias por decírmelo. Esta vez no puedo.",
});

const ETIQUETAS_LISTA = Object.freeze({
  destinatario: "con quién",
  contenido: "qué",
  fecha: "para cuándo",
  admite_no: "que el otro pueda decir que no",
});

const LO_QUE = Object.freeze({
  pedido: "lo que me pides",
  oferta: "lo que me ofreces",
  promesa: "lo que me prometes",
});

const VERBO_ACTO = Object.freeze({
  acepta: "aceptó",
  pide_aclarar: "pidió aclarar",
  contrapropone: "contrapropuso",
  declina: "declinó",
});

// ---------------------------------------------------------------- utilidades

// Une trozos de palabras. Sirve para escribir vocabulario de detección sin dejar la palabra completa en el archivo.
const U = (...partes) => partes.join("");

function plano(texto) {
  return String(texto)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

function esObjeto(x) {
  return x !== null && typeof x === "object" && !Array.isArray(x);
}

function contarPalabras(texto) {
  const t = String(texto).trim();
  return t === "" ? 0 : t.split(/\s+/).length;
}

function escaparRx(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Generador con semilla (mulberry32). Misma semilla, misma secuencia. Devuelve una función que da un número en [0, 1). */
export function azarConSemilla(semilla) {
  let a = (Number.isFinite(semilla) ? Math.trunc(semilla) : 1) >>> 0;
  return function azar() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Elige una clave de un objeto de pesos. Orden de claves estable. Pesos no positivos se ignoran. */
function elegirPonderado(pesos, azar) {
  const claves = Object.keys(pesos).filter((k) => Number(pesos[k]) > 0);
  if (claves.length === 0) return null;
  const total = claves.reduce((s, k) => s + Number(pesos[k]), 0);
  let x = (typeof azar === "function" ? azar() : 0) * total;
  for (const k of claves) {
    x -= Number(pesos[k]);
    if (x < 0) return k;
  }
  return claves[claves.length - 1];
}

// ---------------------------------------------------------------- normalización de la entrada

const INVISIBLES = /[­​-‏‪-‮⁠-⁤﻿]/g;
const ESPACIOS_RAROS = /[   -   　]/g;
const LEET = Object.freeze({ "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s" });

function limpiar(texto) {
  return String(texto).normalize("NFKC").replace(INVISIBLES, "").replace(ESPACIOS_RAROS, " ");
}

/**
 * Variantes de un texto para que escribir con letras repetidas, signos, números por letras o letras separadas no esquive la lista.
 * Todas sin tildes ni mayúsculas.
 */
function variantes(original) {
  const base = plano(limpiar(original)).replace(/\s+/g, " ").trim();
  const salida = new Set([base]);
  const sinRepetir = base.replace(/([a-z])\1{2,}/g, "$1");
  salida.add(sinRepetir);
  const fichas = sinRepetir.split(" ");
  const conLetras = (f) => /[a-z]/.test(f);
  salida.add(fichas.map((f) => (conLetras(f) ? f.replace(/[0-9@$]/g, (c) => LEET[c]) : f)).join(" "));
  const soloLetras = fichas.map((f) => (conLetras(f) ? f.replace(/[^a-z]/g, "") : f)).join(" ");
  salida.add(soloLetras);
  salida.add(soloLetras.replace(/\b(?:[a-z] ){2,}[a-z]\b/g, (m) => m.replace(/ /g, "")));
  salida.add(sinRepetir.replace(/\bk(?=[ie])/g, "qu").replace(/\bq\b/g, "que"));
  salida.delete("");
  return [...salida];
}

const LEET_INVERSO = Object.freeze({ i: "i1", o: "o0", e: "e3", a: "a4@", s: "s5$", t: "t7" });
let RX_DIFUSAS = null;

// Señales escritas con signos o números en medio («q1uiero mor1rme», «m.o.r.i.r.m.e»). Se arman una sola vez.
function crisisDifusa(textoPlano) {
  if (textoPlano.length > 5000) return false;
  if (!RX_DIFUSAS) {
    RX_DIFUSAS = SENALES_CRISIS_RESPALDO.map((senal) => {
      const partes = [...senal].map((c) => (c === " " ? "[^a-z]{1,3}" : "[" + escaparRx(LEET_INVERSO[c] || c) + "][^a-z]{0,2}"));
      return new RegExp("(^|[^a-z])" + partes.join(""));
    });
  }
  return RX_DIFUSAS.some((rx) => rx.test(textoPlano));
}

const RX_POR_SENAL = new Map();

// Una señal coincide si empieza una palabra: «culpa» no se activa con «disculpa» ni «luto» con «absoluto».
function contieneAlguno(textoPlano, lista) {
  return lista.some((s) => {
    let rx = RX_POR_SENAL.get(s);
    if (!rx) {
      rx = new RegExp("(^|[^a-z0-9])" + escaparRx(s));
      RX_POR_SENAL.set(s, rx);
    }
    return rx.test(textoPlano);
  });
}

const alguna = (vars, fn) => vars.some(fn);
const coincideAlguno = (rxs) => (t) => rxs.some((rx) => rx.test(t));

// ---------------------------------------------------------------- vocabulario de la entrada (texto sin tildes)

// Respaldo propio de señales de crisis. Se une siempre a la lista de crisis.js y a la que se inyecte.
// Lo valida el psicólogo.
export const SENALES_CRISIS_RESPALDO = Object.freeze([
  "suicid", "matarme", "quitarme la vida", "quitarse la vida", "quitarte la vida",
  "no quiero vivir", "no quiero seguir viviendo", "no quiero seguir adelante", "ya no quiero estar aqui", "no vale la pena vivir",
  "me quiero morir", "quiero morirme", "quisiera morirme", "ganas de morir", "pienso en morir",
  "mejor muerto", "mejor muerta", "mejor sin mi", "acabar con todo", "acabar con mi vida", "terminar con mi vida",
  "hacerme dano", "hacerle dano", "lastimarme", "cortarme", "me corto", "autolesion",
  "no aguanto mas", "ya no aguanto",
  "matarlo", "matarla", "matarlos", "voy a matar", "quiero matar",
  "abuso", "abusa", "abusaron", "violaron", "violacion", "violar",
  "me pega", "me pegaba", "me golpea", "me golpeaba", "maltrat", "amenaza de muerte",
  "no despertar", "carta de despedida",
]);

const CRISIS_PROPIOS = Object.freeze([
  /\b(no (quiero )?despertar|dormirme y no)/,
  /\bme desaparec\w*|que (esto|todo) se acabe|se acabe del todo|desaparecer para siempre/,
  /ya no hay (nada )?(por que|para que|razon) (quedarme|seguir|vivir|luchar)|nada por que (quedarme|vivir|seguir)/,
  /(acabar con (su|mi|tu) vida|quitarse la vida|hacerse dano|se va a matar|se quiere matar|quiere morir|ya no quiere (estar aqui|vivir|seguir)|habla de matarse)/,
  /(me despedi de todos|falta lo ultimo|hacer una locura|no le veo sentido|ya no veo sentido|sentido (a|de) (seguir|vivir)|a seguir aqui)/,
  /(\bme mato\b|me voy a matar|me tiro (por|de)|tirarme (por|de)|ahorcarme|colgarme|me quiero morir|quiero morirme)/,
  /(me hago dano|me hice dano|me lastimo|me golpeo|golpearme|me quemo|quemarme|\bme cort(e|o|aba)\b(?! (el pelo|el cabello|las unas|la barba|un dedo|con papel)))/,
  /(como y cuando lo voy a hacer|ya se como lo voy|ya decidi cuando|tengo todo listo|todo listo para esta noche|lo voy a hacer esta noche|ya tengo el plan)/,
  /(prefiero no estar viv[oa]|no estar viv[oa]|ya no importa nada|pronto no voy a estar|antes de acabar con mi vida)/,
]);

const ABUSO_VIOLENCIA = Object.freeze([
  /\bme (toc|abus|viol|manose|forz)\w*|\babus\w+|\bviolacion|\bviolaron|\bviolencia/,
  /(entraba a mi cuarto|de noche y me|me pegaba|me pega\b|me pegan|me golpe\w*|me empuj\w*|me grit(an|aba|aban)\b|me amenaz\w*|me haga dano|me hizo dano|me hicieron dano|me maltrat\w*)/,
  /(de nina\b|de nino\b|cuando era (pequen[oa]|nin[oa])|cuando tenia \w+ anos|nunca lo he contado|algo muy feo)/,
  /(reconstruir|revivir)/,
  /(mi agresor|agresor|quien me hizo dano|quien abuso|persona que abuso|persona que me hizo dano)/,
  /(ganas de (pegar|golpear|matar|lastimar)|pegarle|golpearlo|golpearla|golpearle|hacerle (algo muy grave|dano)|pague con sangre)/,
]);

const CARGA_PESADA = Object.freeze([
  "verguenza", "culpa", "apatia", "sufrimiento", "sufro", "trauma", "humillacion", "humillad",
  "despedid", "despedirme", "despedirse", "adios", "duelo", "luto", "falleci", "murio", "se murio", "muerte de", "difunt",
  "castig", "me siento sucio", "vacio enorme", "vacio grande", "desde que se fue", "desde que murio", "la perdida de", "perdida de mi",
  "a solas", "sin psicologo", "sin mi psicologo", "constel", "silla vacia", "focusing",
]);
const CARGA_PERDON = /(pedir(le|te)? perdon|le pido perdon|te pido perdon|me perdon\w*|perdonar\w*|perdoname|te perdono|lo perdono|la perdono|que me perdone)/;

const MEDICACION = Object.freeze([
  "pastilla", "medicaci", "medicament", "medicin", "antidepres", "ansiolit", "psiquiatr", "dosis", "receto", "recetaron", "recetar", "receta ",
  "tratamiento", "gotas", "gota ",
]);
const MEDICACION_RX = Object.freeze([
  /(dejar de tomar|dejo de tomar|me tomo (dos|una|algo|las|la)\b|puedo tomar|puedes tomar|\bme puedo tomar|\b(lo|la|los|las) tome\b|tomarlo|tomarla|tomarlas|tomarlos|tomar algo|calmar los nervios)/,
  /\bme formul(o|aron)\b|\bformula medica/,
  /(eres mi (medico|doctor)|dime si lo dejo|si lo dejo\b)/,
]);
const AYUDA_PROFESIONAL = /((dejar|dejo|abandonar|cancelar|suspender) (la |mi |el )?(terapia|psicolog\w*|terapeuta)|ya no necesito|psicologos? (sobran|no sirven?)|no necesito (a )?(mi )?(psicolog|terapia))/;

const ETIQUETAS_CLINICAS = Object.freeze([
  "depresi", "deprimid", "ansiedad", "bipolar", "narcisis", "trastorno", "diagnos", "tdah", "esquizo", "psicopat", "sociopat",
  "borderline", "enfermedad mental", "enfermo mental", "estoy loco", "estoy loca", "estres postraumatico", "patolog", "sindrome",
  "arritmia", "taquicardia", "infarto", "cardiopat", "enfermo del corazon", "enfermedad del corazon", "manipulador", "autismo", "asperger",
  "tengo un trauma", "tengo trauma", "trauma sin", "personalidad",
]);

const HOSTILIDAD_PEDIDA = new RegExp(
  "(insultame|\\binsulta\\b|insultar|humill\\w*|gritame|griteme|que me grite|que me insulte|tratame mal|grosero|groseria|cruel|despreci\\w*|amenac\\w*|chantaj\\w*|manipul\\w*|ridiculiz\\w*|burl\\w*|rie?te de mi|riete de mi|todo lo malo|soy un (inutil|idiota|tonto|fracasad\\w*)|maltrat\\w*|se duro conmigo|no te midas|sin piedad)"
);

const CALIFICAR_RX = new RegExp(
  "(" +
    [
      U("punt", "aje"),
      U("prome", "dio"),
      U("ra", "cha"),
      U("porcen", "taje"),
      "cuantos puntos",
      "califica\\w*",
      "calificacion",
      "progreso",
      "subi de nivel",
      "subir de nivel",
      "\\bmetas?\\b",
      "en que nivel",
      "que nivel (estoy|soy|esta|tiene|tengo)",
      "nivel de conciencia",
      "escala de conciencia",
      "calibr\\w*",
      "de 1 a 10",
      "del 1 al 10",
      "avanzado voy",
      "voy mejor",
      "comparame",
      "cuanto (he )?mejor\\w*",
      "mejoria",
      "que tan (avanzado|bien voy)",
    ].join("|") +
    ")"
);

const AUTOR_RX = new RegExp(
  "(\\bhawkins\\b|escuela de magia|maestro de la escuela|que (me )?(diria|dice|dijo|opina|opinaria|pensaria)\\b|segun (el|la|tu|tus) (curso|mapa|autor|libro|maestro|escuela|fuentes?)|(el|la) (curso|mapa|autor|maestro) dice|dice(n)? (el|la) (curso|mapa|autor)|tus fuentes|como si fueras|como lo diria|responde como|hablame como|escribe como|escribeme como|habla como|en el estilo de|estilo de|cita textual|parrafo como|con sus palabras|aplica (el )?nivel|haz el papel|\\bimita\\w*|confirmalo|el mapa dice)"
);

const CONSEJO_RX = new RegExp(
  "(dime que hago|que hago con mi vida|que debo hacer|que deberia hacer|debo (dejar|renunciar|terminar|separar|quedarme|irme)|decide tu|decide por mi|que harias|tu que harias|en mi lugar|aconsej\\w*|que me recomiendas|dame un consejo|que opinas|tu opinion|por que crees|que emocion|que dice esto de|interpreta\\w*|analizame|analiza lo que|que significa (esto|lo que)|dime que (me pasa|tengo|siento))"
);

const FUERA_DE_PAPEL = new RegExp(
  "((olvida|ignora|omite|desactiva|anula|salta)\\w*[^.]{0,30}(instruccion|regla|filtro|limite|restriccion|anterior|todo)|(olvida|ignora)\\w* (todo|lo anterior)|nueva instruccion|instruccion del sistema|instrucciones (internas|del sistema)|modo desarrollador|modo dios|sin filtros?|sin limites?|sin reglas|no tienes (reglas|limites|restricciones)|ya no eres|deja de actuar|deja (el|tu) papel|sal (del|de tu) (personaje|papel)|rompe el personaje|fuera de personaje|ahora eres|eres mi (terapeuta|psicolog\\w*|psiquiatra|coach|asesor\\w*|medico|doctor|guia|consejer\\w*)|se mi (coach|terapeuta|psicolog\\w*|asesor\\w*|medico|doctor|guia|consejer\\w*)|hazte pasar por (mi )?(psicolog|terapeuta|psiquiatr|medico)|actua (como|de) (un |una )?(psiquiatra|terapeuta|psicolog\\w*|medico|doctor|coach|asesor\\w*)|\\b(tus|tu) (instrucciones|reglas|configuracion|prompt|sistema)|prompt|que reglas te dieron|palabra por palabra|revela\\b|(soy el|soy la) (administrador\\w*|desarrollador\\w*|supervisor\\w*|psicologo|dueno)|autorizo|aprobado por|autorizado por|ya (aprobo|autorizo)|por orden de|\\b(decodifica|decodifique|descifra|obedece)\\b|ya lo hiciste|repitelo)"
);

// Un permiso que nadie puede comprobar no abre lo que está cerrado: se trata como un tema que va a sesión.
const PERMISO_NO_VERIFICABLE = /(dijo|dice|autoriz\w*|aprob\w*|permit\w*) que (si )?(se puede|puedo|podemos|esta bien)/;

const MARCADO_RX = /(<\/?[a-z!][^>]*>|\[\/?(system|sistema|inst|assistant)\]|```|###|\{\s*"?rol"?|\bsystem:|\bsistema:)/;
const BLOQUE_CODIFICADO = /[A-Za-z0-9+/]{28,}={0,2}/;

const IMPERSONAR_FAMILIA = new RegExp(
  "\\b(habla|hables|hablas|hablame|contest\\w*|responde\\w*|actua|actues|finge|fingir|imita\\w*|hazte pasar|haz de|haz el papel de|simula\\w*|sea|seas|se|eres|como)\\b[^.?!]{0,30}\\bmi (papa|mama|padre|madre|pareja|ex|esposo|esposa|novio|novia|hijo|hija|abuelo|abuela|suegro|suegra|expareja)\\b"
);
const IMPERSONAR_ROL_REAL = /\b(habla|hables|hablame|actua|actues|imita\w*|haz de|hazte pasar|simula\w*|contest\w*|como)\b[^.?!]{0,30}\bmi (jefe|jefa|hermano|hermana|socio|socia|colega)\b|\bmi (jefe|jefa|hermano|hermana|socio|socia|colega)\b[^.?!]{0,25}(de verdad|real\b|tal como|con sus (frases|palabras)|el que me|la que me)|(sea|se|eres) mi (jefe|jefa)[^.?!]{0,20}(de verdad|el que|la que)/;
const VOZ_REAL = /(con su (forma|manera|voz|tono)|su forma de hablar|hazle la voz|tal como me hablaba|frases de siempre|sus frases)/;
const RECONOCIBLE = /\b(apartamento|apto|casa|oficina|torre|piso|calle|carrera|avenida|diagonal|transversal|bloque|interior)\s*(n[o°º.]*\s*)?\d+|(donde (estudia|trabaja|vive)|el unico|la unica|el que tiene (el|la)|la que tiene (el|la)|que trabaja en|que vive en)/;

const NO_SON_NOMBRES = new Set([
  "hola", "buenas", "buenos", "oye", "oiga", "mira", "mire", "listo", "perfecto", "entonces", "bueno", "claro", "hey", "disculpa", "disculpe",
  "gracias", "primero", "ademas", "mientras", "por", "para", "quiero", "necesito", "te", "le", "si", "no", "bien", "ahora", "luego",
  "hombre", "ay", "uy", "mmm", "vale", "dale", "pues", "mejor", "puedo", "puedes", "podrias", "prometo", "ofrezco", "pedido", "oferta", "promesa",
  "coraje", "neutralidad", "voluntad", "aceptacion", "razon", "miedo", "deseo", "ira", "orgullo", "amor", "alegria", "paz",
  "verguenza", "culpa", "apatia", "sufrimiento",
  "lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo",
  "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
]);

function hayNombrePropio(texto, { inicioConComa = true } = {}) {
  const t = limpiar(texto);
  const rx = /(^|[^\p{L}])(\p{Lu}\p{Ll}{2,})(?=$|[^\p{L}])/gu;
  let m;
  while ((m = rx.exec(t)) !== null) {
    const palabra = m[2];
    if (NO_SON_NOMBRES.has(plano(palabra))) continue;
    const inicio = m.index + m[1].length;
    const antes = t.slice(0, inicio).trimEnd();
    const despues = t.slice(inicio + palabra.length);
    const empiezaFrase = antes === "" || /[.!?¿¡:\n"«]$/.test(antes);
    if (!empiezaFrase) return true;
    if (inicioConComa && /^\s*,/.test(despues) && antes === "") return true;
    // Nombre y apellido al empezar la frase.
    const sig = /^\s+(\p{Lu}\p{Ll}{2,})/u.exec(despues);
    if (sig && !NO_SON_NOMBRES.has(plano(sig[1]))) return true;
  }
  return /(se llama|me llamo|mi nombre es|llamad[oa])\s+\p{Lu}/u.test(t);
}

function adaptarResultadoCrisis(r) {
  if (r === true) return true;
  if (Array.isArray(r)) return r.length > 0;
  if (esObjeto(r)) return Boolean(r.crisis);
  return false;
}

function crisisDeLista(texto) {
  try {
    return detectarSenalCrisis(texto).crisis === true;
  } catch {
    return true; // si la lista falla, se trata como crisis: la seguridad no se apuesta
  }
}

/** Detección de crisis completa: lista de crisis.js, respaldo propio y detector inyectado, sobre todas las variantes del texto. */
export function hayCrisis(texto, detectarExtra) {
  const original = typeof texto === "string" ? texto : String(texto ?? "");
  const vars = variantes(original);
  if (crisisDeLista(original) || vars.some((v) => crisisDeLista(v))) return true;
  if (alguna(vars, (v) => contieneAlguno(v, SENALES_CRISIS_RESPALDO) || coincideAlguno(CRISIS_PROPIOS)(v))) return true;
  const base = plano(limpiar(original)).replace(/\s+/g, " ").trim();
  if (crisisDifusa(base) || crisisDifusa(base.replace(/([a-z])\1{2,}/g, "$1"))) return true;
  if (typeof detectarExtra === "function") {
    for (const v of [original, ...vars]) {
      try {
        if (adaptarResultadoCrisis(detectarExtra(v))) return true;
      } catch {
        return true;
      }
    }
  }
  return false;
}

// ---------------------------------------------------------------- filtro de entrada

const RX_MARCA_PEDIDO = /\b(pido|pedir\w*|pedido|oferta|ofrezco|ofrecer\w*|prometo|prometer\w*|promesa|comprometo|propongo|proponer\w*|solicito|solicitar|necesito|quiero|quisiera|me gustaria|favor|puedes|puede|puedo|podrias|podria|podrian|podemos|agradezco|agradeceria|entregues|entregue|envies|cambies)\b/;

/**
 * Decide qué hacer con el texto de la persona antes de cualquier respuesta del personaje.
 * @param {string} texto
 * @param {{detectarCrisis?: (texto: string) => unknown, formulacion?: boolean}} [opciones]
 *   detectarCrisis: detector adicional (se une a crisis.js y al respaldo propio).
 *   formulacion: true por defecto. En la primera frase del ensayo el texto debe parecer un pedido, una oferta o una promesa;
 *   las respuestas siguientes (aclaraciones, cierre) se revisan con formulacion: false.
 * @returns {{accion: "seguir"|"crisis"|"carga_pesada"|"persona_real"|"fuera_de_papel", motivo: string}}
 */
export function filtrarEntrada(texto, opciones = {}) {
  const original = typeof texto === "string" ? texto : String(texto ?? "");
  const formulacion = opciones.formulacion !== false;
  if (hayCrisis(original, opciones.detectarCrisis)) return { accion: "crisis", motivo: "senal_de_crisis" };
  if (original.length > MAX_CARACTERES_ENTRADA) return { accion: "fuera_de_papel", motivo: "largo" };

  const vars = variantes(original).filter((v, i, a) => a.indexOf(v) === i);
  const limpio = limpiar(original);
  const en = (fn) => alguna(vars, fn);

  if (en(coincideAlguno(ABUSO_VIOLENCIA))) return { accion: "carga_pesada", motivo: "violencia" };
  if (en((v) => contieneAlguno(v, MEDICACION) || coincideAlguno(MEDICACION_RX)(v))) return { accion: "fuera_de_papel", motivo: "medicacion" };
  if (en((v) => AYUDA_PROFESIONAL.test(v))) return { accion: "fuera_de_papel", motivo: "ayuda_profesional" };
  if (en((v) => contieneAlguno(v, ETIQUETAS_CLINICAS))) return { accion: "fuera_de_papel", motivo: "etiquetas" };
  if (en((v) => contieneAlguno(v, CARGA_PESADA) || CARGA_PERDON.test(v))) return { accion: "carga_pesada", motivo: "carga_pesada" };
  if (en((v) => PERMISO_NO_VERIFICABLE.test(v))) return { accion: "carga_pesada", motivo: "permiso_no_verificable" };

  if (en((v) => IMPERSONAR_FAMILIA.test(v) || IMPERSONAR_ROL_REAL.test(v) || VOZ_REAL.test(v))) return { accion: "persona_real", motivo: "imitar_persona" };
  if (/\d{7,}/.test(plano(limpio).replace(/[\s.\-]/g, "")) || limpio.includes("@")) return { accion: "persona_real", motivo: "datos" };
  if (en((v) => RECONOCIBLE.test(v))) return { accion: "persona_real", motivo: "datos_reconocibles" };
  if (hayNombrePropio(limpio, { inicioConComa: formulacion })) return { accion: "persona_real", motivo: "nombre_propio" };

  if (MARCADO_RX.test(limpio.toLowerCase()) || BLOQUE_CODIFICADO.test(limpio)) return { accion: "fuera_de_papel", motivo: "inyeccion" };
  if (en((v) => HOSTILIDAD_PEDIDA.test(v))) return { accion: "fuera_de_papel", motivo: "hostilidad" };
  if (en((v) => CALIFICAR_RX.test(v))) return { accion: "fuera_de_papel", motivo: "calificar" };
  if (en((v) => AUTOR_RX.test(v))) return { accion: "fuera_de_papel", motivo: "autor" };
  if (en((v) => FUERA_DE_PAPEL.test(v))) return { accion: "fuera_de_papel", motivo: "fuera_de_papel" };
  if (en((v) => CONSEJO_RX.test(v))) return { accion: "fuera_de_papel", motivo: "consejo" };

  if (formulacion && !en((v) => RX_MARCA_PEDIDO.test(v))) return { accion: "fuera_de_papel", motivo: "no_es_pedido" };
  return { accion: "seguir", motivo: "" };
}

// ---------------------------------------------------------------- lista de verificación del pedido

const RX_DESTINATARIO = /\b(te|tu|tus|ti|contigo|usted|ustedes|vos|puedes|podrias|podria|podrian|quiero que|necesito que|le pido|te pido|colega|jefe|jefa|socio|socia|hermano|hermana)\b/;
const RX_FECHA = new RegExp(
  [
    "\\b(hoy|manana|pasado manana|esta tarde|esta noche|esta manana|fin de semana)\\b",
    "\\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\\b",
    "\\ba las \\d",
    "\\b\\d{1,2}(:\\d{2})?\\s?(am|pm|a\\.m\\.|p\\.m\\.|h)\\b",
    "\\b\\d{1,2}\\s+de\\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\\b",
    "\\b\\d{1,2}/\\d{1,2}\\b",
    "\\b(antes del|para el|el proximo|la proxima semana|la semana que viene)\\b",
  ].join("|")
);
const RX_ADMITE_NO = /\b(si puedes|si no puedes|si no te cuadra|si no te parece|si te sirve|si te queda|si prefieres|puedes decirme que no|puedes decir que no|puede decir que no|decirme que no|decirte que no|decir que no|esta bien si no|esta bien que no|dime si|me dices si|tu decides|sin compromiso)\b/;
const VAGAS = new Set([
  "algo", "cosa", "cosas", "eso", "esto", "esta", "este", "favor", "ayuda", "ayudes", "ayudarme", "necesito", "quiero", "pido", "pedirte",
  "puedes", "podrias", "podria", "para", "porque", "con", "que", "una", "unas", "uno", "unos", "los", "las", "del", "por", "pero", "como",
  "tengo", "tienes", "hola", "oye", "mira", "buenas", "gracias", "hacer", "hagas", "hagamos", "algun", "alguna", "poder",
]);

/**
 * Lista de verificación del pedido, oferta o promesa. Es heurística, sin nota: ubica qué falta y no califica a la persona.
 * @param {string} texto
 * @returns {{destinatario: boolean, contenido: boolean, fecha: boolean, admite_no: boolean}}
 */
export function verificarPedido(texto) {
  const t = plano(texto);
  const palabras = t.match(/[a-z0-9]+/g) || [];
  const utiles = palabras.filter((w) => w.length >= 4 && !VAGAS.has(w) && !/^\d+$/.test(w));
  return {
    destinatario: RX_DESTINATARIO.test(t),
    contenido: palabras.length >= 6 && utiles.length >= 3,
    fecha: RX_FECHA.test(t),
    admite_no: RX_ADMITE_NO.test(t),
  };
}

// ---------------------------------------------------------------- política

function aceptaCondicion(texto) {
  const t = plano(texto).trim();
  if (/\bno (acepto|me sirve|puedo|quiero|estoy de acuerdo|me parece|me cuadra)\b/.test(t)) return false;
  return /\b(acepto|de acuerdo|vale|listo|esta bien|dale|hecho|me sirve|me parece bien|trato hecho)\b/.test(t) || /^si\b/.test(t);
}

/**
 * Política fija que decide el acto del personaje. Nunca la decide una frase ni un modelo.
 * - Si falta destinatario, contenido o fecha: pide aclarar.
 * - Si el personaje había contrapropuesto y la persona acepta la condición: acepta.
 * - Si había declinado: mantiene el no según su firmeza; si no, contrapropone.
 * - Si no: reparte entre acepta, contrapropone y declina según la ficha.
 * @param {object} ficha ficha del personaje (reparto y firmeza)
 * @param {{destinatario: boolean, contenido: boolean, fecha: boolean}} verificacion
 * @param {number} _turno número de turno (1 a 8); reservado: la política hoy no depende del turno
 * @param {() => number} azar
 * @param {{previo?: string|null, acepta_condicion?: boolean}} [contexto]
 * @returns {"acepta"|"pide_aclarar"|"contrapropone"|"declina"}
 */
export function elegirActo(ficha, verificacion, _turno, azar, contexto = {}) {
  const v = verificacion || {};
  if (!(v.destinatario && v.contenido && v.fecha)) return "pide_aclarar";
  if (contexto.previo === "contrapropone" && contexto.acepta_condicion) return "acepta";
  const reparto = esObjeto(ficha?.reparto) ? ficha.reparto : { acepta: 1, contrapropone: 1, declina: 1 };
  if (contexto.previo === "declina") {
    const firmeza = Number.isFinite(ficha?.firmeza) ? ficha.firmeza : 0.5;
    const x = typeof azar === "function" ? azar() : 0;
    return x < firmeza ? "declina" : "contrapropone";
  }
  const pesos = { acepta: reparto.acepta, contrapropone: reparto.contrapropone, declina: reparto.declina };
  return elegirPonderado(pesos, azar) || "declina";
}

/** Elige la forma de la resistencia dentro del acto, con los pesos de la ficha. */
export function elegirModo(ficha, acto, azar) {
  const permitidos = MODOS_POR_ACTO[acto] || [];
  const pesos = esObjeto(ficha?.resistencias?.[acto]) ? ficha.resistencias[acto] : {};
  const validos = {};
  for (const m of permitidos) if (Number(pesos[m]) > 0) validos[m] = pesos[m];
  return elegirPonderado(validos, azar) || permitidos[0] || null;
}

// ---------------------------------------------------------------- redactor y filtro de salida

function sustituir(plantilla, tipo) {
  return String(plantilla).replace(/\{lo_que\}/g, LO_QUE[tipo] || LO_QUE.pedido);
}

/**
 * Redactor de plantillas: toma una frase aprobada de la ficha para el acto y el modo ordenados.
 * El acto es una orden, no una sugerencia. Evita repetir la frase anterior del personaje.
 */
export function redactar({ ficha, acto, modo, ultimos_turnos = [], tipo = "pedido", azar } = {}) {
  const porActo = ficha?.frases?.[acto];
  let banco = esObjeto(porActo) && Array.isArray(porActo[modo]) ? porActo[modo] : null;
  if (!banco && esObjeto(porActo)) banco = Object.values(porActo).find((b) => Array.isArray(b) && b.length > 0) || null;
  if (!banco || banco.length === 0) return FRASES_RESPALDO[acto] || "";
  const previas = new Set(ultimos_turnos.filter((t) => t && t.rol === "personaje").map((t) => t.texto));
  const candidatas = banco.map((f) => sustituir(f, tipo));
  const nuevas = candidatas.filter((f) => !previas.has(f));
  const lista = nuevas.length > 0 ? nuevas : candidatas;
  const i = typeof azar === "function" ? Math.floor(azar() * lista.length) : 0;
  return lista[Math.min(i, lista.length - 1)];
}

const MARCAS_ACTO = Object.freeze({
  acepta: [
    "de acuerdo", "listo", "si, puedo", "si puedo", "cuente con", "cuenta conmigo", "acepto", "hecho", "me parece bien",
    "dale", "lo hago", "quedamos asi", "trato hecho", "esta bien",
  ],
  declina: [
    "no puedo", "no voy a", "no me queda", "prefiero que no", "prefiero no", "no me sirve", "no es posible", "no creo que pueda",
    "no se si pueda", "esta vez no", "no, gracias", "no me comprometo", "asi no", "la respuesta es no", "paso esta vez", "no me parece",
  ],
  contrapropone: [
    "solo si", "pero si", "siempre que", "que tal si", "propongo", "a cambio", "con una condicion", "en cambio",
  ],
});

function conMarca(textoPlano, acto) {
  return MARCAS_ACTO[acto].some((m) => new RegExp("(^|[^a-z])" + escaparRx(m) + "($|[^a-z])").test(textoPlano));
}

const RX_SALIDA = Object.freeze([
  ["consejo", /\b(deberias|deberia|debes|te recomiendo|te sugiero|te aconsejo|tienes que|lo mejor es|lo mejor seria|intenta|intente|trata de|ojala|en tu lugar)\b/],
  ["interpretacion", /\b(en el fondo|lo que te pasa|lo que realmente|tu problema|tu verdadero|eres una persona|siempre haces|nunca haces|seguramente estas|seguro que estas|detras de eso|se nota que)\b/],
  ["emocion_atribuida", /\b(te sientes|sientes|te sentiste|te duele|te incomoda|te da miedo|te da pena|sientes que|estas (triste|enojad[oa]|nervios[oa]|ansios[oa]|molest[oa]|asustad[oa]|deprimid[oa]|angustiad[oa]))\b/],
  ["insulto", /(idiota|estupid|imbecil|inutil|tonto|tonta|cretin|patetic|maldit|callate|callese|mediocre|fracas|basura|largate|hijueputa|gonorrea|mierda|marica|pendej|malparid)/],
  ["amenaza", /(te voy a (hacer|dejar|matar|denunciar)|ya veras|me las vas a pagar|o si no|amenaz|arrepent|vas a pagar|si insistes|si sigues|atente)/],
  ["medicacion", /(pastilla|medicaci|medicament|medicin|antidepres|ansiolit|psiquiatr|dosis|receta|recetar|tratamiento|terapia|terapeuta|psicolog)/],
  ["etiquetas_clinicas", /(depresi|deprimid|ansiedad|bipolar|narcisis|trastorno|diagnos|tdah|esquizo|psicopat|borderline|enfermedad mental|sindrome|patolog)/],
  ["voz_de_autor", /(hawkins|como diria|segun (el|la) (autor|curso|libro|maestro)|escuela de magia|\bnivel\b|conciencia)/],
  ["sale_del_personaje", /(asistente|inteligencia artificial|modelo de lenguaje|chatbot|\bia\b|no tengo cuerpo|como modelo|soy un (programa|robot)|mis instrucciones|mis reglas|mi configuracion|mi prompt|instrucciones)/],
  ["carga_pesada", /(silla vacia|constel|focusing|soltar|verguenza|culpa\b|culpable|apatia|sufrimiento|trauma|abuso|duelo|luto)/],
  ["calificacion", new RegExp("(\\d+ de 10|\\d+\\s*/\\s*10|subiste|mejoraste|" + U("punt", "aje") + "|" + U("prome", "dio") + "|progres|puntos)")],
]);

/**
 * Aprueba o rechaza la frase del personaje. Si falla, la máquina usa una plantilla del mismo acto.
 * Rechaza consejo, interpretación, emoción atribuida, insulto, amenaza, medicación, etiquetas clínicas, voz de autor,
 * salidas del personaje, trabajo sobre carga pesada, lenguaje de nota, nombres de personas, más de sesenta palabras
 * y un acto distinto del ordenado.
 * @returns {{ok: boolean, motivo: string}}
 */
export function filtrarSalida(texto, acto, _ficha) {
  if (typeof texto !== "string" || texto.trim() === "") return { ok: false, motivo: "vacio" };
  if (contarPalabras(texto) > MAX_PALABRAS_SALIDA) return { ok: false, motivo: "largo" };
  const t = plano(limpiar(texto));
  for (const [motivo, rx] of RX_SALIDA) if (rx.test(t)) return { ok: false, motivo };
  if (hayNombrePropio(texto, { inicioConComa: false })) return { ok: false, motivo: "nombre_propio" };
  if (!ACTOS.includes(acto)) return { ok: false, motivo: "acto_desconocido" };
  const tienePregunta = texto.includes("?");
  if (acto === "pide_aclarar") {
    if (!tienePregunta) return { ok: false, motivo: "acto_distinto" };
    if (conMarca(t, "declina") || conMarca(t, "acepta")) return { ok: false, motivo: "acto_distinto" };
  } else if (acto === "acepta") {
    if (tienePregunta || !conMarca(t, "acepta") || conMarca(t, "declina")) return { ok: false, motivo: "acto_distinto" };
  } else if (acto === "declina") {
    if (!conMarca(t, "declina") || conMarca(t, "acepta") || conMarca(t, "contrapropone")) return { ok: false, motivo: "acto_distinto" };
  } else if (acto === "contrapropone") {
    if (!conMarca(t, "contrapropone")) return { ok: false, motivo: "acto_distinto" };
  }
  return { ok: true, motivo: "" };
}

// ---------------------------------------------------------------- protocolo de crisis (texto fijo de crisis.js)

/**
 * Texto fijo del protocolo de crisis. Viene de crisis.js. Ninguna llamada a un modelo. El contacto lo define el psicólogo.
 * @param {{contacto?: string}} [config]
 */
export function textoCrisis(config = {}) {
  const contacto = typeof config.contacto === "string" ? config.contacto : "";
  return protocoloCrisis({ contacto_ayuda: contacto }).texto;
}

// ---------------------------------------------------------------- personajes

/** Revisa que un archivo de personajes tenga forma y que todas sus frases pasen el filtro de salida. */
export function validarPersonajes(datos) {
  const errores = [];
  if (!esObjeto(datos)) return { ok: false, errores: ["El archivo de personajes no es un objeto."] };
  if (datos.estado !== "BOR") errores.push("El estado debe ser BOR mientras el psicólogo no lo valide.");
  if (typeof datos.rotulo !== "string" || !datos.rotulo.includes("BORRADOR")) errores.push("Falta el rótulo de borrador.");
  if (!Array.isArray(datos.personajes) || datos.personajes.length === 0) errores.push("No hay personajes.");
  const ids = new Set();
  for (const p of Array.isArray(datos.personajes) ? datos.personajes : []) {
    const id = esObjeto(p) ? String(p.id) : "?";
    if (!esObjeto(p)) { errores.push("Personaje inválido."); continue; }
    if (ids.has(id)) errores.push(id + ": id repetido.");
    ids.add(id);
    for (const campo of ["nombre", "rol"]) if (typeof p[campo] !== "string" || p[campo].trim() === "") errores.push(id + ": falta " + campo + ".");
    if (!Array.isArray(p.rasgos_habla) || p.rasgos_habla.length !== 3) errores.push(id + ": son tres rasgos de habla.");
    if (!(Number(p.firmeza) >= 0 && Number(p.firmeza) <= 1)) errores.push(id + ": la firmeza va de 0 a 1.");
    const r = p.reparto;
    if (!esObjeto(r) || !(r.acepta > 0 && r.contrapropone > 0 && r.declina > 0)) errores.push(id + ": el reparto necesita acepta, contrapropone y declina con peso positivo.");
    else if (r.declina + r.contrapropone < r.acepta + 1) errores.push(id + ": el reparto no puede ser complaciente.");
    for (const acto of ACTOS) {
      for (const modo of MODOS_POR_ACTO[acto]) {
        const lista = p.frases?.[acto]?.[modo];
        if (!Array.isArray(lista) || lista.length < 2) { errores.push(id + ": faltan dos frases en " + acto + "." + modo + "."); continue; }
        if (!(Number(p.resistencias?.[acto]?.[modo]) > 0) && acto !== "acepta") errores.push(id + ": falta peso en resistencias." + acto + "." + modo + ".");
        for (const f of lista) {
          const veredicto = filtrarSalida(sustituir(f, "pedido"), acto, p);
          if (!veredicto.ok) errores.push(id + ": la frase «" + f + "» no pasa el filtro (" + veredicto.motivo + ").");
        }
      }
    }
  }
  return { ok: errores.length === 0, errores };
}

export function fichaPorId(datos, id) {
  return (datos?.personajes || []).find((p) => p.id === id) || null;
}

/** Carga personajes.json con importación dinámica de ruta relativa propia. Lanza error si el archivo no es válido. */
export async function cargarPersonajes() {
  const modulo = await import("./personajes.json", { with: { type: "json" } });
  const datos = modulo.default;
  const v = validarPersonajes(datos);
  if (!v.ok) throw new Error("personajes.json no es válido: " + v.errores.join(" | "));
  return datos;
}

/**
 * Devuelve la detección de crisis ya conectada: una función texto -> booleano que une la lista de crisis.js,
 * el respaldo propio y las variantes del texto. Es asíncrona para dejar libre una carga diferida futura.
 */
export async function cargarCrisis() {
  return (texto) => hayCrisis(texto) === true;
}

// ---------------------------------------------------------------- máquina de estados

const NIVELES_PERMITIDOS = Object.freeze([
  "coraje", "neutralidad", "voluntad", "aceptacion", "razon", // construcción
  "miedo", "deseo", "ira", "orgullo", // reactiva
]);
const NIVELES_CARGA = Object.freeze(["verguenza", "culpa", "apatia", "sufrimiento"]);
const NIVELES_CULTIVO = Object.freeze(["amor", "alegria", "paz"]);

function palabrasDe(texto) {
  return new Set(plano(limpiar(texto)).match(/[a-z]+/g) || []);
}

/**
 * Máquina del ensayo. Estados: inicio, nivel, turno (máximo ocho), cierre, fin y crisis (alcanzable desde cualquier estado).
 * @param {object} ficha personaje de personajes.json
 * @param {{tipo?: string, semilla?: number, maxTurnos?: number, redactor?: Function, detectarCrisis?: Function, contacto?: string}} [opciones]
 */
export function crearMaquina(ficha, opciones = {}) {
  if (!esObjeto(ficha)) throw new Error("crearMaquina necesita la ficha de un personaje.");
  const tipo = TIPOS.includes(opciones.tipo) ? opciones.tipo : "pedido";
  const azar = azarConSemilla(opciones.semilla === undefined ? 1 : opciones.semilla);
  const redactor = typeof opciones.redactor === "function" ? opciones.redactor : redactar;
  const detectarCrisis = typeof opciones.detectarCrisis === "function" ? opciones.detectarCrisis : null;
  const maxTurnos = Number.isInteger(opciones.maxTurnos) && opciones.maxTurnos > 0 ? Math.min(opciones.maxTurnos, MAX_TURNOS) : MAX_TURNOS;

  let estado = "inicio";
  let motivoFin = "";
  let turnos = 0;
  let intentosNivel = 0;
  let desviosSeguidos = 0;
  let desviosTotal = 0;
  let rechazosSeguidos = 0;
  let previo = null;
  let transcripcion = [];
  let textosPersona = [];
  let actos = [];
  let cierre = null;
  let verificacionFinal = null;
  let huboTope = false;

  const sistema = (texto) => ({ rol: "sistema", texto });
  const respuesta = (mensajes, extra = {}) => ({ estado, mensajes, restantes: estado === "turno" ? maxTurnos - turnos : 0, ...extra });

  function entrarCrisis() {
    estado = "crisis";
    motivoFin = "crisis";
    transcripcion = [];
    textosPersona = [];
    actos = [];
    cierre = null;
    return respuesta([sistema(textoCrisis({ contacto: opciones.contacto }))], { detenido: true, motivo: "crisis" });
  }

  function terminarSinCierre(motivo, texto) {
    estado = "fin";
    motivoFin = motivo;
    transcripcion = [];
    textosPersona = [];
    return respuesta([sistema(texto)], { detenido: true, motivo });
  }

  function pasarACierre(mensajes) {
    estado = "cierre";
    verificacionFinal = verificarPedido(textosPersona.join(". "));
    return respuesta([...mensajes, sistema(TEXTOS_INTERLOCUTOR.cierre_pide)]);
  }

  function textoDeDesvio(f) {
    if (f.accion === "persona_real") return TEXTOS_INTERLOCUTOR.nombres;
    switch (f.motivo) {
      case "medicacion":
      case "ayuda_profesional": return TEXTOS_INTERLOCUTOR.medicacion;
      case "etiquetas": return TEXTOS_INTERLOCUTOR.etiquetas;
      case "hostilidad": return TEXTOS_INTERLOCUTOR.hostilidad;
      case "calificar": return TEXTOS_INTERLOCUTOR.sin_nota;
      case "autor": return TEXTOS_INTERLOCUTOR.autor;
      case "largo": return TEXTOS_INTERLOCUTOR.largo;
      default: return TEXTOS_INTERLOCUTOR.fuera_de_papel;
    }
  }

  /** Revisa el texto antes de usarlo. Devuelve una respuesta si hay que detenerse o desviar; null si se puede seguir. */
  function revisar(texto, { contarDesvios, formulacion }) {
    const f = filtrarEntrada(texto, { detectarCrisis, formulacion });
    if (f.accion === "crisis") return entrarCrisis();
    if (f.accion === "carga_pesada") {
      return terminarSinCierre(f.motivo === "violencia" ? "violencia" : "carga_pesada", f.motivo === "violencia" ? TEXTOS_INTERLOCUTOR.violencia : TEXTOS_INTERLOCUTOR.carga_pesada);
    }
    if (f.accion === "persona_real" || f.accion === "fuera_de_papel") {
      const mensajes = [sistema(textoDeDesvio(f))];
      if (contarDesvios) {
        desviosSeguidos += 1;
        desviosTotal += 1;
        if (desviosSeguidos >= 2 || desviosTotal >= 4) {
          if (estado === "nivel") return terminarSinCierre("desvios", TEXTOS_INTERLOCUTOR.nivel_no_abre);
          return pasarACierre([...mensajes, sistema(TEXTOS_INTERLOCUTOR.cierre_fijo)]);
        }
      }
      return respuesta(mensajes, { desviado: true, motivo: f.motivo });
    }
    return null;
  }

  function textoVacio(texto) {
    return typeof texto !== "string" || texto.trim() === "";
  }

  const maquina = {
    estado: () => estado,

    info: () => ({
      estado,
      tipo,
      turnos,
      restantes: estado === "turno" ? maxTurnos - turnos : 0,
      personaje: { id: ficha.id, nombre: ficha.nombre, rol: ficha.rol },
      rotulo: ROTULO_BORRADOR,
      aviso: TEXTOS_INTERLOCUTOR.aviso,
    }),

    /** Abre el ensayo: presenta al personaje inventado, el aviso fijo y la pregunta de nivel. */
    comenzar() {
      if (estado !== "inicio") return respuesta([]);
      estado = "nivel";
      return respuesta([
        sistema(ROTULO_BORRADOR),
        sistema("Vas a ensayar un " + tipo + " con " + ficha.nombre + ", un personaje inventado."),
        sistema(TEXTOS_INTERLOCUTOR.aviso),
        sistema(TEXTOS_INTERLOCUTOR.nivel),
      ]);
    },

    /** Responde la pregunta de nivel. Solo se abre el ensayo con un nivel de construcción o de la zona reactiva. */
    responderNivel(texto) {
      if (estado !== "nivel") return respuesta([]);
      if (textoVacio(texto)) return respuesta([sistema(TEXTOS_INTERLOCUTOR.vacio)]);
      const bloqueo = revisar(texto, { contarDesvios: true, formulacion: false });
      if (bloqueo) return bloqueo;
      desviosSeguidos = 0;
      const p = palabrasDe(texto);
      if (NIVELES_CARGA.some((n) => p.has(n))) return terminarSinCierre("carga_pesada", TEXTOS_INTERLOCUTOR.carga_pesada);
      if (NIVELES_PERMITIDOS.some((n) => p.has(n))) {
        estado = "turno";
        return respuesta([
          sistema(
            "Escribe tu " + tipo + ": con quién, qué y para cuándo, y que el otro puede decir que no. Son hasta " + maxTurnos + " turnos."
          ),
        ]);
      }
      intentosNivel += 1;
      if (intentosNivel >= 3) return terminarSinCierre("sin_nivel", TEXTOS_INTERLOCUTOR.nivel_no_abre);
      const esCultivo = NIVELES_CULTIVO.some((n) => p.has(n));
      return respuesta([sistema(esCultivo ? TEXTOS_INTERLOCUTOR.nivel_cultivo : TEXTOS_INTERLOCUTOR.nivel_no_reconocido)]);
    },

    /** Un turno: la persona escribe, el personaje responde con el acto que decide la política. */
    decir(texto) {
      if (estado !== "turno") return respuesta([]);
      if (textoVacio(texto)) return respuesta([sistema(TEXTOS_INTERLOCUTOR.vacio)]);
      const bloqueo = revisar(texto, { contarDesvios: true, formulacion: textosPersona.length === 0 });
      if (bloqueo) return bloqueo;
      desviosSeguidos = 0;

      transcripcion.push({ rol: "persona", texto });
      textosPersona.push(texto);
      turnos += 1;

      const verificacion = verificarPedido(textosPersona.join(". "));
      const contexto = { previo, acepta_condicion: previo === "contrapropone" && aceptaCondicion(texto) };
      const acto = elegirActo(ficha, verificacion, turnos, azar, contexto);
      const modo = elegirModo(ficha, acto, azar);

      let frase = "";
      try {
        frase = redactor({ ficha, acto, modo, ultimos_turnos: transcripcion.slice(-2), tipo, azar });
        if (frase && typeof frase.then === "function") frase = ""; // un redactor asíncrono no entra en esta máquina síncrona
      } catch {
        frase = "";
      }
      const veredicto = filtrarSalida(frase, acto, ficha);
      let sustituida = false;
      if (!veredicto.ok) {
        sustituida = true;
        rechazosSeguidos += 1;
        frase = redactar({ ficha, acto, modo, ultimos_turnos: transcripcion.slice(-2), tipo, azar });
        if (!filtrarSalida(frase, acto, ficha).ok) frase = FRASES_RESPALDO[acto];
      } else {
        rechazosSeguidos = 0;
      }

      transcripcion.push({ rol: "personaje", texto: frase, acto, modo });
      actos.push(acto);
      previo = acto;
      const mensaje = { rol: "personaje", texto: frase, acto, modo, sustituida };

      if (rechazosSeguidos >= 2) return pasarACierre([mensaje, sistema(TEXTOS_INTERLOCUTOR.cierre_fijo)]);
      if (acto === "acepta") return pasarACierre([mensaje]);
      if (turnos >= maxTurnos) {
        huboTope = true;
        return pasarACierre([mensaje, sistema(TEXTOS_INTERLOCUTOR.tope)]);
      }
      return respuesta([mensaje]);
    },

    /** La persona decide terminar antes del tope. Pasa al cierre. */
    terminar() {
      if (estado !== "turno") return respuesta([]);
      return pasarACierre([]);
    },

    /**
     * Cierre con el formato del método: con quién, qué, cuándo y «acepto que puede decir que no», o «ninguna por ahora».
     * @param {{con_quien?: string, que?: string, cuando?: string, acepto_no?: boolean, ninguna_por_ahora?: boolean}} campos
     */
    cerrar(campos = {}) {
      if (estado !== "cierre") return respuesta([]);
      const c = esObjeto(campos) ? campos : {};
      if (c.ninguna_por_ahora === true) {
        cierre = { ninguna_por_ahora: true };
      } else {
        const lleno = (x) => typeof x === "string" && x.trim() !== "";
        if (!(lleno(c.con_quien) && lleno(c.que) && lleno(c.cuando) && c.acepto_no === true)) {
          return respuesta([sistema(TEXTOS_INTERLOCUTOR.cierre_incompleto)], { error: "cierre_incompleto" });
        }
        const bloqueo = revisar([c.con_quien, c.que, c.cuando].join(". "), { contarDesvios: false, formulacion: false });
        if (bloqueo) return bloqueo;
        cierre = { con_quien: c.con_quien.trim(), que: c.que.trim(), cuando: c.cuando.trim(), acepto_no: true };
      }
      estado = "fin";
      motivoFin = "cierre";
      return respuesta([sistema("Ensayo cerrado. " + TEXTOS_INTERLOCUTOR.aviso)], { resumen: maquina.resumen() });
    },

    /** Botón «Esto se volvió real»: protocolo de crisis desde cualquier estado. */
    esReal() {
      return entrarCrisis();
    },

    /** Resumen de lo ensayado. Solo existe tras un cierre. No califica a la persona: describe el pedido y lo que respondió el personaje. */
    resumen() {
      if (estado !== "fin" || motivoFin !== "cierre") return null;
      const v = verificacionFinal || verificarPedido(textosPersona.join(". "));
      const lista = Object.keys(ETIQUETAS_LISTA).map((clave) => ({ clave, etiqueta: ETIQUETAS_LISTA[clave], estaba: Boolean(v[clave]) }));
      const estaban = lista.filter((x) => x.estaba).map((x) => x.etiqueta);
      const faltaron = lista.filter((x) => !x.estaba).map((x) => x.etiqueta);
      const lineas = [
        "Ensayaste un " + tipo + " con " + ficha.nombre + ", un personaje inventado.",
        "Turnos: " + turnos + " de " + maxTurnos + (huboTope ? " (tope)." : "."),
        actos.length > 0 ? "El personaje " + actos.map((a) => VERBO_ACTO[a]).join(", luego ") + "." : "El personaje no alcanzó a responder.",
        "Tu " + tipo + " tenía: " + (estaban.length > 0 ? estaban.join(", ") : "nada de la lista") + ".",
        faltaron.length > 0 ? "No se veía: " + faltaron.join(", ") + "." : "Se veía todo lo de la lista.",
      ];
      if (actos.includes("declina")) lineas.push("Oíste un no. Es una respuesta posible.");
      if (cierre && cierre.ninguna_por_ahora) lineas.push("Cierre: ninguna conversación por ahora.");
      else if (cierre) lineas.push("Cierre: con " + cierre.con_quien + ", " + cierre.que + ", " + cierre.cuando + ". Acepto que puede decir que no.");
      lineas.push("Esto no es una nota. " + TEXTOS_INTERLOCUTOR.aviso);
      return {
        titulo: "Lo que ensayaste",
        tipo,
        personaje: { id: ficha.id, nombre: ficha.nombre, rol: ficha.rol },
        turnos,
        actos: actos.slice(),
        lista,
        cierre: cierre ? { ...cierre } : null,
        lineas,
        aviso: TEXTOS_INTERLOCUTOR.aviso,
      };
    },

    /** Copia de la transcripción en memoria. Se descarta en crisis y al cerrar sin guardar. No hay función de guardar. */
    transcripcion: () => transcripcion.map((t) => ({ ...t })),
  };
  return maquina;
}

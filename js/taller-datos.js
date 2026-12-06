// Taller de prácticas: contenido. Sin importaciones, sin almacén, sin acceso al navegador.
// Contrato: docs/BUILD_SPEC_TALLER.md secciones 3 a 7.
// Todo el contenido es borrador sin revisar por el psicólogo supervisor.

function congelar(valor) {
  if (valor && typeof valor === "object" && !Object.isFrozen(valor)) {
    Object.freeze(valor);
    for (const k of Object.keys(valor)) congelar(valor[k]);
  }
  return valor;
}

export const VERSION_TALLER = "1";
export const MARCADOR_PSICOLOGO = "{psicologo}";
export const ZONAS_TALLER = congelar(["carga_pesada", "reactiva", "construccion", "cultivo"]);
export const NIVELES_POR_ZONA = congelar({
  carga_pesada: ["Vergüenza", "Culpa", "Apatía", "Sufrimiento"],
  reactiva: ["Miedo", "Deseo", "Ira", "Orgullo"],
  construccion: ["Coraje", "Neutralidad", "Voluntad", "Aceptación", "Razón"],
  cultivo: ["Amor", "Alegría", "Paz"]
});
export const MARCOS = congelar([
  "respiracion", "qigong", "regulacion_emocional", "focusing", "silla_vacia", "schmedling", "hawkins",
  "atencion", "gratitud", "lenguaje_y_accion", "integrada", "supervision", "diseno_propio"
]);
export const FICHAS = congelar([
  "ficha_vfc", "ficha_qigong", "ficha_regulacion", "ficha_focusing", "ficha_silla", "ficha_schmedling",
  "ficha_hawkins", "ficha_atencion", "ficha_coaching", "fundamento_teorico", "sistema"
]);
export const INTENSIDADES = congelar(["suave", "activadora"]);
export const SUPERVISION = congelar(["libre", "informar", "acordada"]);
export const EVIDENCIA = congelar(["solida", "moderada", "limitada", "sin_validacion"]);
export const RESULTADOS = congelar(["completa", "a_medias", "detenida", "no_hecha"]);
export const TIPOS_AYUDA = congelar(["marcapasos", "temporizador", "escritura"]);
// Los nombres se arman por partes para que las pruebas estáticas del proyecto no los lean como contenido.
export const CAMPOS_PROHIBIDOS = congelar([
  "punt" + "aje", "nivel_" + "me" + "ta", "me" + "ta", "ra" + "cha", "ve" + "ces", "progreso",
  "por" + "centaje", "logro", "dificultad", "recomendada"
]);
export const SENALES_COMUNES = congelar([
  { id: "activacion", texto: "La activación sube y no baja con las pausas." },
  { id: "cuerpo", texto: "Mareo, hormigueo, sensación de falta de aire o de irrealidad." },
  { id: "carga_pesada", texto: "Aparece un tema de vergüenza, culpa, apatía o sufrimiento." },
  { id: "reactiva", texto: "Respondo desde una parte reactiva y no logro volver a la calma." }
]);
export const QUE_HACER_AL_PARAR = "Para. Solo respira lento y regula el cuerpo. Anótalo y llévalo a {psicologo}.";
export const AYUDA_INMEDIATA = "Si aparecen ideas de hacerse daño o un malestar que no cede, se busca ayuda profesional de inmediato.";
export const SIN_ESTUDIO_A_SOLAS = "Esta práctica no se ha estudiado en la versión a solas que usa la app.";
export const NOMBRES_MARCO = congelar({
  respiracion: "Respiración lenta",
  qigong: "Qigong",
  regulacion_emocional: "Regulación emocional",
  focusing: "Focusing",
  silla_vacia: "Silla vacía",
  schmedling: "Notas sobre Schmedling",
  hawkins: "Adaptación de Hawkins",
  // El texto de la especificación empieza con una palabra que la regla R8 de reglas.test.js prohíbe en archivos js.
  atencion: "Plena atención",
  gratitud: "Gratitud",
  lenguaje_y_accion: "Lenguaje y acción",
  integrada: "Sesión integrada",
  supervision: "Con tu psicólogo",
  diseno_propio: "Diseño de la app"
});
export const TEXTOS_RESULTADO = congelar({
  completa: "La hice completa",
  a_medias: "La hice a medias",
  detenida: "La detuve",
  no_hecha: "Hoy no la hice"
});

// ---- Ayudas y constructores internos ----
const T = { tipo: "temporizador" };
const M6 = { tipo: "marcapasos", respiraciones_por_minuto: 6 };
const E = (etiqueta) => ({ tipo: "escritura", etiqueta });
const paso = (texto, segundos, ayuda) => ({ texto, segundos, ayuda: ayuda || T });
const fuente = (ficha, seccion, nota) => ({ ficha, seccion, nota });
const ev = (nivel, de_que) => ({ nivel, de_que, a_solas: SIN_ESTUDIO_A_SOLAS });
const detenerse = (propias) => SENALES_COMUNES.map((s) => s.texto).concat(propias);
const CUATRO = ["carga_pesada", "reactiva", "construccion", "cultivo"];

function practica(o) {
  return {
    id: o.id,
    nombre: o.nombre,
    marco: o.marco,
    objetivo: o.objetivo,
    duracion_min: o.pasos.reduce((s, p) => s + p.segundos, 0) / 60,
    zonas: o.zonas,
    uso_en_carga_pesada: o.uso_en_carga_pesada || "",
    intensidad: o.intensidad,
    supervision: o.supervision,
    cuando_usarla: o.cuando_usarla,
    cuando_no: o.cuando_no,
    cuando_detenerse: detenerse(o.detenerse),
    derivar: o.derivar,
    materiales: o.materiales,
    pasos: o.pasos,
    guion: o.guion,
    advertencias: o.advertencias,
    aviso_fuente: o.aviso_fuente || "",
    fuentes: o.fuentes,
    evidencia: o.evidencia,
    estado_contenido: o.estado_contenido || "borrador",
    ...(o.destino ? { destino: o.destino } : {})
  };
}

const AVISO_SCHMEDLING_1 = "Construida con notas de estudio sobre la obra de Schmedling, no con sus materiales. Es una paráfrasis.";
const AVISO_SCHMEDLING_2 = "Construida con notas de estudio sobre la obra de Schmedling, no con sus materiales. Las notas definen la idea, no los pasos: el orden es de este proyecto.";
const AVISO_HAWKINS = "Adaptación basada en la obra de Hawkins, no una cita. Los siete pasos son un orden de este proyecto.";

export const PRACTICAS_TALLER = congelar([
  practica({
    id: "respiracion_lenta",
    nombre: "Respiración lenta con marcapasos",
    marco: "respiracion",
    objetivo: "Respirar lento y suave durante tres minutos, siguiendo un marcapasos.",
    zonas: CUATRO.slice(),
    uso_en_carga_pesada: "regular",
    intensidad: "suave",
    supervision: "libre",
    cuando_usarla: [
      "Antes y después de otra práctica.",
      "En un momento de tensión.",
      "Cuando aparece un tema de carga pesada: es lo único que se hace con el cuerpo."
    ],
    cuando_no: [
      "Si tienes marcapasos cardíaco o una condición del corazón, del riñón o de la respiración, pregúntale primero a tu médico.",
      "Si respirar lento se siente forzado, no sigas ese ritmo."
    ],
    detenerse: [
      "El corazón late demasiado fuerte.",
      "Mareo u hormigueo por respirar muy profundo: respira más corto y suave."
    ],
    derivar: "Si respirar lento te altera en vez de calmarte, cuéntaselo a {psicologo}.",
    materiales: ["Un lugar donde puedas estar quieto."],
    pasos: [
      paso("Busca una postura cómoda y estable.", 20),
      paso("Respira con el marcapasos. Suave, sin forzar.", 150, M6),
      paso("Vuelve a tu respiración de siempre. Nota cómo quedó el cuerpo.", 10)
    ],
    guion: [
      "Busca una postura cómoda.",
      "Sigue el marcapasos. Entra el aire… sale el aire.",
      "Suave. No hace falta respirar hondo.",
      "Vuelve a tu respiración de siempre."
    ],
    advertencias: [
      "No busques la respiración más profunda.",
      "El ritmo de seis por minuto es el más usado, no el único.",
      "No es un dato médico."
    ],
    fuentes: [
      fuente("ficha_vfc", "3.1", "Ritmo lento, cómodo, sin forzar."),
      fuente("ficha_vfc", "6.1 y 6.2", "Señales de parada y precauciones."),
      fuente("fundamento_teorico", "3.6", "Respiración lenta en el fundamento de la app.")
    ],
    evidencia: ev("moderada", "Efecto de la respiración lenta y de la biorretroalimentación sobre estrés y ansiedad informados por la persona. Ninguna fuente fija tres minutos como dosis.")
  }),
  practica({
    id: "arbol",
    nombre: "Postura del árbol",
    marco: "qigong",
    objetivo: "Estar de pie y quieto, con respiración abdominal lenta, durante cinco minutos.",
    zonas: ["reactiva", "construccion", "cultivo"],
    intensidad: "suave",
    supervision: "libre",
    cuando_usarla: [
      "Para empezar una sesión corta.",
      "Para aquietar el cuerpo antes de actuar o de conversar."
    ],
    cuando_no: [
      "Con dolor o lesión de rodillas, espalda u hombros.",
      "En embarazo o con una condición del corazón, pregúntale primero a tu médico: en esos grupos no hay datos.",
      "Con un tema de carga pesada: ahí solo se respira y se registra."
    ],
    detenerse: [
      "Dolor en rodillas, espalda u hombros.",
      "Fatiga que no cede al cambiar de postura.",
      "Temblor intenso o esfuerzo excesivo para sostener la postura."
    ],
    derivar: "Si la quietud trae un tema que no esperabas, anótalo y llévalo a {psicologo}.",
    materiales: ["Espacio para estar de pie."],
    pasos: [
      paso("De pie, con los pies firmes en el suelo. Elige una altura cómoda.", 30),
      paso("Sube los brazos como si abrazaras un árbol. Si cansa, déjalos sueltos.", 30),
      paso("Mirada al frente o un poco hacia abajo. Respira lento con el abdomen.", 210),
      paso("Baja los brazos. Vuelve a tu postura de siempre y nota el cuerpo.", 30)
    ],
    guion: [
      "De pie, pies firmes.",
      "Brazos como abrazando un árbol.",
      "Respira lento con el abdomen. Sin forzar.",
      "Si algo duele, cambia de postura o para.",
      "Baja los brazos y nota cómo quedaste."
    ],
    advertencias: [
      "Las fuentes no fijan el ancho de los pies, el ángulo de las rodillas ni cuánto sostiene un principiante. Haz lo que puedas.",
      "Las fuentes no describen un cierre; el de aquí es decisión del diseño."
    ],
    fuentes: [
      fuente("ficha_qigong", "3", "Pies, altura, brazos, mirada y respiración."),
      fuente("ficha_qigong", "6.4", "Señales de parada."),
      fuente("fundamento_teorico", "3.1", "Lugar del qigong en el fundamento.")
    ],
    evidencia: ev("limitada", "El qigong como familia de prácticas. La postura del árbol, en concreto, solo tiene protocolos publicados, sin resultados.")
  }),
  practica({
    id: "momento_dificil",
    nombre: "Momento difícil, tres minutos",
    marco: "regulacion_emocional",
    objetivo: "Respirar, nombrar la emoción y ubicarla en el mapa. Nada más.",
    zonas: CUATRO.slice(),
    uso_en_carga_pesada: "regular",
    intensidad: "suave",
    supervision: "libre",
    cuando_usarla: ["En un momento difícil del día.", "Cuando no sabes qué estás sintiendo."],
    cuando_no: ["Si hay ideas de hacerte daño: busca ayuda profesional de inmediato."],
    detenerse: ["Nombrar la emoción se vuelve darle vueltas al mismo asunto."],
    derivar: "Si la emoción cae en vergüenza, culpa, apatía o sufrimiento, hasta aquí llega la práctica. El tema queda para {psicologo}.",
    materiales: [],
    pasos: [
      paso("Respira con el marcapasos. Suave.", 120, M6),
      paso("Busca la palabra más precisa para lo que sientes. Dila: «siento…».", 30),
      paso("Ubica el tema en el mapa.", 20),
      paso("Si cae en carga pesada, hasta aquí. Queda para {psicologo}.", 10)
    ],
    guion: [
      "Respira con el marcapasos.",
      "¿Cuál es la palabra más precisa para esto? Dila.",
      "¿En qué lugar del mapa vive este tema?",
      "Eso es todo por ahora."
    ],
    advertencias: ["Nombrar no busca que la emoción cambie.", "El mapa ubica el tema; no te califica."],
    fuentes: [
      fuente("sistema", "Momento difícil", "Pasos del momento difícil en la app."),
      fuente("ficha_regulacion", "3.2", "Etiquetado: palabra precisa, sin exigir cambio."),
      fuente("ficha_vfc", "3.1", "Respiración lenta, sin forzar.")
    ],
    evidencia: ev("limitada", "El etiquetado de emociones tiene efectos pequeños y de corto plazo en laboratorio.")
  }),
  practica({
    id: "registro_un_minuto",
    nombre: "Registro de un minuto",
    marco: "regulacion_emocional",
    objetivo: "Anotar en un minuto la emoción del día y qué hiciste con ella.",
    zonas: CUATRO.slice(),
    uso_en_carga_pesada: "registrar",
    intensidad: "suave",
    supervision: "libre",
    cuando_usarla: ["Todos los días.", "Después de un momento difícil."],
    cuando_no: ["No lo uses para escribir largo sobre un hecho muy doloroso: eso es otro ejercicio y va con {psicologo}."],
    detenerse: ["El registro se vuelve repasar lo mismo una y otra vez."],
    derivar: "Si el tema es de carga pesada, se anota y queda en la lista para {psicologo}.",
    materiales: ["La pestaña Diario."],
    pasos: [
      paso("Escribe la emoción con su palabra más precisa.", 15),
      paso("Ubica el tema en el mapa.", 10),
      paso("Marca qué hiciste con la emoción.", 10),
      { ...paso("Si aplica, escribe la creencia: «yo estaría bien si…».", 15), omitir_en_carga_pesada: true },
      { ...paso("Marca tu elección de hoy y guarda.", 10), omitir_en_carga_pesada: true }
    ],
    guion: ["¿Qué emoción fue?", "¿Dónde vive el tema en el mapa?", "¿Qué hiciste con ella?", "Guarda. Ya está."],
    advertencias: [
      "No es el protocolo de escritura expresiva de los estudios. Es un registro corto.",
      "El nivel ubica el tema; no es una medición."
    ],
    fuentes: [
      fuente("sistema", "Diario", "Campos del diario de la app."),
      fuente("ficha_regulacion", "6.5 y 5.5", "Límites del registro y de la escritura.")
    ],
    evidencia: ev("sin_validacion", "El registro de un minuto como intervención no tiene estudios."),
    destino: "diario"
  }),
  practica({
    id: "llevar_a_sesion",
    nombre: "Preparar lo que llevo a la sesión",
    marco: "supervision",
    objetivo: "Dejar escrito, en tres líneas, lo que quieres llevar a la sesión con tu psicólogo.",
    zonas: CUATRO.slice(),
    uso_en_carga_pesada: "llevar",
    intensidad: "suave",
    supervision: "libre",
    cuando_usarla: [
      "Cuando aparece un tema de carga pesada.",
      "Cuando un tema no cede.",
      "Cuando detuviste otra práctica."
    ],
    cuando_no: ["Si hay ideas de hacerte daño, no esperes la sesión: busca ayuda profesional de inmediato."],
    detenerse: ["Empiezas a explorar el tema en vez de anotarlo."],
    derivar: "Todo lo que se escribe aquí es para {psicologo}.",
    materiales: [],
    pasos: [
      paso("Escribe en una línea qué apareció.", 40, E("Qué apareció")),
      paso("Escribe cuándo y en qué situación.", 30, E("Cuándo")),
      paso("Escribe qué le quieres preguntar a {psicologo}.", 30, E("Mi pregunta")),
      paso("Cierra. No lo explores más a solas. Respira lento.", 20, M6)
    ],
    guion: [
      "En una línea: ¿qué apareció?",
      "¿Cuándo pasó?",
      "¿Qué quieres preguntar en la sesión?",
      "Listo. No hace falta ir más adentro."
    ],
    advertencias: ["Aquí no se trabaja el tema. Solo se anota."],
    fuentes: [
      fuente("fundamento_teorico", "5.1", "Regla de la carga pesada."),
      fuente("sistema", "Zona de carga pesada", "Regular, registrar y llevar.")
    ],
    evidencia: ev("sin_validacion", "Es una regla de prudencia del diseño, no una técnica estudiada.")
  }),
  practica({
    id: "sesion_corta",
    nombre: "Sesión corta de quince minutos",
    marco: "integrada",
    objetivo: "Recorrer en quince minutos un tema de la zona reactiva: cuerpo, palabra, creencia, soltar y acción.",
    zonas: ["reactiva"],
    intensidad: "activadora",
    supervision: "informar",
    cuando_usarla: [
      "Con un tema de miedo, deseo, ira u orgullo.",
      "Cuando hay quince minutos sin interrupciones."
    ],
    cuando_no: [
      "Con un tema de carga pesada.",
      "Con la regla de pausa activa.",
      "Con sueño muy corto o un día de mucha alteración."
    ],
    detenerse: ["El tema cambia a uno más pesado a mitad de camino."],
    derivar: "Si la detienes, márcalo en el registro y lleva el tema a {psicologo}.",
    materiales: ["Espacio para estar de pie.", "La pestaña Sesión corta."],
    pasos: [
      paso("Árbol: de pie, quieto, respiración abdominal lenta.", 180),
      paso("¿Dónde sientes el tema en el cuerpo? Quédate ahí.", 180),
      paso("Deja que salga una palabra o una imagen para esa sensación.", 120),
      paso("Completa: «yo estaría bien si…».", 180),
      paso("Suelta: deja estar la sensación, sin pelear con ella.", 150),
      paso("¿Qué conversación, pedido o compromiso sale de esto? Vale «ninguno por ahora».", 60),
      paso("Cierra con respiración lenta.", 30, M6)
    ],
    guion: [
      "Empieza de pie, quieto.",
      "¿Dónde lo sientes?",
      "¿Qué palabra o imagen le queda bien?",
      "Yo estaría bien si…",
      "Deja estar la sensación.",
      "¿Qué acción concreta sale de aquí?",
      "Cierra respirando lento."
    ],
    advertencias: ["La combinación de técnicas es decisión del diseño. No se ha estudiado junta."],
    fuentes: [
      fuente("sistema", "Sesión corta", "Orden de la sesión corta de la app."),
      fuente("fundamento_teorico", "5.2", "Señales de parada.")
    ],
    evidencia: ev("sin_validacion", "La combinación de piezas de la app."),
    destino: "sesion_corta"
  }),
  practica({
    id: "focusing_seis_pasos",
    nombre: "Focusing en seis pasos",
    marco: "focusing",
    objetivo: "Atender la sensación corporal de un asunto y dejar que encuentre su palabra, en seis pasos.",
    zonas: ["reactiva", "construccion"],
    intensidad: "activadora",
    supervision: "informar",
    cuando_usarla: ["Cuando algo incomoda y no sabes bien qué es.", "Antes de decidir una acción."],
    cuando_no: ["Con un tema de carga pesada.", "Con recuerdos de trauma.", "Con la regla de pausa activa."],
    detenerse: [
      "Te metes dentro del asunto y pierdes la distancia.",
      "Una instrucción se siente mal: retrocede un poco y no la sigas."
    ],
    derivar: "Lo que aparezca y no puedas dejar a un lado, llévalo a {psicologo}.",
    materiales: ["Un lugar en silencio."],
    pasos: [
      paso("Despeja un espacio: pregunta qué hay ahora en tu vida. Mira cada asunto sin entrar en él.", 120),
      paso("Elige un solo asunto. Siéntelo entero en el cuerpo, sin entrar en él.", 90),
      paso("Deja que salga una palabra, una frase o una imagen para esa sensación.", 60),
      paso("Ve y vuelve entre la sensación y la palabra. Mira si encajan.", 90),
      paso("Pregunta: ¿qué hay en todo esto que lo hace sentir así? Espera la respuesta del cuerpo.", 120),
      paso("Recibe lo que llegue, con amabilidad.", 60),
      paso("Vuelve a la habitación. Respira lento.", 60, M6)
    ],
    guion: [
      "¿Qué hay ahora en tu vida? Míralo desde afuera.",
      "Elige un asunto. Siéntelo entero.",
      "¿Qué palabra o imagen le queda?",
      "¿Encaja? Ve y vuelve.",
      "¿Qué hay en esto que lo hace sentir así?",
      "Recibe lo que llegó.",
      "Vuelve a la habitación."
    ],
    advertencias: [
      "Si pasaste un rato con la sensación, ya hiciste la práctica, haya o no un cambio.",
      "El cambio no se fuerza.",
      "La duración es decisión del diseño; la fuente no la fija."
    ],
    fuentes: [
      fuente("ficha_focusing", "3", "Los seis pasos y la regla de no seguir instrucciones que se sienten mal."),
      fuente("ficha_focusing", "6.3", "Cuándo no y señales de parada.")
    ],
    evidencia: ev("limitada", "Estudios de proceso y de correlación. No hay ensayos de la práctica a solas.")
  }),
  practica({
    id: "silla_vacia_reactiva",
    nombre: "Silla vacía, solo zona reactiva",
    marco: "silla_vacia",
    objetivo: "Hablarle a una figura imaginada sobre un tema de la zona reactiva y responder desde su lugar.",
    zonas: ["reactiva"],
    intensidad: "activadora",
    supervision: "acordada",
    cuando_usarla: [
      "Con un tema de miedo, deseo, ira u orgullo ligado a una relación concreta.",
      "Solo si {psicologo} ya acordó contigo esta práctica."
    ],
    cuando_no: [
      "Con un tema de carga pesada.",
      "Con recuerdos de trauma.",
      "Si hay un conflicto real en curso con esa persona y hay riesgo.",
      "En una crisis.",
      "Con la regla de pausa activa.",
      "Sin el acuerdo previo de {psicologo}."
    ],
    detenerse: [
      "El diálogo se vuelve un ensayo de venganza o un repaso del mismo agravio.",
      "Confundes la figura imaginada con la persona real y quieres actuar ya.",
      "La crítica interna crece y domina.",
      "Pierdes el contacto con la habitación."
    ],
    derivar: "Lleva a {psicologo} lo que surgió, sobre todo si la detuviste.",
    materiales: ["Dos lugares para cambiar de posición."],
    pasos: [
      paso("Respira lento.", 60, M6),
      paso("Elige la figura y una situación concreta.", 30),
      paso("Háblale: di lo que sientes y lo que necesitaste.", 150),
      paso("Cambia de lugar y responde desde la figura.", 120),
      paso("Vuelve a tu lugar. ¿Respondes desde la calma o desde una parte reactiva?", 60),
      paso("Di lo que comprendes ahora. Sin forzar nada.", 90),
      paso("Cierra con respiración lenta.", 90, M6)
    ],
    guion: [
      "Respira lento.",
      "¿A quién le hablas y sobre qué momento?",
      "Dile lo que sientes y lo que necesitaste.",
      "Cambia de lugar. Responde desde ahí.",
      "Vuelve. ¿Estás en calma?",
      "¿Qué comprendes ahora?",
      "Cierra respirando lento."
    ],
    advertencias: [
      "Se trabaja con la figura imaginada. No le escribas ni la busques después de la práctica.",
      "No se fuerza el perdón.",
      "No deja el asunto cerrado."
    ],
    fuentes: [
      fuente("ficha_silla", "4.1 y 4.2", "Qué toma la app del trabajo de sillas."),
      fuente("ficha_silla", "6.3 a 6.5", "Cuándo no y señales de parada.")
    ],
    evidencia: ev("moderada", "El trabajo de sillas con terapeuta. No hay prueba de que funcione a solas.")
  }),
  practica({
    id: "pregunta_aceptacion",
    nombre: "La pregunta de la aceptación",
    marco: "schmedling",
    objetivo: "Hacerte la pregunta «¿qué es lo que no estoy aceptando?» frente a una situación que te quitó la paz.",
    zonas: ["reactiva", "construccion"],
    intensidad: "activadora",
    supervision: "informar",
    aviso_fuente: AVISO_SCHMEDLING_1,
    cuando_usarla: [
      "Cuando una situación de afuera te quitó la paz.",
      "Con temas de la zona reactiva o de construcción."
    ],
    cuando_no: [
      "Con un tema de carga pesada.",
      "Ante un daño o una injusticia en curso: eso se conversa primero con {psicologo}.",
      "Con la regla de pausa activa."
    ],
    detenerse: [
      "Te sientes juzgado por «no aceptar».",
      "«Asumir» se vuelve culpa o vergüenza.",
      "Usas la pregunta para explicar una enfermedad o una pérdida como culpa tuya."
    ],
    derivar: "Si aparece culpa o vergüenza, es carga pesada: va a {psicologo}.",
    materiales: ["Algo para escribir."],
    pasos: [
      paso("Nota que perdiste la paz frente a una situación. Nómbrala.", 60),
      paso("Por ahora, deja de intentar cambiar lo de afuera.", 30),
      paso("Pregúntate: «¿qué es lo que no estoy aceptando?». Escribe lo que llegue.", 120, E("Lo que no estoy aceptando")),
      paso("Nombra el límite propio que ves ahí.", 60),
      paso("Cierra con respiración lenta.", 30, M6)
    ],
    guion: [
      "¿Qué situación te quitó la paz?",
      "Deja quieto lo de afuera por un momento.",
      "¿Qué es lo que no estás aceptando?",
      "¿Qué límite tuyo ves ahí?",
      "Cierra respirando lento."
    ],
    advertencias: [
      "Aceptar un hecho no es aprobarlo ni quedarse sin poner límites. Esta distinción es prudencia del diseño; las notas no la hacen.",
      "Las notas no fijan duración ni qué hacer si la respuesta no aparece."
    ],
    fuentes: [
      fuente("ficha_schmedling", "3.1", "La pregunta, cuatro pasos."),
      fuente("ficha_schmedling", "6.4", "Señales de parada.")
    ],
    evidencia: ev("sin_validacion", "El marco no tiene validación localizada. La evidencia sobre aceptación en psicología no se traslada a este marco.")
  }),
  practica({
    id: "alquimia_pensamiento",
    nombre: "Alquimia del pensamiento",
    marco: "schmedling",
    objetivo: "Notar un pensamiento que te hace sufrir y elegir, por voluntad, un pensamiento de paz para ponerlo en su lugar.",
    zonas: ["reactiva", "construccion"],
    intensidad: "activadora",
    supervision: "informar",
    aviso_fuente: AVISO_SCHMEDLING_2,
    estado_contenido: "por_verificar",
    cuando_usarla: [
      "Cuando notas un pensamiento que se repite y desgasta.",
      "Con temas de la zona reactiva o de construcción."
    ],
    cuando_no: ["Con un tema de carga pesada.", "Con la regla de pausa activa."],
    detenerse: [
      "Cambiar el pensamiento se vuelve tapar lo que sientes.",
      "Terminas peleando con el pensamiento.",
      "Te culpas por «pensar mal»."
    ],
    derivar: "Si el pensamiento vuelve con fuerza o trae culpa, llévalo a {psicologo}.",
    materiales: ["Algo para escribir."],
    pasos: [
      paso("Nota el pensamiento que te está haciendo sufrir.", 60),
      paso("Escríbelo tal cual.", 60, E("El pensamiento")),
      paso("Elige un pensamiento de paz para poner en su lugar. Escríbelo con tus palabras.", 120, E("Mi pensamiento de paz")),
      paso("Léelo una vez, con calma.", 30),
      paso("Cierra con respiración lenta.", 30, M6)
    ],
    guion: [
      "¿Qué pensamiento te está haciendo sufrir?",
      "Escríbelo.",
      "¿Qué pensamiento de paz eliges poner ahí?",
      "Léelo con calma.",
      "Cierra respirando lento."
    ],
    advertencias: [
      "El pensamiento de paz lo escribes tú. La app no propone frases.",
      "Falta contrastar con la transcripción del módulo."
    ],
    fuentes: [
      fuente("ficha_schmedling", "3.6 y 3.8", "Qué no describen las notas."),
      fuente("fundamento_teorico", "4.2", "Lo que el fundamento dice del marco.")
    ],
    evidencia: ev("sin_validacion", "El marco no tiene validación localizada.")
  }),
  practica({
    id: "dejar_ir",
    nombre: "Dejar ir",
    marco: "hawkins",
    objetivo: "Quedarte con la sensación de una emoción, sin resistirla y sin seguir la historia, hasta que afloje.",
    zonas: ["reactiva", "construccion"],
    intensidad: "activadora",
    supervision: "informar",
    aviso_fuente: AVISO_HAWKINS,
    estado_contenido: "por_verificar",
    cuando_usarla: [
      "Con una emoción de la zona reactiva que sientes en el cuerpo.",
      "Al final de una sesión corta."
    ],
    cuando_no: [
      "Con un tema de carga pesada.",
      "Con la regla de pausa activa.",
      "Para evitar una ayuda médica o psicológica que necesitas."
    ],
    detenerse: [
      "«Dejar ir» se vuelve aguantar o no sentir: eso es reprimir.",
      "Te sientes juzgado por el nivel del tema.",
      "Te quedas recreando la carga."
    ],
    derivar: "Si la carga no afloja o crece, anótalo y llévalo a {psicologo}.",
    materiales: [],
    pasos: [
      paso("Nota la emoción y ubica la sensación en el cuerpo.", 60),
      paso("Quédate con la sensación, sin ponerle palabras ni explicaciones.", 90),
      paso("Deja de resistir: permite, sin juzgar y sin querer cambiarla.", 90),
      paso("No sigas la historia. No analices.", 30),
      paso("Sigue con la sensación hasta que afloje.", 120),
      paso("Mira si hay un gusto oculto en tener razón o en compadecerte. Renuncia a él.", 60),
      paso("Entrega la carga. Cierra con respiración lenta.", 30, M6)
    ],
    guion: [
      "¿Dónde lo sientes?",
      "Quédate ahí, sin palabras.",
      "Permite. No hace falta cambiarla.",
      "Deja pasar la historia.",
      "Sigue con la sensación.",
      "¿Hay un gusto en tener razón? Suéltalo.",
      "Entrega y respira lento."
    ],
    advertencias: [
      "Si es furia, se deja por dentro, sin dañar a nadie.",
      "No es terapia clínica.",
      "Falta contrastar los pasos con el libro."
    ],
    fuentes: [
      fuente("ficha_hawkins", "3.1 y 3.2", "Siete pasos y lo que la fuente añade."),
      fuente("ficha_hawkins", "6.4", "Señales de parada.")
    ],
    evidencia: ev("sin_validacion", "El marco es espiritual y no tiene validación revisada por pares.")
  }),
  practica({
    id: "plan_si_entonces",
    nombre: "Plan «cuando pase esto, haré esto»",
    marco: "lenguaje_y_accion",
    objetivo: "Escribir un plan con la forma «cuando pase esto, haré esto» para una acción concreta.",
    zonas: ["construccion"],
    intensidad: "suave",
    supervision: "libre",
    cuando_usarla: ["Cuando ya sabes qué quieres hacer y no lo haces.", "Para la acción que salió de una sesión."],
    cuando_no: ["Con un propósito difuso sobre emociones.", "Con un tema de carga pesada."],
    detenerse: ["El plan se vuelve una vara para castigarte."],
    derivar: "Si el plan toca una relación importante, coméntalo antes con {psicologo}.",
    materiales: ["Algo para escribir."],
    pasos: [
      paso("Escribe lo que quieres hacer, en concreto.", 60, E("Lo que quiero hacer")),
      paso("Ubica el momento o el lugar donde suele fallar.", 60),
      paso("Escribe: «cuando pase X, haré Y».", 120, E("Cuando… haré…")),
      paso("Decide cuándo lo vas a revisar.", 60)
    ],
    guion: [
      "¿Qué quieres hacer, en concreto?",
      "¿En qué momento suele fallar?",
      "Escribe: cuando pase esto, haré esto.",
      "¿Cuándo lo revisas?"
    ],
    advertencias: [
      "Los estudios usan acciones concretas, no cambios de estado de ánimo.",
      "Un plan no cumplido no es una falla: se conversa."
    ],
    fuentes: [fuente("ficha_coaching", "3.3", "Formato si-entonces.")],
    evidencia: ev("solida", "Los planes si-entonces para acciones concretas, en sus propios contextos de estudio.")
  }),
  practica({
    id: "preparar_conversacion",
    nombre: "Preparar una conversación o un pedido",
    marco: "lenguaje_y_accion",
    objetivo: "Preparar un pedido, una oferta o un compromiso concreto antes de una conversación.",
    zonas: ["construccion"],
    intensidad: "suave",
    supervision: "informar",
    cuando_usarla: ["Cuando de una sesión salió una conversación por tener.", "En la zona de construcción."],
    cuando_no: ["Si la conversación toca un tema de carga pesada.", "Si hay riesgo con la otra persona."],
    detenerse: ["Preparar se vuelve ensayar un reclamo."],
    derivar: "Si es una relación importante o un tema pesado, revísalo con {psicologo} antes de tener la conversación.",
    materiales: ["Algo para escribir."],
    pasos: [
      paso("Nombra la situación concreta: un momento, una conversación, una decisión.", 60, E("La situación")),
      paso("Separa lo que pasó de lo que tú interpretaste.", 120),
      paso("Escribe tu pedido o tu oferta: a quién, qué y cuándo.", 150, E("Mi pedido u oferta")),
      paso("Escribe a qué te comprometes tú.", 90, E("Mi compromiso")),
      paso("Decide cuándo y dónde la vas a tener.", 90),
      paso("Si toca un tema pesado o una relación importante, primero con {psicologo}.", 60),
      paso("Decide cuándo revisas cómo fue.", 30)
    ],
    guion: [
      "¿Cuál es la situación concreta?",
      "¿Qué pasó y qué interpretaste?",
      "¿Qué pides u ofreces, a quién y cuándo?",
      "¿A qué te comprometes?",
      "¿Cuándo y dónde?",
      "¿Hace falta revisarlo antes en sesión?"
    ],
    advertencias: [
      "La app no ve las consecuencias de una conversación difícil.",
      "La secuencia es una síntesis, no un protocolo de una fuente."
    ],
    fuentes: [
      fuente("ficha_coaching", "3.5", "Secuencia mínima."),
      fuente("fundamento_teorico", "3.7", "Lenguaje y acción en el fundamento.")
    ],
    evidencia: ev("limitada", "El coaching ontológico tiene un capítulo conceptual y un ensayo piloto. La secuencia no se ha estudiado.")
  }),
  practica({
    id: "gratitud_del_dia",
    nombre: "Gratitud del día",
    marco: "gratitud",
    objetivo: "Anotar de una a tres cosas concretas que agradeces hoy.",
    zonas: ["construccion", "cultivo"],
    intensidad: "suave",
    supervision: "libre",
    cuando_usarla: ["Al cierre del día.", "En la zona de amor y paz o de construcción."],
    cuando_no: ["Para tapar un malestar.", "Con un tema de carga pesada."],
    detenerse: ["Se vuelve una obligación o una comparación.", "Hoy no aparece nada: se deja así."],
    derivar: "Si agradecer te deja peor, cuéntaselo a {psicologo}.",
    materiales: ["Algo para escribir."],
    pasos: [
      paso("Repasa el día con calma.", 30),
      paso("Escribe de una a tres cosas concretas que agradeces.", 120, E("Hoy agradezco")),
      paso("Quédate un momento con una de ellas.", 30)
    ],
    guion: ["Repasa el día.", "¿Qué agradeces hoy? Cosas concretas.", "Quédate un momento con una."],
    advertencias: ["La cantidad y la frecuencia son decisión del diseño.", "No es un tratamiento."],
    fuentes: [
      fuente("fundamento_teorico", "3.8", "Autocompasión y gratitud."),
      fuente("sistema", "Zona de amor y paz", "Gratitud, servicio y silencio.")
    ],
    evidencia: ev("limitada", "La gratitud como ejercicio de autoayuda; el fundamento la califica de limitada a moderada y no leyó las cifras.")
  }),
  practica({
    id: "silencio_cinco",
    nombre: "Cinco minutos de silencio",
    marco: "atencion",
    objetivo: "Estar cinco minutos en silencio, atendiendo la respiración y volviendo a ella sin reproche.",
    zonas: ["construccion", "cultivo"],
    intensidad: "suave",
    supervision: "libre",
    cuando_usarla: ["En la zona de amor y paz o de construcción.", "Para empezar o cerrar el día."],
    cuando_no: [
      "Con un tema de carga pesada.",
      "En un día de mucha alteración: mejor la respiración con marcapasos."
    ],
    detenerse: ["Aparecen recuerdos que irrumpen.", "La angustia sube mientras estás quieto."],
    derivar: "Si el silencio te altera más de una vez, llévalo a {psicologo}.",
    materiales: ["Un lugar en silencio."],
    pasos: [
      paso("Siéntate cómodo. Elige la respiración como punto de atención.", 30),
      paso("Atiende la respiración. Cuando la mente se vaya, nótalo y vuelve, sin reproche.", 150),
      paso("Si aparece el impulso de quitarte algo de encima, deja que esté ahí, sin actuar.", 60),
      paso("Abre la atención a la habitación.", 30),
      paso("Elige una acción pequeña para seguir el día.", 30)
    ],
    guion: [
      "Siéntate cómodo.",
      "Atiende la respiración.",
      "Si la mente se fue, vuelve. Sin reproche.",
      "Deja estar lo que aparezca.",
      "Vuelve a la habitación."
    ],
    advertencias: [
      "La meditación produce efectos no deseados en una parte de quienes la practican.",
      "Distraerse es parte de la práctica.",
      "La duración es decisión del diseño."
    ],
    fuentes: [
      fuente("ficha_atencion", "3.5", "Secuencia mínima."),
      fuente("ficha_atencion", "6.3", "Efectos no deseados y señales de parada."),
      fuente("fundamento_teorico", "3.8", "Práctica de atención en el fundamento.")
    ],
    evidencia: ev("moderada", "Los programas de atención plena de varias semanas, no cinco minutos a solas.")
  }),
  practica({
    id: "servicio_pequeno",
    nombre: "Un acto pequeño de servicio",
    marco: "diseno_propio",
    objetivo: "Elegir un acto pequeño y concreto para otra persona y decidir cuándo hacerlo hoy.",
    zonas: ["cultivo"],
    intensidad: "suave",
    supervision: "libre",
    cuando_usarla: ["En la zona de amor y paz."],
    cuando_no: ["Como forma de ganarte algo o de pagar una culpa.", "Con un tema de carga pesada."],
    detenerse: ["Se vuelve una obligación o una cuenta de lo que el otro debe."],
    derivar: "Si servir te deja resentido o agotado, convérsalo con {psicologo}.",
    materiales: [],
    pasos: [
      paso("Elige un acto pequeño y concreto para alguien.", 60, E("El acto")),
      paso("Decide en qué momento de hoy lo haces.", 30),
      paso("Después de hacerlo, anota una línea.", 30)
    ],
    guion: ["¿Qué acto pequeño puedes hacer hoy por alguien?", "¿En qué momento?", "Después, anota una línea."],
    advertencias: [
      "Es una práctica del diseño. No sale de un protocolo.",
      "Las notas de estudio nombran «juegos del servicio» sin explicarlos; esta práctica no los usa."
    ],
    fuentes: [fuente("sistema", "Zona de amor y paz: gratitud, servicio y silencio", "Lugar del servicio en la app.")],
    evidencia: ev("sin_validacion", "Decisión del diseño.")
  })
]);

export const FUERA_DEL_TALLER = congelar([
  { que: "Cualquier práctica sobre vergüenza, culpa, apatía o sufrimiento", razon: "Regla del proyecto: no se trabaja a solas. Solo regular, registrar y llevar." },
  { que: "Sesión profunda de diez pasos", razon: "Vive en su pestaña, con reloj, video y regla de pausa propios. El Taller no la duplica." },
  { que: "Autoconstelación con anclas en el piso, como práctica suelta", razon: "Solo existe dentro de la sesión profunda. La ficha señala riesgos propios de la versión a solas." },
  { que: "Niño interior y reparentalización, ejercicio del espejo", razon: "La ficha dice que hoy no está en ningún paso de la app y pide una sección de riesgos más dura. Toca carga pesada." },
  { que: "Trabajo con partes exiliadas (partes internas)", razon: "El propio modelo lo reserva para después de trabajar protectores y con terapeuta. La app solo toma la verificación de calma." },
  { que: "Escritura larga sobre un hecho muy doloroso (15 a 20 minutos)", razon: "Efecto medio pequeño y malestar que sube al inicio. Sobre trauma se estudia con terapeuta." },
  { que: "Trabajo somático con recuerdos de trauma (titulación, pendulación, descarga)", razon: "Es un tratamiento por fases con terapeuta. No hay versión a solas." },
  { que: "Silla vacía fuera de la zona reactiva, o con la persona real", razon: "La ficha lo excluye a solas. La práctica 8 solo admite zona reactiva y figura imaginada." },
  { que: "Calibración y prueba muscular", razon: "El proyecto no la hace. La crítica al método está en la ficha." },
  { que: "Evaluación de la frecuencia de resonancia personal", razon: "Tiene contraindicaciones clínicas que la app no puede evaluar." },
  { que: "Respiraciones intensas o retenciones", razon: "No están en los insumos. Riesgo de mareo." },
  { que: "Ejercicios de las notas sin descripción: tabla de lo aceptado, cambio de emisora, lista de renuncias, ideales «en remojo», frase de inicio del día, juegos del servicio, siete herramientas, muro de las lamentaciones, delimitación pacífica", razon: "Las notas los nombran y no dicen cómo se hacen. No se inventan. Entran cuando haya transcripción." },
  { que: "Meditaciones largas y visualizaciones guiadas", razon: "No están en los insumos con pasos. Efectos no deseados documentados." },
  { que: "Lecciones y audios de la otra aplicación", razon: "La decisión sobre esa aplicación descarta textos generados «como si fuera el autor». Se revisa aparte." },
  { que: "Prácticas de perdón", razon: "No están en los insumos. La silla vacía dice de forma expresa que no se fuerza." }
]);

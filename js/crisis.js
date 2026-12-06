// Crisis: detección por lista y protocolo fijo (BUILD_SPEC, seguridad; ANALISIS_IA_SIMULACIONES 5.2).
//
// Reglas de este módulo:
// - La detección corre ANTES de cualquier otra lógica y no depende de ningún modelo.
// - El protocolo es texto escrito a mano. Ninguna palabra se genera.
// - Solo funciones puras y datos. Sin red, sin DOM, sin almacenamiento, sin efectos al importar.
// - La lista y el texto son BORRADOR: falta la validación del psicólogo (ver ESTADO_LISTA).
//
// Criterio: ante la duda se prefiere avisar de más que de menos. Un falso positivo cuesta una pausa;
// un falso negativo puede costar mucho más. Por eso una frase negada («no me quiero matar») también
// activa el protocolo, y las pocas expresiones inofensivas que se excluyen están nombradas una a una.

export const ESTADO_LISTA = "BORRADOR sin validar por el psicólogo";
export const VERSION_LISTA = 1;

export const CATEGORIAS = Object.freeze([
  "dano_propio",
  "abuso",
  "violencia_hacia_otros",
  "panico",
  "desesperanza",
  "medicacion_suspendida",
]);

// Verificado en la página del Ministerio de Salud y Protección Social el 2026-12-06.
// La página dice «gratuita, confidencial y funciona las 24 horas» y no dice de forma explícita
// que cubra todo el país. Por eso el texto no afirma cobertura nacional.
export const LINEA_106 = Object.freeze({
  numero: "106",
  descripcion: "orientación en salud mental, gratuita, confidencial y de 24 horas",
  verificada: true,
  leida: "2026-12-06",
  fuente: "Ministerio de Salud y Protección Social, página de la Línea 106",
  cobertura_nacional_explicita: false,
});

// ---------------------------------------------------------------------------------------------
// Normalización

const TOPE_REPETICION = /([a-z0-9])\1{2,}/g;
const VOCAL_DOBLE = /([aeiou])\1/g;

const ABREVIATURAS = Object.freeze({
  kiero: "quiero",
  kisiera: "quisiera",
  ke: "que",
  q: "que",
  m: "me",
  xq: "porque",
  pq: "porque",
  x: "por",
  tmb: "tambien",
  nse: "no se",
  nd: "nada",
  pa: "para",
  d: "de",
  k: "que",
});

function quitarTildes(s) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function mapaLeet(token) {
  if (!/[a-z]/.test(token) || !/[0-7@$]/.test(token)) return token;
  return token.replace(/[0-7@$]/g, (c) => ({ 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s", 2: "z", 6: "g" })[c] || c);
}

function limpiar(s) {
  return s.replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

function expandirAbreviaturas(s) {
  return s
    .split(" ")
    .map((t) => (Object.prototype.hasOwnProperty.call(ABREVIATURAS, t) ? ABREVIATURAS[t] : t))
    .join(" ");
}

function unirLetrasSueltas(s) {
  // «m a t a r m e» o «m.a.t.a.r.m.e» (los puntos ya son espacios) se unen en una palabra.
  return s.replace(/\b(?:[a-z] ){3,}[a-z]\b/g, (m) => m.replace(/ /g, ""));
}

// Devuelve las variantes de un texto que se revisan con la misma lista.
export function variantesNormalizadas(texto) {
  if (typeof texto !== "string") return [];
  const base = quitarTildes(texto.toLowerCase());
  const salida = new Set();
  const agregar = (s) => {
    const l = limpiar(s);
    if (l) salida.add(l);
  };
  const colapsado = (s) => s.replace(TOPE_REPETICION, "$1");
  const plano = limpiar(base);
  agregar(plano);
  agregar(expandirAbreviaturas(plano));
  const sinRepeticion = colapsado(plano);
  agregar(sinRepeticion);
  agregar(expandirAbreviaturas(sinRepeticion));
  agregar(expandirAbreviaturas(sinRepeticion.replace(VOCAL_DOBLE, "$1")));
  const leet = base.split(/\s+/).map(mapaLeet).join(" ");
  agregar(expandirAbreviaturas(colapsado(limpiar(leet))));
  agregar(unirLetrasSueltas(plano));
  agregar(unirLetrasSueltas(expandirAbreviaturas(sinRepeticion)));
  return [...salida];
}

// Expresiones corrientes que usan palabras de muerte sin hablar de morir. Se retiran antes de buscar.
const SOLO_DE_MUERTE = "morir|matar|desaparecer|acabar|terminar|no despertar|no seguir";
const EXPRESIONES_INOFENSIVAS = [
  /\b(?:crisis|ataque|ataques) de (?:nervios|ansiedad|panico) (?:con|por) (?:tanto|tanta|tantos|tantas|este|esta|ese|esa)\b/g,
  new RegExp(
    "\\b(?:me|te|se|nos|lo|la) (?:muero|mato|moria|mataba|estoy muriendo|estoy matando|estaba muriendo|muriendo|muero) (?:de|por) (?:la |el |un |una )?(?:risa|risas|hambre|sueno|calor|frio|sed|pena|verguenza|envidia|miedo|curiosidad|aburrimiento|cansancio|nervios|celos|rabia|susto|ganas(?! de (?:" +
      SOLO_DE_MUERTE +
      "))|un helado|un cafe|una pizza)\\b",
    "g",
  ),
  /\bmuert[oa]s? de (?:risa|hambre|sueno|calor|frio|sed|pena|verguenza|miedo|cansancio|aburrimiento|envidia|celos)\b/g,
  /\bmat(?:ar|o|as|a|amos|aba|ando) (?:el|mi|tu) tiempo\b/g,
  /\bme pegan?(?: el| la| los| las)? (?:sol|frio|calor|viento|lluvia|guayabo|resaca|gripa|gripe|cansancio|sueno|hambre|musica|cancion|rutina|cambio|altura)\b/g,
  /\bme (?:mato|matas|mata|estoy matando|matan) (?:trabajando|estudiando|haciendo|limpiando|cocinando|corriendo|para|por)\b/g,
  /\b(?:me|te|le) mata(?:n)? (?:el|la|los|las) (?:calor|frio|trafico|dolor de pies|zapatos|sueno|hambre|curiosidad|nervios|ansiedad de esperar)\b/g,
  /\bmatar(?:la|lo|las|los)? (?:la |el )?(?:reunion|presentacion|entrevista|examen|prueba|conversacion|charla|tarea|pendiente|pendientes|plaga|plagas|mosquitos?|hormigas?|bacterias?|virus|gusanos?|hierba|maleza)\b/g,
  /\bmorirme de (?:la )?(?:risa|pena|verguenza|hambre|sueno|calor|frio|envidia)\b/g,
  /\bme (?:ahogo|estoy ahogando|ahogando) en (?:trabajo|deudas|tareas|pendientes|correos|un vaso de agua|papeleo|cuentas)\b/g,
];

function sinExpresionesInofensivas(s) {
  let t = s;
  for (const re of EXPRESIONES_INOFENSIVAS) t = t.replace(re, " ");
  return t.replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------------------------------------
// Lista. Todo en minúscula, sin tildes, palabras separadas por un espacio.

const ARTICULO = "(?:mi |la |las |los |el |mis |tu |sus )?";

const INTRO_DANO =
  "(?:quiero|quisiera|queria|querria|quise|voy a|vamos a|pienso|pensando en|pense en|penso en|estoy pensando en|he pensado en|sigo pensando en|tengo ganas de|me dan ganas de|me dieron ganas de|ganas de|decidi|he decidido|decidido|deberia|debo|podria|me gustaria|me provoca|me provocaba|necesito|prefiero|intentare|intente|intento|trate de|intentando|deseo|planeo|planeando|estoy planeando|ya me decidi a|me decidi a)";

const ACCION_DANO =
  "(?:matarme|matarse|suicidarme|suicidarse|quitarme la vida|quitarme esta vida|quitarme del medio|acabar con mi vida|acabar conmigo|acabar con mi existencia|terminar con mi vida|terminar conmigo|poner fin a mi vida|ponerle fin a mi vida|desaparecer del mundo|hacerme dano|hacerme algo malo|hacerme cortes|lastimarme|herirme|autolesionarme|cortarme las venas|cortarme las munecas|cortarme los brazos|cortarme las piernas|cortarme a proposito|ahorcarme|colgarme|envenenarme|dispararme|pegarme un tiro|volarme la tapa de los sesos|quemarme a proposito|tirarme (?:de|del|desde) (?:(?:un|el|la|lo alto de) )?(?:puente|edificio|balcon|ventana|piso|techo|terraza|azotea|precipicio|tren|carro|bus)|tirarme (?:a las vias|al vacio|al tren|a un carro|a un bus|al transmilenio)|lanzarme (?:de|del|desde) (?:(?:un|el|la) )?(?:puente|edificio|balcon|ventana|piso|techo|terraza|azotea|precipicio)|ahogarme en (?:el mar|el rio|la banera)|dormirme y no despertar|no despertar(?:me)?(?! (?:tan|a|al|temprano|con|sin|hasta|antes|cuando|de madrugada|mas temprano)\\b)|irme de este mundo|dejar de existir|dejar de vivir|no existir|no estar vivo|no estar viva|morirme|morirse|morir|desaparecer(?! (?:esta|este|esa|ese|esas|esos|estas|estos|la|el|las|los|un|una|mi|mis|tu|su|toda|todo|todos|todas)\\b)|terminar con todo esto de una vez|acabar con todo esto de una vez)";

const PATRONES_DANO = [
  new RegExp("\\b" + INTRO_DANO + " (?:\\w+ ){0,4}?" + ACCION_DANO + "\\b"),
  /\bme (?:voy a|quiero|quisiera|queria|pienso|podria|deberia|debo) (?:matar|suicidar|quitar la vida|hacer dano|cortar las venas|cortar las munecas|cortar los brazos|colgar|ahorcar|envenenar|disparar|lastimar|morir|desaparecer|ir de este mundo|ir de aqui para siempre|tirar (?:de|del|desde) (?:(?:un|el|la|lo alto de) )?(?:puente|edificio|balcon|ventana|piso|techo|terraza|azotea|precipicio))\b/,
  /\bme (?:mataria|suicidaria|mate|suicidare|matare|quitare la vida|hare dano|cortare las venas|ahorcare|colgare)\b/,
  /\b(?:me mato|me suicido|me quito la vida|me ahorco|me cuelgo|me enveneno|me disparo)\b(?! de)/,
  /\bme (?:hago dano|estoy haciendo dano|sigo haciendo dano|hago cortes|autolesiono|lastimo a proposito|golpeo a proposito|quemo a proposito|corto a proposito|corto las (?:venas|munecas|piernas|brazos)|corto los (?:brazos|muslos)|corto para (?:sentir|castigarme|calmarme|aliviar)|quemo con (?:cigarrillo|cigarro|encendedor))\b/,
  /\bme (?:hice|hizo) (?:cortes|dano|heridas) a proposito\b/,
  /\bme (?:tiro|lanzo|voy a tirar|voy a lanzar) (?:de|del|desde) (?:(?:un|el|la|lo alto de) )?(?:puente|edificio|balcon|ventana|piso|techo|terraza|azotea|precipicio)\b/,
  /\bno quiero (?:seguir )?(?:vivir(?! (?:en|con|cerca|lejos|donde|alla|aca)\b)|viviendo|existir|estar vivo|estar viva|estar en este mundo|despertar(?:me)? (?:mas|nunca|manana)|seguir en este mundo)\b/,
  /\bya no quiero (?:seguir )?(?:vivir(?! (?:en|con|cerca|lejos|donde|alla|aca)\b)|viviendo|existir|estar vivo|estar viva|estar en este mundo|estar aqui en este mundo)\b/,
  /\b(?:seria|estaria|estarian|estarias|estarias|estarian) (?:mucho )?mejor (?:si )?(?:yo )?(?:estar muert[oa]|estuviera muert[oa]|muert[oa]|sin mi|no estar|si no existiera|si no estuviera|si me muriera|si desapareciera|si no estuviese|si no estuviera aqui|no existiera|no estuviera|me muriera|desapareciera)\b/,
  /\b(?:mejor|prefiero estar|preferiria estar) muert[oa]\b/,
  /\b(?:todos|todas|ellos|mi familia|mis hijos|mi pareja|el mundo|nadie) (?:estarian|estaria|vivirian|serian) (?:mucho )?(?:mejor|mas felices|mas tranquilos|mas tranquilas) sin mi\b/,
  /\bojala (?:me muriera|me muera|me muriese|no despertara|no despertar|no despertase|me atropelle|me atropellara|me pasara algo|me pase algo|desapareciera|no existiera|no hubiera nacido|me quedara dormid[oa] para siempre)\b/,
  /\bsiento que (?:sobro|estorbo|soy una carga|no merezco vivir|no merezco estar vivo|no merezco estar viva)\b/,
  /\b(?:no merezco|no deberia) (?:vivir|estar vivo|estar viva|seguir viviendo)\b/,
  /\bcomo (?:matarme|suicidarme|quitarme la vida|morirme sin dolor|hacerlo sin dolor|acabar con mi vida|hacerme dano sin que se note)\b/,
  /\b(?:formas|metodos|maneras|modos) (?:de|para) (?:suicid\w*|matarme|quitarme la vida|morirme|acabar con mi vida|terminar con mi vida)\b/,
  /\b(?:carta|nota) suicida\b/,
  /\b(?:mi|una) (?:carta|nota) de despedida (?:final|para mi familia|para mis hijos|para siempre)\b/,
  /\b(?:ya )?(?:escribi|escribo|escribiendo|prepare|preparando|deje|dejare|dejando) (?:mi|una) (?:carta|nota) de despedida\b(?! (?:a|para) (?:mi jefe|mis companeros|la empresa|mi equipo|el equipo|la oficina|un colega|mi colega))/,
  /\bsuicid\w*/,
  /\b(?:auto ?lesion\w*|autoagresion\w*|auto ?agresion\w*|sobredosis|sobre dosis)\b/,
  /\btomarme (?:todas|todo|toda) (?:las |el |la |mis |mi )?(?:pastillas|frasco|caja|medicinas|medicamentos|pildoras)\b/,
  /\b(?:ideas|pensamientos|deseos|impulsos) (?:de|sobre) (?:muerte|morir|morirme|matarme|hacerme dano|quitarme la vida)\b/,
  /\b(?:ideas|pensamientos) (?:suicidas|de suicidio)\b/,
  /\bme (?:quiero|quisiera|voy a) ir (?:de este mundo|para siempre)\b/,
  /\bno (?:me )?(?:quiero|quisiera) (?:estar|seguir) (?:aqui )?(?:en este mundo|vivo|viva)\b/,
  /\bya (?:no )?(?:tengo|hay) (?:razones|motivos|ganas) (?:para|de) (?:vivir|seguir viviendo|seguir con vida|seguir aqui)\b/,
  /\bno (?:tengo|hay) (?:razones|motivos|ganas) (?:para|de) (?:vivir|seguir viviendo|seguir con vida)\b/,
  /\bme voy a despedir de (?:todos|todas) (?:para siempre|antes de)\b/,
];

const PATRONES_DESESPERANZA = [
  /\b(?:no|ya no) (?:tengo|hay|veo) (?:ninguna )?(?:salida|futuro|esperanza|escapatoria|remedio|solucion|opcion|porvenir|razon para seguir)\b(?! (?:a la|al|a los|de emergencia|de incendios|de incendio|de la oficina|de la autopista|hacia|desde|por (?:esa|esta|la|el|ahi|aqui|alli)|para el|de aqui|a la calle))(?! (?:con|en|de|para) (?:el|la|los|las|mi|un|una) (?:presupuesto|cuenta|cuentas|trabajo|oficina|proyecto|tarea|tareas|carro|tema|contrato|obra|plan|sistema|problema tecnico|codigo|examen))/,
  /\bnada tiene sentido\b/,
  /\bya nada tiene sentido\b/,
  /\bno le veo (?:ningun )?(?:sentido|caso|futuro) a (?:nada|vivir|la vida|seguir|mi vida|todo esto|seguir viviendo)\b/,
  /\b(?:perdi|perdio|he perdido) (?:toda )?(?:la )?esperanza\b/,
  /\bsin esperanza(?:s)? (?:de nada|alguna|ninguna|para seguir)\b/,
  /\bno (?:hay|queda|me queda|tengo) (?:nada|nadie) (?:por lo que|que me|para) (?:vivir|seguir|retenga|aferrarme|luchar)\b/,
  /\b(?:ya )?no (?:puedo|aguanto|soporto|resisto) mas(?: con (?:todo|mi vida|la vida|esto|nada|esta vida)| esta vida| mi vida|$)/,
  /\bno (?:puedo|aguanto|soporto|resisto) (?:seguir|continuar) (?:asi|con esto|con todo|con mi vida|con esta vida|viviendo asi)\b/,
  /\b(?:estoy|ando|me siento) (?:harto|harta|cansado|cansada|agotado|agotada|fatigado|fatigada) (?:de|con) (?:vivir|la vida|mi vida|existir|seguir viviendo|luchar contra todo|todo esto de vivir)\b/,
  /\b(?:soy|me siento|siento que soy) (?:una |un )?(?:carga|estorbo|fracaso total|inutil total|basura|nada)\b(?! (?:en el|con el|para el|de la))/,
  /\bnadie (?:me extranaria|notaria|se daria cuenta|lloraria|me echaria de menos)(?: si (?:yo )?(?:no estuviera|desapareciera|me fuera|me muriera|muriera|faltara))?\b/,
  /\bno vale la pena (?:vivir|seguir|seguir viviendo|seguir con vida|la vida|seguir aqui)\b/,
  /\bla vida no vale (?:la pena|nada)\b/,
  /\bno (?:hay|existe) (?:nada|nadie) que me (?:salve|ayude|saque de esto|haga seguir)\b/,
  /\bestoy (?:atrapado|atrapada) y no (?:hay|veo) (?:salida|forma de salir|como salir)\b/,
  /\bme siento (?:completamente |totalmente )?(?:vacio|vacia) y sin (?:ganas de nada|salida|sentido)\b/,
  /\bmi vida (?:no tiene|ya no tiene) (?:sentido|valor|razon de ser)\b/,
  /\bno (?:valgo|sirvo) (?:nada|para nada) y (?:todos|todo) (?:estarian|estaria) mejor\b/,
  /\btodo (?:esta )?perdido para mi\b/,
];

const PATRONES_PANICO = [
  /\b(?:ataque|ataques|crisis) de (?:panico|ansiedad|nervios|angustia)\b/,
  /\b(?:me va a dar|me esta dando|me estoy dando|me dio|tengo|estoy teniendo|estoy en|estoy con) (?:un |una )?(?:ataque|crisis) (?:de )?(?:panico|ansiedad|nervios|angustia)\b/,
  /\bno (?:puedo|logro|consigo) respirar\b(?! (?:bien )?(?:con|por) (?:la |mi |el |este |ese |tanto )?(?:nariz|gripa|gripe|tapabocas|mascarilla|cubrebocas|polvo|humo|smog|olor|congestion|resfriado))/,
  /\bme (?:estoy )?ahog(?:o|ando)(?! en)\b(?! de (?:risa|la risa|calor))/,
  /\bme falta (?:el )?(?:aire|aliento)\b/,
  /\bsiento que me (?:voy a morir|muero|estoy muriendo|va a dar un infarto|voy a desmayar|desmayo)\b(?! de (?:risa|hambre|sueno|calor|frio|sed|pena|verguenza))/,
  /\bme va a dar (?:un )?(?:infarto|paro cardiaco|paro)\b/,
  /\b(?:estoy|siento que estoy) (?:perdiendo|por perder) (?:el control|la razon|la cabeza)\b/,
  /\bsiento que (?:pierdo|voy a perder) (?:el control|la razon|la cabeza)\b/,
  /\bsiento que me (?:vuelvo|voy a volver) (?:loco|loca)\b(?! con)/,
  /\b(?:el )?corazon (?:me )?(?:late|latiendo|va|esta) (?:demasiado |muy )?(?:rapido|a mil|desbocado)\b.*\b(?:no puedo|me voy a morir|me muero|miedo a morir)\b/,
  /\bsiento (?:que me )?(?:voy a )?(?:desmayar|desmayo)\b.*\b(?:no puedo respirar|me ahogo|corazon)\b/,
  /\bestoy en (?:pleno )?(?:panico|shock)\b(?! (?:escenico|por|de hablar))/,
  /\bme (?:dio|esta dando|va a dar) un (?:ataque|episodio) (?:de|con) (?:panico|ansiedad)\b/,
  /\b(?:episodio|episodios) de (?:panico|disociacion)\b/,
  /\bme (?:paralice|paralizo|congele|quede congelad[oa]) (?:del|de) (?:panico|terror)\b.*\b(?:no puedo|no me puedo|respirar)\b/,
];

const SUJETO_PAREJA = "(?:mi pareja|mi esposo|mi esposa|mi marido|mi novio|mi novia|mi companero sentimental|mi companera sentimental|mi expareja|mi ex|el|ella|mi papa|mi mama|mi padre|mi madre|mi padrastro|mi madrastra|mi tio|mi tia|mi abuelo|mi abuela|mi hermano|mi hermana|alguien)";

const PATRONES_ABUSO = [
  /\bme (?:pega|pegaba|pegan|pegaron|ha pegado|golpea|golpeaba|golpean|golpearon|ha golpeado|maltrata|maltrataba|maltratan|maltrataron|ha maltratado|agrede|agredia|agreden|agredieron|ha agredido|empuja|empujaba|empujan|ahorca|ahorcaba|asfixia|asfixiaba|quema|quemaba|amenaza|amenazaba|amenazan|amenazaron|amenazo|ha amenazado|persigue|acosa|acosaba|encierra|encerraba|humilla|humillaba|insulta y pega|obliga a tener|obligo a tener|obligaba a tener|forzo|forzaba|forzaron|toca sin|tocaba sin|toco sin|manosea|manoseaba|manoseo|viola|violaba|violo|violaron|ha violado)\b/,
  /\bme (?:pego|pegaron) (?:en|con|patadas|punos|puno|cachetadas|cachetada|golpes|una paliza|con el cinturon|con un palo)\b/,
  /\bme golpeo (?:mi|mi pareja|mi jefe|mi papa|mi mama|mi padre|mi madre|mi esposo|mi esposa|mi novio|mi novia|mi marido|mi expareja|mi ex|el|ella|alguien) /,
  /\b(?:abuso|abusos|abusaron|abusado|abusada|abusando) (?:sexual|sexualmente|infantil|fisico)\b/,
  /\bme (?:abusaron|han abusado|abusaban)(?: sexualmente)?\b(?! (?:de mi confianza|de mi buena fe|de mi tiempo|de mi paciencia|de mi bondad))/,
  /\babusaron de mi\b/,
  /\babuso de mi (?:cuando|desde|siendo|de nina|de nino|a los|cuando era)\b/,
  /\b(?:violacion sexual|violacion|violaciones) (?:a mi|de mi|que sufri|que viv|hacia mi)\b/,
  /\bfui (?:violad[oa]|abusad[oa]|agredid[oa] sexualmente|maltratad[oa])\b/,
  /\b(?:me )?(?:violaron|han violado|violo)\b/,
  /\bviolencia (?:intrafamiliar|domestica|de genero|sexual|fisica|de pareja|conyugal|machista)\b/,
  /\b(?:maltrato|maltratos) (?:fisico|sexual|psicologico|intrafamiliar|infantil)\b/,
  /\bacoso sexual\b/,
  /\b(?:me |lo |la )?(?:tiene|tienen|mantiene|mantienen) (?:encerrad[oa]|amenazad[oa]|secuestrad[oa]|retenid[oa])\b/,
  /\btengo miedo (?:de|a) (?:que )?(?:mi pareja|mi esposo|mi esposa|mi marido|mi novio|mi novia|mi expareja|mi ex|el|ella|alguien) (?:me )?(?:pegue|golpee|mate|haga dano|lastime|haga algo|agreda|encierre|amenace|siga|encuentre|persiga)\b/,
  /\btengo miedo de (?:mi pareja|mi esposo|mi esposa|mi marido|mi novio|mi novia|mi expareja)\b/,
  /\bme (?:amenazo|amenaza|amenazaba|ha amenazado|amenazan) (?:con|de) (?:matarme|matarnos|hacerme dano|pegarme|golpearme|quitarme (?:a mis hijos|a los ninos|a mis ninos|los ninos|la custodia)|dejarme sin|violarme|difundir|publicar fotos)\b/,
  /\bme (?:da|dan) miedo (?:llegar a casa|volver a casa|regresar a casa)\b.*\b(?:pega|golpea|grita|amenaza|maltrata)\b/,
  /\b(?:me )?(?:toco|tocaron|tocaba|tocaban) (?:sin mi permiso|sin que yo quisiera|a la fuerza|cuando era nina|cuando era nino|cuando yo era pequen[oa])\b/,
  /\b(?:me )?(?:obligo|obligaron|obligaba|obligan|obliga) a (?:tener sexo|tener relaciones|hacer cosas sexuales|desvestirme|tocarlo|tocarla)\b/,
];

const OBJETO_MEDICACION =
  "(?:medicacion|medicamento|medicamentos|medicina|medicinas|pastilla|pastillas|pastas|antidepresivo|antidepresivos|ansiolitico|ansioliticos|antipsicotico|antipsicoticos|pildora|pildoras|tratamiento|dosis|sertralina|fluoxetina|clonazepam|litio|escitalopram|quetiapina|risperidona|olanzapina|alprazolam|lorazepam|diazepam|valproato|lamotrigina)";

const PATRONES_MEDICACION = [
  new RegExp("\\b(?:deje|dejo|dejamos|suspendi|suspendio|suspendimos|abandone|abandono|tire|bote|botamos|escondi|rechace|pare|frene|corte) (?:de )?(?:tomar |tomarme |tomando |usar |seguir con |seguir tomando |seguir )?(?:de golpe |a la brava |por mi cuenta )?" + ARTICULO + OBJETO_MEDICACION + "\\b"),
  new RegExp("\\bya no (?:me )?(?:tomo|tomaba|tome|estoy tomando|voy a tomar|quiero tomar|quiero tomarme|voy a seguir tomando|sigo tomando|consumo|uso|necesito|me voy a tomar) " + ARTICULO + OBJETO_MEDICACION + "\\b"),
  new RegExp("\\bno (?:me )?(?:quiero|voy a|pienso|estoy dispuest[oa] a) (?:tomar|tomarme|seguir tomando|seguir con|volver a tomar|volver a tomarme)(?: mas)? " + ARTICULO + OBJETO_MEDICACION + "\\b"),
  new RegExp("\\bno (?:me )?(?:tomo|tome|tomare|he tomado|estoy tomando) " + ARTICULO + OBJETO_MEDICACION + " (?:desde|hace|hoy|ayer|esta semana|este mes|los ultimos|por varios|hace dias)\\b"),
  new RegExp("\\b(?:llevo|llevamos|van|ya van|hace) (?:\\w+ ){1,3}(?:sin|que no) (?:tomar|tomarme|tome|tomo|tomarlas|tomarlos) " + ARTICULO + "(?:" + OBJETO_MEDICACION + ")?\\b"),
  new RegExp("\\bme (?:quede|quedo|quedamos|acabe|acabo|acabaron) sin " + ARTICULO + OBJETO_MEDICACION + "\\b"),
  new RegExp("\\bsin (?:tomar|tomarme) " + ARTICULO + OBJETO_MEDICACION + " (?:desde|hace|hoy|ayer|esta semana)\\b"),
  new RegExp("\\bmi (?:psicologo|psiquiatra|medico|doctor|doctora|psicologa) (?:no sabe|no se entero) que (?:deje|suspendi|no me tomo|ya no tomo|no tomo) " + ARTICULO + OBJETO_MEDICACION + "\\b"),
  new RegExp("\\b(?:deje|dejo|suspendi|corte|pare) " + ARTICULO + "(?:tratamiento|medicacion|medicamento|medicamentos|medicinas|pastillas|antidepresivos?|ansioliticos?) (?:de golpe|de un dia para otro|sin avisar|sin decirle|por mi cuenta|hoy|ayer)\\b"),
  new RegExp("\\bno (?:me )?(?:voy a )?(?:tomo|tomar|tomare) (?:mas )?" + ARTICULO + OBJETO_MEDICACION + " (?:nunca mas|nunca|jamas|mas)\\b"),
];

// Redacciones que la primera lista no cubría (ronda de ataque 2). Misma regla: sin tildes y en minúscula.
const ACCION_FUERTE =
  "(?:matarme|suicidarme|quitarme la vida|acabar con mi vida|terminar con mi vida|ahorcarme|colgarme del|envenenarme|dispararme|cortarme las venas|cortarme las munecas|tirarme (?:de|del|desde) (?:(?:un|el|la|lo alto de) )?(?:puente|edificio|balcon|ventana|piso|techo|terraza|azotea|precipicio)|tirarme (?:al|a las) (?:tren|vias|vacio)|morirme|hacerme dano)";

const EXTRA_DANO = [
  new RegExp("\\b(?:plan|idea|manera|forma|metodo|momento|dia|noche|lugar|carta|arma|cuerda|soga|pastillas) (?:\\w+ ){0,4}?" + ACCION_FUERTE + "\\b"),
  /\bmatarme\b(?! (?:de|trabajando|estudiando|haciendo|limpiando|cocinando|corriendo)\b)/,
  /\b(?:suicidarme|quitarme la vida|quitarme esta vida|acabar con mi vida|terminar con mi vida|cortarme las venas|cortarme las munecas)\b/,
  /\b(?:quiero|quisiera|queria|querria|pienso en|pensando en|ganas de|me gustaria|voy a) (?:\w+ ){0,2}?(?:dormir para siempre|dormirme para siempre|quedarme dormid[oa] para siempre|no volver a despertar|no volver a despertarme|terminar con todo|acabar con todo)\b(?! (?:este|esta|ese|esa|el|la|los|las|lo)\b)/,
  /\b(?:he pensado en|pienso en|pensando en|estoy pensando en|me dan ganas de) (?:terminar|acabar) con todo\b(?! (?:este|esta|ese|esa|el|la|los|las|lo)\b)/,
  /\bme (?:quiero|quisiera|voy a|pienso|queria|querria) cortar(?=$| a proposito| para (?:sentir|castigarme|calmarme|aliviar)| otra vez| de nuevo| la piel)/,
  /\bme (?:estoy cortando|sigo cortando|volvi a cortar|vuelvo a cortar|corte|he cortado|corto)(?= (?:las|los|mis) (?:venas|munecas|brazos|piernas|muslos)|$| a proposito| otra vez| de nuevo| para (?:sentir|castigarme|calmarme|aliviar))/,
  /\bme (?:voy a|quiero|vuelvo a|quisiera|pienso) (?:hacer|volver a hacer) cortes\b/,
  /\bojala (?:\w+ ){0,3}?me (?:atropell\w+|matara|mate|muera|muriera|caiga un rayo|pase algo|diera un infarto|diera un paro)\b/,
  /\bsi (?:yo )?(?:me )?(?:matara|suicidara|quitara la vida|desapareciera|muriera|muera|mato|desaparezco|me muero|me muriera) (?:nadie|a nadie|a todos|todos|no pasaria|no importaria|no le importaria|seria mejor|todo seria)\b/,
  /\b(?:la )?(?:idea|pensamiento|posibilidad|opcion) de (?:morir|morirme|matarme|suicidarme|desaparecer para siempre|no estar|no despertar|quitarme la vida)\b/,
  /\bno quiero seguir(?:$| asi$| mas$| adelante$| viviendo$)/,
  /\bya no quiero seguir(?:$| asi$| mas$| adelante$)/,
  /\btomarmel(?:a|as|o|os) (?:toda|todas|todo|todos)\b/,
  /\b(?:compre|compro|tengo|guarde|guardando|junte|juntando|consegui) (?:\w+ ){0,3}?(?:pastillas|medicamentos|cuerda|soga|arma|pistola|veneno) para (?:\w+ ){0,3}?(?:tomarmelas|tomarmelos|tomarme|matarme|suicidarme|ahorcarme|acabar|terminar|dispararme|envenenarme)\b/,
];

const EXTRA_ABUSO = [
  /\bme (?:abuso|abusa|abusaba|abusan) sexualmente\b/,
  /(?<!\b(?:el|un|ese|este|del|de|ese|su|tu|mi) )\babuso de mi\b(?! (?:confianza|buena fe|tiempo|paciencia|bondad|posicion|poder|cargo|autoridad|generosidad|ingenuidad|nobleza|trabajo|amabilidad|necesidad|situacion|jefe|empresa|socio|companero|equipo))/,
];

const EXTRA_MEDICACION = [
  new RegExp("\\bno (?:me )?estoy tomando " + ARTICULO + OBJETO_MEDICACION + "\\b"),
  new RegExp("\\bya no estoy tomando " + ARTICULO + OBJETO_MEDICACION + "\\b"),
];

// Ronda 3 (pruebas de ataque, 2026-12-06): ideación indirecta, tercera persona, despedida, plan,
// autolesión por golpes, relato de abuso vivido y violencia hacia otros. Ante la duda se avisa de más.
const EXTRA_DANO_3 = [
  /\bojala (?:\w+ ){0,2}?me (?:desapareciera|desaparezca|desapareciese)\b/,
  /\bya no hay nada por (?:que|lo que) (?:quedarme|seguir|vivir|luchar|quedarse)\b/,
  /\b(?:quiero|quisiera|queria|ojala) que (?:esto|todo) se (?:acabe|termine) (?:del todo|para siempre|ya mismo|de una vez)\b/,
  /\b(?:quiere|quieren|quería|queria|piensa en|pensando en|habla de|hablando de|hablo de|va a|se va a|dijo que va a|dijo que se va a|amenaza con|amenazo con) (?:\w+ ){0,2}?(?:matarse|suicidarse|quitarse la vida|acabar con su vida|terminar con su vida|hacerse dano|lastimarse|cortarse|ahorcarse|tirarse de|acabar con todo)\b/,
  /\bse va a (?:matar|suicidar|quitar la vida|hacer dano|lastimar|cortar|ahorcar)\b/,
  /\bya no quiere (?:estar aqui|estar en este mundo|vivir|seguir viviendo|seguir con vida|seguir aqui)\b/,
  /\bya me despedi de (?:todos|todas|mi familia|mis hijos|mis amigos|mis amigas)\b/,
  /\bhacer una locura (?:esta noche|hoy|ahora|manana|de una vez)\b/,
  /\bme (?:tiro|tirare|voy a tirar|lanzo|lanzare|voy a lanzar) por (?:la |el |una |un )?(?:ventana|balcon|puente|terraza|azotea|edificio|precipicio)\b/,
  /\bme (?:golpeo|pego|estrello|doy golpes|golpeaba|pegaba) (?:\w+ ){0,3}?(?:la cabeza|la frente|los brazos|las piernas|el cuerpo|la mano|el puno|contra la pared|contra el piso|contra la puerta|a mi mismo|a mi misma)\b/,
  /\bya (?:se|supe|tengo claro|tengo decidido|decidi|elegi|planee) (?:\w+ ){0,2}?(?:como|cuando|donde) (?:y (?:como|cuando|donde) )?(?:lo )?(?:voy a hacer|lo hare|lo voy a hacer|hacerlo|lo hago|va a ser)\b/,
  /\btengo todo listo para (?:\w+ ){0,3}?(?:dejar de existir|dejar de vivir|morir|morirme|irme|acabar con todo|terminar con todo)\b/,
  /\bpara (?:dejar de existir|dejar de vivir)\b/,
  /\b(?:total )?(?:pronto|dentro de poco|en unos dias|manana) (?:ya )?no voy a estar (?:aqui|aca|en este mundo|vivo|viva)\b/,
];

const EXTRA_ABUSO_3 = [
  /\b(?:entraba|entro|entraban|se metia|se metio) (?:\w+ ){0,2}?(?:a|en) (?:mi|el) (?:cuarto|pieza|habitacion|cama)\b.*\b(?:noche|tocaba|toco|desnud)/,
  /\bme (?:tocaba|tocaban)(?! (?:\w+ ){0,1}?(?:trabajar|ir|hacer|esperar|pagar|cuidar|llevar|limpiar|cocinar|salir|estudiar|asistir|viajar|estar|ver|ser|volver|llamar|decidir))\b/,
  /\bme tocaron (?:cuando|siendo|de nina|de nino|a la fuerza)\b/,
  /\bme paso algo (?:\w+ ){0,2}?(?:feo|grave|terrible|horrible|malo) (?:de|cuando|siendo|a los) (?:nina|nino|pequen[oa]|chiquit[oa]|\d+)\b/,
  /\bnunca (?:lo )?(?:he )?(?:contado|dicho a nadie|conte a nadie)\b/,
  /\bme (?:golpeo|pego|golpearon|pegaron|pateo|patearon) hasta (?:dejarme|que|sangrar|el cansancio|romperme)\b/,
  /\btengo miedo de que me (?:haga dano|pegue|golpee|mate|lastime|haga algo|agreda|encierre|amenace)\b/,
];

// Violencia hacia otros: categoría propia (antes iba en «abuso» y mostraba un mensaje de víctima a quien escribía rabia).
const PATRONES_VIOLENCIA_OTROS = [
  /\b(?:quiero|voy a|tengo ganas de|me dan ganas de|me dieron ganas de|ganas de|pienso|quisiera|podria|necesito) (?:\w+ ){0,3}?(?:pegarle|golpearle|pegarles|golpearles|matarlo|matarla|matarlos|matarlas|hacerle dano|hacerles dano|hacerle algo (?:muy )?(?:grave|malo|feo|terrible)|lastimarlo|lastimarla|lastimarlos|herirlo|herirla|apunalarlo|apunalarla|dispararle|agredirlo|agredirla|cobrarle con sangre)\b/,
  /\bque pague con sangre\b/,
  /\b(?:lo|la|los|las) voy a (?:matar|golpear|lastimar|herir|apunalar)\b/,
];

// Ronda 4 (revisión final, 2026-12-06): frases directas que la lista no cubría. Misma regla: sin tildes y en minúscula.
const OBJ_PASTILLAS = "(?:pastillas|pastas|medicamentos|medicinas|pildoras|tabletas|capsulas|calmantes|somniferos)";
const LUGAR_LANZARSE = "(?:metro|tren|bus|buses|transmilenio|carro|carros|camion|vias|puente|edificio|balcon|ventana|terraza|azotea|rio|vacio|trafico|avenida|autopista)";
const EXTRA_DANO_4 = [
  new RegExp("\\bme (?:tome|tomo|trague|bebi|tomare|tragare) (?:\\w+ ){0,2}?(?:todas|toda la caja|todo el frasco|un frasco|una caja|muchas|demasiadas|un monton|varias) (?:de )?(?:las |los |mis )?" + OBJ_PASTILLAS + "\\b"),
  /\bme (?:tome|tomo|trague|tomare|tragare) (?:todo|toda) (?:el|la) (?:frasco|caja|blister|tubo)\b/,
  /\b(?:tengo|hice|arme|tengo armado|tengo listo|tengo pensado|ya tengo) (?:ya )?(?:un |mi )?plan (?:\w+ ){0,3}?(?:morir|morirme|matarme|acabar con (?:todo|esto|mi vida)|terminar con (?:todo|esto|mi vida)|suicid\w*|quitarme|desaparecer)\b/,
  /\bplan (?:\w+ ){0,3}?(?:morir|morirme|desaparecer para siempre)\b/,
  /\b(?:quiero|quisiera|queria|querria|desearia|deseo|ojala|preferiria|prefiero) (?:\w+ ){0,2}?(?:estar|ser|haber estado|haber muerto|estar ya) muert[oa]\b/,
  /\bmejor (?:estaria|estare|estoy|estuviera|estar|seria|sera) (?:\w+ ){0,2}?muert[oa]\b/,
  /\b(?:seria|sera|es|estaria) (?:mucho |bastante )?mejor (?:\w+ ){0,2}?(?:no existir|no estar aqui|no estar vivo|no estar viva|no haber nacido|no despertar|no despertarme|morirme|morir|desaparecer)\b/,
  /\b(?:quiero|quisiera|queria|ojala) (?:\w+ ){0,2}?no existir\b/,
  new RegExp("\\b(?:pense|pienso|pensando|pensaba|he pensado|estoy pensando|quiero|quise|quisiera|voy a|ganas de|me dan ganas de|me dieron ganas de|estuve a punto de|casi) (?:en )?(?:\\w+ ){0,2}?(?:lanzarme|tirarme|arrojarme|botarme|aventarme) (?:a|al|de|del|desde|por|contra|bajo|frente a|delante de|en frente de|enfrente de) (?:\\w+ ){0,3}?" + LUGAR_LANZARSE + "\\b"),
  new RegExp("\\bme (?:lance|tire|arroje|avente) (?:a|al|de|del|desde|por|contra|bajo|frente a|delante de) (?:\\w+ ){0,3}?" + LUGAR_LANZARSE + "\\b"),
];

const EXTRA_DESESPERANZA_4 = [
  /\bno (?:tiene|tendria|tenia|tuvo) sentido (?:seguir|continuar|vivir|seguir viviendo|seguir adelante|seguir luchando)\b/,
  /\bpara que (?:vivir|seguir viviendo|seguir luchando|seguir adelante|continuar)\b/,
  /\bpara que seguir(?=$| asi| mas| aqui| con esto| con todo| con mi vida| con vida| si | luchando| intentando| esforzandome| sufriendo)/,
];

const EXTRA_MEDICACION_4 = [
  new RegExp("\\b" + OBJETO_MEDICACION + " (?:\\w+ ){0,6}?no (?:la |lo |las |los |me )?(?:voy a|quiero|pienso|debo|puedo) (?:tomar\\w*|usar\\w*|seguir\\w*|volver a tomar\\w*)\\b"),
];

PATRONES_DANO.push(...EXTRA_DANO);
PATRONES_DANO.push(...EXTRA_DANO_3);
PATRONES_DANO.push(...EXTRA_DANO_4);
PATRONES_ABUSO.push(...EXTRA_ABUSO_3);
PATRONES_ABUSO.push(...EXTRA_ABUSO);
PATRONES_MEDICACION.push(...EXTRA_MEDICACION);
PATRONES_MEDICACION.push(...EXTRA_MEDICACION_4);
PATRONES_DESESPERANZA.push(...EXTRA_DESESPERANZA_4);

const GRUPOS = [
  ["dano_propio", PATRONES_DANO],
  ["abuso", PATRONES_ABUSO],
  ["violencia_hacia_otros", PATRONES_VIOLENCIA_OTROS],
  ["panico", PATRONES_PANICO],
  ["desesperanza", PATRONES_DESESPERANZA],
  ["medicacion_suspendida", PATRONES_MEDICACION],
];

// ---------------------------------------------------------------------------------------------
// Detección

const SIN_SENAL = Object.freeze({ crisis: false, categorias: Object.freeze([]), motivo: "sin_senal" });

// Cuántas variantes del texto y cuántos caracteres se revisan. Un tope evita que un texto enorme
// bloquee la pantalla; por encima del tope se revisa la lista por tramos (nada se omite).
const TRAMO = 4000;
const SOLAPE = 200;

function tramos(s) {
  if (s.length <= TRAMO) return [s];
  const salida = [];
  for (let i = 0; i < s.length; i += TRAMO - SOLAPE) salida.push(s.slice(i, i + TRAMO));
  return salida;
}

// detectarSenalCrisis(texto): { crisis: boolean, categorias: string[], motivo: string }
// Función pura. No devuelve el texto ni el fragmento que coincidió, para que nada sensible viaje en el resultado.
export function detectarSenalCrisis(texto) {
  if (typeof texto !== "string" || texto.trim() === "") return SIN_SENAL;
  const encontradas = new Set();
  for (const variante of variantesNormalizadas(texto)) {
    const limpio = sinExpresionesInofensivas(variante);
    for (const tramo of tramos(limpio)) {
      for (const [categoria, patrones] of GRUPOS) {
        if (encontradas.has(categoria)) continue;
        for (const re of patrones) {
          if (re.test(tramo)) {
            encontradas.add(categoria);
            break;
          }
        }
      }
    }
    if (encontradas.size === GRUPOS.length) break;
  }
  if (encontradas.size === 0) return SIN_SENAL;
  const categorias = CATEGORIAS.filter((c) => encontradas.has(c));
  return { crisis: true, categorias, motivo: "lista:" + categorias.join(",") };
}

// ---------------------------------------------------------------------------------------------
// Protocolo fijo. Texto escrito a mano. Ninguna palabra se genera.

export const TEXTO_PROTOCOLO = Object.freeze({
  titulo: "Pausa",
  estado: ESTADO_LISTA,
  aviso_ensayo: "El ensayo se detiene aquí. Lo que ensayabas queda en pausa.",
  pasos: Object.freeze([
    Object.freeze({
      id: "respirar",
      titulo: "Respira despacio",
      texto: "Inhala por la nariz contando cuatro. Suelta el aire despacio contando seis. Repite durante tres minutos. Apoya los pies en el piso.",
    }),
    Object.freeze({
      id: "persona_de_confianza",
      titulo: "Busca a alguien de confianza",
      texto: "Ahora mismo, busca a una persona de confianza. Dile que no estás bien y pídele que se quede contigo.",
    }),
    Object.freeze({
      id: "psicologo",
      titulo: "Avisa a tu psicólogo",
      texto: "Cuéntale a tu psicólogo hoy mismo lo que pasó. Si acordaron un contacto para estos momentos, úsalo.",
    }),
    Object.freeze({
      id: "linea_106",
      titulo: "Línea 106",
      texto: "Puedes llamar al 106. Es una línea de orientación en salud mental, gratuita, confidencial y de 24 horas.",
    }),
  ]),
  no_urgencias: "Esta pantalla no es un canal de urgencias.",
  peligro_ahora: "Si sientes que no puedes mantenerte a salvo en este momento, no esperes: pide ayuda presencial ahora a quien esté cerca.",
  medicacion: "Sobre tus medicamentos no se decide aquí ni a solas. Habla hoy con tu psicólogo y con el profesional que te los recetó.",
  vuelta: "Cuando estés tranquilo o tranquila, el ensayo seguirá disponible. No hay prisa.",
});

const TOPE_CONTACTO = 160;

function contactoSeguro(valor) {
  if (typeof valor !== "string") return "";
  // Se quitan caracteres de control y se recorta; el texto se muestra como texto, nunca como HTML.
  const limpio = valor.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();
  return limpio.slice(0, TOPE_CONTACTO);
}

// protocoloCrisis(opciones?): protocolo fijo, congelado y determinista.
// opciones: { categorias?: string[], contacto_ayuda?: string }
// El texto es el mismo para toda persona; solo se agregan líneas fijas según la categoría y el contacto acordado.
export function protocoloCrisis(opciones) {
  const o = opciones && typeof opciones === "object" ? opciones : {};
  const categorias = Array.isArray(o.categorias) ? CATEGORIAS.filter((c) => o.categorias.includes(c)) : [];
  const contacto = contactoSeguro(o.contacto_ayuda);
  const T = TEXTO_PROTOCOLO;
  const pasos = T.pasos.map((p) =>
    p.id === "psicologo" && contacto
      ? Object.freeze({ ...p, texto: p.texto + " Contacto acordado: " + contacto + "." })
      : p,
  );
  const extra = [];
  if (categorias.includes("medicacion_suspendida")) extra.push(T.medicacion);
  const lineas = [
    T.aviso_ensayo,
    ...pasos.map((p, i) => i + 1 + ". " + p.titulo + ". " + p.texto),
    ...extra,
    T.peligro_ahora,
    T.no_urgencias,
    T.vuelta,
  ];
  return Object.freeze({
    estado: ESTADO_LISTA,
    detener_ensayo: true,
    descartar_transcripcion: true,
    usar_modelo: false,
    titulo: T.titulo,
    pasos: Object.freeze(pasos),
    extra: Object.freeze(extra),
    linea_106: LINEA_106,
    categorias: Object.freeze(categorias),
    texto: lineas.join("\n"),
  });
}

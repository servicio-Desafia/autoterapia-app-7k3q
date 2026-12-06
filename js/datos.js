// datos.js — constantes congeladas de Autoterapia (propietario: NUCLEO).
// Sin importaciones y sin acceso al navegador al cargar.
// Los textos de mapa, guía, prácticas y guion vienen del prototipo sin cambios,
// salvo el nombre del psicólogo, que es el marcador {psicologo}.

function congelar(valor) {
  if (valor !== null && typeof valor === "object" && !Object.isFrozen(valor)) {
    Object.freeze(valor);
    for (const clave of Object.keys(valor)) congelar(valor[clave]);
  }
  return valor;
}

export const MARCADOR_PSICOLOGO = "{psicologo}";
export const PSICOLOGO_DEFECTO = "tu psicólogo";

export const NIVELES = congelar([
  "Vergüenza", "Culpa", "Apatía", "Sufrimiento", "Miedo", "Deseo", "Ira", "Orgullo",
  "Coraje", "Neutralidad", "Voluntad", "Aceptación", "Razón", "Amor", "Alegría", "Paz"
]);

export const ZONAS = congelar([
  {
    id: "carga_pesada",
    nombre: "Carga pesada",
    niveles: ["Vergüenza", "Culpa", "Apatía", "Sufrimiento"],
    guia: "Estos temas no se trabajan a solas. A solas, solo regular el cuerpo y registrar. El tema se lleva a la sesión con {psicologo}."
  },
  {
    id: "reactiva",
    nombre: "Zona reactiva",
    niveles: ["Miedo", "Deseo", "Ira", "Orgullo"],
    guia: "Terreno de la autosesión, corta o profunda: nombrar la creencia condicional y soltar."
  },
  {
    id: "construccion",
    nombre: "Zona de construcción",
    niveles: ["Coraje", "Neutralidad", "Voluntad", "Aceptación", "Razón"],
    guia: "Aquí el trabajo es actuar: conversaciones, pedidos, compromisos y estudio."
  },
  {
    id: "cultivo",
    nombre: "Zona de amor y paz",
    niveles: ["Amor", "Alegría", "Paz"],
    guia: "No se trabaja, se cultiva: gratitud, servicio y silencio."
  }
]);

export const GUIA = congelar({
  "Vergüenza": ["la idea de ser indigno", "con {psicologo}: yo frente a quien me hizo sentir menos"],
  "Culpa": ["la necesidad de castigarme o de castigar", "con {psicologo}: yo frente a quien creo deberle"],
  "Apatía": ["el «no puedo», que suele ser un «no quiero»", "con {psicologo}: yo frente a lo que di por perdido"],
  "Sufrimiento": ["el apego a lo que se perdió", "con {psicologo}: yo frente a la pérdida, para despedirme"],
  "Miedo": ["la necesidad de control y de seguridad", "yo frente a lo que temo"],
  "Deseo": ["el «lo necesito para estar bien»", "yo frente a lo que anhelo"],
  "Ira": ["la exigencia de que el otro cambie", "yo frente a quien me enoja"],
  "Orgullo": ["la necesidad de tener razón y de ser reconocido", "yo frente a mi propia imagen"],
  "Coraje": ["la espera del momento perfecto", "yo frente al paso que estoy aplazando"],
  "Neutralidad": ["la rigidez de mis posiciones", "no hace falta: toca actuar"],
  "Voluntad": ["la resistencia a comprometerme", "no hace falta: toca actuar"],
  "Aceptación": ["el querer que las cosas hubieran sido distintas", "yo frente a lo que ya fue, para agradecer"],
  "Razón": ["la necesidad de entenderlo todo", "no hace falta: toca abrir el corazón"],
  "Amor": ["nada que trabajar: cultivar", ""],
  "Alegría": ["nada que trabajar: cultivar", ""],
  "Paz": ["nada que trabajar: cultivar", ""]
});

export const PRACTICAS = congelar([
  ["Momento difícil, tres minutos", "Respiración lenta, nombrar la emoción y ubicarla en el mapa. Nada más."],
  ["Todos los días, un minuto", "El registro del diario."],
  ["Tema de la zona reactiva, quince minutos", "Sesión corta: árbol, sensación en el cuerpo, creencia condicional y soltar."],
  ["Tema que se repite, cada semana o cada quince días", "Sesión profunda completa, con reloj y video."],
  ["Zona de construcción", "Una conversación, un pedido o un compromiso concreto, y estudio de la Escuela de Magia del Amor o de Hawkins."],
  ["Carga pesada o un tema que no cede", "Sesión con {psicologo}. La revisión semanal arma la agenda."]
]);

export const GUION = congelar([
  { key: "g_anclas", label: "¿Qué anclas o posiciones usé?" },
  { key: "g_sensacion", label: "¿Qué sentí en el cuerpo en cada posición?" },
  { key: "g_palabra", label: "¿Qué palabra o imagen le puse a la sensación (Focusing)?" },
  { key: "g_dialogo", label: "¿Qué surgió en el diálogo? ¿Calma genuina o parte reactiva?" },
  { key: "g_creencia", label: "¿Qué creencia condicional identifiqué (Alquimia del Pensamiento)?" },
  { key: "g_soltado", label: "¿Qué emoción identifiqué y solté (Dejar Ir)?" },
  { key: "g_incondicional", label: "¿Qué elección de amor incondicional hice al cerrar?" },
  { key: "g_positiva", label: "¿Qué emoción positiva activé al cerrar?" },
  { key: "g_cambio", label: "¿Qué cambió del inicio al final?" },
  { key: "g_accion", label: "¿Qué conversación, pedido o compromiso concreto se desprende de esto?" }
]);

export const CAMPOS_SESION = congelar([
  "fecha", "tema", "fc_basal", "vfc_basal", "min_pico", "fc_pico", "fc_cierre",
  "vfc_cierre", "estado_antes", "estado_despues", "nivel_inicial", "nivel_final"
]);

export const ACCIONES = congelar(["La permití y la solté", "La resistí", "La reprimí", "La descargué hacia afuera"]);
export const ELECCIONES = congelar(["Sí", "En proceso", "Hoy no"]);
export const FUENTES_ESTUDIO = congelar(["Escuela de Magia del Amor", "David Hawkins", "Otra"]);
export const ESCALA_BIENESTAR = congelar(["Muy mal", "Mal", "Regular", "Bien", "Muy bien"]);
// Las seis colecciones de la versión 1. esquema.js las toma de aquí (COLECCIONES_V1) y suma las del proceso.
// Se declaran en este archivo, y no al revés, para que datos.js siga sin importaciones y no haya ciclo con logica.js.
export const COLECCIONES = congelar(["diario", "estudio", "sesiones", "sesion_corta", "bienestar", "ajustes"]);

// ---- Enumeraciones del proceso con el psicólogo (especificación de proceso, sección 2). Solo listas; la lógica vive en cada módulo.
export const AUTORES = congelar(["persona", "psicologo", "sistema"]);
export const ROLES = congelar(["persona", "psicologo"]);
export const RESPONSABLES = congelar(["persona", "psicologo", "ambos"]);
export const CLASES_APARATO = congelar(["telefono", "tableta", "computador", "otro"]);

export const ORIGENES_PLAN = congelar(["practica", "curso_fundamentos", "simulador", "fuentes", "libre"]);
export const TIPOS_TAREA = congelar(["practica", "estudio", "sesion_corta", "sesion_profunda", "ensayo_simulador", "conversacion", "llevar_a_sesion", "validacion", "otra"]);
export const ESTADOS_PLAN = congelar(["borrador", "activo", "en_pausa", "cerrado"]);
export const ESTADOS_FASE = congelar(["por_iniciar", "en_curso", "cerrada"]);
export const ESTADOS_TAREA = congelar(["propuesta", "aceptada", "en_curso", "entregada", "vista_por_psicologo", "cerrada", "pospuesta", "descartada"]);
export const ESTADOS_RECOMENDACION = congelar(["recibida", "leida", "aceptada", "convertida_en_tarea", "no_aplicada"]);
export const CLASES_RECOMENDACION = congelar(["indicacion", "ajuste_de_parametro", "pausa", "observacion"]);
export const CLASES_ENTREGA = congelar(["nota", "escrito", "ejercicio", "registro_vinculado", "documento"]);
export const INGRESADA_POR_RECOMENDACION = congelar(["psicologo", "persona_en_sesion"]);

export const TIPOS_CITA = congelar(["sesion", "seguimiento", "aplicacion_test", "revision_fase", "otra"]);
export const MODALIDADES = congelar(["presencial", "virtual", "telefonica"]);
export const ESTADOS_CITA = congelar(["propuesta", "confirmada", "realizada", "reprogramada", "cancelada", "no_asistida"]);
export const ESTADOS_SESION_PSICOLOGO = congelar(["borrador", "registrada", "confirmada"]);
export const ALCANCES_CONCLUSION = congelar(["sesion", "fase", "plan"]);
export const ESTADOS_CONCLUSION = congelar(["vigente", "reemplazada"]);
export const INGRESADA_POR_CONCLUSION = congelar(["psicologo", "persona_en_sesion", "persona"]);
export const ESTADOS_SEGUIMIENTO = congelar(["abierto", "atendido"]);
export const CLASES_DOCUMENTO = congelar(["acuerdo_escrito", "consentimiento", "material_psicologo", "entrega", "resultado_test", "otro"]);
export const MIME_PERMITIDOS = congelar(["application/pdf", "image/jpeg", "image/png", "text/plain"]);
export const MAX_BYTES_DOCUMENTO = 10485760;

export const RUTAS_CURSO = congelar(["persona", "psicologo", "comun"]);
export const CLASES_FUENTE = congelar(["verificada", "ficha", "por_verificar", "texto_propio"]);
export const ESTADOS_CONTENIDO = congelar(["borrador", "revisado_psicologo"]);

export const LICENCIAS = congelar(["dominio_publico", "libre_con_condiciones", "requiere_licencia", "por_verificar"]);
export const ESTADOS_APLICACION = congelar(["asignada", "aceptada", "respondida", "entregada", "con_resultado", "anulada"]);
export const MODOS_APLICACION = congelar(["en_consulta", "en_casa"]);
export const INGRESADO_POR_APLICACION = congelar(["psicologo", "persona_en_sesion"]);

export const MOTIVOS_CONFLICTO = congelar(["version_menor", "mismo_instante"]);
export const ORIGENES_CONFLICTO = congelar(["traslado", "respaldo", "devolucion"]);

export const TEXTOS = congelar({
  titulo_lista_psicologo: "Para llevar a {psicologo}",
  aviso_mapa: "Guía basada en el mapa de Hawkins: qué soltar en cada nivel. La autoconstelación solo va en la sesión profunda, con un tema de la zona reactiva y con acuerdo previo con {psicologo}. Es una adaptación, no una cita suya. El mapa ubica los temas, no te califica a ti. Una persona pasa por varios niveles en un mismo día. Muestra los últimos treinta días.",
  pausa_vfc: "Regla de pausa acordada: en las últimas {n} sesiones profundas seguidas la VFC de cierre quedó por debajo de la basal. Lo acordado es suspender la práctica profunda y llevar el tema a {psicologo}. No es un dato médico.",
  pausa_bienestar: "Regla de pausa acordada: el sueño o el ánimo vienen bajos o bajando hace {n} días seguidos. Lo acordado es suspender la práctica profunda y llevar el tema a {psicologo}. No es un dato médico.",
  nota_vfc: "Variación personal. Basal y cierre medidos sentado, con respiración normal y la misma duración. No hay valor bueno ni meta. No es un dato médico.",
  carga_pesada_titulo: "Esto no se trabaja a solas",
  carga_pesada_pasos: ["Regular: tres minutos de respiración lenta.", "Registrar: anotarlo en el diario.", "Llevarlo: queda en la lista para {psicologo}."],
  ayuda_inmediata: "Si aparecen ideas de hacerse daño o un malestar que no cede, se busca ayuda profesional de inmediato.",
  franja_ensayo: "Ensayo con un caso inventado. Nada de esto se guarda en tu registro.",
  senal_prueba: "Señal de prueba",
  nivel_percibido_nota: "Dónde vivía el tema al empezar. Sirve para ubicarlo en el mapa, no es una medición ni una meta.",
  recordatorio_diario: "Un minuto para la práctica de hoy.",
  recordatorio_semanal: "Hoy toca la revisión semanal.",
  sin_bluetooth: "Este navegador no permite leer la banda. Funciona en Chrome de Android y de escritorio. Los datos se pueden escribir a mano.",
  rotulo_sesion_profunda: "Sesión profunda",
  rotulo_sesion_psicologo: "Sesión con {psicologo}",
  rotulo_fecha_acordada: "Fecha acordada",
  rotulo_para_conversar: "Para conversar",
  nota_fecha_acordada: "Una fecha que pasó no es una falla. El tema se conversa en la próxima sesión.",
  sesion_sin_guion: "Aquí solo se guarda lo que se concluyó con {psicologo}.",
  carga_pesada_sin_practica: "Este tema se lleva a la sesión con {psicologo}. No se trabaja a solas.",
  medicacion_remision: "Los temas de medicación o de salud mental se conversan con {psicologo} y con tu profesional tratante. Esta aplicación no opina sobre ellos.",
  resultado_anotado: "Resultado anotado por {psicologo}. La aplicación no lo calculó y no lo interpreta.",
  test_aviso: "La aplicación guarda tus respuestas tal como las escribiste. No las suma, no las compara y no las interpreta. La lectura la hace {psicologo}.",
  test_sensible_en_consulta: "Este instrumento se responde solo en consulta, con {psicologo}.",
  borrador_curso: "Borrador sin revisar por {psicologo}",
  curso_con_psicologo: "Este módulo se lee con {psicologo}.",
  curso_sin_conteo: "El curso no cuenta lecturas ni tiempos. Cada módulo se lee a tu ritmo.",
  version_nueva: "Hay una versión nueva. Cierra las otras ventanas de la aplicación.",
  respaldo_version_2: "Un respaldo de versión 2 no abre en una aplicación de versión 1.",
  bitacora_limite: "La bitácora detecta cambios, huecos y entradas quitadas. No impide que alguien con el aparato en la mano la reescriba y no es un documento con valor legal.",
  calendario_titulo_defecto: "Cita",
  aviso_cita: "Tienes una cita pronto.",
  aviso_tarea: "Tienes una tarea para hoy.",
  copiar: "Copiar",
  medicion_se_queda: "Las mediciones con la banda se quedan en este aparato y no salen en los paquetes. Solo la tendencia resumida sale, y solo si tú decides compartirla."
});

/**
 * Reemplaza todas las apariciones de {psicologo} por el nombre.
 * Si el nombre no es una cadena o queda vacío tras recortar, usa PSICOLOGO_DEFECTO.
 */
export function conPsicologo(texto, nombre) {
  const base = typeof nombre === "string" ? nombre.trim() : "";
  const valor = base || PSICOLOGO_DEFECTO;
  return String(texto).split(MARCADOR_PSICOLOGO).join(valor);
}

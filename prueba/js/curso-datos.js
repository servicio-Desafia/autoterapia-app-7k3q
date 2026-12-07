// Datos del curso de fundamentos. Archivo generado: no se edita a mano.
// Módulo ES sin efectos al importar, sin red y sin dependencias.
// Dos aprendices: la persona que usa la app y su psicólogo supervisor.
// Las lecturas salen de la biblioteca verificada: solo entran las de DOI confirmado.
// Los DOI van sin prefijo de dirección; la app no abre enlaces.
// Las preguntas, criterios y ejercicios salen de fichas en borrador: todo módulo
// lleva la marca VALIDACION_PENDIENTE hasta que el psicólogo lo revise.
// El curso no califica a la persona: no hay notas, números ni metas de nivel.

function congelar(o) {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.values(o).forEach(congelar);
    Object.freeze(o);
  }
  return o;
}

/** Versión del contenido del curso. Sube cuando cambia un módulo o una lectura. */
export const VERSION_CURSO = 1;

/** Marca que lleva todo contenido que sale de un borrador sin revisar. */
export const VALIDACION_PENDIENTE = "pendiente de validar con el psicólogo";

/** Rutas posibles de un módulo o de una lectura. En lecturas también vale "ambos". */
export const RUTAS = congelar(["persona", "psicologo"]);


/**
 * Catálogo de lecturas verificadas. Una entrada por DOI.
 * doi: identificador sin prefijo. cita: autores, año, título, revista y volumen, tal como están en la biblioteca.
 * tipo: articulo, revision, metaanalisis, ensayo, guia, estandar, libro o capitulo.
 * abierto: true si la biblioteca la marca de acceso abierto. licencia: la declarada.
 * evidencia: grado sugerido por la biblioteca (califica el diseño del estudio, no la dirección del resultado).
 * prepublicacion: true si no ha pasado revisión por pares. copia_local: hay PDF en la biblioteca privada.
 * aclaracion: nota propia que acota de qué trata la lectura.
 */
export const LECTURAS = congelar([
  {
    "doi": "10.1177/2167702621996340",
    "cita": "Britton, W. B.; Lindahl, J. R.; Cooper, D. J.; Canby, N. K.; Palitsky, R. (2021). Defining and measuring meditation-related adverse effects in mindfulness-based programs. Clinical Psychological Science, 9(6), 1185-1204.",
    "anio": 2021,
    "tipo": "articulo",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "Sin licencia declarada (versión aceptada en PubMed Central)",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1016/j.cpr.2019.01.001",
    "cita": "Baer, R., Crane, C., Miller, E. y Kuyken, W. (2019). Doing no harm in mindfulness-based programs: Conceptual issues and empirical findings. Clinical Psychology Review, 71, 101-114.",
    "anio": 2019,
    "tipo": "revision",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.3389/fpubh.2017.00258",
    "cita": "Shaffer, F. y Ginsberg, J. P. (2017). An Overview of Heart Rate Variability Metrics and Norms. Frontiers in Public Health, 5, 258.",
    "anio": 2017,
    "tipo": "revision",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": true,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1016/j.neubiorev.2022.104711",
    "cita": "Laborde, S., Allen, M. S., Borges, U., Dosseville, F., Hosang, T. J., Iskra, M., Mosley, E., Salvotti, C., Spolverato, L., Zammit, N. y Javelle, F. (2022). Effects of voluntary slow breathing on heart rate and heart rate variability: A systematic review and a meta-analysis. Neuroscience & Biobehavioral Reviews, 138, 104711.",
    "anio": 2022,
    "tipo": "metaanalisis",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "no declarada (bronce; manuscrito aceptado en repositorio)",
    "evidencia": "sólida",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE",
    "aclaracion": "El acceso abierto es al manuscrito aceptado, no a la versión del editor."
  },
  {
    "doi": "10.1049/htl.2017.0090",
    "cita": "Pecchia, L.; Castaldo, R.; Montesinos, L.; Melillo, P. (2018). Are ultra-short heart rate variability features good surrogates of short-term ones? State-of-the-art review and recommendations. Healthcare Technology Letters, 5(3), 94-100.",
    "anio": 2018,
    "tipo": "revision",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.3389/fnins.2020.570400",
    "cita": "Shaffer, F.; Meehan, Z. M. (2020). A Practical Guide to Resonance Frequency Assessment for Heart Rate Variability Biofeedback. Frontiers in Neuroscience, 14, 570400.",
    "anio": 2020,
    "tipo": "guia",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": true,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1038/tp.2016.73",
    "cita": "Quintana, D. S.; Alvares, G. A.; Heathers, J. A. J. (2016). Guidelines for Reporting Articles on Psychiatry and Heart rate variability (GRAPH): recommendations to advance research communication. Translational Psychiatry, 6(5), e803.",
    "anio": 2016,
    "tipo": "guia",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY 4.0",
    "evidencia": "sólida",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1007/s00421-019-04142-5",
    "cita": "Gilgen-Ammann, R., Schweizer, T. y Wyss, T. (2019). RR interval signal quality of a heart rate monitor and an ECG Holter at rest and during exercise. European Journal of Applied Physiology, 119(7), 1525-1532.",
    "anio": 2019,
    "tipo": "articulo",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "no declarada (verde; repositorio ARBOR)",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE",
    "aclaracion": "El acceso abierto es a una copia en repositorio."
  },
  {
    "doi": "10.1037/emo0000703",
    "cita": "McRae, K.; Gross, J. J. (2020). Emotion regulation. Emotion, 20(1), 1-9.",
    "anio": 2020,
    "tipo": "revision",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "No identificada (OA híbrido en el editor)",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1016/j.brat.2015.03.004",
    "cita": "Niles, A. N.; Craske, M. G.; Lieberman, M. D.; Hur, C. (2015). Affect labeling enhances exposure effectiveness for public speaking anxiety. Behaviour Research and Therapy, 68, 27-36.",
    "anio": 2015,
    "tipo": "ensayo",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "Sin licencia declarada (copia verde en repositorio institucional)",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1002/pon.3802",
    "cita": "Zachariae, R. y O'Toole, M. S. (2015). The effect of expressive writing intervention on psychological and physical health outcomes in cancer patients—a systematic review and meta-analysis. Psycho-Oncology, 24(11), 1349-1359.",
    "anio": 2015,
    "tipo": "metaanalisis",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY-NC-ND",
    "evidencia": "sólida",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1037/a0027600",
    "cita": "Webb, T. L., Miles, E. y Sheeran, P. (2012). Dealing with feeling: A meta-analysis of the effectiveness of strategies derived from the process model of emotion regulation. Psychological Bulletin, 138(4), 775-808.",
    "anio": 2012,
    "tipo": "metaanalisis",
    "abierto": false,
    "acceso": "de pago",
    "licencia": "no aplica (de pago)",
    "evidencia": "sólida",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1111/j.1745-6924.2008.00088.x",
    "cita": "Nolen-Hoeksema, S.; Wisco, B. E.; Lyubomirsky, S. (2008). Rethinking rumination. Perspectives on Psychological Science, 3(5), 400-424.",
    "anio": 2008,
    "tipo": "revision",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "Sin licencia declarada (versión enviada en eScholarship)",
    "evidencia": "sólida",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1111/acps.13225",
    "cita": "Farias, M., Maraldi, E., Wallenkampf, K. C. y Lucchetti, G. (2020). Adverse events in meditation practices and meditation-based therapies: a systematic review. Acta Psychiatrica Scandinavica, 142(5), 374-393.",
    "anio": 2020,
    "tipo": "revision",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY-NC-ND",
    "evidencia": "sólida",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1016/j.brat.2020.103573",
    "cita": "Watkins, E. R. y Roberts, H. (2020). Reflecting on rumination: Consequences, causes, mechanisms and treatment of rumination. Behaviour Research and Therapy, 127, 103573.",
    "anio": 2020,
    "tipo": "revision",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "no declarada",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1080/10503307.2021.1933646",
    "cita": "Goldberg, S. B., Lam, S. U., Britton, W. B. y Davidson, R. J. (2022). Prevalence of meditation-related adverse effects in a population-based sample in the United States. Psychotherapy Research, 32(3), 291-305.",
    "anio": 2022,
    "tipo": "articulo",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "no declarada",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1371/journal.pone.0183137",
    "cita": "Cebolla, A., Demarzo, M., Martins, P., Soler, J. y García-Campayo, J. (2017). Unwanted effects: Is there a negative side of meditation? A multicentre survey. PLoS ONE, 12(9), e0183137.",
    "anio": 2017,
    "tipo": "articulo",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY",
    "evidencia": "limitada",
    "prepublicacion": false,
    "copia_local": true,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1186/1472-6882-14-8",
    "cita": "Wang, C.-W., Chan, C. H. Y., Ho, R. T. H., Chan, J. S. M., Ng, S.-M. y Chan, C. L. W. (2014). Managing stress and anxiety through qigong exercise in healthy adults: a systematic review and meta-analysis of randomized controlled trials. BMC Complementary and Alternative Medicine, 14, 8.",
    "anio": 2014,
    "tipo": "metaanalisis",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY",
    "evidencia": "limitada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1186/s12906-024-04544-9",
    "cita": "Xu, M. M., Li, N., Hu, T. N., Zhou, Z. K., Chen, Y., Huang, X., Wei, Y. y Guo, Y. (2024). Efficacy and underlying mechanisms of three-circle post standing qigong on insomnia in college students: a four-arm, double-blind, randomized controlled trial protocol. BMC Complementary Medicine and Therapies, 24(1), 239.",
    "anio": 2024,
    "tipo": "ensayo",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY 4.0",
    "evidencia": "sin validación",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE",
    "aclaracion": "Es un protocolo de ensayo sobre insomnio en universitarios: no trae resultados."
  },
  {
    "doi": "10.1097/MD.0000000000026368",
    "cita": "Lyu, J., Wei, Y., Li, H., Dong, J. y Zhang, X. (2021). The effect of three-circle post standing (Zhanzhuang) qigong on the physical and psychological well-being of college students: A randomized controlled trial. Medicine, 100(24), e26368.",
    "anio": 2021,
    "tipo": "ensayo",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY",
    "evidencia": "sin validación",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE",
    "aclaracion": "Es un protocolo de ensayo: no trae resultados."
  },
  {
    "doi": "10.4278/ajhp.081013-LIT-248",
    "cita": "Jahnke, R., Larkey, L., Rogers, C., Etnier, J. y Lin, F. (2010). A Comprehensive Review of Health Benefits of Qigong and Tai Chi. American Journal of Health Promotion, 24(6), e1-e25.",
    "anio": 2010,
    "tipo": "revision",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "no declarada (verde; depósito en PMC)",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1002/jts.22189",
    "cita": "Brom, D.; Stokar, Y.; Lawi, C.; Nuriel-Porat, V.; Ziv, Y.; Lerner, K.; Ross, G. (2017). Somatic Experiencing for posttraumatic stress disorder: A randomized controlled outcome study. Journal of Traumatic Stress, 30(3), 304-312.",
    "anio": 2017,
    "tipo": "ensayo",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1002/jts.22465",
    "cita": "van de Kamp, M. M.; Scheffers, M.; Hatzmann, J.; Emck, C.; Cuijpers, P.; Beek, P. J. (2019). Body- and Movement-Oriented Interventions for Posttraumatic Stress Disorder: A Systematic Review and Meta-Analysis. Journal of Traumatic Stress, 32(6), 967-976.",
    "anio": 2019,
    "tipo": "metaanalisis",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY 4.0",
    "evidencia": "sólida",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1080/20008198.2021.1929023",
    "cita": "Kuhfuß, M.; Maldei, T.; Hetmanek, A.; Baumann, N. (2021). Somatic experiencing – effectiveness and key factors of a body-oriented trauma therapy: A scoping literature review. European Journal of Psychotraumatology, 12(1), 1929023.",
    "anio": 2021,
    "tipo": "revision",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY-NC",
    "evidencia": "limitada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.3389/fpsyg.2015.00093",
    "cita": "Payne, P.; Levine, P. A.; Crane-Godreau, M. A. (2015). Somatic experiencing: Using interoception and proprioception as core elements of trauma therapy. Frontiers in Psychology, 6, 93.",
    "anio": 2015,
    "tipo": "articulo",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY",
    "evidencia": "no aplica",
    "prepublicacion": false,
    "copia_local": true,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1016/j.biopsycho.2023.108589",
    "cita": "Grossman, P. (2023). Fundamental challenges and likely refutations of the five basic premises of the polyvagal theory. Biological Psychology, 180, 108589.",
    "anio": 2023,
    "tipo": "revision",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY 4.0",
    "evidencia": "limitada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1080/14779757.2022.2028660",
    "cita": "Vanhooren, S., Grosemans, A. y Breynaert, J. (2022). Focusing, the felt sense, and meaning in life. Person-Centered & Experiential Psychotherapies, 21(3), 250-268.",
    "anio": 2022,
    "tipo": "articulo",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "no declarada (copia de autor en repositorio Lirias, KU Leuven)",
    "evidencia": "limitada",
    "prepublicacion": false,
    "copia_local": true,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1080/14779757.2018.1517659",
    "cita": "Zwiercan, A. y Joseph, S. (2018). Focusing manner and posttraumatic growth. Person-Centered & Experiential Psychotherapies, 17(3), 191-200.",
    "anio": 2018,
    "tipo": "articulo",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "no declarada (copia de autor en repositorio de Nottingham)",
    "evidencia": "limitada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1176/appi.psychotherapy.2007.61.3.271",
    "cita": "Hendricks, M. N. (2007). Focusing-Oriented Experiential Psychotherapy: How To Do It. American Journal of Psychotherapy, 61(3), 271-284.",
    "anio": 2007,
    "tipo": "articulo",
    "abierto": false,
    "acceso": "de pago",
    "licencia": "no declarada",
    "evidencia": "no aplica",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.3389/fpsyg.2025.1692630",
    "cita": "Ottingerová, L., Halamová, J. y Szitás, D. (2026). Experiential therapies including Chairwork: a systematic review of randomized controlled trials. Frontiers in Psychology, 16, 1692630.",
    "anio": 2026,
    "tipo": "revision",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY 4.0",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": true,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.4236/jss.2019.76005",
    "cita": "Raffagnino, R. (2019). Gestalt Therapy Effectiveness: A Systematic Review of Empirical Evidence. Open Journal of Social Sciences, 7(6), 66-83.",
    "anio": 2019,
    "tipo": "revision",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY 4.0",
    "evidencia": "limitada",
    "prepublicacion": false,
    "copia_local": true,
    "verificado": "COINCIDE",
    "aclaracion": "Trata de la terapia Gestalt en general. No trata de constelaciones familiares."
  },
  {
    "doi": "10.1080/10503307.2026.2650152",
    "cita": "Whittington, D. D., Jafari, M. y Borgogna, N. C. (2026). Emotion-focused therapy for distress-based psychopathology in adults: A systematic review and meta-analysis. Psychotherapy Research, en línea, 1-15.",
    "anio": 2026,
    "tipo": "metaanalisis",
    "abierto": false,
    "acceso": "de pago",
    "licencia": "no aplica (de pago)",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.3389/fpsyg.2026.1892071",
    "cita": "Ally, D., Tobiasz Veltz, L., Sweezy, M., Soumerai Rea, H., Rice, F. K., Joss, D., Cook, B. L. y Schuman-Olivier, Z. (2026). Mechanistic targets of Internal Family Systems in the treatment of posttraumatic stress disorder. Frontiers in Psychology, 17, 1892071.",
    "anio": 2026,
    "tipo": "articulo",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY 4.0",
    "evidencia": "limitada",
    "prepublicacion": false,
    "copia_local": true,
    "verificado": "COINCIDE",
    "aclaracion": "Artículo sobre mecanismos propuestos. No prueba eficacia."
  },
  {
    "doi": "10.1038/s41598-026-62570-8",
    "cita": "Joss, D., Comeau, A., Rea, H. S., Rajan, A., Sweezy, M. y Schuman-Olivier, Z. (2026). The role of reduced sense of isolation in group-format PTSD treatment. Scientific Reports, 16, 30077.",
    "anio": 2026,
    "tipo": "articulo",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY-NC-ND 4.0",
    "evidencia": "limitada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE",
    "aclaracion": "Análisis secundario de un ensayo en grupo y en línea. No estudia una práctica a solas."
  },
  {
    "doi": "10.1080/09658211.2026.2714175",
    "cita": "Patihis, L. (2026). Client-reported prevalence of repressed memory recovery in therapy: a representative U.K. sample. Memory, en línea, 1-21.",
    "anio": 2026,
    "tipo": "articulo",
    "abierto": false,
    "acceso": "de pago",
    "licencia": "no aplica (de pago)",
    "evidencia": "limitada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1111/famp.12636",
    "cita": "Konkolÿ Thege, B.; Petroll, C.; Rivas, C.; Scholtens, S. (2021). The effectiveness of family constellation therapy in improving mental health: A systematic review. Family Process, 60(2), 409-423.",
    "anio": 2021,
    "tipo": "revision",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "Sin licencia declarada (acceso abierto bronce)",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.64898/2026.04.19.26351231",
    "cita": "Souza, F. L.; Cabral Souza, N.; Mendes, J. A. de A. (2026). Family Constellations for All Clinical Conditions: A Systematic Review and Meta-analysis Showing a Lack of Supporting Evidence. medRxiv (preprint), Preprint 2026.04.19.26351231.",
    "anio": 2026,
    "tipo": "metaanalisis",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY-NC-ND 4.0",
    "evidencia": "limitada",
    "prepublicacion": true,
    "copia_local": true,
    "verificado": "COINCIDE",
    "aclaracion": "Es una prepublicación: no ha pasado revisión por pares."
  },
  {
    "doi": "10.1016/j.jpsychires.2024.07.027",
    "cita": "Konkolÿ Thege, B.; Szabó, G. S. (2024). The efficacy of pandemic-adjusted family/systemic constellation therapy in improving psychopathological symptoms: A randomized controlled trial. Journal of Psychiatric Research, 177, 271-278.",
    "anio": 2024,
    "tipo": "ensayo",
    "abierto": false,
    "acceso": "de pago",
    "licencia": "Con derechos de autor (suscripción)",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1186/1746-1340-15-11",
    "cita": "Haas, M.; Cooperstein, R.; Peterson, D. (2007). Disentangling manual muscle testing and Applied Kinesiology: critique and reinterpretation of a literature review. Chiropractic & Osteopathy, 15, artículo 11.",
    "anio": 2007,
    "tipo": "revision",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY 2.0",
    "evidencia": "limitada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1186/1746-1340-15-4",
    "cita": "Cuthbert, S. C.; Goodheart, G. J., Jr. (2007). On the reliability and validity of manual muscle testing: a literature review. Chiropractic & Osteopathy, 15, artículo 4.",
    "anio": 2007,
    "tipo": "revision",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY 2.0",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE",
    "aclaracion": "Se lee junto con la crítica de 2007, que la reinterpreta."
  },
  {
    "doi": "10.1016/j.jmpt.2025.10.007",
    "cita": "Soares, J. R.; Stieven, F. F.; Rocha, C. S. dos S.; Miranda, I. F. (2025). Reliability of Manual Muscle Testing in Applied Kinesiology: A Systematic Review. Journal of Manipulative and Physiological Therapeutics, 48(6-9), 862-870.",
    "anio": 2025,
    "tipo": "revision",
    "abierto": false,
    "acceso": "de pago",
    "licencia": "no aplica (de pago)",
    "evidencia": "sólida",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1037/0003-066X.54.7.493",
    "cita": "Gollwitzer, P. M. (1999). Implementation intentions: Strong effects of simple plans. American Psychologist, 54(7), 493-503.",
    "anio": 1999,
    "tipo": "articulo",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "Sin licencia declarada (copia depositada en repositorio institucional de la University of Konstanz)",
    "evidencia": "moderada",
    "prepublicacion": false,
    "copia_local": true,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1111/bjc.12086",
    "cita": "Toli, A.; Webb, T. L.; Hardy, G. E. (2016). Does forming implementation intentions help people with mental health problems to achieve goals? A meta-analysis of experimental studies with clinical and analogue samples. British Journal of Clinical Psychology, 55(1), 69-90.",
    "anio": 2016,
    "tipo": "metaanalisis",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "Sin licencia declarada (versión aceptada en repositorio institucional de White Rose)",
    "evidencia": "sólida",
    "prepublicacion": false,
    "copia_local": true,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1007/s10608-010-9297-z",
    "cita": "Mausbach, B. T.; Moore, R.; Roesch, S.; Cardenas, V.; Patterson, T. L. (2010). The Relationship Between Homework Compliance and Therapy Outcomes: An Updated Meta-Analysis. Cognitive Therapy and Research, 34(5), 429-438.",
    "anio": 2010,
    "tipo": "metaanalisis",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "Sin licencia declarada (acceso abierto híbrido en Springer)",
    "evidencia": "sólida",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1111/joop.12119",
    "cita": "Jones, R. J.; Woods, S. A.; Guillaume, Y. R. F. (2016). The effectiveness of workplace coaching: A meta-analysis of learning and performance outcomes from coaching. Journal of Occupational and Organizational Psychology, 89(2), 249-277.",
    "anio": 2016,
    "tipo": "metaanalisis",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "Sin licencia declarada (versión aceptada en repositorio institucional de la University of Surrey)",
    "evidencia": "sólida",
    "prepublicacion": false,
    "copia_local": true,
    "verificado": "COINCIDE"
  },
  {
    "doi": "10.1080/10872981.2024.2379109",
    "cita": "Pereira, T. L.-B.; Ang, E.; Aayisha; Naidu, K. N. C.; Chan, Y. H.; Shorey, S. (2024). Ontological coaching among nursing undergraduates: a pilot randomized controlled (OCEAN) trial. Medical Education Online, 29(1), 2379109.",
    "anio": 2024,
    "tipo": "ensayo",
    "abierto": true,
    "acceso": "abierto",
    "licencia": "CC BY-NC 4.0",
    "evidencia": "limitada",
    "prepublicacion": false,
    "copia_local": false,
    "verificado": "COINCIDE",
    "aclaracion": "Ensayo piloto con estudiantes de enfermería. El desenlace principal no mostró diferencia."
  }
]);

/**
 * Lecturas revisadas y dejadas fuera del curso, con el motivo. No se usan como respaldo.
 */
export const LECTURAS_DESCARTADAS = congelar([
  {
    "doi": "10.1088/1361-6579/ab840a",
    "motivo": "Valida un anillo de dedo frente a un electrocardiograma durante la noche. No trata de la banda de pecho que usa la app. No se usa como respaldo de la banda."
  },
  {
    "doi": "10.1002/cpp.70346",
    "motivo": "El DOI no coincide con el registro al verificarlo. Queda fuera hasta confirmarlo."
  },
  {
    "doi": "10.36131/cnfioritieditore20260110",
    "motivo": "El DOI no se encontró al verificarlo. Queda fuera hasta confirmarlo."
  },
  {
    "doi": "10.1016/j.autneu.2026.103447",
    "motivo": "Estudia la banda de pecho de la app, pero las fuentes no coinciden sobre si es de acceso abierto. Queda fuera del curso hasta confirmar el acceso."
  }
]);

/**
 * Prácticas del taller a las que se conecta cada módulo.
 * id: clave estable. indice: posición en PRACTICAS de datos.js. nombre: el mismo título de datos.js.
 */
export const PRACTICAS_TALLER = congelar([
  {
    "id": "momento_dificil",
    "indice": 0,
    "nombre": "Momento difícil, tres minutos"
  },
  {
    "id": "diario",
    "indice": 1,
    "nombre": "Todos los días, un minuto"
  },
  {
    "id": "sesion_corta",
    "indice": 2,
    "nombre": "Tema de la zona reactiva, quince minutos"
  },
  {
    "id": "sesion_profunda",
    "indice": 3,
    "nombre": "Tema que se repite, cada semana o cada quince días"
  },
  {
    "id": "construccion",
    "indice": 4,
    "nombre": "Zona de construcción"
  },
  {
    "id": "con_psicologo",
    "indice": 5,
    "nombre": "Carga pesada o un tema que no cede"
  }
]);

/**
 * Módulos del curso, uno por semana.
 * id: único. semana: 1 a 12. titulo. ruta: quién lo cursa (persona, psicologo o los dos).
 * objetivo. duracion_min: minutos estimados por semana para cada aprendiz.
 * lecturas: lista de { doi, ruta (persona, psicologo o ambos), para_que }; el DOI existe en LECTURAS.
 * sin_lecturas_motivo: solo si la lista está vacía.
 * ejercicio: práctica de la semana, siempre con temas leves.
 * preguntas: lista de { pregunta, criterio }. criterio_dominio: qué se observa para darlo por aprendido.
 * practica_taller: id de PRACTICAS_TALLER. conexion_app: { pestana, texto }.
 * limite: lo que el módulo no cubre o no está probado. validacion: marca de pendiente.
 */
export const MODULOS = congelar([
  {
    "id": "m01_marco",
    "semana": 1,
    "titulo": "Qué es la app, qué no es y cuándo parar",
    "ruta": [
      "persona",
      "psicologo"
    ],
    "objetivo": "Conocer las reglas que no se negocian: privacidad en el dispositivo, mapa que ubica temas, carga pesada con el psicólogo y señales para parar.",
    "duracion_min": {
      "persona": 60,
      "psicologo": 45
    },
    "lecturas": [
      {
        "doi": "10.1177/2167702621996340",
        "ruta": "ambos",
        "para_que": "Muestra que hasta las prácticas suaves traen efectos no deseados en una parte de quienes las hacen."
      },
      {
        "doi": "10.1016/j.cpr.2019.01.001",
        "ruta": "psicologo",
        "para_que": "Ordena qué cuenta como daño en programas de práctica contemplativa y cómo vigilarlo."
      }
    ],
    "ejercicio": "Escribir a mano las cuatro señales para parar una sesión y las dos señales de pausa entre sesiones. Abrir la app, ir a Ajustes y revisar cómo aparece «tu psicólogo». Hacer una vez la práctica de tres minutos con un tema leve.",
    "preguntas": [
      {
        "pregunta": "¿Por qué el mapa ubica temas y no califica a la persona?",
        "criterio": "Dice que el nivel nombra de qué trata una emoción y que una persona pasa por varios niveles en un día. Dice que la regla es una decisión de diseño."
      },
      {
        "pregunta": "¿Qué se hace a solas con un tema de vergüenza, culpa, apatía o sufrimiento?",
        "criterio": "Solo regular el cuerpo y registrar. El tema va a la sesión con el psicólogo."
      },
      {
        "pregunta": "Nombre las señales para parar durante una sesión.",
        "criterio": "Activación que sube y no baja; mareo, hormigueo, falta de aire o irrealidad; aparece un tema de carga pesada; no se logra volver a la calma."
      },
      {
        "pregunta": "¿Qué se hace si aparecen ideas de hacerse daño?",
        "criterio": "Buscar ayuda profesional de inmediato, sin esperar la siguiente sesión. La app no vigila ni avisa a nadie."
      }
    ],
    "criterio_dominio": "Explica con sus palabras las reglas y las señales de parada sin mirar el texto, y sabe a quién acudir si algo no cede.",
    "practica_taller": "momento_dificil",
    "conexion_app": {
      "pestana": "Diario y Ajustes",
      "texto": "Las reglas de este módulo son las que la app muestra en el aviso del mapa y en el bloque «Esto no se trabaja a solas»."
    },
    "limite": "La regla de carga pesada depende de que la persona clasifique bien el tema. La app no lo detecta.",
    "validacion": "pendiente de validar con el psicólogo"
  },
  {
    "id": "m02_respiracion_vfc",
    "semana": 2,
    "titulo": "Respiración lenta y variabilidad de la frecuencia cardíaca",
    "ruta": [
      "persona",
      "psicologo"
    ],
    "objetivo": "Distinguir el fenómeno (variabilidad), el índice (RMSSD) y la coherencia, y saber qué se puede leer y qué no en un registro hecho en casa.",
    "duracion_min": {
      "persona": 90,
      "psicologo": 60
    },
    "lecturas": [
      {
        "doi": "10.3389/fpubh.2017.00258",
        "ruta": "ambos",
        "para_que": "Define las métricas, los valores de referencia y las advertencias de contexto."
      },
      {
        "doi": "10.1016/j.neubiorev.2022.104711",
        "ruta": "ambos",
        "para_que": "Resume qué efecto tiene la respiración lenta voluntaria sobre el pulso y la variabilidad."
      },
      {
        "doi": "10.1049/htl.2017.0090",
        "ruta": "psicologo",
        "para_que": "Advierte sobre los registros muy cortos y por qué no reemplazan a los de cinco minutos."
      },
      {
        "doi": "10.3389/fnins.2020.570400",
        "ruta": "psicologo",
        "para_que": "Describe cómo se busca la frecuencia de resonancia de cada persona."
      },
      {
        "doi": "10.1038/tp.2016.73",
        "ruta": "psicologo",
        "para_que": "Lista lo mínimo que hay que anotar para que un registro se pueda interpretar."
      },
      {
        "doi": "10.1007/s00421-019-04142-5",
        "ruta": "psicologo",
        "para_que": "Compara la señal de intervalos de la banda de pecho con un Holter, en diez personas, en reposo y en ejercicio."
      }
    ],
    "ejercicio": "Tres días seguidos: sentado, misma hora, medir cinco minutos de basal con respiración normal y luego tres minutos con el marcapasos de respiración lenta. Anotar postura, hora y si hubo movimiento. No comparar el número de un día con el de otro como si fuera un resultado.",
    "preguntas": [
      {
        "pregunta": "Explique la diferencia entre variabilidad, RMSSD y coherencia cardíaca.",
        "criterio": "La variabilidad es el fenómeno, el RMSSD es un índice dentro de él y la coherencia es un constructo con más de una definición. No son sinónimos."
      },
      {
        "pregunta": "¿Por qué no se compara una basal de cinco minutos con un cierre de un minuto?",
        "criterio": "Cambian la duración, la postura y la respiración, y los registros muy cortos son menos fiables. La diferencia no se puede leer como efecto de la sesión."
      },
      {
        "pregunta": "¿Qué hace más confiable un registro en casa?",
        "criterio": "Misma postura, misma duración, misma hora, mismo equipo, respiración anotada, revisión de artefactos y reposo previo."
      },
      {
        "pregunta": "¿Por qué la frecuencia de resonancia no es siempre seis respiraciones por minuto?",
        "criterio": "Depende de la persona. La guía de evaluación trabaja con un rango adulto y pide buscarla, no suponerla."
      },
      {
        "pregunta": "Alguien dice que su variabilidad subió y que eso prueba que la sesión sirvió. ¿Qué responde?",
        "criterio": "Que no. Una sola medida cambia por postura, respiración, movimiento o ruido. Es tendencia personal, no prueba ni dato médico."
      }
    ],
    "criterio_dominio": "Hace un registro con protocolo fijo y explica por qué el dato es tendencia personal y no diagnóstico.",
    "practica_taller": "momento_dificil",
    "conexion_app": {
      "pestana": "Sesión profunda",
      "texto": "La app lee la banda de pecho por Bluetooth, calcula el RMSSD y muestra el marcapasos. La nota de la gráfica dice que no hay valor bueno ni meta."
    },
    "limite": "La banda y el cálculo no se han probado todavía con el equipo real del usuario. La app no interpreta el dato.",
    "validacion": "pendiente de validar con el psicólogo"
  },
  {
    "id": "m03_nombrar_registrar",
    "semana": 3,
    "titulo": "Nombrar la emoción y registrar",
    "ruta": [
      "persona",
      "psicologo"
    ],
    "objetivo": "Entender qué es regular una emoción, qué aporta ponerle nombre y por qué el diario de un minuto no es escritura expresiva.",
    "duracion_min": {
      "persona": 75,
      "psicologo": 45
    },
    "lecturas": [
      {
        "doi": "10.1037/emo0000703",
        "ruta": "ambos",
        "para_que": "Resume el modelo de proceso de la regulación emocional y sus salvedades."
      },
      {
        "doi": "10.1016/j.brat.2015.03.004",
        "ruta": "psicologo",
        "para_que": "Ensayo sobre ponerle palabras a la emoción durante una exposición."
      },
      {
        "doi": "10.1002/pon.3802",
        "ruta": "psicologo",
        "para_que": "Ejemplo claro de resultado nulo de la escritura expresiva en una población concreta."
      },
      {
        "doi": "10.1037/a0027600",
        "ruta": "psicologo",
        "para_que": "Compara el efecto de las distintas estrategias de regulación."
      }
    ],
    "ejercicio": "Siete días de diario de un minuto: emoción, nivel del mapa y qué hice con ella. Al final, leer la semana y anotar dos emociones que se repiten, sin buscarles causa.",
    "preguntas": [
      {
        "pregunta": "Distinga regulación emocional, etiquetado afectivo y escritura expresiva.",
        "criterio": "La regulación es el campo, el etiquetado es una estrategia breve y la escritura expresiva es un protocolo con dosis. No son lo mismo."
      },
      {
        "pregunta": "¿Por qué un diario de un minuto no es escritura expresiva?",
        "criterio": "La escritura expresiva pide quince a veinte minutos, varias ocasiones y un tema único. El registro de la app no cumple eso."
      },
      {
        "pregunta": "¿Qué dicen los metaanálisis sobre la escritura expresiva?",
        "criterio": "Efecto pequeño en conjunto y resultados no significativos en varias poblaciones. No es una cura."
      },
      {
        "pregunta": "¿Por qué el nivel del mapa no mide la regulación?",
        "criterio": "El mapa es una convención sin validación. Usarlo como escalera convierte un tema en una nota."
      },
      {
        "pregunta": "«Escribí y me sentí peor; entonces no sirve». ¿Qué responde?",
        "criterio": "El malestar inmediato puede subir y eso no prueba nada en ningún sentido. Si no baja con los días, se para y se consulta."
      }
    ],
    "criterio_dominio": "Lleva el diario una semana y distingue nombrar una emoción de explicarla o de darle vueltas.",
    "practica_taller": "diario",
    "conexion_app": {
      "pestana": "Diario",
      "texto": "El diario pide emoción, nivel y qué se hizo con ella. La revisión semanal cuenta temas; no saca notas de la persona."
    },
    "limite": "La evidencia del etiquetado viene de laboratorio y de ensayos con guía. No hay estudio de este diario.",
    "validacion": "pendiente de validar con el psicólogo"
  },
  {
    "id": "m04_aceptar_rumiar",
    "semana": 4,
    "titulo": "Aceptar, suprimir y dar vueltas",
    "ruta": [
      "persona",
      "psicologo"
    ],
    "objetivo": "Separar aceptar de suprimir y de resignarse, reconocer la rumiación y conocer los efectos no deseados de las prácticas contemplativas.",
    "duracion_min": {
      "persona": 75,
      "psicologo": 60
    },
    "lecturas": [
      {
        "doi": "10.1111/j.1745-6924.2008.00088.x",
        "ruta": "ambos",
        "para_que": "Revisión de referencia sobre la rumiación y sus consecuencias."
      },
      {
        "doi": "10.1111/acps.13225",
        "ruta": "ambos",
        "para_que": "Revisión sistemática de efectos adversos en prácticas de meditación."
      },
      {
        "doi": "10.1016/j.brat.2020.103573",
        "ruta": "psicologo",
        "para_que": "Actualiza causas, mecanismos y tratamiento de la rumiación."
      },
      {
        "doi": "10.1080/10503307.2021.1933646",
        "ruta": "psicologo",
        "para_que": "Encuesta poblacional sobre efectos adversos de la meditación."
      },
      {
        "doi": "10.1371/journal.pone.0183137",
        "ruta": "psicologo",
        "para_que": "Encuesta multicéntrica sobre efectos no deseados. Evidencia limitada."
      }
    ],
    "ejercicio": "En la revisión semanal, poner un límite de diez minutos. Marcar cada vez que la mente repasa lo mismo sin llegar a nada. Al sonar el límite, cerrar y anotar una sola cosa para llevar a la sesión.",
    "preguntas": [
      {
        "pregunta": "Explique la diferencia entre aceptar, suprimir y resignarse.",
        "criterio": "Aceptar es quedarse con la experiencia sin intentar eliminarla; suprimir es intentar no sentirla o no expresarla; resignarse es una lectura pasiva que las fuentes no respaldan."
      },
      {
        "pregunta": "¿Por qué las cifras de efectos adversos varían tanto entre estudios?",
        "criterio": "Cambian la definición, el instrumento, la muestra y el momento. No se pueden juntar en una sola cifra ni sirven para calcular el riesgo de una persona."
      },
      {
        "pregunta": "La app no enseña un programa de ocho semanas. ¿Qué implica?",
        "criterio": "La evidencia es de programas con docente. La app toma un gesto, no el programa, y no hay estudio de esa adaptación."
      },
      {
        "pregunta": "Proponga una regla para que la revisión semanal no se vuelva rumiación.",
        "criterio": "Límite de tiempo, foco en temas para el psicólogo, señal de parada y remisión de la carga pesada. Dice que es propuesta de diseño, no hallazgo."
      },
      {
        "pregunta": "¿Por qué el nivel «aceptación» del mapa no es la aceptación de la investigación?",
        "criterio": "Uno es la etiqueta de un tema; la otra es una estrategia o un proceso estudiado. El mapa no mide a la persona."
      }
    ],
    "criterio_dominio": "Reconoce en su propia semana un momento de rumiación y aplica una regla para cortarlo.",
    "practica_taller": "diario",
    "conexion_app": {
      "pestana": "Revisión semanal",
      "texto": "La revisión arma la lista «Para llevar a tu psicólogo». Su función es escoger temas, no repasarlos."
    },
    "limite": "«Soltar» viene del lenguaje de Hawkins. La investigación habla de menos malestar, no de disolver la emoción.",
    "validacion": "pendiente de validar con el psicólogo"
  },
  {
    "id": "m05_arbol",
    "semana": 5,
    "titulo": "Postura del árbol",
    "ruta": [
      "persona"
    ],
    "objetivo": "Aprender la postura de pie como forma de regular el cuerpo y saber qué evidencia tiene y cuál no.",
    "duracion_min": {
      "persona": 75,
      "psicologo": 20
    },
    "lecturas": [
      {
        "doi": "10.1186/1472-6882-14-8",
        "ruta": "ambos",
        "para_que": "Metaanálisis de qigong para estrés y ansiedad en adultos sanos. Evidencia limitada."
      },
      {
        "doi": "10.1186/s12906-024-04544-9",
        "ruta": "psicologo",
        "para_que": "Protocolo con cuatro grupos, pensado para separar la postura de la respiración."
      },
      {
        "doi": "10.1097/MD.0000000000026368",
        "ruta": "psicologo",
        "para_que": "Otro protocolo de ensayo de la postura de tres círculos, en universitarios."
      },
      {
        "doi": "10.4278/ajhp.081013-LIT-248",
        "ruta": "psicologo",
        "para_que": "Panorama amplio de qigong y taichí."
      }
    ],
    "ejercicio": "Cinco días: tres a cinco minutos de pie, rodillas sueltas, brazos como si rodearan un tronco, respiración tranquila. Anotar en el diario una sensación del cuerpo antes y otra después. Parar si hay mareo o dolor.",
    "preguntas": [
      {
        "pregunta": "¿Por qué «postura del árbol» y zhan zhuang no son exactamente lo mismo?",
        "criterio": "«Postura del árbol» es el nombre que usa la app. El zhan zhuang es la práctica de pie; abrazar el árbol es solo una de sus formas."
      },
      {
        "pregunta": "¿Qué diferencia hay entre la evidencia del qigong y la del zhan zhuang?",
        "criterio": "Del qigong como familia hay ensayos y revisiones de grado limitado a moderado. De la postura de pie la biblioteca solo tiene protocolos, sin resultados. No se pasa de uno a otro sin decirlo."
      },
      {
        "pregunta": "¿Para qué sirve un grupo de comparación con postura normal?",
        "criterio": "Para separar el efecto de la postura específica del efecto de estar de pie, quieto y respirando."
      },
      {
        "pregunta": "¿Qué significa que el grado sea «limitada»?",
        "criterio": "Pocos estudios, calidad baja o sin réplica. Describe la fuerza de la evidencia, no lo que le pasará a una persona. No permite decir «funciona»."
      },
      {
        "pregunta": "¿Por qué el árbol no se usa para trabajar carga pesada?",
        "criterio": "A solas la activación puede superar lo que la persona maneja. En carga pesada solo se regula y se registra, y el tema va al psicólogo."
      }
    ],
    "criterio_dominio": "Sostiene la postura unos minutos sin forzar y describe lo que siente en el cuerpo con palabras sencillas.",
    "practica_taller": "sesion_corta",
    "conexion_app": {
      "pestana": "Sesión corta",
      "texto": "El árbol es el primer paso de la sesión corta. Sirve para llegar al cuerpo antes de mirar el tema."
    },
    "limite": "No hay estudio de la postura como paso de una sesión como esta.",
    "validacion": "pendiente de validar con el psicólogo"
  },
  {
    "id": "m06_dosificar",
    "semana": 6,
    "titulo": "Dosificar: margen de tolerancia y vuelta al cuerpo",
    "ruta": [
      "persona",
      "psicologo"
    ],
    "objetivo": "Usar la idea de dosis: acercarse poco al tema, volver al cuerpo y parar a tiempo. Saber que el margen de tolerancia es un modelo y no una medida.",
    "duracion_min": {
      "persona": 75,
      "psicologo": 60
    },
    "lecturas": [
      {
        "doi": "10.1002/jts.22189",
        "ruta": "ambos",
        "para_que": "Ensayo de un método corporal para estrés postraumático, aplicado por terapeutas. Define titulación y pendulación."
      },
      {
        "doi": "10.1002/jts.22465",
        "ruta": "psicologo",
        "para_que": "Metaanálisis de intervenciones orientadas al cuerpo y al movimiento."
      },
      {
        "doi": "10.1080/20008198.2021.1929023",
        "ruta": "psicologo",
        "para_que": "Revisión de alcance del mismo método. Evidencia limitada."
      },
      {
        "doi": "10.3389/fpsyg.2015.00093",
        "ruta": "psicologo",
        "para_que": "Texto teórico de los autores del método. No es evidencia de eficacia."
      },
      {
        "doi": "10.1016/j.biopsycho.2023.108589",
        "ruta": "psicologo",
        "para_que": "Crítica de fondo a la teoría polivagal."
      }
    ],
    "ejercicio": "Con un tema leve de la zona reactiva: mirar el tema treinta segundos, volver un minuto a los pies y a la respiración, y repetir tres veces. Anotar en qué momento habría parado. No se hace con temas de carga pesada.",
    "preguntas": [
      {
        "pregunta": "¿Por qué «terapia somática» no es un solo método?",
        "criterio": "Agrupa varios métodos y prácticas. La evidencia es de protocolos concretos, no del conjunto."
      },
      {
        "pregunta": "Diferencie titulación, pendulación y descarga.",
        "criterio": "Titulación: mantener baja la activación. Pendulación: alternar entre lo regulado y lo desregulado. Descarga: dejar que la activación se disipe."
      },
      {
        "pregunta": "¿Por qué el margen de tolerancia no es una medida?",
        "criterio": "Es un modelo descriptivo útil para decidir cuándo parar. No tiene puntos de corte validados."
      },
      {
        "pregunta": "«La teoría polivagal es la base científica de lo somático». Corrija.",
        "criterio": "La teoría está cuestionada. La práctica se puede describir sin ella y la evidencia clínica no depende de que sea correcta."
      },
      {
        "pregunta": "Diseñe una regla de seguridad que use la dosis sin aplicar el protocolo clínico.",
        "criterio": "Señal de activación, pausa con vuelta al cuerpo, criterio de parada y remisión de la carga pesada. No promete descarga ni reprocesamiento."
      }
    ],
    "criterio_dominio": "Nota cuándo sube la activación y vuelve al cuerpo antes de seguir. Sabe decir «hasta aquí por hoy».",
    "practica_taller": "sesion_corta",
    "conexion_app": {
      "pestana": "Sesión profunda",
      "texto": "La app marca los picos de pulso durante la sesión. Son una señal para hacer pausa, no un juicio sobre la sesión."
    },
    "limite": "Los métodos estudiados los aplica un terapeuta formado. La app toma solo la lógica de dosis. El trauma no se trabaja a solas.",
    "validacion": "pendiente de validar con el psicólogo"
  },
  {
    "id": "m07_focusing",
    "semana": 7,
    "titulo": "Sensación sentida (Focusing)",
    "ruta": [
      "persona",
      "psicologo"
    ],
    "objetivo": "Aprender a notar la sensación vaga del cuerpo sobre un asunto y ponerle una palabra o una imagen, sin explicarla.",
    "duracion_min": {
      "persona": 75,
      "psicologo": 45
    },
    "lecturas": [
      {
        "doi": "10.1080/14779757.2022.2028660",
        "ruta": "ambos",
        "para_que": "Estudio sobre Focusing, sensación sentida y sentido de vida. Evidencia limitada."
      },
      {
        "doi": "10.1080/14779757.2018.1517659",
        "ruta": "psicologo",
        "para_que": "Estudio correlacional sobre la actitud de Focusing."
      },
      {
        "doi": "10.1176/appi.psychotherapy.2007.61.3.271",
        "ruta": "psicologo",
        "para_que": "Describe cómo se trabaja en terapia y nombra los tres obstáculos frecuentes."
      }
    ],
    "ejercicio": "Tres veces en la semana, diez minutos: elegir un asunto leve, preguntarle al cuerpo cómo lo lleva, esperar la sensación vaga y probar una palabra o imagen hasta que encaje. Si no llega nada, también cuenta.",
    "preguntas": [
      {
        "pregunta": "¿En qué se diferencia la sensación sentida de una explicación del problema?",
        "criterio": "La sensación sentida es corporal, vaga y anterior a la palabra. Una explicación ya es un concepto. No meterse dentro mantiene la distancia."
      },
      {
        "pregunta": "¿Por qué los seis pasos son un andamio y no un protocolo rígido?",
        "criterio": "La propia fuente dice que no son la única manera y que con la práctica dejan de pensarse como pasos separados."
      },
      {
        "pregunta": "«Si no sentí el viraje, no hice Focusing». Corrija.",
        "criterio": "Si la persona pasó un rato con la sensación vaga, ya lo hizo. El viraje llega solo y no se controla."
      },
      {
        "pregunta": "¿Qué se puede afirmar sobre la evidencia del Focusing?",
        "criterio": "Hay estudios de proceso y correlacionales. No se localizaron ensayos de la práctica a solas, así que no se puede afirmar un beneficio."
      },
      {
        "pregunta": "Diseñe una regla de seguridad con los tres obstáculos.",
        "criterio": "Nombra la especulación intelectual, el ahogo emocional y el autoataque; añade la remisión de la carga pesada y una señal de parada con vuelta al cuerpo."
      }
    ],
    "criterio_dominio": "Describe una sensación del cuerpo con una palabra o imagen propia y nota cuándo pasó a explicar en vez de sentir.",
    "practica_taller": "sesion_corta",
    "conexion_app": {
      "pestana": "Sesión corta y Sesión profunda",
      "texto": "Es el paso «sensación en el cuerpo» de la sesión corta y la pregunta «¿Qué palabra o imagen le puse a la sensación?» del guion."
    },
    "limite": "La descripción de los seis pasos sale de un texto público de la tradición y de un borrador. Falta contraste con el libro.",
    "validacion": "pendiente de validar con el psicólogo"
  },
  {
    "id": "m08_silla_partes",
    "semana": 8,
    "titulo": "Silla vacía y partes internas",
    "ruta": [
      "persona",
      "psicologo"
    ],
    "objetivo": "Conocer el diálogo con sillas y la idea de partes, y sobre todo qué parte de eso no se hace a solas.",
    "duracion_min": {
      "persona": 60,
      "psicologo": 75
    },
    "lecturas": [
      {
        "doi": "10.3389/fpsyg.2025.1692630",
        "ruta": "ambos",
        "para_que": "Revisión de ensayos sobre terapias experienciales con trabajo de sillas."
      },
      {
        "doi": "10.4236/jss.2019.76005",
        "ruta": "psicologo",
        "para_que": "Revisión de la eficacia de la terapia Gestalt, en una revista de difusión limitada."
      },
      {
        "doi": "10.1080/10503307.2026.2650152",
        "ruta": "psicologo",
        "para_que": "Metaanálisis que no halla ventaja de la terapia centrada en las emociones sobre otras psicoterapias."
      },
      {
        "doi": "10.3389/fpsyg.2026.1892071",
        "ruta": "psicologo",
        "para_que": "Presenta los mecanismos que propone el modelo de partes."
      },
      {
        "doi": "10.1038/s41598-026-62570-8",
        "ruta": "psicologo",
        "para_que": "Mira el papel del aislamiento en un tratamiento grupal del modelo de partes."
      },
      {
        "doi": "10.1080/09658211.2026.2714175",
        "ruta": "psicologo",
        "para_que": "Encuesta sobre recuerdos recuperados en terapia. Sirve para la regla de no tomar la imagen por un hecho."
      }
    ],
    "ejercicio": "Solo con el acuerdo previo de tu psicólogo y solo con un tema de la zona reactiva (miedo, deseo, ira u orgullo): decir en voz alta una frase desde una silla, cambiar de silla y responder una sola vez. Después preguntarse: ¿respondí desde la calma o desde una parte reactiva? Anotar y cerrar. Si un protector no quiere moverse, no se insiste. Con un tema de carga pesada no se hace a solas: se lleva a la sesión. Sin el acuerdo previo, el ejercicio es leer el módulo y anotar qué le preguntarías a tu psicólogo.",
    "preguntas": [
      {
        "pregunta": "Diferencie silla vacía y dos sillas.",
        "criterio": "La silla vacía trabaja un asunto inconcluso con otra persona imaginada. Las dos sillas trabajan el conflicto entre la voz crítica y quien la recibe."
      },
      {
        "pregunta": "¿Por qué expresar la emoción no es todo el proceso?",
        "criterio": "Faltan el diálogo, la toma de perspectiva y la integración. Una parte de las personas vive este trabajo como difícil o poco útil."
      },
      {
        "pregunta": "¿Por qué el modelo de partes pide ir primero con los protectores?",
        "criterio": "Porque custodian lo más vulnerable. Ir antes de tiempo a lo vulnerable puede inundar a la persona."
      },
      {
        "pregunta": "¿Qué toma la app del modelo de partes y qué no?",
        "criterio": "Toma una sola pausa: preguntar si la respuesta viene de calma genuina o de una parte reactiva. No toma el resto del método. Es un autoinforme."
      },
      {
        "pregunta": "«Hay muchos ensayos, así que está probado». Corrija.",
        "criterio": "Los ensayos mezclan variantes, la calidad es desigual y fueron con terapeuta. Prometedor no es probado, y nada se estudió a solas."
      }
    ],
    "criterio_dominio": "Explica qué de este módulo queda para la sesión con el psicólogo y hace el ejercicio breve sin pasar de una respuesta.",
    "practica_taller": "sesion_profunda",
    "conexion_app": {
      "pestana": "Sesión profunda",
      "texto": "Corresponde a la pregunta del guion «¿Qué surgió en el diálogo? ¿Calma genuina o parte reactiva?»."
    },
    "limite": "El trabajo con lo más vulnerable, con recuerdos de infancia o con trauma no se hace a solas. Una imagen que aparece no es un hecho.",
    "validacion": "pendiente de validar con el psicólogo"
  },
  {
    "id": "m09_autoconstelacion",
    "semana": 9,
    "titulo": "Autoconstelación con marcas en el piso",
    "ruta": [
      "persona",
      "psicologo"
    ],
    "objetivo": "Entender qué es una autoconstelación, por qué su evidencia está en disputa y por qué lo que aparece es simbólico.",
    "duracion_min": {
      "persona": 60,
      "psicologo": 60
    },
    "lecturas": [
      {
        "doi": "10.1111/famp.12636",
        "ruta": "ambos",
        "para_que": "Revisión sistemática de 2021: efecto moderado con calidad baja de los estudios."
      },
      {
        "doi": "10.64898/2026.04.19.26351231",
        "ruta": "ambos",
        "para_que": "Revisión con metaanálisis de 2026 que no halla evidencia confiable y ve alto riesgo de sesgo."
      },
      {
        "doi": "10.1016/j.jpsychires.2024.07.027",
        "ruta": "psicologo",
        "para_que": "Ensayo aleatorizado: mejoría sin diferencia clara frente al control."
      }
    ],
    "ejercicio": "Este módulo no trae un ejercicio suelto con marcas en el piso. La autoconstelación solo se hace en la sesión profunda de la app, con un tema de la zona reactiva y con acuerdo previo de tu psicólogo; con un tema de carga pesada o un recuerdo de infancia no se hace a solas. El ejercicio es anotar un tema leve que quisieras llevar a esa sesión y qué le preguntarías a tu psicólogo antes de ponerle marcas. No sacar conclusiones sobre personas reales.",
    "preguntas": [
      {
        "pregunta": "Diferencie una constelación en grupo de una autoconstelación.",
        "criterio": "En grupo hay facilitador y representantes. En la autoconstelación la persona pone marcas, entra en cada posición y atiende la sensación. En la app solo se hace dentro de la sesión profunda."
      },
      {
        "pregunta": "¿Por qué se dice que la evidencia está en disputa?",
        "criterio": "Una revisión de 2021 vio un efecto moderado con calidad baja. Otra de 2026, todavía prepublicación, no halló evidencia confiable. Ninguna permite afirmar que el método sirva."
      },
      {
        "pregunta": "¿Qué significa «lo simbólico no es diagnóstico»?",
        "criterio": "Lo que aparece es una construcción propia y no un hecho sobre la familia real. A solas nadie corrige esa lectura."
      },
      {
        "pregunta": "«Un ensayo aleatorizado demostró que funciona». Corrija.",
        "criterio": "Hubo mejoría, pero sin diferencia clara entre grupos, y los autores piden no generalizar. No dice nada de la app."
      },
      {
        "pregunta": "Diseñe una regla de seguridad para esta práctica.",
        "criterio": "Carga pesada no se constela a solas; una conclusión sobre un familiar se registra y se lleva a supervisión; si la activación no baja, se para; con ideas de hacerse daño, ayuda inmediata."
      }
    ],
    "criterio_dominio": "Hace el ejercicio sin sacar conclusiones sobre personas reales y sabe qué lleva a la sesión.",
    "practica_taller": "sesion_profunda",
    "conexion_app": {
      "pestana": "Sesión profunda",
      "texto": "Son las preguntas del guion sobre anclas o posiciones y sobre lo que se sintió en cada una."
    },
    "limite": "No se localizó ningún estudio de la versión a solas. Qué temas no conviene constelar lo decide el psicólogo.",
    "validacion": "pendiente de validar con el psicólogo"
  },
  {
    "id": "m10_mapa_soltar",
    "semana": 10,
    "titulo": "El mapa como mapa de temas y el gesto de soltar",
    "ruta": [
      "persona",
      "psicologo"
    ],
    "objetivo": "Usar el mapa para ubicar de qué trata una emoción, distinguir soltar de reprimir y de descargar, y saber por qué la app no usa la prueba muscular.",
    "duracion_min": {
      "persona": 75,
      "psicologo": 45
    },
    "lecturas": [
      {
        "doi": "10.1186/1746-1340-15-11",
        "ruta": "ambos",
        "para_que": "Crítica que separa la prueba muscular clínica de la kinesiología aplicada."
      },
      {
        "doi": "10.1186/1746-1340-15-4",
        "ruta": "psicologo",
        "para_que": "Revisión de la fiabilidad y validez de la prueba muscular manual."
      },
      {
        "doi": "10.1016/j.jmpt.2025.10.007",
        "ruta": "psicologo",
        "para_que": "Revisión sistemática de la fiabilidad de la prueba muscular en kinesiología aplicada."
      }
    ],
    "ejercicio": "Durante la semana, en el diario, marcar qué se hizo con la emoción: la permití y la solté, la resistí, la reprimí o la descargué hacia afuera. Una vez, con un tema de la zona reactiva: sentir la sensación sin ponerle etiqueta, dejar de pelear con ella y no seguir la historia mental, dos minutos.",
    "preguntas": [
      {
        "pregunta": "¿Por qué la app usa el mapa para ubicar temas y no a la persona?",
        "criterio": "El nivel nombra de qué trata la emoción, no el valor de nadie. La app no usa números. Es una decisión de diseño, no una propiedad del mapa."
      },
      {
        "pregunta": "Distinga dejar ir de reprimir y de descargar hacia afuera.",
        "criterio": "Dejar ir: sentir la sensación, dejar de resistir y no seguir la historia. Reprimir: guardarla. Descargar: sacarla sobre otros."
      },
      {
        "pregunta": "¿Por qué la app no usa la calibración con prueba muscular?",
        "criterio": "La fiabilidad de la prueba no es consistente, la app no mide niveles y una respuesta muscular no es un diagnóstico."
      },
      {
        "pregunta": "«La revisión de 2025 demostró que la kinesiología aplicada funciona». Corrija.",
        "criterio": "La revisión mide fiabilidad, no eficacia. El grado de evidencia califica el diseño del estudio, no la dirección del resultado."
      },
      {
        "pregunta": "Diseñe una regla de seguridad que junte carga pesada, mapa y soltar.",
        "criterio": "Carga pesada no se trabaja a solas; si la activación no baja, se para; material de trauma va a supervisión; ideas de hacerse daño, ayuda inmediata; el mapa no se usa para juzgar."
      }
    ],
    "criterio_dominio": "Ubica un tema en el mapa sin hablar de sí mismo en términos de nivel y reconoce cuál de las cuatro respuestas usó.",
    "practica_taller": "sesion_corta",
    "conexion_app": {
      "pestana": "Mapa y Diario",
      "texto": "El mapa muestra los temas de los últimos días por zona. Los textos de guía son una adaptación basada en la obra de Hawkins, no citas."
    },
    "limite": "Es un marco espiritual sin validación científica. Lo que se dice de él sale de notas de conferencias; falta contraste con los libros. Este curso no lo amplía.",
    "validacion": "pendiente de validar con el psicólogo"
  },
  {
    "id": "m11_creencia_eleccion",
    "semana": 11,
    "titulo": "La creencia condicional y la elección de amor sin condición",
    "ruta": [
      "persona",
      "psicologo"
    ],
    "objetivo": "Usar las dos preguntas que la app toma de la obra de Schmedling y saber que su redacción es de la app, no del autor.",
    "duracion_min": {
      "persona": 60,
      "psicologo": 30
    },
    "lecturas": [],
    "sin_lecturas_motivo": "No hay lecturas con DOI sobre esta obra en la biblioteca verificada. La fuente son las notas de estudio del usuario, que son paráfrasis. No se amplía hasta tener los materiales del autor.",
    "ejercicio": "Cinco días, en el diario: completar la frase «estaría bien si…» sobre la emoción del día y responder la elección de amor sin condición con «sí», «en proceso» o «hoy no». «Hoy no» es una respuesta válida. Si el tema del día es de carga pesada, no se completa la frase: se lleva a tu psicólogo. Una vez en la semana, registrar en Estudio el módulo visto, la idea central y la aplicación.",
    "preguntas": [
      {
        "pregunta": "¿Por qué la aceptología no es la aceptación de la investigación?",
        "criterio": "Es un marco espiritual con definiciones propias. La aceptación empírica es un proceso estudiado en otros modelos. No hay estudios de la obra."
      },
      {
        "pregunta": "¿Qué toma la app de esta obra y qué no?",
        "criterio": "Toma la pregunta de la creencia condicional, la elección de amor sin condición y el estudio. No toma las leyes ni los ejercicios."
      },
      {
        "pregunta": "¿De quién es la frase «estaría bien si…»?",
        "criterio": "De la app. El término «creencia condicional» no aparece literal en las notas; la equivalencia es una lectura por verificar."
      },
      {
        "pregunta": "¿En qué no coinciden las notas y la app sobre la ayuda profesional?",
        "criterio": "Las notas no presentan la terapia como vía de fondo. La app remite la carga pesada al psicólogo por prudencia propia. Esa regla se mantiene."
      },
      {
        "pregunta": "«Si sufro es porque no acepto, así que debo aceptar todo». Corrija.",
        "criterio": "Es una premisa del marco, no un hecho. No obliga a aceptar abuso ni injusticia, y puede volverse culpa. La carga pesada va al psicólogo."
      }
    ],
    "criterio_dominio": "Formula una creencia condicional propia sin culparse y responde la elección con honestidad, incluido «hoy no».",
    "practica_taller": "diario",
    "conexion_app": {
      "pestana": "Diario y Estudio",
      "texto": "Son dos campos del diario y el tercer paso de la sesión corta. La revisión semanal cuenta las elecciones; es un conteo, no una nota."
    },
    "limite": "La atribución al autor está por verificar contra sus materiales. Hay piezas incompletas en las notas. Este curso no las completa.",
    "validacion": "pendiente de validar con el psicólogo"
  },
  {
    "id": "m12_compromiso_supervision",
    "semana": 12,
    "titulo": "Del registro a la acción y al trabajo con el psicólogo",
    "ruta": [
      "persona",
      "psicologo"
    ],
    "objetivo": "Convertir lo visto en una conversación, un pedido o un compromiso concreto, y acordar cómo se revisa con el psicólogo.",
    "duracion_min": {
      "persona": 75,
      "psicologo": 60
    },
    "lecturas": [
      {
        "doi": "10.1037/0003-066X.54.7.493",
        "ruta": "ambos",
        "para_que": "Texto clásico sobre los planes «si pasa esto, entonces hago aquello»."
      },
      {
        "doi": "10.1111/bjc.12086",
        "ruta": "psicologo",
        "para_que": "Metaanálisis de esos planes en personas con problemas de salud mental."
      },
      {
        "doi": "10.1007/s10608-010-9297-z",
        "ruta": "psicologo",
        "para_que": "Metaanálisis sobre cumplir tareas entre sesiones y resultado de la terapia."
      },
      {
        "doi": "10.1111/joop.12119",
        "ruta": "psicologo",
        "para_que": "Metaanálisis del coaching en el trabajo. No trata del coaching ontológico."
      },
      {
        "doi": "10.1080/10872981.2024.2379109",
        "ruta": "psicologo",
        "para_que": "Único ensayo localizado de coaching ontológico."
      }
    ],
    "ejercicio": "Escribir un compromiso pequeño con la forma «cuando…, haré…». Si toca una relación importante, llevarlo primero a la sesión. Preparar la revisión semanal y escoger con el psicólogo qué sigue: repetir un módulo, seguir con la práctica o hacer pausa.",
    "preguntas": [
      {
        "pregunta": "Diferencie afirmación, declaración y juicio.",
        "criterio": "La afirmación se puede comprobar; la declaración cambia algo al decirse; el juicio es una interpretación. Un compromiso se apoya en una declaración y una promesa."
      },
      {
        "pregunta": "¿Por qué no se dice que el coaching ontológico está validado?",
        "criterio": "Su base es filosofía del lenguaje. Tiene un capítulo conceptual y un ensayo piloto sin diferencia en el desenlace principal. La evidencia sólida es de otro tipo de coaching."
      },
      {
        "pregunta": "¿Qué añade un plan «cuando…, haré…» a una intención general?",
        "criterio": "Fija la situación y la respuesta. Ayuda, pero no garantiza cumplir."
      },
      {
        "pregunta": "Cumplir tareas se asocia con mejor resultado. ¿Qué no se concluye?",
        "criterio": "Que una cosa cause la otra. Quien cumple puede diferir en motivación, alianza o gravedad."
      },
      {
        "pregunta": "Sale un compromiso grande al final de una sesión intensa. ¿Qué hace?",
        "criterio": "No lo ejecuta de inmediato. Lo lleva a supervisión, sobre todo si toca una relación importante o un tema de carga pesada."
      }
    ],
    "criterio_dominio": "Escribe un compromiso concreto y revisable, y acuerda con el psicólogo qué se comparte y cada cuánto.",
    "practica_taller": "construccion",
    "conexion_app": {
      "pestana": "Sesión profunda y Revisión semanal",
      "texto": "Es la última pregunta del guion: «¿Qué conversación, pedido o compromiso concreto se desprende de esto?». La revisión semanal arma la agenda para la sesión."
    },
    "limite": "El paquete semanal para compartir con el psicólogo es un diseño todavía no construido. Hoy se usa el texto de la revisión semanal.",
    "validacion": "pendiente de validar con el psicólogo"
  }
]);

/**
 * Calendario de 12 semanas. hito: revisión con el psicólogo, si la hay esa semana.
 */
export const CALENDARIO = congelar([
  {
    "semana": 1,
    "modulo": "m01_marco",
    "minutos_persona": 60,
    "minutos_psicologo": 45,
    "hito": ""
  },
  {
    "semana": 2,
    "modulo": "m02_respiracion_vfc",
    "minutos_persona": 90,
    "minutos_psicologo": 60,
    "hito": ""
  },
  {
    "semana": 3,
    "modulo": "m03_nombrar_registrar",
    "minutos_persona": 75,
    "minutos_psicologo": 45,
    "hito": ""
  },
  {
    "semana": 4,
    "modulo": "m04_aceptar_rumiar",
    "minutos_persona": 75,
    "minutos_psicologo": 60,
    "hito": "Primera revisión con el psicólogo: reglas, señales y protocolo de medición."
  },
  {
    "semana": 5,
    "modulo": "m05_arbol",
    "minutos_persona": 75,
    "minutos_psicologo": 20,
    "hito": ""
  },
  {
    "semana": 6,
    "modulo": "m06_dosificar",
    "minutos_persona": 75,
    "minutos_psicologo": 60,
    "hito": ""
  },
  {
    "semana": 7,
    "modulo": "m07_focusing",
    "minutos_persona": 75,
    "minutos_psicologo": 45,
    "hito": ""
  },
  {
    "semana": 8,
    "modulo": "m08_silla_partes",
    "minutos_persona": 60,
    "minutos_psicologo": 75,
    "hito": "Segunda revisión: qué prácticas siguen, cuáles se dejan para la sesión."
  },
  {
    "semana": 9,
    "modulo": "m09_autoconstelacion",
    "minutos_persona": 60,
    "minutos_psicologo": 60,
    "hito": ""
  },
  {
    "semana": 10,
    "modulo": "m10_mapa_soltar",
    "minutos_persona": 75,
    "minutos_psicologo": 45,
    "hito": ""
  },
  {
    "semana": 11,
    "modulo": "m11_creencia_eleccion",
    "minutos_persona": 60,
    "minutos_psicologo": 30,
    "hito": ""
  },
  {
    "semana": 12,
    "modulo": "m12_compromiso_supervision",
    "minutos_persona": 75,
    "minutos_psicologo": 60,
    "hito": "Cierre: conversación de evaluación y decisión de qué sigue."
  }
]);

/**
 * Evaluación del curso. Es conversada y sin números. respuestas_criterio: las dos únicas respuestas posibles.
 */
export const EVALUACION = congelar({
  "principio": "Se evalúa si la persona entiende y usa bien cada práctica. No se evalúa a la persona ni su estado emocional. No hay notas, números ni metas de nivel.",
  "respuestas_criterio": [
    "Sí",
    "Todavía no"
  ],
  "momentos": [
    {
      "semana": 4,
      "que": "Conversación con el psicólogo sobre los módulos 1 a 4. Se revisan las reglas y las señales de parada."
    },
    {
      "semana": 8,
      "que": "Conversación sobre los módulos 5 a 8. El psicólogo decide qué prácticas quedan para la sesión."
    },
    {
      "semana": 12,
      "que": "Conversación de cierre sobre los módulos 9 a 12 y sobre todo el curso."
    }
  ],
  "evidencias": [
    "Las respuestas a las preguntas de comprensión, dichas con palabras propias.",
    "El ejercicio de cada semana, hecho y anotado.",
    "El criterio de dominio de cada módulo, marcado «Sí» o «Todavía no» por la persona y conversado con el psicólogo."
  ],
  "si_todavia_no": "El módulo se repite o se deja para la sesión. No pasa nada más."
});

/**
 * Lo que este curso no enseña.
 */
export const NO_ENSENA = congelar([
  "No enseña a tratar a otras personas ni forma terapeutas.",
  "No enseña a trabajar a solas la vergüenza, la culpa, la apatía ni el sufrimiento.",
  "No enseña a trabajar trauma, recuerdos de infancia ni el ejercicio del niño interior. Eso es de la sesión con el psicólogo.",
  "No enseña la prueba muscular ni a calibrar niveles.",
  "No enseña las leyes, los ejercicios ni la secuencia de la obra de Schmedling. Solo las dos preguntas que usa la app.",
  "No enseña los protocolos clínicos completos de los métodos que nombra. De cada uno toma un gesto.",
  "No enseña a interpretar la variabilidad cardíaca como dato médico ni a ajustar medicamentos. Lo que toque medicación o salud mental se conversa con tu psicólogo y con el profesional que te trata.",
  "No reemplaza la terapia ni la opinión del psicólogo."
]);

/**
 * Guía corta para el psicólogo sobre cómo supervisar el uso de la app.
 */
export const GUIA_PSICOLOGO = congelar([
  {
    "titulo": "Antes de empezar",
    "texto": "Acordar por escrito qué se comparte, por qué medio y cada cuánto. Validar o corregir la regla de carga pesada y las señales de pausa con sus umbrales."
  },
  {
    "titulo": "Qué mirar cada semana",
    "texto": "El texto de la revisión semanal y la lista «Para llevar a tu psicólogo». La app cuenta temas; no trae notas de la persona. El diario y los videos solo se ven si la persona los muestra."
  },
  {
    "titulo": "Qué decidir",
    "texto": "Frecuencia de la sesión profunda. Qué temas no se constelan ni se llevan a la silla a solas. Si los compromisos que tocan relaciones importantes pasan primero por la sesión. Qué módulos del curso se ven en consulta."
  },
  {
    "titulo": "Cuándo pedir pausa",
    "texto": "Sueño o ánimo que empeoran varios días, activación que no baja, un tema de carga pesada que entra disfrazado de otro, o señales de rumiación en la revisión. La pausa suspende la práctica profunda, no el registro."
  },
  {
    "titulo": "Qué no esperar de la app",
    "texto": "No diagnostica, no vigila y no avisa a nadie. Los datos de la banda son tendencia personal. El mapa es un marco espiritual sin validación; se usa solo para ordenar temas."
  },
  {
    "titulo": "Qué corregir",
    "texto": "Este curso sale en parte de borradores sin revisar. Todo módulo lleva la marca de pendiente hasta que usted lo valide, lo corrija o lo retire."
  }
]);

/** Devuelve el módulo con ese id, o null. */
export function moduloPorId(id) {
  return MODULOS.find((m) => m.id === id) || null;
}

/** Devuelve la lectura con ese DOI (sin distinguir mayúsculas), o null. */
export function lecturaPorDoi(doi) {
  const d = String(doi || "").toLowerCase();
  return LECTURAS.find((l) => l.doi.toLowerCase() === d) || null;
}

/** Devuelve los módulos de una ruta: "persona" o "psicologo". */
export function modulosDeRuta(ruta) {
  return MODULOS.filter((m) => m.ruta.includes(ruta));
}

/** Devuelve las lecturas de un módulo para una ruta, ya resueltas contra el catálogo. */
export function lecturasDe(idModulo, ruta) {
  const m = moduloPorId(idModulo);
  if (!m) return [];
  return m.lecturas
    .filter((l) => l.ruta === "ambos" || l.ruta === ruta)
    .map((l) => ({ ...lecturaPorDoi(l.doi), para_que: l.para_que, ruta: l.ruta }));
}

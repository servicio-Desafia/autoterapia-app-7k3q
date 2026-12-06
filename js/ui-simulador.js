// Pestaña «Simulador»: ensayo guiado con casos inventados y sus fuentes.
// Sin modelo de lenguaje, sin red, sin almacén. No escribe nada en el registro real.
// Todo texto entra con textContent; los nodos se crean con createElement.

import { TEXTOS, ZONAS, conPsicologo } from "./datos.js";
import { cargarCasos, casosDeEnsayo } from "./sim/banco.js";

const TXT_ERROR_CASOS = "No se pudieron cargar los casos de ensayo.";
const TXT_TIEMPOS = "Los tiempos son orientativos.";
const TXT_AVISO_ENSAYO = "Es un ensayo para conocer los pasos. No es terapia y no reemplaza la sesión con {psicologo}.";
const TXT_REAL_DETENIDO = "El ensayo se detuvo. Primero regular el cuerpo, después registrar.";
const ZONAS_DE_ENSAYO = ["reactiva", "construccion", "cultivo"];

const FORMATOS = {
  sesion_profunda: "Sesión profunda",
  sesion_corta: "Sesión corta",
  accion: "Acción",
  estudio_accion: "Estudio y acción",
  cultivo: "Cultivo"
};

const VARIACIONES = {
  sale_bien: "Sale bien",
  aparece_carga_pesada: "Aparece un tema pesado",
  activacion_alta_pausa: "La activación sube y se pausa",
  parte_reactiva: "Parte reactiva",
  promesa_ajustada: "La promesa se ajusta",
  vigilancia_limite: "Vigilancia del límite",
  sigue_analizando: "Sigue analizando",
  registrar: "Solo registrar",
  animo_bajo_varios_dias: "Ánimo bajo varios días"
};

const COLECCIONES = [
  ["diario", "Diario"],
  ["sesiones", "Sesión profunda"],
  ["sesion_corta", "Sesión corta"],
  ["estudio", "Estudio"],
  ["bienestar", "Sueño y ánimo"]
];

const ETIQUETAS_CAMPO = {
  emocion: "Emoción",
  nivel: "Nivel",
  accion: "Acción",
  creencia: "Creencia",
  eleccion: "Elección",
  tema: "Tema",
  fc_basal: "Pulso basal",
  vfc_basal: "Variación basal",
  min_pico: "Minuto del pico",
  fc_pico: "Pulso en el pico",
  fc_cierre: "Pulso al cierre",
  vfc_cierre: "Variación al cierre",
  estado_antes: "Estado antes",
  estado_despues: "Estado después",
  nivel_inicial: "Dónde vivía el tema",
  nivel_aparecio: "Nivel que apareció",
  pausada: "La sesión se pausó",
  detenida: "La sesión se detuvo",
  medicion_comparable: "Medición comparable",
  origen_biometria: "Origen del pulso",
  sueno: "Sueño",
  animo: "Ánimo",
  fuente: "Fuente",
  modulo: "Módulo"
};

const CAMPOS_OCULTOS = ["nivel_final", "id", "creado", "simulado", "dia"];
const CAMPOS_DE_PULSO = ["fc_basal", "vfc_basal", "min_pico", "fc_pico", "fc_cierre", "vfc_cierre"];

// ---------------------------------------------------------------------------
// Máquina de estados del ensayo (pura, sin DOM)
// ---------------------------------------------------------------------------

export function crearEnsayo(caso) {
  if (!caso || typeof caso !== "object") throw new Error("CASO_INVALIDO");
  if (caso.zona === "carga_pesada" || caso.formato === "carga_pesada") {
    throw new Error("CASO_NO_ENSAYABLE");
  }
  if (!Array.isArray(caso.pasos)) throw new Error("CASO_INVALIDO");

  const pasos = caso.pasos;
  const total = pasos.length;
  let fase = "inicio";
  let indice = -1;
  let coincide = null;

  function estado() {
    const conPaso = fase === "paso" || fase === "decision" || fase === "pausa" || fase === "detenido_carga_pesada";
    return {
      fase,
      indice,
      paso: conPaso && pasos[indice] ? pasos[indice] : null,
      total,
      coincide
    };
  }

  function avanzar() {
    if (indice + 1 < total) {
      indice += 1;
      fase = "paso";
    } else {
      fase = "registro";
    }
  }

  function siguiente() {
    if (fase === "real" || fase === "fin" || fase === "decision") return estado();
    coincide = null;
    if (fase === "inicio") {
      avanzar();
    } else if (fase === "paso") {
      const d = pasos[indice] && pasos[indice].decision;
      if (d && typeof d === "object") fase = "decision";
      else avanzar();
    } else if (fase === "pausa" || fase === "detenido_carga_pesada") {
      avanzar();
    } else if (fase === "registro") {
      fase = "fin";
    }
    return estado();
  }

  function responder(respuesta) {
    if (fase !== "decision") return estado();
    if (respuesta !== "si" && respuesta !== "no") return estado();
    const d = pasos[indice].decision;
    coincide = respuesta === d.respuesta_del_caso;
    if (d.sigue_en === "pausa") fase = "pausa";
    else if (d.sigue_en === "detener_carga_pesada") fase = "detenido_carga_pesada";
    else avanzar();
    return estado();
  }

  function esReal() {
    fase = "real";
    return estado();
  }

  function reiniciar() {
    fase = "inicio";
    indice = -1;
    coincide = null;
    return estado();
  }

  return { estado, siguiente, responder, esReal, reiniciar };
}

export function textoFuente(fuente) {
  const f = fuente || {};
  const cita = typeof f.cita === "string" ? f.cita : "";
  if (f.tipo === "documento") return "Fuente: " + cita;
  if (f.tipo === "notas_estudio") return "Según las notas de estudio. " + cita;
  if (f.tipo === "decision_diseno") return "Decisión de diseño de la aplicación. " + cita;
  return cita;
}

// ---------------------------------------------------------------------------
// Ayudas de DOM (solo se usan dentro de montarSimulador)
// ---------------------------------------------------------------------------

function el(doc, etiqueta, clase, texto) {
  const nodo = doc.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto !== undefined && texto !== null) nodo.textContent = String(texto);
  return nodo;
}

function boton(doc, texto, clase, alTocar) {
  const b = el(doc, "button", clase, texto);
  b.type = "button";
  b.addEventListener("click", alTocar);
  return b;
}

function humanizar(clave) {
  const s = String(clave).replace(/^g_/, "").replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function textoDia(dia) {
  if (dia === 0) return "hoy";
  if (dia === -1) return "ayer";
  if (typeof dia === "number" && dia < 0) return "hace " + Math.abs(dia) + " días";
  return "";
}

function textoValor(valor) {
  if (Array.isArray(valor)) return valor.join(", ");
  if (valor === "si") return "Sí";
  if (valor === "no") return "No";
  return String(valor);
}

// ---------------------------------------------------------------------------
// Pantalla
// ---------------------------------------------------------------------------

export function montarSimulador(contenedor, contexto) {
  const doc = contenedor.ownerDocument;
  let destruido = false;
  let cargando = true;
  let errorCarga = false;
  let casos = [];
  let casoActual = null;
  let ensayo = null;
  let notaRespuesta = "";
  let enfocar = false;

  function nombrePsicologo() {
    const cfg = contexto.obtenerConfig();
    return cfg && typeof cfg.psicologo === "string" ? cfg.psicologo : undefined;
  }

  function t(texto) {
    return conPsicologo(texto === undefined || texto === null ? "" : String(texto), nombrePsicologo());
  }

  function nombreZona(id) {
    const z = Array.isArray(ZONAS) ? ZONAS.find((x) => x.id === id) : null;
    return z ? z.nombre : id;
  }

  // ----- piezas comunes -----

  function franja() {
    return el(doc, "div", "sim-franja aviso-neutro", t(TEXTOS.franja_ensayo));
  }

  function bloqueCargaPesada() {
    const bloque = el(doc, "div", "sim-carga-pesada");
    bloque.appendChild(el(doc, "h3", "titulo-seccion", "Carga pesada"));
    bloque.appendChild(contexto.crearPanelCargaPesada());
    return bloque;
  }

  function bloqueTexto(titulo, texto) {
    const b = el(doc, "div", "sim-bloque");
    b.appendChild(el(doc, "h4", "sim-subtitulo", titulo));
    b.appendChild(el(doc, "p", "sim-texto", t(texto)));
    return b;
  }

  // ----- lista de casos -----

  function tarjetaCaso(caso) {
    const tarjeta = el(doc, "div", "tarjeta sim-tarjeta");
    tarjeta.appendChild(el(doc, "h4", "sim-caso-titulo", t(caso.titulo)));
    const formato = FORMATOS[caso.formato] || humanizar(caso.formato || "");
    const variacion = VARIACIONES[caso.variacion] || humanizar(caso.variacion || "");
    tarjeta.appendChild(el(doc, "p", "muted sim-caso-detalle", formato + ". " + variacion + "."));
    tarjeta.appendChild(boton(doc, "Ensayar este caso", "btn", () => abrirCaso(caso)));
    return tarjeta;
  }

  function vistaLista(raiz) {
    raiz.appendChild(el(doc, "p", "nota sim-aviso", t(TXT_AVISO_ENSAYO)));
    if (cargando) {
      raiz.appendChild(el(doc, "p", "muted", "Cargando los casos de ensayo."));
    } else if (errorCarga) {
      raiz.appendChild(el(doc, "p", "aviso-neutro sim-error", TXT_ERROR_CASOS));
    } else {
      for (const zid of ZONAS_DE_ENSAYO) {
        const delaZona = casos.filter((c) => c.zona === zid);
        if (delaZona.length === 0) continue;
        const grupo = el(doc, "section", "sim-zona");
        grupo.appendChild(el(doc, "h3", "titulo-seccion", nombreZona(zid)));
        for (const c of delaZona) grupo.appendChild(tarjetaCaso(c));
        raiz.appendChild(grupo);
      }
    }
    raiz.appendChild(bloqueCargaPesada());
  }

  // ----- ensayo -----

  function abrirCaso(caso) {
    try {
      ensayo = crearEnsayo(caso);
    } catch (e) {
      ensayo = null;
      return;
    }
    casoActual = caso;
    notaRespuesta = "";
    enfocar = true;
    pintar();
  }

  function volverALista() {
    ensayo = null;
    casoActual = null;
    notaRespuesta = "";
    enfocar = true;
    pintar();
  }

  function actuar(fn) {
    fn();
    enfocar = true;
    pintar();
  }

  function responderA(r) {
    const antes = ensayo.estado();
    const d = antes.paso && antes.paso.decision;
    ensayo.responder(r);
    if (d) notaRespuesta = "En este caso la respuesta fue: " + (d.respuesta_del_caso === "si" ? "sí" : "no") + ".";
    enfocar = true;
    pintar();
  }

  function cabeceraPaso(est) {
    const cab = el(doc, "div", "sim-paso-cabecera");
    const titulo = el(doc, "h3", "titulo-seccion sim-titulo-foco", "Paso " + (est.indice + 1) + " de " + est.total);
    titulo.tabIndex = -1;
    cab.appendChild(titulo);
    if (est.paso && est.paso.nombre) cab.appendChild(el(doc, "p", "sim-paso-nombre", t(est.paso.nombre)));
    return cab;
  }

  function contenidoPaso(est) {
    const cont = el(doc, "div", "sim-paso");
    cont.appendChild(bloqueTexto("Qué se hace", est.paso.hace));
    cont.appendChild(bloqueTexto("Qué se dice (ejemplo)", est.paso.dice));
    if (casoActual.formato === "sesion_profunda") {
      cont.appendChild(el(doc, "p", "nota sim-tiempos", TXT_TIEMPOS));
    }
    return cont;
  }

  function lineaRespuesta() {
    return notaRespuesta ? el(doc, "p", "nota sim-respuesta", notaRespuesta) : null;
  }

  function tarjetaRegistro(coleccion, registro) {
    const tarjeta = el(doc, "div", "tarjeta sim-registro");
    const dia = textoDia(registro.dia);
    if (dia) tarjeta.appendChild(el(doc, "p", "muted sim-registro-dia", "Día: " + dia));
    for (const clave of Object.keys(registro)) {
      if (CAMPOS_OCULTOS.indexOf(clave) !== -1) continue;
      const valor = registro[clave];
      if (valor === "" || valor === null || valor === undefined) continue;
      if (Array.isArray(valor) && valor.length === 0) continue;
      const linea = el(doc, "p", "linea sim-campo");
      const etiqueta = ETIQUETAS_CAMPO[clave] || humanizar(clave);
      linea.appendChild(el(doc, "strong", "sim-campo-nombre", etiqueta + ": "));
      linea.appendChild(el(doc, "span", "sim-campo-valor", t(textoValor(valor))));
      if (CAMPOS_DE_PULSO.indexOf(clave) !== -1) {
        linea.appendChild(el(doc, "span", "sim-ejemplo", " Ejemplo"));
      }
      tarjeta.appendChild(linea);
    }
    return tarjeta;
  }

  function vistaRegistro(raiz) {
    const sec = el(doc, "section", "sim-registros");
    const titulo = el(doc, "h3", "titulo-seccion sim-titulo-foco", "Registro de ejemplo");
    titulo.tabIndex = -1;
    sec.appendChild(titulo);
    sec.appendChild(el(doc, "p", "nota", "Solo lectura. Estos registros no se guardan ni se copian al diario."));
    const regs = casoActual.registros || {};
    let hay = false;
    for (const par of COLECCIONES) {
      const lista = regs[par[0]];
      if (!Array.isArray(lista) || lista.length === 0) continue;
      hay = true;
      const grupo = el(doc, "div", "sim-registro-grupo");
      grupo.appendChild(el(doc, "h4", "sim-subtitulo", par[1]));
      for (const r of lista) grupo.appendChild(tarjetaRegistro(par[0], r || {}));
      sec.appendChild(grupo);
    }
    if (!hay) sec.appendChild(el(doc, "p", "muted", "Este caso no trae registros de ejemplo."));
    raiz.appendChild(sec);
  }

  function vistaFin(raiz) {
    const sec = el(doc, "section", "sim-fin");
    const titulo = el(doc, "h3", "titulo-seccion sim-titulo-foco", "Fin del ensayo");
    titulo.tabIndex = -1;
    sec.appendChild(titulo);
    if (casoActual.cierre) sec.appendChild(bloqueTexto("Cierre del caso", casoActual.cierre));

    const queMuestra = Array.isArray(casoActual.que_muestra) ? casoActual.que_muestra : [];
    if (queMuestra.length > 0) {
      const b = el(doc, "div", "sim-bloque");
      b.appendChild(el(doc, "h4", "sim-subtitulo", "Qué muestra"));
      const ul = el(doc, "ul", "sim-lista");
      for (const m of queMuestra) ul.appendChild(el(doc, "li", "", t(m)));
      b.appendChild(ul);
      sec.appendChild(b);
    }

    const fuentes = Array.isArray(casoActual.fuentes) ? casoActual.fuentes : [];
    if (fuentes.length > 0) {
      const b = el(doc, "div", "sim-bloque");
      b.appendChild(el(doc, "h4", "sim-subtitulo", "Fuentes"));
      const ul = el(doc, "ul", "sim-lista sim-fuentes");
      for (const f of fuentes) {
        const li = el(doc, "li", "sim-fuente");
        li.appendChild(el(doc, "span", "sim-fuente-afirmacion", t(f.afirmacion) + " "));
        li.appendChild(el(doc, "span", "muted sim-fuente-cita", t(textoFuente(f))));
        ul.appendChild(li);
      }
      b.appendChild(ul);
      sec.appendChild(b);
    }

    const fila = el(doc, "div", "fila sim-acciones");
    fila.appendChild(boton(doc, "Repetir el ensayo", "btn", () => actuar(() => { notaRespuesta = ""; ensayo.reiniciar(); })));
    fila.appendChild(boton(doc, "Volver a la lista", "btn ghost", volverALista));
    sec.appendChild(fila);
    raiz.appendChild(sec);
  }

  function vistaReal(raiz) {
    const sec = el(doc, "section", "sim-real");
    const titulo = el(doc, "h3", "titulo-seccion sim-titulo-foco", "Esto se volvió real");
    titulo.tabIndex = -1;
    sec.appendChild(titulo);
    sec.appendChild(el(doc, "p", "sim-texto", TXT_REAL_DETENIDO));
    sec.appendChild(contexto.crearMarcapasos());
    sec.appendChild(boton(doc, "Ir al diario", "btn", () => contexto.irA("diario")));
    sec.appendChild(contexto.crearPanelCargaPesada());
    sec.appendChild(el(doc, "p", "aviso-neutro sim-ayuda", t(TEXTOS.ayuda_inmediata)));
    const fila = el(doc, "div", "fila sim-acciones");
    fila.appendChild(boton(doc, "Volver a la lista", "btn ghost", volverALista));
    sec.appendChild(fila);
    raiz.appendChild(sec);
  }

  function vistaEnsayo(raiz) {
    const est = ensayo.estado();

    const encabezado = el(doc, "div", "sim-encabezado");
    encabezado.appendChild(boton(doc, "Volver a la lista", "btn ghost", volverALista));
    encabezado.appendChild(el(doc, "h2", "titulo-seccion sim-caso", t(casoActual.titulo)));
    raiz.appendChild(encabezado);
    raiz.appendChild(el(doc, "p", "nota sim-aviso", t(TXT_AVISO_ENSAYO)));

    if (est.fase === "real") {
      vistaReal(raiz);
      return;
    }

    const cuerpo = el(doc, "div", "panel sim-cuerpo");

    if (est.fase === "inicio") {
      const titulo = el(doc, "h3", "titulo-seccion sim-titulo-foco", "El caso");
      titulo.tabIndex = -1;
      cuerpo.appendChild(titulo);
      if (casoActual.caso_ficticio) cuerpo.appendChild(el(doc, "p", "sim-texto", t(casoActual.caso_ficticio)));
      cuerpo.appendChild(el(doc, "p", "nota", "Caso inventado. Las cifras son de ejemplo."));
      cuerpo.appendChild(boton(doc, "Empezar", "btn", () => actuar(() => ensayo.siguiente())));
    } else if (est.fase === "paso") {
      cuerpo.appendChild(cabeceraPaso(est));
      const r = lineaRespuesta();
      if (r) cuerpo.appendChild(r);
      cuerpo.appendChild(contenidoPaso(est));
      cuerpo.appendChild(boton(doc, "Siguiente", "btn", () => actuar(() => { notaRespuesta = ""; ensayo.siguiente(); })));
    } else if (est.fase === "decision") {
      cuerpo.appendChild(cabeceraPaso(est));
      cuerpo.appendChild(contenidoPaso(est));
      const d = est.paso.decision;
      cuerpo.appendChild(el(doc, "p", "sim-pregunta", t(d.pregunta)));
      const fila = el(doc, "div", "fila sim-respuestas");
      fila.appendChild(boton(doc, "Sí", "btn", () => responderA("si")));
      fila.appendChild(boton(doc, "No", "btn", () => responderA("no")));
      cuerpo.appendChild(fila);
    } else if (est.fase === "pausa") {
      cuerpo.appendChild(cabeceraPaso(est));
      const r = lineaRespuesta();
      if (r) cuerpo.appendChild(r);
      cuerpo.appendChild(el(doc, "p", "aviso-neutro sim-pausa", "Pausa. En este caso la sesión se detiene en este punto."));
      cuerpo.appendChild(boton(doc, "Siguiente", "btn", () => actuar(() => { notaRespuesta = ""; ensayo.siguiente(); })));
    } else if (est.fase === "detenido_carga_pesada") {
      cuerpo.appendChild(cabeceraPaso(est));
      const r = lineaRespuesta();
      if (r) cuerpo.appendChild(r);
      cuerpo.appendChild(el(doc, "p", "aviso-neutro sim-detenido", "En este caso el ensayo se detiene aquí. " + TEXTOS.carga_pesada_titulo + "."));
      cuerpo.appendChild(contexto.crearPanelCargaPesada());
      cuerpo.appendChild(boton(doc, "Siguiente", "btn", () => actuar(() => { notaRespuesta = ""; ensayo.siguiente(); })));
    } else if (est.fase === "registro") {
      vistaRegistro(cuerpo);
      cuerpo.appendChild(boton(doc, "Siguiente", "btn", () => actuar(() => ensayo.siguiente())));
    } else if (est.fase === "fin") {
      vistaFin(cuerpo);
    }

    raiz.appendChild(cuerpo);

    if (est.fase !== "fin") {
      const real = el(doc, "div", "sim-real-acceso");
      real.appendChild(boton(doc, "Esto se volvió real", "btn ghost sim-boton-real", () => actuar(() => ensayo.esReal())));
      raiz.appendChild(real);
    }
  }

  // ----- dibujo -----

  function pintar() {
    if (destruido) return;
    const raiz = el(doc, "div", "sim-raiz");
    raiz.appendChild(franja());
    if (ensayo && casoActual) vistaEnsayo(raiz);
    else vistaLista(raiz);
    contenedor.replaceChildren(raiz);
    if (enfocar) {
      enfocar = false;
      const foco = raiz.querySelector ? raiz.querySelector(".sim-titulo-foco") : null;
      if (foco && typeof foco.focus === "function") foco.focus();
    }
  }

  pintar();

  const quitarSuscripcion = typeof contexto.suscribirConfig === "function"
    ? contexto.suscribirConfig(() => pintar())
    : null;

  Promise.resolve()
    .then(() => cargarCasos())
    .then((banco) => {
      if (destruido) return;
      casos = casosDeEnsayo(banco);
      cargando = false;
      pintar();
    })
    .catch(() => {
      if (destruido) return;
      cargando = false;
      errorCarga = true;
      pintar();
    });

  return {
    destruir() {
      if (destruido) return;
      destruido = true;
      if (typeof quitarSuscripcion === "function") quitarSuscripcion();
      contenedor.replaceChildren();
    }
  };
}

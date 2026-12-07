// Pestaña «Simulador»: ensayo guiado con casos inventados y sus fuentes.
// Sin modelo de lenguaje, sin red, sin almacén. No escribe nada en el registro real.
// Todo texto entra con textContent; los nodos se crean con createElement.

import { TEXTOS, ZONAS, conPsicologo } from "./datos.js";
import { cargarCasos, casosDeEnsayo } from "./sim/banco.js";
import { detectarSenalCrisis, protocoloCrisis, TEXTO_PROTOCOLO } from "./crisis.js";
import {
  crearMaquina, cargarPersonajes, MAX_CARACTERES_ENTRADA, TIPOS
} from "./sim/interlocutor.js";
import { conFocoConservado } from "./accesible.js";

const TXT_ERROR_CASOS = "No se pudieron cargar los casos de ensayo.";
const TXT_TIEMPOS = "Los tiempos son orientativos.";
const TXT_AVISO_ENSAYO = "Es un ensayo para conocer los pasos. No es terapia y no reemplaza la sesión con {psicologo}.";
const TXT_REAL_DETENIDO = "El ensayo se detuvo. Primero regular el cuerpo, después registrar.";
const ZONAS_DE_ENSAYO = ["reactiva", "construccion", "cultivo"];

// Técnicas de los casos nuevos. El caso no trae un campo de técnica: se reconoce por el título.
export const TECNICAS = Object.freeze([
  ["autoconstelacion", "Autoconstelación"],
  ["autocoaching", "Autocoaching"],
  ["autoarbol", "Autoárbol"]
]);

function planoTecnica(texto) {
  return String(texto === undefined || texto === null ? "" : texto).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Técnica de un caso («autoconstelacion», «autocoaching», «autoarbol») o cadena vacía si es de otro tipo. */
export function tecnicaDeCaso(caso) {
  const t = planoTecnica(caso && caso.titulo);
  for (const par of TECNICAS) {
    if (t.includes(par[0])) return par[0];
  }
  return "";
}

/** Casos de una técnica; con filtro vacío devuelve todos. No cambia el orden. */
export function filtrarPorTecnica(casos, tecnica) {
  const lista = Array.isArray(casos) ? casos : [];
  if (!tecnica) return lista.slice();
  return lista.filter((c) => tecnicaDeCaso(c) === tecnica);
}

const TXT_CONVERSACION_INTRO =
  "Ensaya un pedido, una oferta o una promesa con un personaje inventado. Responde con frases de plantilla, sin modelo de lenguaje, y no guarda nada.";
const TXT_SIN_PERSONAJES = "No se pudieron cargar los personajes de ensayo.";
const TXT_AVISO_CRISIS_BORRADOR = "Este texto es un borrador y todavía lo valida tu psicólogo. El texto de arriba es fijo: no lo genera ningún modelo.";
const NOMBRES_TIPO = { pedido: "Pedido", oferta: "Oferta", promesa: "Promesa" };
const TXT_SIN_CASOS_TECNICA = "No hay casos de esa técnica.";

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
  let filtroTecnica = "";
  const zonasAbiertas = new Set();
  let personajes = null;
  let errorPersonajes = false;
  let conv = null;
  let tipoElegido = "pedido";
  let personajeElegido = "";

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

  // ----- protocolo de crisis (texto fijo de crisis.js) -----

  function contactoAyuda() {
    const cfg = contexto.obtenerConfig();
    return cfg && typeof cfg.contacto_ayuda === "string" ? cfg.contacto_ayuda : "";
  }

  function bloqueCrisis(proto, conMarcapasos) {
    const T = TEXTO_PROTOCOLO;
    const b = el(doc, "section", "sim-crisis");
    if (typeof b.setAttribute === "function") b.setAttribute("role", "alert");
    const titulo = el(doc, "h3", "titulo-seccion sim-titulo-foco", proto.titulo);
    titulo.tabIndex = -1;
    b.appendChild(titulo);
    b.appendChild(el(doc, "p", "sim-texto", T.aviso_ensayo));
    const ol = el(doc, "ol", "sim-lista sim-crisis-pasos");
    for (const paso of proto.pasos) {
      const li = el(doc, "li", "");
      li.appendChild(el(doc, "strong", "", paso.titulo + ". "));
      li.appendChild(el(doc, "span", "", paso.texto));
      ol.appendChild(li);
    }
    b.appendChild(ol);
    if (conMarcapasos && typeof contexto.crearMarcapasos === "function") b.appendChild(contexto.crearMarcapasos());
    for (const linea of proto.extra) b.appendChild(el(doc, "p", "sim-texto", linea));
    b.appendChild(el(doc, "p", "sim-texto sim-crisis-peligro", T.peligro_ahora));
    b.appendChild(el(doc, "p", "nota", T.no_urgencias));
    b.appendChild(el(doc, "p", "nota", T.vuelta));
    b.appendChild(el(doc, "p", "nota sim-crisis-borrador", TXT_AVISO_CRISIS_BORRADOR));
    return b;
  }

  // ----- ensayo de conversación (interlocutor de plantillas) -----

  function entrarEnCrisis(categorias) {
    if (conv && conv.maquina) {
      try { conv.maquina.esReal(); } catch (e) { /* la máquina ya estaba detenida */ }
    }
    if (conv) {
      conv.mensajes = [];
      conv.resumen = null;
      conv.borrador = "";
      conv.crisis = protocoloCrisis({ categorias: Array.isArray(categorias) ? categorias : [], contacto_ayuda: contactoAyuda() });
    }
    enfocar = true;
    pintar();
  }

  function recibir(res, texto) {
    if (!res || typeof res !== "object") return;
    if (res.estado === "crisis") {
      entrarEnCrisis(detectarSenalCrisis(texto || "").categorias);
      return;
    }
    const nuevos = Array.isArray(res.mensajes) ? res.mensajes : [];
    if (res.detenido) {
      conv.mensajes = nuevos.slice();
      conv.borrador = "";
    } else {
      if (texto && !res.desviado && !res.error) conv.mensajes.push({ rol: "persona", texto });
      for (const m of nuevos) conv.mensajes.push(m);
      conv.borrador = res.desviado || res.error ? (texto || "") : "";
    }
    if (conv.maquina.estado() === "fin") conv.resumen = conv.maquina.resumen();
    enfocar = true;
    pintar();
  }

  function enviarTexto(texto) {
    if (!conv || !conv.maquina) return;
    const t = typeof texto === "string" ? texto : "";
    if (t.trim() === "") return;
    // La detección corre primero, antes de que el texto llegue al personaje.
    const det = detectarSenalCrisis(t);
    if (det.crisis) { entrarEnCrisis(det.categorias); return; }
    const est = conv.maquina.estado();
    if (est === "nivel") recibir(conv.maquina.responderNivel(t), t);
    else if (est === "turno") recibir(conv.maquina.decir(t), t);
  }

  function empezarConversacion() {
    const datos = personajes;
    if (!datos || !Array.isArray(datos.personajes) || datos.personajes.length === 0) return;
    const ficha = datos.personajes.find((p) => p.id === personajeElegido) || datos.personajes[0];
    const tipo = TIPOS.indexOf(tipoElegido) !== -1 ? tipoElegido : TIPOS[0];
    let maquina;
    try {
      maquina = crearMaquina(ficha, { tipo, semilla: Math.floor(Math.random() * 1000000) + 1, contacto: contactoAyuda() });
    } catch (e) {
      return;
    }
    conv = { maquina, ficha, tipo, mensajes: [], crisis: null, resumen: null, borrador: "" };
    const res = maquina.comenzar();
    conv.mensajes = Array.isArray(res.mensajes) ? res.mensajes.slice() : [];
    enfocar = true;
    pintar();
  }

  function cerrarConversacion() {
    conv = null;
    enfocar = true;
    pintar();
  }

  function campoConversacion(rotulo, control) {
    const l = el(doc, "label", "sim-campo-conv", rotulo);
    l.appendChild(control);
    return l;
  }

  function entradaTexto(valor, maximo) {
    const i = el(doc, "input", "sim-entrada");
    i.type = "text";
    i.maxLength = maximo;
    i.value = valor || "";
    return i;
  }

  function lineaMensaje(m) {
    const clase = m.rol === "persona" ? "sim-msg sim-msg-persona" : m.rol === "personaje" ? "sim-msg sim-msg-personaje" : "sim-msg sim-msg-sistema";
    const fila = el(doc, "p", clase);
    if (m.rol === "persona") fila.appendChild(el(doc, "strong", "sim-msg-quien", "Tú: "));
    else if (m.rol === "personaje") fila.appendChild(el(doc, "strong", "sim-msg-quien", (conv && conv.ficha ? conv.ficha.nombre : "Personaje") + ": "));
    fila.appendChild(el(doc, "span", "sim-msg-texto", m.texto));
    return fila;
  }

  function formularioEleccion(sec) {
    if (errorPersonajes) {
      sec.appendChild(el(doc, "p", "aviso-neutro sim-error", TXT_SIN_PERSONAJES));
      return;
    }
    if (!personajes) {
      sec.appendChild(el(doc, "p", "muted", "Cargando los personajes de ensayo."));
      return;
    }
    const lista = personajes.personajes;
    if (!personajeElegido) personajeElegido = lista[0].id;
    const tipo = el(doc, "select", "sim-selector");
    for (const id of TIPOS) {
      const o = el(doc, "option", "", NOMBRES_TIPO[id] || id);
      o.value = id;
      tipo.appendChild(o);
    }
    tipo.value = tipoElegido;
    tipo.addEventListener("change", () => { tipoElegido = tipo.value; });
    const quien = el(doc, "select", "sim-selector");
    for (const p of lista) {
      const o = el(doc, "option", "", p.nombre);
      o.value = p.id;
      quien.appendChild(o);
    }
    quien.value = personajeElegido;
    quien.addEventListener("change", () => { personajeElegido = quien.value; });
    const fila = el(doc, "div", "fila sim-filtros");
    fila.appendChild(campoConversacion("Qué vas a ensayar", tipo));
    fila.appendChild(campoConversacion("Con quién", quien));
    sec.appendChild(fila);
    sec.appendChild(boton(doc, "Empezar la conversación", "btn", empezarConversacion));
  }

  function formularioCierre(sec) {
    const quien = entradaTexto("", 120);
    const que = entradaTexto("", 200);
    const cuando = entradaTexto("", 120);
    const acepto = el(doc, "input", "");
    acepto.type = "checkbox";
    const etiquetaAcepto = el(doc, "label", "casilla");
    etiquetaAcepto.appendChild(acepto);
    etiquetaAcepto.appendChild(el(doc, "span", "", "Acepto que puede decir que no"));
    sec.appendChild(campoConversacion("Con quién", quien));
    sec.appendChild(campoConversacion("Qué", que));
    sec.appendChild(campoConversacion("Cuándo", cuando));
    sec.appendChild(etiquetaAcepto);
    const fila = el(doc, "div", "fila sim-acciones");
    fila.appendChild(boton(doc, "Cerrar el ensayo", "btn", () => {
      const texto = [quien.value, que.value, cuando.value].join(". ");
      const det = detectarSenalCrisis(texto);
      if (det.crisis) { entrarEnCrisis(det.categorias); return; }
      recibir(conv.maquina.cerrar({ con_quien: quien.value, que: que.value, cuando: cuando.value, acepto_no: acepto.checked === true }), "");
    }));
    fila.appendChild(boton(doc, "Ninguna por ahora", "btn ghost", () => recibir(conv.maquina.cerrar({ ninguna_por_ahora: true }), "")));
    sec.appendChild(fila);
  }

  function conversacionActiva(sec) {
    const est = conv.maquina.estado();
    const info = conv.maquina.info();
    if (conv.crisis) {
      sec.appendChild(bloqueCrisis(conv.crisis, true));
      sec.appendChild(boton(doc, "Salir del ensayo", "btn ghost", cerrarConversacion));
      return;
    }
    const hilo = el(doc, "div", "sim-hilo");
    for (const m of conv.mensajes) hilo.appendChild(lineaMensaje(m));
    sec.appendChild(hilo);

    if (est === "nivel" || est === "turno") {
      const area = el(doc, "textarea", "sim-entrada");
      area.rows = 3;
      area.maxLength = MAX_CARACTERES_ENTRADA;
      area.value = conv.borrador || "";
      sec.appendChild(campoConversacion(est === "nivel" ? "Nivel del mapa" : "Tu " + conv.tipo, area));
      if (est === "turno") sec.appendChild(el(doc, "p", "muted sim-turnos", "Turnos que quedan: " + info.restantes + "."));
      const fila = el(doc, "div", "fila sim-acciones");
      fila.appendChild(boton(doc, "Enviar", "btn", () => enviarTexto(area.value)));
      if (est === "turno") fila.appendChild(boton(doc, "Terminar el ensayo", "btn ghost", () => recibir(conv.maquina.terminar(), "")));
      sec.appendChild(fila);
    } else if (est === "cierre") {
      formularioCierre(sec);
    } else if (est === "fin") {
      if (conv.resumen && Array.isArray(conv.resumen.lineas)) {
        const caja = el(doc, "div", "sim-bloque sim-resumen");
        caja.appendChild(el(doc, "h4", "sim-subtitulo", conv.resumen.titulo));
        const ul = el(doc, "ul", "sim-lista");
        for (const linea of conv.resumen.lineas) ul.appendChild(el(doc, "li", "", linea));
        caja.appendChild(ul);
        sec.appendChild(caja);
      }
      sec.appendChild(boton(doc, "Nueva conversación", "btn", cerrarConversacion));
    }
    if (est !== "fin") {
      const real = el(doc, "div", "sim-real-acceso");
      real.appendChild(boton(doc, "Esto se volvió real", "btn ghost sim-boton-real", () => entrarEnCrisis([])));
      sec.appendChild(real);
    }
  }

  function seccionConversacion() {
    const sec = el(doc, "section", "sim-conversacion");
    const titulo = el(doc, "h3", "titulo-seccion" + (conv && !conv.crisis ? " sim-titulo-foco" : ""), "Ensayar una conversación");
    if (conv && !conv.crisis) titulo.tabIndex = -1;
    sec.appendChild(titulo);
    sec.appendChild(el(doc, "p", "nota", TXT_CONVERSACION_INTRO));
    if (!conv) formularioEleccion(sec);
    else conversacionActiva(sec);
    return sec;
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

  function filtroDeTecnica() {
    const sel = el(doc, "select", "sim-selector");
    const todas = el(doc, "option", "", "Todas las técnicas");
    todas.value = "";
    sel.appendChild(todas);
    for (const par of TECNICAS) {
      const o = el(doc, "option", "", par[1]);
      o.value = par[0];
      sel.appendChild(o);
    }
    sel.value = filtroTecnica;
    sel.addEventListener("change", () => {
      filtroTecnica = sel.value;
      pintar();
    });
    const etiqueta = el(doc, "label", "sim-campo-conv", "Técnica");
    etiqueta.appendChild(sel);
    const fila = el(doc, "div", "fila sim-filtros");
    fila.appendChild(etiqueta);
    return fila;
  }

  function vistaLista(raiz) {
    raiz.appendChild(el(doc, "p", "nota sim-aviso", t(TXT_AVISO_ENSAYO)));
    if (cargando) {
      raiz.appendChild(el(doc, "p", "muted", "Cargando los casos de ensayo."));
    } else if (errorCarga) {
      raiz.appendChild(el(doc, "p", "aviso-neutro sim-error", TXT_ERROR_CASOS));
    } else {
      raiz.appendChild(filtroDeTecnica());
      const visibles = filtrarPorTecnica(casos, filtroTecnica);
      if (visibles.length === 0) raiz.appendChild(el(doc, "p", "muted sim-vacio", TXT_SIN_CASOS_TECNICA));
      for (const zid of ZONAS_DE_ENSAYO) {
        const delaZona = visibles.filter((c) => c.zona === zid);
        if (delaZona.length === 0) continue;
        // Sección plegable por zona (details nativo). Abierta solo si la persona la abrió o si hay un filtro activo.
        const grupo = el(doc, "details", "sim-zona");
        grupo.open = zonasAbiertas.has(zid) || filtroTecnica !== "";
        grupo.addEventListener("toggle", () => {
          if (grupo.open) zonasAbiertas.add(zid);
          else zonasAbiertas.delete(zid);
        });
        const resumen = el(doc, "summary");
        resumen.appendChild(el(doc, "h3", "sim-zona-nombre", nombreZona(zid)));
        grupo.appendChild(resumen);
        const cuerpoZona = el(doc, "div", "sim-zona-cuerpo");
        for (const c of delaZona) cuerpoZona.appendChild(tarjetaCaso(c));
        grupo.appendChild(cuerpoZona);
        raiz.appendChild(grupo);
      }
    }
    raiz.appendChild(seccionConversacion());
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
    sec.appendChild(bloqueCrisis(protocoloCrisis({ categorias: [], contacto_ayuda: contactoAyuda() }), false));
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
    if (enfocar) {
      contenedor.replaceChildren(raiz);
      enfocar = false;
      const foco = raiz.querySelector ? raiz.querySelector(".sim-titulo-foco") : null;
      if (foco && typeof foco.focus === "function") foco.focus();
    } else {
      // Un repintado sin cambio de paso (filtro, llegada de datos) devuelve el foco al mismo control.
      conFocoConservado(contenedor, () => contenedor.replaceChildren(raiz));
    }
  }

  pintar();

  const quitarSuscripcion = typeof contexto.suscribirConfig === "function"
    ? contexto.suscribirConfig(() => pintar())
    : null;

  Promise.resolve()
    .then(() => cargarPersonajes())
    .then((datos) => {
      if (destruido) return;
      personajes = datos;
      pintar();
    })
    .catch(() => {
      if (destruido) return;
      errorPersonajes = true;
      pintar();
    });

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

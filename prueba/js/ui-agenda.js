// ui-agenda.js · Pantallas «Agenda» y «Sesión» (propietario: UI-AGENDA).
// Todo texto entra con textContent y los nodos se crean con createElement. Sin red, sin analítica.
// Las vistas reciben todo por el contexto (ContextoProceso): no importan storage.js ni escriben directo en el almacén.
// Todo cambio pasa por contexto.escritor.guardar(coleccion, registro, accion).
// Estas pantallas no ordenan por importancia, no resumen, no interpretan y no proponen qué hablar.

import { TEXTOS, conPsicologo } from "./datos.js";
import { hoy, nuevoId, normalizarConfig } from "./logica.js";
import {
  transicionCita, paraLlevar, textoParaLlevar,
  validarCita, validarSesionPsicologo, validarConclusion,
} from "./proceso.js";
import { validarTarea, validarRecomendacion } from "./plan.js";
import { revisarTextoLibre } from "./ui-crisis.js";
import { conFocoConservado } from "./accesible.js";
import {
  eventoICS, calendarioICS, nombreArchivoICS, proximas, pendientesAgenda,
} from "./agenda.js";

// ---------------------------------------------------------------------------
// Textos

export const TEXTO_ICS_LOCAL =
  "El archivo de calendario se guarda en este aparato. Ábrelo con tu aplicación de calendario.";
export const TEXTO_ICS_CUENTA =
  "Si tu calendario está conectado a una cuenta, esa cuenta verá el título y la hora. Por eso el título es solo «{titulo}».";
export const TEXTO_ICS_SIN_LUGAR = "El archivo no lleva lugar ni enlace. Se pueden incluir desde Ajustes.";
export const TEXTO_ICS_CON_LUGAR = "El archivo incluye lugar y enlace porque está encendido en Ajustes.";
export const TEXTO_RECORDATORIOS =
  "Los avisos de la aplicación suenan solo con ella abierta o en segundo plano. El aviso confiable es la alarma del archivo de calendario. Al abrir, Hoy muestra lo que quedó pendiente.";
export const TEXTO_ENLACE = "La aplicación no abre enlaces. Cópialo y ábrelo tú.";
export const TEXTO_NO_URGENCIAS =
  "Esta pantalla y el paquete no son un canal de urgencias.";
export const TEXTO_SESION_ROL =
  "Esta pantalla es de la persona. En el modo del psicólogo la sesión se escribe en su propia vista.";
export const TEXTO_VACIO_AGENDA = "Aún no hay citas.";
export const TEXTO_CONFLICTO =
  "Hay dos versiones de esta sesión: la que escribiste y la de {psicologo}. Elige cuál queda vigente. La otra se guarda aparte, en Ajustes, y no se pierde.";

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
const ROTULO_TIPO = {
  sesion: "Sesión",
  seguimiento: "Seguimiento",
  aplicacion_test: "Aplicación de un test",
  revision_fase: "Revisión de fase",
  otra: "Otra",
};
const ROTULO_MODALIDAD = { presencial: "Presencial", virtual: "Virtual", telefonica: "Telefónica" };
const ROTULO_ESTADO = {
  propuesta: "Propuesta, falta confirmar",
  confirmada: "Confirmada",
  realizada: "Realizada",
  reprogramada: "Reprogramada",
  cancelada: "Cancelada",
  no_asistida: "No asistida",
};
const TIPOS_ROTULOS = Object.keys(ROTULO_TIPO).map((k) => [k, ROTULO_TIPO[k]]);
const MODALIDADES_ROTULOS = Object.keys(ROTULO_MODALIDAD).map((k) => [k, ROTULO_MODALIDAD[k]]);
const ROTULO_RESPONSABLE = { persona: "Yo", psicologo: "{psicologo}", ambos: "Los dos" };
const ESTADO_TAREA_PALABRAS = {
  propuesta: "propuesta", aceptada: "aceptada", en_curso: "en curso", entregada: "entregada",
  vista_por_psicologo: "vista por {psicologo}", cerrada: "cerrada", pospuesta: "pospuesta", descartada: "descartada",
};

const MAX_CONCLUSIONES = 20;
const MAX_RECOMENDACIONES = 20;
const MAX_ACUERDOS = 30;
const DIAS_PROXIMOS = 60;

// ---------------------------------------------------------------------------
// Foco compartido entre las dos pantallas («Preparar la sesión» desde la agenda)

let citaEnFoco = "";
let modoEnFoco = "";
const oyentesFoco = new Set();

/** Deja marcada una cita para la pantalla Sesión. `modo` es «antes» o «despues». */
export function enfocarCita(id, modo) {
  citaEnFoco = typeof id === "string" ? id : "";
  modoEnFoco = modo === "despues" ? "despues" : modo === "antes" ? "antes" : "";
  for (const cb of Array.from(oyentesFoco)) {
    try { cb(); } catch (_) { /* un oyente roto no frena a los demás */ }
  }
}

// ---------------------------------------------------------------------------
// Ayudas de DOM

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

// Mensaje de resultado: el error lleva role alert y se puede enfocar; el aviso de estado lleva role status.
function nodoMensaje(doc, texto, urgente) {
  const m = el(doc, "p", "nota hint pro-mensaje", texto);
  m.setAttribute("role", urgente ? "alert" : "status");
  if (urgente) m.setAttribute("tabindex", "-1");
  return m;
}

function llevarFoco(nodo) {
  if (nodo && typeof nodo.focus === "function") nodo.focus();
}

// Vacío con el patrón de tres partes: qué muestra la pantalla, qué hace que aparezca algo y, si la persona puede, el botón (lo pone quien llama).
function pintarVacio(doc, padre, texto, aparece) {
  const caja = el(doc, "div", "pro-vacio");
  caja.appendChild(el(doc, "p", "muted", texto));
  if (aparece) caja.appendChild(el(doc, "p", "nota", aparece));
  padre.appendChild(caja);
  return caja;
}

function boton(doc, texto, clase, alClick) {
  const b = el(doc, "button", clase, texto);
  b.type = "button";
  if (alClick) b.addEventListener("click", alClick);
  return b;
}

function campo(doc, rotulo, control) {
  const l = el(doc, "label", "pro-campo");
  agregar(l, el(doc, "span", "pro-rotulo", rotulo), control);
  return l;
}

function entrada(doc, tipo, valor, alCambiar, maximo) {
  const i = el(doc, "input", "pro-entrada");
  i.type = tipo;
  i.value = valor === undefined || valor === null ? "" : String(valor);
  if (maximo) i.maxLength = maximo;
  i.addEventListener("input", () => alCambiar(i.value));
  i.addEventListener("change", () => alCambiar(i.value));
  return i;
}

function areaTexto(doc, valor, alCambiar, maximo) {
  const a = el(doc, "textarea", "pro-area");
  a.value = valor === undefined || valor === null ? "" : String(valor);
  if (maximo) a.maxLength = maximo;
  a.addEventListener("input", () => alCambiar(a.value));
  a.addEventListener("change", () => alCambiar(a.value));
  return a;
}

function selector(doc, opciones, valor, alCambiar) {
  const s = el(doc, "select", "pro-selector");
  for (const [v, rotulo] of opciones) {
    const o = el(doc, "option", "", rotulo);
    o.value = v;
    s.appendChild(o);
  }
  s.value = valor;
  s.addEventListener("change", () => alCambiar(s.value));
  return s;
}

function casilla(doc, rotulo, marcada, alCambiar) {
  const l = el(doc, "label", "pro-casilla");
  const c = el(doc, "input", "");
  c.type = "checkbox";
  c.checked = !!marcada;
  c.addEventListener("change", () => alCambiar(!!c.checked));
  agregar(l, c, el(doc, "span", "", rotulo));
  return l;
}

/** Botón de dos toques: el primero lo arma, el segundo ejecuta. Se desarma solo. */
function botonDosToques(doc, rotulo, rotuloArmado, accion) {
  const b = boton(doc, rotulo, "pro-boton-suave", null);
  let armado = false;
  let reloj = null;
  const ventana = doc.defaultView || globalThis;
  b.addEventListener("click", () => {
    if (!armado) {
      armado = true;
      b.textContent = rotuloArmado;
      reloj = ventana.setTimeout(() => { armado = false; b.textContent = rotulo; }, 4000);
      if (reloj && typeof reloj.unref === "function") reloj.unref();
      return undefined;
    }
    if (reloj !== null) ventana.clearTimeout(reloj);
    armado = false;
    b.textContent = rotulo;
    return accion();
  });
  return b;
}

// ---------------------------------------------------------------------------
// Fechas y textos

const dos = (n) => String(n).padStart(2, "0");

function fechaLarga(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof iso === "string" ? iso : "");
  if (!m) return "sin fecha";
  const a = +m[1];
  const mes = +m[2];
  const d = +m[3];
  if (mes < 1 || mes > 12) return "sin fecha";
  const dia = new Date(Date.UTC(a, mes - 1, d)).getUTCDay();
  return DIAS[dia] + " " + d + " de " + MESES[mes - 1] + " de " + a;
}

function nombreMes(clave) {
  const m = /^(\d{4})-(\d{2})$/.exec(clave);
  return m && +m[2] >= 1 && +m[2] <= 12 ? MESES[+m[2] - 1] + " de " + m[1] : "sin fecha";
}

function claveCita(c) { return String(c.fecha || "") + " " + String(c.hora || "00:00"); }
const comparar = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function inicioCita(c) {
  const f = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(c.fecha || ""));
  const h = /^(\d{2}):(\d{2})$/.exec(String(c.hora || ""));
  if (!f || !h) return null;
  return new Date(+f[1], +f[2] - 1, +f[3], +h[1], +h[2]);
}

function primeraLinea(texto, max) {
  const t = String(texto || "").split(/\r?\n/)[0].trim();
  return t.slice(0, max).trimEnd();
}

class ErrorGuardar extends Error {
  constructor(errores) {
    super("GUARDADO_RECHAZADO");
    this.errores = Array.isArray(errores) ? errores : [];
  }
}

function textoError(err) {
  if (err instanceof ErrorGuardar) {
    return err.errores.length ? "No se guardó: " + err.errores[0] : "No se guardó. Revisa los datos.";
  }
  return "No se pudo completar la acción. Intenta de nuevo.";
}

// ---------------------------------------------------------------------------
// Entorno común a las dos pantallas

function crearEntorno(contenedor, contexto) {
  const doc = contenedor.ownerDocument;

  const proceso = () => {
    const p = typeof contexto.proceso === "function" ? contexto.proceso() : null;
    return p && typeof p === "object" ? p : {};
  };
  const lista = (clave) => {
    const l = proceso()[clave];
    return Array.isArray(l) ? l.filter((x) => x && typeof x === "object") : [];
  };
  const datos = () => {
    const d = typeof contexto.datos === "function" ? contexto.datos() : null;
    return d && typeof d === "object" ? d : {};
  };
  const config = () => normalizarConfig(typeof contexto.obtenerConfig === "function" ? contexto.obtenerConfig() : {});
  const ahora = () => {
    const a = typeof contexto.ahora === "function" ? contexto.ahora() : new Date();
    return a instanceof Date && !Number.isNaN(a.getTime()) ? a : new Date();
  };
  const t = (texto) => conPsicologo(texto === undefined || texto === null ? "" : String(texto), config().psicologo);

  async function guardar(coleccion, registro, accion) {
    const r = await contexto.escritor.guardar(coleccion, registro, accion);
    if (!r || r.ok !== true) throw new ErrorGuardar(r && r.errores);
    return r.registro || registro;
  }

  function descargar(nombre, contenido, tipo) {
    if (typeof contexto.descargar !== "function") throw new Error("SIN_DESCARGA");
    contexto.descargar(nombre, new Blob([contenido], { type: tipo }));
  }

  async function copiar(texto) {
    if (typeof contexto.copiar === "function") { await contexto.copiar(texto); return true; }
    const nav = doc.defaultView && doc.defaultView.navigator;
    if (nav && nav.clipboard && typeof nav.clipboard.writeText === "function") {
      await nav.clipboard.writeText(texto);
      return true;
    }
    return false;
  }

  return { doc, proceso, lista, datos, config, ahora, t, guardar, descargar, copiar };
}

// ---------------------------------------------------------------------------
// AGENDA
// ---------------------------------------------------------------------------

function valoresNuevaCita(ahoraDate) {
  return {
    fecha: hoy(ahoraDate), hora: "", duracion: "50", tipo: "sesion", modalidad: "presencial",
    lugar: "", enlace: "", recordatorio: "", nota: "",
  };
}

export function montarAgenda(contenedor, contexto) {
  const E = crearEntorno(contenedor, contexto);
  const { doc, t } = E;
  let destruido = false;
  let mensaje = "";
  let mensajeError = false;
  let nodoError = null;
  let formulario = null; // { modo: "nueva" | "reprogramar", base, v }

  function ejecutar(fn) {
    mensaje = "";
    mensajeError = false;
    return Promise.resolve()
      .then(fn)
      .then(() => {}, (err) => { mensaje = textoError(err); mensajeError = true; })
      .then(() => {
        if (destruido) return;
        pintar();
        if (mensajeError) llevarFoco(nodoError);
      });
  }

  // ----- acciones sobre citas -----

  async function confirmar(c) {
    if (!transicionCita(c.estado, "confirmada")) throw new ErrorGuardar(["La cita no se puede confirmar."]);
    await E.guardar("cita", { ...c, estado: "confirmada" }, "confirmar_cita");
    mensaje = "Cita confirmada.";
  }

  async function cancelar(c) {
    if (!transicionCita(c.estado, "cancelada")) throw new ErrorGuardar(["La cita no se puede cancelar."]);
    const eraConfirmada = c.estado === "confirmada";
    const secuencia = String((+c.ics_secuencia || 0) + (eraConfirmada ? 1 : 0));
    await E.guardar("cita", { ...c, estado: "cancelada", ics_secuencia: secuencia }, "cancelar_cita");
    mensaje = eraConfirmada
      ? "Cita cancelada. Para quitarla del calendario del aparato, usa «Actualizar en el calendario del aparato»."
      : "Cita cancelada.";
  }

  async function marcarNoAsistida(c) {
    if (!transicionCita(c.estado, "no_asistida")) throw new ErrorGuardar(["La cita no se puede marcar así."]);
    await E.guardar("cita", { ...c, estado: "no_asistida" }, "marcar_cita");
    mensaje = "Cita marcada como no asistida.";
  }

  async function reprogramar(c, v) {
    if (!transicionCita(c.estado, "reprogramada")) throw new ErrorGuardar(["La cita no se puede reprogramar."]);
    const creado = E.ahora().toISOString();
    const nueva = {
      ...c,
      id: nuevoId("ci_"),
      creado,
      modificado: creado,
      version: 1,
      autor: "persona",
      fecha: v.fecha,
      hora: v.hora,
      estado: "propuesta",
      reemplaza_a: c.id,
      preparacion_generada: "",
      ics_secuencia: "0",
      sesion_id: "",
    };
    const prueba = validarCita(nueva);
    if (!prueba.ok) throw new ErrorGuardar(prueba.errores);
    await E.guardar("cita", nueva, "reprogramar_cita");
    await E.guardar("cita", { ...c, estado: "reprogramada", ics_secuencia: String((+c.ics_secuencia || 0) + 1) }, "reprogramar_cita");
    mensaje = "Cita reprogramada. La nueva queda propuesta: confírmala cuando esté acordada.";
  }

  async function crearCita(v) {
    const creado = E.ahora().toISOString();
    const registro = {
      id: nuevoId("ci_"),
      creado,
      autor: "persona",
      plan_id: "",
      fase_id: "",
      fecha: v.fecha,
      hora: v.hora,
      duracion_min: v.duracion,
      tipo: v.tipo,
      modalidad: v.modalidad,
      lugar: v.lugar,
      enlace: v.enlace,
      estado: "propuesta",
      reemplaza_a: "",
      preparacion: "",
      preparacion_generada: "",
      recordatorio_min: v.recordatorio,
      ics_secuencia: "0",
      sesion_id: "",
      nota: v.nota,
    };
    const prueba = validarCita(registro);
    if (!prueba.ok) throw new ErrorGuardar(prueba.errores);
    revisarTextoLibre(contexto, doc, "agenda", v.nota, v.lugar);
    await E.guardar("cita", registro, "crear_cita");
    mensaje = "Cita creada. Falta confirmarla.";
  }

  async function exportarCita(c) {
    const cfg = E.config();
    const ahora = E.ahora();
    const desfase = ahora.getTimezoneOffset();
    const previa = c.reemplaza_a ? E.lista("cita").find((x) => x.id === c.reemplaza_a && x.estado === "reprogramada") : null;
    const contenido = previa ? calendarioICS([previa, c], cfg, ahora, desfase) : eventoICS(c, cfg, ahora, desfase);
    E.descargar(nombreArchivoICS(c), contenido, "text/calendar;charset=utf-8");
    await E.guardar("cita", { ...c }, "exportar_ics");
    mensaje = "Archivo de calendario guardado en este aparato. Ábrelo con tu aplicación de calendario.";
  }

  async function exportarProximas() {
    const cfg = E.config();
    const ahora = E.ahora();
    const ahoraMs = ahora.getTime();
    const citas = E.lista("cita")
      .filter((c) => c.estado === "confirmada" && inicioCita(c) && inicioCita(c).getTime() >= ahoraMs)
      .sort((a, b) => comparar(claveCita(a), claveCita(b)));
    if (!citas.length) throw new ErrorGuardar(["No hay citas confirmadas por venir."]);
    E.descargar("citas_proximas_" + hoy(ahora) + ".ics", calendarioICS(citas, cfg, ahora, ahora.getTimezoneOffset()), "text/calendar;charset=utf-8");
    for (const c of citas) await E.guardar("cita", { ...c }, "exportar_ics");
    mensaje = "Archivo con " + citas.length + (citas.length === 1 ? " cita guardado" : " citas guardado") + " en este aparato.";
  }

  async function copiarEnlace(c) {
    const ok = await E.copiar(String(c.enlace || ""));
    mensaje = ok ? "Enlace copiado." : "No se pudo copiar. Selecciona el enlace y cópialo a mano.";
    mensajeError = !ok;
  }

  function irASesion(c, modo) {
    enfocarCita(c.id, modo);
    if (typeof contexto.irA === "function") contexto.irA("proceso/sesion");
  }

  // ----- piezas de pantalla -----

  function lineaItem(item) {
    const fila = el(doc, "li", "pro-item");
    const cuando = fechaLarga(item.fecha) + (item.hora ? ", " + item.hora : "");
    let texto;
    if (item.clase === "cita") texto = item.titulo;
    else if (item.clase === "tarea") texto = TEXTOS.rotulo_fecha_acordada + ": " + item.titulo;
    else if (item.clase === "seguimiento") texto = "Seguimiento";
    else texto = item.titulo;
    agregar(fila, el(doc, "strong", "", cuando), el(doc, "span", "pro-detalle", " · " + texto));
    return fila;
  }

  function seccionPendientes(raiz, ahora) {
    const ultima = E.config().ultima_apertura;
    const fechaUltima = ultima ? new Date(ultima) : null;
    const items = pendientesAgenda(
      E.lista("cita"), E.lista("tarea"),
      fechaUltima && !Number.isNaN(fechaUltima.getTime()) ? fechaUltima : null, ahora,
    );
    if (!items.length) return;
    const sec = el(doc, "section", "pro-seccion tarjeta");
    sec.appendChild(el(doc, "h3", "titulo-seccion", "Quedó pendiente"));
    const ul = el(doc, "ul", "pro-lista");
    for (const it of items) {
      const fila = el(doc, "li", "pro-item");
      const texto = it.motivo === "registrar_sesion"
        ? "La cita del " + fechaLarga(it.fecha) + " ya pasó. Puedes registrar la sesión."
        : "La fecha acordada de «" + it.titulo + "» ya pasó. Queda para conversar con " + E.config().psicologo + ".";
      fila.textContent = texto;
      ul.appendChild(fila);
    }
    sec.appendChild(ul);
    sec.appendChild(el(doc, "p", "nota", t(TEXTOS.nota_fecha_acordada)));
    raiz.appendChild(sec);
  }

  function seccionProximo(raiz, ahora) {
    const sec = el(doc, "section", "pro-seccion tarjeta");
    sec.appendChild(el(doc, "h3", "titulo-seccion", "Lo próximo"));
    const items = proximas(E.lista("cita"), E.lista("tarea"), E.lista("seguimiento"), ahora, DIAS_PROXIMOS).slice();
    const desde = hoy(ahora);
    const limite = new Date(ahora.getTime() + DIAS_PROXIMOS * 86400000);
    const hasta = hoy(limite);
    for (const f of E.lista("fase")) {
      if (f.estado !== "cerrada" && /^\d{4}-\d{2}-\d{2}$/.test(String(f.fecha_cierre || "")) && f.fecha_cierre >= desde && f.fecha_cierre <= hasta) {
        items.push({ clase: "cierre_fase", id: f.id, fecha: f.fecha_cierre, hora: "", titulo: "Cierre de fase: " + String(f.titulo || ""), estado: f.estado });
      }
    }
    items.sort((a, b) => comparar(a.fecha + " " + (a.hora || "99:99"), b.fecha + " " + (b.hora || "99:99")));
    if (!items.length) {
      pintarVacio(doc, sec, "No hay nada agendado en los próximos " + DIAS_PROXIMOS + " días.",
        "Aquí aparecen las citas y las fechas acordadas de los próximos días.");
    } else {
      const ul = el(doc, "ul", "pro-lista");
      for (const it of items) ul.appendChild(lineaItem(it));
      sec.appendChild(ul);
    }
    raiz.appendChild(sec);
  }

  function tarjetaCita(c, ahora) {
    const tarjeta = el(doc, "div", "tarjeta pro-cita");
    tarjeta.appendChild(el(doc, "h4", "pro-cita-titulo", fechaLarga(c.fecha) + ", " + (c.hora || "sin hora")));
    const partes = [
      ROTULO_TIPO[c.tipo] || "Cita",
      (c.duracion_min || "50") + " min",
      ROTULO_MODALIDAD[c.modalidad] || "",
    ].filter(Boolean);
    tarjeta.appendChild(el(doc, "p", "muted pro-cita-detalle", partes.join(" · ")));
    tarjeta.appendChild(el(doc, "p", "pro-estado", ROTULO_ESTADO[c.estado] || "Sin estado"));
    if (c.lugar) tarjeta.appendChild(el(doc, "p", "pro-cita-lugar", "Lugar: " + c.lugar));
    if (c.enlace) {
      const fila = el(doc, "p", "pro-cita-enlace");
      agregar(fila, el(doc, "span", "", "Enlace: " + c.enlace + " "),
        boton(doc, TEXTOS.copiar, "pro-boton-suave", () => ejecutar(() => copiarEnlace(c))));
      tarjeta.appendChild(fila);
      tarjeta.appendChild(el(doc, "p", "nota", TEXTO_ENLACE));
    }
    if (c.nota) tarjeta.appendChild(el(doc, "p", "pro-cita-nota", c.nota));

    const acciones = el(doc, "div", "pro-acciones");
    const inicio = inicioCita(c);
    const pasada = inicio !== null && inicio.getTime() <= ahora.getTime();
    const llego = String(c.fecha || "") <= hoy(ahora);
    if (c.estado === "propuesta") {
      agregar(acciones,
        boton(doc, "Confirmar", "btn pro-btn", () => ejecutar(() => confirmar(c))),
        botonDosToques(doc, "Cancelar la cita", "Toca de nuevo para cancelar", () => ejecutar(() => cancelar(c))));
    } else if (c.estado === "confirmada") {
      agregar(acciones, boton(doc, "Agregar al calendario del aparato", "btn pro-btn", () => ejecutar(() => exportarCita(c))));
      if (llego) agregar(acciones, boton(doc, "Preparar la sesión", "pro-boton-suave", () => irASesion(c, "antes")));
      if (pasada) agregar(acciones, boton(doc, "Registrar la sesión", "pro-boton-suave", () => irASesion(c, "despues")));
      agregar(acciones,
        boton(doc, "Reprogramar", "pro-boton-suave", () => {
          formulario = { modo: "reprogramar", base: c, v: { ...valoresNuevaCita(ahora), fecha: c.fecha, hora: c.hora } };
          mensaje = "";
          pintar();
        }));
      if (pasada) agregar(acciones, botonDosToques(doc, "No asistí", "Toca de nuevo para marcar", () => ejecutar(() => marcarNoAsistida(c))));
      agregar(acciones, botonDosToques(doc, "Cancelar la cita", "Toca de nuevo para cancelar", () => ejecutar(() => cancelar(c))));
    } else if ((c.estado === "cancelada" || c.estado === "reprogramada") && (+c.ics_secuencia || 0) > 0) {
      agregar(acciones, boton(doc, "Actualizar en el calendario del aparato", "pro-boton-suave", () => ejecutar(() => exportarCita(c))));
    }
    if (acciones.children.length) tarjeta.appendChild(acciones);
    return tarjeta;
  }

  function seccionMeses(raiz, ahora) {
    const citas = E.lista("cita").slice().sort((a, b) => comparar(claveCita(a), claveCita(b)));
    const sec = el(doc, "section", "pro-seccion");
    sec.appendChild(el(doc, "h3", "titulo-seccion", "Citas por mes"));
    if (!citas.length) {
      pintarVacio(doc, sec, TEXTO_VACIO_AGENDA, "Las citas se ordenan aquí por mes. Se agregan con «Nueva cita».");
      raiz.appendChild(sec);
      return;
    }
    const mesActual = hoy(ahora).slice(0, 7);
    const porMes = new Map();
    for (const c of citas) {
      const k = String(c.fecha || "").slice(0, 7);
      if (!porMes.has(k)) porMes.set(k, []);
      porMes.get(k).push(c);
    }
    const claves = Array.from(porMes.keys());
    const proximos = claves.filter((k) => k >= mesActual).sort();
    const anteriores = claves.filter((k) => k < mesActual).sort().reverse();
    const pintarMes = (k) => {
      const bloque = el(doc, "div", "pro-mes");
      bloque.appendChild(el(doc, "h4", "pro-mes-titulo", nombreMes(k)));
      for (const c of porMes.get(k)) bloque.appendChild(tarjetaCita(c, ahora));
      sec.appendChild(bloque);
    };
    for (const k of proximos) pintarMes(k);
    if (anteriores.length) {
      sec.appendChild(el(doc, "p", "pro-anteriores", "Meses anteriores"));
      for (const k of anteriores) pintarMes(k);
    }
    raiz.appendChild(sec);
  }

  function formularioCita(raiz, ahora) {
    const f = formulario;
    const esNueva = f.modo === "nueva";
    const sec = el(doc, "section", "pro-seccion tarjeta pro-formulario");
    sec.appendChild(el(doc, "h3", "titulo-seccion", esNueva ? "Nueva cita" : "Reprogramar la cita"));
    const v = f.v;
    agregar(sec,
      campo(doc, "Fecha", entrada(doc, "date", v.fecha, (x) => { v.fecha = x; })),
      campo(doc, "Hora", entrada(doc, "time", v.hora, (x) => { v.hora = x; })));
    if (esNueva) {
      agregar(sec,
        campo(doc, "Duración en minutos", entrada(doc, "text", v.duracion, (x) => { v.duracion = x; }, 3)),
        campo(doc, "Tipo", selector(doc, TIPOS_ROTULOS, v.tipo, (x) => { v.tipo = x; })),
        campo(doc, "Modalidad", selector(doc, MODALIDADES_ROTULOS, v.modalidad, (x) => { v.modalidad = x; })),
        campo(doc, "Lugar", entrada(doc, "text", v.lugar, (x) => { v.lugar = x; }, 200)),
        campo(doc, "Enlace", entrada(doc, "text", v.enlace, (x) => { v.enlace = x; }, 500)),
        campo(doc, "Aviso, minutos antes (vacío usa el de Ajustes)", entrada(doc, "text", v.recordatorio, (x) => { v.recordatorio = x; }, 5)),
        campo(doc, "Nota", entrada(doc, "text", v.nota, (x) => { v.nota = x; }, 200)));
    }
    const fila = el(doc, "div", "pro-acciones");
    agregar(fila,
      boton(doc, esNueva ? "Crear la cita" : "Reprogramar", "btn pro-btn", () => {
        const copia = { ...v };
        const base = f.base;
        return ejecutar(async () => {
          if (esNueva) await crearCita(copia); else await reprogramar(base, copia);
          formulario = null;
        });
      }),
      boton(doc, "Cerrar sin guardar", "pro-boton-suave", () => { formulario = null; pintar(); }));
    sec.appendChild(fila);
    if (!esNueva) sec.appendChild(el(doc, "p", "nota", "La cita nueva queda propuesta. La anterior queda reprogramada."));
    raiz.appendChild(sec);
  }

  function seccionCalendario(raiz) {
    const cfg = E.config();
    const sec = el(doc, "section", "pro-seccion aviso-neutro");
    sec.appendChild(el(doc, "h3", "titulo-seccion", "Calendario del aparato"));
    agregar(sec,
      el(doc, "p", "pro-nota-ics", TEXTO_ICS_LOCAL),
      el(doc, "p", "pro-nota-ics", TEXTO_ICS_CUENTA.split("{titulo}").join(cfg.titulo_calendario)),
      el(doc, "p", "pro-nota-ics", cfg.ics_incluir_lugar ? TEXTO_ICS_CON_LUGAR : TEXTO_ICS_SIN_LUGAR),
      el(doc, "p", "pro-nota-ics", TEXTO_RECORDATORIOS));
    raiz.appendChild(sec);
  }

  // ----- pantalla -----

  const raiz = el(doc, "div", "pro-vista pro-agenda");
  contenedor.appendChild(raiz);

  function pintar() {
    if (destruido) return;
    conFocoConservado(raiz, pintarBase);
  }

  function pintarBase() {
    if (destruido) return;
    vaciar(raiz);
    const ahora = E.ahora();
    agregar(raiz,
      el(doc, "h2", "pro-titulo", "Agenda"),
      el(doc, "p", "muted", t("Citas y fechas acordadas con {psicologo}.")));
    nodoError = null;
    if (mensaje) {
      const m = nodoMensaje(doc, mensaje, mensajeError);
      if (mensajeError) nodoError = m;
      raiz.appendChild(m);
    }
    const barra = el(doc, "div", "pro-acciones");
    agregar(barra,
      boton(doc, "Nueva cita", "btn pro-btn", () => { formulario = { modo: "nueva", base: null, v: valoresNuevaCita(E.ahora()) }; mensaje = ""; pintar(); }),
      boton(doc, "Exportar próximas citas", "pro-boton-suave", () => ejecutar(exportarProximas)));
    raiz.appendChild(barra);
    if (formulario) formularioCita(raiz, ahora);
    seccionPendientes(raiz, ahora);
    seccionProximo(raiz, ahora);
    seccionMeses(raiz, ahora);
    seccionCalendario(raiz);
  }

  const quitarDatos = typeof contexto.suscribirDatos === "function" ? contexto.suscribirDatos(() => pintar()) : null;
  const quitarConfig = typeof contexto.suscribirConfig === "function" ? contexto.suscribirConfig(() => pintar()) : null;
  pintar();

  return {
    repintar: pintar,
    destruir() {
      if (destruido) return;
      destruido = true;
      if (typeof quitarDatos === "function") quitarDatos();
      if (typeof quitarConfig === "function") quitarConfig();
      vaciar(contenedor);
    },
  };
}


// ---------------------------------------------------------------------------
// SESIÓN
// ---------------------------------------------------------------------------

function formularioVacio(ahora, cita) {
  return {
    sesionId: "", creado: "", citaId: cita ? cita.id : "",
    fecha: cita ? cita.fecha : hoy(ahora), hora: cita ? cita.hora : "",
    duracion: cita ? String(cita.duracion_min || "50") : "50",
    modalidad: cita && cita.modalidad ? cita.modalidad : "presencial",
    temas: "",
    conclusionesPrevias: [], recomendacionesPrevias: [],
    conclusiones: [""], recomendaciones: [""],
    acuerdos: [], // { texto, responsable, tarea_id, volverTarea }
    proxima: { fecha: "", hora: "" },
    nota: "",
  };
}

export function montarSesion(contenedor, contexto) {
  const E = crearEntorno(contenedor, contexto);
  const { doc, t } = E;
  let destruido = false;
  let mensaje = "";
  let mensajeError = false;
  let nodoError = null;
  let modo = modoEnFoco || "antes";
  let citaSel = citaEnFoco || "";
  let tableta = false;
  let quitadas = new Set();
  let preparacion = null; // texto en edición de «Lo que quiero llevar» (null: el de la cita)
  let form = null;

  const rolPsicologo = () => typeof contexto.rol === "function" && contexto.rol() === "psicologo";

  function ejecutar(fn) {
    mensaje = "";
    mensajeError = false;
    return Promise.resolve()
      .then(fn)
      .then(() => {}, (err) => { mensaje = textoError(err); mensajeError = true; })
      .then(() => {
        if (destruido) return;
        pintar();
        if (mensajeError) llevarFoco(nodoError);
      });
  }

  // ----- citas -----

  function citasAbiertas() {
    return E.lista("cita")
      .filter((c) => c.estado === "propuesta" || c.estado === "confirmada")
      .sort((a, b) => comparar(claveCita(a), claveCita(b)));
  }

  function citaActual() {
    const abiertas = citasAbiertas();
    const hoyISO = hoy(E.ahora());
    const elegida = abiertas.find((c) => c.id === citaSel);
    if (elegida) return elegida;
    const futura = abiertas.find((c) => String(c.fecha) >= hoyISO);
    return futura || abiertas[abiertas.length - 1] || null;
  }

  // ----- ANTES: para llevar -----

  function bloquesVisibles() {
    const cfg = E.config();
    const bloques = paraLlevar(E.datos(), E.proceso(), cfg, hoy(E.ahora()));
    return bloques.map((b) => ({
      seccion: b.seccion,
      lineas: b.lineas,
      visibles: b.lineas.filter((l) => !quitadas.has(b.seccion + "\u0001" + l)),
    }));
  }

  function textoActual() {
    const cfg = E.config();
    return textoParaLlevar(bloquesVisibles().map((b) => ({ seccion: b.seccion, lineas: b.visibles })), cfg);
  }

  async function congelar(cita) {
    const texto = textoActual();
    await E.guardar("cita", { ...cita, preparacion_generada: texto }, "congelar_para_llevar");
    mensaje = "Texto congelado. Queda guardado con la cita.";
  }

  async function guardarPreparacion(cita) {
    revisarTextoLibre(contexto, doc, "agenda", preparacion);
    await E.guardar("cita", { ...cita, preparacion: preparacion === null ? String(cita.preparacion || "") : preparacion }, "guardar_preparacion");
    preparacion = null;
    mensaje = "Lo que quieres llevar quedó guardado.";
  }

  async function copiarTexto(texto) {
    const ok = await E.copiar(texto);
    mensaje = ok ? "Texto copiado." : "No se pudo copiar. Usa «Descargar como texto».";
    mensajeError = !ok;
  }

  function descargarTexto(texto) {
    E.descargar("para_llevar_" + hoy(E.ahora()) + ".txt", texto, "text/plain;charset=utf-8");
    mensaje = "Texto guardado en este aparato.";
  }

  function avisoFijo(raiz) {
    const aviso = el(doc, "div", "aviso-neutro pro-aviso-fijo");
    agregar(aviso,
      el(doc, "p", "", t(TEXTOS.sesion_sin_guion)),
      el(doc, "p", "", TEXTO_NO_URGENCIAS + " " + TEXTOS.ayuda_inmediata));
    if (typeof contexto.crearAyudaInmediata === "function") {
      const ayuda = contexto.crearAyudaInmediata();
      if (ayuda) aviso.appendChild(ayuda);
    }
    raiz.appendChild(aviso);
  }

  function vistaAntes(raiz) {
    const cita = citaActual();
    const citas = citasAbiertas();
    raiz.appendChild(el(doc, "h3", "titulo-seccion", t(TEXTOS.titulo_lista_psicologo)));
    raiz.appendChild(el(doc, "p", "muted",
      "La aplicación arma esta lista sola, con lo ocurrido desde la última sesión. No ordena por importancia, no resume y no interpreta."));

    if (citas.length > 1) {
      raiz.appendChild(campo(doc, "Cita",
        selector(doc, citas.map((c) => [c.id, fechaLarga(c.fecha) + ", " + (c.hora || "")]), cita ? cita.id : "", (x) => {
          citaSel = x; preparacion = null; pintar();
        })));
    }

    // Lo que la persona quiere llevar, con sus palabras (cita.preparacion)
    if (cita) {
      const sec = el(doc, "div", "pro-seccion");
      sec.appendChild(campo(doc, "Lo que quiero llevar",
        areaTexto(doc, preparacion === null ? String(cita.preparacion || "") : preparacion, (x) => { preparacion = x; }, 4000)));
      sec.appendChild(boton(doc, "Guardar lo que quiero llevar", "pro-boton-suave", () => ejecutar(() => guardarPreparacion(cita))));
      raiz.appendChild(sec);
    } else {
      raiz.appendChild(el(doc, "p", "muted", "Para congelar el texto o dejar lo que quieres llevar, primero agenda una cita."));
    }

    // Texto armado, con líneas que se pueden quitar
    const bloques = bloquesVisibles();
    const lista = el(doc, "div", "pro-lista-llevar");
    if (!bloques.length) lista.appendChild(el(doc, "p", "muted", "No hay nada marcado para llevar."));
    for (const b of bloques) {
      const bloque = el(doc, "div", "pro-bloque tarjeta");
      bloque.appendChild(el(doc, "h4", "pro-bloque-titulo", t(b.seccion)));
      const ul = el(doc, "ul", "pro-lista");
      for (const l of b.lineas) {
        const clave = b.seccion + "\u0001" + l;
        const fuera = quitadas.has(clave);
        const fila = el(doc, "li", "pro-item" + (fuera ? " pro-quitada" : ""));
        agregar(fila,
          el(doc, "span", "pro-linea", t(l)),
          boton(doc, fuera ? "Volver a poner" : "Quitar", "pro-boton-suave", () => {
            if (fuera) quitadas.delete(clave); else quitadas.add(clave);
            pintar();
          }));
        ul.appendChild(fila);
      }
      bloque.appendChild(ul);
      lista.appendChild(bloque);
    }
    raiz.appendChild(lista);

    const congelado = cita && String(cita.preparacion_generada || "").trim() ? String(cita.preparacion_generada) : "";
    const texto = congelado || textoActual();
    const barra = el(doc, "div", "pro-acciones");
    if (cita) agregar(barra, boton(doc, congelado ? "Congelar de nuevo" : "Congelar", "btn pro-btn", () => ejecutar(() => congelar(cita))));
    agregar(barra,
      boton(doc, TEXTOS.copiar, "pro-boton-suave", () => ejecutar(() => copiarTexto(texto))),
      boton(doc, "Descargar como texto", "pro-boton-suave", () => ejecutar(async () => descargarTexto(texto))),
      boton(doc, "Mostrar en la tableta", "pro-boton-suave", () => { tableta = true; pintar(); }));
    raiz.appendChild(barra);

    if (congelado) {
      const caja = el(doc, "div", "pro-seccion tarjeta");
      caja.appendChild(el(doc, "h4", "pro-bloque-titulo", "Texto congelado"));
      caja.appendChild(el(doc, "pre", "pro-texto-fijo", t(congelado)));
      raiz.appendChild(caja);
    }
  }

  function vistaTableta(raiz) {
    const cita = citaActual();
    const congelado = cita && String(cita.preparacion_generada || "").trim() ? String(cita.preparacion_generada) : "";
    const texto = congelado || textoActual();
    agregar(raiz,
      boton(doc, "Volver", "pro-boton-suave", () => { tableta = false; pintar(); }),
      el(doc, "pre", "pro-texto-fijo pro-tableta", t(texto)));
  }

  // ----- DESPUÉS: conclusiones y acuerdos -----

  function sesionesOrdenadas() {
    return E.lista("sesion_psicologo").slice().sort((a, b) => comparar(claveCita(b), claveCita(a)));
  }

  function nuevoFormulario() {
    const c = citaActual();
    const cita = c && c.estado === "confirmada" ? c : null;
    form = formularioVacio(E.ahora(), cita);
    preparacion = null;
  }

  function editarBorrador(s) {
    form = {
      sesionId: s.id, creado: s.creado, citaId: s.cita_id || "",
      fecha: s.fecha, hora: s.hora, duracion: String(s.duracion_min || "50"), modalidad: s.modalidad || "presencial",
      temas: s.temas || "",
      conclusionesPrevias: Array.isArray(s.conclusion_ids) ? s.conclusion_ids.slice() : [],
      recomendacionesPrevias: Array.isArray(s.recomendacion_ids) ? s.recomendacion_ids.slice() : [],
      conclusiones: [""], recomendaciones: [""],
      acuerdos: (Array.isArray(s.acuerdos) ? s.acuerdos : []).map((a) => ({
        texto: a.texto, responsable: a.responsable, tarea_id: a.tarea_id || "", volverTarea: false,
      })),
      proxima: { fecha: "", hora: "" },
      nota: s.nota_persona || "",
    };
    if (s.proxima_cita_id) {
      const pc = E.lista("cita").find((c) => c.id === s.proxima_cita_id);
      if (pc) form.proxima = { fecha: pc.fecha, hora: pc.hora, existente: pc.id };
    }
  }

  /** Arma el registro de una tarea nacida de un acuerdo. Si la validación la rechaza por tocar carga pesada o tratamiento, queda como «llevar a sesión». */
  function tareaDeAcuerdo(sesion, acuerdo, ahora) {
    const iso = ahora.toISOString();
    const base = {
      id: nuevoId("t_"),
      creado: iso,
      autor: "persona",
      plan_id: sesion.plan_id || "",
      fase_id: sesion.plan_id ? sesion.fase_id || "" : "",
      titulo: primeraLinea(acuerdo.texto, 200) || "Acuerdo de la sesión",
      detalle: acuerdo.texto,
      origen: "persona",
      responsable: acuerdo.responsable,
      tipo: "otra",
      estado: "aceptada",
      fecha_propuesta: hoy(ahora),
      fecha_sugerida: "",
      recomendacion_id: "",
      referencia: "",
      evidencia_esperada: "",
      sesion_id: sesion.id,
      modulo_id: "",
    };
    if (validarTarea(base).ok) return { ok: true, registro: base, errores: [] };
    const aSesion = { ...base, tipo: "llevar_a_sesion", responsable: "ambos" };
    const r = validarTarea(aSesion);
    return r.ok ? { ok: true, registro: aSesion, errores: [] } : { ok: false, registro: null, errores: r.errores };
  }

  /** Valida todo antes de escribir nada. Devuelve la lista ordenada de escrituras o los errores. */
  function armarEscrituras(f, estado) {
    const ahora = E.ahora();
    const iso = ahora.toISOString();
    const cita = f.citaId ? E.lista("cita").find((c) => c.id === f.citaId) || null : null;
    const sid = f.sesionId || nuevoId("sp_");
    const escrituras = [];
    const errores = [];
    const nota = (r, que) => { if (!r.ok) errores.push(que + ": " + (r.errores[0] || "no es válido.")); };

    // Registrar una sesión cierra la cita: solo si la sesión ya ocurrió y trae algo escrito. Si no, queda como borrador.
    if (estado === "registrada") {
      const texto = (v) => String(v === undefined || v === null ? "" : v).trim();
      const hayContenido = texto(f.temas) || texto(f.nota)
        || f.conclusiones.some((x) => texto(x)) || f.recomendaciones.some((x) => texto(x))
        || f.acuerdos.some((a) => texto(a && a.texto))
        || f.conclusionesPrevias.length || f.recomendacionesPrevias.length;
      if (!hayContenido) errores.push("Escribe al menos un tema, una conclusión, una recomendación o un acuerdo, o guarda un borrador.");
      const hoyLocal = hoy(ahora);
      const horaLocal = String(ahora.getHours()).padStart(2, "0") + ":" + String(ahora.getMinutes()).padStart(2, "0");
      if (f.fecha > hoyLocal || (f.fecha === hoyLocal && texto(f.hora) !== "" && f.hora > horaLocal)) {
        errores.push("La fecha de la sesión todavía no llega. Guarda un borrador y regístrala cuando ocurra.");
      }
    }

    const ids = { conclusion: f.conclusionesPrevias.slice(), recomendacion: f.recomendacionesPrevias.slice() };

    for (const texto of f.conclusiones.map((x) => x.trim()).filter(Boolean)) {
      const reg = {
        id: nuevoId("cn_"), creado: iso, autor: "persona", fecha: f.fecha, texto, alcance: "sesion",
        origen: { coleccion: "sesion_psicologo", id: sid },
        plan_id: cita ? cita.plan_id || "" : "", fase_id: cita ? cita.fase_id || "" : "",
        ingresada_por: "persona_en_sesion", estado: "vigente", reemplaza_a: "",
      };
      nota(validarConclusion(reg), "Conclusión");
      ids.conclusion.push(reg.id);
      escrituras.push({ col: "conclusion", reg, accion: "crear_conclusion" });
    }
    for (const texto of f.recomendaciones.map((x) => x.trim()).filter(Boolean)) {
      const reg = {
        id: nuevoId("r_"), creado: iso, autor: "psicologo", fecha: f.fecha, texto, clase: "indicacion",
        estado: "recibida", motivo_no_aplicada: "", sesion_id: sid, ingresada_por: "persona_en_sesion", paquete_origen: "",
      };
      nota(validarRecomendacion(reg), "Recomendación");
      ids.recomendacion.push(reg.id);
      escrituras.push({ col: "recomendacion", reg, accion: "crear_recomendacion" });
    }

    let proximaId = "";
    if (f.proxima.fecha || f.proxima.hora) {
      if (f.proxima.existente) proximaId = f.proxima.existente;
      else {
        const reg = {
          id: nuevoId("ci_"), creado: iso, autor: "persona", plan_id: cita ? cita.plan_id || "" : "", fase_id: cita ? cita.fase_id || "" : "",
          fecha: f.proxima.fecha, hora: f.proxima.hora, duracion_min: f.duracion, tipo: "sesion", modalidad: f.modalidad,
          lugar: "", enlace: "", estado: "propuesta", reemplaza_a: "", preparacion: "", preparacion_generada: "",
          recordatorio_min: "", ics_secuencia: "0", sesion_id: "", nota: "",
        };
        nota(validarCita(reg), "Próxima cita");
        proximaId = reg.id;
        escrituras.push({ col: "cita", reg, accion: "crear_cita" });
      }
    }

    const sesionBase = {
      id: sid, creado: f.creado || iso, autor: "persona",
      cita_id: cita ? cita.id : "", plan_id: cita ? cita.plan_id || "" : "", fase_id: cita ? cita.fase_id || "" : "",
      fecha: f.fecha, hora: f.hora, duracion_min: f.duracion, modalidad: f.modalidad,
      temas: f.temas,
      para_llevar_texto: cita ? String(cita.preparacion_generada || "") : "",
      conclusion_ids: ids.conclusion, recomendacion_ids: ids.recomendacion,
      acuerdos: [],
      proxima_cita_id: proximaId,
      nota_persona: f.nota,
      estado, confirmada_por_psicologo: "",
    };
    const acuerdos = [];
    f.acuerdos.forEach((a, i) => {
      const texto = String(a.texto || "").trim();
      if (!texto) return;
      let tareaId = a.tarea_id || "";
      if (!tareaId && a.volverTarea) {
        const r = tareaDeAcuerdo(sesionBase, { texto, responsable: a.responsable }, ahora);
        if (!r.ok) { errores.push("Acuerdo " + (i + 1) + ": " + (r.errores[0] || "no se pudo volver tarea.")); return; }
        tareaId = r.registro.id;
        escrituras.unshift({ col: "tarea", reg: r.registro, accion: "crear_tarea" });
      }
      acuerdos.push({ texto, responsable: a.responsable, tarea_id: tareaId });
    });
    const sesion = { ...sesionBase, acuerdos };
    nota(validarSesionPsicologo(sesion), "Sesión");
    escrituras.push({ col: "sesion_psicologo", reg: sesion, accion: estado === "borrador" ? "guardar_borrador_sesion" : "registrar_sesion" });

    if (estado === "registrada" && cita && cita.estado === "confirmada" && transicionCita("confirmada", "realizada")) {
      escrituras.push({ col: "cita", reg: { ...cita, estado: "realizada", sesion_id: sid }, accion: "marcar_cita" });
    }
    return { ok: errores.length === 0, errores, escrituras, sesion };
  }

  async function guardarSesion(estado) {
    const f = form;
    // Crisis: temas, conclusiones, recomendaciones, acuerdos y nota se revisan antes de guardar; no bloquea el guardado.
    revisarTextoLibre(contexto, doc, "sesion_psicologo", f.temas, f.conclusiones, f.recomendaciones, f.acuerdos.map((a) => a.texto), f.nota);
    const plan = armarEscrituras(f, estado);
    if (!plan.ok) throw new ErrorGuardar(plan.errores);
    for (const w of plan.escrituras) await E.guardar(w.col, w.reg, w.accion);
    mensaje = estado === "borrador" ? "Borrador guardado." : "Sesión registrada. Esto lo escribiste tú.";
    form = null;
  }

  async function volverTarea(sesion, indice) {
    const a = sesion.acuerdos[indice];
    if (!a || a.tarea_id) return;
    const r = tareaDeAcuerdo(sesion, a, E.ahora());
    if (!r.ok) throw new ErrorGuardar(r.errores);
    const acuerdos = sesion.acuerdos.map((x, i) => (i === indice ? { ...x, tarea_id: r.registro.id } : x));
    await E.guardar("tarea", r.registro, "crear_tarea");
    await E.guardar("sesion_psicologo", { ...sesion, acuerdos }, "vincular_acuerdo_tarea");
    mensaje = "El acuerdo quedó como tarea.";
  }

  // ----- conflicto entre dos versiones de una sesión -----

  function gruposEnConflicto() {
    const porCita = new Map();
    for (const s of E.lista("sesion_psicologo")) {
      if (!s.cita_id) continue;
      if (!porCita.has(s.cita_id)) porCita.set(s.cita_id, []);
      porCita.get(s.cita_id).push(s);
    }
    const grupos = [];
    for (const lista of porCita.values()) {
      const mia = lista.find((s) => s.autor === "persona");
      const suya = lista.find((s) => s.autor === "psicologo");
      if (mia && suya) grupos.push({ mia, suya });
    }
    return grupos;
  }

  async function resolverConflicto(ganadora, perdedora) {
    const iso = E.ahora().toISOString();
    const motivo = (+perdedora.version || 1) < (+ganadora.version || 1) ? "version_menor" : "mismo_instante";
    await E.guardar("conflicto", {
      id: nuevoId("cf_"), creado: iso, coleccion: "sesion_psicologo", registro: perdedora, motivo, origen: "devolucion",
    }, "resolver_conflicto");
    const cita = E.lista("cita").find((c) => c.id === ganadora.cita_id);
    if (cita && cita.sesion_id !== ganadora.id) await E.guardar("cita", { ...cita, sesion_id: ganadora.id }, "resolver_conflicto");
    const concl = E.lista("conclusion");
    for (const id of Array.isArray(perdedora.conclusion_ids) ? perdedora.conclusion_ids : []) {
      const c = concl.find((x) => x.id === id);
      if (c && c.estado === "vigente") await E.guardar("conclusion", { ...c, estado: "reemplazada" }, "reemplazar_conclusion");
    }
    await contexto.escritor.eliminar("sesion_psicologo", perdedora.id);
    mensaje = "Quedó vigente la versión elegida. La otra se guardó aparte.";
  }

  // ----- piezas de pantalla de «Después» -----

  function resumenSesion(s, opciones) {
    const cfg = E.config();
    const caja = el(doc, "div", "tarjeta pro-sesion");
    caja.appendChild(el(doc, "h4", "pro-sesion-titulo", "Sesión del " + fechaLarga(s.fecha) + (s.hora ? ", " + s.hora : "")));
    const estado = s.estado === "confirmada"
      ? t("Confirmado por {psicologo}")
      : s.autor === "psicologo" ? t("Escrito por {psicologo}")
        : s.estado === "borrador" ? "Borrador" : "Esto lo escribí yo en la sesión";
    caja.appendChild(el(doc, "p", "pro-estado", estado));
    if (s.temas) caja.appendChild(el(doc, "p", "pro-sesion-temas", s.temas));

    const concl = E.lista("conclusion").filter((c) => (s.conclusion_ids || []).includes(c.id));
    if (concl.length) {
      caja.appendChild(el(doc, "h5", "pro-subtitulo", "Lo que se concluyó"));
      const ul = el(doc, "ul", "pro-lista");
      for (const c of concl) ul.appendChild(el(doc, "li", "pro-item", c.texto + (c.estado === "reemplazada" ? " (reemplazada)" : "")));
      caja.appendChild(ul);
    }
    const recs = E.lista("recomendacion").filter((r) => (s.recomendacion_ids || []).includes(r.id));
    if (recs.length) {
      caja.appendChild(el(doc, "h5", "pro-subtitulo", "Recomendaciones"));
      const ul = el(doc, "ul", "pro-lista");
      for (const r of recs) ul.appendChild(el(doc, "li", "pro-item", r.texto));
      caja.appendChild(ul);
    }
    const acuerdos = Array.isArray(s.acuerdos) ? s.acuerdos : [];
    if (acuerdos.length) {
      caja.appendChild(el(doc, "h5", "pro-subtitulo", "Lo que acordamos"));
      const tareas = E.lista("tarea");
      const ul = el(doc, "ul", "pro-lista");
      acuerdos.forEach((a, i) => {
        const fila = el(doc, "li", "pro-item");
        const tarea = a.tarea_id ? tareas.find((x) => x.id === a.tarea_id) : null;
        const resp = conPsicologo(ROTULO_RESPONSABLE[a.responsable] || "", cfg.psicologo);
        const estadoT = tarea ? "tarea " + conPsicologo(ESTADO_TAREA_PALABRAS[tarea.estado] || "", cfg.psicologo) : "sin tarea";
        fila.appendChild(el(doc, "span", "pro-linea", a.texto + " · responsable: " + resp + " · " + estadoT));
        if (!a.tarea_id && !opciones.soloLectura) {
          fila.appendChild(boton(doc, "Volver tarea", "pro-boton-suave", () => ejecutar(() => volverTarea(s, i))));
        }
        ul.appendChild(fila);
      });
      caja.appendChild(ul);
    }
    if (s.nota_persona) caja.appendChild(el(doc, "p", "pro-sesion-nota", "Cómo quedé: " + s.nota_persona));
    if (s.estado === "borrador" && !opciones.soloLectura) {
      caja.appendChild(boton(doc, "Seguir editando", "pro-boton-suave", () => { editarBorrador(s); mensaje = ""; pintar(); }));
    }
    return caja;
  }

  function listaEditable(raiz, rotulo, valores, max, rotuloAgregar) {
    raiz.appendChild(el(doc, "h5", "pro-subtitulo", rotulo));
    valores.forEach((v, i) => {
      const fila = el(doc, "div", "pro-fila-lista");
      agregar(fila,
        areaTexto(doc, v, (x) => { valores[i] = x; }, 4000),
        valores.length > 1 ? boton(doc, "Quitar", "pro-boton-suave", () => { valores.splice(i, 1); pintar(); }) : null);
      raiz.appendChild(fila);
    });
    if (valores.length < max) {
      raiz.appendChild(boton(doc, rotuloAgregar, "pro-boton-suave", () => { valores.push(""); pintar(); }));
    }
  }

  function formularioDespues(raiz) {
    const f = form;
    const sec = el(doc, "section", "pro-seccion tarjeta pro-formulario");
    sec.appendChild(el(doc, "h4", "pro-bloque-titulo", f.sesionId ? "Seguir con el borrador" : "Registrar la sesión"));

    const citas = E.lista("cita").filter((c) => c.estado === "confirmada").sort((a, b) => comparar(claveCita(a), claveCita(b)));
    const opcionesCita = [["", "Sin cita agendada"], ...citas.map((c) => [c.id, fechaLarga(c.fecha) + ", " + (c.hora || "")])];
    if (f.citaId && !opcionesCita.some(([v]) => v === f.citaId)) {
      const c = E.lista("cita").find((x) => x.id === f.citaId);
      if (c) opcionesCita.push([c.id, fechaLarga(c.fecha) + ", " + (c.hora || "")]);
    }
    agregar(sec,
      campo(doc, "Cita", selector(doc, opcionesCita, f.citaId, (x) => {
        f.citaId = x;
        const c = E.lista("cita").find((y) => y.id === x);
        if (c) { f.fecha = c.fecha; f.hora = c.hora; f.duracion = String(c.duracion_min || "50"); f.modalidad = c.modalidad || f.modalidad; }
        pintar();
      })),
      campo(doc, "Fecha", entrada(doc, "date", f.fecha, (x) => { f.fecha = x; })),
      campo(doc, "Hora", entrada(doc, "time", f.hora, (x) => { f.hora = x; })),
      campo(doc, "Duración en minutos", entrada(doc, "text", f.duracion, (x) => { f.duracion = x; }, 3)),
      campo(doc, "Modalidad", selector(doc, MODALIDADES_ROTULOS, f.modalidad, (x) => { f.modalidad = x; })),
      campo(doc, "Temas de los que se habló", areaTexto(doc, f.temas, (x) => { f.temas = x; }, 4000)));

    // Conclusiones
    const previas = E.lista("conclusion").filter((c) => f.conclusionesPrevias.includes(c.id));
    if (previas.length) {
      sec.appendChild(el(doc, "h5", "pro-subtitulo", "Ya guardadas"));
      const ul = el(doc, "ul", "pro-lista");
      for (const c of previas) ul.appendChild(el(doc, "li", "pro-item", c.texto));
      sec.appendChild(ul);
    }
    listaEditable(sec, "Lo que se concluyó", f.conclusiones, MAX_CONCLUSIONES - f.conclusionesPrevias.length, "Agregar otra conclusión");

    const recPrevias = E.lista("recomendacion").filter((r) => f.recomendacionesPrevias.includes(r.id));
    if (recPrevias.length) {
      sec.appendChild(el(doc, "h5", "pro-subtitulo", "Recomendaciones ya guardadas"));
      const ul = el(doc, "ul", "pro-lista");
      for (const r of recPrevias) ul.appendChild(el(doc, "li", "pro-item", r.texto));
      sec.appendChild(ul);
    }
    listaEditable(sec, "Recomendaciones", f.recomendaciones, MAX_RECOMENDACIONES - f.recomendacionesPrevias.length, "Agregar otra recomendación");

    // Acuerdos
    sec.appendChild(el(doc, "h5", "pro-subtitulo", "Lo que acordamos"));
    f.acuerdos.forEach((a, i) => {
      const fila = el(doc, "div", "pro-fila-lista pro-acuerdo");
      agregar(fila,
        areaTexto(doc, a.texto, (x) => { a.texto = x; }, 500),
        campo(doc, "Responsable", selector(doc,
          Object.keys(ROTULO_RESPONSABLE).map((k) => [k, t(ROTULO_RESPONSABLE[k])]), a.responsable, (x) => { a.responsable = x; })),
        a.tarea_id
          ? el(doc, "span", "muted", "Ya es tarea")
          : casilla(doc, "Volver tarea", a.volverTarea, (x) => { a.volverTarea = x; }),
        boton(doc, "Quitar", "pro-boton-suave", () => { f.acuerdos.splice(i, 1); pintar(); }));
      sec.appendChild(fila);
    });
    if (f.acuerdos.length < MAX_ACUERDOS) {
      sec.appendChild(boton(doc, "Agregar un acuerdo", "pro-boton-suave", () => {
        f.acuerdos.push({ texto: "", responsable: "ambos", tarea_id: "", volverTarea: false });
        pintar();
      }));
    }

    // Próxima cita y nota
    agregar(sec,
      el(doc, "h5", "pro-subtitulo", "Próxima cita"),
      campo(doc, "Fecha", entrada(doc, "date", f.proxima.fecha, (x) => { f.proxima.fecha = x; })),
      campo(doc, "Hora", entrada(doc, "time", f.proxima.hora, (x) => { f.proxima.hora = x; })),
      campo(doc, "Cómo quedé, con mis palabras", areaTexto(doc, f.nota, (x) => { f.nota = x; }, 4000)),
      el(doc, "p", "nota", t(TEXTOS.medicacion_remision)));

    const fila = el(doc, "div", "pro-acciones");
    agregar(fila,
      boton(doc, "Registrar la sesión", "btn pro-btn", () => ejecutar(() => guardarSesion("registrada"))),
      boton(doc, "Guardar borrador", "pro-boton-suave", () => ejecutar(() => guardarSesion("borrador"))),
      boton(doc, "Cerrar sin guardar", "pro-boton-suave", () => { form = null; pintar(); }));
    sec.appendChild(fila);
    raiz.appendChild(sec);
  }

  function vistaDespues(raiz) {
    const cfg = E.config();
    raiz.appendChild(el(doc, "h3", "titulo-seccion", "Lo que se concluyó y lo que acordamos"));
    if (!form) {
      raiz.appendChild(boton(doc, "Registrar una sesión", "btn pro-btn", () => { nuevoFormulario(); mensaje = ""; pintar(); }));
    } else {
      formularioDespues(raiz);
    }

    const grupos = gruposEnConflicto();
    const enConflicto = new Set();
    for (const g of grupos) {
      enConflicto.add(g.mia.id);
      enConflicto.add(g.suya.id);
      const caja = el(doc, "section", "pro-seccion tarjeta pro-conflicto");
      caja.appendChild(el(doc, "p", "", conPsicologo(TEXTO_CONFLICTO, cfg.psicologo)));
      for (const [s, ganar, perder] of [[g.mia, g.mia, g.suya], [g.suya, g.suya, g.mia]]) {
        caja.appendChild(resumenSesion(s, { soloLectura: true }));
        caja.appendChild(botonDosToques(doc, "Dejar esta como vigente", "Toca de nuevo para confirmar",
          () => ejecutar(() => resolverConflicto(ganar, perder))));
      }
      raiz.appendChild(caja);
    }

    const sesiones = sesionesOrdenadas().filter((s) => !enConflicto.has(s.id));
    if (!sesiones.length && !grupos.length) {
      pintarVacio(doc, raiz, "Aún no hay sesiones registradas.", "Aquí quedan las sesiones que registres después de cada cita.");
    }
    for (const s of sesiones) raiz.appendChild(resumenSesion(s, { soloLectura: false }));
  }

  // ----- pantalla -----

  const raiz = el(doc, "div", "pro-vista pro-sesion-vista");
  contenedor.appendChild(raiz);

  function pintar() {
    if (destruido) return;
    conFocoConservado(raiz, pintarBase);
  }

  function pintarBase() {
    if (destruido) return;
    vaciar(raiz);
    if (rolPsicologo()) {
      agregar(raiz, el(doc, "h2", "pro-titulo", "Sesión"), el(doc, "p", "aviso-neutro", TEXTO_SESION_ROL));
      return;
    }
    if (tableta) { vistaTableta(raiz); return; }
    raiz.appendChild(el(doc, "h2", "pro-titulo", "Sesión"));
    avisoFijo(raiz);
    const pestanas = el(doc, "div", "pro-pestanas");
    agregar(pestanas,
      boton(doc, "Antes de la sesión", "pro-pestana" + (modo === "antes" ? " activa" : ""), () => { modo = "antes"; pintar(); }),
      boton(doc, "Después de la sesión", "pro-pestana" + (modo === "despues" ? " activa" : ""), () => { modo = "despues"; pintar(); }));
    raiz.appendChild(pestanas);
    nodoError = null;
    if (mensaje) {
      const m = nodoMensaje(doc, mensaje, mensajeError);
      if (mensajeError) nodoError = m;
      raiz.appendChild(m);
    }
    if (modo === "antes") vistaAntes(raiz); else vistaDespues(raiz);
  }

  const alFoco = () => {
    if (citaEnFoco) citaSel = citaEnFoco;
    if (modoEnFoco) modo = modoEnFoco;
    preparacion = null;
    if (modo === "despues" && !form) nuevoFormulario();
    pintar();
  };
  oyentesFoco.add(alFoco);
  const quitarDatos = typeof contexto.suscribirDatos === "function" ? contexto.suscribirDatos(() => pintar()) : null;
  const quitarConfig = typeof contexto.suscribirConfig === "function" ? contexto.suscribirConfig(() => pintar()) : null;
  if (modo === "despues" && citaSel) nuevoFormulario();
  pintar();

  return {
    repintar: pintar,
    destruir() {
      if (destruido) return;
      destruido = true;
      oyentesFoco.delete(alFoco);
      if (typeof quitarDatos === "function") quitarDatos();
      if (typeof quitarConfig === "function") quitarConfig();
      vaciar(contenedor);
    },
  };
}


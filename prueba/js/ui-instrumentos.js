// ui-instrumentos.js · Pantalla «Tests» (especificación del proceso, 3.6; propietario: UI-INSTRUMENTOS).
// Todo texto entra con textContent y los nodos se crean con createElement. Sin red, sin analítica.
// La vista recibe todo por el contexto (ContextoProceso) y todo cambio pasa por contexto.escritor.guardar.
//
// Lo que esta pantalla hace: mostrar lo que el psicólogo asigna o carga, dejar que la persona responda
// (o que el psicólogo ingrese las respuestas en consulta) y mostrar lo que el psicólogo anotó.
// Lo que no hace: no suma, no cuenta, no ordena respuestas, no las colorea, no las grafica, no las compara
// entre fechas, no marca avance y no lee las respuestas para dar alertas. El único valor que se muestra es
// el que el psicólogo escribió, siempre con su rótulo fijo y de a uno.

import { TEXTOS, conPsicologo } from "./datos.js";
import { hoy, nuevoId, normalizarConfig } from "./logica.js";
import { revisarTextoLibre } from "./ui-crisis.js";
import { conFocoConservado } from "./accesible.js";
import {
  LICENCIAS, validarInstrumento, validarAplicacion, puedeResponderEnCasa,
  transicionAplicacion, vistaResultado,
} from "./instrumentos.js";

// ---------------------------------------------------------------------------
// Textos

export const TEXTO_ELIGIO =
  "Este cuestionario lo eligió {psicologo}. La aplicación guarda tus respuestas y no las califica.";
export const TEXTO_EN_CONSULTA = "Este cuestionario se responde en consulta.";
export const TEXTO_SIN_ALERTAS =
  "Esta pantalla no lee tus respuestas para dar alertas ni las compara con otras fechas.";
export const TEXTO_VACIO = "Aún no hay cuestionarios.";
export const TEXTO_ENTREGA =
  "Entregar marca el cuestionario para llevarlo a {psicologo}. Lo que viaja en el paquete lo eliges tú en Compartir, con vista previa.";
export const TEXTO_EN_SESION =
  "Úsalo solo cuando estés en la sesión con {psicologo}.";
export const TEXTO_RESULTADO_SIN_VER =
  "{psicologo} anotó su lectura. La conversan en la sesión.";

const ROTULO_ESTADO = {
  asignada: "Asignado",
  aceptada: "Por responder",
  respondida: "Respondido",
  entregada: "Entregado",
  con_resultado: "Con resultado",
  anulada: "Anulado",
};
const ROTULO_MODO = { en_consulta: "En consulta", en_casa: "En casa" };
const ROTULO_LICENCIA = {
  dominio_publico: "Dominio público",
  libre_con_condiciones: "Libre con condiciones",
  requiere_licencia: "Requiere licencia (solo ficha)",
  por_verificar: "Por verificar",
};
const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

const MAX_LINEAS_ITEMS = 120;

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
// Fechas y errores

function fechaLarga(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof iso === "string" ? iso : "");
  if (!m || +m[2] < 1 || +m[2] > 12) return "sin fecha";
  return +m[3] + " de " + MESES[+m[2] - 1] + " de " + m[1];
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

const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

// ---------------------------------------------------------------------------
// Ítems escritos por el psicólogo: «clave | texto | opción; opción»

/** Convierte el texto del formulario en la lista de ítems. Devuelve { items, errores }. */
export function leerItems(texto) {
  const items = [];
  const errores = [];
  const lineas = String(texto || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lineas.length > MAX_LINEAS_ITEMS) {
    errores.push("Hay más de " + MAX_LINEAS_ITEMS + " ítems.");
    return { items, errores };
  }
  lineas.forEach((linea, i) => {
    const partes = linea.split("|").map((p) => p.trim());
    if (partes.length < 2 || !partes[0] || !partes[1]) {
      errores.push("Línea " + (i + 1) + ": escribe «clave | texto | opción; opción».");
      return;
    }
    if (partes.length === 2) { items.push({ clave: partes[0], texto: partes[1], opciones: [] }); return; }
    const opciones = partes[partes.length - 1].split(";").map((o) => o.trim()).filter(Boolean);
    items.push({ clave: partes[0], texto: partes.slice(1, -1).join(" | "), opciones });
  });
  return { items, errores };
}

// ---------------------------------------------------------------------------
// Pantalla

/**
 * Monta la pantalla «Tests». `contexto` es el ContextoProceso de la oleada 2:
 * obtenerConfig, suscribirConfig, proceso, suscribirDatos, escritor, rol, ahora, nuevoId, crearAyudaInmediata.
 * Devuelve { repintar, destruir }.
 */
export function montarInstrumentos(contenedor, contexto) {
  const doc = contenedor.ownerDocument;
  let destruido = false;
  let mensaje = "";
  let mensajeError = false;
  let nodoError = null;
  let abierta = "";          // id de la aplicación abierta: solo una a la vez
  let formulario = null;     // { tipo, ... }

  const proceso = () => {
    const p = typeof contexto.proceso === "function" ? contexto.proceso() : null;
    return p && typeof p === "object" ? p : {};
  };
  const lista = (clave) => {
    const l = proceso()[clave];
    return Array.isArray(l) ? l.filter((x) => esObjeto(x)) : [];
  };
  const config = () => normalizarConfig(typeof contexto.obtenerConfig === "function" ? contexto.obtenerConfig() : {});
  const ahora = () => {
    const a = typeof contexto.ahora === "function" ? contexto.ahora() : new Date();
    return a instanceof Date && !Number.isNaN(a.getTime()) ? a : new Date();
  };
  const t = (texto) => conPsicologo(texto === undefined || texto === null ? "" : String(texto), config().psicologo);
  const nuevo = (prefijo) => (typeof contexto.nuevoId === "function" ? contexto.nuevoId(prefijo) : nuevoId(prefijo));
  const esPsicologo = () => typeof contexto.rol === "function" && contexto.rol() === "psicologo";
  const quien = () => (esPsicologo() ? "psicologo" : "persona");
  const instrumentoDe = (a) => lista("instrumento").find((i) => i.id === a.instrumento_id) || null;

  async function guardar(coleccion, registro, accion) {
    const r = await contexto.escritor.guardar(coleccion, registro, accion);
    if (!r || r.ok !== true) throw new ErrorGuardar(r && r.errores);
    return r.registro || registro;
  }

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

  function revisar(prueba) {
    if (!prueba.ok) throw new ErrorGuardar(prueba.errores);
    return prueba.registro;
  }

  // ----- acciones sobre una aplicación -----

  async function cambiarEstado(a, destino, accion, texto) {
    if (!transicionAplicacion(a.estado, destino, quien())) throw new ErrorGuardar(["Ese paso no está disponible."]);
    await guardar("aplicacion_test", { ...a, estado: destino }, accion);
    mensaje = texto;
  }

  async function guardarRespuestas(a, ins, form, terminar) {
    const items = ins && Array.isArray(ins.items) ? ins.items : [];
    const respuestas = [];
    for (const it of items) {
      const v = String(form.resp[it.clave] || "").trim();
      if (v) respuestas.push({ clave: it.clave, respuesta: v });
    }
    if (terminar && respuestas.length < items.length) {
      throw new ErrorGuardar(["Faltan respuestas. Responde todas o guarda un borrador."]);
    }
    let destino = a.estado;
    if (terminar) {
      destino = "respondida";
      if (!transicionAplicacion(a.estado, destino, form.quien)) throw new ErrorGuardar(["Ese paso no está disponible."]);
    }
    const registro = {
      ...a,
      respuestas,
      estado: destino,
      ingresado_por: form.quien === "persona" ? "" : form.quien,
      fecha_respuesta: terminar ? hoy(ahora()) : a.fecha_respuesta,
    };
    revisarTextoLibre(contexto, doc, "instrumentos", respuestas.map((x) => x.respuesta));
    revisar(validarAplicacion(registro, ins));
    await guardar("aplicacion_test", registro, terminar ? "responder_test" : "borrador_test");
    formulario = null;
    abierta = terminar ? a.id : abierta;
    mensaje = terminar
      ? "Respuestas guardadas. La aplicación no las suma ni las interpreta."
      : "Borrador guardado.";
  }

  async function marcarAplicado(a, ins) {
    if (!transicionAplicacion(a.estado, "respondida", quien())) throw new ErrorGuardar(["Ese paso no está disponible."]);
    const registro = { ...a, estado: "respondida", fecha_respuesta: hoy(ahora()), ingresado_por: "psicologo" };
    revisar(validarAplicacion(registro, ins));
    await guardar("aplicacion_test", registro, "aplicar_test");
    mensaje = "Aplicación anotada.";
  }

  async function guardarResultado(a, ins, v) {
    if (!transicionAplicacion(a.estado, "con_resultado", "psicologo")) throw new ErrorGuardar(["Ese paso no está disponible."]);
    const registro = {
      ...a,
      estado: "con_resultado",
      resultado_psicologo: v.lectura,
      valor_psicologo: v.valor,
      valor_psicologo_nota: v.nota,
      mostrar_valor_a_persona: v.mostrar ? "si" : "",
    };
    revisarTextoLibre(contexto, doc, "instrumentos", v.lectura, v.nota);
    revisar(validarAplicacion(registro, ins));
    await guardar("aplicacion_test", registro, "resultado_test");
    formulario = null;
    abierta = a.id;
    mensaje = "Resultado anotado.";
  }

  async function asignar(v) {
    const ins = lista("instrumento").find((i) => i.id === v.instrumento);
    if (!ins) throw new ErrorGuardar(["Elige un instrumento."]);
    const creado = ahora().toISOString();
    const registro = {
      id: nuevo("ap_"), creado, autor: "psicologo",
      instrumento_id: ins.id, cita_id: "", sesion_id: "",
      modo: v.modo, fecha_asignada: v.fecha, fecha_respuesta: "", estado: "asignada",
      respuestas: [], resultado_psicologo: "", valor_psicologo: "", valor_psicologo_nota: "",
      mostrar_valor_a_persona: "", ingresado_por: "", documento_id: "",
    };
    revisar(validarAplicacion(registro, ins));
    await guardar("aplicacion_test", registro, "asignar_test");
    formulario = null;
    mensaje = "Cuestionario asignado.";
  }

  async function cargarInstrumento(v) {
    const lectura = leerItems(v.items);
    if (lectura.errores.length) throw new ErrorGuardar(lectura.errores);
    const registro = {
      id: nuevo("in_"), creado: ahora().toISOString(), autor: "psicologo",
      nombre: v.nombre, sigla: v.sigla, edicion: v.edicion, referencia: v.referencia,
      licencia: v.licencia, licencia_nota: v.licenciaNota,
      solo_ficha: v.ficha ? "si" : "", items: lectura.items, instrucciones: v.instrucciones,
      permite_en_casa: v.enCasa ? "si" : "", pregunta_sensible: v.sensible ? "si" : "",
    };
    revisar(validarInstrumento(registro));
    await guardar("instrumento", registro, "cargar_instrumento");
    formulario = null;
    mensaje = "Instrumento guardado.";
  }

  async function anotarPapel(v) {
    const creado = ahora().toISOString();
    const ficha = {
      id: nuevo("in_"), creado, autor: "persona",
      nombre: v.nombre, sigla: v.sigla, solo_ficha: "si", items: [], licencia: "por_verificar",
    };
    const fichaOk = revisar(validarInstrumento(ficha));
    const registro = {
      id: nuevo("ap_"), creado, autor: "persona",
      instrumento_id: fichaOk.id, cita_id: "", sesion_id: "",
      modo: "en_consulta", fecha_asignada: "", fecha_respuesta: v.fecha, estado: "respondida",
      respuestas: [], resultado_psicologo: "", valor_psicologo: "", valor_psicologo_nota: "",
      mostrar_valor_a_persona: "", ingresado_por: "", documento_id: "",
    };
    revisar(validarAplicacion(registro, fichaOk));
    await guardar("instrumento", fichaOk, "anotar_ficha_test");
    await guardar("aplicacion_test", registro, "anotar_test_papel");
    formulario = null;
    mensaje = "Anotado. La lectura la hace {psicologo}.";
  }

  // ----- formularios -----

  function formularioRespuestas(raiz, f) {
    const a = lista("aplicacion_test").find((x) => x.id === f.id);
    const ins = a ? instrumentoDe(a) : null;
    if (!a || !ins) { formulario = null; return; }
    const caja = el(doc, "section", "aviso-neutro pro-formulario");
    agregar(caja, el(doc, "h3", "pro-subtitulo", ins.nombre), el(doc, "p", "nota", t(TEXTO_ELIGIO)));
    if (ins.instrucciones) agregar(caja, el(doc, "p", "pro-instrucciones", ins.instrucciones));
    agregar(caja, el(doc, "p", "nota", t(TEXTOS.test_aviso)));
    if (f.quien === "persona_en_sesion" && !esPsicologo()) agregar(caja, el(doc, "p", "nota", t(TEXTO_EN_SESION)));

    for (const it of ins.items) {
      const bloque = el(doc, "fieldset", "pro-item");
      bloque.setAttribute("data-clave", it.clave);
      agregar(bloque, el(doc, "legend", "pro-pregunta", it.texto));
      if (Array.isArray(it.opciones) && it.opciones.length) {
        const grupo = el(doc, "div", "pro-opciones");
        grupo.setAttribute("role", "group");
        grupo.setAttribute("aria-label", it.texto);
        const botonesGrupo = [];
        const marcar = () => {
          for (const [b, op] of botonesGrupo) {
            const activa = f.resp[it.clave] === op;
            b.setAttribute("aria-pressed", activa ? "true" : "false");
            b.className = activa ? "pro-opcion pro-opcion-activa" : "pro-opcion";
          }
        };
        for (const op of it.opciones) {
          const b = boton(doc, op, "pro-opcion", () => { f.resp[it.clave] = op; marcar(); });
          botonesGrupo.push([b, op]);
          grupo.appendChild(b);
        }
        marcar();
        bloque.appendChild(grupo);
      } else {
        const area = areaTexto(doc, f.resp[it.clave] || "", (v) => { f.resp[it.clave] = v; }, 500);
        area.setAttribute("aria-label", it.texto);
        bloque.appendChild(area);
      }
      caja.appendChild(bloque);
    }

    const barra = el(doc, "div", "pro-acciones");
    agregar(barra,
      boton(doc, "Guardar borrador", "pro-boton-suave", () => ejecutar(() => guardarRespuestas(a, ins, f, false))),
      boton(doc, "Terminar y guardar", "btn pro-btn", () => ejecutar(() => guardarRespuestas(a, ins, f, true))),
      boton(doc, "Cancelar", "pro-boton-suave", () => { formulario = null; mensaje = ""; pintar(); }));
    caja.appendChild(barra);
    raiz.appendChild(caja);
  }

  function formularioResultado(raiz, f) {
    const a = lista("aplicacion_test").find((x) => x.id === f.id);
    const ins = a ? instrumentoDe(a) : null;
    if (!a || !ins) { formulario = null; return; }
    const v = f.v;
    const caja = el(doc, "section", "aviso-neutro pro-formulario");
    agregar(caja,
      el(doc, "h3", "pro-subtitulo", "Anotar resultado: " + ins.nombre),
      el(doc, "p", "nota", t(TEXTOS.resultado_anotado)),
      campo(doc, t("Lectura de {psicologo}"), areaTexto(doc, v.lectura, (x) => { v.lectura = x; }, 4000)),
      campo(doc, "Valor que decides anotar (opcional)", entrada(doc, "text", v.valor, (x) => { v.valor = x; }, 40)),
      campo(doc, "Qué es y en qué escala", entrada(doc, "text", v.nota, (x) => { v.nota = x; }, 200)),
      casilla(doc, "Mostrar el valor a la persona", v.mostrar, (x) => { v.mostrar = x; }));
    const barra = el(doc, "div", "pro-acciones");
    agregar(barra,
      boton(doc, "Guardar resultado", "btn pro-btn", () => ejecutar(() => guardarResultado(a, ins, v))),
      boton(doc, "Cancelar", "pro-boton-suave", () => { formulario = null; mensaje = ""; pintar(); }));
    caja.appendChild(barra);
    raiz.appendChild(caja);
  }

  function formularioAsignar(raiz, f) {
    const v = f.v;
    const instrumentos = lista("instrumento");
    const caja = el(doc, "section", "aviso-neutro pro-formulario");
    agregar(caja, el(doc, "h3", "pro-subtitulo", "Asignar un cuestionario"));
    if (!instrumentos.length) {
      agregar(caja, el(doc, "p", "nota", "Primero carga un instrumento."),
        boton(doc, "Cancelar", "pro-boton-suave", () => { formulario = null; pintar(); }));
      raiz.appendChild(caja);
      return;
    }
    if (!instrumentos.some((i) => i.id === v.instrumento)) v.instrumento = instrumentos[0].id;
    const ins = instrumentos.find((i) => i.id === v.instrumento);
    const casa = puedeResponderEnCasa(ins);
    if (!casa && v.modo === "en_casa") v.modo = "en_consulta";
    const modos = casa ? [["en_consulta", ROTULO_MODO.en_consulta], ["en_casa", ROTULO_MODO.en_casa]] : [["en_consulta", ROTULO_MODO.en_consulta]];
    agregar(caja,
      campo(doc, "Instrumento", selector(doc, instrumentos.map((i) => [i.id, i.nombre]), v.instrumento, (x) => { v.instrumento = x; pintar(); })),
      campo(doc, "Dónde se responde", selector(doc, modos, v.modo, (x) => { v.modo = x; })),
      campo(doc, "Fecha", entrada(doc, "date", v.fecha, (x) => { v.fecha = x; })));
    if (!casa) agregar(caja, el(doc, "p", "nota", ins.pregunta_sensible === "si" ? t(TEXTOS.test_sensible_en_consulta) : TEXTO_EN_CONSULTA));
    const barra = el(doc, "div", "pro-acciones");
    agregar(barra,
      boton(doc, "Asignar", "btn pro-btn", () => ejecutar(() => asignar(v))),
      boton(doc, "Cancelar", "pro-boton-suave", () => { formulario = null; mensaje = ""; pintar(); }));
    caja.appendChild(barra);
    raiz.appendChild(caja);
  }

  function formularioCargar(raiz, f) {
    const v = f.v;
    const caja = el(doc, "section", "aviso-neutro pro-formulario");
    agregar(caja,
      el(doc, "h3", "pro-subtitulo", "Cargar un instrumento"),
      el(doc, "p", "nota", "La aplicación no trae instrumentos de fábrica ni claves de calificación. Las opciones son rótulos, sin número."),
      campo(doc, "Nombre", entrada(doc, "text", v.nombre, (x) => { v.nombre = x; }, 200)),
      campo(doc, "Sigla", entrada(doc, "text", v.sigla, (x) => { v.sigla = x; }, 200)),
      campo(doc, "Edición, idioma y adaptación", entrada(doc, "text", v.edicion, (x) => { v.edicion = x; }, 200)),
      campo(doc, "Referencia", entrada(doc, "text", v.referencia, (x) => { v.referencia = x; }, 300)),
      campo(doc, "Licencia", selector(doc, LICENCIAS.map((l) => [l, ROTULO_LICENCIA[l]]), v.licencia, (x) => { v.licencia = x; })),
      campo(doc, "Condiciones de la licencia", entrada(doc, "text", v.licenciaNota, (x) => { v.licenciaNota = x; }, 200)),
      campo(doc, "Instrucciones", areaTexto(doc, v.instrucciones, (x) => { v.instrucciones = x; }, 4000)),
      casilla(doc, "Es una ficha sin ítems (para anotar un test hecho en papel)", v.ficha, (x) => { v.ficha = x; if (x) { v.enCasa = false; v.items = ""; } pintar(); }),
      casilla(doc, "Alguna pregunta es sobre hacerse daño (solo se responde en consulta)", v.sensible, (x) => {
        v.sensible = x;
        if (x) v.enCasa = false;
        pintar();
      }));
    if (!v.sensible && !v.ficha) {
      agregar(caja, casilla(doc, "Se puede responder en casa", v.enCasa, (x) => { v.enCasa = x; }));
    }
    if (!v.ficha) {
      agregar(caja,
        campo(doc, "Ítems, uno por línea: clave | texto | opción; opción", areaTexto(doc, v.items, (x) => { v.items = x; })));
    }
    const barra = el(doc, "div", "pro-acciones");
    agregar(barra,
      boton(doc, "Guardar instrumento", "btn pro-btn", () => ejecutar(() => cargarInstrumento(v))),
      boton(doc, "Cancelar", "pro-boton-suave", () => { formulario = null; mensaje = ""; pintar(); }));
    caja.appendChild(barra);
    raiz.appendChild(caja);
  }

  function formularioPapel(raiz, f) {
    const v = f.v;
    const caja = el(doc, "section", "aviso-neutro pro-formulario");
    agregar(caja,
      el(doc, "h3", "pro-subtitulo", "Anotar un test hecho en papel"),
      el(doc, "p", "nota", t("Se guarda solo el nombre y la fecha. La lectura la hace {psicologo}.")),
      campo(doc, "Nombre del test", entrada(doc, "text", v.nombre, (x) => { v.nombre = x; }, 200)),
      campo(doc, "Sigla", entrada(doc, "text", v.sigla, (x) => { v.sigla = x; }, 200)),
      campo(doc, "Fecha en que lo hiciste", entrada(doc, "date", v.fecha, (x) => { v.fecha = x; })));
    const barra = el(doc, "div", "pro-acciones");
    agregar(barra,
      boton(doc, "Guardar", "btn pro-btn", () => ejecutar(() => anotarPapel(v))),
      boton(doc, "Cancelar", "pro-boton-suave", () => { formulario = null; mensaje = ""; pintar(); }));
    caja.appendChild(barra);
    raiz.appendChild(caja);
  }

  // ----- tarjetas -----

  function nombreDe(ins) {
    if (!ins) return "Cuestionario";
    return ins.sigla && ins.sigla !== ins.nombre ? ins.nombre + " (" + ins.sigla + ")" : ins.nombre;
  }

  function fechaDe(a) {
    const f = a.fecha_respuesta || a.fecha_asignada || String(a.creado || "").slice(0, 10);
    return fechaLarga(f);
  }

  function ayudaInmediata() {
    if (typeof contexto.crearAyudaInmediata === "function") {
      const n = contexto.crearAyudaInmediata();
      if (n) return n;
    }
    return el(doc, "p", "nota", t(TEXTOS.ayuda_inmediata));
  }

  function accionesDe(a, ins) {
    const acc = [];
    const enCasa = a.modo === "en_casa";
    const conItems = !!ins && Array.isArray(ins.items) && ins.items.length > 0;
    const casable = !!ins && puedeResponderEnCasa(ins);
    const sensible = !!ins && ins.pregunta_sensible === "si";
    const abrirRespuestas = (quienResponde) => () => {
      const resp = {};
      for (const r of Array.isArray(a.respuestas) ? a.respuestas : []) resp[r.clave] = r.respuesta;
      formulario = { tipo: "respuestas", id: a.id, quien: quienResponde, resp };
      mensaje = "";
      pintar();
    };
    const anular = () => botonDosToques(doc, "Anular", "Toca otra vez para anular", () => ejecutar(() => cambiarEstado(a, "anulada", "anular_test", "Cuestionario anulado.")));

    if (esPsicologo()) {
      if (a.estado === "asignada" && !enCasa && conItems) {
        acc.push(boton(doc, "Ingresar respuestas", "pro-boton-suave", abrirRespuestas("psicologo")));
        acc.push(boton(doc, "Ingresar respuestas escritas por la persona en la sesión", "pro-boton-suave", abrirRespuestas("persona_en_sesion")));
      }
      if (a.estado === "asignada" && !enCasa && ins && ins.solo_ficha === "si") {
        acc.push(boton(doc, "Marcar como aplicado", "pro-boton-suave", () => ejecutar(() => marcarAplicado(a, ins))));
      }
      if ((a.estado === "respondida" || a.estado === "entregada") && ins) {
        acc.push(boton(doc, "Anotar resultado", "pro-boton-suave", () => {
          formulario = {
            tipo: "resultado", id: a.id,
            v: { lectura: a.resultado_psicologo || "", valor: a.valor_psicologo || "", nota: a.valor_psicologo_nota || "", mostrar: a.mostrar_valor_a_persona === "si" },
          };
          mensaje = "";
          pintar();
        }));
      }
      if (["asignada", "aceptada", "respondida", "entregada"].includes(a.estado)) acc.push(anular());
      return acc;
    }

    // Persona
    if (a.estado === "asignada" && enCasa && casable) {
      acc.push(boton(doc, "Aceptar", "btn pro-btn", () => ejecutar(() => cambiarEstado(a, "aceptada", "aceptar_test", "Cuestionario aceptado. Cuando quieras, respóndelo."))));
    }
    if (a.estado === "aceptada" && enCasa && casable) {
      acc.push(boton(doc, "Responder", "btn pro-btn", abrirRespuestas("persona")));
    }
    if (a.estado === "asignada" && !enCasa && conItems && !sensible) {
      acc.push(boton(doc, "Responder en la sesión", "pro-boton-suave", abrirRespuestas("persona_en_sesion")));
    }
    if (a.estado === "respondida" && enCasa) {
      acc.push(boton(doc, "Marcar para entregar", "btn pro-btn", () => ejecutar(() => cambiarEstado(a, "entregada", "entregar_test", "Marcado para entregar."))));
    }
    if (["asignada", "aceptada", "respondida"].includes(a.estado)) acc.push(anular());
    return acc;
  }

  function tarjeta(a) {
    const ins = instrumentoDe(a);
    const cfg = config();
    const rol = esPsicologo() ? "psicologo" : "persona";
    const abiertaAhora = abierta === a.id;
    const card = el(doc, "article", "pro-tarjeta pro-test");
    card.setAttribute("data-id", a.id);

    const cab = el(doc, "div", "pro-cabecera");
    agregar(cab,
      el(doc, "h3", "pro-subtitulo", nombreDe(ins)),
      el(doc, "p", "pro-estado", ROTULO_ESTADO[a.estado] || "Sin estado"),
      el(doc, "p", "nota", (ROTULO_MODO[a.modo] || "") + " · " + fechaDe(a)));
    card.appendChild(cab);

    // Avisos de seguridad que no dependen de abrir la tarjeta.
    const sensible = !!ins && ins.pregunta_sensible === "si";
    if (a.estado === "asignada" || a.estado === "aceptada") {
      if (sensible) card.appendChild(el(doc, "p", "aviso-neutro", t(TEXTOS.test_sensible_en_consulta)));
      else if (a.modo === "en_consulta" || (ins && !puedeResponderEnCasa(ins))) card.appendChild(el(doc, "p", "nota", TEXTO_EN_CONSULTA));
    }
    if (a.modo === "en_casa" && (a.estado === "respondida" || a.estado === "entregada")) {
      card.appendChild(ayudaInmediata());
      if (a.estado === "respondida") card.appendChild(el(doc, "p", "nota", t(TEXTO_ENTREGA)));
    }

    const barra = el(doc, "div", "pro-acciones");
    barra.appendChild(boton(doc, abiertaAhora ? "Cerrar" : "Abrir", "pro-boton-suave", () => {
      abierta = abiertaAhora ? "" : a.id;
      mensaje = "";
      pintar();
    }));
    for (const b of accionesDe(a, ins)) barra.appendChild(b);
    card.appendChild(barra);

    if (abiertaAhora) {
      const detalle = el(doc, "div", "pro-detalle");
      if (ins && ins.instrucciones) agregar(detalle, el(doc, "p", "pro-instrucciones", ins.instrucciones));
      if (ins) agregar(detalle, el(doc, "p", "nota", t(TEXTO_ELIGIO)));
      if ((a.estado === "respondida" || a.estado === "entregada" || a.estado === "con_resultado") && ins) {
        const lecturas = Array.isArray(a.respuestas) ? a.respuestas : [];
        if (lecturas.length) {
          const ul = el(doc, "ul", "pro-respuestas");
          for (const r of lecturas) {
            const item = ins.items.find((x) => x.clave === r.clave);
            ul.appendChild(el(doc, "li", "", (item ? item.texto : r.clave) + " — " + r.respuesta));
          }
          agregar(detalle, el(doc, "p", "pro-rotulo", "Respuestas, tal como se escribieron"), ul);
        }
      }
      if (a.estado === "con_resultado") {
        const v = vistaResultado(a, cfg, rol);
        if (v.lineas.length) {
          for (const l of v.lineas) detalle.appendChild(el(doc, "p", "pro-resultado", l));
          detalle.appendChild(el(doc, "p", "nota", "Fecha: " + fechaDe(a)));
        } else if (rol === "persona") {
          detalle.appendChild(el(doc, "p", "nota", t(TEXTO_RESULTADO_SIN_VER)));
        }
        if (rol === "psicologo") {
          detalle.appendChild(el(doc, "p", "nota", a.mostrar_valor_a_persona === "si"
            ? "La persona ve este valor."
            : "La persona no ve el valor."));
        }
      }
      card.appendChild(detalle);
    }
    return card;
  }

  // ----- pantalla -----

  const raiz = el(doc, "div", "pro-vista pro-tests");
  contenedor.appendChild(raiz);

  function pintar() {
    if (destruido) return;
    conFocoConservado(raiz, pintarBase);
  }

  function pintarBase() {
    if (destruido) return;
    vaciar(raiz);
    agregar(raiz,
      el(doc, "h2", "pro-titulo", "Tests"),
      el(doc, "p", "muted", t(TEXTO_ELIGIO)),
      el(doc, "p", "nota", TEXTO_SIN_ALERTAS));
    nodoError = null;
    if (mensaje) {
      const m = nodoMensaje(doc, t(mensaje), mensajeError);
      if (mensajeError) nodoError = m;
      raiz.appendChild(m);
    }

    const barra = el(doc, "div", "pro-acciones");
    if (esPsicologo()) {
      agregar(barra,
        boton(doc, "Cargar un instrumento", "pro-boton-suave", () => {
          formulario = { tipo: "cargar", v: { nombre: "", sigla: "", edicion: "", referencia: "", licencia: "por_verificar", licenciaNota: "", instrucciones: "", ficha: false, enCasa: false, sensible: false, items: "" } };
          mensaje = "";
          pintar();
        }),
        boton(doc, "Asignar un cuestionario", "btn pro-btn", () => {
          formulario = { tipo: "asignar", v: { instrumento: "", modo: "en_consulta", fecha: hoy(ahora()) } };
          mensaje = "";
          pintar();
        }));
    } else {
      barra.appendChild(boton(doc, "Anotar un test hecho en papel", "pro-boton-suave", () => {
        formulario = { tipo: "papel", v: { nombre: "", sigla: "", fecha: hoy(ahora()) } };
        mensaje = "";
        pintar();
      }));
    }
    raiz.appendChild(barra);

    if (formulario) {
      if (formulario.tipo === "respuestas") formularioRespuestas(raiz, formulario);
      else if (formulario.tipo === "resultado") formularioResultado(raiz, formulario);
      else if (formulario.tipo === "asignar") formularioAsignar(raiz, formulario);
      else if (formulario.tipo === "cargar") formularioCargar(raiz, formulario);
      else if (formulario.tipo === "papel") formularioPapel(raiz, formulario);
    }

    const aplicaciones = lista("aplicacion_test")
      .slice()
      .sort((x, y) => {
        const fx = String(x.fecha_respuesta || x.fecha_asignada || x.creado || "");
        const fy = String(y.fecha_respuesta || y.fecha_asignada || y.creado || "");
        return fx < fy ? 1 : fx > fy ? -1 : 0;
      });
    const sec = el(doc, "section", "pro-seccion");
    if (!aplicaciones.length) {
      pintarVacio(doc, sec, TEXTO_VACIO, esPsicologo()
        ? "Aquí aparecen los cuestionarios que asignes y los tests que anotes."
        : t("Aquí aparecen los cuestionarios que {psicologo} asigne y los tests en papel que anotes."));
    }
    for (const a of aplicaciones) sec.appendChild(tarjeta(a));
    raiz.appendChild(sec);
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

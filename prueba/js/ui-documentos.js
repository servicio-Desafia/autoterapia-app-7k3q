// ui-documentos.js · Pantalla «Documentos» (especificación de proceso, 3.10).
// Guarda en este aparato los papeles del proceso: PDF, JPG, PNG y texto, hasta 10 MB.
// Todo texto entra con textContent. Sin red: los archivos nunca salen del aparato.
// La aplicación no lee ni interpreta el contenido de los archivos: solo guarda, muestra y borra.
// Importar este archivo no hace nada: solo declara funciones.

import { conPsicologo } from "./datos.js";
import { hoy, nuevoId, normalizarConfig } from "./logica.js";
import { validarDocumento, CLASES_DOCUMENTO } from "./proceso.js";
import { MAX_BYTES_ADJUNTO, TIPOS_ADJUNTO } from "./adjuntos.js";
import { revisarTextoLibre } from "./ui-crisis.js";
import { conFocoConservado } from "./accesible.js";

export const TEXTO_SOLO_AQUI = "Se guarda solo en este aparato.";
export const TEXTO_SIN_RESPALDO = "No va en el respaldo normal.";
export const TEXTO_SIN_PERMISO =
  "Un documento no sale en un paquete para {psicologo} si no tiene tu permiso.";
export const TEXTO_TIPOS = "Se aceptan PDF, JPG, PNG y texto, de hasta 10 MB.";
export const TEXTO_VACIO = "Aún no hay documentos.";
export const TEXTO_SIN_ARCHIVO =
  "El archivo no está en este aparato. Puede que lo hayas restaurado desde un respaldo normal, que no lo incluye.";
export const TEXTO_NO_CONTENIDO = "La aplicación no lee el contenido de tus documentos.";

const TIEMPO_DOBLE_TOQUE_MS = 4000;
const TIEMPO_URL_MS = 60000;

const PALABRAS_CLASE = {
  acuerdo_escrito: "Acuerdo escrito",
  consentimiento: "Consentimiento",
  material_psicologo: "Material de {psicologo}",
  entrega: "Entrega",
  resultado_test: "Resultado de test",
  otro: "Otro",
};

const EXTENSIONES = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", txt: "text/plain" };

const ERRORES_ADJUNTO = {
  TIPO_NO_PERMITIDO: "Solo se guardan PDF, JPG, PNG y texto.",
  ADJUNTO_DEMASIADO_GRANDE: "El archivo pesa más de 10 MB.",
  ADJUNTO_INVALIDO: "El archivo está vacío o no se pudo leer.",
  SIN_ESPACIO: "No hay espacio suficiente en este aparato. Libera espacio o elimina algún documento.",
  SIN_INDEXEDDB: "Este navegador no permite guardar archivos aquí.",
};

class ErrorDocumento extends Error {
  constructor(mensaje) {
    super("DOCUMENTO_RECHAZADO");
    this.mensaje = mensaje;
  }
}

function textoError(err) {
  if (err instanceof ErrorDocumento) return err.mensaje;
  const codigo = err && err.message;
  if (typeof codigo === "string" && Object.prototype.hasOwnProperty.call(ERRORES_ADJUNTO, codigo)) return ERRORES_ADJUNTO[codigo];
  return "No se pudo completar la acción. Intenta de nuevo.";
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

function selector(doc, opciones, valor, alCambiar) {
  const s = el(doc, "select", "pro-entrada");
  for (const [v, texto] of opciones) {
    const o = el(doc, "option", null, texto);
    o.value = v;
    s.appendChild(o);
  }
  s.value = valor;
  s.addEventListener("change", () => alCambiar(s.value));
  return s;
}

function sinReloj(reloj) {
  if (reloj && typeof reloj.unref === "function") reloj.unref();
  return reloj;
}

export function formatoBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return "tamaño desconocido";
  if (n < 1024) return n + " bytes";
  const coma = (x) => x.toFixed(1).replace(".", ",");
  if (n < 1048576) return coma(n / 1024) + " KB";
  if (n < 1073741824) return coma(n / 1048576) + " MB";
  return coma(n / 1073741824) + " GB";
}

/** Tipo permitido del archivo según su tipo declarado o, si viene vacío, su extensión. Cadena vacía si no vale. */
export function tipoDelArchivo(archivo) {
  if (!archivo || typeof archivo !== "object") return "";
  const declarado = typeof archivo.type === "string" ? archivo.type.toLowerCase() : "";
  if (declarado) return TIPOS_ADJUNTO.includes(declarado) ? declarado : "";
  const nombre = typeof archivo.name === "string" ? archivo.name : "";
  const punto = nombre.lastIndexOf(".");
  const ext = punto >= 0 ? nombre.slice(punto + 1).toLowerCase() : "";
  return Object.prototype.hasOwnProperty.call(EXTENSIONES, ext) ? EXTENSIONES[ext] : "";
}

function aHex(buffer) {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------------------------------------------------------------------------
// Pantalla

/**
 * Monta la pantalla Documentos en `contenedor`.
 * Contexto: { proceso, obtenerConfig, suscribirConfig, suscribirDatos, escritor, adjuntos, descargar, ahora, subtle? }.
 * Devuelve { repintar, destruir }.
 */
export function montarDocumentos(contenedor, contexto) {
  const doc = contenedor.ownerDocument;
  const win = doc.defaultView || {};
  const raiz = el(doc, "div", "pro-vista");
  contenedor.appendChild(raiz);

  let destruido = false;
  let mensaje = "";
  let mensajeError = false;
  let nodoError = null;
  let guardando = false;
  let fichas = null; // Map id de adjunto -> { bytes, mime } o null mientras carga
  let uso = null; // { total, uso, cuota }
  let visor = null; // { id, url, titulo }
  const urls = new Set();
  let form = nuevoFormulario();

  const config = () => normalizarConfig(typeof contexto.obtenerConfig === "function" ? contexto.obtenerConfig() : {});
  const t = (texto) => conPsicologo(String(texto), config().psicologo);
  const ahora = () => {
    const a = typeof contexto.ahora === "function" ? contexto.ahora() : new Date();
    return a instanceof Date && !Number.isNaN(a.getTime()) ? a : new Date();
  };
  const proceso = () => {
    const p = typeof contexto.proceso === "function" ? contexto.proceso() : null;
    return p && typeof p === "object" ? p : {};
  };
  const lista = (clave) => {
    const l = proceso()[clave];
    return Array.isArray(l) ? l.filter((x) => x && typeof x === "object") : [];
  };

  function nuevoFormulario() {
    return { archivo: null, titulo: "", clase: "otro", fecha: "", nota: "", vinculo: "" };
  }

  // ----- URLs temporales: toda dirección creada se revoca -----

  function crearUrl(blob) {
    const url = win.URL.createObjectURL(blob);
    urls.add(url);
    return url;
  }
  function revocar(url) {
    if (!urls.has(url)) return;
    urls.delete(url);
    try { win.URL.revokeObjectURL(url); } catch (_) { /* nada */ }
  }
  function cerrarVisor() {
    if (visor) revocar(visor.url);
    visor = null;
  }

  // ----- lectura del espacio y de los archivos -----

  async function leerEspacio() {
    const adj = contexto.adjuntos;
    if (!adj || typeof adj.listar !== "function") { fichas = new Map(); uso = null; return; }
    const filas = await adj.listar();
    fichas = new Map();
    let total = 0;
    for (const f of Array.isArray(filas) ? filas : []) {
      if (!f || typeof f.id !== "string") continue;
      fichas.set(f.id, f);
      if (Number.isFinite(f.bytes)) total += f.bytes;
    }
    let cuota = { uso: null, cuota: null };
    try {
      if (typeof adj.cuota === "function") cuota = await adj.cuota();
      else if (win.navigator && win.navigator.storage && typeof win.navigator.storage.estimate === "function") {
        const est = await win.navigator.storage.estimate();
        cuota = { uso: Number.isFinite(est && est.usage) ? est.usage : null, cuota: Number.isFinite(est && est.quota) ? est.quota : null };
      }
    } catch (_) { /* el navegador no informa */ }
    uso = { total, uso: cuota && Number.isFinite(cuota.uso) ? cuota.uso : null, cuota: cuota && Number.isFinite(cuota.cuota) ? cuota.cuota : null };
  }

  async function refrescar() {
    try { await leerEspacio(); } catch (_) { fichas = null; uso = null; if (!mensaje) { mensaje = "No se pudo leer el espacio de los documentos."; mensajeError = true; } }
    if (!destruido) pintar();
  }

  function ejecutar(fn) {
    mensaje = "";
    mensajeError = false;
    return Promise.resolve()
      .then(fn)
      .then(() => {}, (err) => { mensaje = textoError(err); mensajeError = true; })
      .then(() => refrescar())
      .then(() => { if (!destruido && mensajeError) llevarFoco(nodoError); });
  }

  // ----- acciones -----

  function elegirArchivo(archivo) {
    form.archivo = archivo || null;
    if (archivo && !form.titulo) {
      const nombre = typeof archivo.name === "string" ? archivo.name : "";
      const punto = nombre.lastIndexOf(".");
      form.titulo = (punto > 0 ? nombre.slice(0, punto) : nombre).slice(0, 200);
    }
    mensaje = "";
    pintar();
  }

  async function calcularHuella(archivo) {
    const subtle = contexto.subtle || (win.crypto && win.crypto.subtle) || (globalThis.crypto && globalThis.crypto.subtle);
    if (!subtle || typeof archivo.arrayBuffer !== "function") throw new ErrorDocumento("Este navegador no permite calcular la huella del archivo.");
    return aHex(await subtle.digest("SHA-256", await archivo.arrayBuffer()));
  }

  async function agregarDocumento() {
    const v = form;
    // Crisis: título y nota se revisan antes de guardar; no bloquea el guardado.
    revisarTextoLibre(contexto, doc, "documentos", v.titulo, v.nota);
    const archivo = v.archivo;
    if (!archivo) throw new ErrorDocumento("Elige un archivo.");
    const mime = tipoDelArchivo(archivo);
    if (!mime) throw new ErrorDocumento(ERRORES_ADJUNTO.TIPO_NO_PERMITIDO);
    if (!Number.isFinite(archivo.size) || archivo.size <= 0) throw new ErrorDocumento(ERRORES_ADJUNTO.ADJUNTO_INVALIDO);
    if (archivo.size > MAX_BYTES_ADJUNTO) throw new ErrorDocumento(ERRORES_ADJUNTO.ADJUNTO_DEMASIADO_GRANDE);
    if (uso && Number.isFinite(uso.cuota) && Number.isFinite(uso.uso) && uso.uso + archivo.size > uso.cuota) {
      throw new ErrorDocumento(ERRORES_ADJUNTO.SIN_ESPACIO);
    }
    if (!contexto.adjuntos || typeof contexto.adjuntos.guardar !== "function") throw new ErrorDocumento(ERRORES_ADJUNTO.SIN_INDEXEDDB);

    const creado = ahora().toISOString();
    const vinculos = [];
    if (v.vinculo) {
      const corte = v.vinculo.indexOf("|");
      if (corte > 0) vinculos.push({ coleccion: v.vinculo.slice(0, corte), id: v.vinculo.slice(corte + 1) });
    }
    const adjuntoId = nuevoId("aj_");
    const registro = {
      id: nuevoId("dc_"),
      creado,
      autor: "persona",
      titulo: v.titulo.trim(),
      clase: v.clase,
      nombre_archivo: typeof archivo.name === "string" ? archivo.name : "",
      mime,
      bytes: archivo.size,
      huella: await calcularHuella(archivo),
      adjunto_id: adjuntoId,
      vinculos,
      fecha: v.fecha || hoy(ahora()),
      nota: v.nota.trim(),
    };
    const prueba = validarDocumento(registro);
    if (!prueba.ok) throw new ErrorDocumento("No se guardó: " + (prueba.errores[0] || "revisa los datos."));

    await contexto.adjuntos.guardar({ id: adjuntoId, blob: archivo, mime });
    let r;
    try {
      r = await contexto.escritor.guardar("documento", registro, "agregar_documento");
    } catch (err) {
      await quitarAdjunto(adjuntoId);
      throw err;
    }
    if (!r || r.ok !== true) {
      await quitarAdjunto(adjuntoId);
      const errores = r && Array.isArray(r.errores) ? r.errores : [];
      throw new ErrorDocumento(errores.length ? "No se guardó: " + errores[0] : "No se guardó. Revisa los datos.");
    }
    form = nuevoFormulario();
    mensaje = "Documento guardado en este aparato.";
  }

  async function quitarAdjunto(id) {
    try { await contexto.adjuntos.eliminar(id); } catch (_) { /* queda un archivo sin registro; se ve en el espacio usado */ }
  }

  async function eliminarDocumento(d) {
    if (visor && visor.id === d.id) cerrarVisor();
    await contexto.escritor.eliminar("documento", d.id);
    if (d.adjunto_id && contexto.adjuntos && typeof contexto.adjuntos.eliminar === "function") {
      try {
        await contexto.adjuntos.eliminar(d.adjunto_id);
      } catch (_) {
        throw new ErrorDocumento("El documento se quitó de la lista, pero el archivo no se pudo borrar de este aparato.");
      }
    }
    mensaje = "Documento eliminado.";
  }

  async function ver(d) {
    const blob = await contexto.adjuntos.obtener(d.adjunto_id);
    if (!blob) throw new ErrorDocumento(TEXTO_SIN_ARCHIVO);
    cerrarVisor();
    visor = { id: d.id, url: crearUrl(blob), titulo: d.titulo };
  }

  async function abrirTemporal(d) {
    const blob = await contexto.adjuntos.obtener(d.adjunto_id);
    if (!blob) throw new ErrorDocumento(TEXTO_SIN_ARCHIVO);
    const url = crearUrl(blob);
    if (typeof win.open === "function") win.open(url, "_blank", "noopener");
    sinReloj(win.setTimeout(() => revocar(url), TIEMPO_URL_MS));
  }

  async function descargar(d) {
    const blob = await contexto.adjuntos.obtener(d.adjunto_id);
    if (!blob) throw new ErrorDocumento(TEXTO_SIN_ARCHIVO);
    if (typeof contexto.descargar !== "function") throw new ErrorDocumento("Este navegador no permite descargar.");
    contexto.descargar(d.nombre_archivo || "documento", blob);
  }

  /** Botón de dos toques: el primero lo arma y el segundo ejecuta. Se desarma solo a los 4 segundos. */
  function botonDosToques(rotulo, rotuloArmado, accion) {
    const b = boton(doc, rotulo, "peligro-texto", null);
    let armado = false;
    let reloj = 0;
    b.addEventListener("click", () => {
      if (!armado) {
        armado = true;
        b.textContent = rotuloArmado;
        if (typeof win.setTimeout === "function") {
          reloj = sinReloj(win.setTimeout(() => { armado = false; b.textContent = rotulo; }, TIEMPO_DOBLE_TOQUE_MS));
        }
        return undefined;
      }
      if (typeof win.clearTimeout === "function") win.clearTimeout(reloj);
      armado = false;
      b.textContent = rotulo;
      return ejecutar(accion);
    });
    return b;
  }

  // ----- vínculos -----

  function opcionesVinculo() {
    const op = [["", "Sin vincular"]];
    for (const c of lista("cita")) if (typeof c.id === "string") op.push(["cita|" + c.id, "Cita del " + (c.fecha || "") + (c.hora ? " a las " + c.hora : "")]);
    for (const s of lista("sesion_psicologo")) if (typeof s.id === "string") op.push(["sesion_psicologo|" + s.id, "Sesión del " + (s.fecha || "")]);
    for (const f of lista("fase")) if (typeof f.id === "string") op.push(["fase|" + f.id, "Fase: " + (f.titulo || "")]);
    for (const x of lista("tarea")) if (typeof x.id === "string") op.push(["tarea|" + x.id, "Tarea: " + (x.titulo || "")]);
    return op;
  }

  function describirVinculo(v) {
    if (!v || typeof v !== "object") return "";
    const reg = lista(v.coleccion).find((x) => x.id === v.id);
    if (!reg) return "Vinculado a un registro que ya no está";
    if (v.coleccion === "cita") return "Vinculado a la cita del " + (reg.fecha || "");
    if (v.coleccion === "sesion_psicologo") return "Vinculado a la sesión del " + (reg.fecha || "");
    if (v.coleccion === "fase") return "Vinculado a la fase: " + (reg.titulo || "");
    if (v.coleccion === "tarea") return "Vinculado a la tarea: " + (reg.titulo || "");
    return "Vinculado a otro registro";
  }

  // ----- pintado -----

  function textoEspacio() {
    if (!fichas || !uso) return "Calculando el espacio usado…";
    const n = fichas.size;
    let s = (n === 1 ? "1 archivo guardado" : n + " archivos guardados") + ", " + formatoBytes(uso.total) + " en total.";
    if (Number.isFinite(uso.cuota)) {
      s += " El navegador deja usar en total hasta " + formatoBytes(uso.cuota);
      s += Number.isFinite(uso.uso) ? " y ya hay en uso " + formatoBytes(uso.uso) + "." : ".";
    }
    return s;
  }

  function formularioAgregar(padre) {
    const caja = el(doc, "div", "tarjeta pro-formulario");
    agregar(caja, el(doc, "h3", "pro-subtitulo", "Agregar un documento"));
    const archivo = el(doc, "input", "pro-entrada");
    archivo.type = "file";
    archivo.accept = ".pdf,.jpg,.jpeg,.png,.txt,application/pdf,image/jpeg,image/png,text/plain";
    archivo.addEventListener("change", () => elegirArchivo(archivo.files && archivo.files[0]));
    agregar(caja, campo(doc, "Archivo", archivo));
    if (form.archivo) {
      agregar(caja, el(doc, "p", "muted", "Elegido: " + (form.archivo.name || "archivo") + " (" + formatoBytes(form.archivo.size) + ")."));
    }
    agregar(caja,
      campo(doc, "Título", entrada(doc, "text", form.titulo, (x) => { form.titulo = x; }, 200)),
      campo(doc, "Clase", selector(doc, CLASES_DOCUMENTO.map((c) => [c, t(PALABRAS_CLASE[c] || c)]), form.clase, (x) => { form.clase = x; })),
      campo(doc, "Fecha", entrada(doc, "date", form.fecha || hoy(ahora()), (x) => { form.fecha = x; })),
      campo(doc, "Vinculado a", selector(doc, opcionesVinculo(), form.vinculo, (x) => { form.vinculo = x; })),
      campo(doc, "Nota", entrada(doc, "text", form.nota, (x) => { form.nota = x; }, 200)));
    const guardar = boton(doc, "Guardar documento", "btn pro-btn", () => {
      if (guardando) return undefined;
      guardando = true;
      return ejecutar(agregarDocumento).then(() => { guardando = false; }, () => { guardando = false; });
    });
    agregar(caja, guardar);
    padre.appendChild(caja);
  }

  function tarjetaDocumento(d) {
    const tarjeta = el(doc, "div", "tarjeta pro-documento");
    const cabecera = el(doc, "p", null);
    agregar(cabecera, el(doc, "strong", null, d.titulo || "Sin título"), el(doc, "span", "sub", d.fecha || ""));
    agregar(tarjeta, cabecera);
    agregar(tarjeta, el(doc, "p", "muted", (d.nombre_archivo || "archivo") + " · " + formatoBytes(d.bytes)));
    const vinculos = Array.isArray(d.vinculos) ? d.vinculos : [];
    agregar(tarjeta, el(doc, "p", "muted", vinculos.length ? vinculos.map(describirVinculo).join(" · ") : "Sin vincular"));
    if (d.nota) agregar(tarjeta, el(doc, "p", "muted", d.nota));

    const hay = fichas ? fichas.has(d.adjunto_id) : true;
    if (!hay) agregar(tarjeta, el(doc, "p", "nota hint", TEXTO_SIN_ARCHIVO));
    const acciones = el(doc, "div", "pro-acciones");
    if (hay) {
      const esImagen = d.mime === "image/jpeg" || d.mime === "image/png";
      if (esImagen) {
        if (visor && visor.id === d.id) agregar(acciones, boton(doc, "Cerrar", "pro-boton-suave", () => { cerrarVisor(); pintar(); }));
        else agregar(acciones, boton(doc, "Ver", "pro-boton-suave", () => ejecutar(() => ver(d))));
      } else {
        agregar(acciones, boton(doc, "Abrir", "pro-boton-suave", () => ejecutar(() => abrirTemporal(d))));
      }
      agregar(acciones, boton(doc, "Descargar", "pro-boton-suave", () => ejecutar(() => descargar(d))));
    }
    agregar(acciones, botonDosToques("Eliminar documento", "Toca otra vez para eliminar", () => eliminarDocumento(d)));
    agregar(tarjeta, acciones);

    if (visor && visor.id === d.id) {
      const img = el(doc, "img", "pro-imagen");
      img.src = visor.url;
      img.alt = d.titulo || "Documento";
      agregar(tarjeta, img);
    }
    return tarjeta;
  }

  function listaPorClase(padre) {
    const docs = lista("documento");
    if (!docs.length) {
      pintarVacio(doc, padre, TEXTO_VACIO, "Los documentos que agregues con el formulario de arriba quedan en este aparato y se listan aquí por clase.");
      return;
    }
    for (const clase of CLASES_DOCUMENTO) {
      const delGrupo = docs
        .filter((d) => (CLASES_DOCUMENTO.includes(d.clase) ? d.clase : "otro") === clase)
        .sort((a, b) => String(b.fecha || "").localeCompare(String(a.fecha || "")) || String(b.creado || "").localeCompare(String(a.creado || "")));
      if (!delGrupo.length) continue;
      agregar(padre, el(doc, "h3", "pro-subtitulo", t(PALABRAS_CLASE[clase] || clase)));
      for (const d of delGrupo) agregar(padre, tarjetaDocumento(d));
    }
  }

  function pintar() {
    if (destruido) return;
    conFocoConservado(raiz, pintarBase);
  }

  function pintarBase() {
    if (destruido) return;
    if (visor && !lista("documento").some((d) => d.id === visor.id)) cerrarVisor();
    vaciar(raiz);
    agregar(raiz, el(doc, "h2", "pro-titulo", "Documentos"));
    const aviso = el(doc, "div", "aviso-neutro");
    agregar(aviso,
      el(doc, "p", null, TEXTO_SOLO_AQUI + " " + TEXTO_SIN_RESPALDO),
      el(doc, "p", null, t(TEXTO_SIN_PERMISO)),
      el(doc, "p", null, TEXTO_NO_CONTENIDO),
      el(doc, "p", null, TEXTO_TIPOS));
    agregar(raiz, aviso, el(doc, "p", "muted pro-espacio", textoEspacio()));
    nodoError = null;
    if (mensaje) {
      const m = nodoMensaje(doc, mensaje, mensajeError);
      if (mensajeError) nodoError = m;
      raiz.appendChild(m);
    }
    formularioAgregar(raiz);
    listaPorClase(raiz);
  }

  const quitarDatos = typeof contexto.suscribirDatos === "function" ? contexto.suscribirDatos(() => pintar()) : null;
  const quitarConfig = typeof contexto.suscribirConfig === "function" ? contexto.suscribirConfig(() => pintar()) : null;
  pintar();
  refrescar();

  return {
    repintar: () => { refrescar(); },
    destruir() {
      if (destruido) return;
      destruido = true;
      if (typeof quitarDatos === "function") quitarDatos();
      if (typeof quitarConfig === "function") quitarConfig();
      for (const u of Array.from(urls)) revocar(u);
      visor = null;
      vaciar(contenedor);
    },
  };
}

// Reservado para que las pruebas lean los textos de la especificación sin tocar la pantalla.
export const TEXTOS_DOCUMENTOS = Object.freeze({ TEXTO_SOLO_AQUI, TEXTO_SIN_RESPALDO, TEXTO_SIN_PERMISO, TEXTO_TIPOS, TEXTO_VACIO, TEXTO_SIN_ARCHIVO, TEXTO_NO_CONTENIDO });

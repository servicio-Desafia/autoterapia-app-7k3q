// ui-intercambio.js · Recibir la devolución del psicólogo y trasladar los datos entre dos aparatos de la misma persona.
// Especificación del proceso, 3.11 (cierre del ciclo), 4.3 y 4.5. Propietario: integrador de la oleada 3.
// Todo texto entra con textContent y los nodos se crean con createElement. Sin red y sin analítica.
// Importar el módulo no toca el navegador. La frase se pide cada vez y no se guarda.
// La aplicación no interpreta lo recibido: lo valida, lo muestra y lo guarda como propuesta o recepción.

import { conPsicologo } from "./datos.js";
import { normalizarConfig } from "./logica.js";
import { abrir, textoASobre, clasificarDevolucion, MAX_BYTES_SOBRE } from "./paquete.js";
import { LARGO_MINIMO_FRASE, exportarTraslado, abrirTraslado, aplicarTraslado } from "./traslado.js";
import { conFocoConservado } from "./accesible.js";

export const TEXTO_FRASE_NO_SE_GUARDA = "La frase no se guarda. Se pide cada vez.";
export const TEXTO_DEVOLUCION_INTRO =
  "Aquí abres el archivo que te entrega {psicologo}. Todo lo que trae entra como propuesta o como material para leer. Tú decides qué aceptas.";
export const TEXTO_TRASLADO_INTRO =
  "Pasa tus datos del teléfono a la tableta, o al revés, con un archivo cifrado y una frase que tú eliges. Los documentos y los videos no viajan.";
export const TEXTO_NO_URGENCIAS = "Esta pantalla no es un canal de urgencias.";

const ETIQUETAS = {
  recomendacion: "Recomendaciones", cita: "Citas", tarea: "Tareas propuestas", conclusion: "Conclusiones",
  aplicacion_test: "Cuestionarios", documento: "Material para leer", modulo_curso: "Módulos del curso",
  seguimiento: "Seguimientos", sesion_psicologo: "Sesiones", instrumento: "Fichas de cuestionario",
};

const MENSAJES_ERROR = {
  FRASE_INVALIDA: "La frase debe tener al menos " + LARGO_MINIMO_FRASE + " caracteres.",
  DESCIFRADO_FALLIDO: "No se pudo abrir. La frase no es la correcta o el archivo cambió.",
  SOBRE_INVALIDO: "El archivo no es un paquete de esta aplicación.",
  PAQUETE_INVALIDO: "El paquete no tiene la forma esperada.",
  TRASLADO_INVALIDO: "El archivo no es un traslado íntegro.",
  ALMACEN_SIMULADO: "Este aparato no guarda datos reales ahora. No se puede armar el traslado.",
  ALMACEN_INVALIDO: "Este aparato no puede guardar datos ahora.",
};

function el(doc, tag, clase, texto) {
  const e = doc.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined && texto !== null) e.textContent = texto;
  return e;
}
function boton(doc, texto, clase, alClick) {
  const b = el(doc, "button", clase, texto);
  b.type = "button";
  b.addEventListener("click", alClick);
  return b;
}
function campo(doc, rotulo, control) {
  const l = el(doc, "label", "pro-campo");
  l.appendChild(el(doc, "span", "pro-rotulo", rotulo));
  l.appendChild(control);
  return l;
}
function textoError(err) {
  const c = err && err.codigo;
  if (typeof c === "string" && Object.prototype.hasOwnProperty.call(MENSAJES_ERROR, c)) return MENSAJES_ERROR[c];
  return "No se pudo completar. Intenta de nuevo.";
}
const lista = (x) => (Array.isArray(x) ? x : []);

// Mensaje de resultado: el error lleva role alert y se puede enfocar; el aviso de estado lleva role status.
function nodoMensaje(doc, texto, urgente, clase) {
  const m = el(doc, "p", clase, texto);
  if (typeof m.setAttribute !== "function") return m;
  m.setAttribute("role", urgente ? "alert" : "status");
  if (urgente) m.setAttribute("tabindex", "-1");
  return m;
}
function llevarFoco(nodo) {
  if (nodo && typeof nodo.focus === "function") nodo.focus();
}

function base64ABlob(base64, mime, win) {
  const bin = win.atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new win.Blob([bytes], { type: mime });
}

/**
 * Monta la pantalla. Contexto: obtenerConfig, suscribirConfig, proceso, suscribirDatos, escritor, adjuntos, almacen,
 * subtle, descargar(nombre, blob), ahora, crearAyudaInmediata. Devuelve { repintar, destruir }.
 */
export function montarIntercambio(contenedor, contexto) {
  const doc = contenedor.ownerDocument;
  const win = doc.defaultView || globalThis;
  const raiz = el(doc, "div", "pro-vista");
  contenedor.appendChild(raiz);
  let destruido = false;
  // Mensajes de error pintados por bloque y bloque que debe recibir el foco en la próxima pintada.
  const nodosError = { dev: null, exp: null, tras: null };
  let focoError = "";

  const config = () => normalizarConfig(typeof contexto.obtenerConfig === "function" ? contexto.obtenerConfig() : {});
  const t = (x) => conPsicologo(String(x), config().psicologo);
  const subtle = () => contexto.subtle || (win.crypto && win.crypto.subtle);
  const proceso = () => (typeof contexto.proceso === "function" ? contexto.proceso() : {}) || {};

  // Estado de cada bloque. Los archivos y las frases viven solo aquí, en memoria.
  const dev = { archivo: null, frase: "", mensaje: "", revisado: null, resultado: null, ocupado: false };
  const tras = { archivoExp: null, fraseExp: "", mensajeExp: "", archivo: null, frase: "", mensaje: "", resumen: null, paquete: null, ajustes: false, resultado: null, ocupado: false, errorExp: false };

  async function leerTexto(archivo) {
    if (!archivo || archivo.size > MAX_BYTES_SOBRE) throw Object.assign(new Error("GRANDE"), { codigo: "SOBRE_INVALIDO" });
    return archivo.text();
  }

  // ----- devolución -----
  async function abrirDevolucion() {
    dev.mensaje = ""; dev.revisado = null; dev.resultado = null;
    if (!dev.archivo) { dev.mensaje = "Elige el archivo de la devolución."; focoError = "dev"; pintar(); return; }
    if (!dev.frase) { dev.mensaje = "Escribe la frase."; focoError = "dev"; pintar(); return; }
    dev.ocupado = true; pintar();
    try {
      const texto = await leerTexto(dev.archivo);
      const sobre = textoASobre(texto);
      if (sobre.modo !== "frase") { dev.mensaje = "Este archivo se abre con claves emparejadas. Esta versión solo abre archivos con frase."; focoError = "dev"; return; }
      const r = await abrir(sobre, { frase: dev.frase }, subtle(), {});
      if (r.paquete.tipo !== "devolucion") { dev.mensaje = "Este archivo no es una devolución."; focoError = "dev"; return; }
      if (!r.manifiesto.ok) { dev.mensaje = "El contenido no coincide con la lista de control del paquete. No se abrió."; focoError = "dev"; return; }
      dev.revisado = { paquete: r.paquete, clasificado: clasificarDevolucion(r.paquete), secuencia: r.secuencia, huella_sobre: r.huella_sobre };
    } catch (err) {
      dev.mensaje = textoError(err); focoError = "dev";
    } finally {
      dev.frase = ""; dev.ocupado = false;
      if (!destruido) pintar();
    }
  }

  async function guardarDevolucion() {
    const rev = dev.revisado;
    if (!rev || !contexto.escritor) return;
    dev.ocupado = true; dev.mensaje = ""; pintar();
    try {
      const cl = rev.clasificado;
      const guardados = {};
      const yaEstaban = {};
      const rechazados = cl.rechazados.slice();
      for (const col of Object.keys(cl.aceptados)) {
        const existentes = new Set(lista(proceso()[col]).map((r) => r && r.id));
        for (const reg of cl.aceptados[col]) {
          let aGuardar = reg;
          if (existentes.has(reg.id)) {
            // Lo que ya está aquí no se pisa. Única excepción: la lectura que anota el psicólogo sobre un cuestionario,
            // que se suma a lo que la persona ya respondió sin tocar sus respuestas.
            const previo = lista(proceso()[col]).find((r) => r && r.id === reg.id);
            const lectura = col === "aplicacion_test" && previo && reg.estado === "con_resultado" && previo.estado !== "con_resultado" && previo.estado !== "anulada";
            if (!lectura) { yaEstaban[col] = (yaEstaban[col] || 0) + 1; continue; }
            aGuardar = {
              ...previo, estado: "con_resultado", resultado_psicologo: reg.resultado_psicologo, valor_psicologo: reg.valor_psicologo,
              valor_psicologo_nota: reg.valor_psicologo_nota, mostrar_valor_a_persona: reg.mostrar_valor_a_persona, ingresado_por: reg.ingresado_por,
            };
          }
          let res;
          try { res = await contexto.escritor.guardar(col, aGuardar, "recibir_devolucion"); } catch { res = { ok: false, errores: ["No se pudo guardar."] }; }
          if (res && res.ok) guardados[col] = (guardados[col] || 0) + 1;
          else rechazados.push({ coleccion: col, id: reg.id, motivo: lista(res && res.errores).join(" ") || "No se pudo guardar." });
        }
      }
      let adjuntosGuardados = 0;
      if (contexto.adjuntos) {
        const ya = new Set();
        try { for (const f of await contexto.adjuntos.listar()) ya.add(f.id); } catch { /* sigue sin lista */ }
        for (const a of cl.adjuntos) {
          if (ya.has(a.adjunto_id)) continue;
          try {
            await contexto.adjuntos.guardar({ id: a.adjunto_id, blob: base64ABlob(a.base64, a.mime, win), mime: a.mime });
            adjuntosGuardados++;
          } catch { rechazados.push({ coleccion: "adjunto", id: a.adjunto_id, motivo: "No se pudo guardar el archivo." }); }
        }
      }
      dev.resultado = { guardados, yaEstaban, rechazados, adjuntos: adjuntosGuardados };
      dev.revisado = null;
    } catch (err) {
      dev.mensaje = textoError(err); focoError = "dev";
    } finally {
      dev.ocupado = false;
      if (!destruido) pintar();
    }
  }

  function pintarDevolucion(padre) {
    const sec = el(doc, "section", "panel");
    sec.appendChild(el(doc, "h3", "titulo-seccion", t("Devolución de {psicologo}")));
    sec.appendChild(el(doc, "p", "nota", t(TEXTO_DEVOLUCION_INTRO)));
    const archivo = el(doc, "input", "pro-entrada");
    archivo.type = "file"; archivo.accept = ".atp,.json,application/json,text/plain";
    archivo.addEventListener("change", () => { dev.archivo = archivo.files && archivo.files[0] ? archivo.files[0] : null; });
    sec.appendChild(campo(doc, "Archivo de la devolución", archivo));
    const frase = el(doc, "input", "pro-entrada");
    frase.type = "password"; frase.autocomplete = "off"; frase.value = dev.frase;
    frase.addEventListener("input", () => { dev.frase = frase.value; });
    sec.appendChild(campo(doc, "Frase acordada", frase));
    sec.appendChild(el(doc, "p", "nota", TEXTO_FRASE_NO_SE_GUARDA));
    const b = boton(doc, "Abrir y revisar", "btn pro-btn", abrirDevolucion);
    b.disabled = dev.ocupado;
    sec.appendChild(b);
    if (dev.mensaje) {
      nodosError.dev = nodoMensaje(doc, dev.mensaje, true, "aviso-neutro");
      sec.appendChild(nodosError.dev);
    }

    const rev = dev.revisado;
    if (rev) {
      const cl = rev.clasificado;
      const caja = el(doc, "div", "tarjeta");
      caja.appendChild(el(doc, "strong", "", "Esto trae la devolución"));
      caja.appendChild(el(doc, "p", "nota", rev.secuencia.texto));
      const total = Object.values(cl.aceptados).reduce((a, l) => a + l.length, 0);
      if (!total && !cl.para_sesion.length) caja.appendChild(el(doc, "p", "linea", "No trae objetos nuevos."));
      for (const col of Object.keys(cl.aceptados).sort()) {
        caja.appendChild(el(doc, "p", "linea", (ETIQUETAS[col] || col) + ": " + cl.aceptados[col].length));
        for (const r of cl.aceptados[col]) {
          const txt = r.texto || r.titulo || r.nombre || r.resumen || r.resultado_psicologo || [r.fecha, r.hora].filter(Boolean).join(" ") || r.temas || "";
          if (txt) caja.appendChild(el(doc, "p", "pl-texto", t(String(txt).slice(0, 240))));
        }
      }
      for (const l of cl.para_sesion) caja.appendChild(el(doc, "p", "linea", t("Para conversar con {psicologo}: ") + l));
      if (cl.retiros_confirmados.length) caja.appendChild(el(doc, "p", "linea", "Confirmó retirar lo que le pediste: " + cl.retiros_confirmados.length));
      if (cl.adjuntos.length) caja.appendChild(el(doc, "p", "linea", "Archivos adjuntos: " + cl.adjuntos.length));
      for (const r of cl.rechazados) caja.appendChild(el(doc, "p", "aviso-neutro", "No se guardará «" + (ETIQUETAS[r.coleccion] || r.coleccion) + "»: " + r.motivo));
      caja.appendChild(boton(doc, "Guardar en mi proceso", "btn pro-btn", guardarDevolucion));
      caja.appendChild(boton(doc, "Descartar", "ghost", () => { dev.revisado = null; pintar(); }));
      sec.appendChild(caja);
    }
    if (dev.resultado) {
      const r = dev.resultado;
      const caja = el(doc, "div", "tarjeta");
      caja.appendChild(el(doc, "strong", "", "Devolución guardada"));
      for (const col of Object.keys(r.guardados).sort()) caja.appendChild(el(doc, "p", "linea", "Guardado en «" + (ETIQUETAS[col] || col) + "»: " + r.guardados[col]));
      for (const col of Object.keys(r.yaEstaban).sort()) caja.appendChild(el(doc, "p", "linea", "Ya lo tenías en «" + (ETIQUETAS[col] || col) + "»: " + r.yaEstaban[col]));
      if (r.adjuntos) caja.appendChild(el(doc, "p", "linea", "Archivos guardados en este aparato: " + r.adjuntos));
      for (const x of r.rechazados) caja.appendChild(el(doc, "p", "aviso-neutro", "No se guardó «" + (ETIQUETAS[x.coleccion] || x.coleccion) + "»: " + x.motivo));
      caja.appendChild(el(doc, "p", "nota", "Lo propuesto espera tu respuesta en Plan, Agenda, Tests y Recomendaciones."));
      sec.appendChild(caja);
    }
    padre.appendChild(sec);
  }

  // ----- traslado -----
  async function exportar() {
    tras.mensajeExp = ""; tras.errorExp = false;
    if (tras.fraseExp.trim().length < LARGO_MINIMO_FRASE) { tras.mensajeExp = MENSAJES_ERROR.FRASE_INVALIDA; tras.errorExp = true; focoError = "exp"; pintar(); return; }
    tras.ocupado = true; pintar();
    try {
      const r = await exportarTraslado(contexto.almacen, { frase: tras.fraseExp }, subtle(), { azar: win.crypto });
      contexto.descargar(r.nombre, new win.Blob([r.texto], { type: "application/json" }));
      tras.mensajeExp = "Traslado descargado con " + r.resumen.total + " registros. Llévalo al otro aparato y escribe la misma frase.";
    } catch (err) {
      tras.mensajeExp = textoError(err); tras.errorExp = true; focoError = "exp";
    } finally {
      tras.fraseExp = ""; tras.ocupado = false;
      if (!destruido) pintar();
    }
  }

  async function abrirDeTraslado() {
    tras.mensaje = ""; tras.resumen = null; tras.paquete = null; tras.resultado = null;
    if (!tras.archivo) { tras.mensaje = "Elige el archivo del traslado."; focoError = "tras"; pintar(); return; }
    tras.ocupado = true; pintar();
    try {
      const texto = await leerTexto(tras.archivo);
      const r = await abrirTraslado(texto, { frase: tras.frase }, subtle());
      tras.resumen = r.resumen; tras.paquete = r.paquete;
    } catch (err) {
      tras.mensaje = textoError(err); focoError = "tras";
    } finally {
      tras.frase = ""; tras.ocupado = false;
      if (!destruido) pintar();
    }
  }

  async function fusionar() {
    if (!tras.paquete) return;
    tras.ocupado = true; tras.mensaje = ""; pintar();
    try {
      tras.resultado = await aplicarTraslado(tras.paquete, contexto.almacen, { confirmarAjustes: tras.ajustes });
      tras.paquete = null; tras.resumen = null;
    } catch (err) {
      tras.mensaje = textoError(err); focoError = "tras";
    } finally {
      tras.ocupado = false;
      if (!destruido) pintar();
    }
  }

  function pintarTraslado(padre) {
    const sec = el(doc, "section", "panel");
    sec.appendChild(el(doc, "h3", "titulo-seccion", "Traslado entre tus aparatos"));
    sec.appendChild(el(doc, "p", "nota", TEXTO_TRASLADO_INTRO));

    sec.appendChild(el(doc, "h4", "", "Llevar mis datos"));
    const fe = el(doc, "input", "pro-entrada");
    fe.type = "password"; fe.autocomplete = "off"; fe.value = tras.fraseExp;
    fe.addEventListener("input", () => { tras.fraseExp = fe.value; });
    sec.appendChild(campo(doc, "Frase para cifrar (mínimo " + LARGO_MINIMO_FRASE + " caracteres)", fe));
    const be = boton(doc, "Descargar traslado", "btn pro-btn", exportar);
    be.disabled = tras.ocupado;
    sec.appendChild(be);
    if (tras.mensajeExp) {
      const m = nodoMensaje(doc, tras.mensajeExp, tras.errorExp, "nota");
      if (tras.errorExp) nodosError.exp = m;
      sec.appendChild(m);
    }

    sec.appendChild(el(doc, "h4", "", "Traer datos de otro aparato"));
    const fa = el(doc, "input", "pro-entrada");
    fa.type = "file"; fa.accept = ".atp,.json,application/json,text/plain";
    fa.addEventListener("change", () => { tras.archivo = fa.files && fa.files[0] ? fa.files[0] : null; });
    sec.appendChild(campo(doc, "Archivo del traslado", fa));
    const fi = el(doc, "input", "pro-entrada");
    fi.type = "password"; fi.autocomplete = "off"; fi.value = tras.frase;
    fi.addEventListener("input", () => { tras.frase = fi.value; });
    sec.appendChild(campo(doc, "Frase del traslado", fi));
    sec.appendChild(el(doc, "p", "nota", TEXTO_FRASE_NO_SE_GUARDA));
    const bi = boton(doc, "Abrir y revisar", "btn pro-btn", abrirDeTraslado);
    bi.disabled = tras.ocupado;
    sec.appendChild(bi);
    if (tras.mensaje) {
      nodosError.tras = nodoMensaje(doc, tras.mensaje, true, "aviso-neutro");
      sec.appendChild(nodosError.tras);
    }

    if (tras.resumen) {
      const r = tras.resumen;
      const caja = el(doc, "div", "tarjeta");
      caja.appendChild(el(doc, "strong", "", "Esto trae el traslado"));
      caja.appendChild(el(doc, "p", "linea", "Creado: " + String(r.creado).slice(0, 10) + ". Registros: " + r.total + "."));
      if (r.sin_video) caja.appendChild(el(doc, "p", "nota", "Hay " + r.sin_video + " sesiones con video. Los videos no viajan."));
      caja.appendChild(el(doc, "p", "nota", "Si el mismo registro cambió en los dos aparatos, queda el más reciente y el otro se guarda como conflicto. Nada se pierde."));
      if (r.trae_ajustes) {
        const l = el(doc, "label", "casilla");
        const c = doc.createElement("input");
        c.type = "checkbox"; c.checked = tras.ajustes;
        c.addEventListener("change", () => { tras.ajustes = c.checked; });
        l.appendChild(c);
        l.appendChild(doc.createTextNode("Reemplazar los ajustes de este aparato por los del traslado"));
        caja.appendChild(l);
      }
      caja.appendChild(boton(doc, "Fusionar con mis datos", "btn pro-btn", fusionar));
      caja.appendChild(boton(doc, "Descartar", "ghost", () => { tras.paquete = null; tras.resumen = null; pintar(); }));
      sec.appendChild(caja);
    }
    if (tras.resultado) {
      const r = tras.resultado;
      const caja = el(doc, "div", "tarjeta");
      caja.appendChild(el(doc, "strong", "", "Traslado aplicado"));
      caja.appendChild(el(doc, "p", "linea", "Registros nuevos: " + r.importados + ". Cambiados en los dos lados: " + r.fusionados + ". Omitidos: " + r.omitidos + "."));
      if (r.conflictos) caja.appendChild(el(doc, "p", "linea", "Quedaron guardados como conflicto: " + r.conflictos + "."));
      if (r.ajustes_sin_aplicar) caja.appendChild(el(doc, "p", "nota", "Los ajustes de este aparato no se cambiaron."));
      for (const e of lista(r.errores).filter((x) => !/ajustes no se pisan/.test(String(x))).slice(0, 5)) caja.appendChild(el(doc, "p", "aviso-neutro", String(e).slice(0, 200)));
      sec.appendChild(caja);
    }
    padre.appendChild(sec);
  }

  function pintar() {
    if (destruido) return;
    conFocoConservado(raiz, pintarBase);
    if (focoError) {
      const nodo = nodosError[focoError];
      focoError = "";
      llevarFoco(nodo);
    }
  }

  function pintarBase() {
    if (destruido) return;
    nodosError.dev = null; nodosError.exp = null; nodosError.tras = null;
    raiz.textContent = "";
    raiz.appendChild(el(doc, "h2", "", "Devolución y traslado"));
    pintarDevolucion(raiz);
    pintarTraslado(raiz);
    raiz.appendChild(el(doc, "p", "nota", TEXTO_NO_URGENCIAS));
    if (typeof contexto.crearAyudaInmediata === "function") {
      try { raiz.appendChild(contexto.crearAyudaInmediata()); } catch { /* sin ayuda en pantalla */ }
    }
  }

  pintar();
  return {
    repintar() { /* los campos y la frase no se repintan por cambios de datos */ },
    destruir() { destruido = true; dev.frase = ""; tras.frase = ""; tras.fraseExp = ""; if (raiz.parentNode) raiz.parentNode.removeChild(raiz); },
  };
}

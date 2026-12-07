// ui-crisis.js · Guardia de crisis para todo texto libre de la aplicación.
// Corre la detección de crisis.js ANTES de guardar. Si salta, muestra el protocolo fijo.
// Nunca bloquea el guardado (lo escrito es de la persona), no analiza ni comenta el contenido
// y no guarda el texto en ningún lado: solo anota el hecho «se mostró el protocolo».
// Sin red y sin modelo. Todo texto entra con textContent. No escribe en el almacén: el hecho lo anota quien instala la guardia.

import { detectarSenalCrisis, protocoloCrisis, TEXTO_PROTOCOLO } from "./crisis.js";

export const TEXTO_BOTON_AYUDA = "Necesito ayuda ahora";
export const TEXTO_BOTON_ENTIENDO = "Entiendo";
export const TEXTO_GUARDADO_ES_SUYO = "Lo que escribiste es tuyo. La aplicación no lo analiza ni lo comenta.";

function nodo(doc, tag, clase, texto) {
  const n = doc.createElement(tag);
  if (clase) n.className = clase;
  if (texto !== undefined && texto !== null) n.textContent = texto;
  return n;
}

// Aplana textos sueltos o listas de textos. Solo cuentan las cadenas.
function aplanar(entradas, salida = []) {
  for (const e of entradas) {
    if (typeof e === "string") salida.push(e);
    else if (Array.isArray(e)) aplanar(e, salida);
  }
  return salida;
}

/**
 * crearGuardiaCrisis({ doc, contacto?, registrar?, marcapasos? })
 *  - contacto(): contacto de ayuda acordado (texto) o "".
 *  - registrar({ pantalla }): anota el hecho; recibe solo el nombre de la pantalla, nunca el texto.
 *  - marcapasos(): nodo opcional de respiración guiada.
 * Devuelve { revisar(pantalla, ...textos), mostrar(pantalla, categorias), abierto() }.
 */
export function crearGuardiaCrisis(opciones) {
  const o = opciones && typeof opciones === "object" ? opciones : {};
  const doc = o.doc;
  let abierto = null;

  function leerContacto() {
    try { return typeof o.contacto === "function" ? String(o.contacto() || "") : ""; } catch { return ""; }
  }

  function cerrar() {
    if (!abierto) return;
    const { raiz, previo } = abierto;
    abierto = null;
    if (raiz.parentNode) raiz.parentNode.removeChild(raiz);
    if (previo && typeof previo.focus === "function") { try { previo.focus(); } catch { /* sin foco */ } }
  }

  function mostrar(pantalla, categorias) {
    if (abierto) return true;
    const proto = protocoloCrisis({ categorias: Array.isArray(categorias) ? categorias : [], contacto_ayuda: leerContacto() });
    try {
      if (typeof o.registrar === "function") {
        const r = o.registrar({ pantalla: String(pantalla || "") });
        if (r && typeof r.catch === "function") r.catch(() => {});
      }
    } catch { /* el registro no frena la ayuda */ }
    const cuerpo = doc && doc.body;
    if (!cuerpo || typeof doc.createElement !== "function") return true;

    const T = TEXTO_PROTOCOLO;
    const raiz = nodo(doc, "div", "crisis-fondo");
    const caja = nodo(doc, "section", "crisis-caja");
    caja.setAttribute("role", "alertdialog");
    caja.setAttribute("aria-modal", "true");
    caja.setAttribute("aria-labelledby", "crisis-titulo");
    const titulo = nodo(doc, "h2", "crisis-titulo", proto.titulo);
    titulo.id = "crisis-titulo";
    titulo.tabIndex = -1;
    caja.appendChild(titulo);
    const ol = nodo(doc, "ol", "crisis-pasos");
    for (const paso of proto.pasos) {
      const li = nodo(doc, "li", "");
      li.appendChild(nodo(doc, "strong", "", paso.titulo + ". "));
      li.appendChild(nodo(doc, "span", "", paso.texto));
      ol.appendChild(li);
    }
    caja.appendChild(ol);
    if (typeof o.marcapasos === "function") {
      try { const m = o.marcapasos(); if (m) caja.appendChild(m); } catch { /* sin respiración guiada */ }
    }
    for (const linea of proto.extra) caja.appendChild(nodo(doc, "p", "crisis-extra", linea));
    caja.appendChild(nodo(doc, "p", "crisis-peligro", T.peligro_ahora));
    caja.appendChild(nodo(doc, "p", "nota", T.no_urgencias));
    // Con el botón «Necesito ayuda ahora» no se escribió nada: no se habla de lo escrito.
    if (pantalla !== "boton_ayuda") caja.appendChild(nodo(doc, "p", "nota", TEXTO_GUARDADO_ES_SUYO));
    const entiendo = nodo(doc, "button", "btn crisis-entiendo", TEXTO_BOTON_ENTIENDO);
    entiendo.type = "button";
    entiendo.addEventListener("click", cerrar);
    caja.appendChild(entiendo);
    raiz.appendChild(caja);
    const previo = doc.activeElement || null;
    cuerpo.appendChild(raiz);
    abierto = { raiz, previo };
    if (typeof titulo.focus === "function") { try { titulo.focus(); } catch { /* sin foco */ } }
    return true;
  }

  // revisar: true si saltó una señal. No lanza nunca y no toca el texto.
  function revisar(pantalla, ...textos) {
    let categorias = null;
    try {
      const acumuladas = new Set();
      for (const t of aplanar(textos)) {
        const det = detectarSenalCrisis(t);
        if (det.crisis) for (const c of det.categorias) acumuladas.add(c);
      }
      if (acumuladas.size) categorias = Array.from(acumuladas);
    } catch { return false; }
    if (!categorias) return false;
    mostrar(pantalla, categorias);
    return true;
  }

  return { revisar, mostrar, cerrar, abierto: () => abierto !== null };
}

const GUARDIAS_POR_DOC = new WeakMap();

/**
 * Punto de entrada que usa cada pantalla antes de guardar texto libre.
 * Usa la guardia que instaló la aplicación (contexto.guardiaCrisis); si no hay, crea una local con el contacto del contexto.
 * Devuelve true si saltó una señal. No bloquea nada: quien llama guarda igual.
 */
export function revisarTextoLibre(contexto, doc, pantalla, ...textos) {
  try {
    let g = contexto && contexto.guardiaCrisis;
    if (!g || typeof g.revisar !== "function") {
      const clave = doc && typeof doc === "object" ? doc : null;
      let local = clave ? GUARDIAS_POR_DOC.get(clave) : null;
      if (!local) {
        local = { contexto: null, guardia: null };
        local.guardia = crearGuardiaCrisis({
          doc,
          contacto: () => {
            const c = local.contexto;
            const cfg = c && typeof c.obtenerConfig === "function" ? c.obtenerConfig() : null;
            return cfg && typeof cfg.contacto_ayuda === "string" ? cfg.contacto_ayuda : "";
          },
        });
        if (clave) GUARDIAS_POR_DOC.set(clave, local);
      }
      local.contexto = contexto;
      g = local.guardia;
    }
    return g.revisar(pantalla, ...textos);
  } catch { return false; }
}

/** Conecta el botón fijo «Necesito ayuda ahora» (ya presente en index.html) con la guardia. */
export function conectarBotonAyuda(doc, guardia) {
  const b = doc && typeof doc.getElementById === "function" ? doc.getElementById("ayuda-ahora") : null;
  if (!b) return null;
  b.addEventListener("click", () => { guardia.mostrar("boton_ayuda", []); });
  return b;
}

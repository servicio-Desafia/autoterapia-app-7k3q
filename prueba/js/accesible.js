// Ayudas de accesibilidad compartidas por las vistas. Sin almacén, sin red y sin HTML desde cadenas.
// Toleran los nodos falsos de las pruebas: antes de llamar a un método comprueban que exista.

const FOCALIZABLES = 'a[href],button,input:not([type="hidden"]),select,textarea,summary,[tabindex]';

function llamable(nodo, nombre) {
  return Boolean(nodo) && typeof nodo[nombre] === "function";
}

function enfocar(nodo, opciones) {
  if (!llamable(nodo, "focus")) return false;
  nodo.focus(opciones);
  return true;
}

// Foco al título de la vista (h1 primero, luego h2). Le da tabindex -1 si no es enfocable. Devuelve el título o null.
export function enfocarTitulo(contenedor) {
  if (!llamable(contenedor, "querySelector")) return null;
  const titulo = contenedor.querySelector("h1") || contenedor.querySelector("h2");
  if (!titulo) return null;
  if (llamable(titulo, "getAttribute") && llamable(titulo, "setAttribute") && titulo.getAttribute("tabindex") === null) {
    titulo.setAttribute("tabindex", "-1");
  }
  enfocar(titulo);
  return titulo;
}

// Una sola región de anuncios por documento. Estado: role status y aria-live polite; urgente: role alert y aria-live assertive.
export function anunciar(doc, texto, urgente) {
  if (!doc || !llamable(doc, "getElementById")) return null;
  let region = doc.getElementById("anuncios");
  if (!region) {
    if (!llamable(doc, "createElement") || !doc.body || !llamable(doc.body, "appendChild")) return null;
    region = doc.createElement("div");
    region.setAttribute("id", "anuncios");
    region.setAttribute("class", "solo-lector");
    region.setAttribute("aria-atomic", "true");
    doc.body.appendChild(region);
  }
  region.setAttribute("role", urgente ? "alert" : "status");
  region.setAttribute("aria-live", urgente ? "assertive" : "polite");
  // Se vacía antes de escribir para que repetir el mismo texto se vuelva a anunciar.
  region.textContent = "";
  region.textContent = String(texto == null ? "" : texto);
  return region;
}

function enfocables(caja) {
  if (!llamable(caja, "querySelectorAll")) return [];
  return Array.from(caja.querySelectorAll(FOCALIZABLES)).filter((e) => {
    if (e.hidden || e.disabled) return false;
    const indice = llamable(e, "getAttribute") ? e.getAttribute("tabindex") : null;
    return indice !== "-1";
  });
}

// Atrapa el foco dentro de la caja (diálogos). Devuelve la función que lo suelta y devuelve el foco a donde estaba.
export function atraparFoco(caja) {
  const doc = caja && caja.ownerDocument;
  const previo = doc ? doc.activeElement : null;
  const alTeclear = (ev) => {
    if (!ev || ev.key !== "Tab") return;
    const lista = enfocables(caja);
    if (lista.length === 0) {
      if (llamable(ev, "preventDefault")) ev.preventDefault();
      enfocar(caja);
      return;
    }
    const primero = lista[0];
    const ultimo = lista[lista.length - 1];
    const activo = doc ? doc.activeElement : null;
    const dentro = llamable(caja, "contains") ? caja.contains(activo) : true;
    if (ev.shiftKey && (activo === primero || !dentro)) {
      if (llamable(ev, "preventDefault")) ev.preventDefault();
      enfocar(ultimo);
    } else if (!ev.shiftKey && (activo === ultimo || !dentro)) {
      if (llamable(ev, "preventDefault")) ev.preventDefault();
      enfocar(primero);
    }
  };
  if (llamable(caja, "addEventListener")) caja.addEventListener("keydown", alTeclear);
  // Al abrir, el foco entra a la caja si todavía no está dentro.
  const lista = enfocables(caja);
  const activo = doc ? doc.activeElement : null;
  const yaDentro = llamable(caja, "contains") && activo ? caja.contains(activo) : false;
  if (!yaDentro) {
    if (lista.length) enfocar(lista[0]);
    else enfocar(caja);
  }
  let suelto = false;
  return function soltar() {
    if (suelto) return;
    suelto = true;
    if (llamable(caja, "removeEventListener")) caja.removeEventListener("keydown", alTeclear);
    if (previo && previo.isConnected !== false) enfocar(previo);
  };
}

// Huella del control con foco: su id, o nombre y posición entre los de su clase, más la selección de un campo de texto.
function huella(contenedor, activo) {
  if (!activo || !llamable(contenedor, "contains") || !contenedor.contains(activo) || activo === contenedor) return null;
  const h = { id: activo.id || "", etiqueta: activo.tagName || "", nombre: llamable(activo, "getAttribute") ? activo.getAttribute("name") || "" : "" };
  if (llamable(contenedor, "querySelectorAll") && h.etiqueta) {
    const hermanos = Array.from(contenedor.querySelectorAll(h.etiqueta));
    h.posicion = hermanos.indexOf(activo);
  }
  if (typeof activo.selectionStart === "number") {
    h.inicio = activo.selectionStart;
    h.fin = activo.selectionEnd;
  }
  return h;
}

function recuperar(contenedor, h) {
  if (!h || !llamable(contenedor, "querySelectorAll")) return false;
  let nodo = null;
  if (h.id && llamable(contenedor, "querySelector")) nodo = contenedor.querySelector("#" + h.id.replace(/([^\w-])/g, "\\$1"));
  if (!nodo && h.nombre && h.etiqueta) {
    nodo = Array.from(contenedor.querySelectorAll(h.etiqueta)).find((e) => llamable(e, "getAttribute") && e.getAttribute("name") === h.nombre) || null;
  }
  if (!nodo && h.etiqueta && h.posicion >= 0) {
    nodo = Array.from(contenedor.querySelectorAll(h.etiqueta))[h.posicion] || null;
  }
  if (!nodo) return false;
  enfocar(nodo, { preventScroll: true });
  if (typeof h.inicio === "number" && llamable(nodo, "setSelectionRange")) {
    try { nodo.setSelectionRange(h.inicio, h.fin); } catch (e) { /* tipos de campo sin selección */ }
  }
  return true;
}

// Ejecuta `pintar` (que repinta el contenedor) y devuelve el foco al mismo control. Devuelve lo que devuelva `pintar`.
export function conFocoConservado(contenedor, pintar) {
  const doc = contenedor && contenedor.ownerDocument;
  const h = huella(contenedor, doc ? doc.activeElement : null);
  const resultado = pintar();
  if (resultado && typeof resultado.then === "function") {
    return resultado.then((valor) => { recuperar(contenedor, h); return valor; });
  }
  recuperar(contenedor, h);
  return resultado;
}

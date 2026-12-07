// ui-curso.js · Pantalla «Curso» (propietario: UI-CURSO).
// Ruta de fundamentos para la persona y para el psicólogo: avance por módulo, lecturas con DOI y marca de acceso abierto,
// ejercicio práctico, preguntas de comprensión y enlace a la práctica del Taller relacionada.
// Todo texto entra con textContent y los nodos se crean con createElement. Sin red, sin analítica.
// La vista recibe todo por el contexto (ContextoProceso): no importa storage.js ni toca el almacén.
// Todo cambio pasa por contexto.escritor.guardar(coleccion, registro, accion).
// El curso no califica: guarda lo visto, una nota y una pregunta. No muestra cuentas, niveles ni comparaciones.

import { TEXTOS, conPsicologo } from "./datos.js";
import { hoy, normalizarConfig } from "./logica.js";
import {
  validarModulo, cargarRuta, ordenar, sePuedeAbrir, rotuloModulo, cuerpoModulo, idAvance,
  MAX_PREGUNTA, MAX_TEXTO_LIBRE
} from "./curso.js";
import { VALIDACION_PENDIENTE, lecturaPorDoi, lecturasDe, moduloPorId } from "./curso-datos.js";
import { PRACTICAS_TALLER } from "./taller-datos.js";
import { revisarTextoLibre } from "./ui-crisis.js";
import { conFocoConservado, enfocarTitulo } from "./accesible.js";
import { NOMBRES_EVIDENCIA } from "./ui-taller.js";

// ---------------------------------------------------------------------------
// Textos

export const TEXTO_INTRO =
  "El curso explica qué es cada práctica, de dónde sale y qué límites tiene. No es un servicio de salud ni reemplaza a un profesional.";
export const TEXTO_NO_CALIFICA =
  "El curso no califica. Solo guarda lo que marcas como visto, tu nota y tu pregunta.";
export const TEXTO_REMITE =
  "Cualquier duda sobre medicación o salud mental se lleva a {psicologo} y al profesional tratante.";
export const TEXTO_SESION_CASILLA = "Estoy leyendo este curso con {psicologo}";
export const TEXTO_SESION_AYUDA =
  "Con esta marca se abren los temas que se ven con {psicologo}. A solas no se abren.";
export const TEXTO_BLOQUEADO = "Este tema se ve con {psicologo}.";
export const TEXTO_BORRADOR_FIN = VALIDACION_PENDIENTE;
export const TEXTO_SALIDA_AVANCE = "Solo sale en el paquete lo que marques para llevar, y solo con tu permiso.";
export const TEXTO_CARGANDO = "Cargando el curso.";
export const TEXTO_ERROR_CARGA = "No se pudo cargar la ruta del curso.";
export const TEXTO_VACIO = "No hay módulos en esta ruta.";
export const TEXTO_SIN_TALLER = "El psicólogo no tiene Taller en este modo.";
export const ROTULO_RUTA = Object.freeze({ comun: "Común", persona: "Persona", psicologo: "Psicólogo" });
export const NOMBRE_ACCESO = Object.freeze({
  abierto: "Acceso abierto",
  cerrado: "Sin acceso abierto",
  sin_confirmar: "Acceso sin confirmar"
});

/** Práctica del Taller relacionada con cada módulo de la ruta de fábrica. Sin entrada: el módulo no tiene práctica propia. */
export const MAPA_TALLER = Object.freeze({
  mc_m01_marco: "momento_dificil",
  mc_m02_respiracion_vfc: "respiracion_lenta",
  mc_m03_nombrar_registrar: "registro_un_minuto",
  mc_m05_arbol: "arbol",
  mc_m06_dosificar: "respiracion_lenta",
  mc_m07_focusing: "focusing_seis_pasos",
  mc_m08_silla_partes: "silla_vacia_reactiva",
  mc_m10_mapa_soltar: "dejar_ir",
  mc_m11_creencia_eleccion: "sesion_corta",
  mc_m12_compromiso_supervision: "llevar_a_sesion"
});

const ENCABEZADO_LECTURAS = "Lecturas de apoyo";
const RE_DOI = /^DOI\s+(\S+)\s*$/i;
const RE_ENCABEZADO = /^[^.:;?!¿¡]{3,60}$/;
const RE_VINETA = /^(?:-\s+|\d+\.\s+)/;

const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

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
  const m = el(doc, "p", "nota cu-mensaje", texto);
  m.setAttribute("role", urgente ? "alert" : "status");
  if (urgente) m.setAttribute("tabindex", "-1");
  return m;
}
function llevarFoco(nodo) {
  if (nodo && typeof nodo.focus === "function") nodo.focus();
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
function areaTexto(doc, valor, alCambiar, maximo) {
  const a = el(doc, "textarea", "pro-area");
  a.value = valor === undefined || valor === null ? "" : String(valor);
  if (maximo) a.maxLength = maximo;
  a.addEventListener("input", () => alCambiar(a.value));
  a.addEventListener("change", () => alCambiar(a.value));
  return a;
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

// ---------------------------------------------------------------------------
// Funciones puras (se exportan para probarlas)

/**
 * Parte el cuerpo de un módulo en bloques { titulo, lineas, lista }.
 * Un bloque con varias líneas y una primera línea corta sin punto final lleva esa línea de título.
 * «lista» es verdadero si todas las líneas del cuerpo del bloque empiezan con viñeta o número.
 */
export function bloquesDeCuerpo(cuerpo) {
  if (typeof cuerpo !== "string" || cuerpo.trim() === "") return [];
  const salida = [];
  for (const crudo of cuerpo.replace(/\r\n?/g, "\n").split(/\n{2,}/)) {
    const lineas = crudo.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lineas.length === 0) continue;
    let titulo = "";
    if (lineas.length > 1 && RE_ENCABEZADO.test(lineas[0])) titulo = lineas.shift();
    const lista = lineas.length > 0 && lineas.every((l) => RE_VINETA.test(l));
    salida.push({ titulo, lineas: lista ? lineas.map((l) => l.replace(RE_VINETA, "")) : lineas, lista });
  }
  return salida;
}

/** DOI de una fuente de módulo («DOI 10.x/y» en la ubicación), o cadena vacía. */
export function doiDeFuente(fuente) {
  if (!esObjeto(fuente) || typeof fuente.ubicacion !== "string") return "";
  const m = RE_DOI.exec(fuente.ubicacion.trim());
  return m ? m[1] : "";
}

/** Marca de acceso de una lectura del catálogo. */
export function accesoDeLectura(lectura) {
  if (!esObjeto(lectura)) return "sin_confirmar";
  return lectura.abierto === true ? "abierto" : lectura.abierto === false ? "cerrado" : "sin_confirmar";
}

/**
 * Lecturas de un módulo para una ruta de lectura («persona» o «psicologo»).
 * Sale de las fuentes con DOI del módulo, cruzadas con el catálogo. Si el módulo es de fábrica,
 * solo entran las lecturas que el curso asigna a esa ruta.
 * @returns {Array<{ doi: string, cita: string, acceso: string, para_que: string, para_psicologo: boolean, prepublicacion: boolean }>}
 */
export function lecturasDeModulo(modulo, rutaLectura) {
  if (!esObjeto(modulo) || !Array.isArray(modulo.fuentes)) return [];
  const base = typeof modulo.id === "string" ? modulo.id.replace(/^mc_/, "") : "";
  const deFabrica = moduloPorId(base) ? lecturasDe(base, rutaLectura) : null;
  const permitidas = deFabrica ? new Map(deFabrica.map((l) => [String(l.doi).toLowerCase(), l])) : null;
  const salida = [];
  for (const f of modulo.fuentes) {
    const doi = doiDeFuente(f);
    if (!doi) continue;
    const asignada = permitidas ? permitidas.get(doi.toLowerCase()) : null;
    if (permitidas && !asignada) continue;
    const cat = lecturaPorDoi(doi);
    salida.push({
      doi,
      cita: cat && typeof cat.cita === "string" ? cat.cita : String(f.cita || ""),
      acceso: accesoDeLectura(cat),
      para_que: asignada && typeof asignada.para_que === "string" ? asignada.para_que : "",
      para_psicologo: !!(asignada && asignada.ruta === "psicologo"),
      prepublicacion: !!(cat && cat.prepublicacion)
    });
  }
  return salida;
}

/** Fuentes sin DOI (texto propio, fichas y por verificar), para el pie del módulo. */
export function fuentesSinDoi(modulo) {
  if (!esObjeto(modulo) || !Array.isArray(modulo.fuentes)) return [];
  return modulo.fuentes.filter((f) => esObjeto(f) && !doiDeFuente(f));
}

/** Práctica del Taller relacionada con un módulo, o null. */
export function practicaDeModulo(modulo) {
  if (!esObjeto(modulo)) return null;
  const id = MAPA_TALLER[modulo.id];
  return id ? PRACTICAS_TALLER.find((p) => p.id === id) || null : null;
}

// ---------------------------------------------------------------------------
// Vista

/**
 * Monta la pantalla Curso dentro de `contenedor`.
 * Contexto: obtenerConfig, suscribirConfig, datos, proceso, suscribirDatos, escritor, rol, ahora, irA, copiar,
 * crearAyudaInmediata. Opcionales: rutaCurso (la ruta ya leída), cargarRutaCurso() (async), abrirTaller(id).
 * Sin rutaCurso ni cargarRutaCurso, la ruta de fábrica se lee por importación dinámica del archivo de la app.
 * @returns {{ repintar: () => void, destruir: () => void }}
 */
export function montarCurso(contenedor, contexto) {
  const doc = contenedor.ownerDocument;
  let destruido = false;
  let carga = "pendiente"; // pendiente | lista | error
  let fabrica = [];
  let rechazados = 0;
  let rutaVista = "";
  let conPsicologoMarca = false;
  let abierto = "";
  let mensaje = "";
  let mensajeError = false;
  let nodoError = null;
  const borradores = new Map();

  // ----- lectura del contexto -----
  const proceso = () => {
    const p = typeof contexto.proceso === "function" ? contexto.proceso() : null;
    return esObjeto(p) ? p : {};
  };
  const lista = (clave) => {
    const l = proceso()[clave];
    return Array.isArray(l) ? l.filter(esObjeto) : [];
  };
  const config = () => normalizarConfig(typeof contexto.obtenerConfig === "function" ? contexto.obtenerConfig() : {});
  const ahora = () => {
    const a = typeof contexto.ahora === "function" ? contexto.ahora() : new Date();
    return a instanceof Date && !Number.isNaN(a.getTime()) ? a : new Date();
  };
  const t = (texto) => conPsicologo(texto === undefined || texto === null ? "" : String(texto), config().psicologo);
  const rolApp = () => (typeof contexto.rol === "function" && contexto.rol() === "psicologo" ? "psicologo" : "persona");
  const rolCurso = () => (rolApp() === "psicologo" ? "psicologo" : conPsicologoMarca ? "sesion" : "persona");
  const rutaActiva = () => (rutaVista === "persona" || rutaVista === "psicologo" ? rutaVista : rolApp());

  /** Módulos vigentes: la ruta de fábrica y, encima, los que haya en el almacén (ganan por id). */
  function modulos() {
    const porId = new Map();
    for (const m of fabrica) porId.set(m.id, m);
    for (const crudo of lista("modulo_curso")) {
      const v = validarModulo(crudo);
      if (v.ok) porId.set(v.registro.id, v.registro);
    }
    return ordenar(Array.from(porId.values()), rutaActiva());
  }
  const avances = () => lista("avance_curso");
  const avanceDe = (id) => avances().find((a) => a.modulo_id === id) || null;

  // ----- carga de la ruta de fábrica -----
  function aplicarRuta(json) {
    if (destruido) return;
    const r = cargarRuta(json);
    fabrica = r.modulos;
    rechazados = r.errores.length;
    carga = "lista";
    pintar();
  }
  function fallaCarga() {
    if (destruido) return;
    carga = "error";
    pintar();
  }
  function iniciarCarga() {
    if (contexto.rutaCurso !== undefined && contexto.rutaCurso !== null) { aplicarRuta(contexto.rutaCurso); return; }
    let fuente;
    try {
      fuente = typeof contexto.cargarRutaCurso === "function"
        ? Promise.resolve().then(() => contexto.cargarRutaCurso())
        : import("./curso/ruta.json", { with: { type: "json" } }).then((m) => m.default);
    } catch { fallaCarga(); return; }
    fuente.then(aplicarRuta, fallaCarga);
  }

  // ----- guardado -----
  async function guardarAvance(modulo, cambios, accion) {
    const previo = avanceDe(modulo.id);
    const base = previo || {
      id: idAvance(modulo.id), modulo_id: modulo.id, creado: ahora().toISOString(),
      visto: "", fecha_visto: "", nota: "", pregunta_para_sesion: "", llevar_a_sesion: "", estudio_ids: []
    };
    // Crisis: la nota y la pregunta se revisan antes de guardar; no bloquea el guardado.
    revisarTextoLibre(contexto, doc, "curso", cambios.nota, cambios.pregunta_para_sesion);
    const registro = { ...base, ...cambios };
    registro.fecha_visto = registro.visto === "si" ? (registro.fecha_visto || hoy(ahora())) : "";
    const r = await contexto.escritor.guardar("avance_curso", registro, accion);
    if (!r || r.ok !== true) throw new Error((r && r.errores && r.errores[0]) || "RECHAZADO");
    return r.registro || registro;
  }
  function ejecutar(fn, ok) {
    mensaje = "";
    mensajeError = false;
    return Promise.resolve()
      .then(fn)
      .then(() => { mensaje = ok; }, (err) => {
        const detalle = err && err.message && err.message !== "RECHAZADO" ? " " + err.message : " Revisa los datos.";
        mensaje = "No se guardó." + detalle;
        mensajeError = true;
      })
      .then(() => {
        if (destruido) return;
        pintar();
        if (mensajeError) llevarFoco(nodoError);
      });
  }

  // Cambio entre la lista y un módulo: el foco va al título de la pantalla nueva.
  function cambiarVista(id) {
    abierto = id;
    mensaje = "";
    mensajeError = false;
    pintar();
    enfocarTitulo(raiz);
  }

  // ----- pantalla -----
  const raiz = el(doc, "div", "pro-raiz cu-raiz");
  contenedor.appendChild(raiz);

  function textoEstado(m) {
    const av = avanceDe(m.id);
    return av && av.visto === "si" ? "Visto" + (av.fecha_visto ? " el " + av.fecha_visto : "") : "Sin ver";
  }

  function pintarLista() {
    agregar(raiz,
      el(doc, "h2", "pro-titulo", "Curso"),
      el(doc, "p", "pro-intro", t(TEXTO_INTRO)),
      el(doc, "p", "nota", t(TEXTO_NO_CALIFICA)),
      el(doc, "p", "nota", t(TEXTO_REMITE)));

    if (rolApp() === "psicologo") {
      const sel = el(doc, "div", "pro-acciones cu-rutas");
      agregar(sel,
        boton(doc, "Mi ruta", rutaActiva() === "psicologo" ? "btn pro-btn" : "pro-boton-suave", () => { rutaVista = "psicologo"; pintar(); }),
        boton(doc, "Ruta de la persona", rutaActiva() === "persona" ? "btn pro-btn" : "pro-boton-suave", () => { rutaVista = "persona"; pintar(); }));
      raiz.appendChild(sel);
    } else {
      const c = casilla(doc, t(TEXTO_SESION_CASILLA), conPsicologoMarca, (v) => { conPsicologoMarca = v; pintar(); });
      agregar(raiz, c, el(doc, "p", "nota", t(TEXTO_SESION_AYUDA)));
    }
    if (mensaje) {
      const m = nodoMensaje(doc, mensaje, mensajeError);
      if (mensajeError) nodoError = m;
      raiz.appendChild(m);
    }

    if (carga === "pendiente") {
      const c = el(doc, "p", "pro-vacio", TEXTO_CARGANDO);
      c.setAttribute("role", "status");
      raiz.appendChild(c);
      return;
    }
    if (carga === "error" && modulos().length === 0) {
      const e = el(doc, "p", "pro-vacio", TEXTO_ERROR_CARGA);
      e.setAttribute("role", "alert");
      raiz.appendChild(e);
      return;
    }
    const mods = modulos();
    if (mods.length === 0) {
      const v = el(doc, "div", "pro-vacio");
      agregar(v, el(doc, "p", "muted", TEXTO_VACIO),
        el(doc, "p", "nota", "Los módulos vienen de la ruta del curso y no se agregan desde esta pantalla."));
      raiz.appendChild(v);
    }
    if (rechazados > 0) {
      raiz.appendChild(el(doc, "p", "nota", rechazados === 1
        ? "Un módulo no pasó la validación y no se muestra."
        : rechazados + " módulos no pasaron la validación y no se muestran."));
    }

    const ul = el(doc, "ul", "pro-lista cu-modulos");
    for (const m of mods) ul.appendChild(tarjeta(m));
    raiz.appendChild(ul);

    raiz.appendChild(el(doc, "p", "pro-ayuda aviso-neutro", t(TEXTOS.ayuda_inmediata)));
    if (typeof contexto.crearAyudaInmediata === "function") {
      const ayuda = contexto.crearAyudaInmediata();
      if (ayuda) raiz.appendChild(ayuda);
    }
  }

  function tarjeta(m) {
    const item = el(doc, "li", "pro-item tarjeta cu-modulo");
    agregar(item, el(doc, "h3", "titulo-seccion", m.orden + ". " + m.titulo));
    const abre = sePuedeAbrir(m, rolCurso());
    if (!abre) {
      agregar(item, el(doc, "p", "nota cu-bloqueado", t(TEXTO_BLOQUEADO)));
      return item;
    }
    if (m.resumen) item.appendChild(el(doc, "p", "pro-texto", t(m.resumen)));
    const marcas = [ROTULO_RUTA[m.ruta] || "", textoEstado(m)];
    if (m.requiere_psicologo === "si") marcas.push(t("Se ve con {psicologo}"));
    item.appendChild(el(doc, "p", "muted cu-marcas", marcas.filter(Boolean).join(" · ")));
    const rotulo = rotuloModulo(m, config().psicologo);
    if (rotulo) item.appendChild(el(doc, "p", "nota cu-borrador", rotulo + ". Contenido " + TEXTO_BORRADOR_FIN + "."));
    item.appendChild(boton(doc, "Abrir", "btn pro-btn", () => cambiarVista(m.id)));
    return item;
  }

  function pintarDetalle(m) {
    const rol = rolCurso();
    const rutaLectura = rol === "psicologo" ? "psicologo" : "persona";
    agregar(raiz,
      boton(doc, "Volver al curso", "pro-boton-suave", () => cambiarVista("")),
      el(doc, "h2", "pro-titulo", m.orden + ". " + m.titulo));
    const rotulo = rotuloModulo(m, config().psicologo);
    if (rotulo) {
      agregar(raiz, el(doc, "p", "nota cu-borrador", rotulo + "."),
        el(doc, "p", "nota cu-borrador", "Contenido " + TEXTO_BORRADOR_FIN + "."));
    }
    if (mensaje) {
      const m = nodoMensaje(doc, mensaje, mensajeError);
      if (mensajeError) nodoError = m;
      raiz.appendChild(m);
    }

    // Cuerpo: para qué sirve, ejercicio práctico, preguntas de comprensión, límite.
    const texto = cuerpoModulo(m, config().psicologo);
    for (const b of bloquesDeCuerpo(texto)) {
      if (b.titulo === ENCABEZADO_LECTURAS) continue;
      const sec = el(doc, "section", "pro-seccion cu-bloque");
      if (b.titulo) sec.appendChild(el(doc, "h3", "titulo-seccion", b.titulo));
      if (b.lista) {
        const ul = el(doc, "ul", "pro-lista");
        for (const l of b.lineas) ul.appendChild(el(doc, "li", "pro-item", l));
        sec.appendChild(ul);
      } else {
        for (const l of b.lineas) sec.appendChild(el(doc, "p", "pro-texto", l));
      }
      raiz.appendChild(sec);
    }

    pintarLecturas(m, rutaLectura);
    pintarTaller(m, rol);
    pintarFuentes(m);
    pintarAvance(m, rol);
  }

  function pintarLecturas(m, rutaLectura) {
    const lecturas = lecturasDeModulo(m, rutaLectura);
    if (lecturas.length === 0) return;
    const sec = el(doc, "section", "pro-seccion cu-lecturas");
    sec.appendChild(el(doc, "h3", "titulo-seccion", ENCABEZADO_LECTURAS));
    const ul = el(doc, "ul", "pro-lista");
    for (const l of lecturas) {
      const li = el(doc, "li", "pro-item cu-lectura");
      li.appendChild(el(doc, "p", "pro-texto", (l.para_psicologo ? t("Para {psicologo}: ") : "") + l.para_que));
      li.appendChild(el(doc, "p", "muted", l.cita));
      const marcas = ["DOI " + l.doi, NOMBRE_ACCESO[l.acceso]];
      if (l.prepublicacion) marcas.push("Prepublicación, sin revisión por pares");
      li.appendChild(el(doc, "p", "pro-datos-lectura cu-acceso", marcas.join(" · ")));
      li.appendChild(boton(doc, TEXTOS.copiar + " DOI", "pro-boton-suave", () => copiarDoi(l.doi)));
      ul.appendChild(li);
    }
    sec.appendChild(ul);
    sec.appendChild(el(doc, "p", "nota", "La aplicación no abre enlaces. Copia el DOI y búscalo tú."));
    raiz.appendChild(sec);
  }

  async function copiarDoi(doi) {
    let copiado = false;
    try {
      if (typeof contexto.copiar === "function") { await contexto.copiar(doi); copiado = true; }
    } catch { copiado = false; }
    mensaje = copiado ? "DOI copiado." : "No se pudo copiar. Escríbelo a mano: " + doi;
    mensajeError = !copiado;
    if (!destruido) pintar();
  }

  function pintarTaller(m, rol) {
    const practica = practicaDeModulo(m);
    if (!practica) return;
    const sec = el(doc, "section", "pro-seccion cu-taller");
    sec.appendChild(el(doc, "h3", "titulo-seccion", "Práctica del Taller relacionada"));
    sec.appendChild(el(doc, "p", "pro-texto", practica.nombre));
    const ev = practica.evidencia && typeof practica.evidencia === "object" ? practica.evidencia : null;
    if (ev) {
      const partes = [NOMBRES_EVIDENCIA[ev.nivel] || "", typeof ev.a_solas === "string" ? ev.a_solas : ""].filter(Boolean);
      if (partes.length) sec.appendChild(el(doc, "p", "muted cu-evidencia", partes.join(". ").replace(/\.\./g, ".")));
    }
    if (rol === "psicologo") {
      sec.appendChild(el(doc, "p", "nota", TEXTO_SIN_TALLER));
    } else {
      sec.appendChild(boton(doc, "Abrir en el Taller", "btn pro-btn", () => {
        if (typeof contexto.abrirTaller === "function") contexto.abrirTaller(practica.id);
        else if (typeof contexto.irA === "function") contexto.irA("practica/taller");
      }));
      sec.appendChild(el(doc, "p", "nota", "El Taller decide si la práctica se abre según tu pausa y lo que acordaste con " + config().psicologo + "."));
    }
    raiz.appendChild(sec);
  }

  function pintarFuentes(m) {
    const otras = fuentesSinDoi(m);
    if (otras.length === 0) return;
    const sec = el(doc, "section", "pro-seccion cu-fuentes");
    const ul = el(doc, "ul", "pro-lista");
    for (const f of otras) {
      const rotulo = f.clase === "texto_propio" ? "Texto propio" : "Fuente";
      const detalle = f.clase === "ficha" || f.clase === "por_verificar" ? " (por verificar)" : "";
      ul.appendChild(el(doc, "li", "pro-item", rotulo + ": " + f.cita + detalle));
    }
    sec.appendChild(ul);
    raiz.appendChild(sec);
  }

  function pintarAvance(m, rol) {
    const av = avanceDe(m.id);
    const visto = !!av && av.visto === "si";
    const borrador = borradores.get(m.id) || {
      nota: av ? av.nota : "",
      pregunta: av ? av.pregunta_para_sesion : "",
      llevar: !!av && av.llevar_a_sesion === "si"
    };
    borradores.set(m.id, borrador);

    const sec = el(doc, "section", "pro-seccion cu-avance");
    sec.appendChild(el(doc, "h3", "titulo-seccion", "Mi avance en este módulo"));
    sec.appendChild(el(doc, "p", "pro-texto cu-estado", textoEstado(m)));

    const acciones = el(doc, "div", "pro-acciones");
    acciones.appendChild(visto
      ? boton(doc, "Quitar la marca de visto", "pro-boton-suave", () => ejecutar(() => guardarAvance(m, { visto: "" }, "desmarcar_visto_curso"), "Marca quitada."))
      : boton(doc, "Marcar como visto", "btn pro-btn", () => ejecutar(() => guardarAvance(m, { visto: "si" }, "marcar_visto_curso"), "Marcado como visto.")));
    sec.appendChild(acciones);

    const nota = areaTexto(doc, borrador.nota, (v) => { borrador.nota = v; }, MAX_TEXTO_LIBRE);
    sec.appendChild(campo(doc, "Mi nota", nota));
    let pregunta = null;
    if (rol !== "psicologo") {
      pregunta = areaTexto(doc, borrador.pregunta, (v) => { borrador.pregunta = v; }, MAX_PREGUNTA);
      sec.appendChild(campo(doc, "Pregunta para la sesión", pregunta));
      sec.appendChild(casilla(doc, t("Llevar a la sesión con {psicologo}"), borrador.llevar, (v) => { borrador.llevar = v; }));
      sec.appendChild(el(doc, "p", "nota", t(TEXTO_SALIDA_AVANCE)));
    }
    sec.appendChild(boton(doc, "Guardar nota", "btn pro-btn", () => {
      const cambios = { nota: borrador.nota };
      if (rol !== "psicologo") {
        cambios.pregunta_para_sesion = borrador.pregunta;
        cambios.llevar_a_sesion = borrador.llevar ? "si" : "";
      }
      return ejecutar(async () => {
        await guardarAvance(m, cambios, "guardar_avance_curso");
        borradores.delete(m.id);
      }, "Guardado.");
    }));
    raiz.appendChild(sec);
  }

  function pintar() {
    if (destruido) return;
    conFocoConservado(raiz, pintarBase);
  }

  function pintarBase() {
    if (destruido) return;
    vaciar(raiz);
    nodoError = null;
    const m = abierto ? modulos().find((x) => x.id === abierto) : null;
    if (m && sePuedeAbrir(m, rolCurso())) pintarDetalle(m);
    else { abierto = ""; pintarLista(); }
  }

  const quitarDatos = typeof contexto.suscribirDatos === "function" ? contexto.suscribirDatos(() => pintar()) : null;
  const quitarConfig = typeof contexto.suscribirConfig === "function" ? contexto.suscribirConfig(() => pintar()) : null;
  pintar();
  iniciarCarga();

  return {
    repintar: pintar,
    destruir() {
      if (destruido) return;
      destruido = true;
      if (typeof quitarDatos === "function") quitarDatos();
      if (typeof quitarConfig === "function") quitarConfig();
      vaciar(contenedor);
    }
  };
}

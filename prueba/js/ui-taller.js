// ui-taller.js · Pantalla «Taller de prácticas».
// Lista y abre las prácticas de taller-datos.js con taller.js. Todo texto entra con textContent.
// Sin red, sin analítica. No guarda nada por su cuenta: el retorno sale por deps.alVolver y lo recibe el plan.
// El Taller no sabe quién es la persona ni conoce la tarea: recibe un id y un contexto, y devuelve un retorno neutro.

import {
  ZONAS_TALLER, NOMBRES_MARCO, MARCADOR_PSICOLOGO, QUE_HACER_AL_PARAR, AYUDA_INMEDIATA, SENALES_COMUNES,
  RESULTADOS, TEXTOS_RESULTADO, NIVELES_POR_ZONA, PRACTICAS_TALLER
} from "./taller-datos.js";
import {
  filtrar, practicaPorId, puedeAbrir, pasosPara, guionPlano, construirRetorno, notaDeRetorno, referenciaDePractica, duracionSegundos
} from "./taller.js";
import { crearMarcapasos } from "./polar.js";
import { reglaPausa } from "./logica.js";
import { PSICOLOGO_DEFECTO } from "./datos.js";
import { revisarTextoLibre } from "./ui-crisis.js";
import { cargarManifiesto, audioDe, audioPermitido, montarAudioGuia } from "./ui-audio-guia.js";
import { enfocarTitulo, anunciar, conFocoConservado } from "./accesible.js";

export const NOMBRES_ZONA = Object.freeze({
  carga_pesada: "Carga pesada",
  reactiva: "Reactiva",
  construccion: "Construcción",
  cultivo: "Cultivo"
});
export const OPCIONES_TIEMPO = Object.freeze([3, 5, 10, 20]);
export const NOMBRES_SUPERVISION = Object.freeze({
  libre: "Libre",
  informar: "Cuéntaselo a tu psicólogo",
  acordada: "Solo si la acordaste con tu psicólogo"
});
export const NOMBRES_EVIDENCIA = Object.freeze({
  solida: "Evidencia sólida",
  moderada: "Evidencia moderada",
  limitada: "Evidencia limitada",
  sin_validacion: "Sin validación"
});
export const NOMBRES_MOTIVO = Object.freeze({
  invalida: "Esta práctica no está disponible.",
  carga_pesada: "Con un tema de carga pesada, a solas solo se regula el cuerpo, se registra y se prepara lo que se lleva a la sesión.",
  pausa: "Estás en pausa. Por ahora se abren solo las prácticas suaves.",
  sin_acuerdo: "Esta práctica se hace solo si la acordaste antes con tu psicólogo."
});
export const TEXTO_AVISO_ENTRADA =
  "El Taller no es un servicio de salud ni reemplaza a un profesional. Son prácticas cortas para hacer con calma. " + AYUDA_INMEDIATA;
export const TEXTO_VOZ_NO = "Este aparato no tiene una voz local. Lee el texto en pantalla.";
export const MAX_NOTA = 500;

// ---------------------------------------------------------------------------
// Ayudas de DOM

function crear(doc, tag, clase, texto) {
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
function boton(doc, texto, clase, alClick) {
  const b = crear(doc, "button", clase, texto);
  b.type = "button";
  if (alClick) b.addEventListener("click", alClick);
  return b;
}
function lista(doc, items, clase) {
  const ul = crear(doc, "ul", clase || "tl-lista");
  for (const t of items) ul.appendChild(crear(doc, "li", null, t));
  return ul;
}
function bloque(doc, titulo, items, clase) {
  if (!Array.isArray(items) || items.length === 0) return null;
  const s = crear(doc, "section", "tl-bloque" + (clase ? " " + clase : ""));
  agregar(s, crear(doc, "h3", null, titulo), lista(doc, items));
  return s;
}
function campo(doc, rotulo, control) {
  const l = crear(doc, "label", null, rotulo);
  l.appendChild(control);
  return l;
}
// Sección plegable nativa (details). La pestaña de ayuda del lector de pantalla la anuncia sola.
function plegable(doc, titulo, hijos, abierta) {
  const d = crear(doc, "details", "tl-plegable");
  if (abierta) d.open = true;
  d.appendChild(crear(doc, "summary", null, titulo));
  for (const h of hijos) { if (h) d.appendChild(h); }
  return d;
}
function selector(doc, opciones) {
  const s = crear(doc, "select");
  for (const [valor, texto] of opciones) {
    const o = crear(doc, "option", null, texto);
    o.value = valor;
    s.appendChild(o);
  }
  return s;
}

export function formatoSegundos(s) {
  const n = Math.max(0, Math.round(Number.isFinite(s) ? s : 0));
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}

function conPsi(texto, nombre) {
  return String(texto).split(MARCADOR_PSICOLOGO).join(nombre);
}

// ---------------------------------------------------------------------------

export function iniciarTaller(app, deps = {}) {
  const { doc, win, estado } = app;
  const catalogo = Array.isArray(deps.catalogo) ? deps.catalogo : PRACTICAS_TALLER;
  const reloj = typeof deps.reloj === "function" ? deps.reloj : () => (win.performance && win.performance.now ? win.performance.now() : Date.now());
  const alVolver = typeof deps.alVolver === "function" ? deps.alVolver : null;
  const raiz = deps.contenedor || doc.getElementById("view-taller") || crear(doc, "div");

  const pantalla = { nombre: "lista", practica: null, contexto: {}, paso: 0, referencia: "" };
  const filtros = { zona: "", minutos: "", marco: "" };
  let limpiar = () => {};
  let enCurso = false;
  let primeraVez = true;
  let candado = null;

  function nombrePsicologo() {
    const c = estado && estado.config;
    const n = c && typeof c.psicologo === "string" ? c.psicologo.trim() : "";
    return n || PSICOLOGO_DEFECTO;
  }

  function contextoPorDefecto() {
    let pausa = false;
    try { pausa = !!(estado && estado.datos && reglaPausa(estado.datos, estado.config).pausa); } catch (_) { pausa = false; }
    const ac = estado && estado.config && Array.isArray(estado.config.practicas_acordadas) ? estado.config.practicas_acordadas : [];
    return { pausa_activa: pausa, acordadas: ac.slice() };
  }
  function armarContexto(extra) {
    const base = typeof deps.contexto === "function" ? deps.contexto() : contextoPorDefecto();
    return { ...(base && typeof base === "object" ? base : {}), ...(extra && typeof extra === "object" ? extra : {}) };
  }

  // Modo inmersivo: la clase en-practica va en body solo mientras se pinta un paso (el CSS vive en app.css).
  // La pantalla se mantiene encendida con la API del navegador, si existe; sin ella no pasa nada.
  function aplicarModo(activo) {
    const cuerpo = doc.body;
    if (cuerpo && cuerpo.classList && typeof cuerpo.classList.toggle === "function") cuerpo.classList.toggle("en-practica", activo);
    const wl = win.navigator && win.navigator.wakeLock;
    if (activo && !candado && wl && typeof wl.request === "function") {
      candado = "pidiendo";
      Promise.resolve().then(() => wl.request("screen")).then((s) => {
        if (enCurso) candado = s; else { candado = null; if (s && typeof s.release === "function") s.release().catch(() => {}); }
      }).catch(() => { candado = null; });
    } else if (!activo && candado) {
      const s = candado;
      candado = null;
      if (s && typeof s.release === "function") { try { Promise.resolve(s.release()).catch(() => {}); } catch (_) { /* sin candado que soltar */ } }
    }
  }

  // sinFoco: se usa al repintar sobre la misma pantalla y en el primer pintado, para no robar el foco.
  function mostrar(fn, sinFoco) {
    limpiar();
    limpiar = () => {};
    vaciar(raiz);
    enCurso = false;
    fn();
    aplicarModo(enCurso);
    if (!sinFoco && !primeraVez && !enCurso) enfocarTitulo(raiz);
    primeraVez = false;
  }

  // ----- lista -----
  function pintarLista(sinFoco) {
    pantalla.nombre = "lista";
    mostrar(() => {
      agregar(raiz, crear(doc, "h1", null, "Taller de prácticas"), crear(doc, "p", "tl-aviso", TEXTO_AVISO_ENTRADA));

      const zona = selector(doc, [["", "Todas las zonas"], ...ZONAS_TALLER.map((z) => [z, NOMBRES_ZONA[z]])]);
      const tiempo = selector(doc, [["", "Cualquier tiempo"], ...OPCIONES_TIEMPO.map((m) => [String(m), "Hasta " + m + " min"])]);
      const marcosUsados = [...new Set(catalogo.map((p) => p.marco))];
      const marco = selector(doc, [["", "Todos los marcos"], ...marcosUsados.map((m) => [m, NOMBRES_MARCO[m] || m])]);
      zona.value = filtros.zona; tiempo.value = filtros.minutos; marco.value = filtros.marco;
      const barra = crear(doc, "div", "tl-filtros");
      agregar(barra, campo(doc, "Zona del mapa", zona), campo(doc, "Tiempo", tiempo), campo(doc, "Marco", marco));
      // Los filtros van plegados; si alguno está puesto, la sección se muestra abierta para que se vea.
      raiz.appendChild(plegable(doc, "Filtrar las prácticas", [barra], Boolean(filtros.zona || filtros.minutos || filtros.marco)));

      const cuerpo = crear(doc, "div", "tl-resultados");
      raiz.appendChild(cuerpo);

      function repintarResultados() {
        vaciar(cuerpo);
        const crit = {};
        if (filtros.zona) crit.zona = filtros.zona;
        if (filtros.minutos) crit.minutos = Number(filtros.minutos);
        if (filtros.marco) crit.marco = filtros.marco;
        const ctx = armarContexto();
        const items = filtrar(catalogo, crit);
        if (filtros.zona === "carga_pesada") {
          cuerpo.appendChild(crear(doc, "p", "tl-nota", NOMBRES_MOTIVO.carga_pesada));
        }
        if (ctx.pausa_activa) cuerpo.appendChild(crear(doc, "p", "tl-nota", NOMBRES_MOTIVO.pausa));
        if (items.length === 0) { cuerpo.appendChild(crear(doc, "p", "tl-vacio", "No hay prácticas con esos filtros.")); return; }
        for (const p of items) cuerpo.appendChild(tarjeta(p));
      }
      function alCambiar() {
        filtros.zona = zona.value; filtros.minutos = tiempo.value; filtros.marco = marco.value;
        repintarResultados();
      }
      zona.addEventListener("change", alCambiar);
      tiempo.addEventListener("change", alCambiar);
      marco.addEventListener("change", alCambiar);
      repintarResultados();
    }, sinFoco);
  }

  function tarjeta(p) {
    const t = crear(doc, "article", "tl-tarjeta tl-fila");
    agregar(t, crear(doc, "h2", null, p.nombre), crear(doc, "p", null, p.objetivo));
    t.appendChild(crear(doc, "p", "tl-datos", p.duracion_min + " min · " + (NOMBRES_MARCO[p.marco] || p.marco) + " · " + NOMBRES_SUPERVISION[p.supervision]));
    if (p.estado_contenido === "por_verificar") t.appendChild(crear(doc, "p", "tl-nota", "Contenido por verificar."));
    // Con el filtro de carga pesada, la práctica se abre ya como carga pesada: sin audio y sin los pasos omitidos.
    t.appendChild(boton(doc, "Ver práctica", "tl-btn", () => abrir(p.id, filtros.zona === "carga_pesada" ? { zona: "carga_pesada" } : undefined)));
    return t;
  }

  // ----- detalle -----
  function pintarDetalle(p, ctx) {
    pantalla.nombre = "detalle";
    pantalla.practica = p;
    pantalla.contexto = ctx;
    const psi = nombrePsicologo();
    const veredicto = puedeAbrir(p, ctx);
    mostrar(() => {
      agregar(raiz, boton(doc, "Volver al Taller", "tl-btn-sec", () => pintarLista()),
        crear(doc, "h1", null, p.nombre), crear(doc, "p", null, p.objetivo));
      raiz.appendChild(crear(doc, "p", "tl-datos", p.duracion_min + " min · " + (NOMBRES_MARCO[p.marco] || p.marco) + " · " + NOMBRES_SUPERVISION[p.supervision]));
      if (p.aviso_fuente) raiz.appendChild(crear(doc, "p", "tl-nota", p.aviso_fuente));
      if (p.estado_contenido === "por_verificar") raiz.appendChild(crear(doc, "p", "tl-nota", "Contenido por verificar."));

      // Primero lo que impide: cuándo no usarla y cuándo detenerse y derivar. Los cinco bloques de seguridad quedan abiertos y antes de «Empezar».
      agregar(raiz,
        bloque(doc, "Cuándo no usarla", p.cuando_no.map((t) => conPsi(t, psi)), "tl-no"),
        bloque(doc, "Cuándo detenerte", p.cuando_detenerse.map((t) => conPsi(t, psi)), "tl-parar"));
      const parar = crear(doc, "p", "tl-parar-texto", conPsi(QUE_HACER_AL_PARAR, psi));
      raiz.appendChild(parar);
      const der = crear(doc, "section", "tl-bloque tl-derivar");
      agregar(der, crear(doc, "h3", null, "Cuándo llevarlo a tu psicólogo"), crear(doc, "p", null, conPsi(p.derivar, psi)));
      raiz.appendChild(der);
      raiz.appendChild(bloque(doc, "Ten en cuenta", p.advertencias.map((t) => conPsi(t, psi))));

      if (!veredicto.ok) {
        const aviso = crear(doc, "div", "tl-bloqueo");
        aviso.setAttribute("role", "status");
        aviso.appendChild(crear(doc, "p", null, NOMBRES_MOTIVO[veredicto.motivo] || NOMBRES_MOTIVO.invalida));
        const alt = veredicto.alternativas.map((id) => practicaPorId(id, catalogo)).filter(Boolean);
        if (alt.length) {
          aviso.appendChild(crear(doc, "p", null, "Puedes abrir en cambio:"));
          for (const a of alt) aviso.appendChild(boton(doc, a.nombre, "tl-btn-sec", () => abrir(a.id, ctx)));
        }
        raiz.appendChild(aviso);
      } else {
        raiz.appendChild(boton(doc, "Empezar", "tl-btn", () => empezar(p, ctx)));
        // Guía en audio: solo si la práctica la tiene y el contexto la permite (nunca en carga pesada).
        if (audioPermitido(p, ctx).ok) {
          const cajaAudio = crear(doc, "div", "tl-audio");
          raiz.appendChild(cajaAudio);
          const manifiesto = deps.manifiestoAudio !== undefined ? Promise.resolve(deps.manifiestoAudio) : cargarManifiesto(win);
          manifiesto.then((m) => {
            const entrada = audioDe(m, p.id);
            if (entrada && pantalla.nombre === "detalle" && pantalla.practica === p) {
              cajaAudio.appendChild(boton(doc, "Escuchar la guía", "tl-btn-sec", () => pintarAudio(p, ctx, entrada)));
            }
          }).catch(() => {});
        }
      }

      // Lo demás, plegado: se abre solo si la persona lo pide.
      const pasos = lista(doc, pasosPara(p, ctx).map((x) => conPsi(x.texto, psi) + " (" + formatoSegundos(x.segundos) + ")"));
      const ev = crear(doc, "div", "tl-evidencia");
      agregar(ev, crear(doc, "p", null, NOMBRES_EVIDENCIA[p.evidencia.nivel] + ": " + p.evidencia.de_que), crear(doc, "p", null, p.evidencia.a_solas));
      const fuentes = p.fuentes.length ? lista(doc, p.fuentes.map((f) => f.ficha + " " + f.seccion + ": " + f.nota)) : null;
      agregar(raiz,
        p.cuando_usarla.length ? plegable(doc, "Cuándo usarla", [lista(doc, p.cuando_usarla.map((t) => conPsi(t, psi)))]) : null,
        p.materiales.length ? plegable(doc, "Qué necesitas", [lista(doc, p.materiales.map((t) => conPsi(t, psi)))]) : null,
        plegable(doc, "Pasos", [pasos]),
        plegable(doc, "Evidencia", [ev]),
        fuentes ? plegable(doc, "De dónde sale", [fuentes]) : null);
    });
  }

  // ----- guía en audio -----
  function pintarAudio(p, ctx, entrada) {
    pantalla.nombre = "audio";
    mostrar(() => {
      agregar(raiz, crear(doc, "h1", null, p.nombre));
      const r = montarAudioGuia(raiz, { doc, win, app, practica: p, ctx, entrada, catalogo });
      if (!r.ok) raiz.appendChild(crear(doc, "p", "tl-nota", "El audio no está disponible. Lee el texto de la práctica."));
      limpiar = () => r.destruir();
      raiz.appendChild(boton(doc, "Volver a la práctica", "tl-btn-sec", () => pintarDetalle(p, ctx)));
    });
  }

  // ----- paso a paso -----
  function empezar(p, ctx) {
    pantalla.paso = 0;
    pantalla.practica = p;
    pantalla.contexto = ctx;
    pantalla.pasos = pasosPara(p, ctx);
    pintarPaso();
  }

  function vozLocal() {
    const s = win.speechSynthesis;
    if (!s || typeof s.getVoices !== "function" || typeof win.SpeechSynthesisUtterance !== "function") return null;
    const voces = s.getVoices() || [];
    return voces.find((v) => v && v.localService === true) || null;
  }

  function pintarPaso() {
    const p = pantalla.practica;
    const psi = nombrePsicologo();
    const i = pantalla.paso;
    const pasos = pantalla.pasos || p.pasos;
    const paso = pasos[i];
    pantalla.nombre = "paso";
    mostrar(() => {
      enCurso = true;
      agregar(raiz, crear(doc, "h1", null, p.nombre),
        crear(doc, "p", "tl-datos", "Paso " + (i + 1) + " de " + pasos.length));
      const textoPaso = crear(doc, "p", "tl-paso", conPsi(paso.texto, psi));
      textoPaso.setAttribute("tabindex", "-1");
      raiz.appendChild(textoPaso);

      let vivo = true;
      let temporizador = 0;
      const crono = crear(doc, "div", "tl-crono");
      crono.setAttribute("role", "timer");
      crono.setAttribute("aria-live", "off"); // el cronómetro no se anuncia cada segundo
      raiz.appendChild(crono);
      const inicioPaso = reloj();
      const total = paso.segundos;
      const ayuda = paso.ayuda;

      let marcador = null;
      let circulo = null;
      let textoFase = null;
      if (ayuda && ayuda.tipo === "marcapasos") {
        marcador = crearMarcapasos({ respiraciones_por_minuto: ayuda.respiraciones_por_minuto, reloj });
        marcador.iniciar();
        circulo = crear(doc, "div", "tl-circulo");
        textoFase = crear(doc, "div", "tl-fase", "Listo");
        const caja = crear(doc, "div", "tl-marcapasos");
        agregar(caja, circulo, textoFase);
        raiz.appendChild(caja);
      }
      let areaTexto = null;
      if (ayuda && ayuda.tipo === "escritura") {
        areaTexto = crear(doc, "textarea");
        areaTexto.maxLength = 1000;
        areaTexto.rows = 4;
        raiz.appendChild(campo(doc, conPsi(ayuda.etiqueta, psi), areaTexto));
        raiz.appendChild(crear(doc, "p", "tl-nota", "Lo que escribes aquí no se guarda. Se borra al salir de este paso."));
      }

      function pintarTick() {
        if (!vivo) return;
        const t = Math.min(total, Math.max(0, (reloj() - inicioPaso) / 1000));
        crono.textContent = formatoSegundos(total - t);
        if (marcador) {
          const f = marcador.fase();
          textoFase.textContent = f.fase === "inhalar" ? "Inhala" : "Exhala";
          const escala = f.fase === "inhalar" ? 0.6 + 0.4 * f.progreso : 1 - 0.4 * f.progreso;
          if (circulo.style) circulo.style.transform = "scale(" + escala.toFixed(3) + ")";
        }
        temporizador = win.setTimeout(pintarTick, 250);
      }
      limpiar = () => {
        vivo = false;
        if (temporizador) win.clearTimeout(temporizador);
        if (marcador) marcador.detener();
        // Crisis: lo escrito en el paso no se guarda, pero se revisa antes de borrarlo, salga la persona por donde salga.
        if (areaTexto) { revisarTextoLibre(app, doc, "taller", areaTexto.value); areaTexto.value = ""; }
        if (win.speechSynthesis && typeof win.speechSynthesis.cancel === "function") win.speechSynthesis.cancel();
      };
      pintarTick();

      // Guion en texto, con voz solo si hay una voz local.
      const guion = crear(doc, "details", "tl-guion");
      guion.appendChild(crear(doc, "summary", null, "Guion de la práctica"));
      guion.appendChild(lista(doc, guionPlano(p).map((t) => conPsi(t, psi))));
      const voz = vozLocal();
      if (voz) {
        guion.appendChild(boton(doc, "Leer en voz alta", "tl-btn-sec", () => {
          const s = win.speechSynthesis;
          s.cancel();
          const u = new win.SpeechSynthesisUtterance(guionPlano(p).map((t) => conPsi(t, psi)).join(" "));
          u.voice = voz;
          u.lang = voz.lang || "es-CO";
          s.speak(u);
        }));
      } else {
        guion.appendChild(crear(doc, "p", "tl-nota", TEXTO_VOZ_NO));
      }
      raiz.appendChild(guion);

      const acciones = crear(doc, "div", "tl-acciones");
      const ultimo = i === pasos.length - 1;
      acciones.appendChild(boton(doc, ultimo ? "Terminar" : "Siguiente", "tl-btn", () => {
        if (ultimo) pintarRetorno("completa"); else { pantalla.paso = i + 1; pintarPaso(); }
      }));
      acciones.appendChild(boton(doc, "Detener", "tl-btn-parar", () => pintarDetenida()));
      raiz.appendChild(acciones);

      // Cambio de paso: el foco va al texto del paso y se anuncia.
      if (typeof textoPaso.focus === "function") textoPaso.focus();
      anunciar(doc, "Paso " + (i + 1) + " de " + pasos.length + ". " + conPsi(paso.texto, psi));
    });
  }

  // ----- detenida: texto de parada y luego el retorno -----
  function pintarDetenida() {
    const psi = nombrePsicologo();
    pantalla.nombre = "detenida";
    mostrar(() => {
      agregar(raiz, crear(doc, "h1", null, "Práctica detenida"),
        crear(doc, "p", "tl-parar-texto", conPsi(QUE_HACER_AL_PARAR, psi)),
        crear(doc, "p", "tl-nota", AYUDA_INMEDIATA),
        boton(doc, "Seguir", "tl-btn", () => pintarRetorno("detenida")));
    });
  }

  // ----- cómo fue -----
  function pintarRetorno(resultadoInicial) {
    const p = pantalla.practica;
    const psi = nombrePsicologo();
    pantalla.nombre = "retorno";
    mostrar(() => {
      agregar(raiz, crear(doc, "h1", null, "¿Cómo fue?"), crear(doc, "p", null, p.nombre));
      const grupo = crear(doc, "div", "tl-opciones");
      grupo.setAttribute("role", "radiogroup");
      const radios = {};
      for (const r of RESULTADOS) {
        const e = doc.createElement("input");
        e.type = "radio";
        e.name = "tl-resultado";
        e.value = r;
        e.checked = r === resultadoInicial;
        radios[r] = e;
        const l = crear(doc, "label", "casilla");
        agregar(l, e, crear(doc, "span", null, TEXTOS_RESULTADO[r]));
        grupo.appendChild(l);
      }
      raiz.appendChild(grupo);

      const senal = selector(doc, [["", "Elige la señal"], ...SENALES_COMUNES.map((s) => [s.id, s.texto]), ["otra", "Otra señal"]]);
      const nivel = selector(doc, [["", "No sé / ninguno"], ...ZONAS_TALLER.flatMap((z) => NIVELES_POR_ZONA[z]).map((n) => [n, n])]);
      const cajaDetenida = crear(doc, "div", "tl-detenida");
      agregar(cajaDetenida, campo(doc, "¿Qué señal apareció?", senal), campo(doc, "Si quieres, ¿qué tema apareció?", nivel));
      raiz.appendChild(cajaDetenida);

      const nota = crear(doc, "textarea");
      nota.maxLength = MAX_NOTA;
      nota.rows = 3;
      // La nota solo se guarda cuando la práctica viene de una tarea del plan; sin tarea no hay dónde anotarla.
      if (typeof pantalla.contexto.tarea_id === "string" && pantalla.contexto.tarea_id !== "") {
        raiz.appendChild(campo(doc, "Una nota, si quieres (hasta " + MAX_NOTA + " caracteres)", nota));
      }

      const errores = crear(doc, "p", "tl-errores");
      errores.setAttribute("role", "alert");
      raiz.appendChild(errores);

      function elegido() { return RESULTADOS.find((r) => radios[r].checked) || ""; }
      function actualizar() { cajaDetenida.hidden = elegido() !== "detenida"; }
      for (const r of RESULTADOS) radios[r].addEventListener("change", actualizar);
      actualizar();

      raiz.appendChild(boton(doc, "Listo", "tl-btn", () => {
        revisarTextoLibre(app, doc, "taller", nota.value);
        const res = construirRetorno({
          practica_id: p.id, resultado: elegido(), senal: senal.value, nivel_aparecio: nivel.value, nota: nota.value
        });
        if (!res.ok) { errores.textContent = res.errores.join(" "); return; }
        cerrarRetorno(p, res.retorno, psi);
      }));
    });
  }

  function cerrarRetorno(p, retorno, psi) {
    const textoNota = notaDeRetorno(retorno, catalogo);
    const info = {
      practica_id: p.id,
      referencia: referenciaDePractica(p.id),
      tarea_id: typeof pantalla.contexto.tarea_id === "string" ? pantalla.contexto.tarea_id : "",
      retorno,
      nota: textoNota,
      destino: p.destino || ""
    };
    let guardado = info.tarea_id !== "";
    if (alVolver) {
      try { guardado = alVolver(info) === true || guardado; } catch (_) { /* el plan decide qué hacer con su error */ }
    }
    pantalla.nombre = "fin";
    mostrar(() => {
      agregar(raiz, crear(doc, "h1", null, guardado ? "Anotado" : "Listo"), crear(doc, "p", "tl-resumen", textoNota));
      if (!guardado) raiz.appendChild(crear(doc, "p", "tl-parar-texto", "Esta práctica no queda guardada en la aplicación."));
      if (retorno.llevar_a_sesion) {
        raiz.appendChild(crear(doc, "p", "tl-parar-texto", conPsi("Llévalo a {psicologo}. No lo explores más a solas.", psi)));
      }
      if (p.destino === "diario" && typeof app.irA === "function") {
        raiz.appendChild(boton(doc, "Ir al diario", "tl-btn", () => app.irA("diario")));
      }
      if (p.destino === "sesion_corta" && typeof app.irA === "function") {
        raiz.appendChild(boton(doc, "Ir a la sesión corta", "tl-btn", () => app.irA("corta")));
      }
      raiz.appendChild(boton(doc, "Volver al Taller", "tl-btn-sec", () => pintarLista()));
    });
  }

  // ----- entrada -----
  /** Abre una práctica por id. El contexto (nivel, pausa, acordadas) lo arma la app; el Taller no sabe de la tarea. */
  function abrir(id, contextoExtra) {
    const p = practicaPorId(id, catalogo);
    if (!p) { pintarLista(); return false; }
    pintarDetalle(p, armarContexto(contextoExtra));
    return true;
  }

  function repintar() {
    if (pantalla.nombre === "lista") conFocoConservado(raiz, () => pintarLista(true));
    else if (pantalla.nombre === "paso") aplicarModo(true); // práctica en curso: se repone el modo sin reiniciar el paso
  }

  function salir() { limpiar(); limpiar = () => {}; enCurso = false; aplicarModo(false); }

  pintarLista();
  return {
    abrir,
    repintar,
    salir,
    pantalla: () => pantalla.nombre,
    filtros: () => ({ ...filtros }),
    duracion: (id) => { const p = practicaPorId(id, catalogo); return p ? duracionSegundos(p) : 0; }
  };
}

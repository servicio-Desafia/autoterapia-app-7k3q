// ui-practica-banda.js · Pantalla «Práctica con banda» (propietario: módulo banda).
// Hace una práctica del Taller con la banda de pulso: conecta, mide dos ventanas quietas (inicio y cierre)
// alrededor de la práctica y dice la tendencia del cuerpo con palabras. Todo texto entra con textContent.
// Sin red, sin analítica. No toca el almacén: guarda por deps.escritor.guardar y lee deps.leerMediciones.
// No se monta sola: la abre el integrador con abrir(practica_id).
//
// Lo que esta pantalla no hace: no da calificaciones, no combina el pulso con su variación, no fija valores a alcanzar
// y no dice que un número sea bueno o malo. Sin banda funciona con la lectura simulada de polar.js y lo dice;
// una lectura simulada nunca se guarda.

import { QUE_HACER_AL_PARAR, AYUDA_INMEDIATA, MARCADOR_PSICOLOGO } from "./taller-datos.js";
import { practicaPorId, puedeAbrir, pasosPara, guionPlano, zonaDeNivel } from "./taller.js";
import { crearFuentePolar, crearFuenteSimulada, crearMarcapasos, soportaBluetooth } from "./polar.js";
import { generarTraza } from "./sim/trazas.js";
import { reglaPausa } from "./logica.js";
import { revisarTextoLibre } from "./ui-crisis.js";
import { PSICOLOGO_DEFECTO } from "./datos.js";
import {
  COLECCION_MEDICION, ACCION_MEDICION, POSTURAS, NOMBRES_POSTURA, RESPIRACIONES, NOMBRES_RESPIRACION,
  TITULO_TENDENCIA, TEXTO_TENDENCIA, AVISO_NUMERO, AVISO_PROTOCOLO, AVISO_DURACION, AVISO_SIMULADA,
  AVISO_SIN_BANDA, AVISO_PSICOLOGO, TEXTO_NO_SE_GUARDA_INCOMPLETA,
  crearMedicionBanda, validarProtocolo, respiracionSugerida, marcapasosDePaso, fechaHoraLocal, formatoReloj,
  lineaBase, comparar, lineasTendencia, armarMedicion,
} from "./practica-banda.js";

export const NOMBRES_MOTIVO = Object.freeze({
  invalida: "Esta práctica no está disponible.",
  carga_pesada: "Con un tema de carga pesada, a solas solo se regula el cuerpo. Aquí solo está la respiración lenta.",
  pausa: "Estás en pausa. Por ahora se abren solo las prácticas suaves.",
  nivel_desconocido: "No se reconoce el tema. Por ahora solo se regula el cuerpo.",
  sin_acuerdo: "Esta práctica se hace solo si la acordaste antes con tu psicólogo.",
  sin_banda_en_carga_pesada: "Con un tema de carga pesada, la banda se usa solo con la respiración lenta.",
});

export const TEXTO_INICIO = "Quédate quieto, en la postura que elegiste y con respiración normal. Que sean al menos 2 minutos.";
export const TEXTO_CIERRE = "Vuelve a quedarte quieto, en la misma postura y con respiración normal. Que sean al menos 2 minutos.";
export const TEXTO_PRACTICA_NUMEROS = "Mientras practicas, los números están ocultos. Respira y deja que el cuerpo haga lo suyo.";
export const TEXTO_SIN_BLUETOOTH = "Este aparato no permite conectar la banda por Bluetooth.";
export const TEXTO_GUARDADA = "Medición guardada.";
export const TEXTO_NO_GUARDAR_SIMULADA = "Esta lectura es simulada y no se guarda.";
export const TEXTO_SIN_ESCRITOR = "No se puede guardar en este momento.";
export const MAX_NOTA = 500;
export const VELOCIDAD_SIMULADA = 10;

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
  b.addEventListener("click", alClick);
  return b;
}
function lista(doc, items) {
  const ul = crear(doc, "ul", "pb-lista");
  for (const t of items) ul.appendChild(crear(doc, "li", null, t));
  return ul;
}
function conPsi(texto, nombre) {
  return String(texto).split(MARCADOR_PSICOLOGO).join(nombre);
}
function opcionRadio(doc, nombre, valor, rotulo, marcado) {
  const e = doc.createElement("input");
  e.type = "radio";
  e.name = nombre;
  e.value = valor;
  e.checked = marcado;
  const l = crear(doc, "label", "casilla");
  agregar(l, e, crear(doc, "span", null, rotulo));
  return { etiqueta: l, entrada: e };
}
function numeroTexto(v) {
  return v === null || v === undefined ? "—" : String(Math.round(v));
}

// ---------------------------------------------------------------------------

export function iniciarPracticaBanda(app, deps = {}) {
  const { doc, win, estado } = app;
  const catalogo = Array.isArray(deps.catalogo) ? deps.catalogo : undefined;
  const reloj = typeof deps.reloj === "function" ? deps.reloj : () => (win.performance && win.performance.now ? win.performance.now() : Date.now());
  const ahora = typeof deps.ahora === "function" ? deps.ahora : () => new Date();
  const alVolver = typeof deps.alVolver === "function" ? deps.alVolver : null;
  const raiz = deps.contenedor || doc.getElementById("view-practica-banda") || crear(doc, "div");
  const velocidad = Number.isFinite(deps.velocidad_simulada) && deps.velocidad_simulada > 0 ? deps.velocidad_simulada : VELOCIDAD_SIMULADA;

  const pant = {
    nombre: "cerrada", practica: null, ctx: {}, med: null, fuente: null, simulada: false,
    postura: "sentado", respiracion: "libre", inicioReal: null, verNumeros: true, paso: 0, pasos: [],
  };
  let limpiar = () => {};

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
  function esCargaPesada(ctx) {
    return ctx.zona === "carga_pesada" || (ctx.nivel !== undefined && ctx.nivel !== null && ctx.nivel !== "" && zonaDeNivel(ctx.nivel) === "carga_pesada");
  }
  function bluetoothDisponible() {
    if (typeof deps.bluetoothDisponible === "function") return !!deps.bluetoothDisponible();
    return soportaBluetooth(win.navigator);
  }

  function mostrar(fn) {
    limpiar();
    limpiar = () => {};
    vaciar(raiz);
    fn();
  }

  async function soltarFuente() {
    const med = pant.med;
    pant.med = null;
    pant.fuente = null;
    if (med) { try { await med.desconectar(); } catch (_) { /* ya estaba cerrada */ } }
  }

  function salir(info) {
    soltarFuente();
    limpiar();
    limpiar = () => {};
    vaciar(raiz);
    pant.nombre = "cerrada";
    if (alVolver) alVolver({ practica_id: pant.practica ? pant.practica.id : "", guardada: false, detenida: false, medicion_id: "", ...info });
  }

  // El ritmo de las pantallas con lectura: se repinta cada cuarto de segundo mientras la pantalla vive.
  function conLatido(pintar) {
    let vivo = true;
    let id = 0;
    function vuelta() {
      if (!vivo) return;
      pintar();
      id = win.setTimeout(vuelta, 250);
    }
    limpiar = () => { vivo = false; if (id) win.clearTimeout(id); };
    vuelta();
  }

  function avisoSimulada() {
    return pant.simulada ? crear(doc, "p", "pb-simulada", AVISO_SIMULADA) : null;
  }

  // ----- preparación -----

  function motivoBloqueo() {
    const p = pant.practica;
    if (!p) return "invalida";
    const r = puedeAbrir(p, pant.ctx);
    if (!r.ok) return r.motivo;
    if (esCargaPesada(pant.ctx) && p.id !== "respiracion_lenta") return "sin_banda_en_carga_pesada";
    return "";
  }

  function pintarPreparar(mensaje) {
    const p = pant.practica;
    pant.nombre = "preparar";
    mostrar(() => {
      agregar(raiz, crear(doc, "h1", null, "Práctica con banda"), crear(doc, "p", "pb-practica", p ? p.nombre : ""));
      const bloqueo = motivoBloqueo();
      if (bloqueo) {
        agregar(raiz, crear(doc, "p", "pb-bloqueo", NOMBRES_MOTIVO[bloqueo] || NOMBRES_MOTIVO.invalida),
          boton(doc, "Volver", "pb-btn-sec", () => salir({})));
        return;
      }
      agregar(raiz, crear(doc, "h2", null, TITULO_TENDENCIA),
        crear(doc, "p", "pb-nota", TEXTO_TENDENCIA),
        crear(doc, "p", "pb-nota", AVISO_PROTOCOLO),
        crear(doc, "p", "pb-nota", AVISO_NUMERO));

      const caja = crear(doc, "div", "pb-bloque");
      agregar(caja, crear(doc, "h2", null, "Cómo lo vas a hacer"));
      const gp = crear(doc, "div", "pb-opciones");
      gp.setAttribute("role", "radiogroup");
      gp.setAttribute("aria-label", "Postura");
      const radiosPostura = {};
      for (const v of POSTURAS) {
        const o = opcionRadio(doc, "pb-postura", v, NOMBRES_POSTURA[v], v === pant.postura);
        radiosPostura[v] = o.entrada;
        gp.appendChild(o.etiqueta);
      }
      agregar(caja, crear(doc, "p", "pb-rotulo", "Postura"), gp);
      const gr = crear(doc, "div", "pb-opciones");
      gr.setAttribute("role", "radiogroup");
      gr.setAttribute("aria-label", "Respiración durante la práctica");
      const radiosResp = {};
      for (const v of RESPIRACIONES) {
        const o = opcionRadio(doc, "pb-respiracion", v, NOMBRES_RESPIRACION[v], v === pant.respiracion);
        radiosResp[v] = o.entrada;
        gr.appendChild(o.etiqueta);
      }
      agregar(caja, crear(doc, "p", "pb-rotulo", "Respiración durante la práctica"), gr);
      const fh = fechaHoraLocal(ahora());
      agregar(caja, crear(doc, "p", "pb-datos", "Hora de esta medición: " + fh.hora));
      raiz.appendChild(caja);

      const estadoBanda = crear(doc, "p", "pb-estado-banda", mensaje || "");
      estadoBanda.setAttribute("role", "status");
      const errores = crear(doc, "p", "pb-errores");
      errores.setAttribute("role", "alert");

      const elegido = (radios) => Object.keys(radios).find((k) => radios[k].checked) || "";
      function leerProtocolo() {
        pant.postura = elegido(radiosPostura);
        pant.respiracion = elegido(radiosResp);
        return validarProtocolo({ practica_id: p.id, postura: pant.postura, respiracion: pant.respiracion });
      }

      async function conectar(simulada) {
        const v = leerProtocolo();
        if (!v.ok) { errores.textContent = v.errores.join(" "); return; }
        errores.textContent = "";
        pant.simulada = simulada;
        let fuente;
        try {
          fuente = typeof deps.crearFuente === "function"
            ? deps.crearFuente({ simulada, practica_id: p.id })
            : simulada ? fuenteSimulada(p) : crearFuentePolar();
          pant.med = crearMedicionBanda({ ...v.protocolo, fuente });
        } catch (_) {
          errores.textContent = "No se pudo preparar la lectura.";
          return;
        }
        pant.fuente = fuente;
        estadoBanda.textContent = "Conectando…";
        const med = pant.med;
        try {
          await med.conectar();
        } catch (_) {
          if (pant.med === med) {
            await soltarFuente();
            pintarPreparar("No se pudo conectar la banda.");
          }
          return;
        }
        if (pant.med !== med) return;
        pintarMedicion();
      }

      const acciones = crear(doc, "div", "pb-acciones");
      if (bluetoothDisponible()) {
        acciones.appendChild(boton(doc, "Conectar la banda", "pb-btn", () => conectar(false)));
      } else {
        agregar(raiz, crear(doc, "p", "pb-nota", TEXTO_SIN_BLUETOOTH));
      }
      if (!esCargaPesada(pant.ctx)) {
        acciones.appendChild(boton(doc, "Probar con lectura simulada", "pb-btn-sec", () => conectar(true)));
      }
      acciones.appendChild(boton(doc, "Volver", "pb-btn-sec", () => salir({})));
      agregar(raiz, estadoBanda, errores, acciones);
      if (!esCargaPesada(pant.ctx)) agregar(raiz, crear(doc, "p", "pb-nota", AVISO_SIN_BANDA));
    });
  }

  function fuenteSimulada(p) {
    const escenario = p.id === "respiracion_lenta" || p.id === "arbol" ? "respiracion_lenta" : "reposo_estable";
    const traza = generarTraza({ escenario, semilla: 7 });
    return crearFuenteSimulada(traza.paquetes, { tiempoReal: true, velocidad });
  }

  // ----- medición del inicio y del cierre -----

  function pintarMedicion() {
    const med = pant.med;
    if (!med) return pintarPreparar();
    const fase0 = med.estado().fase;
    const esCierre = fase0 === "cierre";
    pant.nombre = esCierre ? "cierre" : "inicio";
    mostrar(() => {
      agregar(raiz, crear(doc, "h1", null, esCierre ? "Medición del cierre" : "Medición del inicio"),
        crear(doc, "p", "pb-practica", pant.practica.nombre), avisoSimulada());
      agregar(raiz, crear(doc, "p", "pb-paso", esCierre ? TEXTO_CIERRE : TEXTO_INICIO));

      const vivo = crear(doc, "div", "pb-vivo");
      const pulso = crear(doc, "div", "pb-pulso");
      const variacion = crear(doc, "div", "pb-variacion");
      const crono = crear(doc, "div", "pb-crono");
      crono.setAttribute("role", "timer");
      const conexion = crear(doc, "p", "pb-conexion");
      conexion.setAttribute("role", "status");
      const aviso = crear(doc, "p", "pb-aviso-duracion");
      const contacto = crear(doc, "p", "pb-aviso-contacto");
      agregar(vivo, pulso, variacion, crono);
      agregar(raiz, vivo, conexion, contacto, aviso, crear(doc, "p", "pb-nota", AVISO_NUMERO));

      const acciones = crear(doc, "div", "pb-acciones");
      const principal = boton(doc, "", "pb-btn", () => {
        const fase = med.estado().fase;
        if (fase === "preparada") {
          pant.inicioReal = ahora();
          med.comenzar();
          pintarMedicion();
        } else if (fase === "inicio") {
          med.pasarAPractica();
          pintarPractica();
        } else if (fase === "cierre") {
          med.terminar();
          pintarResultado();
        }
      });
      acciones.appendChild(principal);
      acciones.appendChild(boton(doc, "Marcar este momento", "pb-btn-sec", () => { med.marcar(""); }));
      acciones.appendChild(boton(doc, "Salir sin guardar", "pb-btn-parar", () => salir({})));
      raiz.appendChild(acciones);

      conLatido(() => {
        const e = med.estado();
        const preparada = e.fase === "preparada";
        pulso.textContent = "Pulso: " + numeroTexto(e.fc_actual);
        variacion.textContent = "Variación de la ventana: " + numeroTexto(e.rmssd_ventana);
        crono.textContent = preparada ? "0:00" : formatoReloj(e.t_fase_s);
        principal.textContent = preparada ? "Empezar la medición" : e.fase === "inicio" ? "Pasar a la práctica" : "Terminar la medición";
        contacto.textContent = e.sin_contacto ? "La banda no toca la piel. Ajústala." : "";
        conexion.textContent = e.conectada ? (pant.simulada ? "Lectura simulada en marcha." : "Banda conectada.") : "Sin lectura. La medición sigue con lo que ya llegó.";
        aviso.textContent = !preparada && e.poco_fiable ? AVISO_DURACION + " Faltan " + formatoReloj(e.falta_s) + "." : "";
      });
    });
  }

  // ----- la práctica -----

  function pintarPractica() {
    const med = pant.med;
    const p = pant.practica;
    if (!med) return pintarPreparar();
    pant.nombre = "practica";
    pant.paso = 0;
    pant.pasos = pasosPara(p, pant.ctx);
    pant.verNumeros = false;
    pintarPaso();
  }

  function pintarPaso() {
    const med = pant.med;
    const p = pant.practica;
    if (!med) return pintarPreparar();
    const psi = nombrePsicologo();
    const i = pant.paso;
    const pasos = pant.pasos;
    const paso = pasos[i];
    pant.nombre = "paso";
    mostrar(() => {
      agregar(raiz, crear(doc, "h1", null, p.nombre),
        crear(doc, "p", "pb-datos", "Paso " + (i + 1) + " de " + pasos.length), avisoSimulada());
      agregar(raiz, crear(doc, "p", "pb-paso", conPsi(paso.texto, psi)));

      const crono = crear(doc, "div", "pb-crono");
      crono.setAttribute("role", "timer");
      raiz.appendChild(crono);
      const inicioPaso = reloj();
      const total = paso.segundos;

      const ayuda = marcapasosDePaso(p, paso);
      let marcador = null;
      let circulo = null;
      let textoFase = null;
      if (ayuda) {
        marcador = crearMarcapasos({ respiraciones_por_minuto: ayuda.respiraciones_por_minuto, reloj });
        marcador.iniciar();
        circulo = crear(doc, "div", "pb-circulo");
        textoFase = crear(doc, "div", "pb-fase", "Listo");
        const caja = crear(doc, "div", "pb-marcapasos");
        agregar(caja, circulo, textoFase);
        raiz.appendChild(caja);
      }

      const numeros = crear(doc, "p", "pb-numeros");
      numeros.setAttribute("role", "status");
      const aviso = crear(doc, "p", "pb-nota", TEXTO_PRACTICA_NUMEROS);
      const alterna = boton(doc, "", "pb-btn-sec", () => { pant.verNumeros = !pant.verNumeros; });
      agregar(raiz, numeros, aviso);

      const detalle = crear(doc, "details", "pb-guion");
      detalle.appendChild(crear(doc, "summary", null, "Guion de la práctica"));
      detalle.appendChild(lista(doc, guionPlano(p).map((t) => conPsi(t, psi))));
      raiz.appendChild(detalle);

      const acciones = crear(doc, "div", "pb-acciones");
      const ultimo = i === pasos.length - 1;
      acciones.appendChild(boton(doc, ultimo ? "Terminar la práctica" : "Siguiente", "pb-btn", () => {
        if (ultimo) { med.pasarACierre(); pintarMedicion(); } else { pant.paso = i + 1; pintarPaso(); }
      }));
      acciones.appendChild(alterna);
      acciones.appendChild(boton(doc, "Marcar este momento", "pb-btn-sec", () => { med.marcar(""); }));
      acciones.appendChild(boton(doc, "Detener", "pb-btn-parar", () => pintarDetenida()));
      raiz.appendChild(acciones);

      conLatido(() => {
        const t = Math.min(total, Math.max(0, (reloj() - inicioPaso) / 1000));
        crono.textContent = formatoReloj(total - t);
        if (marcador) {
          const f = marcador.fase();
          textoFase.textContent = f.fase === "inhalar" ? "Inhala" : "Exhala";
          const escala = f.fase === "inhalar" ? 0.6 + 0.4 * f.progreso : 1 - 0.4 * f.progreso;
          if (circulo.style) circulo.style.transform = "scale(" + escala.toFixed(3) + ")";
        }
        const e = med.estado();
        numeros.textContent = pant.verNumeros ? "Pulso: " + numeroTexto(e.fc_actual) : "";
        numeros.hidden = !pant.verNumeros;
        aviso.hidden = pant.verNumeros;
        alterna.textContent = pant.verNumeros ? "Ocultar los números" : "Ver los números";
      });
      const anterior = limpiar;
      limpiar = () => { anterior(); if (marcador) marcador.detener(); };
    });
  }

  function pintarDetenida() {
    const psi = nombrePsicologo();
    pant.nombre = "detenida";
    mostrar(() => {
      agregar(raiz, crear(doc, "h1", null, "Práctica detenida"),
        crear(doc, "p", "pb-parar-texto", conPsi(QUE_HACER_AL_PARAR, psi)),
        crear(doc, "p", "pb-nota", AYUDA_INMEDIATA),
        crear(doc, "p", "pb-nota", "No se guarda ninguna medición de esta vez."),
        boton(doc, "Seguir", "pb-btn", () => salir({ detenida: true })));
    });
  }

  // ----- resultado -----

  function pintarResultado() {
    const med = pant.med;
    if (!med) return pintarPreparar();
    const p = pant.practica;
    const psi = nombrePsicologo();
    const r = med.resultado();
    pant.nombre = "resultado";
    mostrar(() => {
      agregar(raiz, crear(doc, "h1", null, TITULO_TENDENCIA), crear(doc, "p", "pb-practica", p.nombre), avisoSimulada());
      if (!r.completa) {
        agregar(raiz, crear(doc, "p", "pb-bloqueo", TEXTO_NO_SE_GUARDA_INCOMPLETA),
          boton(doc, "Salir", "pb-btn", () => salir({})));
        return;
      }

      const zonaLineas = crear(doc, "div", "pb-bloque");
      const lineas = crear(doc, "div");
      zonaLineas.appendChild(lineas);
      raiz.appendChild(zonaLineas);

      const pintarLineas = (base) => {
        vaciar(lineas);
        const cmp = comparar(r, base);
        const frases = lineasTendencia(cmp);
        if (frases.length === 0) lineas.appendChild(crear(doc, "p", "pb-nota", "No hay con qué comparar."));
        else lineas.appendChild(lista(doc, frases));
      };
      pintarLineas(null);
      Promise.resolve()
        .then(() => (typeof deps.leerMediciones === "function" ? deps.leerMediciones() : []))
        .then((todas) => {
          if (pant.med !== med) return;
          pintarLineas(lineaBase(todas, { practica_id: p.id, postura: pant.postura }));
        })
        .catch(() => { /* sin línea base: se queda lo ya pintado */ });

      const nums = crear(doc, "details", "pb-numeros-detalle");
      nums.appendChild(crear(doc, "summary", null, "Ver los números"));
      const fila = (nombre, v) => "Pulso " + numeroTexto(v.fc_media) + ", variación " + numeroTexto(v.rmssd) +
        ", " + v.n_rr + " latidos válidos, " + formatoReloj(v.duracion_s) + ". (" + nombre + ")";
      nums.appendChild(lista(doc, [fila("inicio", r.inicio), fila("cierre", r.cierre)]));
      nums.appendChild(crear(doc, "p", "pb-nota", AVISO_NUMERO));
      raiz.appendChild(nums);
      raiz.appendChild(crear(doc, "p", "pb-nota", conPsi(AVISO_PSICOLOGO, psi)));

      const mensaje = crear(doc, "p", "pb-errores");
      mensaje.setAttribute("role", "alert");
      const acciones = crear(doc, "div", "pb-acciones");

      if (r.fuente === "simulada") {
        agregar(raiz, crear(doc, "p", "pb-nota", TEXTO_NO_GUARDAR_SIMULADA));
        acciones.appendChild(boton(doc, "Salir", "pb-btn", () => salir({})));
        agregar(raiz, mensaje, acciones);
        return;
      }

      const nota = crear(doc, "textarea");
      nota.maxLength = MAX_NOTA;
      nota.rows = 3;
      const etiquetaNota = crear(doc, "label", "pb-campo");
      agregar(etiquetaNota, crear(doc, "span", null, "Una nota, si quieres (hasta " + MAX_NOTA + " caracteres)"), nota);
      raiz.appendChild(etiquetaNota);

      let guardando = false;
      const guardar = boton(doc, "Guardar la medición", "pb-btn", async () => {
        if (guardando) return;
        if (!deps.escritor || typeof deps.escritor.guardar !== "function") { mensaje.textContent = TEXTO_SIN_ESCRITOR; return; }
        revisarTextoLibre(app, doc, "practica_banda", nota.value);
        const local = fechaHoraLocal(pant.inicioReal || ahora());
        const armado = armarMedicion({
          resultado: r, practica_id: p.id, postura: pant.postura, respiracion: pant.respiracion,
          fecha: local.fecha, hora: local.hora, ahora: ahora(), nota: nota.value,
        });
        if (!armado.ok) { mensaje.textContent = armado.errores.join(" "); return; }
        guardando = true;
        guardar.disabled = true;
        let res;
        try {
          res = await deps.escritor.guardar(COLECCION_MEDICION, armado.registro, ACCION_MEDICION);
        } catch (_) {
          res = { ok: false, errores: ["No se pudo guardar."] };
        }
        if (!res || res.ok !== true) {
          guardando = false;
          guardar.disabled = false;
          mensaje.textContent = res && Array.isArray(res.errores) && res.errores.length ? res.errores.join(" ") : "No se pudo guardar.";
          return;
        }
        pintarGuardada(armado.registro.id);
      });
      acciones.appendChild(guardar);
      acciones.appendChild(boton(doc, "Salir sin guardar", "pb-btn-parar", () => salir({})));
      agregar(raiz, mensaje, acciones);
    });
  }

  function pintarGuardada(id) {
    pant.nombre = "guardada";
    mostrar(() => {
      agregar(raiz, crear(doc, "h1", null, TEXTO_GUARDADA),
        crear(doc, "p", "pb-nota", "La tendencia se ve con varias mediciones, en la misma práctica y la misma postura."),
        boton(doc, "Listo", "pb-btn", () => salir({ guardada: true, medicion_id: id })));
    });
  }

  // ----- entrada -----

  return {
    /** Abre la práctica con banda. `extra` suma datos al contexto (por ejemplo `zona` o `nivel`). */
    abrir(practica_id, extra) {
      soltarFuente();
      const p = practicaPorId(practica_id, catalogo);
      pant.practica = p;
      pant.ctx = armarContexto(extra);
      pant.simulada = false;
      pant.postura = "sentado";
      pant.respiracion = respiracionSugerida(practica_id);
      pant.inicioReal = null;
      pintarPreparar();
    },
    /** Cierra la pantalla y suelta la banda, sin avisar. */
    cerrar() {
      soltarFuente();
      limpiar();
      limpiar = () => {};
      vaciar(raiz);
      pant.nombre = "cerrada";
    },
    repintar() {
      if (pant.nombre === "preparar") pintarPreparar();
    },
    pantalla: () => pant.nombre,
  };
}


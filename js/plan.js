// plan.js — lógica pura del plan de trabajo conjunto (propietario: PLAN).
// Importa solo datos.js y logica.js. No toca DOM, almacén, red ni reloj al cargar.
// Todo lo que depende de «hoy» recibe hoyISO como último parámetro.
// Las plantillas viven en js/plan/plantillas.json; la interfaz las lee y las pasa a instanciarPlantilla.

import { ZONAS, conPsicologo } from "./datos.js";
import { nuevoId, sumarDias, hoy, normalizarConfig, reglaPausa, esCargaPesada } from "./logica.js";

// ---------------------------------------------------------------- enumeraciones

const congelar = (a) => Object.freeze(a.slice());

export const TIPOS_TAREA = congelar([
  "practica", "estudio", "sesion_corta", "sesion_profunda", "ensayo_simulador",
  "conversacion", "llevar_a_sesion", "validacion", "otra"
]);
export const ESTADOS_PLAN = congelar(["borrador", "activo", "en_pausa", "cerrado"]);
export const ESTADOS_FASE = congelar(["por_iniciar", "en_curso", "cerrada"]);
export const ESTADOS_TAREA = congelar([
  "propuesta", "aceptada", "en_curso", "entregada", "vista_por_psicologo", "cerrada", "pospuesta", "descartada"
]);
export const ESTADOS_RECOMENDACION = congelar(["recibida", "leida", "aceptada", "convertida_en_tarea", "no_aplicada"]);
export const CLASES_RECOMENDACION = congelar(["indicacion", "ajuste_de_parametro", "pausa", "observacion"]);

export const ORIGENES_PLAN = congelar(["practica", "curso_fundamentos", "simulador", "fuentes", "libre"]);
export const ORIGENES_TAREA = congelar(["psicologo", "persona", "sistema"]);
export const RESPONSABLES = congelar(["persona", "psicologo", "ambos"]);
export const CLASES_ENTREGA = congelar(["nota", "escrito", "ejercicio", "registro_vinculado", "documento"]);
export const ALCANCES_PERMISO = congelar(["registro", "periodo"]);

/** Umbrales que el psicólogo puede proponer y rango entero válido (los mismos de normalizarConfig). */
export const PARAMETROS_AJUSTABLES = Object.freeze({
  umbral_pico_lpm: Object.freeze([5, 60]),
  pausa_sesiones_consecutivas: Object.freeze([2, 5]),
  pausa_dias_bienestar: Object.freeze([2, 7]),
  bienestar_umbral_bajo: Object.freeze([1, 4])
});

/** Colecciones cuyos registros pueden entrar a un paquete con permiso. */
export const COLECCIONES_COMPARTIBLES = congelar([
  "diario", "estudio", "sesiones", "sesion_corta", "bienestar",
  "entrega", "cita", "sesion_psicologo", "conclusion", "seguimiento", "documento", "aplicacion_test"
]);

/** Colecciones a las que puede apuntar un vínculo de una entrega. */
const VINCULABLES = congelar([
  "diario", "estudio", "sesiones", "sesion_corta", "bienestar", "plan", "fase", "tarea", "recomendacion",
  "cita", "sesion_psicologo", "conclusion", "seguimiento", "documento", "aplicacion_test", "avance_curso"
]);

// ---------------------------------------------------------------- utilidades internas

const MAX_LIBRE = 4000;
const MAX_CORTO = 200;
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const RE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const CLAVES_PROHIBIDAS = ["__proto__", "constructor", "prototype"];

const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const tieneProp = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const cad = (x) => (x === null || x === undefined ? "" : String(x));
const unaLinea = (x) => cad(x).replace(/\s*[\r\n]+\s*/g, " ").trim();
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const tieneClaveProhibida = (o) => Object.getOwnPropertyNames(o).some((k) => CLAVES_PROHIBIDAS.includes(k));

function esFechaISO(s) {
  if (typeof s !== "string" || !RE_FECHA.test(s)) return false;
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10));
  if (m < 1 || m > 12 || d < 1) return false;
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function esFechaHora(s) {
  return typeof s === "string" && s.length <= 40 && RE_ISO.test(s) && !Number.isNaN(Date.parse(s));
}

const hoyValido = (h) => (esFechaISO(h) ? h : hoy());
const lista = (a) => (Array.isArray(a) ? a.filter(esObjeto) : []);
const fechaDe = (iso) => (typeof iso === "string" && iso.length >= 10 && esFechaISO(iso.slice(0, 10)) ? iso.slice(0, 10) : "");

/** Quita tildes y pasa a minúsculas, para comparar texto. */
function plano(t) {
  return cad(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// ---------------------------------------------------------------- temas que no van a solas

const RAICES_CARGA_PESADA = (() => {
  const zona = ZONAS.find((z) => z.id === "carga_pesada");
  const nombres = zona ? zona.niveles.map(plano) : ["verguenza", "culpa", "apatia", "sufrimiento"];
  return [...nombres, "avergonz", "sufr", "apati"];
})();

const RAICES_TRATAMIENTO = [
  "medicaci", "medicament", "medicina", "pastilla", "psiquiatr", "antidepres", "ansiolit", "farmac", "dosis", "tratante"
];

function contieneRaiz(texto, raices) {
  const t = plano(texto);
  return raices.some((r) => {
    let i = t.indexOf(r);
    while (i !== -1) {
      const antes = i === 0 ? "" : t[i - 1];
      if (!/[a-z]/.test(antes)) return true;
      i = t.indexOf(r, i + 1);
    }
    return false;
  });
}

/** true si el texto toca vergüenza, culpa, apatía o sufrimiento. */
function tocaCargaPesada(texto) {
  return contieneRaiz(texto, RAICES_CARGA_PESADA);
}

/** true si el texto toca medicación o tratamiento clínico. Eso se conversa con el psicólogo y con el profesional tratante. */
function tocaTratamiento(texto) {
  return contieneRaiz(texto, RAICES_TRATAMIENTO);
}

// ---------------------------------------------------------------- contexto de validación

function crear(r) {
  const errores = [];
  const out = {};
  const falla = (m) => { errores.push(m); };

  const texto = (clave, max, obligatorio) => {
    const v = r[clave];
    let t = "";
    if (v !== null && v !== undefined) {
      if (typeof v !== "string") { falla("«" + clave + "» debe ser texto."); out[clave] = ""; return; }
      t = v.trim().slice(0, max).trimEnd();
    }
    if (obligatorio && !t) falla("Falta «" + clave + "».");
    out[clave] = t;
  };
  const opcion = (clave, permitidos, { vacio = false, defecto = "" } = {}) => {
    const v = r[clave];
    const t = typeof v === "string" ? v.trim() : v;
    if (t === undefined || t === null || t === "") {
      if (defecto) { out[clave] = defecto; return; }
      if (!vacio) falla("Falta «" + clave + "».");
      out[clave] = "";
      return;
    }
    if (typeof t !== "string" || !permitidos.includes(t)) { falla("Valor no válido en «" + clave + "»."); out[clave] = ""; return; }
    out[clave] = t;
  };
  const fecha = (clave, obligatorio) => {
    const v = r[clave];
    if (v === undefined || v === null || v === "") {
      if (obligatorio) falla("Falta «" + clave + "».");
      out[clave] = "";
      return;
    }
    if (!esFechaISO(v)) { falla("«" + clave + "» debe ser AAAA-MM-DD y existir en el calendario."); out[clave] = ""; return; }
    out[clave] = v;
  };
  const fechaHora = (clave, obligatorio) => {
    const v = r[clave];
    if (v === undefined || v === null || v === "") {
      if (obligatorio) falla("Falta «" + clave + "».");
      out[clave] = "";
      return;
    }
    if (!esFechaHora(v)) { falla("«" + clave + "» debe ser una fecha y hora ISO 8601."); out[clave] = ""; return; }
    out[clave] = v;
  };
  const referencia = (clave, prefijo, obligatorio) => {
    const v = r[clave];
    if (v === undefined || v === null || v === "") {
      if (obligatorio) falla("Falta «" + clave + "».");
      out[clave] = "";
      return;
    }
    if (typeof v !== "string" || v.length > 80 || !v.startsWith(prefijo) || v.length === prefijo.length) {
      falla("«" + clave + "» debe ser un identificador que empiece por " + prefijo + ".");
      out[clave] = "";
      return;
    }
    out[clave] = v;
  };
  const listaIds = (clave, prefijo, max) => {
    const v = r[clave];
    out[clave] = [];
    if (v === undefined || v === null) return;
    if (!Array.isArray(v)) { falla("«" + clave + "» debe ser una lista."); return; }
    if (v.length > max) { falla("«" + clave + "» admite como máximo " + max + " elementos."); return; }
    for (const x of v) {
      if (typeof x !== "string" || x.length > 80 || !x.startsWith(prefijo) || x.length === prefijo.length) {
        falla("«" + clave + "» trae un identificador no válido.");
        out[clave] = [];
        return;
      }
    }
    out[clave] = v.slice();
  };
  const bandera = (clave) => {
    const v = r[clave];
    if (v === undefined || v === null || v === "" || v === false) { out[clave] = ""; return; }
    if (v === true || v === "si") { out[clave] = "si"; return; }
    falla("«" + clave + "» debe ser «si» o vacío.");
    out[clave] = "";
  };
  return { errores, out, falla, texto, opcion, fecha, fechaHora, referencia, listaIds, bandera };
}

/** Campos comunes de las colecciones editables. */
function comunes(r, ctx, prefijo, autores, autorDefecto) {
  const { out, falla } = ctx;
  if (typeof r.id !== "string" || r.id.length < 1 || r.id.length > 80) falla("El id debe ser una cadena de 1 a 80 caracteres.");
  else if (!r.id.startsWith(prefijo) || r.id.length === prefijo.length) falla("El id debe empezar por " + prefijo + ".");
  out.id = typeof r.id === "string" ? r.id : "";
  ctx.fechaHora("creado", false);
  ctx.fechaHora("modificado", false);
  if (!out.modificado) out.modificado = out.creado;
  if (!out.creado) out.creado = out.modificado;
  const v = r.version;
  if (v === undefined || v === null || v === "") out.version = 1;
  else {
    const n = typeof v === "string" && /^\d{1,7}$/.test(v.trim()) ? Number(v) : v;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > 9999999) { falla("«version» debe ser un entero desde 1."); out.version = 1; }
    else out.version = n;
  }
  ctx.opcion("autor", autores, { defecto: autorDefecto });
  ctx.texto("aparato", MAX_CORTO, false);
}

function validar(x, cuerpo) {
  const malo = (errores) => ({ ok: false, errores, registro: null });
  if (!esObjeto(x)) return malo(["El registro debe ser un objeto."]);
  if (tieneClaveProhibida(x)) return malo(["El registro trae una clave no permitida."]);
  if (x.simulado === true) return malo(["Un registro simulado no entra al plan."]);
  const ctx = crear(x);
  cuerpo(x, ctx);
  if (ctx.errores.length) return malo(ctx.errores);
  return { ok: true, errores: [], registro: ctx.out };
}

const AUTORES = ["persona", "psicologo", "sistema"];

function cierre(ctx, nombre) {
  const { out, falla } = ctx;
  if (out.fecha_inicio && out.fecha_cierre && out.fecha_cierre < out.fecha_inicio) falla("«fecha_cierre» no puede ser anterior a «fecha_inicio».");
  if (out.estado === "cerrado" || out.estado === "cerrada") {
    if (!out.nota_cierre) falla("Cerrar " + nombre + " pide una nota de cierre.");
  }
}

// ---------------------------------------------------------------- validadores

export function validarPlan(x) {
  return validar(x, (r, ctx) => {
    comunes(r, ctx, "p_", AUTORES, "persona");
    ctx.texto("titulo", MAX_CORTO, true);
    ctx.texto("proposito", MAX_LIBRE, false);
    ctx.opcion("origen_plan", ORIGENES_PLAN, { defecto: "libre" });
    ctx.opcion("estado", ESTADOS_PLAN, { defecto: "borrador" });
    ctx.fecha("fecha_inicio", false);
    ctx.fecha("fecha_cierre", false);
    ctx.texto("nota_cierre", MAX_LIBRE, false);
    ctx.out.focos = [];
    const f = r.focos;
    if (f !== undefined && f !== null) {
      if (!Array.isArray(f)) ctx.falla("«focos» debe ser una lista.");
      else if (f.length > 12) ctx.falla("«focos» admite como máximo 12 elementos.");
      else if (f.some((t) => typeof t !== "string")) ctx.falla("«focos» solo admite texto.");
      else ctx.out.focos = f.map((t) => t.trim().slice(0, MAX_CORTO).trimEnd()).filter(Boolean);
    }
    cierre(ctx, "el plan");
  });
}

export function validarFase(x) {
  return validar(x, (r, ctx) => {
    comunes(r, ctx, "f_", AUTORES, "persona");
    ctx.referencia("plan_id", "p_", true);
    const o = r.orden;
    const n = typeof o === "string" && /^\d{1,3}$/.test(o.trim()) ? Number(o) : o;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > 999) { ctx.falla("«orden» debe ser un entero desde 1."); ctx.out.orden = 1; }
    else ctx.out.orden = n;
    ctx.texto("titulo", MAX_CORTO, true);
    ctx.texto("acuerdo_de_paso", MAX_LIBRE, false);
    ctx.opcion("estado", ESTADOS_FASE, { defecto: "por_iniciar" });
    ctx.fecha("fecha_inicio", false);
    ctx.fecha("fecha_cierre", false);
    ctx.texto("nota_cierre", MAX_LIBRE, false);
    cierre(ctx, "la fase");
  });
}

/**
 * Valida una tarea. contexto.nivel (opcional) es el nivel del mapa del tema que toca la tarea.
 * Una tarea sobre carga pesada solo puede ser de tipo llevar_a_sesion, con cualquier origen.
 * Lo mismo vale para lo que toque medicación o tratamiento clínico: se lleva al psicólogo.
 */
export function validarTarea(x, contexto) {
  return validar(x, (r, ctx) => {
    const origenCrudo = typeof r.origen === "string" ? r.origen.trim() : "";
    comunes(r, ctx, "t_", AUTORES, ORIGENES_TAREA.includes(origenCrudo) ? origenCrudo : "persona");
    ctx.referencia("plan_id", "p_", false);
    ctx.referencia("fase_id", "f_", false);
    if (ctx.out.fase_id && !ctx.out.plan_id) ctx.falla("Una tarea con fase necesita su plan.");
    ctx.texto("titulo", MAX_CORTO, true);
    ctx.texto("detalle", MAX_LIBRE, false);
    ctx.opcion("origen", ORIGENES_TAREA);
    ctx.opcion("responsable", RESPONSABLES, { defecto: "persona" });
    ctx.opcion("tipo", TIPOS_TAREA);
    ctx.opcion("estado", ESTADOS_TAREA, { defecto: "propuesta" });
    ctx.fecha("fecha_propuesta", false);
    ctx.fecha("fecha_sugerida", false);
    ctx.referencia("recomendacion_id", "r_", false);
    ctx.texto("referencia", MAX_CORTO, false);
    ctx.texto("evidencia_esperada", MAX_CORTO, false);
    ctx.referencia("sesion_id", "sp_", false);
    ctx.referencia("modulo_id", "mc_", false);

    const { out } = ctx;
    const sola = out.tipo !== "llevar_a_sesion";
    const nivel = esObjeto(contexto) && typeof contexto.nivel === "string" ? contexto.nivel.trim() : "";
    const textoTarea = [out.titulo, out.detalle, out.referencia, out.evidencia_esperada].join(" ");
    if (sola && out.tipo) {
      if (esCargaPesada(nivel) || tocaCargaPesada(textoTarea)) {
        ctx.falla("La carga pesada no se trabaja a solas: queda como tema para llevar a la sesión.");
      } else if (tocaTratamiento(textoTarea)) {
        ctx.falla("Lo que toca medicación o tratamiento clínico se conversa con tu psicólogo y con el profesional que te trata.");
      }
    }
    if (out.origen === "sistema" && out.tipo && !["llevar_a_sesion", "conversacion", "otra"].includes(out.tipo)) {
      ctx.falla("El sistema no propone técnicas: sus tareas solo llevan temas a la sesión o recuerdan la revisión.");
    }
  });
}

export function validarRecomendacion(x) {
  return validar(x, (r, ctx) => {
    comunes(r, ctx, "r_", ["psicologo"], "psicologo");
    ctx.fecha("fecha", true);
    ctx.texto("texto", MAX_LIBRE, true);
    ctx.opcion("clase", CLASES_RECOMENDACION);
    ctx.opcion("estado", ESTADOS_RECOMENDACION, { defecto: "recibida" });
    ctx.texto("motivo_no_aplicada", MAX_LIBRE, false);
    ctx.referencia("sesion_id", "sp_", false);
    ctx.opcion("ingresada_por", ["psicologo", "persona_en_sesion"], { defecto: "psicologo" });
    ctx.texto("paquete_origen", MAX_CORTO, false);
    const { out } = ctx;
    out.parametro = null;
    const p = r.parametro;
    if (p !== undefined && p !== null) {
      if (out.clase !== "ajuste_de_parametro") ctx.falla("Solo una recomendación de ajuste lleva parámetro.");
      else if (!esObjeto(p) || tieneClaveProhibida(p)) ctx.falla("«parametro» no es válido.");
      else if (typeof p.clave !== "string" || !tieneProp(PARAMETROS_AJUSTABLES, p.clave)) ctx.falla("«parametro.clave» no es un umbral ajustable.");
      else {
        const [min, max] = PARAMETROS_AJUSTABLES[p.clave];
        const v = typeof p.valor === "string" && /^\d{1,3}$/.test(p.valor.trim()) ? Number(p.valor) : p.valor;
        if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) ctx.falla("«parametro.valor» debe ser un entero entre " + min + " y " + max + ".");
        else out.parametro = { clave: p.clave, valor: String(v) };
      }
    } else if (out.clase === "ajuste_de_parametro") {
      ctx.falla("Una recomendación de ajuste necesita su parámetro.");
    }
    if (out.estado === "no_aplicada" && !out.motivo_no_aplicada) ctx.falla("Si no se aplica, se escribe por qué.");
  });
}

export function validarEntrega(x) {
  return validar(x, (r, ctx) => {
    comunes(r, ctx, "g_", AUTORES, "persona");
    ctx.referencia("tarea_id", "t_", true);
    ctx.fecha("fecha", true);
    ctx.texto("nota", MAX_LIBRE, false);
    ctx.opcion("clase", CLASES_ENTREGA, { defecto: "nota" });
    ctx.listaIds("documento_ids", "dc_", 10);
    ctx.bandera("compartir");
    ctx.out.vinculos = [];
    const v = r.vinculos;
    if (v !== undefined && v !== null) {
      if (!Array.isArray(v)) ctx.falla("«vinculos» debe ser una lista.");
      else if (v.length > 50) ctx.falla("«vinculos» admite como máximo 50 elementos.");
      else {
        const salida = [];
        let bien = true;
        v.forEach((e, i) => {
          const donde = "vinculos[" + i + "]";
          if (!esObjeto(e) || tieneClaveProhibida(e)) { ctx.falla(donde + " no es válido."); bien = false; return; }
          if (e.simulado === true) { ctx.falla(donde + ": un registro simulado no entra al plan."); bien = false; return; }
          if (typeof e.coleccion !== "string" || !VINCULABLES.includes(e.coleccion)) { ctx.falla(donde + ": «coleccion» no admitida."); bien = false; return; }
          if (typeof e.id !== "string" || e.id.length < 1 || e.id.length > 80) { ctx.falla(donde + ": «id» no válido."); bien = false; return; }
          salida.push({ coleccion: e.coleccion, id: e.id });
        });
        if (bien) ctx.out.vinculos = salida;
      }
    }
  });
}

export function validarPermiso(x) {
  return validar(x, (r, ctx) => {
    comunes(r, ctx, "k_", AUTORES, "persona");
    ctx.opcion("alcance", ALCANCES_PERMISO);
    ctx.opcion("coleccion", COLECCIONES_COMPARTIBLES);
    ctx.fechaHora("otorgado", true);
    ctx.fechaHora("revocado", false);
    ctx.texto("version_texto", MAX_CORTO, true);
    const { out } = ctx;
    if (!out.creado) out.creado = out.otorgado;
    if (!out.modificado) out.modificado = out.creado;
    if (out.otorgado && out.revocado && Date.parse(out.revocado) < Date.parse(out.otorgado)) ctx.falla("«revocado» no puede ser anterior a «otorgado».");
    if (out.alcance === "registro") {
      const id = r.registro_id;
      if (typeof id !== "string" || id.length < 1 || id.length > 80) ctx.falla("Un permiso por registro necesita «registro_id».");
      out.registro_id = typeof id === "string" ? id : "";
      out.desde = "";
      out.hasta = "";
    } else if (out.alcance === "periodo") {
      ctx.fecha("desde", true);
      ctx.fecha("hasta", true);
      if (out.desde && out.hasta && out.hasta < out.desde) ctx.falla("«hasta» no puede ser anterior a «desde».");
      out.registro_id = "";
    } else {
      out.registro_id = "";
      out.desde = "";
      out.hasta = "";
    }
  });
}

// ---------------------------------------------------------------- transiciones

const TRANSICIONES = {
  plan: {
    persona: { borrador: ["activo"], activo: ["en_pausa", "cerrado"], en_pausa: ["activo", "cerrado"] },
    psicologo: { borrador: ["activo"], activo: ["en_pausa", "cerrado"], en_pausa: ["activo", "cerrado"] },
    sistema: {}
  },
  fase: {
    persona: { por_iniciar: ["en_curso"], en_curso: ["cerrada"] },
    psicologo: { por_iniciar: ["en_curso"], en_curso: ["cerrada"] },
    sistema: {}
  },
  tarea: {
    persona: {
      propuesta: ["aceptada", "pospuesta", "descartada"],
      aceptada: ["en_curso", "entregada", "pospuesta", "descartada"],
      en_curso: ["entregada", "pospuesta", "descartada"],
      entregada: ["cerrada"],
      vista_por_psicologo: ["cerrada"],
      pospuesta: ["aceptada", "en_curso", "descartada"]
    },
    // El psicólogo marca lo entregado como visto y responde las tareas de validación.
    psicologo: { entregada: ["vista_por_psicologo"], aceptada: ["entregada"], en_curso: ["entregada"] },
    sistema: {}
  },
  recomendacion: {
    persona: {
      recibida: ["leida", "aceptada", "convertida_en_tarea", "no_aplicada"],
      leida: ["aceptada", "convertida_en_tarea", "no_aplicada"],
      aceptada: ["convertida_en_tarea"]
    },
    psicologo: {},
    sistema: {}
  }
};

/** true si quien (persona, psicologo o sistema) puede pasar la entidad del estado «de» al estado «a». */
export function transicionValida(entidad, de, a, quien) {
  if (![entidad, de, a, quien].every((v) => typeof v === "string")) return false;
  if (!tieneProp(TRANSICIONES, entidad)) return false;
  const porQuien = TRANSICIONES[entidad];
  if (!tieneProp(porQuien, quien)) return false;
  const desde = porQuien[quien];
  return tieneProp(desde, de) && desde[de].includes(a);
}

// ---------------------------------------------------------------- la semana

const ESTADOS_HECHA = ["entregada", "vista_por_psicologo", "cerrada"];
const ESTADOS_ABIERTA = ["propuesta", "aceptada", "en_curso", "pospuesta"];

function ordenTareas(a, b) {
  return cmp(cad(a.fecha_propuesta), cad(b.fecha_propuesta)) || cmp(cad(a.id), cad(b.id));
}

/**
 * Tareas de los últimos siete días para la revisión semanal.
 * «Para conversar»: pospuestas, con fecha acordada ya pasada, o de tipo llevar_a_sesion. Sin conteos ni alertas.
 */
export function tareasDeLaSemana(tareas, hoyISO) {
  const h = hoyValido(hoyISO);
  const desde = sumarDias(h, -6);
  const hechas = [], siguen = [], para_conversar = [];
  for (const t of lista(tareas).slice().sort(ordenTareas)) {
    if (ESTADOS_HECHA.includes(t.estado)) {
      const f = fechaDe(t.modificado);
      if (f && f >= desde && f <= h) hechas.push(t);
    } else if (ESTADOS_ABIERTA.includes(t.estado)) {
      const vencida = esFechaISO(t.fecha_sugerida) && t.fecha_sugerida < h;
      if (t.estado === "pospuesta" || vencida || t.tipo === "llevar_a_sesion") para_conversar.push(t);
      else siguen.push(t);
    }
  }
  return { hechas, siguen, para_conversar };
}

function diaDeSemana(iso) {
  return new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))).getUTCDay();
}

function lunesDe(iso) {
  return sumarDias(iso, -((diaDeSemana(iso) + 6) % 7));
}

const ficha = (id, titulo, detalle, h, extra = {}) => ({
  id,
  creado: h + "T12:00:00.000Z",
  modificado: h + "T12:00:00.000Z",
  version: 1,
  autor: "sistema",
  aparato: "",
  plan_id: "",
  fase_id: "",
  titulo,
  detalle,
  origen: "sistema",
  responsable: "persona",
  tipo: "llevar_a_sesion",
  estado: "propuesta",
  fecha_propuesta: h,
  fecha_sugerida: "",
  recomendacion_id: "",
  referencia: "",
  evidencia_esperada: "",
  sesion_id: "",
  modulo_id: "",
  ...extra
});

/**
 * Las tres tareas que puede proponer el sistema. Nunca proponen técnicas.
 * Los identificadores son fijos por tema y fecha: llamar dos veces no duplica.
 */
export function tareasDeSistema(datos, config, hoyISO) {
  const h = hoyValido(hoyISO);
  const cfg = normalizarConfig(config);
  const P = cfg.psicologo;
  const salida = [];
  const desde = sumarDias(h, -6);
  const enVentana = (f) => esFechaISO(f) && f >= desde && f <= h;
  const d = esObjeto(datos) ? datos : {};

  // 1. Tema de carga pesada: llevarlo a la sesión.
  const vistos = new Set();
  const nota = (nivel, fecha) => {
    if (typeof nivel !== "string" || !esCargaPesada(nivel) || !enVentana(fecha)) return;
    const clave = plano(nivel) + "_" + fecha;
    if (vistos.has(clave)) return;
    vistos.add(clave);
    salida.push(ficha(
      "t_sis_carga_" + clave,
      "Llevar a la sesión: " + nivel.toLowerCase(),
      conPsicologo("Este tema no se trabaja a solas. Queda en la lista para {psicologo}.", P),
      h,
      { referencia: "carga_pesada" }
    ));
  };
  for (const r of lista(d.diario)) nota(r.nivel, r.fecha);
  for (const r of lista(d.sesiones)) nota(r.nivel_inicial, r.fecha);
  for (const r of lista(d.sesion_corta)) { nota(r.nivel, r.fecha); nota(r.nivel_aparecio, r.fecha); }

  // 2. Regla de pausa activa: revisarla con el psicólogo.
  const pausa = reglaPausa(d, cfg, h);
  if (pausa.pausa) {
    salida.push(ficha(
      "t_sis_pausa_" + lunesDe(h),
      conPsicologo("Revisar con {psicologo} la regla de pausa", P),
      pausa.textos.join(" "),
      h,
      { referencia: "regla_pausa" }
    ));
  }

  // 3. Recordatorio de revisión semanal, el día acordado.
  const sem = cfg.recordatorio_semanal;
  if (sem.activo && diaDeSemana(h) === sem.dia) {
    salida.push(ficha(
      "t_sis_revision_" + h,
      "Hacer la revisión semanal",
      conPsicologo("Mira tus tareas y entregas de la semana y decide qué compartir con {psicologo}.", P),
      h,
      { tipo: "otra", referencia: "revision_semanal" }
    ));
  }
  return salida;
}

/** true si la tarea no se puede iniciar por la regla de pausa activa: las sesiones profundas quedan en pausa. */
export function bloqueoPorPausa(tarea, resultadoPausa) {
  if (!esObjeto(tarea) || !esObjeto(resultadoPausa)) return false;
  if (resultadoPausa.pausa !== true) return false;
  if (tarea.tipo !== "sesion_profunda") return false;
  return !["cerrada", "descartada", "entregada", "vista_por_psicologo"].includes(tarea.estado);
}

// ---------------------------------------------------------------- recomendaciones

/**
 * Convierte una recomendación en una tarea propuesta. No cambia nada por sí sola: la persona decide.
 * Si toca carga pesada o medicación, o si es una pausa, la tarea es de tipo llevar_a_sesion y la
 * recomendación queda como texto para la sesión. Cuarto parámetro opcional: { id, creado }.
 */
export function recomendacionATarea(recomendacion, plan_id, fase_id, opciones) {
  const rec = esObjeto(recomendacion) ? recomendacion : {};
  const opt = esObjeto(opciones) ? opciones : {};
  const creado = esFechaHora(opt.creado) ? opt.creado : new Date().toISOString();
  const texto = cad(rec.texto).trim().slice(0, MAX_LIBRE).trimEnd();
  const primera = unaLinea(texto.split(/\r?\n/)[0] || texto);
  let tipo = "otra", titulo = primera.slice(0, MAX_CORTO).trimEnd(), responsable = "persona";
  if (rec.clase === "ajuste_de_parametro") titulo = "Aplicar el ajuste propuesto";
  else if (rec.clase === "observacion") { tipo = "conversacion"; titulo = ("Conversar: " + primera).slice(0, MAX_CORTO).trimEnd(); }
  else if (rec.clase === "pausa") { tipo = "llevar_a_sesion"; titulo = "Hablar de la pausa en la próxima sesión"; responsable = "ambos"; }
  if (!titulo) titulo = "Recomendación para conversar";
  if (tipo !== "llevar_a_sesion" && (tocaCargaPesada(titulo + " " + texto) || tocaTratamiento(titulo + " " + texto))) {
    tipo = "llevar_a_sesion";
    responsable = "ambos";
    titulo = ("Llevar a la sesión: " + primera).slice(0, MAX_CORTO).trimEnd();
  }
  return {
    id: typeof opt.id === "string" && opt.id ? opt.id : nuevoId("t_"),
    creado,
    modificado: creado,
    version: 1,
    autor: "persona",
    aparato: "",
    plan_id: typeof plan_id === "string" ? plan_id : "",
    fase_id: typeof fase_id === "string" ? fase_id : "",
    titulo,
    detalle: texto,
    origen: "psicologo",
    responsable,
    tipo,
    estado: "propuesta",
    fecha_propuesta: esFechaISO(rec.fecha) ? rec.fecha : hoy(),
    fecha_sugerida: "",
    recomendacion_id: typeof rec.id === "string" && rec.id.startsWith("r_") ? rec.id : "",
    referencia: "",
    evidencia_esperada: "",
    sesion_id: typeof rec.sesion_id === "string" ? rec.sesion_id : "",
    modulo_id: ""
  };
}

// ---------------------------------------------------------------- permisos y lo que sale

function cubre(permiso, coleccion, registro) {
  if (permiso.coleccion !== coleccion) return false;
  if (permiso.alcance === "registro") return typeof permiso.registro_id === "string" && permiso.registro_id !== "" && permiso.registro_id === registro.id;
  if (permiso.alcance === "periodo") {
    return esFechaISO(registro.fecha) && esFechaISO(permiso.desde) && esFechaISO(permiso.hasta) &&
      registro.fecha >= permiso.desde && registro.fecha <= permiso.hasta;
  }
  return false;
}

function vigente(permiso, limite) {
  if (!esObjeto(permiso)) return false;
  if (typeof permiso.revocado === "string" && permiso.revocado !== "") return false;
  if (!esFechaHora(permiso.otorgado)) return false;
  // Un permiso fechado en el futuro no vale. Se deja un día de margen por la diferencia de huso.
  return fechaDe(permiso.otorgado) <= limite;
}

/**
 * true si hay un permiso vigente (no revocado) que cubra el registro, por id o por periodo.
 * El registro puede ser el objeto o solo su id (en ese caso solo cuentan los permisos por registro).
 */
export function permitido(permisos, coleccion, registro, hoyISO) {
  if (typeof coleccion !== "string" || !COLECCIONES_COMPARTIBLES.includes(coleccion)) return false;
  const reg = typeof registro === "string" ? { id: registro } : registro;
  if (!esObjeto(reg) || typeof reg.id !== "string" || reg.id === "") return false;
  if (reg.simulado === true) return false;
  const limite = sumarDias(hoyValido(hoyISO), 1);
  return lista(permisos).some((p) => vigente(p, limite) && cubre(p, coleccion, reg));
}

const copia = (x) => JSON.parse(JSON.stringify(x));

function periodoValido(periodo) {
  return esObjeto(periodo) && esFechaISO(periodo.desde) && esFechaISO(periodo.hasta) && periodo.desde <= periodo.hasta;
}

/**
 * Lo que puede entrar a un paquete. Va por defecto el plan, las fases, las tareas y las recomendaciones.
 * Las entregas entran si están marcadas para compartir o tienen permiso, y no se revocaron.
 * Todo lo demás entra solo con un permiso vigente. Con periodo, solo lo fechado dentro de él.
 * Nunca entran registros simulados ni la referencia a un video. Un periodo mal formado deja fuera lo fechado.
 * periodo: { desde, hasta } o null.
 */
export function filtrarCompartible(datos, permisos, periodo) {
  const d = esObjeto(datos) ? datos : {};
  const conPeriodo = periodo !== undefined && periodo !== null;
  const periodoOk = conPeriodo && periodoValido(periodo);
  const dentro = (f) => !conPeriodo || (periodoOk && esFechaISO(f) && f >= periodo.desde && f <= periodo.hasta);
  const salida = {
    plan: [], fase: [], tarea: [], recomendacion: [], entrega: [],
    diario: [], estudio: [], sesiones: [], sesion_corta: [], bienestar: [],
    cita: [], sesion_psicologo: [], conclusion: [], seguimiento: [], documento: [], aplicacion_test: []
  };
  for (const col of ["plan", "fase", "tarea", "recomendacion"]) {
    for (const r of lista(d[col])) if (r.simulado !== true) salida[col].push(copia(r));
  }
  const lp = lista(permisos);
  const limite = sumarDias(hoy(), 1);
  for (const col of COLECCIONES_COMPARTIBLES) {
    for (const r of lista(d[col])) {
      if (r.simulado === true || typeof r.id !== "string" || r.id === "") continue;
      if (!dentro(r.fecha)) continue;
      let sale = lp.some((p) => vigente(p, limite) && cubre(p, col, r));
      if (col === "entrega" && !sale && r.compartir === "si") {
        // Marcada para compartir: sale, salvo que su permiso por registro se haya revocado.
        const revocado = lp.some((p) => p && p.coleccion === "entrega" && p.alcance === "registro" && p.registro_id === r.id &&
          typeof p.revocado === "string" && p.revocado !== "");
        sale = !revocado;
      }
      if (!sale) continue;
      const c = copia(r);
      if (col === "sesiones") c.video_id = "";
      salida[col].push(c);
    }
  }
  return salida;
}

// ---------------------------------------------------------------- bloque de la revisión semanal

/**
 * Texto «Plan de la semana» para la revisión semanal: cuatro listas, sin conteos ni comparaciones.
 * Quinto parámetro opcional: las entregas, para mostrar la nota de lo hecho.
 */
export function bloqueRevision(plan, tareas, recomendaciones, hoyISO, entregas) {
  const h = hoyValido(hoyISO);
  const p = esObjeto(plan) ? plan : null;
  const propias = lista(tareas).filter((t) => !p || t.plan_id === p.id || t.plan_id === "" || t.plan_id === undefined);
  const { hechas, siguen, para_conversar } = tareasDeLaSemana(propias, h);
  const notaDe = new Map();
  for (const e of lista(entregas).slice().sort((a, b) => cmp(cad(a.fecha), cad(b.fecha)) || cmp(cad(a.id), cad(b.id)))) {
    if (typeof e.tarea_id === "string" && unaLinea(e.nota)) notaDe.set(e.tarea_id, unaLinea(e.nota));
  }
  const bloque = (items, vacio) => (items.length ? items.map((t) => "- " + t) : ["- " + vacio]);
  const L = ["PLAN DE LA SEMANA — hasta " + h];
  if (p && unaLinea(p.titulo)) L.push(unaLinea(p.titulo));
  L.push("");
  L.push("Tareas hechas", ...bloque(hechas.map((t) => {
    const n = notaDe.get(t.id);
    return unaLinea(t.titulo) + (n ? " · nota: " + n : "");
  }), "Ninguna esta semana"), "");
  L.push("Tareas que siguen", ...bloque(siguen.map((t) => unaLinea(t.titulo)), "Ninguna"), "");
  L.push("Para conversar", ...bloque(para_conversar.map((t) => {
    const f = esFechaISO(t.fecha_sugerida) ? " · fecha acordada: " + t.fecha_sugerida : "";
    return unaLinea(t.titulo) + f;
  }), "Nada por ahora"), "");
  const sin = lista(recomendaciones)
    .filter((r) => r.estado === "recibida" || r.estado === "leida")
    .sort((a, b) => cmp(cad(a.fecha), cad(b.fecha)) || cmp(cad(a.id), cad(b.id)));
  L.push("Recomendaciones sin responder", ...bloque(sin.map((r) => cad(r.fecha) + " · " + unaLinea(r.texto).slice(0, MAX_CORTO)), "Ninguna"));
  return L.join("\n");
}

// ---------------------------------------------------------------- plantillas

const CLAVES_TAREA_PLANTILLA = ["titulo", "detalle", "origen", "responsable", "tipo", "evidencia_esperada", "referencia"];

/**
 * Revisa la forma de una plantilla (ya leída de plantillas.json) y que cada registro que
 * saldría de ella pase los validadores. Devuelve { ok, errores }.
 */
export function validarPlantilla(plantilla) {
  const errores = [];
  if (!esObjeto(plantilla)) return { ok: false, errores: ["La plantilla debe ser un objeto."] };
  if (typeof plantilla.id !== "string" || !plantilla.id) errores.push("Falta «id».");
  if (!ORIGENES_PLAN.includes(plantilla.origen_plan)) errores.push("«origen_plan» no válido.");
  if (!Array.isArray(plantilla.fases) || plantilla.fases.length === 0) errores.push("Una plantilla necesita al menos una fase.");
  if (errores.length) return { ok: false, errores };
  for (const f of plantilla.fases) {
    for (const t of Array.isArray(f && f.tareas) ? f.tareas : []) {
      if (!esObjeto(t) || Object.keys(t).some((k) => !CLAVES_TAREA_PLANTILLA.includes(k))) errores.push("Una tarea de plantilla trae claves no admitidas.");
    }
  }
  if (errores.length) return { ok: false, errores };
  const r = instanciarPlantilla(plantilla, { creado: "2026-01-01T00:00:00.000Z", hoyISO: "2026-01-01" });
  const rev = (res, donde) => { if (!res.ok) res.errores.forEach((e) => errores.push(donde + ": " + e)); };
  rev(validarPlan(r.plan), "plan");
  r.fases.forEach((f, i) => rev(validarFase(f), "fase " + (i + 1)));
  r.tareas.forEach((t, i) => rev(validarTarea(t), "tarea " + (i + 1)));
  return { ok: errores.length === 0, errores };
}

/**
 * Arma el plan, las fases y las tareas de una plantilla. Todo queda en borrador o propuesto:
 * la persona y su psicólogo lo ajustan. opciones: { creado, hoyISO, aparato }.
 */
export function instanciarPlantilla(plantilla, opciones) {
  const opt = esObjeto(opciones) ? opciones : {};
  const creado = esFechaHora(opt.creado) ? opt.creado : new Date().toISOString();
  const h = hoyValido(opt.hoyISO);
  const aparato = typeof opt.aparato === "string" ? opt.aparato : "";
  const base = { creado, modificado: creado, version: 1, autor: "persona", aparato };
  const plan = {
    id: nuevoId("p_"), ...base,
    titulo: cad(plantilla.titulo), proposito: cad(plantilla.proposito),
    origen_plan: plantilla.origen_plan, estado: "borrador",
    focos: Array.isArray(plantilla.focos) ? plantilla.focos.slice() : [],
    fecha_inicio: "", fecha_cierre: "", nota_cierre: ""
  };
  const fases = [], tareas = [];
  (Array.isArray(plantilla.fases) ? plantilla.fases : []).forEach((f, i) => {
    const fase = {
      id: nuevoId("f_"), ...base, plan_id: plan.id, orden: i + 1,
      titulo: cad(f.titulo), acuerdo_de_paso: cad(f.acuerdo_de_paso), estado: "por_iniciar",
      fecha_inicio: "", fecha_cierre: "", nota_cierre: ""
    };
    fases.push(fase);
    for (const t of Array.isArray(f.tareas) ? f.tareas : []) {
      tareas.push({
        id: nuevoId("t_"), ...base, plan_id: plan.id, fase_id: fase.id,
        titulo: cad(t.titulo), detalle: cad(t.detalle), origen: t.origen, responsable: t.responsable, tipo: t.tipo,
        estado: "propuesta", fecha_propuesta: h, fecha_sugerida: "", recomendacion_id: "",
        referencia: cad(t.referencia), evidencia_esperada: cad(t.evidencia_esperada),
        sesion_id: "", modulo_id: ""
      });
    }
  });
  return { plan, fases, tareas };
}

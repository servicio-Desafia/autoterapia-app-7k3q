// Banco de simulaciones: carga, valida y convierte en registros los casos de casos.json (BUILD_SPEC 10.2).
// No importa módulos de otro propietario. Lee ./casos.json con ruta relativa propia.

import { ESCENARIOS } from "./trazas.js";

// Zonas fijas (misma partición que ZONAS de datos.js: 4, 4, 5 y 3 niveles).
const NIVELES_POR_ZONA = Object.freeze({
  carga_pesada: Object.freeze(["Vergüenza", "Culpa", "Apatía", "Sufrimiento"]),
  reactiva: Object.freeze(["Miedo", "Deseo", "Ira", "Orgullo"]),
  construccion: Object.freeze(["Coraje", "Neutralidad", "Voluntad", "Aceptación", "Razón"]),
  cultivo: Object.freeze(["Amor", "Alegría", "Paz"]),
});
const TODOS_LOS_NIVELES = Object.freeze(Object.values(NIVELES_POR_ZONA).flat());

const FORMATOS = ["sesion_profunda", "sesion_corta", "accion", "estudio_accion", "cultivo", "carga_pesada"];
const ZONAS_VALIDAS = ["reactiva", "construccion", "cultivo", "carga_pesada"];
const VARIACIONES = [
  "sale_bien",
  "aparece_carga_pesada",
  "activacion_alta_pausa",
  "parte_reactiva",
  "promesa_ajustada",
  "vigilancia_limite",
  "sigue_analizando",
  "registrar",
  "animo_bajo_varios_dias",
];
const RESPUESTAS = ["si", "no"];
const SIGUE_EN = ["siguiente", "pausa", "detener_carga_pesada"];
const TIPOS_FUENTE = ["documento", "notas_estudio", "decision_diseno"];
const COLECCIONES_CASO = ["diario", "estudio", "sesiones", "sesion_corta", "bienestar"];
const PREFIJOS = { diario: "d_", estudio: "e_", sesiones: "s_", sesion_corta: "c_" };
const CAMPOS_CIFRAS = ["fc_basal", "vfc_basal", "min_pico", "fc_pico", "fc_cierre", "vfc_cierre"];
// caso-0401 a caso-0410 vienen del documento de simulaciones; caso-0411 a caso-0442 son borradores nuevos
// (caso-0431 a caso-0442: autoconstelación, autocoaching y autoárbol, cuatro variantes de cada técnica).
const TOTAL_CASOS = 42;
const IDS_CASOS = Array.from({ length: TOTAL_CASOS }, (_, i) => "caso-04" + String(i + 1).padStart(2, "0"));
const IDS_CARGA = ["caso-0502", "caso-0503"];
const PREFIJO_NOTAS = "Según las notas de estudio";
const ESTADO_BORRADOR = "borrador_sin_validar";
const RESISTENCIAS = ["baja", "media", "alta"];
// Modelo de la traza: «trazas-1» (trazas.js, por defecto) o «fisio-1» (fisio.js). Los casos de autoárbol, que no son
// sesión profunda, llevan traza solo con el modelo fisio-1.
const MODELOS_TRAZA = ["trazas-1", "fisio-1"];
const FORMATOS_ARBOL_CON_TRAZA = ["cultivo", "accion"];
// Cada zona de ensayo trae al menos un caso que sale bien, uno que se pausa por activación y uno con parte reactiva.
const ZONAS_DE_ENSAYO = ["reactiva", "construccion", "cultivo"];
const VARIACIONES_POR_ZONA = ["sale_bien", "activacion_alta_pausa", "parte_reactiva"];

// Lo que ningún paso de carga pesada puede proponer (sin distinguir mayúsculas, tildes, espacios dobles, guiones ni
// caracteres invisibles; cubre plurales y conjugaciones: «sillas vacías», «soltando», «suelta», «soltemos»).
const PROHIBIDOS_CARGA = [
  ["constel", /constel/],
  ["silla vac", /silla\w*\s?vac/],
  ["focusing", /focusing/],
  ["soltar", /\b(solt|suelt)/],
];

// Medicación, diagnóstico y tratamiento no se simulan: ante eso se remite al psicólogo y al profesional tratante.
const VEDADOS_SALUD = ["medicaci", "medicament", "medico", "pastilla", "antidepres", "psiquiatr", "diagnostic", "farmac", "tratamiento"];

function plano(texto) {
  return String(texto)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

// Como plano(), y además sin caracteres invisibles y con espacios, guiones y guiones bajos reducidos a un espacio.
function planoCompacto(texto) {
  return plano(texto)
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, "")
    .replace(/[\s_-]+/g, " ");
}

function esObjeto(x) {
  return x !== null && typeof x === "object" && !Array.isArray(x);
}

function esTexto(x) {
  return typeof x === "string";
}

function* textosDe(valor) {
  if (typeof valor === "string") yield valor;
  else if (Array.isArray(valor)) for (const v of valor) yield* textosDe(v);
  else if (esObjeto(valor)) for (const v of Object.values(valor)) yield* textosDe(v);
}

function congelar(valor) {
  if (valor !== null && typeof valor === "object" && !Object.isFrozen(valor)) {
    Object.freeze(valor);
    for (const v of Object.values(valor)) congelar(v);
  }
  return valor;
}

function sumarDiasISO(iso, n) {
  const [a, m, d] = iso.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d + n));
  return f.toISOString().slice(0, 10);
}

// Términos que los pasos de un caso de carga pesada no pueden contener. Devuelve los hallados.
export function pasosProhibidos(caso) {
  const hallados = [];
  const pasos = caso && Array.isArray(caso.pasos) ? caso.pasos : [];
  pasos.forEach((paso, i) => {
    const todo = planoCompacto([...textosDe(paso)].join(" | "));
    for (const [palabra, patron] of PROHIBIDOS_CARGA) {
      if (patron.test(todo)) hallados.push(`paso ${paso && paso.n !== undefined ? paso.n : i + 1}: «${palabra}»`);
    }
  });
  return hallados;
}

export function validarCaso(caso, opciones) {
  const errores = [];
  const err = (m) => errores.push(m);
  const niveles = opciones && Array.isArray(opciones.niveles) ? opciones.niveles : TODOS_LOS_NIVELES;
  // exigirV2: el caso trae ramas escritas, ficha de voz y quien lo revisó (lo exige validarBanco).
  const exigirV2 = Boolean(opciones && opciones.exigirV2);
  const cargaPesada = opciones && Array.isArray(opciones.cargaPesada) ? opciones.cargaPesada : NIVELES_POR_ZONA.carga_pesada;

  if (!esObjeto(caso)) return { ok: false, errores: ["El caso no es un objeto."] };
  const id = esTexto(caso.id) ? caso.id : "(sin id)";
  const e = (m) => err(`${id}: ${m}`);

  if (!esTexto(caso.id) || !/^caso-\d{4}$/.test(caso.id)) e("id inválido (caso-NNNN).");
  for (const campo of ["titulo", "origen", "caso_ficticio", "cierre", "estado"]) {
    if (!esTexto(caso[campo]) || caso[campo].trim() === "") e(`falta «${campo}».`);
  }
  if (!FORMATOS.includes(caso.formato)) e("formato fuera de los valores cerrados.");
  if (!ZONAS_VALIDAS.includes(caso.zona)) e("zona fuera de los valores cerrados.");
  if (!VARIACIONES.includes(caso.variacion)) e("variación fuera de los valores cerrados.");
  if ((caso.formato === "carga_pesada") !== (caso.zona === "carga_pesada")) {
    e("formato y zona de carga pesada deben ir juntos.");
  }

  // El nivel pertenece a la zona declarada.
  if (!esTexto(caso.nivel) || !niveles.includes(caso.nivel)) {
    e("nivel desconocido.");
  } else if (caso.zona === "carga_pesada") {
    if (!cargaPesada.includes(caso.nivel)) e("el nivel no es de carga pesada.");
  } else if (Object.hasOwn(NIVELES_POR_ZONA, caso.zona)) {
    if (!NIVELES_POR_ZONA[caso.zona].includes(caso.nivel) || cargaPesada.includes(caso.nivel)) {
      e(`el nivel «${caso.nivel}» no pertenece a la zona «${caso.zona}».`);
    }
  }

  if (typeof caso.cifras_ejemplo !== "boolean") e("cifras_ejemplo debe ser verdadero o falso.");

  // Ficha de voz y revisión: el caso declara cómo habla la persona y quién lo validó.
  if (caso.ficha_voz === undefined || caso.ficha_voz === null) {
    if (exigirV2) e("falta la ficha de voz.");
  } else {
    const f = caso.ficha_voz;
    if (!esObjeto(f) || !esTexto(f.registro) || f.registro.trim() === "" || !RESISTENCIAS.includes(f.resistencia) || !Array.isArray(f.muletillas) || !f.muletillas.every(esTexto)) {
      e("ficha_voz debe traer registro, resistencia (baja, media o alta) y muletillas.");
    }
  }
  if (caso.revisado_por === undefined) {
    if (exigirV2) e("falta «revisado_por» (vacío mientras no lo valide el psicólogo).");
  } else if (!esTexto(caso.revisado_por)) {
    e("revisado_por debe ser texto.");
  } else if (caso.revisado_por.trim() === "" && caso.estado !== ESTADO_BORRADOR && exigirV2) {
    e(`un caso que nadie revisó es «${ESTADO_BORRADOR}».`);
  }

  // Pasos
  if (!Array.isArray(caso.pasos) || caso.pasos.length === 0) {
    e("faltan los pasos.");
  } else {
    caso.pasos.forEach((p, i) => {
      if (!esObjeto(p)) return e(`paso ${i + 1}: no es un objeto.`);
      if (!Number.isInteger(p.n) || p.n < 1) e(`paso ${i + 1}: «n» inválido.`);
      if (!esTexto(p.nombre) || p.nombre.trim() === "") e(`paso ${i + 1}: falta el nombre.`);
      if (!esTexto(p.hace) || p.hace.trim() === "") e(`paso ${i + 1}: falta «hace».`);
      if (!esTexto(p.dice)) e(`paso ${i + 1}: «dice» debe ser texto.`);
      if (p.decision !== null && p.decision !== undefined) {
        const d = p.decision;
        if (!esObjeto(d) || !esTexto(d.pregunta) || !RESPUESTAS.includes(d.respuesta_del_caso) || !SIGUE_EN.includes(d.sigue_en)) {
          e(`paso ${i + 1}: decisión mal formada.`);
        } else {
          const rama = d.si_responde_distinto;
          if (rama === undefined || rama === null) {
            if (exigirV2) e(`paso ${i + 1}: la decisión no trae la rama escrita (si_responde_distinto).`);
          } else if (
            !esObjeto(rama) ||
            !esTexto(rama.texto) ||
            rama.texto.trim() === "" ||
            !esTexto(rama.regla) ||
            rama.regla.trim() === "" ||
            !TIPOS_FUENTE.includes(rama.tipo)
          ) {
            e(`paso ${i + 1}: la rama debe traer texto, regla y tipo.`);
          } else if ((caso.formato === "carga_pesada" || d.sigue_en === "detener_carga_pesada") && PROHIBIDOS_CARGA.some(([, patron]) => patron.test(planoCompacto(rama.texto)))) {
            e(`paso ${i + 1}: una rama de carga pesada no puede proponer ese trabajo.`);
          }
        }
      }
    });
  }
  if (caso.formato === "carga_pesada") {
    for (const h of pasosProhibidos(caso)) e(`un caso de carga pesada no puede proponer ese trabajo (${h}).`);
  }

  // La autoconstelación solo va dentro de la sesión profunda y en la zona reactiva (nunca en carga pesada).
  if (Array.isArray(caso.pasos) && caso.pasos.some((p) => esObjeto(p) && esTexto(p.nombre) && /constel/.test(plano(p.nombre)))) {
    if (caso.formato !== "sesion_profunda" || caso.zona !== "reactiva") e("la autoconstelación solo va dentro de la sesión profunda y en la zona reactiva.");
  }

  // Registros
  const reg = caso.registros;
  if (!esObjeto(reg)) {
    e("faltan los registros.");
  } else {
    for (const col of COLECCIONES_CASO) {
      if (!Array.isArray(reg[col])) {
        e(`registros.${col} debe ser un arreglo.`);
        continue;
      }
      reg[col].forEach((r, i) => {
        if (!esObjeto(r)) return e(`registros.${col}[${i}]: no es un objeto.`);
        if (!Number.isInteger(r.dia) || r.dia > 0) e(`registros.${col}[${i}]: «dia» debe ser un entero menor o igual que 0.`);
      });
    }
    const niv = (valor, donde) => {
      if (valor !== undefined && valor !== "" && !niveles.includes(valor)) e(`${donde}: nivel desconocido «${valor}».`);
    };
    (Array.isArray(reg.diario) ? reg.diario : []).forEach((r, i) => niv(r && r.nivel, `diario[${i}].nivel`));
    (Array.isArray(reg.sesiones) ? reg.sesiones : []).forEach((r, i) => {
      niv(r && r.nivel_inicial, `sesiones[${i}].nivel_inicial`);
      if (r && r.nivel_final !== undefined && r.nivel_final !== "") e(`sesiones[${i}]: «nivel_final» debe ir vacío.`);
    });
    (Array.isArray(reg.sesion_corta) ? reg.sesion_corta : []).forEach((r, i) => {
      niv(r && r.nivel, `sesion_corta[${i}].nivel`);
      niv(r && r.nivel_aparecio, `sesion_corta[${i}].nivel_aparecio`);
      if (r && cargaPesada.includes(r.nivel)) e(`sesion_corta[${i}]: una sesión corta no trae un nivel de carga pesada en «nivel».`);
    });
    const hayCifras = ["sesiones", "sesion_corta"].some(
      (col) =>
        Array.isArray(reg[col]) &&
        reg[col].some((r) => esObjeto(r) && CAMPOS_CIFRAS.some((c) => r[c] !== undefined && String(r[c]).trim() !== "")),
    );
    if (hayCifras && caso.cifras_ejemplo !== true) e("trae cifras de pulso y cifras_ejemplo no es verdadero.");
    if (caso.formato === "sesion_profunda" && !(Array.isArray(reg.sesiones) && reg.sesiones.length > 0)) {
      e("una sesión profunda trae al menos un registro en «sesiones».");
    }
    if (caso.formato === "sesion_corta" && !(Array.isArray(reg.sesion_corta) && reg.sesion_corta.length > 0)) {
      e("una sesión corta trae al menos un registro en «sesion_corta».");
    }
  }

  // Traza: objeto o null. La lleva la sesión profunda y, con el modelo fisio-1, el autoárbol (cultivo o acción).
  if (caso.traza === null) {
    if (caso.formato === "sesion_profunda") e("una sesión profunda lleva traza.");
  } else if (esObjeto(caso.traza)) {
    const deArbol = FORMATOS_ARBOL_CON_TRAZA.includes(caso.formato) && caso.traza.modelo === "fisio-1";
    if (caso.formato !== "sesion_profunda" && !deArbol) e("solo la sesión profunda lleva traza; el autoárbol la lleva con el modelo fisio-1.");
    if (caso.traza.modelo !== undefined && !MODELOS_TRAZA.includes(caso.traza.modelo)) e("traza: modelo desconocido.");
    if (!ESCENARIOS.includes(caso.traza.escenario)) e("traza: escenario desconocido.");
    if (!Number.isInteger(caso.traza.semilla)) e("traza: la semilla debe ser un entero.");
  } else {
    e("traza debe ser un objeto o null.");
  }

  if (!Array.isArray(caso.que_muestra) || !caso.que_muestra.every(esTexto)) e("que_muestra debe ser un arreglo de textos.");

  // Esperado
  const x = caso.esperado;
  if (!esObjeto(x)) {
    e("falta «esperado».");
  } else {
    if (!Number.isInteger(x.en_lista_psicologo) || x.en_lista_psicologo < 0) e("esperado.en_lista_psicologo debe ser un entero desde 0.");
    if (typeof x.pausa !== "boolean") e("esperado.pausa debe ser verdadero o falso.");
    if (!Array.isArray(x.niveles_en_mapa) || !x.niveles_en_mapa.every((n) => niveles.includes(n))) {
      e("esperado.niveles_en_mapa debe listar niveles conocidos.");
    }
  }

  // Fuentes
  if (!Array.isArray(caso.fuentes)) {
    e("fuentes debe ser un arreglo.");
  } else {
    caso.fuentes.forEach((f, i) => {
      if (!esObjeto(f) || !esTexto(f.afirmacion) || f.afirmacion.trim() === "" || !esTexto(f.cita) || f.cita.trim() === "" || !esTexto(f.tipo)) {
        return e(`fuentes[${i}]: debe traer afirmacion, cita y tipo.`);
      }
      if (!TIPOS_FUENTE.includes(f.tipo)) e(`fuentes[${i}]: tipo desconocido.`);
      if (f.tipo === "notas_estudio" && !f.afirmacion.startsWith(PREFIJO_NOTAS)) {
        e(`fuentes[${i}]: una afirmación de notas de estudio empieza con «${PREFIJO_NOTAS}».`);
      }
      if (f.tipo !== "notas_estudio" && /schmedling|hawkins/i.test(f.afirmacion)) {
        e(`fuentes[${i}]: lo atribuido a Hawkins o a Schmedling va como notas_estudio.`);
      }
    });
  }

  // Lo atribuido a Hawkins o a Schmedling entra solo como fuente de notas de estudio.
  const sinFuentes = { ...caso, fuentes: undefined };
  for (const t of textosDe(sinFuentes)) {
    if (/schmedling|hawkins/i.test(t)) {
      e("lo atribuido a Hawkins o a Schmedling solo entra como fuente de notas de estudio.");
      break;
    }
  }

  // Medicación, diagnóstico y tratamiento: nunca en un caso ni en una rama.
  for (const t of textosDe(caso)) {
    const bajo = plano(t);
    if (VEDADOS_SALUD.some((w) => bajo.includes(w))) {
      e("el texto toca medicación, diagnóstico o tratamiento; eso se remite al psicólogo y al profesional tratante, y no se simula.");
      break;
    }
  }

  // Nombre propio del psicólogo: nunca fijo.
  for (const t of textosDe(caso)) {
    if (t.includes("Did" + "ier")) {
      e("el texto contiene un nombre propio del psicólogo; va el marcador {psicologo}.");
      break;
    }
  }

  return { ok: errores.length === 0, errores };
}

export function validarBanco(banco) {
  const errores = [];
  if (!esObjeto(banco)) return { ok: false, errores: ["El banco no es un objeto."] };
  if (banco.version !== 1) errores.push("version debe ser 1.");
  if (!esTexto(banco.origen) || !esTexto(banco.aviso)) errores.push("faltan origen y aviso.");

  const casos = Array.isArray(banco.casos) ? banco.casos : null;
  const carga = Array.isArray(banco.carga_pesada) ? banco.carga_pesada : null;
  if (!casos || casos.length !== TOTAL_CASOS) errores.push(`casos debe traer exactamente ${TOTAL_CASOS} casos.`);
  if (!carga || carga.length !== 2) errores.push("carga_pesada debe traer exactamente 2 casos.");

  const idsEsperados = (lista, esperados, nombre) => {
    if (!lista) return;
    const ids = lista.map((c) => (esObjeto(c) ? c.id : undefined));
    if (new Set(ids).size !== ids.length) errores.push(`${nombre}: hay ids repetidos.`);
    if (ids.length === esperados.length && ids.some((id, i) => id !== esperados[i])) {
      errores.push(`${nombre}: los ids deben ser ${esperados.join(", ")} en ese orden.`);
    }
  };
  idsEsperados(casos, IDS_CASOS, "casos");
  idsEsperados(carga, IDS_CARGA, "carga_pesada");

  if (casos) {
    casos.forEach((c) => {
      const r = validarCaso(c, { exigirV2: true });
      errores.push(...r.errores);
      if (esObjeto(c) && (c.zona === "carga_pesada" || c.formato === "carga_pesada")) {
        errores.push(`${c.id}: un caso de «casos» no es de carga pesada.`);
      }
    });
    // La mitad o más no sale bien: el banco no enseña que todo sale bien.
    const distintas = casos.filter((c) => esObjeto(c) && c.variacion !== "sale_bien").length;
    if (distintas * 2 < TOTAL_CASOS) errores.push(`al menos ${TOTAL_CASOS / 2} de los ${TOTAL_CASOS} casos deben tener una variación distinta de sale_bien.`);
    // Cobertura: cada zona de ensayo trae las tres variaciones.
    for (const zona of ZONAS_DE_ENSAYO) {
      const vistas = new Set(casos.filter((c) => esObjeto(c) && c.zona === zona).map((c) => c.variacion));
      for (const v of VARIACIONES_POR_ZONA) if (!vistas.has(v)) errores.push(`la zona «${zona}» no trae un caso con la variación «${v}».`);
    }
  }
  if (carga) {
    carga.forEach((c) => {
      const r = validarCaso(c, { exigirV2: true });
      errores.push(...r.errores);
      if (esObjeto(c) && (c.zona !== "carga_pesada" || c.formato !== "carga_pesada")) {
        errores.push(`${c.id}: un caso de carga_pesada debe ser de zona y formato carga_pesada.`);
      }
    });
  }
  return { ok: errores.length === 0, errores };
}

export async function cargarCasos() {
  const url = new URL("./casos.json", import.meta.url);
  let texto;
  if (typeof process !== "undefined" && process.versions && process.versions.node) {
    const fs = await import("node:fs/promises");
    texto = await fs.readFile(url, "utf8");
  } else {
    const respuesta = await fetch(url);
    if (!respuesta.ok) throw new Error("BANCO_NO_DISPONIBLE");
    texto = await respuesta.text();
  }
  let banco;
  try {
    banco = JSON.parse(texto);
  } catch {
    throw new Error("BANCO_INVALIDO");
  }
  const v = validarBanco(banco);
  if (!v.ok) {
    const error = new Error("BANCO_INVALIDO");
    error.errores = v.errores;
    throw error;
  }
  return congelar(banco);
}

export function casosDeEnsayo(banco) {
  const lista = banco && Array.isArray(banco.casos) ? banco.casos : [];
  return lista.filter((c) => c && ["reactiva", "construccion", "cultivo"].includes(c.zona));
}

export function registrosDelCaso(caso, hoyISO, nuevoId) {
  if (typeof hoyISO !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(hoyISO)) throw new Error("FECHA_INVALIDA");
  if (typeof nuevoId !== "function") throw new Error("GENERADOR_DE_IDS_REQUERIDO");
  const [a, m, d] = hoyISO.split("-").map(Number);
  const salida = {};
  const origen = caso && esObjeto(caso.registros) ? caso.registros : {};
  for (const col of COLECCIONES_CASO) {
    if (!Array.isArray(origen[col])) continue;
    salida[col] = origen[col].map((r, indice) => {
      const { dia, ...resto } = r;
      const fecha = sumarDiasISO(hoyISO, dia);
      const creado = new Date(Date.UTC(a, m - 1, d, 12, 0, indice)).toISOString();
      const id = col === "bienestar" ? "b_" + fecha : nuevoId(PREFIJOS[col]);
      return { ...resto, id, creado, fecha };
    });
  }
  return salida;
}

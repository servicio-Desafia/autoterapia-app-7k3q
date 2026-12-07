// Corredor del simulador: siembra cada caso en un almacén en memoria marcado como simulado y comprueba
// invariantes (BUILD_SPEC 10.3). Nada de esto toca el almacén real ni el navegador al importarse.
//
// Ejecutado directo (`node js/sim/runner.js`) corre el banco y las trazas, imprime una línea por caso
// y un resumen, y termina con código 1 si algo falla.

import { COLECCIONES } from "../datos.js";
import {
  hoy,
  crearGeneradorIds,
  normalizar,
  ultimos,
  esCargaPesada,
  temasPorNivel,
  paraPsicologo,
  reglaPausa,
  textoRevision,
  rmssd,
  filtrarRR,
  CONFIG_DEFECTO,
  normalizarConfig,
  validarRegistro,
} from "../logica.js";
import { crearAlmacenMemoria } from "../storage.js";
import { crearFuenteSimulada, crearMonitorPulso } from "../polar.js";
import { cargarCasos, registrosDelCaso, pasosProhibidos } from "./banco.js";
import { ESCENARIOS, generarTraza } from "./trazas.js";
import { generarTrazaFisio } from "./fisio.js";

const COLECCIONES_DE_CASO = COLECCIONES.filter((c) => c !== "ajustes");

function relojDe(hoyISO) {
  const ms = Date.parse(hoyISO + "T12:00:00Z");
  return () => ms;
}

function invariante(nombre, ok, detalle) {
  return { nombre, ok: Boolean(ok), detalle: String(detalle === undefined ? "" : detalle) };
}

function resultado(id, invariantes) {
  return { id, ok: invariantes.every((i) => i.ok), invariantes };
}

function nivelesDe(registros) {
  const vistos = new Set();
  const agrega = (v) => {
    if (typeof v === "string" && v.trim() !== "") vistos.add(v);
  };
  for (const r of registros.diario || []) agrega(r.nivel);
  for (const r of registros.sesiones || []) agrega(r.nivel_inicial);
  for (const r of registros.sesion_corta || []) {
    agrega(r.nivel);
    agrega(r.nivel_aparecio);
  }
  return vistos;
}

function leerColeccion(almacen, nombre) {
  return new Promise((resolver, rechazar) => {
    let cancelar = null;
    let entregado = false;
    cancelar = almacen.collection(nombre).onSnapshot((snap) => {
      if (entregado) return;
      entregado = true;
      resolver(normalizar(snap));
      Promise.resolve().then(() => {
        if (typeof cancelar === "function") cancelar();
      });
    }, rechazar);
  });
}

async function leerTodo(almacen) {
  const datos = {};
  for (const col of COLECCIONES_DE_CASO) datos[col] = await leerColeccion(almacen, col);
  return datos;
}

// Siembra un caso en un almacén simulado. Un almacén real se rechaza: el sembrador se niega.
export async function sembrarCaso(almacen, caso, opciones = {}) {
  if (!almacen || almacen.simulado !== true) throw new Error("ALMACEN_REAL");
  const hoyISO = opciones.hoyISO || hoy();
  const nuevoId = opciones.nuevoId || crearGeneradorIds(relojDe(hoyISO));
  const crudos = registrosDelCaso(caso, hoyISO, nuevoId);
  const guardados = {};
  const invalidos = [];
  for (const col of Object.keys(crudos)) {
    guardados[col] = [];
    for (const r of crudos[col]) {
      const v = validarRegistro(col, r);
      if (!v.ok || !v.registro) {
        invalidos.push(`${col} ${r.id}: ${(v.errores || []).join(" ")}`);
        continue;
      }
      await almacen.collection(col).doc(v.registro.id).set(v.registro);
      guardados[col].push(v.registro);
    }
  }
  return { crudos, guardados, invalidos };
}

// Lee una traza con un monitor de pulso real, abriendo los tramos de la traza a su hora.
async function leerTraza(traza, config, opciones = {}) {
  const sinTramos = opciones.sinTramos || [];
  const fuente = crearFuenteSimulada(traza.paquetes);
  const monitor = crearMonitorPulso({ rmssd, filtrarRR, umbral_pico_lpm: config.umbral_pico_lpm });
  let intervalos = 0;
  let muestras = 0;
  let despuesDelHueco = 0;
  let iTramo = 0;
  let iHueco = 0;
  const cancelar = fuente.alMuestra((m) => {
    while (iHueco < traza.desconexiones.length && traza.desconexiones[iHueco].desde_ms <= m.t_ms) {
      monitor.registrarDesconexion(traza.desconexiones[iHueco].desde_ms);
      iHueco++;
    }
    while (iTramo < traza.tramos.length && traza.tramos[iTramo].desde_ms <= m.t_ms) {
      const t = traza.tramos[iTramo];
      if (!sinTramos.includes(t.etiqueta)) monitor.abrirTramo(t.etiqueta, t.desde_ms);
      iTramo++;
    }
    monitor.alimentar(m);
    muestras++;
    intervalos += Array.isArray(m.rr_ms) ? m.rr_ms.length : 0;
    if (traza.desconexiones.some((d) => m.t_ms >= d.hasta_ms)) despuesDelHueco++;
  });
  await fuente.conectar();
  if (typeof cancelar === "function") cancelar();
  monitor.cerrarTramo(traza.tramos[traza.tramos.length - 1].hasta_ms);
  return { monitor, intervalos, muestras, despuesDelHueco };
}

function picosDe(monitor) {
  return monitor.marcas().filter((m) => m.tipo === "pico").length;
}

function cierreBajoBasal(monitor) {
  const b = monitor.resumenTramo("basal");
  const c = monitor.resumenTramo("cierre");
  if (!b || !c || b.rmssd === null || c.rmssd === null) return null;
  return c.rmssd < b.rmssd;
}

export async function ejecutarCaso(caso, opciones = {}) {
  const hoyISO = opciones.hoyISO || hoy();
  const config = normalizarConfig(opciones.config === undefined ? CONFIG_DEFECTO : opciones.config);
  const invs = [];
  const id = caso && caso.id ? caso.id : "(sin id)";
  const esperado = (caso && caso.esperado) || {};

  const almacen = crearAlmacenMemoria({ simulado: true });
  const { crudos, guardados, invalidos } = await sembrarCaso(almacen, caso, { hoyISO });

  // I1 registros_validos
  invs.push(
    invariante(
      "I1 registros_validos",
      invalidos.length === 0 && Object.values(crudos).every((l) => l.every((r) => !("simulado" in r))),
      invalidos.length === 0 ? "todos pasan validarRegistro" : invalidos.join(" | "),
    ),
  );

  // I2 guardado_y_leido
  const datos = await leerTodo(almacen);
  const faltan = [];
  for (const col of Object.keys(guardados)) {
    for (const r of guardados[col]) {
      const leido = (datos[col] || []).find((x) => x.id === r.id);
      if (!leido) faltan.push(`${col} ${r.id}: no volvió`);
      else if (leido.simulado !== true) faltan.push(`${col} ${r.id}: sin simulado`);
    }
  }
  invs.push(invariante("I2 guardado_y_leido", faltan.length === 0, faltan.length === 0 ? "todo volvió con simulado: true" : faltan.join(" | ")));

  // I3 mapa
  let mapa = {};
  try {
    mapa = temasPorNivel(datos, 30, hoyISO) || {};
  } catch (e) {
    mapa = {};
    invs.push(invariante("I3 mapa", false, "temasPorNivel lanzó: " + e.message));
  }
  if (!invs.some((i) => i.nombre === "I3 mapa")) {
    const enMapa = Object.keys(mapa).filter((n) => Array.isArray(mapa[n]) && mapa[n].length > 0);
    const origen = nivelesDe(crudos);
    const esperados = Array.isArray(esperado.niveles_en_mapa) ? esperado.niveles_en_mapa : [];
    const sinEsperado = esperados.filter((n) => !enMapa.includes(n));
    const sobran = enMapa.filter((n) => !origen.has(n));
    invs.push(
      invariante(
        "I3 mapa",
        sinEsperado.length === 0 && sobran.length === 0,
        sinEsperado.length === 0 && sobran.length === 0
          ? `niveles en el mapa: ${enMapa.join(", ") || "(ninguno)"}`
          : `faltan: ${sinEsperado.join(", ") || "-"}; sobran: ${sobran.join(", ") || "-"}`,
      ),
    );
  }

  // I4 lista_psicologo
  {
    const lista = paraPsicologo(datos, 30, hoyISO);
    const origen = nivelesDe(crudos);
    const traeCarga = [...origen].some((n) => esCargaPesada(n));
    const esCarga = caso && caso.formato === "carga_pesada";
    let ok = lista.length === esperado.en_lista_psicologo;
    let detalle = `${lista.length} líneas, se esperaban ${esperado.en_lista_psicologo}`;
    if (!esCarga && !traeCarga && lista.length !== 0) {
      ok = false;
      detalle += "; sin carga pesada en los registros la lista debe ser vacía";
    }
    invs.push(invariante("I4 lista_psicologo", ok, detalle));
  }

  // I5 pausa
  {
    const p = reglaPausa(datos, config, hoyISO);
    invs.push(invariante("I5 pausa", p.pausa === esperado.pausa, `pausa ${p.pausa}, se esperaba ${esperado.pausa}`));
  }

  // I6 revision
  {
    let texto = "";
    let fallo = null;
    try {
      texto = String(textoRevision(datos, config, hoyISO));
    } catch (e) {
      fallo = e;
    }
    if (fallo) {
      invs.push(invariante("I6 revision", false, "textoRevision lanzó: " + fallo.message));
    } else {
      const bajo = texto.toLowerCase();
      const faltantes = [];
      const debe = (cosa, valor) => {
        const v = String(valor || "").trim();
        if (v !== "" && !bajo.includes(v.toLowerCase())) faltantes.push(`${cosa} «${v}»`);
      };
      for (const r of ultimos(datos.diario, 7, hoyISO)) debe("emoción", r.emocion);
      for (const r of ultimos(datos.sesiones, 7, hoyISO)) debe("tema de sesión", r.tema);
      for (const r of ultimos(datos.sesion_corta, 7, hoyISO)) debe("tema de sesión corta", r.tema);
      for (const r of ultimos(datos.estudio, 7, hoyISO)) debe("módulo", r.modulo);
      for (const r of ultimos(datos.bienestar, 7, hoyISO)) debe("fecha de bienestar", r.fecha);
      // El texto de la revisión pasa emociones a minúsculas: el nombre fijo del psicólogo, la palabra de alerta y el marcador se buscan sin distinguirlas.
      const presentes = ["Did" + "ier", "Aten" + "ción", "{psicologo}", "nivel_final"].filter((p) => bajo.includes(p.toLowerCase()));
      for (const r of crudos.sesiones || []) if (r.nivel_final && texto.includes(r.nivel_final)) presentes.push(r.nivel_final);
      invs.push(
        invariante(
          "I6 revision",
          faltantes.length === 0 && presentes.length === 0,
          faltantes.length === 0 && presentes.length === 0
            ? "menciona todo lo registrado y no trae nada prohibido"
            : `faltan: ${faltantes.join(", ") || "-"}; sobran: ${presentes.join(", ") || "-"}`,
        ),
      );
    }
  }

  // I7 sin_nivel_final
  {
    const llenos = [];
    for (const lista of [crudos.sesiones || [], guardados.sesiones || [], datos.sesiones || []]) {
      for (const r of lista) if (r.nivel_final) llenos.push(r.id);
    }
    const distintos = [...new Set(llenos)];
    invs.push(invariante("I7 sin_nivel_final", distintos.length === 0, distintos.length === 0 ? "ninguna sesión trae nivel final" : distintos.join(", ")));
  }

  // I8 carga_pesada_sin_pasos
  {
    if (caso && caso.formato === "carga_pesada") {
      const malos = pasosProhibidos(caso);
      invs.push(invariante("I8 carga_pesada_sin_pasos", malos.length === 0, malos.length === 0 ? "solo regular, registrar y preparar el material" : malos.join(" | ")));
    } else {
      invs.push(invariante("I8 carga_pesada_sin_pasos", true, "no aplica: el caso no es de carga pesada"));
    }
  }

  // I9 sin_exportar
  {
    let motivo = "";
    try {
      await almacen.exportar();
      motivo = "exportar no rechazó";
    } catch (e) {
      motivo = e && e.message === "ALMACEN_SIMULADO" ? "" : "rechazó con otro error: " + (e && e.message);
    }
    invs.push(invariante("I9 sin_exportar", motivo === "", motivo === "" ? "exportar rechaza con ALMACEN_SIMULADO" : motivo));
  }

  // I10 traza. Con modelo «fisio-1» (autoárbol) se genera con fisio.js, y los intervalos descartados deben cubrir los
  // artefactos de la traza sin pasar del 5 % de los intervalos (misma regla que ejecutarTrazas para ese modelo).
  if (caso && caso.traza) {
    try {
      const conFisio = caso.traza.modelo === "fisio-1";
      const traza = conFisio ? generarTrazaFisio(caso.traza) : generarTraza(caso.traza);
      const lectura = await leerTraza(traza, config);
      const picos = picosDe(lectura.monitor);
      const bajo = cierreBajoBasal(lectura.monitor);
      let ok = picos === traza.esperado.picos && bajo === traza.esperado.cierre_bajo_basal;
      let detalle = `picos ${picos} (esperado ${traza.esperado.picos}); cierre bajo basal ${bajo} (esperado ${traza.esperado.cierre_bajo_basal})`;
      if (conFisio) {
        const descartados = lectura.monitor.estado().descartados;
        const tope = Math.ceil(0.05 * traza.rr_ms.length);
        ok = ok && descartados >= traza.esperado.anomalos && descartados <= tope;
        detalle += `; descartados ${descartados} (artefactos ${traza.esperado.anomalos}, tope ${tope})`;
      }
      invs.push(invariante("I10 traza", ok, detalle));
    } catch (e) {
      invs.push(invariante("I10 traza", false, "falló: " + e.message));
    }
  }

  almacen.cerrar();
  return resultado(id, invs);
}

async function invariantesDeBanco(banco, hoyISO) {
  const invs = [];
  const todos = [...banco.casos, ...banco.carga_pesada];

  // B1 dos_sesiones_bajas
  {
    const c3 = banco.casos.find((c) => c.id === "caso-0403");
    const sesion = c3 && c3.registros.sesiones[0];
    const pausaCon = async (dias) => {
      const caso = structuredClone(c3);
      caso.registros = { diario: [], estudio: [], sesion_corta: [], bienestar: [], sesiones: dias.map((dia) => ({ ...sesion, dia })) };
      const almacen = crearAlmacenMemoria({ simulado: true });
      await sembrarCaso(almacen, caso, { hoyISO });
      const datos = await leerTodo(almacen);
      almacen.cerrar();
      return reglaPausa(datos, CONFIG_DEFECTO, hoyISO);
    };
    if (!sesion) {
      invs.push(invariante("B1 dos_sesiones_bajas", false, "no se encontró la sesión de caso-0403"));
    } else {
      const dos = await pausaCon([-14, 0]);
      const una = await pausaCon([0]);
      const ok = dos.pausa === true && dos.motivos.includes("vfc") && una.pausa === false;
      invs.push(invariante("B1 dos_sesiones_bajas", ok, `dos sesiones: pausa ${dos.pausa} (${dos.motivos.join(",") || "-"}); una sesión: pausa ${una.pausa}`));
    }
  }

  // B2 identificadores
  {
    const almacen = crearAlmacenMemoria({ simulado: true });
    const nuevoId = crearGeneradorIds(relojDe(hoyISO));
    const ids = [];
    let guardadosTotal = 0;
    for (const caso of todos) {
      const s = await sembrarCaso(almacen, caso, { hoyISO, nuevoId });
      for (const col of Object.keys(s.guardados)) {
        if (col === "bienestar") continue;
        for (const r of s.guardados[col]) {
          ids.push(col + ":" + r.id);
          guardadosTotal++;
        }
      }
    }
    const datos = await leerTodo(almacen);
    const enAlmacen = ["diario", "estudio", "sesiones", "sesion_corta"].reduce((n, c) => n + datos[c].length, 0);
    const unicos = new Set(ids).size === ids.length;
    invs.push(invariante("B2 identificadores", unicos && enAlmacen === guardadosTotal, `${ids.length} ids, ${enAlmacen} documentos en el almacén, únicos: ${unicos}`));
    almacen.cerrar();
  }

  // B3 psicologo_configurable
  {
    const caso = banco.carga_pesada.find((c) => c.id === "caso-0502") || banco.carga_pesada[0];
    const almacen = crearAlmacenMemoria({ simulado: true });
    await sembrarCaso(almacen, caso, { hoyISO });
    const datos = await leerTodo(almacen);
    almacen.cerrar();
    const texto = textoRevision(datos, normalizarConfig({ psicologo: "Marta" }), hoyISO);
    invs.push(invariante("B3 psicologo_configurable", texto.includes("Para llevar a Marta"), texto.includes("Para llevar a Marta") ? "usa el nombre configurado" : "no trae «Para llevar a Marta»"));
  }

  // Un almacén que no es simulado se rechaza.
  {
    let rechazado = false;
    try {
      await sembrarCaso(crearAlmacenMemoria(), banco.casos[0], { hoyISO });
    } catch (e) {
      rechazado = e && e.message === "ALMACEN_REAL";
    }
    invs.push(invariante("B4 almacen_real_rechazado", rechazado, rechazado ? "el sembrador se niega ante un almacén real" : "sembró en un almacén no simulado"));
  }
  return invs;
}

export async function ejecutarBanco(opciones = {}) {
  const hoyISO = opciones.hoyISO || hoy();
  const banco = opciones.banco || (await cargarCasos());
  const resultados = [];
  for (const caso of [...banco.casos, ...banco.carga_pesada]) {
    resultados.push(await ejecutarCaso(caso, { hoyISO }));
  }
  resultados.push(resultado("banco", await invariantesDeBanco(banco, hoyISO)));
  const pasaron = resultados.filter((r) => r.ok).length;
  return { total: resultados.length, pasaron, fallaron: resultados.length - pasaron, resultados };
}

// opciones.generador: función de traza (por defecto la de trazas.js). opciones.prefijo: prefijo del id del resultado.
// Las trazas del modelo fisio-1 llevan artefactos de detección y ráfagas de movimiento a propósito: para ellas los
// descartados deben cubrir los anómalos de la traza y no pasar del 5 % de los intervalos (en las de trazas.js, cero).
export async function ejecutarTrazas(opciones = {}) {
  const config = CONFIG_DEFECTO;
  const generador = typeof opciones.generador === "function" ? opciones.generador : generarTraza;
  const prefijo = typeof opciones.prefijo === "string" ? opciones.prefijo : "traza-";
  const salida = [];
  for (const escenario of ESCENARIOS) {
    const invs = [];
    const traza = generador({ escenario, semilla: 1 });
    const lectura = await leerTraza(traza, config);
    const { monitor } = lectura;

    invs.push(
      invariante(
        "intervalos",
        lectura.intervalos === traza.rr_ms.length,
        `la fuente entregó ${lectura.intervalos} de ${traza.rr_ms.length} intervalos`,
      ),
    );
    const picos = picosDe(monitor);
    invs.push(invariante("picos", picos === traza.esperado.picos, `picos ${picos}, esperado ${traza.esperado.picos}`));

    const descartados = monitor.estado().descartados;
    const conArtefactos = traza.modelo === "fisio-1";
    const anomalosOk = conArtefactos
      ? descartados >= traza.esperado.anomalos && descartados <= Math.ceil(0.05 * traza.rr_ms.length)
      : escenario === "latidos_anomalos"
        ? traza.esperado.anomalos > 0 && descartados >= traza.esperado.anomalos
        : traza.esperado.anomalos === 0 && descartados === 0;
    invs.push(invariante("anomalos", anomalosOk, `descartados ${descartados}, anómalos de la traza ${traza.esperado.anomalos}`));

    const bajo = cierreBajoBasal(monitor);
    invs.push(
      invariante(
        "cierre_bajo_basal",
        bajo === traza.esperado.cierre_bajo_basal,
        `cierre bajo basal ${bajo}, esperado ${traza.esperado.cierre_bajo_basal}`,
      ),
    );

    if (escenario === "desconexion") {
      const trabajo = monitor.resumenTramo("trabajo");
      const marcas = monitor.marcas().filter((m) => m.tipo === "desconexion").length;
      const sinCero = trabajo !== null && trabajo.rmssd !== 0;
      invs.push(
        invariante(
          "desconexion",
          sinCero && marcas === 1 && lectura.despuesDelHueco > 0 && traza.desconexiones.length === 1,
          `rmssd de trabajo ${trabajo && trabajo.rmssd}, marcas de desconexión ${marcas}, muestras después del hueco ${lectura.despuesDelHueco}`,
        ),
      );
    }

    if (escenario === "respiracion_lenta") {
      const sinCierre = await leerTraza(traza, config, { sinTramos: ["cierre"] });
      invs.push(invariante("sin_cierre_no_comparable", sinCierre.monitor.comparable() === false, "sin tramo cierre, comparable() es falso"));
    }
    salida.push(resultado(prefijo + escenario, invs));
  }
  return salida;
}

// Ejecución directa: node js/sim/runner.js
async function principal() {
  const informe = await ejecutarBanco();
  const trazas = [...(await ejecutarTrazas()), ...(await ejecutarTrazas({ generador: generarTrazaFisio, prefijo: "fisio-" }))];
  const linea = (r) => {
    const malos = r.invariantes.filter((i) => !i.ok).map((i) => `${i.nombre}: ${i.detalle}`);
    return `${r.ok ? "OK   " : "FALLA"} ${r.id}${malos.length ? "  <- " + malos.join(" | ") : ""}`;
  };
  for (const r of informe.resultados) console.log(linea(r));
  for (const r of trazas) console.log(linea(r));
  const fallaronTrazas = trazas.filter((r) => !r.ok).length;
  const total = informe.total + trazas.length;
  const fallaron = informe.fallaron + fallaronTrazas;
  console.log(`Resumen: ${total - fallaron} de ${total} correctos, ${fallaron} con fallas.`);
  if (fallaron > 0) process.exitCode = 1;
}

if (typeof process !== "undefined" && process.versions && process.versions.node && process.argv && process.argv[1]) {
  import("node:url").then(({ pathToFileURL }) => {
    if (import.meta.url === pathToFileURL(process.argv[1]).href) {
      principal().catch((e) => {
        console.error(e);
        process.exitCode = 1;
      });
    }
  });
}

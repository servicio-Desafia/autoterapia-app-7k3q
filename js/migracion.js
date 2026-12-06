// migracion.js — migración de datos de la versión 1 a la 2 (propietario: ALMACEN).
// Sin red. Importar este archivo no hace nada: solo declara funciones.
//
// Principio: la migración agrega; no cambia ni borra ningún registro existente. Se puede correr dos veces
// sin efecto. Los pasos 3 a 7 (2.11 de la especificación) se repiten completos si algo los interrumpe;
// la marca de terminado es el documento sistema/esquema con version_datos 2, que se escribe al final.
//
// Pasos que quedan fuera de este archivo: el 1 (abrir la base en versión 2) lo hace storage.js al abrir.
// Ofrecer la descarga de la copia previa (paso 3) es de la pantalla de ajustes.

import { COLECCIONES } from "./datos.js";
import { ACCION_INICIO, agregar, huellaObjeto, huellaEstadoInicial } from "./bitacora.js";

const VERSION_DATOS_NUEVA = 2;
const VERSION_DATOS_ORIGEN = 1;
const COL_SISTEMA = "sistema";
const COL_BITACORA = "bitacora";
const DOC_ESQUEMA = "esquema";
const DOC_APARATO = "aparato";
const DOC_COPIA = "respaldo_premigracion";
const PREFIJO_APARATO = "a_";

function error(codigo) {
  return new Error(codigo);
}

function esObjeto(x) {
  return x !== null && typeof x === "object" && !Array.isArray(x);
}

// Todas las colecciones del almacén, sin las dos que la migración no valida ni cuenta.
function coleccionesDeDatos(almacen) {
  const lista = Array.isArray(almacen.colecciones) ? almacen.colecciones : [...COLECCIONES];
  return lista.filter((c) => c !== COL_SISTEMA && c !== COL_BITACORA);
}

async function leerTodos(almacen, coleccion) {
  const s = await almacen.collection(coleccion).get();
  return s.docs.map((d) => d.data());
}

// El validador se resuelve al migrar, no al cargar el archivo: así importar este módulo no arrastra
// a esquema.js y las pruebas pueden inyectar el suyo.
async function resolverValidador(dependencias) {
  if (typeof dependencias.validar === "function") return dependencias.validar;
  let mod;
  try {
    mod = await import("./esquema.js");
  } catch {
    throw error("MIGRACION_SIN_VALIDADOR");
  }
  if (typeof mod.validarCualquiera !== "function") throw error("MIGRACION_SIN_VALIDADOR");
  return mod.validarCualquiera;
}

function validarDependencias(dependencias) {
  if (!esObjeto(dependencias) || typeof dependencias.nuevoId !== "function") throw new TypeError("MIGRACION_DEPENDENCIAS");
}

/**
 * Migra los datos de la versión 1 a la 2. Se puede llamar en cada arranque: si ya está hecha, no hace nada.
 * @param almacen        Almacén con las colecciones de la versión 2 (al menos «sistema» y «bitacora»).
 * @param dependencias   { subtle, nuevoId, reloj?, validar? } — `validar(coleccion, registro)` por defecto es
 *                       `validarCualquiera` de esquema.js.
 * @returns {{ de: number, a: number, hecho: boolean, invalidos: Array<{coleccion: string, id: string}> }}
 *          `hecho` es verdadero si esta llamada hizo la migración; falso si ya estaba hecha.
 */
export async function migrar(almacen, dependencias) {
  validarDependencias(dependencias);
  const { subtle, nuevoId } = dependencias;
  const reloj = typeof dependencias.reloj === "function" ? dependencias.reloj : () => new Date();
  const sistema = almacen.collection(COL_SISTEMA);
  const bitacora = almacen.collection(COL_BITACORA);

  // Paso 2: si la marca de terminado está, no se hace nada.
  const esquemaActual = await sistema.doc(DOC_ESQUEMA).get();
  const versionActual = esquemaActual && Number.isInteger(esquemaActual.version_datos) ? esquemaActual.version_datos : VERSION_DATOS_ORIGEN;
  if (versionActual >= VERSION_DATOS_NUEVA) {
    const copia = await sistema.doc(DOC_COPIA).get();
    const guardados = copia && esObjeto(copia.respaldo) && Array.isArray(copia.respaldo.invalidos) ? copia.respaldo.invalidos : [];
    return { de: versionActual, a: versionActual, hecho: false, invalidos: guardados.map((x) => ({ coleccion: x.coleccion, id: x.id })) };
  }

  const validar = await resolverValidador(dependencias);
  const cuando = () => reloj().toISOString();

  // Paso 3: copia previa. Sin «sistema» ni «bitacora»: la copia no se contiene a sí misma y solo guarda los datos.
  const respaldo = await almacen.exportar();
  delete respaldo.colecciones[COL_SISTEMA];
  delete respaldo.colecciones[COL_BITACORA];
  await sistema.doc(DOC_COPIA).set({ creado: cuando(), respaldo });

  // Paso 4: validar lo que hay, sin corregir ni borrar. La lista de los que no pasan se guarda con la copia.
  const invalidos = [];
  const conteos = {};
  for (const coleccion of coleccionesDeDatos(almacen)) {
    const registros = await leerTodos(almacen, coleccion);
    conteos[coleccion] = registros.length;
    for (const registro of registros) {
      let r;
      try { r = validar(coleccion, structuredClone(registro)); } catch { r = null; }
      if (!r || r.ok !== true) invalidos.push({ coleccion, id: registro.id });
    }
  }
  await sistema.doc(DOC_COPIA).set({ creado: cuando(), respaldo: { ...respaldo, invalidos } });

  // Paso 5: el aparato, si no existe. No se crea otro.
  let aparato = await sistema.doc(DOC_APARATO).get();
  if (!aparato) {
    aparato = { aparato_id: nuevoId(PREFIJO_APARATO), rol: "persona", clase: "otro", creado: cuando() };
    await sistema.doc(DOC_APARATO).set(aparato);
  }

  // Paso 6: la primera entrada de la cadena de este aparato, si no hay ninguna.
  const entradas = (await leerTodos(almacen, COL_BITACORA)).filter((e) => e.aparato === aparato.aparato_id);
  if (entradas.length === 0) {
    const huellas = [];
    for (const coleccion of coleccionesDeDatos(almacen)) {
      for (const registro of await leerTodos(almacen, coleccion)) {
        huellas.push({ coleccion, id: registro.id, huella: await huellaObjeto(registro, subtle) });
      }
    }
    const entrada = await agregar([], {
      cuando: cuando(),
      quien: "sistema",
      aparato: aparato.aparato_id,
      accion: ACCION_INICIO,
      objeto: { coleccion: COL_SISTEMA, id: DOC_APARATO },
      version_objeto: 1,
      huella_objeto: await huellaEstadoInicial(huellas, subtle),
    }, subtle);
    await bitacora.doc(entrada.id).set(entrada);
  }

  // Paso 7: la marca de terminado. Si falta, todo se repite desde el paso 2.
  const anteriores = esquemaActual && Array.isArray(esquemaActual.migraciones) ? esquemaActual.migraciones : [];
  await sistema.doc(DOC_ESQUEMA).set({
    version_datos: VERSION_DATOS_NUEVA,
    migraciones: [...anteriores, { de: VERSION_DATOS_ORIGEN, a: VERSION_DATOS_NUEVA, cuando: cuando(), resultado: "ok", conteos }],
  });

  return { de: VERSION_DATOS_ORIGEN, a: VERSION_DATOS_NUEVA, hecho: true, invalidos };
}

/**
 * Vuelta atrás: importa la copia previa en modo «reemplazar» sobre las seis colecciones originales.
 * No toca las colecciones nuevas, la bitácora ni «sistema». La copia se conserva.
 * @returns {{ importados: number }}
 */
export async function restaurarCopiaPrevia(almacen) {
  const copia = await almacen.collection(COL_SISTEMA).doc(DOC_COPIA).get();
  if (!copia || !esObjeto(copia.respaldo) || !esObjeto(copia.respaldo.colecciones)) throw error("SIN_COPIA_PREVIA");
  const colecciones = {};
  for (const c of COLECCIONES) {
    const lista = copia.respaldo.colecciones[c];
    colecciones[c] = Array.isArray(lista) ? lista : [];
  }
  const res = await almacen.importar(
    { formato: copia.respaldo.formato, version: copia.respaldo.version, colecciones },
    { modo: "reemplazar", confirmarAjustes: true },
  );
  return { importados: res.importados };
}

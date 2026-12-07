// escritura.js · Puerta única de escritura: valida, guarda y agrega la entrada a la bitácora.
// Importa solo esquema.js y bitacora.js. El almacén, SubtleCrypto y el reloj llegan por dependencias.
// Sin red. Importar este archivo no hace nada: solo declara funciones.
//
// Las vistas no escriben directo en el almacén: todo cambio pasa por `guardar` o `eliminar`.
// La bitácora guarda identificadores y huellas, nunca contenido.

import { validarCualquiera, CON_BITACORA } from "./esquema.js";
import { ACCION_INICIO, agregar, verificar, huellaObjeto } from "./bitacora.js";

const COL_BITACORA = "bitacora";
const ROLES = ["persona", "psicologo"];
const RE_ACCION = /^[a-z0-9_]{1,64}$/;
const RE_APARATO = /^a_[A-Za-z0-9_-]{1,64}$/;
const ACCION_CONCILIADA = "conciliada";
const ACCION_ELIMINADO = "eliminado";

const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const rechazo = (errores) => ({ ok: false, errores, registro: null });

/**
 * Crea el escritor de un aparato.
 * @param {{ almacen: object, subtle: object, aparato: string, rol: "persona"|"psicologo", reloj?: () => Date }} dependencias
 * @returns {{
 *   guardar(coleccion: string, registro: object, accion: string): Promise<{ ok: boolean, errores: string[], registro: object|null }>,
 *   eliminar(coleccion: string, id: string): Promise<void>,
 *   verificarCadena(): Promise<{ ok: boolean, rota_en: number|null }>,
 *   conciliarPendientes(): Promise<{ agregadas: number }>
 * }}
 */
export function crearEscritor(dependencias) {
  if (!esObjeto(dependencias)) throw new TypeError("ESCRITOR_DEPENDENCIAS");
  const { almacen, subtle, aparato, rol } = dependencias;
  if (!almacen || typeof almacen.collection !== "function") throw new TypeError("ESCRITOR_SIN_ALMACEN");
  if (typeof aparato !== "string" || !RE_APARATO.test(aparato)) throw new TypeError("ESCRITOR_APARATO_NO_VALIDO");
  if (!ROLES.includes(rol)) throw new TypeError("ESCRITOR_ROL_NO_VALIDO");
  const reloj = typeof dependencias.reloj === "function" ? dependencias.reloj : () => new Date();
  const ahora = () => reloj().toISOString();

  // Una sola operación a la vez: dos escrituras seguidas no pueden tomar la misma secuencia.
  let cola = Promise.resolve();
  function enSerie(trabajo) {
    const r = cola.then(trabajo);
    cola = r.then(() => undefined, () => undefined);
    return r;
  }

  async function leerCadena() {
    const s = await almacen.collection(COL_BITACORA).get();
    return s.docs
      .map((d) => d.data())
      .filter((e) => e && e.aparato === aparato)
      .sort((a, b) => a.secuencia - b.secuencia);
  }

  async function leerRegistro(coleccion, id) {
    return almacen.collection(coleccion).doc(id).get();
  }

  async function anexar(cadena, entrada) {
    const nueva = await agregar(cadena, entrada, subtle);
    await almacen.collection(COL_BITACORA).doc(nueva.id).set(nueva);
    cadena.push(nueva);
    return nueva;
  }

  function entradaDe(accion, coleccion, registro, huella) {
    return {
      cuando: ahora(),
      quien: rol,
      aparato,
      accion,
      objeto: { coleccion, id: registro.id },
      version_objeto: Number.isInteger(registro.version) && registro.version >= 0 ? registro.version : 0,
      huella_objeto: huella,
    };
  }

  async function guardarEnSerie(coleccion, registro, accion) {
    if (coleccion === COL_BITACORA) return rechazo(["La bitácora solo la escribe el escritor."]);
    const val = validarCualquiera(coleccion, registro);
    if (!val.ok) return rechazo(val.errores.length ? val.errores : ["Registro inválido."]);

    const va_a_bitacora = CON_BITACORA.includes(coleccion);
    if (va_a_bitacora && (typeof accion !== "string" || !RE_ACCION.test(accion) || accion === ACCION_INICIO)) {
      return rechazo(["La acción no es válida."]);
    }

    let cadena = null;
    if (va_a_bitacora) {
      cadena = await leerCadena();
      if (cadena.length === 0) throw new Error("ESCRITOR_CADENA_SIN_INICIO");
    }

    const previo = await leerRegistro(coleccion, val.registro.id);
    const version = previo && Number.isInteger(previo.version) && previo.version >= 1 ? previo.version + 1 : 1;
    const final = { ...val.registro, modificado: ahora(), version, aparato };
    await almacen.collection(coleccion).doc(final.id).set(final);

    if (!va_a_bitacora) return { ok: true, errores: [], registro: final };

    // El registro queda guardado aunque la entrada falle: `conciliarPendientes` la agrega después.
    try {
      const guardado = (await leerRegistro(coleccion, final.id)) || final;
      await anexar(cadena, entradaDe(accion, coleccion, guardado, await huellaObjeto(guardado, subtle)));
    } catch {
      return { ok: true, errores: [], registro: final, bitacora_pendiente: true };
    }
    return { ok: true, errores: [], registro: final };
  }

  async function eliminarEnSerie(coleccion, id) {
    if (typeof coleccion !== "string" || typeof id !== "string") throw new TypeError("ESCRITOR_ARGUMENTOS");
    if (coleccion === COL_BITACORA) throw new Error("BITACORA_SOLO_AGREGA");
    const va_a_bitacora = CON_BITACORA.includes(coleccion);
    const previo = va_a_bitacora ? await leerRegistro(coleccion, id) : null;
    let cadena = null;
    if (previo) {
      cadena = await leerCadena();
      if (cadena.length === 0) throw new Error("ESCRITOR_CADENA_SIN_INICIO");
    }
    await almacen.collection(coleccion).doc(id).delete();
    if (previo) await anexar(cadena, entradaDe(ACCION_ELIMINADO, coleccion, previo, await huellaObjeto(previo, subtle)));
  }

  async function conciliarEnSerie() {
    const cadena = await leerCadena();
    if (cadena.length === 0) return { agregadas: 0 };
    const ultimaPorObjeto = new Map();
    for (const e of cadena) ultimaPorObjeto.set(e.objeto.coleccion + "\u0000" + e.objeto.id, e);
    let agregadas = 0;
    for (const coleccion of CON_BITACORA) {
      const s = await almacen.collection(coleccion).get();
      for (const d of s.docs) {
        const registro = d.data();
        const huella = await huellaObjeto(registro, subtle);
        const ultima = ultimaPorObjeto.get(coleccion + "\u0000" + registro.id);
        if (ultima && ultima.huella_objeto === huella) continue;
        const nueva = await anexar(cadena, entradaDe(ACCION_CONCILIADA, coleccion, registro, huella));
        ultimaPorObjeto.set(coleccion + "\u0000" + registro.id, nueva);
        agregadas += 1;
      }
    }
    return { agregadas };
  }

  return {
    guardar: (coleccion, registro, accion) => enSerie(() => guardarEnSerie(coleccion, registro, accion)),
    eliminar: (coleccion, id) => enSerie(() => eliminarEnSerie(coleccion, id)),
    verificarCadena: () => enSerie(async () => verificar(await leerCadena(), subtle)),
    conciliarPendientes: () => enSerie(conciliarEnSerie),
  };
}

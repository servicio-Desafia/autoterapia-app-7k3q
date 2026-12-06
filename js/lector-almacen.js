// lector-almacen.js · Adaptador entre el almacén de storage.js y el contrato de ui-lector.js (listar, guardar, borrar).
// Sin DOM, sin red y sin importar nada. La base del psicólogo es otra: «autoterapia_lector».

export const NOMBRE_BD_LECTOR_APP = "autoterapia_lector";

/** Envuelve un almacén abierto con las colecciones del lector. `colecciones` limita lo que se puede tocar. */
export function crearAlmacenLector(almacen, colecciones) {
  if (!almacen || typeof almacen.collection !== "function") throw new Error("ALMACEN_INVALIDO");
  const permitidas = new Set(Array.isArray(colecciones) ? colecciones : []);
  const exigir = (col) => { if (!permitidas.has(col)) throw new Error("COLECCION_DESCONOCIDA"); };
  return {
    async listar(col) {
      exigir(col);
      const snap = await almacen.collection(col).get();
      return snap.docs.map((d) => d.data());
    },
    async guardar(col, id, datos) {
      exigir(col);
      await almacen.collection(col).doc(id).set(datos);
    },
    async borrar(col, id) {
      exigir(col);
      await almacen.collection(col).doc(id).delete();
    },
    async vaciar() {
      for (const col of permitidas) {
        const snap = await almacen.collection(col).get();
        for (const d of snap.docs) await almacen.collection(col).doc(d.id).delete();
      }
    },
    persistente: almacen.persistente === true,
  };
}

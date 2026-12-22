// Lo que se guarda en este equipo (IndexedDB) para no descargarlo dos veces y poder seguir sin internet.
const BASE = 'pantallas';
const ALMACENES = ['archivos', 'trozos', 'miniaturas', 'ajustes'];

let conexion;
function abrir() {
  conexion ??= new Promise((listo, fallo) => {
    const pedido = indexedDB.open(BASE, 1);
    pedido.onupgradeneeded = () => {
      for (const nombre of ALMACENES) pedido.result.createObjectStore(nombre);
    };
    pedido.onsuccess = () => listo(pedido.result);
    pedido.onerror = () => fallo(pedido.error);
  });
  return conexion;
}

// Ejecuta una operación y espera a que quede realmente guardada.
async function operar(almacen, modo, accion) {
  const db = await abrir();
  return new Promise((listo, fallo) => {
    const tx = db.transaction(almacen, modo);
    const pedido = accion(tx.objectStore(almacen));
    tx.oncomplete = () => listo(pedido.result);
    tx.onerror = tx.onabort = () => fallo(tx.error);
  });
}

export const leerLocal = (almacen, clave) => operar(almacen, 'readonly', (s) => s.get(clave));
export const clavesLocales = (almacen) => operar(almacen, 'readonly', (s) => s.getAllKeys());
export const guardarLocal = (almacen, clave, valor) => operar(almacen, 'readwrite', (s) => s.put(valor, clave));
export const borrarLocal = (almacen, clave) => operar(almacen, 'readwrite', (s) => s.delete(clave));

/** Trozos de un archivo a medio descargar: se guardan como "id/número". */
export const trozosDe = (id) => IDBKeyRange.bound(`${id}/`, `${id}/\uffff`);

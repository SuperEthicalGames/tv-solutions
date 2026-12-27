// Lo que la página de control guarda y lee en Firebase.
//
//   clientes/{correo}                        quién puede entrar, con cuántos televisores y hasta cuándo
//   solicitudes/{correo}                     pedidos de cuenta o de renovación sin atender
//   cuentas/{uid}                            televisores, listas y horarios (un solo documento)
//   cuentas/{uid}/archivos/{id}              miniatura y datos del archivo
//   cuentas/{uid}/archivos/{id}/trozos/{n}   el archivo, partido porque cada documento admite 1 MB
//   cuentas/{uid}/televisores/{tv}           televisores vinculados y su última señal
//   codigos/{codigo}                         código que muestra un televisor nuevo
import {
  conectar, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged,
  collection, doc, getDoc, getDocs, query, where, onSnapshot, runTransaction, setDoc, updateDoc, deleteDoc, writeBatch,
  serverTimestamp, Bytes, Timestamp,
} from './nube.js';
import { leerLocal, guardarLocal, borrarLocal } from './local.js';

const TROZO = 900 * 1024;
const HORA = 3600000;

export const ESTADO_VACIO = { pantallas: [], medios: [], listas: [], libres: [], franjas: [] };

const { auth, db } = conectar();
let uid;
const enCuenta = (...ruta) => doc(db, 'cuentas', uid, ...ruta);

/* ---------- Acceso ---------- */

export const alCambiarSesion = (funcion) => onAuthStateChanged(auth, funcion);
export async function salir() {
  miniaturas.clear(); // En un computador prestado no quedan imágenes de la cuenta.
  await borrarLocal('miniaturas', IDBKeyRange.lowerBound('')).catch(() => {});
  await signOut(auth);
}
export function entrar() {
  const google = new GoogleAuthProvider();
  google.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, google);
}

// Quien no tiene fecha de vencimiento (el administrador, o un acceso dado a mano) no tiene plan ni límite.
const planDe = (ficha) => {
  const { hasta, televisores, periodo = 'mes', negocio = '', ciudad = '', telefono = '' } = ficha.data();
  return hasta ? { hasta: hasta.toMillis(), televisores, periodo, negocio, ciudad, telefono } : null;
};

/** Prepara la cuenta de quien entró. Devuelve null si su correo no está autorizado. */
export async function abrirCuenta(usuario) {
  const ficha = await getDoc(doc(db, 'clientes', usuario.email.toLowerCase()));
  if (!ficha.exists()) return null;
  uid = usuario.uid;
  return { admin: ficha.get('admin') === true, plan: planDe(ficha) };
}

/* ---------- Televisores, listas y horarios ---------- */

const revisionesPropias = new Set();
const completar = (datos) => ({ ...structuredClone(ESTADO_VACIO), ...datos });

// Las miniaturas nunca cambian: se piden una vez y quedan en este navegador.
const miniaturas = new Map();
async function miniaturaDe(id) {
  if (!miniaturas.has(id)) {
    let mini = await leerLocal('miniaturas', id).catch(() => null);
    if (!mini) {
      mini = (await getDoc(enCuenta('archivos', id)).catch(() => null))?.get('mini');
      if (!mini) return 'data:,';
      guardarLocal('miniaturas', id, mini).catch(() => {});
    }
    miniaturas.set(id, mini);
  }
  return miniaturas.get(id);
}

async function conMiniaturas(estado) {
  estado.medios = await Promise.all(estado.medios.map(async (m) => ({ ...m, mini: await miniaturaDe(m.id) })));
  return estado;
}

/** Llama a la función al abrir y cada vez que otra ventana o equipo cambia algo. */
export function alCambiarEstado(funcion, alFallar) {
  return onSnapshot(enCuenta(), async (copia) => {
    const datos = copia.data({ serverTimestamps: 'estimate' });
    if (copia.metadata.hasPendingWrites || revisionesPropias.has(datos?.revision)) return;
    funcion(await conMiniaturas(completar(datos)));
  }, alFallar);
}

/** Aplica un cambio sobre la versión más reciente y devuelve el resultado. */
export async function cambiarEstado(cambio) {
  const revision = crypto.randomUUID();
  revisionesPropias.add(revision);
  const nuevo = await runTransaction(db, async (t) => {
    const estado = completar((await t.get(enCuenta())).data());
    cambio(estado);
    const { pantallas, medios, listas, libres, franjas } = estado;
    t.set(enCuenta(), { pantallas, medios: medios.map(({ mini, ...m }) => m), listas, libres, franjas, revision });
    return estado;
  });
  return conMiniaturas(nuevo);
}

/* ---------- Archivos ---------- */

/** Sube el archivo en trozos. Devuelve cuántos fueron, que es lo que el televisor necesita para bajarlo. */
export async function guardarArchivo(id, archivo, mini, avance) {
  const total = Math.ceil(archivo.size / TROZO);
  // Queda marcado como incompleto hasta que entra al contenido; ver limpiarRestos.
  await setDoc(enCuenta('archivos', id), { mini, trozos: total, listo: false, creado: serverTimestamp() });
  try {
    let siguiente = 0;
    let subidos = 0;
    const subir = async () => {
      while (siguiente < total) {
        const n = siguiente++;
        const datos = new Uint8Array(await archivo.slice(n * TROZO, (n + 1) * TROZO).arrayBuffer());
        await setDoc(enCuenta('archivos', id, 'trozos', String(n)), { datos: Bytes.fromUint8Array(datos) });
        avance(++subidos / total);
      }
    };
    await Promise.all([subir(), subir(), subir()]);
  } catch (error) {
    await borrarArchivo(id).catch(() => {});
    throw error;
  }
  miniaturas.set(id, mini);
  guardarLocal('miniaturas', id, mini).catch(() => {});
  return total;
}

export const confirmarArchivo = (id) => updateDoc(enCuenta('archivos', id), { listo: true });

async function borrarArchivo(id) {
  const ficha = await getDoc(enCuenta('archivos', id));
  if (!ficha.exists()) return;
  const lote = writeBatch(db);
  for (let n = 0; n < ficha.get('trozos'); n++) lote.delete(enCuenta('archivos', id, 'trozos', String(n)));
  lote.delete(ficha.ref);
  await lote.commit();
  borrarLocal('miniaturas', id).catch(() => {});
}

/**
 * Borra archivos y devuelve si se pudo. Antes de sacarlos del contenido los marca:
 * si se cierra la página a la mitad, limpiarRestos termina el trabajo la próxima vez.
 */
export async function borrarArchivos(ids, sacarDelContenido) {
  const lote = writeBatch(db);
  for (const id of ids) lote.set(enCuenta('archivos', id), { listo: false }, { merge: true });
  await lote.commit();
  if (!(await sacarDelContenido())) return false;
  for (const id of ids) await borrarArchivo(id);
  return true;
}

/** Borra lo que quedó a medias si se cerró la página durante una subida, para que no ocupe espacio. */
export async function limpiarRestos(estado) {
  const incompletos = await getDocs(query(collection(db, 'cuentas', uid, 'archivos'), where('listo', '==', false)));
  for (const ficha of incompletos.docs) {
    if (estado.medios.some((m) => m.id === ficha.id)) await confirmarArchivo(ficha.id);
    else if (Date.now() - (ficha.get('creado')?.toMillis() ?? Date.now()) > HORA) await borrarArchivo(ficha.id);
  }
}

/* ---------- Televisores vinculados ---------- */

/** Une el televisor que muestra ese código con una de las pantallas de la cuenta. Devuelve false si el código no sirve. */
export async function vincular(codigo, pantallaId) {
  const aviso = await getDoc(doc(db, 'codigos', codigo));
  if (!aviso.exists() || aviso.get('cuenta') || Date.now() - aviso.get('creado').toMillis() > HORA / 4) return false;
  const lote = writeBatch(db);
  lote.set(enCuenta('televisores', aviso.get('tv')), { pantallaId, vinculado: serverTimestamp() });
  lote.update(aviso.ref, { cuenta: uid });
  await lote.commit();
  return true;
}

export const desvincular = (tv) => deleteDoc(enCuenta('televisores', tv));

/** Avisa cada vez que un televisor da señal: { [pantallaId]: [{ tv, visto, listaId, faltan, detalle }] } */
export function alCambiarTelevisores(funcion) {
  return onSnapshot(collection(db, 'cuentas', uid, 'televisores'), (copia) => {
    const porPantalla = {};
    for (const ficha of copia.docs) {
      const { pantallaId, visto, listaId = null, faltan = 0, detalle = '' } = ficha.data({ serverTimestamps: 'estimate' });
      (porPantalla[pantallaId] ??= []).push({ tv: ficha.id, visto: visto?.toMillis() ?? 0, listaId, faltan, detalle });
    }
    funcion(porPantalla);
  }, () => {});
}

/* ---------- Clientes (solo el administrador) ---------- */

export function alCambiarClientes(funcion) {
  return onSnapshot(collection(db, 'clientes'), (copia) => {
    funcion(copia.docs.map((d) => ({ correo: d.id, admin: d.get('admin') === true, plan: planDe(d) })));
  }, () => {});
}

/* ---------- Pedidos y planes ---------- */

const solicitud = (correo) => doc(db, 'solicitudes', correo.toLowerCase());

export const miPedido = async (correo) => (await getDoc(solicitud(correo))).data() ?? null;
export const guardarPedido = (correo, pedido) => setDoc(solicitud(correo), { ...pedido, creado: serverTimestamp() });
export const borrarPedido = (correo) => deleteDoc(solicitud(correo));

/** Solo el administrador. */
export function alCambiarPedidos(funcion) {
  return onSnapshot(collection(db, 'solicitudes'), (copia) => {
    funcion(copia.docs.map((d) => ({ correo: d.id, ...d.data() })));
  }, () => {});
}

/** Deja un plan activo hasta esa fecha y da el pedido por atendido. */
export async function activarPlan(correo, { televisores, periodo, hasta, negocio, ciudad, telefono }, esNuevo) {
  const lote = writeBatch(db);
  const plan = { televisores, periodo, hasta: Timestamp.fromMillis(hasta), negocio, ciudad, telefono };
  if (esNuevo) lote.set(doc(db, 'clientes', correo), { ...plan, alta: serverTimestamp() });
  else lote.update(doc(db, 'clientes', correo), plan);
  lote.delete(solicitud(correo));
  await lote.commit();
}
export const agregarCliente = (correo) => setDoc(doc(db, 'clientes', correo), { alta: serverTimestamp() });
export const quitarCliente = (correo) => deleteDoc(doc(db, 'clientes', correo));

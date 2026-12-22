// Lo que corre en cada televisor: baja su contenido, lo guarda y lo reproduce en bucle, con o sin internet.
// La primera vez muestra un código para vincularlo. Con ?tv=ID es la vista previa que abre la página de control.
import { leerLocal, clavesLocales, guardarLocal, borrarLocal, trozosDe } from './local.js';
import { listaVigente, elementosDe } from './programacion.js';

const SEGUNDOS_IMAGEN = 10;
const MINUTO = 60000;
const ESPERA_VIDEO = 15000;
const CADA_SENAL = 5 * MINUTO; // Más seguido gastaría el cupo gratis de escrituras de Firestore.
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Sin I, O, 0 ni 1, que se confunden.
const VACIO = { pantallas: [], medios: [], listas: [], libres: [], franjas: [] };

const parametros = new URLSearchParams(location.search);
const PREVIA = parametros.has('tv');
const $ = (id) => document.getElementById(id);
const pausa = (ms) => new Promise((listo) => setTimeout(listo, ms));

let estado = VACIO;
let pantallaId = parametros.get('tv');
let mostrando = null; // Lista que se está viendo.
let faltan = 0; // Archivos por descargar.
let cortar = () => {};
const guardados = new Set(await clavesLocales('archivos'));

let nube; // Funciones de Firebase, cuando ya cargaron.
let db;
let uid;
let cuenta;

function mensaje(titulo, detalle, codigo = '') {
  $('titulo').textContent = titulo;
  $('detalle').textContent = detalle;
  $('codigo').textContent = codigo;
  $('mensaje').hidden = false;
}

/* ---------- Reproducción ---------- */

// El estado contando solo los archivos que ya están en este equipo: así nunca se queda en negro esperando una descarga.
const estadoListo = () => ({ ...estado, medios: estado.medios.filter((m) => guardados.has(m.id)) });

// Mientras baja lo nuevo sigue con la lista anterior, para que nunca haya una pantalla sin nada en el local.
function listaQueToca(listo) {
  const vigente = listaVigente(listo, pantallaId);
  if (vigente) return vigente.listaId;
  return necesarios().length && elementosDe(listo, mostrando).length ? mostrando : null;
}

// Los televisores LG (Web0S) y Samsung (Tizen) solo reproducen un video a la vez: ahí el siguiente se abre cuando termina el anterior.
let unSoloVideo = /Web0S|Tizen/i.test(navigator.userAgent);
let videoComoTexto = false; // Hay televisores LG que no abren un video guardado si no se les entrega así.
let ultimoFallo = '';

function abrirVideo(nodo, url) {
  return new Promise((listo, fallo) => {
    if (!nodo.isConnected) return fallo(new Error('el video ya no hacía falta'));
    const reloj = setTimeout(() => fallo(new Error('el video no abrió a tiempo')), ESPERA_VIDEO);
    nodo.oncanplay = () => { clearTimeout(reloj); listo(); };
    nodo.onerror = () => { clearTimeout(reloj); fallo(nodo.error); };
    nodo.src = url;
  });
}

const comoTexto = (archivo) => new Promise((listo, fallo) => {
  const lector = new FileReader();
  lector.onload = () => listo(lector.result);
  lector.onerror = () => fallo(lector.error);
  lector.readAsDataURL(archivo);
});

async function cargarVideo(nodo, archivo, url) {
  nodo.muted = true; // Los navegadores solo dejan arrancar solos los videos sin sonido.
  nodo.playsInline = true;
  nodo.preload = 'auto';
  if (!videoComoTexto) {
    try {
      return await abrirVideo(nodo, url);
    } catch (error) {
      if (!(error instanceof MediaError)) throw error;
    }
  }
  await abrirVideo(nodo, await comoTexto(archivo));
  videoComoTexto = true;
}

function soltarVideo(nodo) {
  nodo.remove();
  nodo.removeAttribute('src');
  nodo.load(); // Suelta el reproductor del televisor para el siguiente.
}

// Muchos televisores apagan la pantalla si pasan unos minutos sin un video a pantalla completa, y LG no da otra forma de evitarlo.
// Por eso detrás de lo que está quieto corre un video negro que no se ve.
const vigia = document.createElement('video');
vigia.className = 'vigia';
vigia.loop = true;
let negro; // { archivo, url }
let quieto = false; // Lo que se ve ahora no es un video.
fetch('despierto.mp4').then((r) => r.blob()).then((archivo) => {
  negro = { archivo, url: URL.createObjectURL(archivo) };
  vigilar(quieto);
}).catch(() => {});

function vigilar(activo) {
  quieto = activo;
  if (vigia.isConnected && (!activo || vigia.error)) soltarVideo(vigia);
  if (!activo || !negro) return;
  if (vigia.isConnected) {
    if (vigia.paused && vigia.readyState > 2) vigia.play().catch(() => {});
    return;
  }
  document.body.prepend(vigia);
  cargarVideo(vigia, negro.archivo, negro.url).then(() => vigia.play()).catch((error) => console.warn('No arrancó el video que mantiene encendida la pantalla', error));
}

// Deja un elemento cargado y oculto, listo para salir sin cortes. Devuelve null si no se puede reproducir.
async function preparar(elemento) {
  const archivo = await leerLocal('archivos', elemento.medioId);
  if (!archivo) {
    guardados.delete(elemento.medioId); // El equipo lo borró por falta de espacio: se vuelve a bajar.
    sincronizar();
    return null;
  }
  const esVideo = elemento.medio.tipo === 'video';
  const nodo = document.createElement(esVideo ? 'video' : 'img');
  const url = URL.createObjectURL(archivo);
  nodo.className = 'capa';
  nodo.medioId = elemento.medioId;
  nodo.retirar = () => {
    if (esVideo) soltarVideo(nodo);
    else nodo.remove();
    URL.revokeObjectURL(url);
  };
  if (esVideo) vigilar(false); // Puede que el equipo no aguante dos videos a la vez.
  document.body.prepend(nodo);
  try {
    if (esVideo) {
      await cargarVideo(nodo, archivo, url);
    } else {
      nodo.src = url;
      await nodo.decode();
    }
    return nodo;
  } catch (error) {
    console.warn(`No se pudo reproducir "${elemento.medio.nombre}"`, error);
    ultimoFallo = error?.message || `error ${error?.code}`;
    nodo.retirar();
    return null;
  }
}

// Deja puesta la última imagen del video mientras abre el siguiente, para que no se vea la pantalla en negro.
function congelar(video) {
  const foto = document.createElement('canvas');
  foto.className = 'capa visible';
  foto.style.zIndex = video.style.zIndex;
  foto.width = video.videoWidth;
  foto.height = video.videoHeight;
  foto.getContext('2d').drawImage(video, 0, 0);
  foto.retirar = () => foto.remove();
  video.after(foto);
  video.retirar();
  return foto;
}

// Cómo le ha ido a este televisor con los videos desde que se abrió la página. Va en la señal.
const conteo = { completos: 0, trabados: 0, cuadros: 0, perdidos: 0, demora: 0, oculta: 0 };

// Termina cuando acaba el video o el tiempo de la imagen, o antes si cambia la programación.
function esperarFinal(nodo, elemento) {
  return new Promise((listo) => {
    let reloj;
    const fin = () => { clearTimeout(reloj); listo(); };
    cortar = fin;
    if (elemento.medio.tipo === 'video') {
      const { totalVideoFrames: antes = 0, droppedVideoFrames: perdidosAntes = 0 } = nodo.getVideoPlaybackQuality?.() ?? {};
      const trabado = (motivo) => { conteo.trabados++; ultimoFallo = motivo; fin(); };
      nodo.onended = () => {
        const { totalVideoFrames = 0, droppedVideoFrames = 0 } = nodo.getVideoPlaybackQuality?.() ?? {};
        conteo.completos++;
        conteo.cuadros += totalVideoFrames - antes;
        conteo.perdidos += droppedVideoFrames - perdidosAntes;
        fin();
      };
      nodo.onerror = () => trabado(nodo.error?.message || `error ${nodo.error?.code}`);
      // Por si el video se traba: seguimos aunque no avise que terminó.
      reloj = setTimeout(() => trabado(`se detuvo en el segundo ${Math.round(nodo.currentTime)}`), ((nodo.duration || 30) + 5) * 1000);
      nodo.play().catch((error) => setTimeout(() => trabado(error.message), 1000)); // La pausa evita pasar de video en video sin parar.
    } else {
      reloj = setTimeout(fin, (elemento.segundos || SEGUNDOS_IMAGEN) * 1000);
    }
  });
}

function anotarLista(listaId) {
  if (listaId === mostrando) return;
  mostrando = listaId;
  avisarSenal();
}

function mensajeSinContenido() {
  const pantalla = estado.pantallas.find((p) => p.id === pantallaId);
  if (!pantalla) mensaje('Buscando el contenido…', 'Si no aparece nada, revisa este televisor en la página de control.');
  else if (faltan) mensaje(pantalla.nombre, `Descargando su contenido. ${faltan === 1 ? 'Falta 1 archivo' : `Faltan ${faltan} archivos`}.`);
  else mensaje(pantalla.nombre, 'Encendido y esperando contenido. Agrega una lista desde la página de control.');
}

let reproduciendo = false;
async function reproducir() {
  if (reproduciendo) return;
  reproduciendo = true;
  let indice = 0;
  let fallos = 0;
  let capa = 0;
  let visible = null;
  let siguiente = null; // { medioId, nodo: Promise }
  let termino = 0; // Momento en que acabó lo anterior.

  const descartarSiguiente = () => {
    siguiente?.nodo.then((n) => n?.retirar());
    siguiente = null;
  };

  while (true) {
    const listo = estadoListo();
    const listaId = listaQueToca(listo);
    if (!listaId) {
      descartarSiguiente();
      visible?.retirar();
      visible = null;
      vigilar(true); // Así la pantalla sigue encendida cuando llegue el contenido.
      anotarLista(null);
      mensajeSinContenido();
      await Promise.race([pausa(5000), new Promise((fin) => { cortar = fin; })]);
      continue;
    }

    if (listaId !== mostrando) indice = 0;
    const elementos = elementosDe(listo, listaId);
    const elemento = elementos[indice % elementos.length];
    if (siguiente && siguiente.medioId !== elemento.medioId) descartarSiguiente();
    const esVideo = elemento.medio.tipo === 'video';
    const trasVideo = esVideo && visible?.tagName === 'VIDEO';
    let nodo = null;
    if (siguiente) nodo = await siguiente.nodo;
    else if (!(unSoloVideo && trasVideo)) nodo = await preparar(elemento);
    siguiente = null;

    if (!nodo && trasVideo) {
      if (unSoloVideo && visible.medioId === elemento.medioId && !visible.error) {
        visible.currentTime = 0; // Es el mismo video: vuelve a empezar sin abrirlo otra vez.
        nodo = visible;
      } else {
        visible = congelar(visible);
        nodo = await preparar(elemento);
        if (nodo) unSoloVideo = true; // Solo abrió al quitar el otro: este equipo tampoco puede con dos.
      }
    }

    if (!nodo) {
      indice++;
      if (++fallos >= elementos.length) {
        visible?.retirar();
        visible = null;
        mensaje('No se pudo reproducir', `Ningún archivo de esta lista funciona en este televisor. Expórtalos como MP4 (H.264) o JPG. Detalle: ${ultimoFallo}, ${navigator.userAgent.match(/Chrome\/\d+/)?.[0] ?? 'otro navegador'}.`);
        await pausa(5000);
        fallos = 0;
      }
      continue;
    }

    fallos = 0;
    anotarLista(listaId);
    const anterior = visible === nodo ? null : visible;
    visible = nodo;
    const final = esperarFinal(nodo, elemento);
    // Aparece encima del anterior, que se retira cuando ya no se ve: así no hay parpadeo.
    nodo.style.zIndex = ++capa;
    nodo.classList.add('visible');
    $('mensaje').hidden = true;
    if (termino) conteo.demora = Math.max(conteo.demora, Date.now() - termino);
    const retirado = (anterior ? pausa(500).then(anterior.retirar) : Promise.resolve()).then(() => { if (!esVideo) vigilar(true); });

    // Un video no se adelanta si hay que quitar antes otro. Mientras abre, se sigue viendo la imagen anterior.
    const proximo = elementos[(indice + 1) % elementos.length];
    const esperaTurno = proximo.medio.tipo === 'video' && (unSoloVideo || !esVideo);
    if (!esperaTurno) siguiente = { medioId: proximo.medioId, nodo: retirado.then(() => preparar(proximo)) };
    await Promise.all([final, retirado]);
    termino = Date.now();
    indice++;
  }
}

// Cambia de lista en el momento si ya no toca la que se está viendo. También detecta los cambios de hora y de día.
function actualizar() {
  if (listaQueToca(estadoListo()) !== mostrando) cortar();
}

/* ---------- Descarga ---------- */

// Archivos que este televisor puede necesitar, empezando por los que tocan ahora.
function necesarios() {
  const pantalla = estado.pantallas.find((p) => p.id === pantallaId);
  if (!pantalla) return [];
  const listas = [
    listaVigente(estado, pantallaId)?.listaId,
    pantalla.ahora?.listaId,
    pantalla.listaBase,
    ...[...estado.libres, ...estado.franjas].filter((r) => r.pantallas.includes(pantallaId)).map((r) => r.listaId),
  ];
  const medios = listas.flatMap((id) => elementosDe(estado, id)).map((e) => e.medio);
  return [...new Set(medios)].filter((m) => !guardados.has(m.id));
}

async function descargar(medio) {
  const numeros = Array.from({ length: medio.trozos }, (_, n) => n);
  const clave = (n) => `${medio.id}/${n}`;
  const yaEstan = new Set(await clavesLocales('trozos')); // Si se cortó antes, sigue donde quedó.
  const cola = numeros.filter((n) => !yaEstan.has(clave(n)));
  const bajar = async () => {
    while (cola.length) {
      const n = cola.shift();
      const copia = await nube.getDocFromServer(nube.doc(db, 'cuentas', cuenta, 'archivos', medio.id, 'trozos', String(n)));
      if (!copia.exists()) throw new Error(`Falta un trozo de "${medio.nombre}"`);
      await guardarLocal('trozos', clave(n), copia.get('datos').toUint8Array());
    }
  };
  await Promise.all([bajar(), bajar(), bajar()]);

  const archivo = new Blob(await Promise.all(numeros.map((n) => leerLocal('trozos', clave(n)))), { type: medio.mime });
  const completo = archivo.size === medio.peso;
  if (completo) await guardarLocal('archivos', medio.id, archivo);
  await borrarLocal('trozos', trozosDe(medio.id));
  if (!completo) throw new Error(`"${medio.nombre}" llegó incompleto`);
  guardados.add(medio.id);
}

// Libera el espacio de lo que se borró en la página de control.
async function limpiar() {
  const vigentes = new Set(estado.medios.map((m) => m.id));
  for (const id of guardados) {
    if (vigentes.has(id)) continue;
    guardados.delete(id);
    await borrarLocal('archivos', id);
  }
  const aMedias = new Set((await clavesLocales('trozos')).map((clave) => clave.split('/')[0]));
  for (const id of aMedias) if (!vigentes.has(id)) await borrarLocal('trozos', trozosDe(id));
}

function anotarFaltan(cantidad) {
  if (cantidad === faltan) return;
  faltan = cantidad;
  avisarSenal();
}

let sincronizando = false;
let otraVez = false;
let reintento;
async function sincronizar() {
  if (!cuenta) return;
  if (sincronizando) { otraVez = true; return; }
  sincronizando = true;
  clearTimeout(reintento);
  const fallidos = new Set();
  try {
    do {
      otraVez = false;
      // La lista se recalcula en cada vuelta: pudo cambiar durante la descarga anterior.
      while (true) {
        const pendientes = necesarios();
        anotarFaltan(pendientes.length);
        const medio = pendientes.find((m) => !fallidos.has(m.id));
        if (!medio) break;
        try {
          await descargar(medio);
        } catch (error) {
          console.warn(`No se pudo descargar "${medio.nombre}"`, error);
          fallidos.add(medio.id);
        }
        actualizar();
      }
      await limpiar();
    } while (otraVez);
  } finally {
    sincronizando = false;
    if (faltan) reintento = setTimeout(sincronizar, MINUTO / 2);
  }
}

/* ---------- Conexión ---------- */

async function conectar() {
  nube = await import('./nube.js');
  const sesion = nube.conectar(PREVIA ? undefined : 'tv');
  db = sesion.db;
  await sesion.auth.authStateReady();
  if (!sesion.auth.currentUser && !PREVIA) await nube.signInAnonymously(sesion.auth);
  uid = sesion.auth.currentUser?.uid;
}

// Datos para saber a distancia qué le pasa a un televisor.
function detalleTecnico() {
  const { completos, trabados, cuadros, perdidos, demora, oculta } = conteo;
  return [
    navigator.userAgent.match(/Web0S|Tizen|Android [\d.]+/)?.[0], navigator.userAgent.match(/Chrome\/\d+/)?.[0], `${innerWidth}x${innerHeight}`,
    document.fullscreenElement ? 'pantalla completa' : 'con barra del navegador',
    `videos completos ${completos}, trabados ${trabados}, cuadros perdidos ${perdidos} de ${cuadros}, mayor demora ${demora} ms`,
    vigia.isConnected ? `video negro en el segundo ${Math.round(vigia.currentTime)}${vigia.paused ? ' (detenido)' : ''}` : '',
    videoComoTexto && 'videos como texto', oculta && `página oculta ${oculta} veces`, ultimoFallo && `último fallo: ${ultimoFallo}`,
  ].filter(Boolean).join('; ').slice(0, 500);
}

let ultimaSenal = '';
let enviando = false;
/** Le cuenta a la página de control que está encendido, qué lista muestra y cuánto le falta descargar. */
async function avisarSenal(forzar = false) {
  const senal = JSON.stringify([mostrando, faltan]);
  if (PREVIA || !cuenta || enviando || (!forzar && senal === ultimaSenal)) return;
  enviando = true; // Sin internet el envío queda en espera: así no se acumulan.
  await nube.updateDoc(nube.doc(db, 'cuentas', cuenta, 'televisores', uid), { visto: nube.serverTimestamp(), listaId: mostrando, faltan, detalle: detalleTecnico() })
    .then(() => { ultimaSenal = senal; }, (error) => console.warn('No se pudo enviar la señal', error));
  enviando = false;
  if (ultimaSenal === senal) avisarSenal(); // Por si algo cambió mientras se enviaba.
}

function recibir(datos) {
  estado = { ...VACIO, ...datos, fechaSimulada: PREVIA ? parametros.get('dia') : null };
  if (!PREVIA) recordar();
  sincronizar();
  actualizar();
  reproducir();
}

const recordar = () => guardarLocal('ajustes', 'vinculo', { cuenta, pantallaId, estado }).catch(() => {});

function escucharCuenta() {
  nube.onSnapshot(nube.doc(db, 'cuentas', cuenta), (copia) => {
    if (copia.exists()) recibir(copia.data());
    else mensajeSinContenido();
  }, volverAIntentar);
}

function seguirCuenta(id) {
  cuenta = id;
  const ficha = nube.doc(db, 'cuentas', cuenta, 'televisores', uid);
  nube.onSnapshot(ficha, async (copia) => {
    if (copia.metadata.fromCache || copia.metadata.hasPendingWrites) return;
    if (!copia.exists()) {
      if ((await nube.getDocFromServer(ficha)).exists()) return;
      // Lo desvincularon: se borra todo y vuelve a mostrar un código.
      await Promise.all(['ajustes', 'archivos', 'trozos'].map((almacen) => borrarLocal(almacen, IDBKeyRange.lowerBound(''))));
      location.reload();
      return;
    }
    if (copia.get('pantallaId') === pantallaId) return;
    pantallaId = copia.get('pantallaId');
    recordar();
    sincronizar();
    actualizar();
  }, volverAIntentar);
  escucharCuenta();
  avisarSenal(true);
  setInterval(() => avisarSenal(true), CADA_SENAL);
}

async function pedirCodigo() {
  const codigo = [...crypto.getRandomValues(new Uint8Array(6))].map((n) => LETRAS[n % LETRAS.length]).join('');
  const aviso = nube.doc(db, 'codigos', codigo);
  await nube.setDoc(aviso, { tv: uid, creado: nube.serverTimestamp() });
  mensaje('Vincula este televisor', 'En la página de control pulsa “Vincular televisor” y escribe este código.', `${codigo.slice(0, 3)} ${codigo.slice(3)}`);
  let renovar;
  const dejarDeEscuchar = nube.onSnapshot(aviso, (copia) => {
    if (!copia.get('cuenta')) return;
    dejarDeEscuchar();
    clearTimeout(renovar);
    mensaje('Televisor vinculado', 'Buscando su contenido…');
    seguirCuenta(copia.get('cuenta'));
    nube.deleteDoc(aviso).catch(() => {});
  }, volverAIntentar);
  // El código vence a los 15 minutos; se cambia un poco antes.
  renovar = setTimeout(() => {
    dejarDeEscuchar();
    nube.deleteDoc(aviso).catch(() => {});
    pedirCodigo().catch(volverAIntentar);
  }, 14 * MINUTO);
}

let recarga;
function volverAIntentar(error) {
  console.warn('Sin conexión con Firebase', error);
  if (!reproduciendo) mensaje('Sin conexión', 'Revisa el internet del televisor. Se vuelve a intentar solo.');
  // Si ya hay algo en pantalla no hay prisa: se sigue viendo lo guardado.
  recarga ??= setTimeout(() => location.reload(), reproduciendo ? 5 * MINUTO : 15000);
}

async function empezar() {
  if (PREVIA) {
    await conectar();
    if (!uid) return mensaje('Entra primero en la página de control', 'La vista previa usa tu misma cuenta. Después vuelve a abrirla.');
    cuenta = uid;
    return escucharCuenta();
  }
  const vinculo = await leerLocal('ajustes', 'vinculo');
  if (vinculo) {
    ({ pantallaId, estado } = vinculo);
    reproducir(); // Arranca con lo guardado, sin esperar al internet.
  }
  await conectar();
  if (vinculo) seguirCuenta(vinculo.cuenta);
  else await pedirCodigo();
}

setInterval(actualizar, 5000);
addEventListener('online', () => sincronizar());

const pantallaCompleta = () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
};
addEventListener('click', pantallaCompleta);
addEventListener('keydown', (evento) => { if (evento.key === 'Enter') pantallaCompleta(); }); // Botón OK del control remoto.

const despierta = () => navigator.wakeLock?.request('screen').catch(() => {});
despierta();
document.addEventListener('visibilitychange', () => { if (document.hidden) conteo.oculta++; else despierta(); });

navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js').catch((error) => console.warn('No se podrá abrir sin internet', error));
empezar().catch(volverAIntentar);

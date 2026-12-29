// Lo que corre en cada televisor: baja su contenido, lo guarda y lo reproduce en bucle, con o sin internet.
// La primera vez muestra un código para vincularlo. Con ?tv=ID es la vista previa que abre la página de control.
import { leerLocal, clavesLocales, guardarLocal, borrarLocal, trozosDe } from './local.js';
import { listaVigente, elementosDe } from './programacion.js';

const SEGUNDOS_IMAGEN = 10;
const MINUTO = 60000;
const ESPERA_VIDEO = 15000;
const SIN_AVANZAR = 8000; // Un video quieto más de esto se da por trabado.
const DESCANSO = 30 * MINUTO; // Lo que tarda en volver a intentar un archivo que no abrió.
const FOTO_PESADA = 2e6; // Las fotos más livianas que esto no se miden: abren en cualquier televisor.
const FOTO_GIGANTE = 16e6; // Puntos. Abierta, una foto así ocupa 64 MB.
const LIVIANO = 1e6; // Hasta este peso, un video escrito como texto se repite bien en un LG. Uno de 7 MB se quedó en el último cuadro.
const ADELANTO = 20; // Segundos de video que se entregan por adelantado.
const MEDIABUNNY = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.8/dist/bundles/mediabunny.min.mjs'; // La misma versión que convertir.js y sw.js.
const CADA_SENAL = 5 * MINUTO; // Más seguido gastaría el cupo gratis de escrituras de Firestore.
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Sin I, O, 0 ni 1, que se confunden.
const VACIO = { pantallas: [], medios: [], listas: [], libres: [], franjas: [] };

const parametros = new URLSearchParams(location.search);
const PREVIA = parametros.has('tv');
const $ = (id) => document.getElementById(id);
const pausa = (ms) => new Promise((listo) => setTimeout(listo, ms));
const cuando = (origen, evento) => new Promise((listo) => origen.addEventListener(evento, listo, { once: true }));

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

// La letra de la marca se pide aparte: con internet lento o sin él, el televisor arranca igual con la suya. sw.js la guarda.
document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', crossOrigin: 'anonymous', href: 'https://fonts.googleapis.com/css2?family=Manrope:wght@400..800&display=swap' }));

// espera: el logo se dibuja y se borra porque algo está cargando. Repetir el mismo mensaje no reinicia las animaciones.
function mensaje(titulo, detalle, { codigo = '', qr = '', espera = false } = {}) {
  const cuadro = $('mensaje');
  $('titulo').textContent = titulo;
  $('detalle').textContent = detalle;
  if ($('codigo').dataset.codigo !== codigo) {
    $('codigo').dataset.codigo = codigo;
    $('codigo').setAttribute('aria-label', codigo);
    $('codigo').replaceChildren(...[...codigo].map((letra, i) => {
      if (letra === ' ') return document.createElement('i');
      const casilla = document.createElement('b');
      casilla.dataset.letra = letra;
      casilla.style.setProperty('--i', i);
      return casilla;
    }));
  }
  $('qr').toggleAttribute('hidden', !qr);
  $('qr').firstElementChild.setAttribute('d', qr);
  cuadro.classList.toggle('con-codigo', Boolean(codigo));
  cuadro.classList.toggle('espera', espera);
  cuadro.classList.remove('sale');
  cuadro.hidden = false;
}

// Se desvanece sobre lo primero que se reproduce.
function quitarMensaje() {
  const cuadro = $('mensaje');
  if (cuadro.hidden || cuadro.classList.contains('sale')) return;
  cuadro.classList.add('sale');
  setTimeout(() => { if (cuadro.classList.contains('sale')) cuadro.hidden = true; }, 650); // Si entretanto salió otro mensaje, se queda.
}

/* ---------- Reproducción ---------- */

// El sonido se enciende por televisor en la página de control. Sin eso, todo va callado.
const conSonido = () => Boolean(estado.pantallas.find((p) => p.id === pantallaId)?.sonido);
let sonidoBloqueado = false; // Este navegador no deja sonar hasta que alguien pulse OK o toque la pantalla.

async function reproducirVideo(nodo) {
  nodo.muted = !conSonido() || sonidoBloqueado;
  try {
    await nodo.play();
  } catch (error) {
    if (nodo.muted || error.name !== 'NotAllowedError') throw error;
    sonidoBloqueado = true;
    nodo.muted = true;
    avisarSenal();
    await nodo.play();
  }
}

// Con el primer OK, toque o clic el navegador ya deja sonar.
function desbloquearSonido() {
  if (!sonidoBloqueado) return;
  sonidoBloqueado = false;
  ajustarSonido();
  avisarSenal();
}

// Aplica al video que se está viendo lo que se cambió en la página de control. Si se cargó sin su sonido, suena desde la próxima vuelta.
function ajustarSonido() {
  const video = document.querySelector('video.capa.visible');
  if (video && !video.ended) reproducirVideo(video).catch(() => {}); // Un navegador que no deja sonar lo pausa: hay que volver a arrancarlo.
}

// El estado contando solo los archivos que ya están en este equipo: así nunca se queda en negro esperando una descarga.
const estadoListo = () => ({ ...estado, medios: estado.medios.filter((m) => guardados.has(m.id)) });

// Archivos que este equipo no pudo abrir y hasta cuándo se saltan, para no dejar la pantalla en negro en cada vuelta.
const malos = new Map();
const sirve = (elemento) => !(malos.get(elemento.medioId) > Date.now());
const noAbren = () => estado.medios.filter((m) => malos.get(m.id) > Date.now()).map((m) => m.id);

// Mientras baja lo nuevo, o si nada de lo nuevo abre, sigue con la lista anterior: así nunca hay una pantalla sin nada en el local.
function listaQueToca(listo) {
  const vigente = listaVigente(listo, pantallaId)?.listaId ?? null;
  const sePuedeVer = (id) => elementosDe(listo, id).some(sirve);
  if (vigente && sePuedeVer(vigente)) return vigente;
  if ((vigente || necesarios().length) && sePuedeVer(mostrando)) return mostrando;
  return vigente;
}

// Los televisores LG (Web0S) y Samsung (Tizen) solo reproducen un video a la vez: ahí el siguiente se abre cuando termina el anterior.
let unSoloVideo = /Web0S|Tizen/i.test(navigator.userAgent);
let directo = !/Web0S/i.test(navigator.userAgent); // Los LG no abren un video guardado si se les da su dirección: hay que entregarlo por partes o como texto.
let textoPrimero = false; // Este equipo ya falló al recibir un video por partes.
let seRepite = true; // Hay LG que no vuelven al principio de un video que ya terminó: ahí se abre otra vez.
let formaUsada = '';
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

// Todo el archivo de una vez, escrito como texto. Un LG con webOS 25 abrió así uno de 7 MB, pero ninguno de 10 MB o más.
async function comoTexto(nodo, archivo) {
  const texto = await new Promise((listo, fallo) => {
    const lector = new FileReader();
    lector.onload = () => listo(lector.result);
    lector.onerror = () => fallo(lector.error);
    lector.readAsDataURL(archivo);
  });
  await abrirVideo(nodo, texto);
}

// El video se entrega de a pocos, como hacen las apps de películas: el peso no importa y ocupa poca memoria.
async function porPartes(nodo, archivo) {
  if (!window.MediaSource) throw new Error('no recibe videos por partes');
  const { Input, Output, Conversion, BlobSource, StreamTarget, Mp4OutputFormat, ALL_FORMATS } = await import(MEDIABUNNY);
  const entrada = new Input({ source: new BlobSource(archivo), formats: ALL_FORMATS });
  const pista = await entrada.getPrimaryVideoTrack();
  const imagen = await pista.getCodecParameterString();
  // El sonido solo se entrega si hace falta y el equipo lo recibe: si no, el video sale igual, callado.
  const audio = nodo.suena && await (await entrada.getPrimaryAudioTrack())?.getCodecParameterString();
  const completo = audio && `video/mp4; codecs="${imagen}, ${audio}"`;
  const suena = Boolean(completo) && MediaSource.isTypeSupported(completo);
  const tipo = suena ? completo : `video/mp4; codecs="${imagen}"`;
  if (!MediaSource.isTypeSupported(tipo)) throw new Error(`no recibe ${tipo}`);

  const fuente = new MediaSource();
  const url = URL.createObjectURL(fuente);
  const abierto = abrirVideo(nodo, url);
  await Promise.race([cuando(fuente, 'sourceopen'), abierto]);
  URL.revokeObjectURL(url);
  const receptor = fuente.addSourceBuffer(tipo);
  fuente.duration = await pista.computeDuration();

  const hace = async (accion) => {
    if (!nodo.isConnected || fuente.readyState === 'closed') throw new Error('el video ya no hacía falta');
    accion();
    if (receptor.updating) await cuando(receptor, 'updateend');
  };
  const recibido = () => (receptor.buffered.length ? receptor.buffered.end(receptor.buffered.length - 1) : 0);
  const entregar = async ({ data }) => {
    while (nodo.isConnected && recibido() - nodo.currentTime > ADELANTO) await pausa(500);
    while (true) {
      try {
        return await hace(() => receptor.appendBuffer(data));
      } catch (error) {
        if (error.name !== 'QuotaExceededError') throw error;
        nodo.recortado = true; // Se llenó la memoria del equipo: se suelta lo que ya se vio.
        if (nodo.currentTime > 2) await hace(() => receptor.remove(0, nodo.currentTime - 1));
        await pausa(500);
      }
    }
  };
  const entregarTodo = async () => {
    const conversion = await Conversion.init({
      input: entrada,
      output: new Output({ format: new Mp4OutputFormat({ fastStart: 'fragmented' }), target: new StreamTarget(new WritableStream({ write: entregar })) }),
      tracks: 'primary',
      audio: { discard: !suena },
    });
    await conversion.execute();
    fuente.endOfStream();
  };
  entregarTodo().catch((error) => {
    if (!nodo.isConnected) return;
    console.warn('Se cortó la entrega del video', error);
    if (fuente.readyState === 'open') fuente.endOfStream('decode'); // Avisa como error del video, y se pasa al siguiente.
  }).finally(() => entrada.dispose());
  await abierto;
}

async function cargarVideo(nodo, archivo, url) {
  nodo.muted = true; // Callado mientras carga; reproducirVideo() decide si suena.
  nodo.suena = nodo !== vigia && conSonido(); // Con qué ajuste se cargó.
  nodo.playsInline = true;
  nodo.preload = 'auto';
  if (directo) {
    try {
      return await abrirVideo(nodo, url);
    } catch (error) {
      if (!(error instanceof MediaError) && !unSoloVideo) throw error; // Un televisor puede quedarse esperando sin dar error: ahí también se prueban las otras formas.
    }
  }
  const formas = archivo.size <= LIVIANO || textoPrimero ? [comoTexto, porPartes] : [porPartes, comoTexto];
  let fallo;
  for (const forma of formas) {
    if (!nodo.isConnected) break;
    try {
      await forma(nodo, archivo);
      directo = false;
      if (fallo && forma === comoTexto) textoPrimero = true;
      formaUsada = forma === porPartes ? 'por partes' : 'como texto';
      return;
    } catch (error) {
      console.warn('No abrió', forma.name, error);
      fallo = error;
    }
  }
  throw fallo ?? new Error('el video ya no hacía falta');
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

// Una foto de 200 megapíxeles no cabe en la memoria de un televisor, y al intentarlo se queda quieto. Se achica una sola vez y se guarda así.
async function aligerarFoto(medioId, archivo) {
  const { medirFoto, achicarFoto } = await import('./fotos.js');
  const medidas = await medirFoto(archivo);
  if (medidas.ancho * medidas.alto <= FOTO_GIGANTE) return archivo;
  const liviana = await achicarFoto(archivo, medidas);
  await guardarLocal('archivos', medioId, liviana).catch((error) => console.warn('No se pudo guardar la foto achicada', error));
  return liviana;
}

// Deja un elemento cargado y oculto, listo para salir sin cortes. Devuelve null si no se puede reproducir.
async function preparar(elemento) {
  let archivo = await leerLocal('archivos', elemento.medioId);
  if (!archivo) {
    guardados.delete(elemento.medioId); // El equipo lo borró por falta de espacio: se vuelve a bajar.
    sincronizar();
    return null;
  }
  const esVideo = elemento.medio.tipo === 'video';
  if (!esVideo && archivo.size > FOTO_PESADA) {
    try {
      archivo = await aligerarFoto(elemento.medioId, archivo);
    } catch (error) {
      console.warn(`No se pudo achicar "${elemento.medio.nombre}"`, error);
      ultimoFallo = error?.message || error?.name;
      return null;
    }
  }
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
      await Promise.race([nodo.decode(), pausa(ESPERA_VIDEO).then(() => { if (!nodo.complete) throw new Error('la imagen no abrió a tiempo'); })]);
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
    const fin = () => { clearInterval(reloj); clearTimeout(reloj); listo(); };
    cortar = fin;
    if (elemento.medio.tipo === 'video') {
      const { totalVideoFrames: antes = 0, droppedVideoFrames: perdidosAntes = 0 } = nodo.getVideoPlaybackQuality?.() ?? {};
      const trabado = (motivo) => { conteo.trabados++; ultimoFallo = motivo; fin(); };
      const completo = () => {
        const { totalVideoFrames = 0, droppedVideoFrames = 0 } = nodo.getVideoPlaybackQuality?.() ?? {};
        conteo.completos++;
        conteo.cuadros += totalVideoFrames - antes;
        conteo.perdidos += droppedVideoFrames - perdidosAntes;
        fin();
      };
      nodo.onended = completo;
      nodo.onerror = () => trabado(nodo.error?.message || `error ${nodo.error?.code}`);
      // Por si el video se traba, o no avisa que terminó: se mira cada segundo si avanza.
      let segundo = nodo.currentTime;
      let desde = Date.now();
      let avanzo = false;
      reloj = setInterval(() => {
        if (document.hidden) desde = Date.now();
        if (nodo.currentTime !== segundo) {
          segundo = nodo.currentTime;
          desde = Date.now();
          avanzo = true;
          return;
        }
        const alFinal = nodo.duration - segundo < 0.6;
        if (Date.now() - desde < (alFinal ? 2000 : SIN_AVANZAR)) return;
        if (!alFinal) return trabado(`se detuvo en el segundo ${Math.round(segundo)}`);
        seRepite = false;
        if (avanzo) completo();
        else fin();
      }, 1000);
      reproducirVideo(nodo).catch((error) => setTimeout(() => trabado(error.message), 1000)); // La pausa evita pasar de video en video sin parar.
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
  if (!pantalla) mensaje('Buscando el contenido…', 'Si no aparece nada, revisa este televisor en la página de control.', { espera: true });
  else if (faltan) mensaje(pantalla.nombre, `Descargando su contenido. ${faltan === 1 ? 'Falta 1 archivo' : `Faltan ${faltan} archivos`}.`, { espera: true });
  else mensaje(pantalla.nombre, 'Encendido y esperando contenido. Agrega una lista desde la página de control.');
}

// Si algo inesperado detiene la reproducción, se vuelve a cargar la página. Lo guardado sale otra vez, aun sin internet.
let limite = Infinity;
setInterval(() => { if (Date.now() > limite) location.reload(); }, 10000);

let reproduciendo = false;
async function reproducir() {
  if (reproduciendo) return;
  reproduciendo = true;
  let indice = 0;
  let capa = 0;
  let visible = null;
  let siguiente = null; // { medioId, nodo: Promise }
  let termino = 0; // Momento en que acabó lo anterior.

  const descartarSiguiente = () => {
    siguiente?.nodo.then((n) => n?.retirar());
    siguiente = null;
  };

  while (true) {
    limite = Date.now() + 5 * MINUTO;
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
    const todos = elementosDe(listo, listaId);
    const elementos = todos.filter(sirve);
    if (!elementos.length) {
      descartarSiguiente();
      visible?.retirar();
      visible = null;
      mensaje('No se pudo reproducir', `Ningún archivo de esta lista funciona en este televisor. Expórtalos como MP4 (H.264) o JPG. Detalle: ${ultimoFallo}, ${navigator.userAgent.match(/Chrome\/\d+/)?.[0] ?? 'otro navegador'}.`);
      await pausa(5000);
      for (const e of todos) malos.delete(e.medioId); // No hay nada más que mostrar: se intenta otra vez.
      continue;
    }

    const elemento = elementos[indice % elementos.length];
    if (siguiente && siguiente.medioId !== elemento.medioId) descartarSiguiente();
    const esVideo = elemento.medio.tipo === 'video';
    const trasVideo = esVideo && visible?.tagName === 'VIDEO';
    let nodo = null;
    if (siguiente) nodo = await siguiente.nodo;
    else if (!(unSoloVideo && trasVideo)) nodo = await preparar(elemento);
    siguiente = null;

    if (!nodo && trasVideo) {
      if (unSoloVideo && seRepite && visible.medioId === elemento.medioId && !visible.error && !visible.recortado && visible.suena === conSonido()) {
        visible.currentTime = 0; // Es el mismo video: vuelve a empezar sin abrirlo otra vez.
        nodo = visible;
      } else {
        visible = congelar(visible);
        const abriendo = preparar(elemento);
        // Si se demora, sale una imagen de la lista: en los LG la foto del último cuadro queda negra.
        const imagen = elementos.find((e) => e.medio.tipo === 'imagen'); // Solo de las que abren: insistir con una mala deja quieto al televisor.
        if (imagen && await Promise.race([abriendo.then(() => false), pausa(1500).then(() => true)])) {
          const relleno = await preparar(imagen);
          if (relleno) {
            relleno.style.zIndex = ++capa;
            relleno.classList.add('visible');
            visible.retirar();
            visible = relleno;
          }
        }
        nodo = await abriendo;
        if (nodo) unSoloVideo = true; // Solo abrió al quitar el otro: este equipo tampoco puede con dos.
      }
    }

    if (!nodo) {
      malos.set(elemento.medioId, Date.now() + DESCANSO); // Sale de la vuelta por un rato y se avisa a la página de control.
      avisarSenal();
      continue;
    }

    malos.delete(elemento.medioId);
    anotarLista(listaId);
    const anterior = visible === nodo ? null : visible;
    if (anterior?.tagName === 'VIDEO') anterior.muted = true; // Si se cortó a la mitad, que no suene encima del nuevo.
    visible = nodo;
    limite = Date.now() + (esVideo ? (nodo.duration || 60) * 2 : elemento.segundos || SEGUNDOS_IMAGEN) * 1000 + 5 * MINUTO;
    const final = esperarFinal(nodo, elemento);
    // Aparece encima del anterior, que se retira cuando ya no se ve: así no hay parpadeo.
    nodo.style.zIndex = ++capa;
    nodo.classList.add('visible');
    quitarMensaje();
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
function propios() {
  const pantalla = estado.pantallas.find((p) => p.id === pantallaId);
  if (!pantalla) return [];
  const listas = [
    listaVigente(estado, pantallaId)?.listaId,
    pantalla.ahora?.listaId,
    pantalla.listaBase,
    ...[...estado.libres, ...estado.franjas].filter((r) => r.pantallas.includes(pantallaId)).map((r) => r.listaId),
  ];
  const medios = listas.flatMap((id) => elementosDe(estado, id)).map((e) => e.medio);
  return [...new Set(medios)];
}

const necesarios = () => propios().filter((m) => !guardados.has(m.id));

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
  malos.delete(medio.id);
}

// Si el equipo se llenó, borra lo que ninguna lista de este televisor usa. Devuelve si sirvió de algo.
async function hacerEspacio() {
  const usados = new Set(propios().map((m) => m.id));
  const sobran = [...guardados].filter((id) => !usados.has(id));
  for (const id of sobran) {
    guardados.delete(id);
    await borrarLocal('archivos', id);
  }
  return sobran.length > 0;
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

let sinBajar = ''; // Lo último que no se pudo descargar y por qué.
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
          sinBajar = '';
        } catch (error) {
          console.warn(`No se pudo descargar "${medio.nombre}"`, error);
          const lleno = error?.name === 'QuotaExceededError';
          if (lleno) await borrarLocal('trozos', trozosDe(medio.id)); // A medias solo ocupa lugar.
          if (lleno && await hacerEspacio()) continue;
          fallidos.add(medio.id);
          sinBajar = `${medio.nombre}: ${lleno ? 'no queda espacio en el televisor' : error?.message || error?.name}`;
          avisarSenal();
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

// Datos para saber a distancia qué le pasa a un televisor. La página de control lee de aquí “no abren”.
async function detalleTecnico() {
  const { usage, quota } = await navigator.storage?.estimate?.().catch(() => null) ?? {};
  const enMB = (bytes) => Math.round(bytes / 1048576);
  const { completos, trabados, cuadros, perdidos, demora, oculta } = conteo;
  return [
    navigator.userAgent.match(/Web0S|Tizen|Android [\d.]+/)?.[0], navigator.userAgent.match(/Chrome\/\d+/)?.[0], `${innerWidth}x${innerHeight}`,
    document.fullscreenElement ? 'pantalla completa' : 'con barra del navegador',
    `videos completos ${completos}, trabados ${trabados}, cuadros perdidos ${perdidos} de ${cuadros}, mayor demora ${demora} ms`,
    vigia.isConnected ? `video negro en el segundo ${Math.round(vigia.currentTime)}${vigia.paused ? ' (detenido)' : ''}` : '',
    noAbren().length && `no abren: ${noAbren().slice(0, 5).join(',')}`, sinBajar && `sin bajar ${sinBajar.slice(0, 90)}`,
    quota && `espacio ${enMB(usage)} de ${enMB(quota)} MB`, formaUsada && `videos ${formaUsada}`, conSonido() && (sonidoBloqueado ? 'sonido bloqueado' : 'con sonido'), oculta && `página oculta ${oculta} veces`, ultimoFallo && `último fallo: ${ultimoFallo}`,
  ].filter(Boolean).join('; ').slice(0, 500);
}

let ultimaSenal = '';
let enviando = false;
/** Le cuenta a la página de control que está encendido, qué lista muestra y cuánto le falta descargar. */
async function avisarSenal(forzar = false) {
  const senal = JSON.stringify([mostrando, faltan, noAbren(), sinBajar, conSonido() && sonidoBloqueado]);
  if (PREVIA || !cuenta || enviando || (!forzar && senal === ultimaSenal)) return;
  enviando = true; // Sin internet el envío queda en espera: así no se acumulan.
  await nube.updateDoc(nube.doc(db, 'cuentas', cuenta, 'televisores', uid), { visto: nube.serverTimestamp(), listaId: mostrando, faltan, detalle: await detalleTecnico() })
    .then(() => { ultimaSenal = senal; }, (error) => console.warn('No se pudo enviar la señal', error));
  enviando = false;
  if (ultimaSenal === senal) avisarSenal(); // Por si algo cambió mientras se enviaba.
}

function recibir(datos) {
  estado = { ...VACIO, ...datos, fechaSimulada: PREVIA ? parametros.get('dia') : null };
  if (!PREVIA) recordar();
  sincronizar();
  actualizar();
  ajustarSonido();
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
  anotarVinculo('si');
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

// Lo leen receptor.js y la app de Google TV cuando la página de control pregunta por Google Cast.
const anotarVinculo = (vinculo) => { document.documentElement.dataset.vinculo = vinculo; };

// La dirección que abre la página de control con el código ya escrito. Sin el dibujo queda el código, así que un fallo aquí no importa.
const dibujarQR = (codigo) => import('./qr.js').then(({ codigoQR }) => codigoQR(new URL(`./#tv=${codigo}`, location).href)).catch(() => '');

async function pedirCodigo() {
  const codigo = [...crypto.getRandomValues(new Uint8Array(6))].map((n) => LETRAS[n % LETRAS.length]).join('');
  const aviso = nube.doc(db, 'codigos', codigo);
  await nube.setDoc(aviso, { tv: uid, creado: nube.serverTimestamp() });
  const qr = await dibujarQR(codigo);
  mensaje('Vincula este televisor', qr ? 'Escanea el QR con la cámara del celular, o escribe el código en la página de control.' : 'En la página de control pulsa “Vincular televisor” y escribe este código.', { codigo: `${codigo.slice(0, 3)} ${codigo.slice(3)}`, qr });
  anotarVinculo(codigo);
  let renovar;
  const dejarDeEscuchar = nube.onSnapshot(aviso, (copia) => {
    if (!copia.get('cuenta')) return;
    dejarDeEscuchar();
    clearTimeout(renovar);
    mensaje('Televisor vinculado', 'Buscando su contenido…', { espera: true });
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
  if (parametros.has('cast')) import('./receptor.js').catch((error) => console.warn('Sin Google Cast', error));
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
addEventListener('click', () => { pantallaCompleta(); desbloquearSonido(); });
addEventListener('keydown', (evento) => { if (evento.key === 'Enter') { pantallaCompleta(); desbloquearSonido(); } }); // Botón OK del control remoto.

// En un computador, la flecha del ratón se quita de encima del contenido cuando nadie la mueve.
let reposo;
const guardarFlecha = () => {
  document.documentElement.style.cursor = '';
  clearTimeout(reposo);
  reposo = setTimeout(() => { document.documentElement.style.cursor = 'none'; }, 3000);
};
if (!PREVIA && /Windows NT|Macintosh|X11|CrOS/.test(navigator.userAgent) && !/Web0S|Tizen/i.test(navigator.userAgent)) { guardarFlecha(); addEventListener('mousemove', guardarFlecha); }

const despierta = () => navigator.wakeLock?.request('screen').catch(() => {});
despierta();
document.addEventListener('visibilitychange', () => { if (document.hidden) conteo.oculta++; else despierta(); });

navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js').catch((error) => console.warn('No se podrá abrir sin internet', error));
empezar().catch(volverAIntentar);

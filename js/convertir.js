// Deja los videos y las fotos listos para los televisores: MP4 con H.264, Full HD como máximo y poco peso, y fotos de 4K como máximo.
// Mediabunny (licencia MPL-2.0) pesa unos 200 KB y solo se descarga al subir un video.
import { medirFoto, achicarFoto } from './fotos.js';

const MEDIABUNNY = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.8/dist/bundles/mediabunny.min.mjs';

const LARGO = 1920;
const ANCHO = 1080;
const CUADROS = 30; // Por segundo.
const CALIDAD = 5.5e6; // Bits por segundo de un video Full HD convertido.
const CALIDAD_SONIDO = 160e3;
const PESADO = 8e6; // Con más bits por segundo que esto se achica, aunque el formato ya sirva.

/** El archivo no se puede usar. El mensaje completa la frase que empieza con su nombre. */
export class Rechazo extends Error {}

const FOTO_PESADA = 4e6;

/** Devuelve la foto con un tamaño que los televisores puedan abrir: la misma si ya sirve, o una copia JPG más pequeña. */
export async function prepararImagen(archivo) {
  const medidas = await medirFoto(archivo).catch(() => { throw new Rechazo('no se puede abrir. Expórtala de nuevo como JPG o PNG.'); });
  if (medidas.escala === 1 && archivo.size <= FOTO_PESADA) return archivo;
  const datos = await achicarFoto(archivo, medidas).catch((error) => {
    console.error('No se pudo achicar', error);
    throw new Rechazo('es demasiado grande para achicarla en este equipo. Toma una captura de pantalla de la foto y sube esa.');
  });
  if (medidas.escala === 1 && datos.size >= archivo.size) return archivo;
  return new File([datos], archivo.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
}

const CASI_NO_SE_OYE = 10 ** (-35 / 20); // Fuerza del segundo más fuerte. La música va por -15 dB y una voz cercana por -25.

/** Cómo suena el video ya listo: 'sin' si no trae sonido, 'bajo' si casi no se oye, o null si está bien o no se pudo medir. */
export async function revisarSonido(archivo) {
  let entrada;
  try {
    const { Input, BlobSource, AudioBufferSink, ALL_FORMATS } = await import(MEDIABUNNY);
    entrada = new Input({ source: new BlobSource(archivo), formats: ALL_FORMATS });
    const audio = await entrada.getPrimaryAudioTrack();
    if (!audio) return 'sin';
    if (!(await audio.canDecode())) return null;
    const dura = await audio.computeDuration();
    const sonido = new AudioBufferSink(audio);
    let medido = false;
    for (let parte = 0; parte < 8; parte++) {
      const desde = Math.max(0, dura - 1) * (parte / 7);
      let suma = 0;
      let cuantos = 0;
      for await (const { buffer } of sonido.buffers(desde, desde + 1)) {
        for (const valor of buffer.getChannelData(0)) suma += valor * valor;
        cuantos += buffer.length;
      }
      if (cuantos && Math.sqrt(suma / cuantos) >= CASI_NO_SE_OYE) return null;
      medido ||= cuantos > 0;
    }
    return medido ? 'bajo' : null;
  } catch (error) {
    console.warn('No se pudo medir el sonido', error);
    return null;
  } finally {
    entrada?.dispose();
  }
}

/**
 * Devuelve el video como MP4: el mismo si ya sirve, o uno convertido en este navegador.
 * Avisa el avance (de 0 a 1) solo si hay que convertirlo.
 */
export async function prepararVideo(archivo, pesoMaximo, avance) {
  const { Input, Output, Conversion, BlobSource, BufferTarget, Mp4OutputFormat, Quality, ALL_FORMATS, MP4 } = await import(MEDIABUNNY).catch((error) => {
    console.error('No cargó Mediabunny', error);
    throw new Rechazo('no se pudo revisar. Mira que tengas internet, vuelve a cargar la página e inténtalo otra vez.');
  });
  const comoMp4 = (datos) => new File([datos], archivo.name.replace(/\.[^.]+$/, '') + '.mp4', { type: 'video/mp4' });
  const entrada = new Input({ source: new BlobSource(archivo), formats: ALL_FORMATS });
  try {
    const video = await entrada.canRead() && await entrada.getPrimaryVideoTrack();
    if (!video) throw new Error('sin video');

    const ancho = await video.getDisplayWidth();
    const alto = await video.getDisplayHeight();
    const escala = Math.min(1, LARGO / Math.max(ancho, alto), ANCHO / Math.min(ancho, alto));
    const hdr = await video.hasHighDynamicRange();
    const { averagePacketRate: cuadros, averageBitrate: bits } = await video.computePacketStats();
    // Perfiles de H.264 que abre cualquier televisor: los demás son de más de 8 bits o de edición.
    const compatible = /^avc[13]\.(42|4d|58|64)/i.test(await video.getCodecParameterString() ?? '') && !hdr && escala === 1;
    // El giro se deja hecho en la imagen, por si algún televisor no hace caso de la marca que pone el celular.
    const listo = compatible && bits <= PESADO && cuadros < 62 && await video.getRotation() === 0;
    const esMp4 = await entrada.getFormat() === MP4;
    // Los televisores suenan con AAC, que es lo que graban los celulares. Cualquier otro sonido se pasa a AAC.
    const audio = await entrada.getPrimaryAudioTrack();
    const sonidoListo = !audio || await audio.getCodec() === 'aac';
    if (listo && esMp4 && sonidoListo) return comoMp4(archivo);

    const calidad = CALIDAD * Math.min(1, (ancho * alto * escala ** 2) / (LARGO * ANCHO)) ** 0.75;
    const crear = (convertir) => Conversion.init({
      input: entrada,
      output: new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() }),
      tracks: 'primary',
      tags: {}, // Quita el lugar donde se grabó y los datos del celular.
      audio: { codec: 'aac' },
      video: convertir ? {
        codec: 'avc',
        forceTranscode: true,
        quality: new Quality({ bitrate: Math.round(calidad) }),
        width: par(ancho * escala),
        height: par(alto * escala),
        fit: 'fill',
        allowTransformationMetadata: false,
        ...(cuadros > CUADROS * 1.1 && { frameRate: CUADROS }),
        ...(hdr && { process: aColorNormal() }),
      } : {},
    });
    const segundos = await video.computeDuration();
    const cabe = ((calidad + CALIDAD_SONIDO) * segundos) / 8 <= pesoMaximo;
    const intentos = [];
    if (!listo && cabe) intentos.push(true);
    // Lo que ya es compatible se puede pasar a MP4 sin convertir la imagen, y para eso sirve cualquier navegador.
    if (listo || (compatible && archivo.size <= pesoMaximo)) intentos.push(false);
    if (!intentos.length) throw new Rechazo(`es muy largo: dura ${Math.round(segundos)} segundos y el máximo es alrededor de 1 minuto. Recórtalo y súbelo otra vez.`);

    let calla = false;
    for (const convertir of intentos) {
      const conversion = await crear(convertir);
      if (!conversion.isValid || !conversion.utilizedTracks.includes(video)) continue;
      if (audio && !conversion.utilizedTracks.includes(audio)) { calla = true; continue; } // Nunca se sube un video que perdió su sonido.
      conversion.onProgress = avance;
      avance(0);
      try {
        await conversion.execute();
        return comoMp4(conversion.output.target.buffer);
      } catch (error) {
        console.error('No se pudo convertir', error);
      }
    }
    if (listo && esMp4) return comoMp4(archivo); // Tal como está: el televisor que entienda ese sonido lo reproduce.
    if (calla) throw new Rechazo('perdería el sonido, porque este navegador no puede pasarlo. Súbelo desde un computador con Chrome o Edge actualizados, o expórtalo de nuevo como MP4.');
    throw new Rechazo('necesita convertirse y este navegador no puede. Prueba con Chrome o Safari actualizados, o en el Mac ábrelo con QuickTime Player, elige Archivo, Exportar como, 720p, y sube ese.');
  } catch (error) {
    if (error instanceof Rechazo) throw error;
    console.error('No se pudo leer', error);
    throw new Rechazo('no se puede leer: puede estar dañado o no ser un video.');
  } finally {
    entrada.dispose();
  }
}

const par = (n) => Math.round(n / 2) * 2; // H.264 solo admite medidas pares.

// Los iPhone graban en HDR. Dibujar cada cuadro en un lienzo común lo pasa a los colores de cualquier pantalla.
function aColorNormal() {
  let lienzo;
  return (cuadro) => {
    lienzo ??= new OffscreenCanvas(cuadro.displayWidth, cuadro.displayHeight);
    cuadro.draw(lienzo.getContext('2d'), 0, 0);
    return lienzo;
  };
}

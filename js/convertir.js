// Deja los videos listos para los televisores: MP4 con H.264, Full HD como máximo y poco peso.
// Mediabunny (licencia MPL-2.0) pesa unos 200 KB y solo se descarga al subir un video.
const MEDIABUNNY = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.8/dist/bundles/mediabunny.min.mjs';

const LARGO = 1920;
const ANCHO = 1080;
const CUADROS = 30; // Por segundo.
const CALIDAD = 5.5e6; // Bits por segundo de un video Full HD convertido.
const CALIDAD_SONIDO = 160e3;
const PESADO = 8e6; // Con más bits por segundo que esto se achica, aunque el formato ya sirva.

/** El archivo no se puede usar. El mensaje completa la frase que empieza con su nombre. */
export class Rechazo extends Error {}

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
    if (listo && await entrada.getFormat() === MP4) return comoMp4(archivo);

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

    for (const convertir of intentos) {
      const conversion = await crear(convertir);
      if (!conversion.isValid || !conversion.utilizedTracks.includes(video)) continue;
      conversion.onProgress = avance;
      avance(0);
      try {
        await conversion.execute();
        return comoMp4(conversion.output.target.buffer);
      } catch (error) {
        console.error('No se pudo convertir', error);
      }
    }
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

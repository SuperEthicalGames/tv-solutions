// Achica fotos de cualquier tamaño sin llenar la memoria. Lo usan la página de control, al subirlas, y los televisores, con las que ya estaban subidas.
// Hay celulares que toman fotos de 200 megapíxeles: abiertas completas ocupan 800 MB, y un televisor se queda quieto intentándolo.
const LARGO = 3840;
const ANCHO = 2160;

function cargarFoto(archivo) {
  const url = URL.createObjectURL(archivo);
  const foto = new Image();
  const soltar = () => { foto.removeAttribute('src'); URL.revokeObjectURL(url); };
  return new Promise((listo, fallo) => {
    foto.onload = () => listo({ foto, soltar });
    foto.onerror = () => { soltar(); fallo(new Error('la imagen no se puede abrir')); };
    foto.src = url;
  });
}

/** Medidas de la foto y cuánto hay que achicarla para un televisor (1 es nada). Solo lee el comienzo: no la abre completa. */
export async function medirFoto(archivo) {
  const { foto, soltar } = await cargarFoto(archivo);
  const { naturalWidth: ancho, naturalHeight: alto } = foto;
  soltar();
  if (!ancho) throw new Error('la imagen no tiene medidas');
  return { ancho, alto, escala: Math.min(1, LARGO / Math.max(ancho, alto), ANCHO / Math.min(ancho, alto)) };
}

// Los celulares guardan la foto acostada y anotan cómo girarla, con un número del 1 al 8.
async function giroDe(archivo) {
  const datos = new DataView(await archivo.slice(0, 256 * 1024).arrayBuffer());
  try {
    for (let i = 2; datos.getUint8(i) === 0xff; i += 2 + datos.getUint16(i + 2)) {
      if (datos.getUint16(i) !== 0xffe1 || datos.getUint32(i + 4) !== 0x45786966) continue; // “Exif”
      const inicio = i + 10;
      const alReves = datos.getUint16(inicio) === 0x4949;
      const tabla = inicio + datos.getUint32(inicio + 4, alReves);
      for (let n = 0; n < datos.getUint16(tabla, alReves); n++) {
        if (datos.getUint16(tabla + 2 + n * 12, alReves) === 0x0112) return datos.getUint16(tabla + 10 + n * 12, alReves);
      }
    }
  } catch { /* Se acabaron los datos: no trae la anotación. */ }
  return 1;
}

const GIROS = {
  2: (w) => [-1, 0, 0, 1, w, 0],
  3: (w, h) => [-1, 0, 0, -1, w, h],
  4: (w, h) => [1, 0, 0, -1, 0, h],
  5: () => [0, 1, 1, 0, 0, 0],
  6: (w) => [0, 1, -1, 0, w, 0],
  7: (w, h) => [0, -1, -1, 0, w, h],
  8: (w, h) => [0, -1, 1, 0, 0, h],
};

// Le pide al lector de JPG una versión ya reducida, sin pasar por la completa. No está en todos los navegadores.
async function dibujarReducida(dibujo, archivo, ancho, alto) {
  const lector = new ImageDecoder({ data: await archivo.arrayBuffer(), type: 'image/jpeg', desiredWidth: ancho * 2, desiredHeight: alto * 2 });
  try {
    const { image } = await lector.decode();
    const giro = image.rotation || image.flip ? 1 : await giroDe(archivo); // Los navegadores más nuevos ya la entregan con su giro.
    dibujo.save();
    if (GIROS[giro]) dibujo.setTransform(...GIROS[giro](ancho, alto));
    dibujo.drawImage(image, 0, 0, ...(giro > 4 && giro < 9 ? [alto, ancho] : [ancho, alto]));
    dibujo.restore();
    image.close();
  } finally {
    lector.close();
  }
}

/** Una copia JPG de la foto, con la escala que dio medirFoto(). */
export async function achicarFoto(archivo, { ancho, alto, escala }) {
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(ancho * escala);
  lienzo.height = Math.round(alto * escala);
  const dibujo = lienzo.getContext('2d', { alpha: false }); // Lo transparente queda negro, como se ve en el televisor.
  dibujo.imageSmoothingQuality = 'high';
  const reducida = window.ImageDecoder && archivo.type === 'image/jpeg'
    && await dibujarReducida(dibujo, archivo, lienzo.width, lienzo.height).then(() => true, (error) => { console.warn('No se pudo leer reducida', error); return false; });
  if (!reducida) {
    const { foto, soltar } = await cargarFoto(archivo);
    try {
      await foto.decode(); // Si no cabe en la memoria falla aquí. Sin esto se guardaría una imagen negra.
      dibujo.drawImage(foto, 0, 0, lienzo.width, lienzo.height);
    } finally {
      soltar();
    }
  }
  const datos = await new Promise((listo) => { lienzo.toBlob(listo, 'image/jpeg', 0.9); });
  if (!datos) throw new Error('no se pudo guardar la foto achicada');
  return datos;
}

// Contenido de muestra para enseñar cómo funciona.
const ARCHIVOS = ['promo-costilla.mp4', 'precios-del-dia.png', 'promo-molida.png', 'parrillada.mp4', 'fin-de-semana.png'];

export async function cargarEjemplo(subirArchivos, cambiar, cuantos) {
  const archivos = await Promise.all(ARCHIVOS.map(async (nombre) => {
    const respuesta = await fetch(`ejemplos/${nombre}`);
    if (!respuesta.ok) throw new Error(`Falta ejemplos/${nombre}`);
    return new File([await respuesta.blob()], nombre, { type: nombre.endsWith('.mp4') ? 'video/mp4' : 'image/png' });
  }));
  const { nuevos: medios } = await subirArchivos(archivos);
  if (medios.length < archivos.length) throw new Error('No se subió todo el ejemplo');
  const medio = (nombre) => medios.find((m) => m.nombre === nombre);
  const lista = (nombre, ...nombres) => ({
    id: crypto.randomUUID(),
    nombre,
    elementos: nombres.map((n) => ({ id: crypto.randomUUID(), medioId: medio(n).id, segundos: medio(n).tipo === 'imagen' ? 8 : null })),
  });
  const promos = lista('Promos de la semana', 'promo-costilla', 'promo-molida');
  const precios = lista('Precios del día', 'precios-del-dia');
  const finde = lista('Fin de semana', 'parrillada', 'fin-de-semana', 'precios-del-dia');

  await cambiar((e) => {
    e.listas.push(promos, precios, finde);
    e.pantallas.push(
      ...[1, 2, 3, 4].slice(0, cuantos).map((n) => ({
        id: crypto.randomUUID(),
        nombre: `Televisor ${n}`,
        sede: n < 3 ? 'Sede 1' : 'Sede 2',
        listaBase: n % 2 ? promos.id : precios.id,
        ahora: null,
      })),
    );
    e.libres.push({ id: crypto.randomUUID(), tipo: 'semana', dias: [6, 0], pantallas: e.pantallas.map((p) => p.id), listaId: finde.id });
  });
}

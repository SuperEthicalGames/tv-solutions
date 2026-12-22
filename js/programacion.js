// Decide qué lista le toca a cada televisor en cada momento.
// Lo usan la página de control y los televisores, así siempre coinciden.

export const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

export function claveFecha(fecha) {
  const dos = (n) => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

export function minutosDe(hora) {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
}

/** Fecha y hora con la que se decide: la real, o el día elegido en "ver como si fuera" (solo en la página de control). */
export function momentoActual(estado) {
  const real = new Date();
  if (!estado.fechaSimulada) return real;
  const [a, m, d] = estado.fechaSimulada.split('-').map(Number);
  return new Date(a, m - 1, d, real.getHours(), real.getMinutes(), real.getSeconds());
}

/** Elementos de una lista cuyo archivo todavía existe. */
export function elementosDe(estado, listaId) {
  const lista = estado.listas.find((l) => l.id === listaId);
  if (!lista) return [];
  const medios = new Map(estado.medios.map((m) => [m.id, m]));
  return lista.elementos
    .filter((e) => medios.has(e.medioId))
    .map((e) => ({ ...e, medio: medios.get(e.medioId) }));
}

// Orden de prioridad:
//   1. "Cambiar ahora"  2. fechas puntuales libres  3. días libres de cada semana
//   4. horarios de los días que trabaja  5. la lista de siempre
// Si dos reglas del mismo tipo coinciden, gana la más reciente.
function candidatas(estado, pantalla, momento) {
  const dia = momento.getDay();
  const fecha = claveFecha(momento);
  const minuto = momento.getHours() * 60 + momento.getMinutes();
  const suyas = (reglas) => reglas.filter((r) => r.pantallas.includes(pantalla.id)).reverse();
  const libres = suyas(estado.libres);

  return [
    ...(pantalla.ahora && momento.getTime() < pantalla.ahora.hasta
      ? [{ listaId: pantalla.ahora.listaId, motivo: 'ahora' }]
      : []),
    ...libres
      .filter((r) => r.tipo === 'fechas' && fecha >= r.desde && fecha <= r.hasta)
      .map((r) => ({ listaId: r.listaId, motivo: 'libre' })),
    ...libres
      .filter((r) => r.tipo === 'semana' && r.dias.includes(dia))
      .map((r) => ({ listaId: r.listaId, motivo: 'libre' })),
    ...suyas(estado.franjas)
      .filter((r) => r.dias.includes(dia) && minuto >= minutosDe(r.desde) && minuto < minutosDe(r.hasta))
      .map((r) => ({ listaId: r.listaId, motivo: 'horario' })),
    ...(pantalla.listaBase ? [{ listaId: pantalla.listaBase, motivo: 'siempre' }] : []),
  ];
}

/** Lista que debe verse, o null. Salta las listas vacías para no dejar un televisor en negro. */
export function listaVigente(estado, pantallaId, momento = momentoActual(estado)) {
  const pantalla = estado.pantallas.find((p) => p.id === pantallaId);
  if (!pantalla) return null;
  return candidatas(estado, pantalla, momento).find((c) => elementosDe(estado, c.listaId).length) ?? null;
}

// Nombre que no se repite y cabe en los botones.
function nombreLibre(estado, deseado) {
  const base = deseado.length > 36 ? `${deseado.slice(0, 35)}…` : deseado;
  let nombre = base;
  for (let n = 2; estado.listas.some((l) => l.nombre === nombre); n++) nombre = `${base} ${n}`;
  return nombre;
}

/**
 * Pone archivos en los televisores elegidos, sin tocar lo que muestran los demás.
 * modo 'agregar': los suma a la lista de siempre de cada uno. modo 'solo': pasan a ser lo único de siempre.
 */
export function mostrarEn(estado, medioIds, pantallaIds, modo) {
  const nuevoId = () => crypto.randomUUID();
  const elegidas = estado.pantallas.filter((p) => pantallaIds.includes(p.id));
  const nombres = (grupo) => (grupo.length === estado.pantallas.length ? 'todos' : grupo.map((p) => p.nombre).join(', '));
  const elementos = () => medioIds.map((medioId) => ({
    id: nuevoId(),
    medioId,
    segundos: estado.medios.find((m) => m.id === medioId).tipo === 'imagen' ? 10 : null,
  }));
  const crear = (nombre, contenido, grupo) => {
    const lista = { id: nuevoId(), nombre: nombreLibre(estado, nombre), elementos: contenido };
    estado.listas.push(lista);
    for (const p of grupo) p.listaBase = lista.id;
    return lista;
  };

  if (modo === 'solo') {
    crear(`Solo ${nombres(elegidas)}`, elementos(), elegidas);
    for (const p of elegidas) p.ahora = null;
    return;
  }

  for (const listaId of new Set(elegidas.map((p) => p.listaBase))) {
    const grupo = elegidas.filter((p) => p.listaBase === listaId);
    const actual = estado.listas.find((l) => l.id === listaId);
    // Si otro televisor también usa esta lista, se trabaja sobre una copia.
    const laUsanOtros = estado.pantallas.some((p) => p.listaBase === listaId && !grupo.includes(p))
      || [...estado.libres, ...estado.franjas].some((r) => r.listaId === listaId && r.pantallas.some((id) => !pantallaIds.includes(id)));
    if (!actual) crear(`Lista de ${nombres(grupo)}`, elementos(), grupo);
    else if (laUsanOtros) crear(`${actual.nombre}, ${nombres(grupo)}`, [...actual.elementos.map((e) => ({ ...e, id: nuevoId() })), ...elementos()], grupo);
    else actual.elementos.push(...elementos());
  }
}

/** Tramos de un día completo para un televisor: [{ desde, hasta, listaId, motivo }] en minutos. */
export function tramosDelDia(estado, pantallaId, dia) {
  const inicio = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate());
  const cortes = new Set([0]);
  for (const f of estado.franjas) {
    cortes.add(minutosDe(f.desde));
    cortes.add(minutosDe(f.hasta));
  }
  const pantalla = estado.pantallas.find((p) => p.id === pantallaId);
  if (pantalla?.ahora) {
    const fin = new Date(pantalla.ahora.hasta);
    if (claveFecha(fin) === claveFecha(inicio)) cortes.add(fin.getHours() * 60 + fin.getMinutes() + 1);
  }

  const tramos = [];
  for (const minuto of [...cortes].filter((m) => m < 1440).sort((a, b) => a - b)) {
    const momento = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate(), 0, minuto);
    const vigente = listaVigente(estado, pantallaId, momento);
    const previo = tramos.at(-1);
    if (previo) previo.hasta = minuto;
    if (previo && previo.listaId === (vigente?.listaId ?? null)) {
      previo.hasta = 1440;
      continue;
    }
    tramos.push({ desde: minuto, hasta: 1440, listaId: vigente?.listaId ?? null, motivo: vigente?.motivo ?? null });
  }
  return tramos;
}

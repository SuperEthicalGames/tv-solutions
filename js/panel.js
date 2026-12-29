// Página de control: televisores, contenido y programación.
import {
  ESTADO_VACIO, alCambiarSesion, entrar, salir, abrirCuenta, alCambiarEstado, limpiarRestos,
  alCambiarTelevisores, alCambiarClientes, agregarCliente, quitarCliente,
  miPedido, guardarPedido, borrarPedido, alCambiarPedidos, activarPlan,
} from './almacen.js';
import * as cuenta from './almacen.js';
import { DIAS, claveFecha, momentoActual, elementosDe, listaVigente, tramosDelDia, minutosDe, mostrarEn } from './programacion.js';
import { cargarEjemplo } from './ejemplo.js';
import { prepararVideo, prepararImagen, revisarSonido, Rechazo } from './convertir.js';
import { vistaGuia } from './guia.js';
import {
  vistaPlanes, vistaCalculo, describirPlan, cuantosTv, fechaCorta, pesos, totalDe, nuevoVencimiento, finDePrueba, PERIODOS, MAXIMO_TV, DIAS_PRUEBA, DIAS_GRACIA,
} from './planes.js';
import { crearRecorrido, CODIGO_PRACTICA } from './recorrido.js';
import { hayCast, prepararCast, preguntarAlTelevisor } from './cast.js';
import {
  $, html, marca, pintar, logo, animarLogos, ESTRELLA, avisar, ocultarAviso, modo, preguntar, confirmar, celebrar, transitar, redibujarCon, trabajando, quieto,
} from './interfaz.js';

const MB = 1024 * 1024;
const MAXIMO_ARCHIVO = 50 * MB; // Para no gastar de golpe el espacio y las descargas gratis.
const ESPACIO_CUENTA = 500 * MB; // Firestore guarda gratis 1 GB, a repartir entre todos los clientes.
const SENAL_VIEJA = 11 * 60000; // Los televisores avisan cada 5 minutos; se perdona una señal.
const DIRECCION_TV = new URL('tv', location).href.replace(/^https?:\/\//, ''); // Con /tv también entran los televisores que la página no reconoce.
const TIPOS = { 'video/mp4': 'video', 'video/quicktime': 'video', 'video/webm': 'video', 'image/jpeg': 'imagen', 'image/png': 'imagen', 'image/webp': 'imagen' };
const tipoDe = (archivo) => TIPOS[archivo.type] ?? (/\.(mp4|m4v|mov|webm)$/i.test(archivo.name) ? 'video' : null); // Algunos navegadores no reconocen los MOV.
const ORDEN_DIAS = [1, 2, 3, 4, 5, 6, 0];

let estado = null; // Se llena cuando la persona entra con su cuenta.
let usuario = null;
let acceso = { admin: false, plan: null };
let pedido = null; // Pedido de quien entró, si no se ha atendido.
let borrador = {}; // Lo que ya había escrito, si quiere cambiar el pedido.
let pedidos = []; // Los de todos, para el administrador.
let eleccion = { televisores: 2, periodo: 'mes' }; // Lo que va marcando en los precios.
let televisores = {}; // Televisores vinculados a cada pantalla.
let clientes = [];
// Dentro de la app de Android no hay precios ni compra: Google exige cobrar con su sistema lo que se vende en una app.
if (new URLSearchParams(location.search).get('app') === 'android' || document.referrer.startsWith('android-app://com.superethical.')) sessionStorage.setItem('app', 'android');
const EN_APP = sessionStorage.getItem('app') === 'android'; // Solo vale en esa ventana: en el navegador del mismo celular sí salen.
const DIRECCIONES = { '#guia': 'guia', ...(!EN_APP && { '#planes': 'planes' }), '#cuenta': 'cuenta' }; // Secciones con dirección propia: con Atrás se vuelve a donde se estaba.
const conDireccion = (nombre) => Object.values(DIRECCIONES).includes(nombre);
const limpiarDireccion = () => history.replaceState(null, '', location.pathname + location.search);
let vista = DIRECCIONES[location.hash] ?? 'televisores';
let vistaAnterior = 'televisores'; // A dónde se vuelve al cerrar una de esas.
let entrada = ['Abriendo…'];
let listaAbierta = null;
let diaSimulado = null; // "Ver como si fuera": solo cambia lo que se ve aquí, nunca los televisores.
let nube = cuenta; // Dónde se guarda: en la cuenta o, durante el tutorial, en una de práctica.
let aparte = null; // Lo de la cuenta mientras dura la práctica.
const codigoEnDireccion = () => location.hash.match(/^#tv=([A-Z2-9]{6})$/i)?.[1].toUpperCase() ?? null;
let porVincular = codigoEnDireccion(); // Código que llegó por el QR de un televisor, o por un enlace que mandaron del local.
let sabeVinculados = false; // Ya llegó de la nube cuáles televisores están vinculados.

// Qué se puede ver antes de tener televisores: la guía y los precios, hasta sin haber entrado; la cuenta, apenas se sabe si tiene acceso.
const seVe = (nombre) => Boolean(estado) || (conDireccion(nombre) && (nombre !== 'cuenta' || (Boolean(usuario) && entrada.length > 1)));

const nuevoId = () => crypto.randomUUID();

const lista = (id) => estado.listas.find((l) => l.id === id);
const nombreLista = (id) => lista(id)?.nombre ?? 'Sin lista';
const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const unir = (cosas) => new Intl.ListFormat('es', { type: 'conjunction' }).format(cosas);
const pesar = (bytes) => bytes < MB / 10 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / MB).toLocaleString('es', { maximumFractionDigits: bytes < 10 * MB ? 1 : 0 })} MB`;
const fechaLarga = (d) => d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
const fechaDe = (clave) => { const [a, m, d] = clave.split('-').map(Number); return new Date(a, m - 1, d); };
const horaDe = (minutos) => new Date(2000, 0, 1, 0, minutos).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
const segundosDe = (e) => (e.medio.tipo === 'video' ? e.medio.duracion : e.segundos);
const duracion = (s) => { const t = Math.round(s); return t < 60 ? `${t} s` : `${Math.floor(t / 60)} min ${t % 60} s`; };
const duracionLista = (elementos) => duracion(elementos.reduce((t, e) => t + segundosDe(e), 0));
const nombresTv = (ids) =>
  ids.length === estado.pantallas.length ? 'todos los televisores' : unir(estado.pantallas.filter((p) => ids.includes(p.id)).map((p) => p.nombre));

const avisarAvance = (texto, parte) => avisar(`${texto} No cierres esta página.`, { tipo: 'avance', parte, segundos: 600 }); // Se queda hasta el siguiente aviso.
const avisarError = (texto) => avisar(texto, { tipo: 'error' });

const poner = (nuevo) => { estado = { ...nuevo, fechaSimulada: diaSimulado }; };

// Lo que llega de la cuenta. Si se está practicando, se guarda para cuando termine.
function recibir(partes) {
  if (aparte) Object.assign(aparte, partes);
  else ({ estado = estado, televisores = televisores, vista = vista, listaAbierta = listaAbierta, diaSimulado = diaSimulado } = partes);
}

async function aplicar(cambio) {
  const donde = nube;
  const nuevo = await donde.cambiarEstado(cambio);
  if (donde === nube) poner(nuevo);
  else if (donde === cuenta) recibir({ estado: nuevo });
}

function explicar(error) {
  console.error(error);
  if (error.code === 'resource-exhausted') return 'Se acabó el cupo gratis de hoy. Inténtalo mañana.';
  if (error.code === 'permission-denied') return 'Tu cuenta ya no tiene permiso para hacer esto.';
  return 'No se pudo guardar. Revisa tu internet e inténtalo otra vez.';
}

// Hace algo en la nube y devuelve si salió bien; si no, lo cuenta en pantalla.
async function intentar(accion, texto) {
  try {
    await trabajando(accion());
    if (texto) avisar(texto, { tipo: 'listo' });
    return true;
  } catch (error) {
    avisarError(explicar(error));
    return false;
  }
}

/** Guarda un cambio. Con `reponer`, el aviso trae el botón para deshacerlo. */
async function cambiar(cambio, texto, reponer) {
  const bien = await intentar(() => aplicar(cambio));
  dibujar();
  if (bien && texto) avisar(texto, { tipo: 'listo', deshacer: reponer && (() => cambiar(reponer, 'Se deshizo el cambio.')) });
  return bien;
}

// Saca algo de un grupo y sabe volver a ponerlo donde estaba. Devuelve los dos cambios.
function sacar(grupo, id) {
  let lugar;
  let cosa;
  return [
    (e) => {
      const g = grupo(e) ?? [];
      lugar = g.findIndex((x) => x.id === id);
      if (lugar >= 0) [cosa] = g.splice(lugar, 1);
    },
    (e) => { if (cosa) grupo(e)?.splice(lugar, 0, cosa); },
  ];
}

// Para los campos de texto: guarda sin redibujar, así no se pierde el siguiente clic ni lo que se esté escribiendo.
async function guardarCampo(cambio) {
  await intentar(() => aplicar(cambio));
  pintarEnVivo();
}

/* ---------- Televisores ---------- */

const RAZONES = {
  ahora: 'La pusiste a mano',
  libre: 'Es un día que no trabajas',
  horario: 'Por el horario',
  siempre: 'Es su lista de siempre',
};

const opcionesLista = (elegida, vacia) => [
  vacia && html`<option value="">${vacia}</option>`,
  estado.listas.map((l) => html`<option value="${l.id}" ${marca(l.id === elegida ? 'selected' : '')}>${l.nombre}${elementosDe(estado, l.id).length ? '' : ' (vacía)'}</option>`),
];

function vistaTelevisores() {
  if (!estado.pantallas.length) {
    return html`
      <section class="panel bienvenida">
        ${logo()}
        <h2>Empieza con un ejemplo</h2>
        <p>Carga cuatro televisores con promociones de muestra para ver cómo funciona. Después puedes borrarlo todo y poner lo tuyo.</p>
        <div class="fila">
          <button class="boton principal" data-accion="ejemplo">Cargar ejemplo</button>
          <button class="boton" data-accion="nueva-tv">Empezar con un televisor vacío</button>
          <a class="boton" href="#tutorial">Ver el tutorial</a>
        </div>
      </section>`;
  }
  const sedes = [...new Set(estado.pantallas.map((p) => p.sede))].map((sede) => [sede, estado.pantallas.filter((p) => p.sede === sede)]);
  const hoy = new Date();
  const dias = Array.from({ length: 7 }, (_, i) => new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + i));
  return html`
    <section class="resumen">
      <div class="titular" id="resumen"></div>
      <div class="fila">
        <label class="campo">Ver como si fuera
          <select data-cambio="simular">
            ${dias.map((d, i) => html`<option value="${i ? claveFecha(d) : ''}" ${marca(diaSimulado === claveFecha(d) && i ? 'selected' : '')}>${i ? fechaLarga(d) : 'hoy'}</option>`)}
          </select>
        </label>
        <button class="boton" data-accion="todos-programado" hidden>Volver todos a lo programado</button>
        ${estado.pantallas.length > 1 && html`<button class="boton principal" data-accion="cambiar-ahora">Cambiar varios a la vez</button>`}
      </div>
    </section>
    <div class="sedes">
      ${sedes.map(([sede, suyos]) => html`
        <section class="sede" style="--cuantos: ${suyos.length}">
          ${sedes.length > 1 && html`<h3>${sede || 'Sin sede'}</h3>`}
          <div class="televisores">${suyos.map(tarjetaTv)}</div>
        </section>`)}
    </div>
    <div class="fila">
      <button class="boton" data-accion="nueva-tv">Agregar televisor</button>
      ${hayCast() && !aparte && html`<button class="boton" data-accion="abrir-en-tv">Abrir en un televisor de este wifi</button>`}
    </div>`;
}

const tarjetaTv = (p) => html`
        <article class="tv" data-tv="${p.id}" data-llave="tv-${p.id}">
          <div class="tv-vista">
            <div class="tv-aparato">
              <img class="tv-luz" alt="" hidden>
              <div class="tv-cristal"><span class="tv-sin">Sin contenido</span><div class="tv-fotos"></div><i class="tv-baja" hidden></i></div>
            </div>
            <span class="tv-estado"></span>
          </div>
          <div class="tv-nombre">
            <input value="${p.nombre}" aria-label="Nombre del televisor" data-cambio="tv-nombre" maxlength="40">
            <input value="${p.sede}" aria-label="Sede" placeholder="Escribe la sede" data-cambio="tv-sede" maxlength="40">
          </div>
          <p class="tv-ahora"></p>
          <label class="campo">Lista de siempre
            <select data-cambio="tv-base">${opcionesLista(p.listaBase, 'Ninguna')}</select>
          </label>
          <label class="tv-sonido"><input type="checkbox" data-cambio="tv-sonido" ${marca(p.sonido ? 'checked' : '')}>Con sonido</label>
          <button class="enlace" data-accion="quitar-ahora" hidden>Volver a lo programado</button>
          <div class="tv-botones">
            ${televisores[p.id] ? '' : html`<button class="boton principal" data-accion="vincular">Vincular televisor</button>`}
            <button class="boton ${televisores[p.id] && estado.pantallas.length === 1 ? 'principal' : ''}" data-accion="cambiar-ahora">Cambiar ahora</button>
            <button class="boton" data-accion="abrir-tv">Ver aquí</button>
          </div>
          <div class="tv-enlaces">
            ${televisores[p.id] && html`<button class="enlace" data-accion="desvincular">Desvincular</button>`}
            <button class="enlace" data-accion="quitar-tv">Quitar</button>
          </div>
        </article>`;

function desdeCuando(momento) {
  const d = new Date(momento);
  const hora = d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
  return claveFecha(d) === claveFecha(new Date()) ? `las ${hora}` : `el ${d.toLocaleDateString('es', { day: 'numeric', month: 'long' })}, ${hora}`;
}

// Si hay más de un aparato en la misma pantalla, cuenta el que dio señal más reciente.
function senalDe(pantallaId) {
  const ultimo = (televisores[pantallaId] ?? []).reduce((a, b) => (a && a.visto > b.visto ? a : b), null);
  if (!ultimo) return { viva: false, texto: 'Sin vincular' };
  const viva = Date.now() - ultimo.visto < SENAL_VIEJA;
  if (!viva) return { viva, texto: ultimo.visto ? `Sin señal desde ${desdeCuando(ultimo.visto)}` : 'Esperando su primera señal' };
  const { detalle = '' } = ultimo;
  const noAbren = (detalle.match(/no abren: ([\w,-]+)/)?.[1] ?? '').split(',').map((id) => estado.medios.find((m) => m.id === id)?.nombre).filter(Boolean);
  const problema = noAbren.length ? `Este televisor no pudo abrir ${unir(noAbren.map((n) => `“${n}”`))} y lo salta. Vuelve a subirlo, o prueba con otro video.`
    : detalle.includes('no queda espacio en el televisor') ? 'Este televisor no tiene espacio para descargar lo nuevo. Quita videos de sus listas.'
      : detalle.includes('sonido bloqueado') ? 'Para que suene, pulsen OK una vez en el control de ese televisor.' : '';
  return { viva, problema, bajando: ultimo.faltan > 0, texto: ultimo.faltan ? `Descargando ${ultimo.faltan === 1 ? '1 archivo' : `${ultimo.faltan} archivos`}` : 'Encendido', listaId: ultimo.listaId, detalle };
}

// Lo primero que se ve: cuántos televisores funcionan y cuáles hay que revisar.
function pintarResumen() {
  if (!$('#resumen')) return;
  const total = estado.pantallas.length;
  const vivos = estado.pantallas.filter((p) => senalDe(p.id).viva).length;
  const nombres = (cuales) => unir(cuales.map((p) => p.nombre));
  const sinVincular = estado.pantallas.filter((p) => !televisores[p.id]);
  const sinSenal = estado.pantallas.filter((p) => televisores[p.id] && !senalDe(p.id).viva);
  const detalle = [
    sinSenal.length && `Sin señal: ${nombres(sinSenal)}.`,
    sinVincular.length && `Sin vincular: ${nombres(sinVincular)}.`,
  ].filter(Boolean).join(' ') || 'Los cambios que hagas les llegan solos.';
  $('#resumen').innerHTML = pintar(html`
    <h2>${total === 1 ? (vivos ? 'Tu televisor está encendido' : 'Tu televisor no está dando señal') : `${vivos} de ${total} televisores encendidos`}</h2>
    <p class="nota">${detalle}</p>
    ${!aparte && acceso.plan && acceso.plan.hasta - Date.now() < 7 * 86400000 && html`
      <p class="vence">Tu plan ${acceso.plan.hasta < Date.now() ? 'venció' : 'va hasta'} el ${fechaCorta(acceso.plan.hasta)}.${!EN_APP && html` <a href="#planes">Renovar</a>`}</p>`}`);
  $('[data-accion=todos-programado]').hidden = total < 2 || !estado.pantallas.some((p) => p.ahora?.hasta > Date.now());
}

// Lo que se ve en el televisor dibujado: las miniaturas de su lista, una tras otra, y la luz que dan.
function ponerFotos(tarjeta, elementos) {
  const fotos = $('.tv-fotos', tarjeta);
  const medios = [...new Set(elementos.map((e) => e.medio))].slice(0, 6);
  const clave = medios.map((m) => m.id).join();
  if (fotos.dataset.clave === clave) return; // Así no vuelve a empezar cada vez que llega una señal.
  fotos.dataset.clave = clave;
  fotos.innerHTML = pintar(medios.map((m, i) => html`<img src="${m.mini}" alt="" class="${i ? '' : 'puesta'}">`));
  $('.tv-sin', tarjeta).hidden = medios.length > 0;
  const luz = $('.tv-luz', tarjeta);
  luz.hidden = !medios.length;
  if (medios.length) luz.src = medios[0].mini;
}
setInterval(() => {
  if (quieto.matches || document.hidden) return;
  for (const fotos of document.querySelectorAll('.tv.viva .tv-fotos')) {
    if (fotos.children.length < 2) continue;
    const puesta = $('.puesta', fotos);
    const sigue = puesta.nextElementSibling ?? fotos.firstElementChild;
    puesta.classList.remove('puesta');
    sigue.classList.add('puesta');
    $('.tv-luz', fotos.closest('.tv')).src = sigue.src;
  }
}, 4500);

// Actualiza solo lo que está en vivo, para no interrumpir lo que se esté escribiendo.
function pintarEnVivo() {
  pintarResumen();
  const momento = momentoActual(estado);
  for (const tarjeta of document.querySelectorAll('[data-tv]')) {
    const pantalla = estado.pantallas.find((p) => p.id === tarjeta.dataset.tv);
    if (!pantalla) continue;
    const senal = senalDe(pantalla.id);
    const vigente = listaVigente(estado, pantalla.id, momento);
    const muestra = senal.viva && senal.listaId === vigente?.listaId && !diaSimulado;
    tarjeta.classList.toggle('viva', senal.viva);
    tarjeta.classList.toggle('apagada', !senal.viva);
    tarjeta.classList.toggle('sin-senal', !senal.viva && Boolean(televisores[pantalla.id]));
    $('.tv-baja', tarjeta).hidden = !senal.bajando;
    $('.tv-estado', tarjeta).textContent = senal.texto;
    $('.tv-estado', tarjeta).title = acceso.admin ? senal.detalle ?? '' : ''; // Al administrador le sirve para dar soporte.
    ponerFotos(tarjeta, vigente ? elementosDe(estado, vigente.listaId) : []);
    $('.tv-ahora', tarjeta).innerHTML = pintar(vigente
      ? html`${muestra ? 'Muestra' : senal.viva && !diaSimulado ? 'Pasa a' : 'Mostraría'} <strong>${nombreLista(vigente.listaId)}</strong>.${senal.problema && html`<br><span class="problema">${senal.problema}</span>`}<br><span class="nota">${RAZONES[vigente.motivo]}${vigente.motivo === 'ahora' ? ` hasta las ${new Date(pantalla.ahora.hasta).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}` : '.'}</span>`
      : html`No tiene nada para mostrar. Elige una lista con contenido.`);
    $('[data-accion=quitar-ahora]', tarjeta).hidden = vigente?.motivo !== 'ahora';
  }
}

/* ---------- Contenido ---------- */

// Cada tramo ocupa lo que dura, para ver de un vistazo a qué se le da más tiempo.
const vuelta = (elementos) => html`
  <div class="vuelta" aria-hidden="true">${elementos.map((e, i) => html`<i style="flex-grow: ${Math.max(1, Math.round(segundosDe(e) || 1))}; --i: ${i}" title="${e.medio.nombre}, ${duracion(segundosDe(e))}"><img src="${e.medio.mini}" alt=""></i>`)}</div>`;

function vistaContenido() {
  if (!lista(listaAbierta)) listaAbierta = estado.listas[0]?.id ?? null;
  const abierta = lista(listaAbierta);
  const elementos = abierta ? elementosDe(estado, abierta.id) : [];
  const usado = estado.medios.reduce((t, m) => t + m.peso, 0);
  return html`
    <section class="columnas contenido">
      <div class="suelto">
        <h2 class="grande">Videos e imágenes</h2>
        <label class="soltar" id="soltar">
          <svg class="soltar-signo" viewBox="0 0 100 100" aria-hidden="true"><path class="soltar-borde" d="M50 4 90 27v46L50 96 10 73V27z"/><path class="soltar-flecha" d="M50 68V33M36 46l14-14 14 14"/></svg>
          <span class="soltar-texto"><strong>Arrastra aquí tus archivos</strong>
          <span class="nota">Videos de hasta 1 minuto, como salen del celular, o imágenes JPG y PNG. Lo que pese mucho se achica solo.</span></span>
          <span class="boton">Elegir archivos</span>
          <input type="file" multiple accept="${Object.keys(TIPOS).join(',')},.mov,.m4v" data-cambio="subir">
        </label>
        ${estado.medios.length ? html`
          <div class="medios">
            ${estado.medios.map((m) => html`
              <div class="medio" data-llave="medio-${m.id}">
                <img src="${m.mini}" alt="">
                <strong title="${m.nombre}">${m.nombre}</strong>
                <span class="nota">${m.tipo === 'video' ? `Video, ${duracion(m.duracion)}` : 'Imagen'}, ${pesar(m.peso)}${COMO_SUENA[m.sonido]?.corto ?? ''}</span>
                <button class="boton" data-accion="elegir-tv" data-id="${m.id}" ${marca(estado.pantallas.length ? '' : 'hidden')}>Elegir televisor</button>
                <div class="medio-acciones">
                  <button class="enlace" data-accion="agregar" data-id="${m.id}" ${marca(abierta ? '' : 'hidden')}>Agregar a la lista</button>
                  <button class="enlace" data-accion="borrar-medio" data-id="${m.id}">Borrar</button>
                </div>
              </div>`)}
          </div>` : html`<p class="vacio">Todavía no has subido nada.</p>`}
        <div class="uso">
          <span class="nota">${pesar(usado)} usados de ${pesar(ESPACIO_CUENTA)}</span>
          <progress max="${ESPACIO_CUENTA}" value="${usado}"></progress>
        </div>
      </div>
      <div class="panel listas">
        <h2>Listas de reproducción</h2>
        <div class="pestanas">
          ${estado.listas.map((l) => html`<button data-accion="abrir-lista" data-id="${l.id}" aria-pressed="${l.id === listaAbierta}">${l.nombre}</button>`)}
          <button data-accion="nueva-lista">+ Nueva lista</button>
        </div>
        ${abierta ? html`
          <label class="campo">Nombre de la lista
            <input value="${abierta.nombre}" data-cambio="nombre-lista" maxlength="40">
          </label>
          ${elementos.length ? html`
            ${vuelta(elementos)}
            <ol class="elementos">
              ${elementos.map((e, i) => html`
                <li class="elemento" data-llave="elemento-${e.id}">
                  <img src="${e.medio.mini}" alt="">
                  <div>
                    <strong title="${e.medio.nombre}">${e.medio.nombre}</strong>
                    ${e.medio.tipo === 'video'
                      ? html`<span class="nota">${duracion(e.medio.duracion)}</span>`
                      : html`<label class="nota"><input type="number" min="3" max="600" value="${e.segundos}" data-cambio="segundos" data-id="${e.id}"> segundos</label>`}
                  </div>
                  <div class="orden">
                    <button class="icono" data-accion="subir-elemento" data-id="${e.id}" aria-label="Mover ${e.medio.nombre} hacia arriba" ${marca(i ? '' : 'disabled')}>↑</button>
                    <button class="icono" data-accion="bajar-elemento" data-id="${e.id}" aria-label="Mover ${e.medio.nombre} hacia abajo" ${marca(i < elementos.length - 1 ? '' : 'disabled')}>↓</button>
                    <button class="icono" data-accion="quitar-elemento" data-id="${e.id}" aria-label="Quitar ${e.medio.nombre} de la lista">✕</button>
                  </div>
                </li>`)}
            </ol>
            <p class="nota">Dura <span id="dura">${duracionLista(elementos)}</span>. Al terminar vuelve a empezar, sin parar.</p>`
            : html`<p class="vacio">Esta lista está vacía. Usa “Agregar a la lista” en tus videos e imágenes.</p>`}
          <div><button class="enlace" data-accion="borrar-lista">Borrar esta lista</button></div>`
          : html`<p class="vacio">Crea una lista para ordenar lo que se repetirá en los televisores.</p>`}
      </div>
    </section>`;
}

// Lo que se anota de un video que no va a sonar bien, y cómo se le dice a la persona al subirlo.
const COMO_SUENA = {
  sin: { corto: ', sin sonido', aviso: 'viene grabado sin sonido.' },
  bajo: { corto: ', suena muy bajo', aviso: 'se grabó con el volumen muy bajo: casi no se va a oír.' },
};

const NO_ABRE = 'no se puede abrir. Expórtalo de nuevo como MP4 (H.264) o JPG.';
const cargar = (nodo, evento) => new Promise((listo, fallo) => {
  nodo.addEventListener(evento, listo, { once: true });
  nodo.addEventListener('error', () => fallo(new Rechazo(NO_ABRE)), { once: true });
});

let subiendo = false;
addEventListener('beforeunload', (evento) => { if (subiendo) evento.preventDefault(); });

// Comprueba que el archivo se pueda reproducir y saca su miniatura.
async function analizar(archivo, tipo) {
  const url = URL.createObjectURL(archivo);
  const nodo = document.createElement(tipo === 'video' ? 'video' : 'img');
  try {
    if (tipo === 'video') {
      nodo.muted = true;
      nodo.preload = 'auto';
      const datos = cargar(nodo, 'loadeddata');
      nodo.src = url;
      await datos;
      const salto = cargar(nodo, 'seeked');
      nodo.currentTime = Math.min(1, nodo.duration / 2);
      await salto;
    } else {
      const abierta = cargar(nodo, 'load'); // Con decode() se quedaría esperando si la pestaña está en segundo plano.
      nodo.src = url;
      await abierta;
    }
    const ancho = nodo.videoWidth || nodo.naturalWidth;
    const alto = nodo.videoHeight || nodo.naturalHeight;
    if (!ancho) throw new Rechazo(NO_ABRE);
    const lienzo = document.createElement('canvas');
    const escala = Math.min(1, 400 / Math.max(ancho, alto));
    lienzo.width = Math.round(ancho * escala);
    lienzo.height = Math.round(alto * escala);
    lienzo.getContext('2d').drawImage(nodo, 0, 0, lienzo.width, lienzo.height);
    return { mini: lienzo.toDataURL('image/jpeg', 0.8), duracion: tipo === 'video' ? nodo.duration : null };
  } finally {
    nodo.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}

async function subirArchivos(archivos) {
  let nuevos = [];
  const problemas = [];
  const avisos = [];
  let usado = estado.medios.reduce((t, m) => t + m.peso, 0);
  for (const original of archivos) {
    const nombre = `“${original.name}”`;
    subiendo = true;
    try {
      const tipo = tipoDe(original);
      if (!tipo) throw new Rechazo('no sirve para los televisores: usa un video MP4 o MOV, o una imagen JPG o PNG.');
      let archivo = original;
      let sonido = null;
      if (tipo === 'video') {
        avisarAvance(`Revisando ${nombre}…`);
        archivo = await prepararVideo(original, MAXIMO_ARCHIVO, (parte) => avisarAvance(`Adaptando ${nombre} a los televisores, ${Math.round(parte * 100)} %.`, parte));
        sonido = await revisarSonido(archivo);
      } else {
        archivo = await prepararImagen(original);
      }
      if (archivo.size > MAXIMO_ARCHIVO) throw new Rechazo(`pesa ${pesar(archivo.size)} y el máximo es 50 MB.`);
      if (usado + archivo.size > ESPACIO_CUENTA) throw new Rechazo('no cabe: borra contenido viejo para hacer espacio.');
      const contar = (parte) => avisarAvance(`Subiendo ${nombre}, ${Math.round(parte * 100)} %.`, parte);
      contar(0);
      const { mini, duracion: segundos } = await analizar(archivo, tipo);
      const id = nuevoId();
      const trozos = await nube.guardarArchivo(id, archivo, mini, contar);
      usado += archivo.size;
      nuevos.push({ id, nombre: original.name.replace(/\.[^.]+$/, ''), tipo, mime: archivo.type, peso: archivo.size, trozos, duracion: segundos, mini, ...(sonido && { sonido }) });
      if (sonido) avisos.push(`${nombre} ${COMO_SUENA[sonido].aviso}`);
    } catch (error) {
      problemas.push(`${nombre} ${error instanceof Rechazo ? error.message : `no se subió. ${explicar(error)}`}`);
    }
    subiendo = false;
  }
  if (nuevos.length) {
    // Si esto falla, los archivos quedan sueltos y limpiarRestos los borra más tarde.
    if (!(await cambiar((e) => { e.medios.push(...nuevos); }))) return { nuevos: [], problemas };
    for (const m of nuevos) nube.confirmarArchivo(m.id).catch(() => {});
  }
  const guardado = nuevos.length === 1 ? 'Archivo guardado.' : `${nuevos.length} archivos guardados.`;
  avisar([...(problemas.length ? problemas : [guardado]), ...avisos].join(' '), { tipo: problemas.length ? 'error' : 'listo' });
  return { nuevos, problemas: [...problemas, ...avisos] };
}

// Qué le espera a cada televisor después de publicar: cuándo se verá, o qué falta para que se vea.
function cuandoSeVe(pantalla) {
  const senal = senalDe(pantalla.id);
  if (!televisores[pantalla.id]) return 'Falta vincularlo';
  if (!senal.viva) return 'Apagado: se verá cuando lo enciendan';
  return listaVigente(estado, pantalla.id)?.motivo === 'siempre' ? 'Se verá apenas se descargue' : 'Se verá cuando termine lo programado';
}

// Pregunta en qué televisores se muestra lo elegido y lo pone ahí.
async function elegirTelevisores(medioIds, problemas = []) {
  if (!medioIds.length || !estado.pantallas.length) return;
  const uno = medioIds.length === 1;
  const queEs = uno ? `“${estado.medios.find((m) => m.id === medioIds[0]).nombre}”` : `estos ${medioIds.length} archivos`;
  const datos = await preguntar(html`
    <h2>¿Dónde quieres mostrar ${queEs}?</h2>
    <div class="tira">${medioIds.slice(0, 4).map((id) => html`<img src="${estado.medios.find((m) => m.id === id).mini}" alt="">`)}${medioIds.length > 4 && html`<span>+${medioIds.length - 4}</span>`}</div>
    ${problemas.map((p) => html`<p class="nota">${p}</p>`)}
    <fieldset><legend>Televisores</legend>
      <div class="fichas">${estado.pantallas.map((p) => html`
        <label class="ficha"><input type="checkbox" name="pantallas" value="${p.id}">${p.nombre}${p.sede && `, ${p.sede}`}</label>`)}
      </div>
    </fieldset>
    <fieldset><legend>¿Qué pasa con lo que ya muestran?</legend>
      <div class="fichas">
        <label class="ficha"><input type="radio" name="modo" value="agregar" checked>Se suma a lo que hay</label>
        <label class="ficha"><input type="radio" name="modo" value="solo">Se muestra solo esto</label>
      </div>
    </fieldset>
    <p class="nota">Los días que no trabajas se sigue viendo la lista que elegiste para esos días.</p>`,
  'Mostrar ahí', { cancelar: 'Ahora no', validar: (d) => d.getAll('pantallas').length ? '' : 'Elige al menos un televisor.' });
  if (!datos) return avisar(`${uno ? 'Quedó guardado' : 'Quedaron guardados'} en tu contenido.`);

  const ids = datos.getAll('pantallas');
  if (!(await cambiar((e) => mostrarEn(e, medioIds, ids, datos.get('modo'))))) return;
  await celebrar({
    titulo: uno ? 'Publicado' : `${medioIds.length} archivos publicados`,
    texto: ids.length === 1 ? 'El televisor recibe el cambio solo. No hay que hacer nada en el local.' : 'Los televisores reciben el cambio solos. No hay que hacer nada en el local.',
    detalles: estado.pantallas.filter((p) => ids.includes(p.id)).map((p) => [p.nombre, cuandoSeVe(p)]),
  });
}

// Convertir puede tardar: lo que se agregue mientras tanto espera su turno.
let turno = Promise.resolve();
function subirYElegir(archivos) {
  turno = turno.then(async () => {
    const { nuevos, problemas } = await subirArchivos(archivos);
    await elegirTelevisores(nuevos.map((m) => m.id), problemas);
  }).catch((error) => avisarError(explicar(error)));
}

/* ---------- Programación ---------- */

const fichasDias = (elegidos) => ORDEN_DIAS.map((d) => html`
  <label class="ficha"><input type="checkbox" name="dias" value="${d}" ${marca(elegidos.includes(d) ? 'checked' : '')}>${mayuscula(DIAS[d])}</label>`);

const fichasTv = (solo) => estado.pantallas.map((p) => html`
  <label class="ficha"><input type="checkbox" name="pantallas" value="${p.id}" ${marca(!solo || p.id === solo ? 'checked' : '')}>${p.nombre}</label>`);

const frase = (dias) => unir(ORDEN_DIAS.filter((d) => dias.includes(d)).map((d) => DIAS[d]));

function describirLibre(r) {
  if (r.tipo === 'semana') return `Cada ${frase(r.dias)}`;
  const completa = (clave) => fechaDe(clave).toLocaleDateString('es', { day: 'numeric', month: 'long' });
  if (r.desde === r.hasta) return `El ${completa(r.desde)}`;
  const mismoMes = r.desde.slice(0, 7) === r.hasta.slice(0, 7);
  return `Del ${mismoMes ? fechaDe(r.desde).getDate() : completa(r.desde)} al ${completa(r.hasta)}`;
}

const TONOS = ['#e53afc', '#2be7f6', '#8f83ff', '#ff8fc7', '#7fd1ff', '#c9a2ff'];
const tonoDe = (listaId) => { const i = estado.listas.findIndex((l) => l.id === listaId); return i < 0 ? 'transparent' : TONOS[i % TONOS.length]; };

function vistaProgramacion() {
  if (!estado.pantallas.length || !estado.listas.length) {
    return html`<section class="panel"><h2>Programación</h2><p>Primero necesitas al menos un televisor y una lista con contenido.</p></section>`;
  }
  const hoy = momentoActual(estado);
  const semana = Array.from({ length: 7 }, (_, i) => new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + i));
  return html`
    <section class="suelto">
      <h2 class="grande">Lo que se verá los próximos 7 días</h2>
      <div class="desplaza">
        <table class="semana">
          <thead><tr><th scope="col">Televisor</th>${semana.map((d, i) => html`<th scope="col">${i ? mayuscula(DIAS[d.getDay()]) : 'Hoy'} ${d.getDate()}</th>`)}</tr></thead>
          <tbody>
            ${estado.pantallas.map((p) => html`
              <tr><th scope="row">${p.nombre}</th>
                ${semana.map((d) => {
                  const tramos = tramosDelDia(estado, p.id, d);
                  return html`<td class="${tramos.some((t) => t.motivo === 'libre') ? 'libre' : ''}">
                    ${tramos.map((t) => html`<div class="tramo" style="--tono: ${tonoDe(t.listaId)}">${tramos.length > 1 && html`<span class="hora">${t.desde ? horaDe(t.desde) : 'Al empezar el día'}</span>`}${t.listaId ? nombreLista(t.listaId) : 'Nada'}</div>`)}
                  </td>`;
                })}
              </tr>`)}
          </tbody>
        </table>
      </div>
      <p class="nota">En amarillo, los días que no trabajas.</p>
    </section>

    <div class="columnas reglamento">
    <section class="panel">
      <div class="titular">
        <h2>Días que no trabajas</h2>
        <p class="nota">Elige una lista y se repetirá sola todo el día, sin que tengas que entrar.</p>
      </div>
      ${estado.libres.length > 0 && html`
        <ul class="reglas libres">
          ${estado.libres.map((r) => html`
            <li data-llave="regla-${r.id}"><span><strong>${describirLibre(r)}</strong>: ${nombreLista(r.listaId)}, en ${nombresTv(r.pantallas)}.</span>
            <button class="enlace" data-accion="quitar-libre" data-id="${r.id}">Quitar</button></li>`)}
        </ul>`}
      <form class="formulario" data-formulario="libre">
        <fieldset><legend>¿Cuándo no trabajas?</legend>
          <div class="fichas">
            <label class="ficha"><input type="radio" name="tipo" value="semana" checked data-cambio="tipo-libre">Todas las semanas</label>
            <label class="ficha"><input type="radio" name="tipo" value="fechas" data-cambio="tipo-libre">Festivos o vacaciones</label>
          </div>
        </fieldset>
        <fieldset data-solo="semana"><legend>Días</legend><div class="fichas">${fichasDias([6, 0])}</div></fieldset>
        <div class="fila" data-solo="fechas" hidden>
          <label class="campo">Desde<input type="date" name="desde" value="${claveFecha(hoy)}"></label>
          <label class="campo">Hasta<input type="date" name="hasta" value="${claveFecha(hoy)}"></label>
        </div>
        <fieldset><legend>Televisores</legend><div class="fichas">${fichasTv()}</div></fieldset>
        <div class="fila">
          <label class="campo">Lista que se repetirá<select name="listaId">${opcionesLista()}</select></label>
          <button class="boton principal">Guardar días libres</button>
        </div>
      </form>
    </section>

    <section class="panel">
      <div class="titular">
        <h2>Horarios de los días que trabajas</h2>
        <p class="nota">Opcional. Sirve para cambiar de lista a cierta hora; el resto del día se ve la lista de siempre.</p>
      </div>
      ${estado.franjas.length > 0 && html`
        <ul class="reglas">
          ${estado.franjas.map((r) => html`
            <li data-llave="regla-${r.id}"><span><strong>${mayuscula(frase(r.dias))}, de ${horaDe(minutosDe(r.desde))} a ${horaDe(minutosDe(r.hasta))}</strong>: ${nombreLista(r.listaId)}, en ${nombresTv(r.pantallas)}.</span>
            <button class="enlace" data-accion="quitar-franja" data-id="${r.id}">Quitar</button></li>`)}
        </ul>`}
      <form class="formulario" data-formulario="franja">
        <fieldset><legend>Días</legend><div class="fichas">${fichasDias([1, 2, 3, 4, 5])}</div></fieldset>
        <fieldset><legend>Televisores</legend><div class="fichas">${fichasTv()}</div></fieldset>
        <div class="fila">
          <label class="campo">Desde<input type="time" name="desde" value="11:00" required></label>
          <label class="campo">Hasta<input type="time" name="hasta" value="14:00" required></label>
          <label class="campo">Lista<select name="listaId">${opcionesLista()}</select></label>
          <button class="boton principal">Guardar horario</button>
        </div>
      </form>
    </section>
    </div>`;
}

/* ---------- Clientes (solo el administrador) ---------- */

// Para abrir WhatsApp: un celular de Colombia escrito sin indicativo lleva el 57.
const paraWhatsApp = (telefono) => { const n = telefono.replace(/\D/g, ''); return n.length === 10 ? `57${n}` : n; };

const vistaPedidos = () => pedidos.length > 0 && html`
    <section class="panel">
      <div class="titular">
        <h2>${pedidos.length === 1 ? 'Un pedido por atender' : `${pedidos.length} pedidos por atender`}</h2>
        <p class="nota">Escríbeles, confirma el pago y actívalos aquí. Reciben acceso al instante.</p>
      </div>
      <ul class="reglas">
        ${pedidos.map((p) => { const yaEsta = clientes.some((c) => c.correo === p.correo); return html`
          <li data-llave="pedido-${p.correo}"><span><strong>${p.negocio}</strong>, ${p.ciudad}<br><span class="nota">${describirPlan(p)}. ${p.correo}. ${yaEsta ? 'Ya es cliente.' : ''}</span></span>
          <span class="acciones">
            <a class="enlace" href="https://wa.me/${paraWhatsApp(p.telefono)}" target="_blank" rel="noopener">WhatsApp ${p.telefono}</a>
            ${!yaEsta && html`<button class="enlace" data-accion="activar-prueba" data-id="${p.correo}">Dar ${DIAS_PRUEBA} días gratis</button>`}
            <button class="enlace" data-accion="registrar-pago" data-id="${p.correo}">Registrar pago</button>
            <button class="enlace" data-accion="descartar-pedido" data-id="${p.correo}">Descartar</button>
          </span></li>`; })}
      </ul>
    </section>`;

function vistaClientes() {
  return html`${vistaPedidos()}
    <section class="panel">
      <div class="titular">
        <h2>Clientes con acceso</h2>
        <p class="nota">Cada uno entra con su cuenta de Google y solo ve sus propios televisores.</p>
      </div>
      <ul class="reglas">
        ${clientes.map((c) => html`
          <li data-llave="cliente-${c.correo}"><span><strong>${c.plan?.negocio || c.correo}</strong>${c.admin && ', administrador'}
            <br><span class="nota">${c.plan ? `${c.plan.negocio ? `${c.correo}. ` : ''}${describirPlan(c.plan)}. ${c.plan.hasta < Date.now() ? 'Venció' : 'Pagado hasta'} el ${fechaCorta(c.plan.hasta)}.` : 'Sin límite ni vencimiento.'}</span></span>
          ${!c.admin && html`<span class="acciones"><button class="enlace" data-accion="registrar-pago" data-id="${c.correo}">Registrar pago</button>
            <button class="enlace" data-accion="quitar-cliente" data-id="${c.correo}">Quitar acceso</button></span>`}</li>`)}
      </ul>
      <form class="fila" data-formulario="cliente">
        <label class="campo">Correo de Google del cliente<input type="email" name="correo" required maxlength="120" placeholder="nombre@gmail.com"></label>
        <button class="boton principal">Dar acceso</button>
      </form>
    </section>`;
}

/* ---------- Cuenta: todo lo que no es de uso diario ---------- */

const opcion = (direccion, titulo, detalle) => html`<li><a href="${direccion}"><strong>${titulo}</strong><span class="nota">${detalle}</span></a></li>`;

// El plan de quien entró. En la app de Android se dice hasta cuándo va, sin precio ni enlace.
function opcionPlan() {
  const { plan } = acceso;
  const hasta = plan && `${plan.hasta < Date.now() ? 'Venció' : 'Va hasta'} el ${fechaCorta(plan.hasta)}.`;
  if (EN_APP) return plan && html`<p>Plan para ${cuantosTv(plan.televisores)}. ${hasta}</p>`;
  if (estado && !plan) return false; // Entra sin límite ni vencimiento.
  return html`<ul class="opciones">${plan ? opcion('#planes', 'Mi plan', `${describirPlan(plan)}. ${hasta}`)
    : pedido ? opcion('#planes', 'Mi pedido', 'Estamos activando tu cuenta.')
      : opcion('#planes', 'Precios', `Pide una prueba gratis de ${DIAS_PRUEBA} días.`)}</ul>`;
}

function vistaCuenta() {
  const tieneAlgo = estado && [estado.pantallas, estado.medios, estado.listas].some((cosas) => cosas.length);
  return html`
    <section class="columnas">
      <div class="panel">
        <div class="titular">
          <h2>Tu cuenta</h2>
          <p class="correo">${usuario.email}</p>
          ${acceso.admin && html`<p class="nota">Administrador</p>`}
        </div>
        ${opcionPlan()}
        <div class="fila">
          <button class="boton" data-accion="salir">Salir</button>
          ${!estado && html`<button class="boton" data-accion="ir" data-vista="televisores">Volver</button>`}
        </div>
      </div>
      <div class="panel">
        <h2>Ayuda y documentos</h2>
        <ul class="opciones">
          ${opcion('#tutorial', 'Tutorial', 'Practica paso a paso, sin cambiar tus televisores.')}
          ${opcion('#guia', 'Guía escrita', 'Cómo se hace cada cosa y las dudas más comunes.')}
          ${opcion('condiciones.html', 'Condiciones', 'Las reglas del servicio.')}
          ${opcion('privacidad.html', 'Privacidad', 'Qué datos guardamos y para qué.')}
        </ul>
      </div>
    </section>
    <section class="panel">
      <h2>Borrar</h2>
      <ul class="opciones borrar">
        ${tieneAlgo && html`<li><button data-accion="borrar-todo"><strong>Borrar todo y empezar de cero</strong><span class="nota">Se van tus televisores, listas, horarios y archivos. Sigues entrando con tu cuenta.</span></button></li>`}
        ${opcion('privacidad.html#borrar-cuenta', 'Eliminar mi cuenta', 'Se borran tu cuenta y todos tus datos. Se pide por correo.')}
      </ul>
    </section>`; // Google exige que eliminar la cuenta se pueda pedir desde la app.
}

/* ---------- Entrada y dibujo general ---------- */

function pintarCabecera() {
  $('nav').hidden = !estado;
  $('nav [data-vista=clientes]').hidden = !acceso.admin;
  // Quien ya entró encuentra en Cuenta el tutorial, los precios y lo del pie.
  for (const enlace of document.querySelectorAll('.enlaces a, .pie a')) enlace.hidden = Boolean(usuario) !== (enlace.hash === '#cuenta');
  if (EN_APP) $('.enlaces [data-vista=planes]').hidden = true;
  const activa = usuario && conDireccion(vista) ? 'cuenta' : vista;
  for (const boton of document.querySelectorAll('.cabecera [data-vista]')) {
    if (boton.dataset.vista === activa) boton.setAttribute('aria-current', 'page');
    else boton.removeAttribute('aria-current');
  }
}

// La portada es el cubo del logo: la estrella de arriba manda el cambio y los televisores de las dos caras lo muestran a la vez.
const IMAGENES = ['promo-molida', 'precios-del-dia', 'fin-de-semana'];
const muestraTv = (primera, turno) => html`
  <div class="cubo-tv" style="--turno: ${turno}">${IMAGENES.map((_, i) => html`<img src="ejemplos/${IMAGENES[(primera + i) % 3]}.png" alt="" style="--orden: ${i}">`)}</div>`;

const cubo = () => html`
  <div class="cubo" aria-hidden="true">
    <svg viewBox="0 0 206 119"><defs><linearGradient id="del-cubo"><stop offset="0" stop-color="#e53afc"/><stop offset=".5" stop-color="#6c78ff"/><stop offset="1" stop-color="#04f3fa"/></linearGradient></defs>
      <g fill="none" stroke="url(#del-cubo)" stroke-width="1.600" stroke-linejoin="round">
        <path class="cubo-borde" pathLength="1" d="M103 2 203 59.700 103 117.500 3 59.700z"/><path class="cubo-onda" d="M103 2 203 59.700 103 117.500 3 59.700z"/>
        <path class="cubo-borde" pathLength="1" d="M103 21 170 59.700 103 98.500 36 59.700z" opacity=".55"/>
      </g>
      <g transform="translate(103 59.700) scale(.683 .533) translate(-230.500 -129)"><path class="cubo-estrella" d="${ESTRELLA}"/></g>
    </svg>
    <div class="cubo-cara izquierda">${muestraTv(0, 1)}${muestraTv(1, 3)}</div>
    <div class="cubo-cara derecha">${muestraTv(1, 2)}${muestraTv(0, 4)}</div>
  </div>`;

let tinta = null;
// Se apaga al salir de la portada, para que no gaste batería donde no se ve.
async function moverTinta() {
  const lienzo = $('.tinta');
  if (tinta?.lienzo === lienzo) return;
  tinta?.control?.parar();
  tinta = lienzo && { lienzo };
  if (!lienzo || quieto.matches) return;
  await import('./liquido.js').catch(() => {}); // Sin él, la portada queda con su luz fija.
  if (lienzo.isConnected && window.Liquido) tinta.control = window.Liquido.iniciar(lienzo, { contenedor: lienzo.parentElement, ajustes: { intensidad: 0.16, corriente: 0.5, techo: 0.42 } });
}

const vistaPortada = () => html`
  <section class="portada">
    <canvas class="tinta" aria-hidden="true"></canvas>
    <div class="portada-texto">
      <h2>Los televisores de tu negocio, al día desde el celular</h2>
      <p>Sube tus promociones y precios, elige en qué pantalla se ven y a qué hora. En el local solo encienden los televisores.</p>
      <div class="fila">
        <button class="boton principal" data-accion="entrar">Entrar con Google</button>
        <a class="boton" href="#tutorial">Ver cómo funciona</a>
      </div>
      <p class="portada-nota">${!EN_APP && html`¿Todavía no tienes cuenta? <a href="#planes">Pruébala ${DIAS_PRUEBA} días gratis</a>. `}<a href="tv.html">Este aparato es una pantalla del local</a></p>
    </div>
    ${cubo()}
  </section>
  <ul class="ventajas">
    <li><strong>Un cambio, todas las pantallas</strong>Cambia un televisor, una sede o todos a la vez.</li>
    <li><strong>Cada lista a su hora</strong>Programa horarios, fines de semana y festivos.</li>
    <li><strong>Sigue sin internet</strong>Cada televisor guarda su contenido y lo repite.</li>
  </ul>`;

const partirCodigo = (codigo) => `${codigo.slice(0, 3)} ${codigo.slice(3)}`.trimEnd();
// Lo que sirve de un código escrito o pegado; también entiende el enlace del QR. Las letras son las de pantalla.js: sin I, O, 0 ni 1.
const limpiarCodigo = (texto) => (texto.match(/#tv=(\w{6})/i)?.[1] ?? texto).toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, '').slice(0, 6);

// Quien escanea el QR en el local no siempre es quien maneja las pantallas: le puede mandar el enlace.
const mandarCodigo = () => {
  const enlace = new URL(`./#tv=${porVincular}`, location).href;
  const texto = `Para vincular el televisor ${partirCodigo(porVincular)} abre este enlace antes de 15 minutos: ${enlace}`;
  return html`<p class="nota">¿Las pantallas las maneja otra persona? Mándale el enlace y lo termina desde donde esté. Sirve por unos 15 minutos.</p>
    <a class="boton" href="https://wa.me/?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener">Enviar por WhatsApp</a>`;
};

const vistaInvitacion = () => html`
  <section class="panel entrada">${logo()}
    <h2>Vincular el televisor ${partirCodigo(porVincular)}</h2>
    <p>Entra con la cuenta de Google con la que manejas tus pantallas.</p>
    <button class="boton principal" data-accion="entrar">Entrar con Google</button>
    ${mandarCodigo()}
  </section>`;

let dibujada = null; // La sección que está en pantalla: solo se animan los cambios dentro de la misma.

// Lo que se ve antes de tener acceso: entrar, esperar o pedir permiso.
function pintarEntrada(...partes) {
  entrada = partes;
  if (aparte) return;
  if (seVe(vista)) return dibujar();
  const [titulo, detalle, boton] = entrada;
  pintarCabecera();
  const cargando = !detalle && !boton;
  if (cargando && $('.cargando .hexa')) { $('.cargando h2').textContent = titulo; return; }
  dibujada = null;
  $('#vista').innerHTML = pintar(boton?.[0] === 'entrar' ? (porVincular ? vistaInvitacion() : vistaPortada())
    : cargando ? html`<section class="cargando">${logo('carga')}<h2>${titulo}</h2></section>`
      : html`<section class="panel entrada">${logo()}<h2>${titulo}</h2>${detalle && html`<p>${detalle}</p>`}
        ${boton && html`<button class="boton principal" data-accion="${boton[0]}">${boton[1]}</button>`}
        ${!['salir', 'recargar'].includes(boton?.[0]) && html`<button class="enlace" data-accion="salir">Usar otra cuenta</button>`}
        ${porVincular && mandarCodigo()}
      </section>`);
  moverTinta();
  if (!cargando) dispatchEvent(new Event('pagina-lista'));
}

const VISTAS = {
  televisores: vistaTelevisores,
  contenido: vistaContenido,
  programacion: vistaProgramacion,
  clientes: vistaClientes,
  guia: () => vistaGuia(html, { dentro: Boolean(estado), direccionTv: DIRECCION_TV }),
  planes: () => vistaPlanes(html, marca, { eleccion, usuario, plan: acceso.plan, pedido, datos: { ...acceso.plan, ...borrador } }),
  cuenta: vistaCuenta,
};

let relojEstreno;
function dibujar() {
  if (!seVe(vista)) return;
  pintarCabecera();
  if (dibujada !== vista && !aparte) { // La primera vez que se abre una sección, sus partes entran una tras otra y los televisores se prenden.
    $('#vista').classList.add('estreno');
    clearTimeout(relojEstreno);
    relojEstreno = setTimeout(() => $('#vista').classList.remove('estreno'), 1600);
  }
  redibujarCon($('#vista'), pintar(VISTAS[vista]()), dibujada === vista && !aparte, () => { if (estado) pintarEnVivo(); });
  dibujada = vista;
  moverTinta();
  dispatchEvent(new Event('pagina-lista')); // La entrada animada ya puede abrirse.
}

// Cambia de sección con una transición, hacia el lado que corresponde en el menú.
function irA(nueva) {
  const orden = Object.keys(VISTAS);
  const sentido = orden.indexOf(nueva) < orden.indexOf(vista) ? -1 : 1;
  vista = nueva;
  transitar(() => {
    redibujar();
    scrollTo(0, 0);
  }, sentido);
}

const redibujar = () => (seVe(vista) ? dibujar() : pintarEntrada(...entrada));

/* ---------- Práctica: el tutorial usa la página de verdad sin tocar la cuenta ---------- */

const nubeDePractica = {
  async cambiarEstado(cambio) {
    const copia = structuredClone(estado);
    cambio(copia);
    return copia;
  },
  async vincular(codigo, pantallaId) {
    if (codigo !== CODIGO_PRACTICA) return false;
    const { listaBase } = estado.pantallas.find((p) => p.id === pantallaId);
    const senal = (faltan) => { televisores = { [pantallaId]: [{ tv: 'practica', visto: Date.now(), listaId: listaBase, faltan }] }; };
    senal(2);
    dibujar();
    setTimeout(() => { if (aparte && televisores[pantallaId]) { senal(0); pintarEnVivo(); } }, 2500);
    return true;
  },
};

const practica = {
  ver: () => ({ estado, vista, televisores }),
  cambiar: (cambio) => cambiar(cambio),
  foto: () => structuredClone({ estado, vista, televisores, listaAbierta }),
  reponer: (foto) => { ({ estado, vista, televisores, listaAbierta } = structuredClone(foto)); dibujar(); },
  empezar() {
    ocultarAviso(); // El “Deshacer” de la cuenta no puede tocar la práctica, ni al revés.
    aparte ??= { estado, televisores, vista, listaAbierta, diaSimulado };
    modo.practica = true;
    nube = nubeDePractica;
    diaSimulado = null;
    this.reponer({ estado: ESTADO_VACIO, vista: 'televisores', televisores: {}, listaAbierta: null });
  },
  terminar() {
    ocultarAviso();
    const lo = aparte;
    aparte = null;
    modo.practica = false;
    nube = cuenta;
    ({ estado, televisores, vista, listaAbierta, diaSimulado } = lo);
    if (estado) poner(estado);
    redibujar();
    scrollTo(0, 0);
  },
};

const recorrido = crearRecorrido({ html, pintar, practica, direccionTv: DIRECCION_TV });

// Lo que cambia al seguir un enlace de la página o al volver con Atrás.
function seguirDireccion() {
  if (location.hash === '#tutorial') {
    if (!subiendo) return recorrido.abrir();
    limpiarDireccion();
    return avisar('Espera a que termine de subir tu archivo y vuelve a abrir el tutorial.');
  }
  recorrido.cerrar();
  porVincular = codigoEnDireccion() ?? porVincular;
  const nueva = DIRECCIONES[location.hash];
  if (nueva && !conDireccion(vista)) vistaAnterior = vista;
  irA(nueva ?? (conDireccion(vista) ? vistaAnterior : vista));
  atenderEnlace();
}
addEventListener('hashchange', seguirDireccion);

/* ---------- Vincular ---------- */

const tvNuevo = (e, id) => ({ id, nombre: `Televisor ${e.pantallas.length + 1}`, sede: '', listaBase: e.listas[0]?.id ?? null, ahora: null });
const cabeOtro = () => aparte || !acceso.plan || estado.pantallas.length < acceso.plan.televisores;

// Sigue con el código que venía en la dirección, cuando ya se sabe qué televisores hay libres.
function atenderEnlace() {
  if (!porVincular || !estado || !sabeVinculados || aparte || $('#dialogo').open) return;
  const codigo = porVincular;
  porVincular = null;
  if (codigoEnDireccion()) limpiarDireccion();
  elegirParaVincular(codigo);
}

// Ya se tiene el código: falta saber cuál de los televisores de la cuenta es.
async function elegirParaVincular(codigo) {
  const opciones = estado.pantallas.filter((p) => !televisores[p.id]).map((p) => [p.id, `${p.nombre}${p.sede && `, ${p.sede}`}`]);
  if (cabeOtro()) opciones.push(['nuevo', opciones.length ? 'Es uno nuevo' : 'Un televisor nuevo']);
  if (!opciones.length) return avisarError(`Ya usas ${cuantosTv(acceso.plan.televisores)}, los de tu plan. Para vincular este, desvincula otro primero.`);
  let id;
  const hecho = await preguntar(html`
    <h2>¿Cuál televisor es este?</h2>
    <p>En su pantalla debe salir <strong>${partirCodigo(codigo)}</strong>. Si ves otro código, no lo vincules.</p>
    <fieldset><legend>Televisor</legend>
      <div class="fichas">${opciones.map(([valor, nombre]) => html`
        <label class="ficha"><input type="radio" name="pantalla" value="${valor}" ${marca(opciones.length === 1 ? 'checked' : '')}>${nombre}</label>`)}
      </div>
    </fieldset>`, 'Vincular', {
    cancelar: 'Ahora no',
    validar: (d) => (d.get('pantalla') ? '' : 'Elige cuál es.'),
    async hacer(d) {
      const esNuevo = d.get('pantalla') === 'nuevo';
      id = esNuevo ? nuevoId() : d.get('pantalla');
      let fallo;
      try {
        if (esNuevo) await aplicar((e) => { e.pantallas.push(tvNuevo(e, id)); });
        fallo = await nube.vincular(codigo, id) ? '' : 'Este código ya se usó o venció. Escanea el que sale ahora en el televisor.';
      } catch (error) {
        fallo = explicar(error);
      }
      if (fallo && esNuevo) await aplicar((e) => { e.pantallas = e.pantallas.filter((p) => p.id !== id); }).catch(() => {});
      return fallo;
    },
  });
  if (!hecho) return;
  dibujar();
  await contarVinculo(id);
}

function contarVinculo(id) {
  const { nombre, listaBase } = estado.pantallas.find((p) => p.id === id);
  return celebrar({
    titulo: `${nombre} quedó vinculado`,
    texto: listaBase ? 'Ya está descargando su contenido. Sigue funcionando aunque después se vaya el internet.' : 'Elige su lista de siempre para que empiece a mostrar contenido.',
    detalles: [['Lista de siempre', nombreLista(listaBase)]],
  });
}

const NO_CONTESTO = 'Ese televisor no contestó. Revisa que esté encendido y abre allá TV Solutions.';

/* ---------- Acciones ---------- */

const tvDe = (nodo) => nodo.closest('[data-tv]').dataset.tv;
const enTv = (id, cambio) => (e) => { const p = e.pantallas.find((x) => x.id === id); if (p) cambio(p); };
const enLista = (cambio) => (e) => { const l = e.listas.find((x) => x.id === listaAbierta); if (l) cambio(l, e); };

function mover(id, paso) {
  return cambiar(enLista((l, e) => {
    // Se ordena sobre los elementos visibles; los que perdieron su archivo se descartan.
    const visibles = elementosDe(e, l.id).map(({ medio, ...resto }) => resto);
    const i = visibles.findIndex((x) => x.id === id);
    const j = i + paso;
    if (i < 0 || j < 0 || j >= visibles.length) return;
    [visibles[i], visibles[j]] = [visibles[j], visibles[i]];
    l.elementos = visibles;
  }));
}

// Miniaturas de lo que trae una lista, para ver qué se va a mostrar antes de confirmarlo.
function tiraDe(listaId) {
  const elementos = elementosDe(estado, listaId);
  return html`${elementos.slice(0, 4).map((e) => html`<img src="${e.medio.mini}" alt="${e.medio.nombre}">`)}${elementos.length > 4 && html`<span>+${elementos.length - 4}</span>`}
    <span class="nota">${elementos.length ? `Dura ${duracionLista(elementos)} y se repite.` : 'Esta lista está vacía.'}</span>`;
}

// Recuerda lo que cada televisor tenía puesto a mano, para poder deshacer.
function volverAhora() {
  const antes = new Map(estado.pantallas.map((p) => [p.id, p.ahora]));
  return (e) => { for (const p of e.pantallas) if (antes.has(p.id)) p.ahora = antes.get(p.id); };
}

const acciones = {
  async entrar() {
    try {
      await entrar();
    } catch (error) {
      if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(error.code)) return;
      console.error(error);
      avisarError(error.code === 'auth/popup-blocked'
        ? 'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes de esta página e inténtalo otra vez.'
        : 'No se pudo entrar. Revisa tu internet e inténtalo otra vez.');
    }
  },
  async salir() {
    if (subiendo && !(await confirmar({
      titulo: '¿Salir sin terminar?', texto: 'Hay un archivo subiendo. Si sales ahora, se pierde y tendrás que subirlo otra vez.', boton: 'Salir', peligro: true,
    }))) return;
    await salir();
  },
  recargar: () => location.reload(),
  ir: (b) => {
    if (conDireccion(vista)) limpiarDireccion();
    irA(b.dataset.vista);
  },
  async ejemplo(b) {
    b.disabled = true;
    try {
      await cargarEjemplo(subirArchivos, cambiar, acceso.plan?.televisores);
      avisar('Listo. Pulsa “Ver aquí” en un televisor.', { tipo: 'listo' });
    } catch (error) {
      avisarError(explicar(error));
    }
    dibujar();
  },
  'nueva-tv'() {
    if (!cabeOtro()) {
      return avisar(`Tu plan es para ${cuantosTv(acceso.plan.televisores)}.${EN_APP ? '' : ' Para agregar más, cámbialo en “Cuenta”.'}`);
    }
    return cambiar((e) => { e.pantallas.push(tvNuevo(e, nuevoId())); });
  },
  'abrir-tv': (b) => {
    const id = tvDe(b);
    open(`tv.html?${new URLSearchParams({ tv: id, ...(diaSimulado && { dia: diaSimulado }) })}`, `tv-${id}`, 'width=960,height=540');
  },
  async vincular(b) {
    const id = tvDe(b);
    const { nombre } = estado.pantallas.find((p) => p.id === id);
    const hecho = await preguntar(html`
      <h2>Vincular ${nombre}</h2>
      <ol class="pasos">
        <li>En el televisor abre la app TV Solutions, o el navegador en <strong>${DIRECCION_TV}</strong></li>
        <li>Escribe aquí el código que aparece en la pantalla, o escanea su QR con la cámara del celular.</li>
      </ol>
      ${hayCast() && !aparte && html`<button class="boton" type="button" data-accion="buscar-tv">Buscar en este wifi</button>`}
      <label class="campo">Código<input name="codigo" class="codigo" required autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" placeholder="ABC 234"></label>`, 'Vincular', {
      async hacer(datos) {
        const codigo = limpiarCodigo(datos.get('codigo'));
        try {
          if (codigo.length === 6 && await nube.vincular(codigo, id)) return '';
          return 'Ese código no sirve o ya venció. Escribe el que se ve ahora en el televisor.';
        } catch (error) {
          return explicar(error);
        }
      },
    });
    if (hecho && !aparte) await contarVinculo(id);
  },
  // Con Google Cast el televisor manda su código: se escribe en el cuadro abierto, como lo haría la persona.
  async 'buscar-tv'(b) {
    const { form } = b;
    const contar = (texto) => { $('.error', form).textContent = texto; };
    contar('');
    b.setAttribute('aria-busy', 'true');
    const vinculo = await preguntarAlTelevisor().catch((error) => { console.error(error); contar(NO_CONTESTO); });
    b.removeAttribute('aria-busy');
    if (!vinculo || !form.isConnected || !$('#dialogo').open) return;
    if (vinculo === 'si') return contar('Ese televisor ya está vinculado. Para usarlo aquí, desvincúlalo primero.');
    form.elements.codigo.value = partirCodigo(vinculo);
    form.requestSubmit();
  },
  async 'abrir-en-tv'() {
    const vinculo = await trabajando(preguntarAlTelevisor()).catch((error) => { console.error(error); avisarError(NO_CONTESTO); });
    if (vinculo === 'si') avisar('Listo. TV Solutions quedó abierta en ese televisor.', { tipo: 'listo' });
    else if (vinculo) await elegirParaVincular(vinculo);
  },
  async desvincular(b) {
    const id = tvDe(b);
    const { nombre } = estado.pantallas.find((p) => p.id === id);
    if (!(await confirmar({
      titulo: `¿Desvincular ${nombre}?`,
      texto: 'Alguien en el local tendrá que mandarte un código nuevo para volver a usarlo.',
      detalles: [['En el televisor', 'Se borra su contenido y sale un código'], ['Aquí', 'No se borra nada']],
      boton: 'Desvincular', peligro: true,
    }))) return;
    await intentar(() => Promise.all((televisores[id] ?? []).map((t) => nube.desvincular(t.tv))), `${nombre} quedó desvinculado.`);
  },
  async 'quitar-tv'(b) {
    const id = tvDe(b);
    const { nombre } = estado.pantallas.find((p) => p.id === id);
    const reglas = [...estado.libres, ...estado.franjas].filter((r) => r.pantallas.includes(id)).length;
    if (!(await confirmar({
      titulo: `¿Quitar ${nombre}?`,
      detalles: [
        ['En el televisor', televisores[id] ? 'Se borra su contenido y sale un código' : 'No está vinculado'],
        ['Días libres y horarios', reglas ? `Sale de ${reglas === 1 ? '1 regla' : `${reglas} reglas`}` : 'No está en ninguno'],
        ['Listas y archivos', 'No se borran'],
      ],
      boton: 'Quitar', peligro: true,
    }))) return;
    const aparatos = televisores[id] ?? [];
    const bien = await cambiar((e) => {
      e.pantallas = e.pantallas.filter((p) => p.id !== id);
      for (const grupo of ['libres', 'franjas']) {
        for (const r of e[grupo]) r.pantallas = r.pantallas.filter((p) => p !== id);
        e[grupo] = e[grupo].filter((r) => r.pantallas.length);
      }
    }, `${nombre} se quitó.`);
    if (bien) await intentar(() => Promise.all(aparatos.map((t) => nube.desvincular(t.tv))));
  },
  async 'cambiar-ahora'(b) {
    const id = b.closest('[data-tv]')?.dataset.tv; // Desde una tarjeta es ese televisor; desde el resumen, todos.
    if (!estado.listas.some((l) => elementosDe(estado, l.id).length)) return avisar('Primero crea una lista con contenido.');
    const datos = await preguntar(html`
      <h2>${id ? `Cambiar ${estado.pantallas.find((p) => p.id === id).nombre} ahora` : 'Cambiar varios a la vez'}</h2>
      <fieldset ${marca(estado.pantallas.length > 1 ? '' : 'hidden')}><legend>Televisores</legend><div class="fichas">${fichasTv(id)}</div></fieldset>
      <label class="campo">Lista<select name="listaId" data-cambio="previa">${opcionesLista()}</select></label>
      <div class="tira" id="previa">${tiraDe(estado.listas[0].id)}</div>
      <label class="campo">¿Por cuánto tiempo?
        <select name="horas"><option value="1">1 hora</option><option value="3">3 horas</option><option value="hoy" selected>Lo que queda del día</option></select>
      </label>
      <p class="nota">Después vuelve solo a lo programado.</p>`, 'Mostrar ahora', {
      validar: (d) => (!d.getAll('pantallas').length ? 'Elige al menos un televisor.' : elementosDe(estado, d.get('listaId')).length ? '' : 'Esa lista está vacía. Agrégale contenido primero.'),
    });
    if (!datos) return;
    diaSimulado = null; // Este cambio es para hoy de verdad.
    const ahora = new Date();
    const medianoche = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), 23, 59, 59).getTime();
    const hasta = datos.get('horas') === 'hoy' ? medianoche : Math.min(medianoche, ahora.getTime() + Number(datos.get('horas')) * 3600000);
    const ids = datos.getAll('pantallas');
    await cambiar((e) => {
      for (const p of e.pantallas) if (ids.includes(p.id)) p.ahora = { listaId: datos.get('listaId'), hasta };
    }, `“${nombreLista(datos.get('listaId'))}” va para ${nombresTv(ids)}.`, volverAhora());
  },
  'todos-programado': () => cambiar((e) => { for (const p of e.pantallas) p.ahora = null; }, 'Todos volvieron a lo programado.', volverAhora()),
  'quitar-ahora': (b) => cambiar(enTv(tvDe(b), (p) => { p.ahora = null; }), 'El televisor volvió a lo programado.', volverAhora()),

  'abrir-lista': (b) => { listaAbierta = b.dataset.id; dibujar(); },
  async 'nueva-lista'() {
    const datos = await preguntar(html`<h2>Nueva lista</h2><label class="campo">Nombre<input name="nombre" required maxlength="40" placeholder="Fin de semana"></label>`, 'Crear lista');
    const nombre = datos?.get('nombre').trim();
    if (!nombre) return;
    listaAbierta = nuevoId();
    await cambiar((e) => { e.listas.push({ id: listaAbierta, nombre, elementos: [] }); });
  },
  async 'borrar-lista'() {
    const id = listaAbierta;
    const usos = [
      ...estado.pantallas.filter((p) => p.listaBase === id || p.ahora?.listaId === id).map((p) => p.nombre),
      ...(estado.libres.some((r) => r.listaId === id) ? ['los días que no trabajas'] : []),
      ...(estado.franjas.some((r) => r.listaId === id) ? ['los horarios'] : []),
    ];
    if (!(await confirmar({
      titulo: `¿Borrar “${nombreLista(id)}”?`,
      texto: usos.length ? 'Esos lugares se quedarán sin esta lista.' : 'No se puede deshacer.',
      detalles: [['Se usa en', usos.length ? unir(usos) : 'Ningún televisor'], ['Videos e imágenes', 'No se borran']],
      boton: 'Borrar lista', peligro: true,
    }))) return;
    await cambiar((e) => {
      e.listas = e.listas.filter((l) => l.id !== id);
      e.libres = e.libres.filter((r) => r.listaId !== id);
      e.franjas = e.franjas.filter((r) => r.listaId !== id);
      for (const p of e.pantallas) {
        if (p.listaBase === id) p.listaBase = null;
        if (p.ahora?.listaId === id) p.ahora = null;
      }
    }, 'Lista borrada.');
  },
  agregar: (b) => cambiar(enLista((l, e) => {
    const medio = e.medios.find((m) => m.id === b.dataset.id);
    l.elementos.push({ id: nuevoId(), medioId: medio.id, segundos: medio.tipo === 'imagen' ? 10 : null });
  })),
  'elegir-tv': (b) => elegirTelevisores([b.dataset.id]),
  'subir-elemento': (b) => mover(b.dataset.id, -1),
  'bajar-elemento': (b) => mover(b.dataset.id, 1),
  'quitar-elemento'(b) {
    const abierta = listaAbierta;
    const [quitar, reponer] = sacar((e) => e.listas.find((l) => l.id === abierta)?.elementos, b.dataset.id);
    return cambiar(quitar, 'Salió de la lista.', reponer);
  },
  async 'borrar-medio'(b) {
    const medio = estado.medios.find((m) => m.id === b.dataset.id);
    const usos = estado.listas.filter((l) => l.elementos.some((x) => x.medioId === medio.id)).map((l) => l.nombre);
    if (!(await confirmar({
      titulo: `¿Borrar “${medio.nombre}”?`,
      texto: 'También se borra de los televisores. No se puede deshacer.',
      detalles: [['Sale de', usos.length ? unir(usos) : 'No está en ninguna lista'], ['Espacio que libera', pesar(medio.peso)]],
      boton: 'Borrar', peligro: true,
    }))) return;
    await intentar(() => nube.borrarArchivos([medio.id], () => cambiar((e) => {
      e.medios = e.medios.filter((m) => m.id !== medio.id);
      for (const l of e.listas) l.elementos = l.elementos.filter((x) => x.medioId !== medio.id);
    }, 'Borrado.')));
  },
  'quitar-libre'(b) {
    const [quitar, reponer] = sacar((e) => e.libres, b.dataset.id);
    return cambiar(quitar, 'Días libres quitados.', reponer);
  },
  'quitar-franja'(b) {
    const [quitar, reponer] = sacar((e) => e.franjas, b.dataset.id);
    return cambiar(quitar, 'Horario quitado.', reponer);
  },
  async 'borrar-todo'() {
    const aparatos = Object.values(televisores).flat();
    if (!(await confirmar({
      titulo: '¿Borrar todo?',
      texto: 'Las pantallas del local se quedan sin contenido. No se puede deshacer.',
      detalles: [
        ['Televisores', `${estado.pantallas.length} (${aparatos.length} vinculados)`],
        ['Listas', estado.listas.length],
        ['Horarios y días libres', estado.franjas.length + estado.libres.length],
        ['Videos e imágenes', `${estado.medios.length} (${pesar(estado.medios.reduce((t, m) => t + m.peso, 0))})`],
      ],
      boton: 'Borrar todo', peligro: true, escribir: 'BORRAR',
    }))) return;
    avisar('Borrando…', { segundos: 600 });
    await intentar(async () => {
      const bien = await nube.borrarArchivos(estado.medios.map((m) => m.id), () => cambiar((e) => Object.assign(e, structuredClone(ESTADO_VACIO))));
      if (!bien) return;
      await Promise.all(aparatos.map((t) => nube.desvincular(t.tv)));
      avisar('Se borró todo.', { tipo: 'listo' });
    });
  },
  'ver-planes': () => { location.hash = '#planes'; },
  'menos-tv': () => elegirCuantos(eleccion.televisores - 1),
  'mas-tv': () => elegirCuantos(eleccion.televisores + 1),
  'cambiar-pedido'() {
    eleccion = { televisores: pedido.televisores, periodo: pedido.periodo };
    borrador = pedido;
    pedido = null;
    dibujar();
  },
  async 'activar-prueba'(b) {
    const p = pedidos.find((x) => x.correo === b.dataset.id);
    const hasta = finDePrueba();
    const detalles = [['Negocio', p.negocio], ['Entra con', p.correo], ['Televisores', p.televisores], ['Gratis hasta', fechaCorta(hasta)]];
    if (!(await confirmar({ titulo: `¿Dar ${DIAS_PRUEBA} días gratis?`, detalles, boton: 'Dar acceso' }))) return;
    if (await intentar(() => activarPlan(p.correo, { ...p, hasta }, true))) await celebrar({ titulo: `${p.negocio} ya puede entrar`, texto: 'Escríbele para que entre con esa cuenta de Google.', detalles: detalles.slice(1) });
  },
  async 'registrar-pago'(b) {
    const correo = b.dataset.id;
    const cliente = clientes.find((c) => c.correo === correo);
    const suyo = pedidos.find((p) => p.correo === correo) ?? cliente?.plan ?? { televisores: 1, periodo: 'mes', negocio: '', ciudad: '', telefono: '' };
    const datos = await preguntar(html`
      <h2>Registrar pago de ${suyo.negocio || correo}</h2>
      <label class="campo">Televisores<input type="number" name="televisores" min="1" max="${MAXIMO_TV}" required value="${suyo.televisores}"></label>
      <label class="campo">Pagó<select name="periodo">${Object.entries(PERIODOS).map(([clave, nombre]) => html`<option value="${clave}" ${marca(clave === suyo.periodo ? 'selected' : '')}>${nombre}</option>`)}</select></label>
      <p class="nota">${cliente?.plan?.hasta > Date.now() ? `Se suma a lo que ya tiene, hasta el ${fechaCorta(cliente.plan.hasta)}.` : 'Empieza a contar hoy.'}</p>`, 'Revisar');
    if (!datos) return;
    const plan = { ...suyo, televisores: Number(datos.get('televisores')), periodo: datos.get('periodo') };
    plan.hasta = nuevoVencimiento(plan.periodo, cliente?.plan?.hasta);
    const detalles = [['Cliente', suyo.negocio || correo], ['Televisores', plan.televisores], ['Recibiste', pesos(totalDe(plan))], ['Queda pagado hasta', fechaCorta(plan.hasta)]];
    if (!(await confirmar({ titulo: '¿Registrar este pago?', texto: 'Comprueba primero que la plata ya entró.', detalles, boton: 'Registrar pago' }))) return;
    if (await intentar(() => activarPlan(correo, plan, !cliente))) await celebrar({ titulo: 'Pago registrado', detalles });
  },
  async 'descartar-pedido'(b) {
    const p = pedidos.find((x) => x.correo === b.dataset.id);
    if (!(await confirmar({ titulo: `¿Descartar el pedido de ${p.negocio}?`, texto: 'Se borran su nombre, ciudad y teléfono. Puede volver a pedirlo.', boton: 'Descartar', peligro: true }))) return;
    await intentar(() => borrarPedido(p.correo), 'Pedido descartado.');
  },
  async 'quitar-cliente'(b) {
    const correo = b.dataset.id;
    if (!(await confirmar({
      titulo: '¿Quitar el acceso?', detalles: [['Cliente', correo], ['Su cuenta', 'Ya no podrá entrar'], ['Sus televisores', 'Siguen mostrando lo último']],
      boton: 'Quitar acceso', peligro: true,
    }))) return;
    await intentar(() => quitarCliente(correo), 'Acceso quitado.');
  },
};

// En los precios se redibuja solo el valor, para no borrar lo que se esté escribiendo.
function elegirCuantos(cuantos) {
  eleccion.televisores = Math.min(MAXIMO_TV, Math.max(1, Math.round(cuantos) || 1));
  $('#cuantos-tv').value = eleccion.televisores;
  $('#calculo').innerHTML = pintar(vistaCalculo(html, eleccion));
}

const cambios = {
  'cuantos-tv': (c) => elegirCuantos(Number(c.value)),
  periodo: (c) => { eleccion.periodo = c.value; elegirCuantos(eleccion.televisores); },
  async 'tv-nombre'(c) {
    const id = tvDe(c);
    await guardarCampo(enTv(id, (p) => { p.nombre = c.value.trim() || p.nombre; }));
    c.value = estado.pantallas.find((p) => p.id === id).nombre;
  },
  'tv-sede': (c) => guardarCampo(enTv(tvDe(c), (p) => { p.sede = c.value.trim(); })),
  'tv-base'(c) {
    const id = tvDe(c);
    const { nombre, listaBase: antes } = estado.pantallas.find((p) => p.id === id);
    const nueva = c.value || null;
    return cambiar(enTv(id, (p) => { p.listaBase = nueva; }), nueva ? `La lista de siempre de ${nombre} es “${nombreLista(nueva)}”.` : `${nombre} quedó sin lista de siempre.`, enTv(id, (p) => { p.listaBase = antes; }));
  },
  'tv-sonido'(c) {
    const id = tvDe(c);
    const { nombre } = estado.pantallas.find((p) => p.id === id);
    const suena = c.checked;
    return cambiar(enTv(id, (p) => { p.sonido = suena; }), suena ? `${nombre} va con sonido. El volumen se cambia con su control.` : `${nombre} quedó sin sonido.`, enTv(id, (p) => { p.sonido = !suena; }));
  },
  previa: (c) => { $('#previa').innerHTML = pintar(tiraDe(c.value)); },
  subir: (c) => subirYElegir([...c.files]),
  async 'nombre-lista'(c) {
    await guardarCampo(enLista((l) => { l.nombre = c.value.trim() || l.nombre; }));
    c.value = nombreLista(listaAbierta);
    $('.pestanas [aria-pressed=true]').textContent = c.value;
  },
  async segundos(c) {
    c.value = Math.min(600, Math.max(3, Math.round(Number(c.value)) || 10));
    await guardarCampo(enLista((l) => { l.elementos.find((x) => x.id === c.dataset.id).segundos = Number(c.value); }));
    const elementos = elementosDe(estado, listaAbierta);
    $('#dura').textContent = duracionLista(elementos);
    elementos.forEach((e, i) => { $('.vuelta').children[i].style.flexGrow = Math.max(1, Math.round(segundosDe(e) || 1)); });
  },
  'tipo-libre': (c) => {
    for (const parte of c.form.querySelectorAll('[data-solo]')) parte.hidden = parte.dataset.solo !== c.value;
  },
  simular: (c) => {
    diaSimulado = c.value || null;
    poner(estado);
    dibujar();
    avisar(diaSimulado ? 'Aquí y en “Ver aquí” verás lo de ese día. Los televisores no cambian.' : 'De vuelta a hoy.');
  },
};

const formularios = {
  libre(datos) {
    const regla = { id: nuevoId(), tipo: datos.get('tipo'), pantallas: datos.getAll('pantallas'), listaId: datos.get('listaId') };
    if (regla.tipo === 'semana') {
      regla.dias = datos.getAll('dias').map(Number);
      if (!regla.dias.length) return 'Elige al menos un día.';
    } else {
      regla.desde = datos.get('desde');
      regla.hasta = datos.get('hasta');
      if (!regla.desde || !regla.hasta) return 'Escribe las dos fechas.';
      if (regla.hasta < regla.desde) return 'La fecha final va después de la inicial.';
    }
    return ['libres', regla];
  },
  franja(datos) {
    const regla = { id: nuevoId(), dias: datos.getAll('dias').map(Number), pantallas: datos.getAll('pantallas'), listaId: datos.get('listaId'), desde: datos.get('desde'), hasta: datos.get('hasta') };
    if (!regla.dias.length) return 'Elige al menos un día.';
    if (regla.hasta <= regla.desde) return 'La hora final va después de la inicial.';
    return ['franjas', regla];
  },
};

// Mientras una acción no termina, volver a pulsar el mismo botón no la repite.
const enCurso = new WeakSet();
async function unaVez(nodo, accion) {
  if (enCurso.has(nodo)) return;
  enCurso.add(nodo);
  try {
    await accion();
  } finally {
    enCurso.delete(nodo);
  }
}

document.addEventListener('click', (evento) => {
  const boton = evento.target.closest('[data-accion]');
  if (boton) unaVez(boton, () => acciones[boton.dataset.accion](boton));
});

document.addEventListener('change', (evento) => {
  const control = evento.target.closest('[data-cambio]');
  if (control) cambios[control.dataset.cambio](control);
});

// El código se acomoda solo mientras se escribe o se pega: mayúsculas, el espacio de la mitad y nada que no pueda llevar.
document.addEventListener('input', ({ target: campo }) => {
  if (!campo.matches('input.codigo')) return;
  const escrito = campo.value;
  const codigo = partirCodigo(limpiarCodigo(escrito));
  $('.error', campo.form).textContent = /[IO01]/i.test(escrito) && !/#tv=/i.test(escrito) ? 'Los códigos no llevan I, O, 0 ni 1. Mira otra vez la pantalla.' : '';
  if (codigo === escrito) return; // Sin tocarlo de más: algunos teclados de celular repiten letras.
  const antes = limpiarCodigo(escrito.slice(0, campo.selectionStart)).length;
  campo.value = codigo;
  campo.setSelectionRange(antes + (antes > 3), antes + (antes > 3)); // Para corregir una letra del medio sin que el cursor salte.
});

document.addEventListener('submit', (evento) => {
  const nombre = evento.target.dataset.formulario;
  if (!nombre) return;
  evento.preventDefault();
  unaVez(evento.target, () => enviar(nombre, new FormData(evento.target)));
});

async function enviar(nombre, datos) {
  if (nombre === 'cliente') return darAcceso(datos.get('correo').trim().toLowerCase());
  if (nombre === 'pedido') return enviarPedido(datos);
  let resultado = formularios[nombre](datos);
  if (Array.isArray(resultado)) {
    const [grupo, regla] = resultado;
    if (!regla.pantallas.length) resultado = 'Elige al menos un televisor.';
    else if (!elementosDe(estado, regla.listaId).length) resultado = 'Esa lista está vacía. Agrégale contenido primero.';
    else return cambiar((e) => { e[grupo].push(regla); }, grupo === 'libres' ? 'Días libres guardados.' : 'Horario guardado.', (e) => { e[grupo] = e[grupo].filter((r) => r.id !== regla.id); });
  }
  avisarError(resultado);
}

async function darAcceso(correo) {
  if (clientes.some((c) => c.correo === correo)) return avisarError('Ese correo ya tiene acceso.');
  if (!(await confirmar({
    titulo: '¿Dar acceso a este correo?', texto: 'Revisa que esté bien escrito: quien tenga esa cuenta de Google podrá entrar.',
    detalles: [['Correo', correo], ['Vencimiento', 'Ninguno'], ['Límite de televisores', 'Ninguno']], boton: 'Dar acceso',
  }))) return;
  await intentar(() => agregarCliente(correo), `Listo. ${correo} ya puede entrar.`);
}

async function enviarPedido(datos) {
  const texto = (campo) => datos.get(campo).trim();
  const nuevo = { ...eleccion, negocio: texto('negocio'), ciudad: texto('ciudad'), telefono: texto('telefono') };
  if (!nuevo.negocio || !nuevo.ciudad) return avisarError('Escribe el nombre del negocio y la ciudad.');
  if (nuevo.telefono.replace(/\D/g, '').length < 7 || !/^[\d +().-]+$/.test(nuevo.telefono)) return avisarError('Revisa el número de WhatsApp: escribe solo el número, completo.'); // Lo mismo exige firestore.rules.
  if (!(await confirmar({
    titulo: '¿Enviar este pedido?',
    detalles: [['Negocio', `${nuevo.negocio}, ${nuevo.ciudad}`], ['Te escribimos al', nuevo.telefono], ['Televisores', nuevo.televisores], ['Valor', `${pesos(totalDe(nuevo))} ${nuevo.periodo === 'ano' ? 'al año' : 'al mes'}`], ['Entras con', usuario.email]],
    boton: 'Enviar pedido', cancelar: 'Corregir',
  }))) return;
  if (!(await intentar(() => guardarPedido(usuario.email, nuevo)))) return;
  pedido = nuevo;
  dibujar();
  scrollTo(0, 0);
}

for (const tipo of ['dragover', 'dragleave', 'drop']) {
  document.addEventListener(tipo, (evento) => {
    const zona = evento.target.closest?.('#soltar');
    if (tipo !== 'dragleave') evento.preventDefault(); // Evita que el navegador abra el archivo soltado fuera de la zona.
    zona?.classList.toggle('encima', tipo === 'dragover');
    if (zona && tipo === 'drop') subirYElegir([...evento.dataTransfer.files]);
  });
}

/* ---------- Arranque ---------- */

let dejarDeEscuchar = [];

alCambiarSesion(async (persona) => {
  for (const parar of dejarDeEscuchar) parar();
  dejarDeEscuchar = [];
  ocultarAviso(); // Un “Deshacer” de la cuenta anterior no puede caer en la siguiente.
  if (!aparte && $('#dialogo').open) $('#dialogo').close('no');
  recibir({ estado: null, televisores: {} });
  sabeVinculados = false;
  usuario = persona;
  acceso = { admin: false, plan: null };
  pedido = null;
  borrador = {};
  pedidos = [];
  clientes = [];
  vistaAnterior = 'televisores';
  const abierta = (aparte ?? { vista }).vista;
  if (!conDireccion(abierta) || (abierta === 'cuenta' && !persona)) recibir({ vista: 'televisores' });
  if (!persona && location.hash === '#cuenta') limpiarDireccion();
  if (!persona) return pintarEntrada('Entra para manejar tus pantallas', 'Usa la cuenta de Google con la que te dieron acceso.', ['entrar', 'Entrar con Google']);

  pintarEntrada('Abriendo tus pantallas…');
  try {
    const permiso = await abrirCuenta(persona);
    if (usuario !== persona) return; // Salió mientras cargaba.
    const vencido = permiso?.plan && Date.now() > permiso.plan.hasta + DIAS_GRACIA * 86400000;
    if (!permiso || permiso.plan) pedido = await miPedido(persona.email).catch(() => null);
    if (usuario !== persona) return;
    if (!permiso) {
      if (EN_APP && !pedido) return pintarEntrada('Esta cuenta no tiene acceso', `Entraste como ${persona.email}. Usa la cuenta de Google con la que te registraron.`, ['salir', 'Usar otra cuenta']);
      return pedido
        ? pintarEntrada('Estamos activando tu cuenta', `Recibimos tu pedido para ${pedido.negocio}. Te escribimos al WhatsApp ${pedido.telefono}.`, !EN_APP && ['ver-planes', 'Ver mi pedido'])
        : pintarEntrada('Todavía no tienes cuenta', `${persona.email} no tiene acceso. Pide una prueba gratis, o entra con la cuenta de Google con la que te registraron.`, ['ver-planes', 'Ver precios y pedir cuenta']);
    }
    acceso = permiso;
    if (acceso.plan) eleccion = { televisores: acceso.plan.televisores, periodo: acceso.plan.periodo };
    if (vencido) return pintarEntrada('Tu plan venció', `Fue el ${fechaCorta(acceso.plan.hasta)}. Tus televisores siguen mostrando lo último que dejaste; al renovar vuelves a poder cambiarlo.`, !EN_APP && ['ver-planes', 'Renovar']);
  } catch (error) {
    console.error(error);
    return pintarEntrada('No se pudo abrir', 'Revisa tu internet e inténtalo otra vez.', ['recargar', 'Volver a intentar']);
  }

  prepararCast(() => { if (estado) dibujar(); });
  const sinPermiso = () => {
    recibir({ estado: null });
    pintarEntrada('Se perdió la conexión con tu cuenta', 'Vuelve a cargar la página.', ['recargar', 'Volver a cargar']);
  };
  let primera = true;
  dejarDeEscuchar.push(
    alCambiarEstado((nuevo) => {
      if (aparte) recibir({ estado: nuevo });
      else {
        poner(nuevo);
        dibujar();
      }
      if (!primera) return;
      primera = false;
      limpiarRestos(nuevo).catch((error) => console.warn('No se pudo limpiar', error));
      if (!nuevo.pantallas.length && !nuevo.medios.length && !conDireccion(vista) && !porVincular && !recorrido.visto()) recorrido.abrir(); // Quien empieza de cero lo ve una vez.
      atenderEnlace();
    }, sinPermiso),
    alCambiarTelevisores((nuevos) => {
      const antes = Object.keys(televisores).sort().join();
      recibir({ televisores: nuevos });
      sabeVinculados = true;
      if (!estado || aparte) return;
      if (vista === 'televisores' && antes !== Object.keys(nuevos).sort().join()) dibujar();
      else pintarEnVivo();
      atenderEnlace();
    }),
  );
  if (acceso.admin) {
    dejarDeEscuchar.push(
      alCambiarClientes((nuevos) => { clientes = nuevos; if (vista === 'clientes') dibujar(); }),
      alCambiarPedidos((nuevos) => { pedidos = nuevos; if (vista === 'clientes') dibujar(); }),
    );
  }
});

animarLogos();
pintarCabecera();
if (location.hash === '#tutorial') seguirDireccion();
setInterval(() => { if (estado) pintarEnVivo(); }, 15000);
const verConexion = () => { $('#sin-internet').hidden = navigator.onLine; };
addEventListener('offline', verConexion);
addEventListener('online', () => { verConexion(); avisar('Volvió el internet.', { tipo: 'listo' }); });
verConexion();

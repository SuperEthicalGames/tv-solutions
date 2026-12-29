// Piezas de la interfaz: plantillas seguras, logo, avisos, cuadros de confirmación y animaciones.

export const $ = (selector, raiz = document) => raiz.querySelector(selector);
export const quieto = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- Plantillas ---------- */

// Todo lo que se pone en una plantilla se escapa. Solo pasa como código lo que salió de html`` o de marca():
// se comprueba la clase y no una propiedad, para que un dato guardado en la nube no pueda hacerse pasar por código.
class Codigo {
  constructor(texto) { this.texto = texto; }
}
export const marca = (texto) => new Codigo(texto);
const escapar = (v) => String(v).replace(/[&<>"'`]/g, (c) => `&#${c.charCodeAt(0)};`);
export const pintar = (v) => (v == null || v === false ? '' : Array.isArray(v) ? v.map(pintar).join('') : v instanceof Codigo ? v.texto : escapar(v));
export const html = (partes, ...valores) => marca(partes.reduce((t, p, i) => t + p + (i < valores.length ? pintar(valores[i]) : ''), ''));

/* ---------- Logo ---------- */

// El hexágono del logo, en líneas. pathLength permite dibujarlo trazo a trazo desde los estilos.
const TRAZOS = [
  'M224 70 146 118v22l78 47v-24l-55-35 55-35z',
  'm146 158 78 48v64l-78-48v-22l59 37v-21l-59-36z',
  'm237 70 78 48v22l-78 47v-24l55-35-55-35z',
  'm315 158-78 48v64l78-48v-22l-59 37v-21l59-36z',
];
export const ESTRELLA = 'M230.500 104q3.500 21.500 30 25-26.500 3.500-30 25-3.500-21.500-30-25 26.500-3.500 30-25z';
const degradado = (id) => html`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="146" y1="150" x2="315" y2="190"><stop offset="0" stop-color="#e53afc"/><stop offset=".5" stop-color="#6c78ff"/><stop offset="1" stop-color="#04f3fa"/></linearGradient>`;

let logos = 0;
/** El logo que se mueve. `modo`: sello (se dibuja una vez) o carga (se dibuja y se borra mientras algo abre). Los movimientos están en css/marca.css. */
export function logo(modo = 'sello') {
  const id = `del-logo-${++logos}`; // Cada uno con su degradado: si se borra el que lo tiene, los demás se quedarían sin color.
  return html`
  <svg class="hexa hexa-${modo}" viewBox="126 66 209 209" aria-hidden="true"><defs>${degradado(id)}</defs>
    <g fill="url(#${id})" stroke="url(#${id})" stroke-linejoin="round"><g class="hexa-bandas">${TRAZOS.map((d, i) => html`<path pathLength="1" style="--i:${i}" d="${d}"/>`)}</g><path class="hexa-estrella" stroke="none" d="${ESTRELLA}"/></g>
  </svg>`;
}

/** Cambia por el logo que se mueve las imágenes marcadas con data-logo. Sin JavaScript queda el logo quieto. */
export function animarLogos(raiz = document) {
  for (const imagen of raiz.querySelectorAll('img[data-logo]')) {
    const molde = document.createElement('template');
    molde.innerHTML = pintar(logo());
    imagen.replaceWith(molde.content.firstElementChild);
  }
}

// Emblema de los cuadros: el contorno del hexágono con un signo adentro.
const SIGNOS = {
  listo: 'm32 51 13 13 24-27',
  peligro: 'M50 30v25M50 67v1',
  duda: 'M40 41c0-14 21-14 21 0 0 8-11 8-11 17M50 69v1',
};
export const emblema = (tipo) => html`
  <svg class="emblema ${tipo}" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="del-emblema" x1="0" y1="0" x2="1" y2=".3"><stop offset="0" stop-color="#e53afc"/><stop offset=".5" stop-color="#6c78ff"/><stop offset="1" stop-color="#04f3fa"/></linearGradient></defs>
    <path class="emblema-borde" pathLength="1" d="M50 4 90 27v46L50 96 10 73V27z"/><path class="emblema-signo" pathLength="1" d="${SIGNOS[tipo]}"/>
  </svg>`;

/* ---------- Avisos ---------- */

let relojAviso;
/**
 * Mensaje corto abajo de la página. `tipo`: listo, error o avance. `parte` (0 a 1) dibuja una barra.
 * `deshacer` agrega el botón para echar atrás lo que se acaba de hacer.
 */
export function avisar(texto, { tipo = '', parte, deshacer, segundos = Math.max(deshacer ? 8 : 5, texto.length / 12) } = {}) { // Los largos duran lo que se tarda en leerlos.
  const caja = $('#aviso');
  if (tipo === 'avance' && caja.dataset.tipo === 'avance' && caja.classList.contains('visible')) {
    $('.aviso-texto', caja).textContent = texto; // Mientras avanza solo cambia el número, sin volver a entrar.
  } else {
    caja.dataset.tipo = tipo;
    caja.innerHTML = pintar(html`<span class="aviso-signo" aria-hidden="true"></span><span class="aviso-texto">${texto}</span>${deshacer && html`<button type="button">Deshacer</button>`}<i class="aviso-barra"></i>`);
    $('button', caja)?.addEventListener('click', () => { ocultarAviso(); deshacer(); });
  }
  $('.aviso-barra', caja).style.transform = `scaleX(${parte ?? 0})`;
  caja.classList.add('visible');
  clearTimeout(relojAviso);
  relojAviso = setTimeout(ocultarAviso, segundos * 1000);
}
export const ocultarAviso = () => $('#aviso').classList.remove('visible');

/* ---------- Cuadros ---------- */

export const modo = { practica: false }; // Durante el tutorial los cuadros no bloquean: la máscara va por encima.

/**
 * Muestra un cuadro y devuelve los datos del formulario, o null si se cancela.
 * `validar` devuelve el problema, o vacío si todo está bien.
 * `hacer` corre con el cuadro abierto: si devuelve un problema se muestra ahí mismo y la persona puede corregir.
 */
export function preguntar(contenido, boton, { cancelar = 'Cancelar', validar = () => '', hacer, peligro = false } = {}) {
  const dialogo = $('#dialogo');
  dialogo.className = peligro ? 'peligro' : '';
  dialogo.innerHTML = pintar(html`
    <form method="dialog">${contenido}
      <p class="error" role="alert"></p>
      <div class="dialogo-botones">
        ${cancelar && html`<button class="boton" type="button">${cancelar}</button>`}
        <button class="boton principal" value="si">${boton}</button>
      </div>
    </form>`);
  $('h2', dialogo)?.setAttribute('id', 'dialogo-titulo');
  const formulario = $('form', dialogo);
  const principal = $('.principal', dialogo);
  let ocupado = false;
  const contar = (problema) => { $('.error', dialogo).textContent = problema; };
  $('.dialogo-botones [type=button]', dialogo)?.addEventListener('click', () => dialogo.close('no'));

  formulario.addEventListener('submit', async (evento) => {
    const datos = new FormData(formulario);
    const problema = ocupado ? '' : validar(datos);
    if (problema || hacer || ocupado) evento.preventDefault();
    if (ocupado) return;
    contar(problema);
    if (problema || !hacer) return;
    ocupado = true;
    principal.setAttribute('aria-busy', 'true');
    const fallo = await hacer(datos);
    ocupado = false;
    principal.removeAttribute('aria-busy');
    if (!formulario.isConnected || !dialogo.open) return;
    if (fallo) contar(fallo);
    else dialogo.close('si');
  });

  dialogo.returnValue = 'no';
  if (modo.practica) dialogo.show();
  else dialogo.showModal();
  if (peligro) ($('input', dialogo) ?? $('.boton', dialogo)).focus(); // Lo que no se puede deshacer no queda a un Enter de distancia.
  return new Promise((listo) => {
    dialogo.addEventListener('close', () => listo(dialogo.returnValue === 'si' ? new FormData(formulario) : null), { once: true });
  });
}

const cuerpo = (tipo, { titulo, texto, detalles = [] }) => html`
  <div class="confirma">${emblema(tipo)}
    <h2>${titulo}</h2>
    ${texto && html`<p>${texto}</p>`}
  </div>
  ${detalles.length > 0 && html`<dl class="detalles">${detalles.map(([nombre, valor]) => html`<div><dt>${nombre}</dt><dd>${valor}</dd></div>`)}</dl>`}`;

/**
 * Pide confirmar algo y muestra qué va a pasar. Devuelve verdadero o falso.
 * `escribir` es la palabra que hay que teclear cuando no hay vuelta atrás.
 */
export async function confirmar({ boton, cancelar, peligro = false, escribir, ...contenido }) {
  const datos = await preguntar(html`${cuerpo(peligro ? 'peligro' : 'duda', contenido)}
    ${escribir && html`<label class="campo">Para confirmar, escribe ${escribir}<input name="palabra" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>`}`, boton, {
    cancelar,
    peligro,
    validar: (d) => (!escribir || d.get('palabra').trim().toUpperCase() === escribir ? '' : `Escribe ${escribir} para continuar.`),
  });
  return Boolean(datos);
}

/** Cuenta que algo importante ya quedó hecho y qué sigue. */
export const celebrar = ({ boton = 'Listo', ...contenido }) => preguntar(cuerpo('listo', contenido), boton, { cancelar: '' });

/* ---------- Animaciones ---------- */

/** Pasa de una sección a otra. `sentido` es 1 si va hacia la derecha en el menú y -1 si vuelve. */
export function transitar(cambio, sentido = 1) {
  if (quieto.matches || modo.practica) return cambio();
  if (document.startViewTransition) {
    document.documentElement.style.setProperty('--sentido', sentido);
    const paso = document.startViewTransition(cambio);
    for (const parte of [paso.ready, paso.finished]) parte.catch(() => {}); // Si se cambia otra vez antes de terminar, se salta la animación.
    return;
  }
  cambio();
  $('#vista').animate([{ opacity: 0, transform: `translateX(${sentido * 20}px)` }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
}

const CURVA = 'cubic-bezier(.2, .8, .2, 1)';
const conLlave = (raiz) => new Map([...raiz.querySelectorAll('[data-llave]')].map((nodo) => [nodo.dataset.llave, nodo]));

/**
 * Vuelve a dibujar una zona. Lo que cambió de lugar se desliza desde donde estaba, lo nuevo aparece,
 * y quien usa el teclado sigue en el mismo botón. `completar` llena lo que falta antes de medir dónde quedó cada cosa.
 */
export function redibujarCon(raiz, codigo, animar = true, completar = () => {}) {
  const mover = animar && !quieto.matches;
  const antes = mover ? new Map([...conLlave(raiz)].map(([llave, nodo]) => [llave, nodo.getBoundingClientRect()])) : new Map();
  const activo = document.activeElement;
  const donde = raiz.contains(activo) && activo !== raiz && (activo.dataset.accion || activo.dataset.cambio)
    && { ...activo.dataset, tv: activo.closest('[data-tv]')?.dataset.tv };
  raiz.innerHTML = codigo;
  completar();

  if (donde) {
    const igual = (nodo) => ['accion', 'cambio', 'id'].every((k) => nodo.dataset[k] === donde[k]) && nodo.closest('[data-tv]')?.dataset.tv === donde.tv;
    [...raiz.querySelectorAll('[data-accion], [data-cambio]')].find(igual)?.focus({ preventScroll: true });
  }
  if (!antes.size) return;
  for (const [llave, nodo] of conLlave(raiz)) {
    const vieja = antes.get(llave);
    if (!vieja) {
      nodo.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: CURVA });
      continue;
    }
    const nueva = nodo.getBoundingClientRect();
    const [x, y] = [vieja.left - nueva.left, vieja.top - nueva.top];
    if (Math.abs(x) + Math.abs(y) > 1) nodo.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 300, easing: CURVA });
  }
}

let trabajos = 0;
/** Mientras algo se guarda en la nube corre una línea bajo la cabecera. */
export async function trabajando(tarea) {
  document.body.classList.toggle('ocupada', ++trabajos > 0);
  try {
    return await tarea;
  } finally {
    document.body.classList.toggle('ocupada', --trabajos > 0);
  }
}

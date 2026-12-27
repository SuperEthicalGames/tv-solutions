// Recorrido guiado: oscurece toda la página menos lo que toca usar y enseña el camino completo, paso a paso.
// Corre sobre la página de verdad, con una cuenta de práctica (ver "Práctica" en panel.js): no cambia ningún televisor.

export const CODIGO_PRACTICA = 'ABC234';
const PARTES = ['Contenido', 'Lista', 'Televisor', 'Programación'];

const $ = (selector) => document.querySelector(selector);
const dialogoAbierto = () => $('#dialogo').open;
const hayDosEnLista = ({ estado }) => new Set(estado.listas[0]?.elementos.map((e) => e.medioId)).size > 1;

const EJEMPLOS = [
  { id: 'p1', nombre: 'Promo de molida', tipo: 'imagen', mime: 'image/png', peso: 41000, trozos: 1, duracion: null, mini: 'ejemplos/promo-molida.png' },
  { id: 'p2', nombre: 'Parrillada', tipo: 'video', mime: 'video/mp4', peso: 33e6, trozos: 1, duracion: 50, mini: 'ejemplos/fin-de-semana.png' },
];

// en: lo que queda iluminado.  permite: lo que se puede tocar ahí (si falta, solo se mira).
// listo: cuándo pasa solo al siguiente.  hacer: lo que hace "Siguiente" por la persona.
const PASOS = (direccionTv, { pulsar, escribir, elegir, subir, cambiar }) => {
  const boton = (en, listo, resto) => ({ en, permite: en, listo, hacer: () => pulsar(en), ...resto });
  const iluminado = { permite: '#dialogo input, #dialogo label, #dialogo .principal', en: '#dialogo', enDialogo: true };
  return [
    {
      titulo: 'Aprende a usarla en 3 minutos',
      texto: 'Vas a hacer todo el camino: subir un video, armar una lista, vincular un televisor y dejarlo programado. Es una práctica con contenido de ejemplo. No cambia tus televisores.',
    },
    boton('nav [data-vista=contenido]', ({ vista }) => vista === 'contenido', {
      parte: 0, titulo: 'Entra a Contenido', texto: 'Aquí guardas los videos e imágenes que se verán en el local. Pulsa Contenido.',
    }),
    {
      parte: 0, titulo: 'Sube tus archivos', en: '#soltar', reemplaza: true, hacer: subir, listo: ({ estado }) => estado.medios.length > 0,
      texto: 'Arrástralos o elígelos desde el computador o el celular. Los videos sirven como salen del celular, de hasta 1 minuto. Pulsa el recuadro y subimos dos de ejemplo.',
    },
    boton('[data-accion=nueva-lista]', dialogoAbierto, {
      parte: 1, titulo: 'Crea una lista', texto: 'Una lista es lo que el televisor repite, en el orden que tú quieras. Pulsa “+ Nueva lista”.',
    }),
    {
      ...iluminado, parte: 1, titulo: 'Ponle un nombre', listo: ({ estado }) => estado.listas.length > 0,
      texto: 'Uno que reconozcas fácil, como “Promos de la semana”. Después pulsa “Crear lista”.',
      hacer: async () => { await escribir('#dialogo input', 'Promos de la semana'); await pulsar('#dialogo .principal'); },
    },
    {
      parte: 1, titulo: 'Agrega el contenido', en: '.medios', permite: '.medios [data-accion=agregar]', listo: hayDosEnLista,
      texto: 'Pulsa “Agregar a la lista” en los dos archivos.',
      async hacer({ estado }) {
        const puestos = estado.listas[0].elementos.map((e) => e.medioId);
        for (const { id } of EJEMPLOS.filter((m) => !puestos.includes(m.id))) await pulsar(`.medios [data-accion=agregar][data-id=${id}]`);
      },
    },
    {
      parte: 1, titulo: 'Ordena y elige cuánto dura', en: '.elementos', permite: '.elementos input, .elementos [data-accion=subir-elemento], .elementos [data-accion=bajar-elemento]',
      texto: 'Con las flechas cambias el orden, y en las imágenes eliges los segundos. Al terminar, la lista vuelve a empezar sola.',
    },
    boton('nav [data-vista=televisores]', ({ vista }) => vista === 'televisores', {
      parte: 2, titulo: 'Pasa a Televisores', texto: 'Desde aquí ves y controlas cada pantalla, aunque no estés en el local. Pulsa Televisores.',
    }),
    boton('[data-accion=nueva-tv]', ({ estado }) => estado.pantallas.length > 0, {
      parte: 2, titulo: 'Agrega un televisor', texto: 'Agrega uno por cada pantalla que tengas. Pulsa el botón.',
    }),
    {
      parte: 2, titulo: 'Ponle nombre y sede', en: '.tv-nombre', permite: '.tv-nombre',
      texto: 'Así sabes cuál es cuál. Escribe encima, o pulsa “Siguiente” y lo llenamos por ti.',
      async hacer({ estado }) {
        if (estado.pantallas[0].nombre === 'Televisor 1') await escribir('.tv-nombre input', 'Mostrador');
        if (!estado.pantallas[0].sede) await escribir('.tv-nombre input + input', 'Sede principal');
      },
    },
    boton('[data-accion=vincular]', dialogoAbierto, {
      parte: 2, titulo: 'Vincúlalo a tu cuenta', texto: `En el televisor se abre la app TV Solutions, o el navegador en ${direccionTv}, y aparece un código. Pulsa “Vincular televisor”.`,
    }),
    {
      ...iluminado, parte: 2, titulo: 'Escribe el código', codigo: true, listo: ({ televisores }) => Object.keys(televisores).length > 0,
      texto: 'Este sería tu televisor. En el de verdad sale también un QR: lo escaneas con el celular y no hay que escribir nada. Se hace una sola vez.',
      hacer: async () => { await escribir('#dialogo input', 'ABC 234'); await pulsar('#dialogo .principal'); },
    },
    {
      parte: 2, titulo: 'Ya está funcionando', en: '.tv-cristal',
      texto: 'El televisor descarga la lista y la repite, aunque después se vaya el internet. Aquí ves si está encendido, descargando o sin señal.',
    },
    {
      parte: 2, titulo: 'Su lista de siempre', en: '.tv .campo',
      texto: 'Es la que se ve cuando no hay nada programado. La cambias cuando quieras y el televisor se actualiza solo.',
    },
    {
      parte: 2, titulo: 'Para un cambio urgente', en: '.tv [data-accion=cambiar-ahora]',
      texto: '“Cambiar ahora” muestra otra lista por una hora, tres horas o el resto del día. Después vuelve sola a lo programado. Con varios televisores, puedes cambiarlos todos a la vez.',
    },
    boton('nav [data-vista=programacion]', ({ vista }) => vista === 'programacion', {
      parte: 3, titulo: 'Déjalo programado', texto: 'Para que el televisor cambie solo, sin que tengas que entrar. Pulsa Programación.',
    }),
    {
      parte: 3, titulo: 'Los días que no trabajas', en: '[data-formulario=libre]', permite: '[data-formulario=libre]', listo: ({ estado }) => estado.libres.length > 0,
      texto: 'Elige los días y la lista que se repetirá. Para practicar ya dejamos otra, “Fin de semana”. Pulsa “Guardar días libres”.',
      antes: ({ estado }) => estado.listas.length < 2 && cambiar((e) => {
        e.listas.push({ id: 'finde', nombre: 'Fin de semana', elementos: [{ id: 'f1', medioId: 'p2', segundos: null }] });
      }),
      hacer: async () => { await elegir('[data-formulario=libre] select', 'finde'); await pulsar('[data-formulario=libre] .principal'); },
    },
    {
      parte: 3, titulo: 'Los horarios', en: '[data-formulario=franja]', permite: '[data-formulario=franja]', listo: ({ estado }) => estado.franjas.length > 0,
      texto: 'Sirve para mostrar una lista a cierta hora, por ejemplo de 11 a 2. El resto del día se ve la lista de siempre. Pulsa “Guardar horario”.',
      hacer: async () => { await elegir('[data-formulario=franja] select', 'finde'); await pulsar('[data-formulario=franja] .principal'); },
    },
    {
      parte: 3, titulo: 'Revisa la semana', en: '.desplaza',
      texto: 'Aquí compruebas qué se verá cada día y a qué hora. En el local solo tienen que encender los televisores.',
    },
    {
      titulo: 'Listo, ya sabes usarla',
      texto: 'La práctica se borra al terminar y vuelves a lo tuyo. Puedes repetirla cuando quieras desde “Tutorial”, que al entrar queda en “Cuenta”.',
      final: true,
    },
  ];
};

export function crearRecorrido({ html, pintar, practica, direccionTv }) {
  const quieto = matchMedia('(prefers-reduced-motion: reduce)');
  const dedo = matchMedia('(pointer: coarse)');
  let corrida = null; // Cambia en cada apertura; así lo que quedó pendiente de una anterior no sigue.
  let raiz, mascara, anillo, mano, globo;
  let indice, fotos, solo, ocupado, pasando, limite, hueco, lugar, ultimo;

  const espera = (ms) => new Promise((listo) => { const mia = corrida; setTimeout(() => { if (corrida === mia) listo(); }, ms); });

  /* ---------- Lo que "Siguiente" hace por la persona ---------- */

  let propio = false;
  function tapado(nodo) {
    if (nodo.closest('.cabecera, dialog')) return false; // Están fijos: moverse no los destapa.
    const r = nodo.getBoundingClientRect();
    const g = globo.getBoundingClientRect();
    return r.top < 70 || r.bottom > innerHeight - 12 || (r.bottom > g.top && r.top < g.bottom && r.right > g.left && r.left < g.right);
  }
  async function llevarMano(nodo) {
    if (tapado(nodo)) {
      scrollBy({ top: nodo.getBoundingClientRect().top - innerHeight * 0.3, behavior: quieto.matches ? 'auto' : 'smooth' });
      await espera(500);
    }
    const r = nodo.getBoundingClientRect();
    mano.style.transform = `translate(${r.left + Math.min(r.width / 2, 140)}px, ${r.top + r.height / 2}px)`;
    mano.classList.add('visible');
    await espera(quieto.matches ? 150 : 600);
  }
  async function pulsar(selector) {
    const nodo = $(selector);
    if (!nodo) return;
    await llevarMano(nodo);
    mano.classList.add('pulsa');
    await espera(180);
    mano.classList.remove('pulsa');
    propio = true;
    nodo.click();
    propio = false;
    await espera(250);
  }
  async function escribir(selector, texto) {
    const nodo = $(selector);
    if (nodo.value.trim() && selector.startsWith('#dialogo')) return; // Ya escribió lo suyo.
    await llevarMano(nodo);
    nodo.value = '';
    for (const letra of texto) {
      nodo.value += letra;
      await espera(quieto.matches ? 0 : 45);
    }
    nodo.dispatchEvent(new Event('change', { bubbles: true }));
  }
  async function elegir(selector, valor) {
    const nodo = $(selector);
    await llevarMano(nodo);
    nodo.value = valor;
    await espera(400);
  }
  async function subir() {
    const estadoSubida = globo.querySelector('.rec-subida');
    estadoSubida.hidden = false;
    for (const medio of EJEMPLOS) {
      for (let parte = 0; parte <= 100; parte += 10) {
        estadoSubida.querySelector('span').textContent = `Subiendo “${medio.nombre}”, ${parte} %.`;
        estadoSubida.querySelector('progress').value = parte;
        await espera(70);
      }
    }
    await practica.cambiar((e) => { e.medios.push(...EJEMPLOS.map((m) => ({ ...m }))); });
  }

  const pasos = PASOS(direccionTv, { pulsar, escribir, elegir, subir, cambiar: practica.cambiar });
  const paso = () => pasos[indice];

  /* ---------- Avanzar y volver ---------- */

  async function siguiente() {
    if (ocupado || pasando) return;
    const actual = paso();
    if (actual.final) return cerrar();
    if (actual.hacer) {
      ocupado = true;
      raiz.classList.add('ocupado');
      await actual.hacer(practica.ver());
      mano.classList.remove('visible');
      raiz.classList.remove('ocupado');
      ocupado = false;
      limite = performance.now() + 4000; // Si algo no salió, solo lo intenta otra vez.
    }
    if (!actual.listo) mostrar(indice + 1);
  }

  function atras() {
    if (ocupado || pasando) return;
    let destino = indice - 1;
    while (pasos[destino].enDialogo) destino--; // Un cuadro ya cerrado se vuelve a abrir desde su botón.
    if (dialogoAbierto()) $('#dialogo').close('no');
    practica.reponer(fotos[destino]);
    fotos.length = destino;
    mostrar(destino);
  }

  async function mostrar(nuevo) {
    indice = nuevo;
    const actual = paso();
    await actual.antes?.(practica.ver());
    fotos[indice] = practica.foto();
    globo.innerHTML = pintar(html`
      <div class="rec-texto">
        ${actual.parte != null && html`<ol class="rec-partes" aria-hidden="true">
          ${PARTES.map((p, i) => html`<li class="${i < actual.parte ? 'hecha' : i === actual.parte ? 'actual' : ''}">${p}</li>`)}</ol>`}
        <h2>${actual.titulo}</h2>
        <p>${actual.texto}</p>
        ${actual.codigo && html`<div class="rec-tv"><span>Vincula este televisor</span><strong>ABC 234</strong></div>`}
        <div class="rec-subida" hidden><span></span><progress max="100" value="0"></progress></div>
        ${actual.final && html`<a href="#guia">Leer la guía escrita</a>`}
      </div>
      <div class="rec-botones">
        ${indice === 0 ? html`<button class="boton" data-rec="cerrar">Ahora no</button>`
          : html`<button class="boton" data-rec="${actual.final ? 'repetir' : 'atras'}">${actual.final ? 'Repetir' : 'Atrás'}</button>`}
        ${!actual.final && html`<button class="boton" data-rec="solo">${solo ? 'Pausar' : 'Verlo solo'}</button>`}
        <button class="boton principal" data-rec="siguiente">${actual.final ? 'Terminar' : indice ? 'Siguiente' : 'Empezar'}</button>
      </div>
      ${indice > 0 && !actual.final && html`<button class="rec-salir" data-rec="cerrar" aria-label="Salir del tutorial">✕</button>`}`);
    limite = performance.now() + 1800 + actual.texto.length * 48; // Lo que se tarda en leerlo, para "Verlo solo".
    if (actual.enDialogo && !dedo.matches) $('#dialogo input').focus();
    else globo.querySelector('[data-rec=siguiente]').focus({ preventScroll: true });
    acomodar();
  }

  /* ---------- Máscara ---------- */

  // Deja lo iluminado y el texto a la vista al mismo tiempo.
  function acomodar() {
    const nodo = paso().en && $(paso().en);
    if (!nodo || nodo.closest('.cabecera, dialog')) return scrollTo({ top: 0, behavior: quieto.matches ? 'auto' : 'smooth' });
    const r = nodo.getBoundingClientRect();
    const cabecera = $('.cabecera').getBoundingClientRect();
    const arriba = getComputedStyle($('.cabecera')).position === 'sticky' ? cabecera.height : 0;
    const libre = innerHeight - arriba - r.height - globo.offsetHeight - 40;
    scrollBy({ top: r.top - arriba - Math.max(16, libre / 2), behavior: quieto.matches ? 'auto' : 'smooth' });
  }

  function dondeVaElGlobo(meta) {
    const [ancho, alto] = [globo.offsetWidth, globo.offsetHeight];
    const [w, h] = [document.documentElement.clientWidth, innerHeight];
    const dentroX = (x) => Math.max(12, Math.min(w - ancho - 12, x));
    const dentroY = (y) => Math.max(12, Math.min(h - alto - 12, y));
    if (!meta) return { x: (w - ancho) / 2, y: (h - alto) / 2 };
    const centroX = dentroX(meta.x + meta.w / 2 - ancho / 2);
    const opciones = [
      { x: centroX, y: meta.y + meta.h + 16 },
      { x: meta.x + meta.w + 16, y: dentroY(meta.y) },
      { x: meta.x - ancho - 16, y: dentroY(meta.y) },
      { x: centroX, y: meta.y - alto - 16 },
    ];
    return opciones.find((o) => o.x >= 8 && o.x + ancho <= w - 8 && o.y >= 8 && o.y + alto <= h - 8) ?? { x: dentroX(w), y: h - alto - 12 };
  }

  function cuadro(ahora) {
    if (!corrida) return;
    requestAnimationFrame(cuadro);
    const suave = quieto.matches ? 1 : 1 - Math.exp(-Math.min(64, ahora - ultimo) / 110);
    ultimo = ahora;
    const nodo = paso().en && $(paso().en);
    const r = nodo?.getBoundingClientRect();
    const meta = r?.width ? { x: r.left - 8, y: r.top - 8, w: r.width + 16, h: r.height + 16 } : null;
    const destino = meta ?? { x: innerWidth / 2, y: innerHeight / 2, w: 0, h: 0 };
    hueco ??= { ...destino };
    const acercar = (cosa, fin) => { for (const k in fin) cosa[k] = Math.abs(fin[k] - cosa[k]) < 0.5 ? fin[k] : cosa[k] + (fin[k] - cosa[k]) * suave; };
    acercar(hueco, destino);
    const { x, y, w, h } = hueco;
    const e = Math.min(12, w / 2, h / 2);
    mascara.style.clipPath = `path(evenodd, "M0 0H${innerWidth}V${innerHeight}H0Z M${x + e} ${y}h${w - 2 * e}a${e} ${e} 0 0 1 ${e} ${e}v${h - 2 * e}a${e} ${e} 0 0 1 -${e} ${e}h-${w - 2 * e}a${e} ${e} 0 0 1 -${e} -${e}v-${h - 2 * e}a${e} ${e} 0 0 1 ${e} -${e}z")`;
    anillo.style.cssText = `transform: translate(${x}px, ${y}px); width: ${w}px; height: ${h}px;`;
    anillo.className = `rec-anillo${meta ? '' : ' oculto'}${paso().permite || paso().reemplaza ? ' toca' : ''}`;

    const sitio = dondeVaElGlobo(meta);
    lugar ??= { ...sitio };
    acercar(lugar, sitio);
    globo.style.transform = `translate(${lugar.x}px, ${lugar.y}px)`;

    if (!pasando && paso().listo?.(practica.ver())) {
      pasando = true;
      espera(ocupado ? 500 : 350).then(() => { pasando = false; mostrar(indice + 1); });
    } else if (solo && !ocupado && !pasando && !paso().final && ahora > limite) siguiente();
  }

  /* ---------- Solo se puede tocar lo iluminado ---------- */

  const permitido = (nodo) => Boolean(paso().permite && !ocupado && nodo.closest?.(paso().permite));

  function filtrar(evento) {
    if (propio || raiz.contains(evento.target) || permitido(evento.target)) return;
    evento.preventDefault();
    evento.stopImmediatePropagation();
    if (paso().reemplaza && evento.type !== 'dragover' && evento.target.closest?.(paso().en)) siguiente();
  }

  const botones = {
    siguiente,
    atras,
    cerrar: () => cerrar(),
    repetir: () => { practica.empezar(); fotos = []; mostrar(1); },
    solo(boton) {
      solo = !solo;
      boton.textContent = solo ? 'Pausar' : 'Verlo solo';
      if (solo) siguiente();
    },
  };

  function abrir() {
    if (corrida) return;
    corrida = new AbortController();
    const { signal } = corrida;
    practica.empezar();
    document.body.insertAdjacentHTML('beforeend', `
      <div class="recorrido">
        <div class="rec-mascara"></div><div class="rec-anillo oculto"></div>
        <section class="rec-globo" role="dialog" aria-label="Tutorial" aria-live="polite"></section>
        <svg class="rec-mano" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2l15 11-6.6 1 3.7 6.9-3 1.6-3.6-7L4 20z"/></svg>
      </div>`);
    raiz = document.body.lastElementChild;
    [mascara, anillo, globo, mano] = raiz.children;
    document.body.classList.add('en-recorrido');
    [fotos, solo, ocupado, pasando, hueco, lugar, ultimo] = [[], false, false, false, null, null, performance.now()];

    raiz.addEventListener('click', (evento) => {
      const boton = evento.target.closest('[data-rec]');
      if (boton) botones[boton.dataset.rec](boton);
    });
    for (const tipo of ['click', 'drop', 'dragover']) addEventListener(tipo, filtrar, { capture: true, signal });
    addEventListener('focusin', (evento) => {
      if (!raiz.contains(evento.target) && !permitido(evento.target)) globo.querySelector('[data-rec=siguiente]').focus({ preventScroll: true });
    }, { signal });
    addEventListener('keydown', (evento) => { if (evento.key === 'Escape') cerrar(); }, { signal });
    addEventListener('resize', acomodar, { signal });
    mostrar(0);
    requestAnimationFrame(cuadro);
  }

  function cerrar() {
    if (!corrida) return;
    corrida.abort();
    corrida = null;
    if (dialogoAbierto()) $('#dialogo').close('no');
    raiz.remove();
    document.body.classList.remove('en-recorrido');
    if (location.hash === '#tutorial') history.replaceState(null, '', location.pathname + location.search);
    localStorage.setItem('tutorial-visto', 'si');
    practica.terminar();
  }

  return { abrir, cerrar, visto: () => localStorage.getItem('tutorial-visto') === 'si' };
}

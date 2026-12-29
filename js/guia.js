// Guía escrita, para consultar después del tutorial. Se puede leer sin haber entrado, en la dirección terminada en #guia.
// Los dibujos usan los mismos estilos de la página, para que la persona reconozca lo que va a ver.

const ejemplo = (nombre) => `ejemplos/${nombre}.png`;

const dibujoSubir = (html) => html`
  <div class="soltar"><strong>Arrastra aquí tus archivos</strong><span class="boton">Elegir archivos</span></div>
  <div class="uso"><span class="nota">Subiendo “Promo del lunes”, 60 %.</span><progress max="100" value="60"></progress></div>`;

const dibujoLista = (html) => html`
  <div class="pestanas"><button aria-pressed="true">Promos de la semana</button><button>+ Nueva lista</button></div>
  <ol class="elementos">
    ${[['promo-molida', 'Promo de molida', '10 segundos'], ['precios-del-dia', 'Precios del día', '15 segundos']].map(([imagen, nombre, dura]) => html`
      <li class="elemento">
        <img src="${ejemplo(imagen)}" alt="" loading="lazy">
        <div><strong>${nombre}</strong><span class="nota">${dura}</span></div>
        <div class="orden"><button class="icono">↑</button><button class="icono">↓</button></div>
      </li>`)}
  </ol>`;

const dibujoVincular = (html) => html`
  <div class="tv-cristal"><p class="tv-codigo">Vincula este televisor<strong>ABC 234</strong></p></div>
  <label class="campo">Código<input class="codigo" value="ABC 234" readonly></label>
  <span class="boton principal">Vincular</span>`;

const dibujoProgramar = (html) => html`
  <ul class="reglas">
    <li><span><strong>Lunes a viernes, de 8:00 a 9:00</strong>: Precios del día.</span></li>
    <li><span><strong>Lunes a viernes, de 9:00 a 10:00</strong>: Promos de la semana.</span></li>
  </ul>
  <ul class="reglas libres"><li><span><strong>Cada sábado y domingo</strong>: Fin de semana.</span></li></ul>`;

const PASOS = (html, direccionTv) => [
  {
    titulo: 'Sube tus videos e imágenes',
    texto: html`
      <p>En <strong>Contenido</strong>, arrastra los archivos o pulsa <strong>Elegir archivos</strong>. Los videos sirven como salen del celular, de hasta 1 minuto.</p>
      <p>No cierres la página mientras suben. Si ya tienes televisores, al terminar te pregunta en cuáles mostrarlos.</p>`,
    dibujo: dibujoSubir(html),
    vista: 'contenido',
    boton: 'Ir a Contenido',
  },
  {
    titulo: 'Arma una lista de reproducción',
    texto: html`
      <p>Ahí mismo pulsa <strong>+ Nueva lista</strong> y ponle un nombre. Después usa <strong>Agregar a la lista</strong> debajo de cada video o imagen.</p>
      <p>Con las flechas cambias el orden, y en las imágenes eliges cuántos segundos duran. Al terminar, la lista vuelve a empezar sola.</p>`,
    dibujo: dibujoLista(html),
    vista: 'contenido',
    boton: 'Ir a Contenido',
  },
  {
    titulo: 'Vincula cada televisor',
    texto: html`
      <p>Se hace una sola vez por televisor. Allá se abre la app <strong>TV Solutions</strong>, o el navegador en <strong>${direccionTv}</strong>, y aparece un QR con un código de 6 letras y números.</p>
      <p>Si estás en el local, <strong>escanea el QR</strong> con la cámara del celular, elige cuál televisor es y listo.</p>
      <p>Si no estás, pide que lo escaneen allá y te manden el enlace por WhatsApp. También puedes pulsar <strong>Vincular televisor</strong> y escribir el código. Dura unos 15 minutos y después sale otro.</p>
      <p>Por último elige su <strong>Lista de siempre</strong>, la que se ve cuando no hay nada programado.</p>`,
    dibujo: dibujoVincular(html),
    vista: 'televisores',
    boton: 'Ir a Televisores',
  },
  {
    titulo: 'Programa los días y las horas',
    texto: html`
      <p>En <strong>Programación</strong> guardas horarios: por ejemplo, una lista de 8 a 9 y otra de 9 a 10. El resto del día se ve la lista de siempre.</p>
      <p>En <strong>Días que no trabajas</strong> eliges la lista de los fines de semana o festivos. Se repite todo el día sin que tengas que entrar.</p>
      <p>Para un cambio urgente, en Televisores pulsa <strong>Cambiar ahora</strong>. Muestra otra lista por un rato y después vuelve a lo programado. Con <strong>Cambiar varios a la vez</strong> lo haces en todos.</p>`,
    dibujo: dibujoProgramar(html),
    vista: 'programacion',
    boton: 'Ir a Programación',
  },
];

const DUDAS = [
  ['¿Qué pasa si se va el internet del local?', 'Los televisores siguen repitiendo lo último que descargaron. Los cambios que hagas les llegan cuando vuelva el internet.'],
  ['¿Qué tienen que hacer en el local cada día?', 'Encender los televisores. Con la app TV Solutions el contenido empieza solo; si usan el navegador, hay que abrir la página otra vez.'],
  ['¿Tengo que dejar mi computador encendido?', 'No. Cuando termines de subir y guardar, puedes cerrar la página y apagarlo.'],
  ['¿Cómo sé si un televisor está funcionando?', 'En Televisores, cada uno dice “Encendido”, “Descargando” o “Sin señal”. Cuando uno se apaga, el aviso puede tardar unos 10 minutos.'],
  ['¿Puedo ver cómo queda sin ir al local?', 'Sí. En Televisores pulsa “Ver aquí”. Arriba, con “Ver como si fuera”, revisas lo que saldrá otro día sin cambiar nada en los televisores.'],
  ['¿Qué videos sirven y cuántos caben?', 'MP4 y MOV de hasta 1 minuto; los horizontales llenan mejor la pantalla. Si uno pesa mucho, la página lo achica y puede tardar un poco más de lo que dura. Caben unos 15 videos de 50 segundos: borra los viejos para hacer espacio.'],
  ['¿Los videos suenan?', 'Solo en los televisores que elijas. En Televisores marca “Con sonido” en el que deba sonar; los demás siguen callados. El volumen se cambia con el control del televisor. Si un video viene grabado sin sonido o muy bajo, la página te avisa al subirlo.'],
];

/** `dentro`: la persona ya entró, así que puede ir directo a cada sección. */
export const vistaGuia = (html, { dentro, direccionTv }) => html`
  <section class="panel guia">
    <div class="titular">
      <h2>Cómo se usa</h2>
      <p class="nota">Son cuatro pasos. Puedes hacerlos desde el computador o el celular, con la misma cuenta de Google.</p>
      <div><a class="boton principal" href="#tutorial">Practicarlo paso a paso</a></div>
    </div>
    <ol class="guia-pasos">
      ${PASOS(html, direccionTv).map((p) => html`
        <li>
          <div class="guia-texto">
            <h3>${p.titulo}</h3>
            ${p.texto}
            ${dentro && html`<div><button class="boton" data-accion="ir" data-vista="${p.vista}">${p.boton}</button></div>`}
          </div>
          <div class="guia-dibujo" aria-hidden="true" inert>${p.dibujo}</div>
        </li>`)}
    </ol>
    <h3>Dudas comunes</h3>
    <div class="guia-dudas">
      ${DUDAS.map(([pregunta, respuesta]) => html`<details><summary>${pregunta}</summary><p>${respuesta}</p></details>`)}
    </div>
    ${!dentro && html`<div><a class="boton" href="#">Volver a la entrada</a></div>`}
  </section>`;

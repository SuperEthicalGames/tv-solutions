import { emblema } from './interfaz.js';

// Precios, pedido de cuenta y estado del plan. No hay servidor: el pago va por un enlace y el administrador lo registra en "Clientes".

export const PRECIO = 19900; // Pesos al mes por televisor, con todo incluido.
export const DIAS_PRUEBA = 15;
export const DIAS_GRACIA = 5; // Igual que en firestore.rules: después de vencer, todavía se puede entrar estos días.
export const MAXIMO_TV = 30;
const MESES_POR_ANO = 10; // Quien paga el año completo paga 10 meses.
const ENLACE_PAGO = ''; // Enlace de pago de Wompi con valor abierto. Mientras esté vacío, el pago se coordina por WhatsApp.

export const PERIODOS = { mes: 'Cada mes', ano: 'El año completo' };
export const pesos = (n) => `$${n.toLocaleString('es-CO')}`;
export const totalDe = ({ televisores, periodo }) => televisores * PRECIO * (periodo === 'ano' ? MESES_POR_ANO : 1);
export const cuantosTv = (n) => (n === 1 ? '1 televisor' : `${n} televisores`);
export const describirPlan = (p) => `${cuantosTv(p.televisores)}, ${pesos(totalDe(p))} ${p.periodo === 'ano' ? 'al año' : 'al mes'}`;
export const fechaCorta = (momento) => new Date(momento).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });

/** Hasta cuándo queda pagado. Si todavía no había vencido, los días que faltaban no se pierden. */
export function nuevoVencimiento(periodo, hasta = 0) {
  const desde = new Date(Math.max(Date.now(), hasta));
  const fin = new Date(desde.getFullYear(), desde.getMonth() + (periodo === 'ano' ? 12 : 1), desde.getDate(), 23, 59, 59);
  if (fin.getDate() !== desde.getDate()) fin.setDate(0); // Del 31 de enero pasa al 28 de febrero, no a marzo.
  return fin.getTime();
}
export const finDePrueba = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + DIAS_PRUEBA, 23, 59, 59).getTime(); };

const INCLUYE = [
  ['Todo el control', 'Listas, horarios, días libres y cambios urgentes, en un televisor o en todos.'],
  ['Las sedes que quieras', 'No se cobra por sede ni por persona.'],
  ['Sigue sin internet', 'Cada televisor guarda su contenido y lo repite.'],
  ['Espacio para tu contenido', '500 MB: unos 15 videos de 50 segundos a la vez. Los cambias cuando quieras.'],
  ['Ayuda para instalar', 'Te acompañamos por WhatsApp a vincular cada televisor.'],
];

const DUDAS = [
  ['¿Qué necesito en el local?', 'Televisores con internet. Si tienen Google TV o Android TV se usa la app; en los demás, el navegador del televisor si es reciente (en LG, de 2023 en adelante) o un aparato con Google TV conectado por HDMI, que se compra aparte.'],
  ['¿Hay permanencia?', 'No. Pagas mes a mes y dejas de pagar cuando quieras.'],
  ['¿Qué pasa si no pago a tiempo?', `Tienes ${DIAS_GRACIA} días más para ponerte al día. Después no puedes cambiar el contenido, pero los televisores siguen mostrando lo último que dejaste.`],
  ['¿Puedo cambiar la cantidad de televisores?', 'Sí, en cualquier momento. Haces el pedido aquí mismo.'],
];

/** Lo que cambia al mover la cantidad o la forma de pago. */
export const vistaCalculo = (html, eleccion) => html`
  <div class="fila-tv" aria-hidden="true">${Array.from({ length: Math.min(12, eleccion.televisores) }, () => html`<i></i>`)}${eleccion.televisores > 12 && html`<span>+${eleccion.televisores - 12}</span>`}</div>
  <p class="total"><strong>${pesos(totalDe(eleccion))}</strong> ${eleccion.periodo === 'ano' ? 'al año' : 'al mes'}</p>
  <p class="nota">${eleccion.periodo === 'ano'
    ? `Son ${pesos(Math.round(totalDe(eleccion) / 12))} al mes. Ahorras ${pesos(eleccion.televisores * PRECIO * (12 - MESES_POR_ANO))}.`
    : `Pagando el año completo te ahorras ${12 - MESES_POR_ANO} meses.`}</p>`;

const calculadora = (html, marca, eleccion) => html`
  <div class="cantidad">
    <label for="cuantos-tv">¿Cuántos televisores tienes?</label>
    <div>
      <button type="button" class="icono" data-accion="menos-tv" aria-label="Un televisor menos">−</button>
      <input id="cuantos-tv" type="number" inputmode="numeric" min="1" max="${MAXIMO_TV}" value="${eleccion.televisores}" data-cambio="cuantos-tv">
      <button type="button" class="icono" data-accion="mas-tv" aria-label="Un televisor más">+</button>
    </div>
  </div>
  <fieldset><legend>¿Cómo prefieres pagar?</legend>
    <div class="fichas">${Object.entries(PERIODOS).map(([clave, nombre]) => html`
      <label class="ficha"><input type="radio" name="periodo" value="${clave}" data-cambio="periodo" ${marca(clave === eleccion.periodo ? 'checked' : '')}>${nombre}</label>`)}
    </div>
  </fieldset>
  <div id="calculo" class="calculo" aria-live="polite">${vistaCalculo(html, eleccion)}</div>`;

const formulario = (html, marca, { eleccion, usuario, datos, tienePlan }) => html`
  <form class="panel compra" data-formulario="pedido">
    <h3>${tienePlan ? 'Renovar o cambiar tu plan' : 'Pide tu cuenta'}</h3>
    ${calculadora(html, marca, eleccion)}
    ${usuario ? html`
      <label class="campo">Nombre del negocio<input name="negocio" required maxlength="80" autocomplete="organization" value="${datos.negocio ?? ''}"></label>
      <label class="campo">Ciudad<input name="ciudad" required maxlength="60" autocomplete="address-level2" value="${datos.ciudad ?? ''}"></label>
      <label class="campo">WhatsApp<input name="telefono" type="tel" required maxlength="20" autocomplete="tel" placeholder="300 555 0100" value="${datos.telefono ?? ''}"></label>
      <label class="acepta"><input type="checkbox" required><span>Acepto las <a href="condiciones.html" target="_blank">condiciones</a> y el <a href="privacidad.html" target="_blank">uso de mis datos</a> para atender este pedido.</span></label>
      <button class="boton principal">${tienePlan ? 'Enviar pedido' : `Pedir mis ${DIAS_PRUEBA} días gratis`}</button>
      <p class="nota">La cuenta queda a nombre de ${usuario.email}.</p>`
    : html`
      <button type="button" class="boton principal" data-accion="entrar">Probar ${DIAS_PRUEBA} días gratis</button>
      <p class="nota">Entras con tu cuenta de Google. No pedimos tarjeta.</p>`}
  </form>`;

const recibido = (html, pedido) => html`
  <section class="panel compra">
    ${emblema('listo')}
    <h3>Recibimos tu pedido</h3>
    <p><strong>${pedido.negocio}</strong>: ${describirPlan(pedido)}.</p>
    <p>Te escribimos al WhatsApp ${pedido.telefono} para ${ENLACE_PAGO ? 'confirmar y ayudarte a instalar' : 'activar tu cuenta y decirte cómo pagar'}.</p>
    <div class="fila">
      ${ENLACE_PAGO && html`<a class="boton principal" href="${ENLACE_PAGO}" target="_blank" rel="noopener">Pagar ${pesos(totalDe(pedido))}</a>`}
      <button class="boton" data-accion="cambiar-pedido">Cambiar el pedido</button>
    </div>
  </section>`;

/** `plan` es lo que tiene activo; `pedido`, lo que pidió y todavía no se ha atendido. */
export const vistaPlanes = (html, marca, { eleccion, usuario, plan, pedido, datos }) => html`
  <section class="planes">
    <div class="planes-texto">
      ${plan && html`<p class="plan-actual"><strong>Tu plan: ${cuantosTv(plan.televisores)}</strong>${plan.hasta < Date.now() ? 'Venció' : 'Va hasta'} el ${fechaCorta(plan.hasta)}.</p>`}
      <h2>${pesos(PRECIO)} al mes por televisor</h2>
      <p>Un solo plan con todo incluido. Pagas por los televisores que usas y nada más.</p>
      <ul class="incluye">${INCLUYE.map(([titulo, texto]) => html`<li><strong>${titulo}</strong>${texto}</li>`)}</ul>
    </div>
    ${pedido ? recibido(html, pedido) : formulario(html, marca, { eleccion, usuario, tienePlan: Boolean(plan), datos })}
  </section>
  <section class="guia-dudas planes-dudas">
    <h3>Antes de decidir</h3>
    ${DUDAS.map(([pregunta, respuesta]) => html`<details><summary>${pregunta}</summary><p>${respuesta}</p></details>`)}
  </section>`;

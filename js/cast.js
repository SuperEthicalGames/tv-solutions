// Google Cast: desde un navegador en el wifi del local abre TV Solutions en un televisor y le pregunta su código.
// Los datos de la cuenta nunca pasan por aquí: el televisor manda su código y se vincula igual que si alguien lo escribiera.
// Mientras ID_CAST esté vacío no se carga nada de Google y los botones no salen. Cómo conseguirlo: app-tv/LEEME.md.
export const ID_CAST = '';
export const CANAL = 'urn:x-cast:com.superethical.tvsolutions'; // El mismo de Cast.java, en app-tv.

const PROGRAMA = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1'; // Sin huella: Google lo cambia sin avisar.
const PREGUNTAR = 2000;
const ESPERA = 60000; // La primera vez el televisor tarda en abrir la app y conseguir su código.

let listo = false;
/** Si este navegador puede buscar televisores. En iPhone, por ejemplo, no. */
export const hayCast = () => listo;

export function prepararCast(alEstarListo, id = ID_CAST) {
  if (!id || window.__onGCastApiAvailable) return; // Una sola vez, aunque la persona salga y vuelva a entrar.
  window.__onGCastApiAvailable = (sirve) => {
    if (!sirve || listo) return;
    cast.framework.CastContext.getInstance().setOptions({
      receiverApplicationId: id,
      autoJoinPolicy: chrome.cast.AutoJoinPolicy.PAGE_SCOPED,
      androidReceiverCompatible: true, // Que abra la app instalada y no la página, si el televisor la tiene.
      resumeSavedSession: false,
    });
    listo = true;
    alEstarListo();
  };
  const programa = document.createElement('script');
  programa.src = PROGRAMA;
  document.head.append(programa);
}

/**
 * Abre el buscador de televisores de Chrome y espera la respuesta del elegido: su código, o "si" cuando ya está vinculado.
 * Devuelve null si la persona cerró el buscador. Hay que llamarla directamente desde un clic.
 */
export async function preguntarAlTelevisor() {
  const contexto = cast.framework.CastContext.getInstance();
  try {
    await contexto.requestSession();
  } catch (motivo) {
    if (motivo === 'cancel') return null;
    throw new Error(`Cast: ${motivo?.code ?? motivo}`);
  }
  const sesion = contexto.getCurrentSession();
  let reloj;
  let limite;
  try {
    return await new Promise((responder, fallar) => {
      sesion.addMessageListener(CANAL, (_, texto) => {
        const { vinculo } = JSON.parse(texto);
        if (/^([A-Z2-9]{6}|si)$/.test(vinculo)) responder(vinculo); // Vacío: todavía no tiene código.
      });
      const preguntar = () => sesion.sendMessage(CANAL, { pide: 'vinculo' }).catch(() => {}); // La app puede no estar lista: se repite.
      reloj = setInterval(preguntar, PREGUNTAR);
      limite = setTimeout(() => fallar(new Error('Cast: el televisor no contestó')), ESPERA);
      preguntar();
    });
  } finally {
    clearInterval(reloj);
    clearTimeout(limite);
    contexto.endCurrentSession(false); // Se desconecta, pero deja la app abierta en el televisor.
  }
}

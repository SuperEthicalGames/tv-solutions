// Solo se carga cuando Google Cast abre tv.html?cast en un televisor que no tiene la app instalada (ver cast.js).
// En la app de Google TV, de esto se encarga Cast.java.
import { CANAL } from './cast.js';

const PROGRAMA = 'https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js'; // Google pide no guardar una copia propia.

const programa = document.createElement('script');
programa.src = PROGRAMA;
programa.onload = () => {
  const receptor = cast.framework.CastReceiverContext.getInstance();
  receptor.addCustomMessageListener(CANAL, ({ senderId }) => {
    receptor.sendCustomMessage(CANAL, senderId, { vinculo: document.documentElement.dataset.vinculo ?? '' });
  });
  receptor.start({
    customNamespaces: { [CANAL]: cast.framework.system.MessageType.JSON },
    disableIdleTimeout: true, // Sin esto Google cierra la página a los pocos minutos, porque no usa su reproductor.
    skipPlayersLoad: true,
    statusText: 'TV Solutions',
  });
};
document.head.append(programa);

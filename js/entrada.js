// Entrada animada: el logo se dibuja mientras abre la cuenta y la página aparece desde su centro. Los movimientos están en css/marca.css.
// Se carga antes de pintar la página, para que no se vea un parpadeo. Sale una vez por visita y se salta con un toque o una tecla.
// Nunca sale con menos movimiento, ni cuando alguien llega a algo concreto (#tv=, #planes…).
(function () {
  const enApp = new URLSearchParams(location.search).get('app') === 'android'; // Ahí Android ya mostró el logo: se sigue desde él, sin dibujarlo otra vez.
  const DIBUJO = enApp ? 700 : 1350; // Lo que tarda el logo en dibujarse: lo mínimo que se ve.
  const APERTURA = 750;
  const MAXIMO = 5000; // Si la cuenta tarda más, se abre igual y se ve el logo de carga de la página.
  const raiz = document.documentElement;
  const yaSalio = () => { try { return sessionStorage.getItem('entrada') === '1'; } catch { return false; } };
  if (yaSalio() || location.hash || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try { sessionStorage.setItem('entrada', '1'); } catch { /* Sin almacenamiento sale cada vez. */ }

  let lista = false;
  let dibujado = false;
  let abriendo = false;
  function abrir() {
    if (abriendo) return;
    abriendo = true;
    raiz.classList.add('abre-entrada');
    setTimeout(() => raiz.classList.remove('con-entrada', 'abre-entrada'), APERTURA);
  }
  const intentar = () => { if (lista && dibujado) abrir(); };

  raiz.classList.add('con-entrada');
  raiz.classList.toggle('entrada-en-app', enApp);
  addEventListener('pagina-lista', () => { lista = true; intentar(); }, { once: true }); // Lo avisa panel.js.
  for (const toque of ['pointerdown', 'keydown']) addEventListener(toque, abrir, { once: true, passive: true });
  // El tiempo cuenta desde el primer dibujo: en una pestaña de fondo, la entrada espera a que la miren.
  requestAnimationFrame(() => {
    setTimeout(() => { dibujado = true; intentar(); }, DIBUJO);
    setTimeout(abrir, MAXIMO);
  });
})();

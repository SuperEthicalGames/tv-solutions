// Conexión con Firebase. Estos datos son públicos por diseño: lo que protege la información son las reglas de Firestore.
// Al cambiar la versión de Firebase, cambiarla también en sw.js.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

export * from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
export * from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

const PROYECTO = {
  apiKey: 'AIzaSyCGARRqC05pgqa1wBeNxpaLak0ID3VXdjk',
  authDomain: 'tv-solutions-76569.firebaseapp.com',
  projectId: 'tv-solutions-76569',
  appId: '1:33983536262:web:fd228e1604abfae1f84507',
};

/** Cada nombre lleva su propia sesión: así un televisor y la página de control no se pisan en el mismo navegador. */
export function conectar(nombre) {
  const app = initializeApp(PROYECTO, nombre);
  return { auth: getAuth(app), db: getFirestore(app) };
}

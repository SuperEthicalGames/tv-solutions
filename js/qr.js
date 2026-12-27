// Dibuja el código QR que muestra un televisor sin vincular. No usa bibliotecas ni manda nada a internet.
// Solo hace el tamaño que necesita esa dirección: versión 3, corrección M y máscara 0, hasta 42 letras sin tildes.
const LADO = 29;
const DATOS = 44; // Bytes con el texto.
const CORRECCION = 26; // Bytes de repuesto: se puede leer aunque falte un 15 % del dibujo.
const FORMATO = 0x5412; // Lo que dice "corrección M, máscara 0" dentro del dibujo.

// Multiplicación en el campo de 256 elementos que usa el QR.
function por(a, b) {
  let r = 0;
  for (let i = 7; i >= 0; i--) r = (r << 1) ^ ((r >>> 7) * 0x11d) ^ (((b >>> i) & 1) * a);
  return r;
}

function correccionDe(datos) {
  const divisor = Array(CORRECCION).fill(0);
  divisor[CORRECCION - 1] = 1;
  for (let i = 0, raiz = 1; i < CORRECCION; i++, raiz = por(raiz, 2)) {
    for (let j = 0; j < CORRECCION; j++) divisor[j] = por(divisor[j], raiz) ^ (divisor[j + 1] ?? 0);
  }
  const resto = Array(CORRECCION).fill(0);
  for (const dato of datos) {
    const factor = dato ^ resto.shift();
    resto.push(0);
    for (let i = 0; i < CORRECCION; i++) resto[i] ^= por(divisor[i], factor);
  }
  return resto;
}

function bytesDe(texto) {
  let bits = `0100${texto.length.toString(2).padStart(8, '0')}`;
  for (const letra of texto) bits += letra.charCodeAt(0).toString(2).padStart(8, '0');
  bits += '0000';
  const datos = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let relleno = 0xec; datos.length < DATOS; relleno ^= 0xfd) datos.push(relleno); // Alterna 0xEC y 0x11.
  return [...datos, ...correccionDe(datos)];
}

/** Devuelve el dibujo para el atributo d de un <path>, o vacío si el texto no cabe. Necesita un borde blanco de 4 puntos. */
export function codigoQR(texto) {
  if (texto.length > DATOS - 2 || /[^\x20-\x7e]/.test(texto)) return '';
  const negro = Array.from({ length: LADO }, () => Array(LADO).fill(null)); // null: todavía libre para el texto.
  const poner = (x, y, valor) => { if (negro[y]?.[x] !== undefined) negro[y][x] = Boolean(valor); };

  // Las tres esquinas, el cuadro pequeño y las líneas de puntos con que la cámara se ubica.
  for (let i = 0; i < LADO; i++) { poner(6, i, i % 2 === 0); poner(i, 6, i % 2 === 0); }
  const cuadros = (cx, cy, radio, blancos) => {
    for (let y = -radio; y <= radio; y++) for (let x = -radio; x <= radio; x++) poner(cx + x, cy + y, !blancos.includes(Math.max(Math.abs(x), Math.abs(y))));
  };
  for (const [x, y] of [[3, 3], [LADO - 4, 3], [3, LADO - 4]]) cuadros(x, y, 4, [2, 4]);
  cuadros(22, 22, 2, [1]);

  // El formato va dos veces.
  const bit = (i) => (FORMATO >>> i) & 1;
  for (let i = 0; i < 15; i++) {
    if (i < 6) poner(8, i, bit(i));
    else if (i < 8) poner(8, i + 1, bit(i));
    else poner(i === 8 ? 7 : 14 - i, 8, bit(i));
    if (i < 8) poner(LADO - 1 - i, 8, bit(i));
    else poner(8, LADO - 15 + i, bit(i));
  }
  poner(8, LADO - 8, true);

  // El texto sube y baja en columnas de a dos, de derecha a izquierda.
  const bits = bytesDe(texto).flatMap((b) => [...b.toString(2).padStart(8, '0')].map(Number));
  let n = 0;
  for (let derecha = LADO - 1; derecha > 0; derecha -= 2) {
    if (derecha === 6) derecha = 5;
    for (let paso = 0; paso < LADO; paso++) {
      const y = (derecha + 1) & 2 ? paso : LADO - 1 - paso;
      for (const x of [derecha, derecha - 1]) {
        if (negro[y][x] === null) negro[y][x] = Boolean((bits[n++] ?? 0) ^ ((x + y) % 2 === 0));
      }
    }
  }

  let trazo = '';
  negro.forEach((fila, y) => fila.forEach((lleno, x) => {
    if (!lleno || fila[x - 1]) return;
    let ancho = 1;
    while (fila[x + ancho]) ancho++;
    trazo += `M${x} ${y}h${ancho}v1h-${ancho}z`;
  }));
  return trazo;
}

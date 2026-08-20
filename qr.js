'use strict'

// Generador de QR mínimo: modo byte, corrección M, versiones 1 a 6.
// Existe porque el mur necesita un QR de la IP local, y esa IP cambia cada vez
// que el portátil cambia de wifi: un PNG generado a mano en una web quedaría
// obsoleto justo la noche que importa. Seis versiones dan para 108 caracteres,
// de sobra para `http://192.168.1.66:3000/` o para un dominio.
// ponytail: sin versiones 7+, así nos ahorramos los 18 bits de info de versión.

// --- GF(256), polinomio 0x11d ------------------------------------------
const EXP = new Uint8Array(512)
const LOG = new Uint8Array(256)
{
  let x = 1
  for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]
}
const mul = (a, b) => (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]]

function generador(n) {
  let g = [1]
  for (let i = 0; i < n; i++) {
    const r = new Array(g.length + 1).fill(0)
    for (let j = 0; j < g.length; j++) {
      r[j] ^= g[j]
      r[j + 1] ^= mul(g[j], EXP[i])
    }
    g = r
  }
  return g
}

function correccion(datos, n) {
  const g = generador(n)
  const r = [...datos, ...new Array(n).fill(0)]
  for (let i = 0; i < datos.length; i++) {
    const f = r[i]
    if (f === 0) continue
    for (let j = 0; j < g.length; j++) r[i + j] ^= mul(g[j], f)
  }
  return r.slice(datos.length)
}

// --- Tablas (nivel M) ---------------------------------------------------
// bloques: [cuántos bloques, codewords de datos en cada uno]
const VERSIONES = [
  null,
  { ecc: 10, bloques: [[1, 16]], alineacion: [] },
  { ecc: 16, bloques: [[1, 28]], alineacion: [6, 18] },
  { ecc: 26, bloques: [[1, 44]], alineacion: [6, 22] },
  { ecc: 18, bloques: [[2, 32]], alineacion: [6, 26] },
  { ecc: 24, bloques: [[2, 43]], alineacion: [6, 30] },
  { ecc: 16, bloques: [[4, 27]], alineacion: [6, 34] },
]

const capacidad = (v) => VERSIONES[v].bloques.reduce((n, [c, d]) => n + c * d, 0)

// --- Codificación -------------------------------------------------------
function codificar(bytes, version) {
  const total = capacidad(version)
  const bits = []
  const meter = (valor, cuantos) => {
    for (let i = cuantos - 1; i >= 0; i--) bits.push((valor >> i) & 1)
  }

  meter(0b0100, 4)           // modo byte
  meter(bytes.length, 8)     // versiones 1-9: contador de 8 bits
  for (const b of bytes) meter(b, 8)

  meter(0, Math.min(4, total * 8 - bits.length))   // terminador
  while (bits.length % 8) bits.push(0)

  const datos = []
  for (let i = 0; i < bits.length; i += 8) {
    datos.push(bits.slice(i, i + 8).reduce((n, b) => (n << 1) | b, 0))
  }
  // Relleno alterno que manda la norma.
  for (let i = 0; datos.length < total; i++) datos.push(i % 2 ? 0x11 : 0xec)
  return datos
}

// Los bloques se intercalan: primer codeword de cada bloque, luego el segundo…
function intercalar(datos, version) {
  const { ecc, bloques } = VERSIONES[version]
  const trozos = []
  let i = 0
  for (const [cuantos, largo] of bloques) {
    for (let b = 0; b < cuantos; b++) {
      const parte = datos.slice(i, i + largo)
      i += largo
      trozos.push({ datos: parte, ecc: correccion(parte, ecc) })
    }
  }

  const salida = []
  const maxDatos = Math.max(...trozos.map((t) => t.datos.length))
  for (let j = 0; j < maxDatos; j++) for (const t of trozos) if (j < t.datos.length) salida.push(t.datos[j])
  for (let j = 0; j < ecc; j++) for (const t of trozos) salida.push(t.ecc[j])
  return salida
}

// --- Matriz -------------------------------------------------------------
function patronesFijos(version) {
  const lado = 17 + 4 * version
  const m = Array.from({ length: lado }, () => new Array(lado).fill(null))
  const fijo = Array.from({ length: lado }, () => new Array(lado).fill(false))

  const poner = (y, x, v) => { m[y][x] = v; fijo[y][x] = true }

  // Ojos + separador blanco alrededor.
  for (const [fy, fx] of [[0, 0], [0, lado - 7], [lado - 7, 0]]) {
    for (let y = -1; y <= 7; y++) {
      for (let x = -1; x <= 7; x++) {
        const py = fy + y
        const px = fx + x
        if (py < 0 || py >= lado || px < 0 || px >= lado) continue
        const borde = y === 0 || y === 6 || x === 0 || x === 6
        const centro = y >= 2 && y <= 4 && x >= 2 && x <= 4
        poner(py, px, (borde || centro) && y >= 0 && y <= 6 && x >= 0 && x <= 6 ? 1 : 0)
      }
    }
  }

  // Patrones de alineación, saltando los que pisan un ojo.
  const centros = VERSIONES[version].alineacion
  for (const cy of centros) {
    for (const cx of centros) {
      if (fijo[cy][cx]) continue
      for (let y = -2; y <= 2; y++) {
        for (let x = -2; x <= 2; x++) {
          const anillo = Math.max(Math.abs(y), Math.abs(x))
          poner(cy + y, cx + x, anillo === 1 ? 0 : 1)
        }
      }
    }
  }

  // Reloj.
  for (let i = 8; i < lado - 8; i++) {
    poner(6, i, i % 2 === 0 ? 1 : 0)
    poner(i, 6, i % 2 === 0 ? 1 : 0)
  }

  // Módulo negro obligatorio y hueco reservado para el formato.
  poner(4 * version + 9, 8, 1)
  for (let i = 0; i < 9; i++) {
    if (!fijo[8][i]) poner(8, i, 0)
    if (!fijo[i][8]) poner(i, 8, 0)
  }
  for (let i = 0; i < 8; i++) {
    if (!fijo[8][lado - 1 - i]) poner(8, lado - 1 - i, 0)
    if (!fijo[lado - 1 - i][8]) poner(lado - 1 - i, 8, 0)
  }

  return { m, fijo, lado }
}

function colocarDatos(m, fijo, lado, codewords) {
  const bits = []
  for (const c of codewords) for (let i = 7; i >= 0; i--) bits.push((c >> i) & 1)

  let i = 0
  let subiendo = true
  for (let derecha = lado - 1; derecha > 0; derecha -= 2) {
    if (derecha === 6) derecha = 5     // la columna del reloj no cuenta
    for (let paso = 0; paso < lado; paso++) {
      const y = subiendo ? lado - 1 - paso : paso
      for (let k = 0; k < 2; k++) {
        const x = derecha - k
        if (fijo[y][x]) continue
        m[y][x] = i < bits.length ? bits[i++] : 0
      }
    }
    subiendo = !subiendo
  }
}

const MASCARAS = [
  (y, x) => (y + x) % 2 === 0,
  (y) => y % 2 === 0,
  (y, x) => x % 3 === 0,
  (y, x) => (y + x) % 3 === 0,
  (y, x) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (y, x) => ((y * x) % 2) + ((y * x) % 3) === 0,
  (y, x) => (((y * x) % 2) + ((y * x) % 3)) % 2 === 0,
  (y, x) => (((y + x) % 2) + ((y * x) % 3)) % 2 === 0,
]

// Formato = nivel de corrección + máscara, con su BCH y su XOR fijo.
function bitsFormato(mascara) {
  const d = (0b00 << 3) | mascara   // 00 = nivel M
  let r = d << 10
  for (let i = 4; i >= 0; i--) if (r & (1 << (10 + i))) r ^= 0x537 << i
  return (((d << 10) | r) ^ 0x5412)
}

function escribirFormato(m, lado, mascara) {
  const f = bitsFormato(mascara)
  // `i` es la posición dentro de la cadena de 15 bits, y la posición 0 es el
  // bit MÁS significativo: el primero de la cadena va a m[8][0]. Al revés el
  // QR se dibuja precioso y no lo lee ningún móvil.
  const bit = (i) => (f >> (14 - i)) & 1

  for (let i = 0; i <= 5; i++) m[8][i] = bit(i)
  m[8][7] = bit(6)
  m[8][8] = bit(7)
  m[7][8] = bit(8)
  for (let i = 9; i <= 14; i++) m[14 - i][8] = bit(i)

  // La segunda copia: siete módulos subiendo por la columna 8 y ocho por la
  // fila 8. El octavo de la columna es el módulo negro fijo, no un bit.
  for (let i = 0; i <= 6; i++) m[lado - 1 - i][8] = bit(i)
  for (let i = 7; i <= 14; i++) m[8][lado - 15 + i] = bit(i)
  m[lado - 8][8] = 1
}

// Las cuatro penalizaciones de la norma. Sin esto habría que elegir máscara a
// dedo, y una mala máscara en un QR proyectado a diez metros no lo lee nadie.
function penalizacion(m, lado) {
  let total = 0

  const linea = (get) => {
    for (let a = 0; a < lado; a++) {
      let racha = 1
      for (let b = 1; b < lado; b++) {
        if (get(a, b) === get(a, b - 1)) racha++
        else { if (racha >= 5) total += 3 + (racha - 5); racha = 1 }
      }
      if (racha >= 5) total += 3 + (racha - 5)
    }
  }
  linea((y, x) => m[y][x])
  linea((x, y) => m[y][x])

  for (let y = 0; y < lado - 1; y++) {
    for (let x = 0; x < lado - 1; x++) {
      const v = m[y][x]
      if (v === m[y][x + 1] && v === m[y + 1][x] && v === m[y + 1][x + 1]) total += 3
    }
  }

  const AGUJA = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0]
  const casa = (get, a, b) => {
    for (let i = 0; i < 11; i++) if (get(a, b + i) !== AGUJA[i]) return false
    return true
  }
  for (let a = 0; a < lado; a++) {
    for (let b = 0; b + 11 <= lado; b++) {
      const fila = (p, q) => m[p][q]
      const col = (p, q) => m[q][p]
      if (casa(fila, a, b)) total += 40
      if (casa((p, q) => fila(p, lado - 1 - q), a, b)) total += 40
      if (casa(col, a, b)) total += 40
      if (casa((p, q) => col(p, lado - 1 - q), a, b)) total += 40
    }
  }

  let negros = 0
  for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) negros += m[y][x]
  total += 10 * Math.floor(Math.abs((negros * 100) / (lado * lado) - 50) / 5)

  return total
}

// Devuelve una matriz de 0/1. `1` = módulo negro.
function qr(texto) {
  const bytes = [...Buffer.from(texto, 'utf8')]
  // Cabecera de modo + contador = 2 bytes que también ocupan sitio.
  const version = VERSIONES.findIndex((v, i) => i > 0 && capacidad(i) >= bytes.length + 2)
  if (version === -1) throw new Error('texto demasiado largo para un QR de versión 6')

  const codewords = intercalar(codificar(bytes, version), version)

  let mejor = null
  for (let mascara = 0; mascara < 8; mascara++) {
    const { m, fijo, lado } = patronesFijos(version)
    colocarDatos(m, fijo, lado, codewords)
    for (let y = 0; y < lado; y++) {
      for (let x = 0; x < lado; x++) {
        if (!fijo[y][x] && MASCARAS[mascara](y, x)) m[y][x] ^= 1
      }
    }
    escribirFormato(m, lado, mascara)
    const puntos = penalizacion(m, lado)
    if (!mejor || puntos < mejor.puntos) mejor = { puntos, m }
  }
  return mejor.m
}

// SVG y no PNG: un PNG pide zlib, CRC y cabeceras; esto son rectángulos.
// El `<img>` del mur lo escala solo y no se pixela en el proyector.
function svg(texto, margen = 4) {
  const m = qr(texto)
  const lado = m.length + margen * 2
  let camino = ''
  for (let y = 0; y < m.length; y++) {
    for (let x = 0; x < m.length; x++) {
      if (m[y][x]) camino += `M${x + margen} ${y + margen}h1v1h-1z`
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" shape-rendering="crispEdges">` +
    `<rect width="${lado}" height="${lado}" fill="#fff"/><path d="${camino}" fill="#000"/></svg>`
}

module.exports = { qr, svg }

if (require.main === module) {
  const assert = require('assert')
  const crypto = require('crypto')

  // Vector conocido de la norma: 16 codewords de datos y sus 10 de corrección.
  assert.deepStrictEqual(
    correccion([0x40, 0xd2, 0x75, 0x47, 0x76, 0x17, 0x32, 0x06, 0x27, 0x26, 0x96, 0xc6, 0xc6, 0x96, 0x70, 0xec], 10),
    [0xbc, 0x2a, 0x90, 0x13, 0x6b, 0xaf, 0xef, 0xfd, 0x4b, 0xe0],
    'Reed-Solomon')

  // Las 8 cadenas de formato del nivel M, tal cual salen en la norma.
  const OFICIAL = [
    '101010000010010', '101000100100101', '101111001111100', '101101101001011',
    '100010111111001', '100000011001110', '100111110010111', '100101010100000',
  ]
  OFICIAL.forEach((esperado, m) => {
    assert.strictEqual(bitsFormato(m).toString(2).padStart(15, '0'), esperado, 'formato M' + m)
  })

  // La versión tiene que crecer justo donde toca, y no antes.
  const version = (t) => qr(t).length
  assert.strictEqual(version('x'.repeat(14)), 21, 'v1')
  assert.strictEqual(version('x'.repeat(15)), 25, 'v2')
  assert.strictEqual(version('x'.repeat(26)), 25, 'v2 lleno')
  assert.strictEqual(version('x'.repeat(27)), 29, 'v3')
  assert.strictEqual(version('x'.repeat(43)), 33, 'v4')
  assert.strictEqual(version('x'.repeat(63)), 37, 'v5')
  assert.strictEqual(version('x'.repeat(85)), 41, 'v6')
  assert.throws(() => qr('x'.repeat(200)), /demasiado largo/, 'pasado el tope, error claro')

  // Huella de una matriz que se ha comprobado con un lector de verdad (el
  // decodificador de QR de macOS). Si alguien toca la colocación de bits o el
  // orden del formato, esto salta: un QR mal puesto se dibuja igual de bonito
  // y no lo lee ningún móvil, así que a ojo no se nota.
  const huella = crypto.createHash('sha256')
    .update(JSON.stringify(qr('http://192.168.1.66:3000/'))).digest('hex').slice(0, 16)
  assert.strictEqual(huella, '314f29e4189153de', 'la matriz ha cambiado: vuelve a validarla con un lector real')

  assert.ok(svg('http://192.168.1.66:3000/').startsWith('<svg'))

  console.log('qr.js OK')
}

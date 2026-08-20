'use strict'

const MAX_PETICIONES = 200
const MAX_CANCION = 80
const MAX_NOMBRE = 20
const MAX_MISSATGE = 120
const MAX_FOTO_BYTES = 600 * 1024
const MAX_FOTOS = 60

// Amplía esta lista con lo que se diga en Benicarló. Se compara sobre el texto
// normalizado (sin acentos, minúsculas) y por palabra entera: escribe las
// entradas SIN acentos ('mongolic', no 'mongòlic'). Sin panel de DJ este
// filtro es la única moderación que hay — dale un repaso antes de la fiesta.
const PALABRAS_BLOQUEADAS = [
  // castellano
  'puta', 'putas', 'puto', 'putos', 'zorra', 'maricon', 'maricones',
  'bollera', 'travelo', 'retrasado', 'subnormal', 'mongolo', 'moro',
  'sudaca', 'negrata', 'gitanaco', 'violar', 'violame', 'nazi', 'heil',
  // català / valencià
  'malparit', 'malparida', 'fillputa', 'fillaputa', 'marieta', 'maricona',
  'tarat', 'tarada', 'retardat', 'retardada', 'mongolic', 'mongolica',
  'sudaques', 'moros', 'violador',
]

function normalizar(texto) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

// Quita controles, bidi y espacios invisibles: en una pantalla gigante
// cualquiera de ellos permite colar texto que no se ve venir.
function esInvisible(c) {
  return c < 0x20 || c === 0x7f || c === 0xad || c === 0x2060 || c === 0xfeff ||
    (c >= 0x200b && c <= 0x200f) || (c >= 0x2028 && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069)
}

function limpiar(texto, maxLargo) {
  if (typeof texto !== 'string') return ''
  let salida = ''
  for (const ch of texto) salida += esInvisible(ch.codePointAt(0)) ? ' ' : ch
  return salida.replace(/\s+/g, ' ').trim().slice(0, maxLargo)
}

function bloqueada(texto) {
  const n = normalizar(texto)
  return PALABRAS_BLOQUEADAS.some((p) => new RegExp(`(^|[^a-z0-9])${p}([^a-z0-9]|$)`).test(n))
}

// El cliente manda un data URL. No nos fiamos de lo que dice ser: exigimos
// formato exacto, base64 válido y tamaño real por debajo del tope, y luego
// comprobamos la firma del archivo. Un SVG colado aquí ejecutaría scripts en
// el proyector.
const FOTO_VALIDA = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/

const FIRMAS = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': (b) => b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP',
}

function decodificarFoto(dataUrl) {
  if (typeof dataUrl !== 'string' || !FOTO_VALIDA.test(dataUrl)) return null
  const mime = dataUrl.slice(5, dataUrl.indexOf(';'))
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
  if (Buffer.byteLength(base64, 'utf8') * 3 / 4 > MAX_FOTO_BYTES) return null

  const datos = Buffer.from(base64, 'base64')
  if (datos.length < 12 || datos.length > MAX_FOTO_BYTES) return null
  if (!FIRMAS[mime](datos)) return null
  return { mime, datos }
}

// Los patos con los que reacciona la gente, en vez de emojis genéricos. El
// servidor solo acepta estos ids: si no, cualquiera mete lo que le dé la gana
// en la pared. La lista viaja en el stream para que las páginas no la repitan.
// La imagen de cada uno vive en public/reaccions/<id>.png.
const REACCIONS = [
  { id: 'dj', etiqueta: 'TEMÀS' },
  { id: 'ballar', etiqueta: 'A BALLAR' },
  { id: 'rock', etiqueta: 'ROCK' },
  { id: 'xupito', etiqueta: 'XUPITO' },
  { id: 'festa', etiqueta: 'FESTA' },
]
const IDS_REACCIO = REACCIONS.map((r) => r.id)

const estado = {
  peticiones: [],
  siguienteId: 1,
}

function añadir({ cancion, nombre, missatge, foto }) {
  const c = limpiar(cancion, MAX_CANCION)
  const n = limpiar(nombre, MAX_NOMBRE)
  const m = limpiar(missatge, MAX_MISSATGE)
  if (c.length < 2) return { error: 'Escriu una cançó' }
  if (bloqueada(c) || bloqueada(n) || bloqueada(m)) return { error: 'Això no, crack' }

  const conFoto = Boolean(foto)
  const imagen = conFoto ? decodificarFoto(foto) : null
  if (conFoto && !imagen) return { error: 'Eixa foto no val (JPG/PNG, màx 600 KB)' }

  const peticion = {
    id: estado.siguienteId++,
    cancion: c,
    nombre: n,
    missatge: m,
    foto: imagen,
    reacciones: {}, // emoji -> cuántas
    ts: Date.now(),
  }
  estado.peticiones.unshift(peticion)
  if (estado.peticiones.length > MAX_PETICIONES) estado.peticiones.length = MAX_PETICIONES
  podarFotos()
  return { peticion }
}

// Techo de memoria: las fotos viejas sueltan su imagen pero conservan el texto.
function podarFotos() {
  let vistas = 0
  for (const p of estado.peticiones) {
    if (!p.foto) continue
    if (++vistas > MAX_FOTOS) p.foto = null
  }
}

function reaccionar(id, reaccio) {
  if (!IDS_REACCIO.includes(reaccio)) return false
  const p = buscar(id)
  if (!p) return false
  p.reacciones[reaccio] = (p.reacciones[reaccio] || 0) + 1
  return true
}

// El botón de pánico del DJ: fuera de la pared y fuera de memoria, así la foto
// deja de servirse también para quien tuviera la URL.
function esborrar(id) {
  const i = estado.peticiones.findIndex((x) => x.id === id)
  if (i === -1) return false
  estado.peticiones.splice(i, 1)
  return true
}

// Vaciar el mur de golpe: el botón de pánico de verdad del DJ. Antes esto era
// «reinicia el servidor», pero desde que el estado se guarda en `estat.json`
// reiniciar ya no borra nada: recupera. Sin esto, a media fiesta no hay ninguna
// forma de limpiar la pared.
//
// `siguienteId` NO se reinicia, a posta: si volviera a empezar por 1, el
// navegador del proyector tiene las fotos cacheadas un día entero y serviría la
// foto vieja del id 1 pegada a una canción nueva.
function buidar() {
  const cuantas = estado.peticiones.length
  estado.peticiones = []
  return cuantas
}

function buscar(id) {
  return estado.peticiones.find((x) => x.id === id)
}

function totalReacciones(p) {
  return Object.values(p.reacciones).reduce((n, x) => n + x, 0)
}

// Los bytes de la imagen nunca viajan en el JSON: se piden aparte a /foto/:id
// y así el navegador los cachea en vez de recibirlos en cada evento.
// Solo viajan las más recientes: el mur enseña 40 y el móvil 30, mandar las
// 200 que hay en memoria multiplica por cinco el tamaño de cada mensaje sin
// que nadie vea la diferencia.
const MAX_ENVIADAS = 50

function publico() {
  return {
    reaccionsDisponibles: REACCIONS,
    peticiones: estado.peticiones.slice(0, MAX_ENVIADAS).map((p) => ({
      id: p.id, cancion: p.cancion, nombre: p.nombre, missatge: p.missatge, ts: p.ts,
      foto: Boolean(p.foto),
      reacciones: p.reacciones,
      total: totalReacciones(p),
    })),
  }
}

// --- Aguantar un reinicio ----------------------------------------------
// Una noche entera es mucho rato para que un tropiezo se lleve por delante
// tres horas de mur. Se guarda solo el texto: los bytes de las fotos harían
// el fichero enorme y no compensa. Al volver, las peticiones siguen ahí sin
// foto, que es exactamente lo que ya sabe pintar cuando una foto se poda.
function instantania() {
  return {
    siguienteId: estado.siguienteId,
    peticiones: estado.peticiones.map((p) => ({
      id: p.id, cancion: p.cancion, nombre: p.nombre, missatge: p.missatge,
      reacciones: p.reacciones, ts: p.ts,
    })),
  }
}

// Un id tiene que ser un entero de verdad y de tamaño razonable. `Number
// .isFinite` no basta: con un id de 9e99 colado en el fichero, `9e99 + 1` da
// otra vez 9e99, el contador se queda clavado y TODAS las canciones nuevas
// comparten el mismo id — el mur y el móvil se vuelven locos toda la noche.
const MAX_ID = 1e9
const idValido = (id) => Number.isSafeInteger(id) && id > 0 && id < MAX_ID

function restaurar(datos) {
  if (!datos || !Array.isArray(datos.peticiones)) return 0
  const vistos = new Set()
  estado.peticiones = datos.peticiones
    .filter((p) => p && typeof p.cancion === 'string' && idValido(p.id))
    // Ids repetidos fuera: con dos iguales, reaccionar le sumaría siempre a la
    // primera y la segunda no se podría ni borrar.
    .filter((p) => !vistos.has(p.id) && vistos.add(p.id))
    .slice(0, MAX_PETICIONES)
    .map((p) => ({
      id: p.id,
      cancion: limpiar(p.cancion, MAX_CANCION),
      nombre: limpiar(p.nombre, MAX_NOMBRE),
      missatge: limpiar(p.missatge, MAX_MISSATGE),
      foto: null,
      reacciones: (p.reacciones && typeof p.reacciones === 'object' && !Array.isArray(p.reacciones))
        ? Object.fromEntries(Object.entries(p.reacciones)
            .filter(([k, v]) => IDS_REACCIO.includes(k) && Number.isFinite(v) && v >= 0))
        : {},
      ts: Number.isFinite(p.ts) ? p.ts : Date.now(),
    }))

  // El id que sigue nunca puede pisar uno ya usado: si se repitiera, el mur y
  // el móvil reaprovecharían la tarjeta vieja para una canción nueva.
  const mayor = estado.peticiones.reduce((n, p) => Math.max(n, p.id), 0)
  const guardado = idValido(datos.siguienteId) ? datos.siguienteId : 1
  estado.siguienteId = Math.max(guardado, mayor + 1)
  return estado.peticiones.length
}

module.exports = {
  estado, REACCIONS, añadir, reaccionar, esborrar, buidar, buscar, publico, limpiar, bloqueada,
  instantania, restaurar,
}

if (require.main === module) {
  const assert = require('assert')

  assert.strictEqual(limpiar('  hola\n\tmundo  ', 80), 'hola mundo')
  assert.strictEqual(limpiar('x'.repeat(200), 80).length, 80)
  assert.strictEqual(limpiar(null, 80), '')
  const sucio = 'a' + String.fromCharCode(0x200b) + 'b' + String.fromCharCode(0x202e) + 'c'
  assert.strictEqual(limpiar(sucio, 80), 'a b c', 'invisibles fuera')

  assert.ok(bloqueada('eres un SUBNORMAL'))
  assert.ok(bloqueada('PUTA'), 'mayúsculas')
  assert.ok(bloqueada('pùta'), 'tildes')
  assert.ok(bloqueada('ets un MALPARIT'), 'insultos en catalán')
  assert.ok(bloqueada('mongòlic'), 'con acento se normaliza')
  assert.ok(!bloqueada('Reputación'), 'no debe pillar subcadenas')
  assert.ok(!bloqueada('Despacito'))

  assert.ok(añadir({ cancion: 'a', nombre: '' }).error, 'canción muy corta')
  assert.ok(añadir({ cancion: 'tema puta madre', nombre: '' }).error, 'filtro en la canción')
  assert.ok(añadir({ cancion: 'Tema normal', nombre: '', missatge: 'ets un malparit' }).error,
    'el filtro también mira el mensaje')

  const conMissatge = añadir({ cancion: 'Tema amb frase', nombre: 'Bea', missatge: '  Va per tu!!  ' })
  assert.strictEqual(conMissatge.peticion.missatge, 'Va per tu!!', 'el mensaje se limpia')
  assert.strictEqual(añadir({ cancion: 'Sense frase', nombre: '' }).peticion.missatge, '')
  assert.strictEqual(
    añadir({ cancion: 'Frase llarga', nombre: '', missatge: 'x'.repeat(300) }).peticion.missatge.length,
    120, 'y se corta')

  const r = añadir({ cancion: 'Bohemian Rhapsody', nombre: 'Javi' })
  assert.ok(r.peticion)
  assert.deepStrictEqual(r.peticion.reacciones, {}, 'entra sin reacciones')

  // --- reacciones ---
  assert.ok(reaccionar(r.peticion.id, 'dj'))
  assert.ok(reaccionar(r.peticion.id, 'dj'))
  assert.ok(reaccionar(r.peticion.id, 'rock'))
  assert.deepStrictEqual(buscar(r.peticion.id).reacciones, { dj: 2, rock: 1 })
  assert.strictEqual(publico().peticiones.find((p) => p.id === r.peticion.id).total, 3)

  assert.strictEqual(reaccionar(r.peticion.id, 'inventat'), false, 'id fuera de la lista')
  assert.strictEqual(reaccionar(r.peticion.id, '../../etc/passwd'), false, 'ni rutas')
  assert.strictEqual(reaccionar(r.peticion.id, '<img onerror=x>'), false, 'ni html')
  assert.strictEqual(reaccionar(99999, 'dj'), false, 'petición que no existe')
  assert.deepStrictEqual(buscar(r.peticion.id).reacciones, { dj: 2, rock: 1 }, 'nada se coló')

  assert.ok(publico().reaccionsDisponibles.some((x) => x.id === 'dj'), 'la lista viaja en el stream')

  // --- fotos ---
  const jpgMinimo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20, 1)])
  const jpgUrl = 'data:image/jpeg;base64,' + jpgMinimo.toString('base64')

  const f = añadir({ cancion: 'Pokemon - Hazte con todo', nombre: 'Carles', foto: jpgUrl })
  assert.ok(f.peticion, 'jpeg válido entra')
  assert.ok(Buffer.isBuffer(f.peticion.foto.datos))
  assert.strictEqual(f.peticion.foto.mime, 'image/jpeg')

  // El mime del data URL miente: los bytes son un SVG. La firma lo caza.
  const svgUrl = 'data:image/png;base64,' + Buffer.from('<svg onload=alert(1)></svg>').toString('base64')
  assert.ok(añadir({ cancion: 'intento xss', nombre: '', foto: svgUrl }).error, 'firma no coincide')
  assert.ok(añadir({ cancion: 'svg directo', nombre: '', foto: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }).error, 'svg fuera')
  assert.ok(añadir({ cancion: 'no es data url', nombre: '', foto: 'http://malo/x.jpg' }).error, 'url remota fuera')
  const enorme = 'data:image/jpeg;base64,' + 'A'.repeat(900 * 1024)
  assert.ok(añadir({ cancion: 'foto enorme', nombre: '', foto: enorme }).error, 'tope de tamaño')

  // El JSON público no lleva bytes de imagen, solo el flag.
  const enviado = publico().peticiones.find((p) => p.id === f.peticion.id)
  assert.strictEqual(enviado.foto, true, 'el JSON solo dice si hay foto')
  assert.ok(!JSON.stringify(publico()).includes('datos'), 'sin bytes en el stream')

  // --- borrar ---
  const antes = publico().peticiones.length
  assert.ok(esborrar(f.peticion.id), 'la borra')
  assert.strictEqual(publico().peticiones.length, antes - 1)
  assert.strictEqual(buscar(f.peticion.id), undefined, 'y su foto ya no se sirve')
  assert.strictEqual(esborrar(f.peticion.id), false, 'borrar dos veces no rompe')

  // --- aguantar un reinicio ---
  const copia = instantania()
  assert.ok(!JSON.stringify(copia).includes('"datos"'), 'los bytes de foto no se guardan')

  const antesTotal = publico().peticiones.length
  estado.peticiones = []
  estado.siguienteId = 1
  assert.strictEqual(restaurar(copia), Math.min(antesTotal, MAX_PETICIONES) ||
    copia.peticiones.length, 'vuelven todas')
  assert.strictEqual(publico().peticiones[0].cancion, copia.peticiones[0].cancion, 'y en el mismo orden')
  assert.deepStrictEqual(buscar(r.peticion.id).reacciones, { dj: 2, rock: 1 }, 'con sus votos')
  assert.strictEqual(publico().peticiones.find((p) => p.id === r.peticion.id).foto, false,
    'sin foto tras el reinicio, y el JSON lo dice')

  // El id que sigue no puede pisar uno ya usado: si lo pisara, el mur
  // reaprovecharía la tarjeta vieja para una canción nueva.
  assert.ok(estado.siguienteId > Math.max(...estado.peticiones.map((p) => p.id)), 'id sin colisión')
  const nueva = añadir({ cancion: 'Després del reinici', nombre: '' })
  assert.ok(nueva.peticion, 'se puede seguir añadiendo')
  assert.strictEqual(estado.peticiones.filter((p) => p.id === nueva.peticion.id).length, 1, 'id único')

  // Un fichero corrupto o a medio escribir no puede tumbar el arranque.
  assert.strictEqual(restaurar(null), 0)
  assert.strictEqual(restaurar({}), 0)
  assert.strictEqual(restaurar({ peticiones: 'no es una lista' }), 0)
  assert.strictEqual(restaurar({ peticiones: [null, 42, { cancion: 'sense id' }] }), 0, 'basura fuera')
  restaurar({ peticiones: [{ id: 1, cancion: 'Bona', reacciones: { inventat: 9, dj: 3 } }] })
  assert.deepStrictEqual(buscar(1).reacciones, { dj: 3 }, 'reacciones inventadas fuera')
  assert.ok(!Object.prototype.hasOwnProperty.call(
    restaurar({ peticiones: [{ id: 1, cancion: 'x', reacciones: { __proto__: 9, dj: 1 } }] }) &&
    buscar(1).reacciones, '__proto__'), 'nada de tocar el prototipo')

  // Un id absurdo congela el contador: 9e99 + 1 vuelve a ser 9e99, así que
  // todas las canciones nuevas compartirían id y el mur se volvería loco.
  restaurar({ peticiones: [{ id: 9e99, cancion: 'id absurd' }, { id: 1, cancion: 'Bona' }] })
  assert.deepStrictEqual(estado.peticiones.map((p) => p.id), [1], 'id absurdo fuera')
  assert.ok(Number.isSafeInteger(estado.siguienteId), 'el contador sigue siendo un entero')
  const a = añadir({ cancion: 'Una', nombre: '' }).peticion
  const b = añadir({ cancion: 'Altra', nombre: '' }).peticion
  assert.notStrictEqual(a.id, b.id, 'y sigue dando ids distintos')

  restaurar({ siguienteId: 9e99, peticiones: [{ id: 1, cancion: 'Bona' }] })
  assert.ok(Number.isSafeInteger(estado.siguienteId), 'siguienteId absurdo tampoco cuela')

  // Dos con el mismo id: reaccionar le sumaría siempre a la primera y la
  // segunda no se podría ni borrar.
  restaurar({ peticiones: [{ id: 7, cancion: 'Primera' }, { id: 7, cancion: 'Repetida' }] })
  assert.strictEqual(estado.peticiones.length, 1, 'id repetido fuera')
  assert.strictEqual(estado.peticiones[0].cancion, 'Primera', 'se queda la primera')

  // --- vaciar el mur (va el último: se lo lleva todo por delante) ---
  añadir({ cancion: 'Una qualsevol', nombre: '' })
  const antesDeBuidar = estado.peticiones.length
  const idPrevio = estado.siguienteId
  assert.ok(antesDeBuidar > 0, 'hay algo que vaciar')
  assert.strictEqual(buidar(), antesDeBuidar, 'dice cuántas se ha llevado')
  assert.strictEqual(publico().peticiones.length, 0, 'el mur queda vacío')
  assert.strictEqual(instantania().peticiones.length, 0, 'y lo que se guarda en disco, también')
  assert.strictEqual(buidar(), 0, 'vaciar dos veces no rompe')

  // Si los ids volvieran a empezar por 1, el proyector serviría de su caché la
  // foto vieja del id 1 pegada a la canción nueva.
  assert.strictEqual(estado.siguienteId, idPrevio, 'el contador de ids no se reinicia')
  const trasBuidar = añadir({ cancion: 'La primera després de buidar', nombre: '' })
  assert.ok(trasBuidar.peticion, 'se puede seguir demanant')
  assert.ok(trasBuidar.peticion.id >= idPrevio, 'con un id que no pisa ninguno anterior')

  console.log('estado.js OK')
}

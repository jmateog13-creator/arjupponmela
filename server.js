'use strict'

const http = require('http')
const fs = require('fs')
const os = require('os')
const path = require('path')
const zlib = require('zlib')
const app = require('./estado')
const qr = require('./qr')

const PUERTO = process.env.PORT || 3000
const CLAVE_DJ = process.env.CLAVE_DJ || 'arjup'
const PUBLICO = path.join(__dirname, 'public')

// Dos modos, y lo que decide cuál es si hay un nombre de host publicado:
//
//   LOCAL     el portátil sirve la fiesta en el wifi del local. La dirección
//             es su IP, cambia cuando cambia el router, y va por http.
//   PUBLICAT  desplegado en internet. El nombre sale de `DIRECCION` si tienes
//             dominio propio, y si no del que te haya dado el proveedor
//             (`arjupponmela.onrender.com`). Va por https en los dos casos.
//
// El esquema hay que decirlo, no se puede deducir: el proveedor termina el TLS
// por su cuenta y a este proceso le llega la petición en claro por el puerto
// que le toque, así que desde aquí dentro un despliegue con https es
// indistinguible de un http pelado.
function ipDeLaRed() {
  for (const tarjetas of Object.values(os.networkInterfaces())) {
    for (const t of tarjetas || []) {
      if (t.family === 'IPv4' && !t.internal) return t.address
    }
  }
  return 'localhost'
}

// Render publica el nombre de host que te ha tocado en el entorno. Cogerlo de
// ahí evita el paso de «copia la URL que te ha salido y pégala en DIRECCION»,
// que es justo donde se falla: si te la dejas, el QR de la pared anuncia la IP
// local del contenedor —una `10.x` que no existe para nadie— y todo parece ir
// bien hasta que alguien intenta escanear.
const ANFITRIO = process.env.DIRECCION || process.env.RENDER_EXTERNAL_HOSTNAME || ''
const PUBLICAT = Boolean(ANFITRIO)
const ESQUEMA = process.env.ESQUEMA || (PUBLICAT ? 'https' : 'http')

let DIRECCION = ANFITRIO || `${ipDeLaRed()}:${PUERTO}`
// Un único sitio donde se arma la URL. Antes el `http://` estaba a fuego en
// las dos llamadas al QR y otra vez en «3 - SOCIS.html»: contra un dominio con
// TLS eso es un salto de más en el mejor caso y un aviso de «no segur» en el
// peor, justo en el momento de escanear.
let ENLLAC = `${ESQUEMA}://${DIRECCION}/`
let QR_SVG = qr.svg(ENLLAC)

// Si el portátil se reengancha al wifi, el router puede darle otra IP. Cuando
// pasa, la dirección de la pared y el QR apuntan a un sitio que ya no existe y
// nadie más puede entrar en toda la noche. Se revisa cada medio minuto: el mur
// coge la nueva del stream él solo, sin tocar nada.
// Publicado esto sobra: un dominio no se mueve.
if (!PUBLICAT) {
  setInterval(() => {
    const ahora = `${ipDeLaRed()}:${PUERTO}`
    if (ahora === DIRECCION) return
    console.log(`  ⚠  la IP ha canviat: ara és ${ESQUEMA}://${ahora}  (el mur i el QR ja s'han actualitzat)`)
    DIRECCION = ahora
    ENLLAC = `${ESQUEMA}://${DIRECCION}/`
    QR_SVG = qr.svg(ENLLAC)
    emitir()
  }, 30000).unref()
}

// En local la clave del DJ es un secreto de sala y `arjup` da igual: para
// probarla hay que estar dentro del wifi. Publicado es otra cosa — el dominio
// lo tiene cualquiera, y `POST /api/buidar` con la clave por defecto borra el
// mur entero a media fiesta. Mejor no arrancar que arrancar así.
if (PUBLICAT && CLAVE_DJ === 'arjup') {
  console.error('\n  x La festa està publicada però CLAVE_DJ és encara la de per defecte.')
  console.error('    Publicat, això és un botó de «buidar el mur» obert a internet.')
  console.error('    Posa CLAVE_DJ a alguna cosa llarga i torna a desplegar.\n')
  process.exit(1)
}

// --- SSE ---------------------------------------------------------------
const clientes = new Set()

// El mur y los móviles comparten stream: el número de conectados es
// básicamente cuánta gente tiene la web abierta ahora mismo.
function estadoPublico() {
  // `adreca` es lo que se pinta en la pared (sin esquema, se lee mejor en
  // grande); `enllac` es lo que se abre y lo que hay que copiar.
  return { ...app.publico(), connectats: clientes.size, adreca: DIRECCION, enllac: ENLLAC }
}

// Agrupar los avisos es lo que hace que esto aguante una fiesta. Sin ello,
// cada toque de un pato mandaba el estado entero a cada móvil conectado: con
// 100 móviles medimos 383 MB/s. Ahora sale un aviso por segundo pase lo que
// pase, y el retraso no lo nota nadie.
//
// A 500 ms y con 300 móviles medimos 4,5 MB/s (36 Mbps) sostenidos, que en el
// wifi de un local no se sostiene. A un aviso por segundo se queda en la
// mitad, y con el gzip de abajo baja de ahí. Un contador que tarda un segundo
// en subir nadie lo nota; una pared congelada porque el wifi va lleno, sí.
const MS_ENTRE_AVISOS = 1000
let hayCambios = false

// Único sitio por el que pasa cualquier cambio, así que también es el sitio
// donde se marca que hay que guardar en disco.
function emitir() {
  hayCambios = true
  porGuardar = true
}

function emitirAhora() {
  const datos = `data: ${JSON.stringify(estadoPublico())}\n\n`
  for (const c of clientes) {
    try { c.write(datos) } catch { clientes.delete(c) }
  }
}

setInterval(() => {
  if (!hayCambios || clientes.size === 0) return
  hayCambios = false
  emitirAhora()
}, MS_ENTRE_AVISOS).unref()

// --- Rate limit --------------------------------------------------------
// ponytail: por token de localStorage, no por IP — en una fiesta todos los
// móviles salen por el mismo NAT y limitar por IP bloquearía a la sala entera.
// Se salta borrando localStorage; frena el spam accidental, no a un atacante.
const ESPERA_MS = 15000
const ultimaPeticion = new Map()

function demasiadoRapido(token) {
  const ahora = Date.now()
  const previa = ultimaPeticion.get(token)
  if (previa && ahora - previa < ESPERA_MS) return true
  if (ultimaPeticion.size > 5000) ultimaPeticion.clear()
  ultimaPeticion.set(token, ahora)
  return false
}

// Una reacción por móvil, canción y pato. La página ya lo controla con
// localStorage, pero eso solo frena a quien usa la página: un bucle de `curl`
// subía un contador a millones y clavaba una canción arriba del mur toda la
// noche. La cuenta buena es esta, la del navegador solo pinta el botón.
// ponytail: en memoria y sin caducidad — 100 personas × 50 canciones × 5 patos
// son 25 000 claves cortas; si algún día se desmadra, caduca por tiempo.
const yaReaccionado = new Set()

function recordarReaccion(clave) {
  if (yaReaccionado.size > 200000) yaReaccionado.clear()
  yaReaccionado.add(clave)
}

// --- Helpers -----------------------------------------------------------
function json(res, codigo, cuerpo) {
  res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(cuerpo))
}

function leerCuerpo(req, tope) {
  return new Promise((resolve, reject) => {
    let datos = ''
    req.on('data', (trozo) => {
      datos += trozo
      if (datos.length > tope) { req.destroy(); reject(new Error('cuerpo demasiado grande')) }
    })
    req.on('end', () => {
      let cuerpo
      try { cuerpo = JSON.parse(datos || '{}') } catch { return reject(new Error('json inválido')) }
      // `null`, `42`, `"texto"`, `[1,2]`... son JSON válido pero no objetos: un
      // POST con body `null` reventaba el proceso entero al leer `cuerpo.token`
      // más abajo, y con esta app corriendo sola toda la noche eso apaga la
      // fiesta para las 100 personas de golpe. Se normaliza aquí una vez, en
      // vez de comprobarlo en cada ruta.
      if (typeof cuerpo !== 'object' || cuerpo === null || Array.isArray(cuerpo)) cuerpo = {}
      resolve(cuerpo)
    })
    req.on('error', reject)
  })
}

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
}

// Cuánto se puede quedar cada cosa en el móvil. Los patos y el logo no cambian
// en toda la noche: que se pidan una vez y no se vuelvan a pedir nunca. Sin
// esta cabecera el móvil se rebajaba los 275 KB de imágenes en CADA visita, y
// cien personas escaneando el QR a la vez son 30 MB de golpe en el wifi del
// local justo en el peor momento, el principio de la fiesta.
// El HTML no: ese se revalida siempre, por si toco algo a última hora.
const CACHE = {
  '.png': 'public, max-age=604800, immutable',
  '.svg': 'public, max-age=604800, immutable',
  '.ico': 'public, max-age=604800, immutable',
  '.css': 'public, max-age=604800, immutable',
  '.js': 'public, max-age=604800, immutable',
  '.html': 'no-cache',
}

// Comprimir un PNG no sirve de nada (ya viene comprimido) y gastaría CPU. El
// texto sí: el index son 22 KB que se quedan en ~5.
const COMPRIMIBLE = new Set(['.html', '.css', '.js', '.svg'])

// Los ficheros de `public/` no cambian mientras dura la fiesta, así que se leen
// del disco una vez y se guardan ya comprimidos. Cada carga de un móvil eran
// siete lecturas de disco más siete gzip; ahora es memoria y ya está.
const estaticos = new Map()

function servirEstatico(req, res, nombre) {
  const destino = path.join(PUBLICO, nombre)
  if (!destino.startsWith(PUBLICO)) return json(res, 403, { error: 'no' })

  const enviar = (guardado) => {
    const acepta = /\bgzip\b/.test(req.headers['accept-encoding'] || '')
    const comprimido = acepta && guardado.gzip
    const cuerpo = comprimido ? guardado.gzip : guardado.datos
    const cabeceras = {
      'Content-Type': guardado.tipo,
      'Cache-Control': guardado.cache,
      'Content-Length': cuerpo.length,
    }
    if (comprimido) {
      cabeceras['Content-Encoding'] = 'gzip'
      // Sin esto, un proxy por el medio podría servirle los bytes comprimidos
      // a un navegador que no había pedido gzip.
      cabeceras.Vary = 'Accept-Encoding'
    }
    res.writeHead(200, cabeceras)
    res.end(cuerpo)
  }

  const guardado = estaticos.get(destino)
  if (guardado) return enviar(guardado)

  fs.readFile(destino, (err, datos) => {
    if (err) return json(res, 404, { error: 'no encontrado' })
    const ext = path.extname(destino)
    const nuevo = {
      datos,
      tipo: TIPOS[ext] || 'application/octet-stream',
      cache: CACHE[ext] || 'no-cache',
      gzip: null,
    }
    if (!COMPRIMIBLE.has(ext)) {
      estaticos.set(destino, nuevo)
      return enviar(nuevo)
    }
    zlib.gzip(datos, (e, apretado) => {
      // Si el gzip falla, se manda el original: más vale lento que roto.
      if (!e && apretado.length < datos.length) nuevo.gzip = apretado
      estaticos.set(destino, nuevo)
      enviar(nuevo)
    })
  })
}

// --- Servidor ----------------------------------------------------------
const servidor = http.createServer(async (req, res) => {
  try {
    await gestionar(req, res)
  } catch (e) {
    // Última red: `http.createServer(async ...)` no espera la promesa que
    // devuelve el handler, así que cualquier excepción no cazada aquí dentro
    // se convertía en un rechazo sin manejar y Node mataba TODO el proceso —
    // no esa petición, el servidor entero, para las 100 personas a la vez.
    // Probado de verdad: un POST con body `null` bastaba para tirarlo.
    console.error('Petición reventada, seguimos vivos:', e.message)
    try { if (!res.headersSent) json(res, 500, { error: 'error del servidor' }) } catch { /* ya no hay nada que hacer */ }
  }
})

async function gestionar(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`)
  const ruta = url.pathname

  // Un GET simple no lleva preflight, pero si algún navegador lo manda, que no
  // se quede sin respuesta: la página diría «servidor apagado» sin serlo.
  if (req.method === 'OPTIONS' && (ruta === '/api/adreca' || ruta === '/qr.svg')) {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
    })
    return res.end()
  }

  if (req.method === 'GET') {
    // Dos páginas y punto: la de la gente y el mur que se proyecta.
    if (ruta === '/') return servirEstatico(req, res, 'index.html')
    if (ruta === '/mur' || ruta === '/pantalla') return servirEstatico(req, res, 'mur.html')

    // Lo consulta «3 - SOCIS.html», que se abre como file:// y por eso
    // necesita permiso de origen cruzado. Solo dice la IP local, que cualquiera
    // en el mismo wifi ya puede ver.
    if (ruta === '/api/adreca') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
      })
      return res.end(JSON.stringify({ adreca: DIRECCION, enllac: ENLLAC }))
    }

    // El QR de la dirección de arriba: sale en el mur y en «3 - PER A LA
    // PENYA». Escanear es lo que hace que nadie tenga que teclear una IP.
    // Origen cruzado porque ese fichero se abre como file://.
    if (ruta === '/qr.svg') {
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-cache',
      })
      return res.end(QR_SVG)
    }

    if (ruta === '/stream') {
      // El mensaje son ~10 KB de JSON con el texto de 50 canciones, y el texto
      // no cambia nunca: sólo suben los contadores. Comprimirlo lo deja en
      // ~1 KB. Con 300 móviles eso es la diferencia entre saturar el wifi del
      // local y no notarlo. El navegador lo descomprime solo, así que las dos
      // páginas no se enteran de nada.
      const comprime = /\bgzip\b/.test(req.headers['accept-encoding'] || '')

      const cabeceras = {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      }
      if (comprime) cabeceras['Content-Encoding'] = 'gzip'
      res.writeHead(200, cabeceras)

      // Z_SYNC_FLUSH en cada escritura: sin esto gzip se guarda los bytes
      // esperando llenar el bloque y la pared se queda congelada aunque el
      // servidor esté mandando. windowBits/memLevel bajos a posta: cada móvil
      // tiene su propio contexto de compresión y con 300 la memoria cuenta.
      const salida = comprime
        ? zlib.createGzip({ flush: zlib.constants.Z_SYNC_FLUSH, windowBits: 14, memLevel: 7 })
        : res
      if (comprime) {
        salida.pipe(res)
        salida.on('error', () => { clientes.delete(salida); res.destroy() })
      }

      clientes.add(salida)
      // Solo a quien acaba de entrar. Avisar a todos en cada conexión hacía
      // que abrir 100 móviles disparara 100 envíos completos a 100 clientes.
      salida.write(`data: ${JSON.stringify(estadoPublico())}\n\n`)
      emitir() // el resto verá subir el contador en el próximo aviso agrupado
      // Latido como evento de verdad, no como comentario `: ping`: los
      // comentarios no disparan nada en el navegador, y la pared necesita una
      // señal de vida para distinguir «no pasa nada» de «se cayó la conexión».
      const latido = setInterval(() => {
        try { salida.write('event: batec\ndata: 1\n\n') } catch { /* ya se ha ido */ }
      }, 20000)
      req.on('close', () => {
        clearInterval(latido)
        clientes.delete(salida)
        if (comprime) salida.destroy()
        emitir()
      })
      return
    }

    const foto = ruta.match(/^\/foto\/(\d+)$/)
    if (foto) {
      const p = app.buscar(Number(foto[1]))
      if (!p || !p.foto) return json(res, 404, { error: 'no hay foto' })
      res.writeHead(200, {
        'Content-Type': p.foto.mime,
        'Content-Length': p.foto.datos.length,
        // Inmutable: el id nunca cambia de imagen, así el mur la pide una vez.
        'Cache-Control': 'public, max-age=86400, immutable',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Content-Type-Options': 'nosniff',
      })
      return res.end(p.foto.datos)
    }

    return servirEstatico(req, res, ruta.replace(/^\//, ''))
  }

  if (req.method === 'POST') {
    // El data URL de una foto de 600 KB ocupa ~800 KB en base64.
    const tope = ruta === '/api/peticion' ? 900 * 1024 : 8192
    let cuerpo
    try { cuerpo = await leerCuerpo(req, tope) } catch (e) { return json(res, 400, { error: e.message }) }

    if (ruta === '/api/peticion') {
      const token = app.limpiar(cuerpo.token, 40)
      if (!token) return json(res, 400, { error: 'sin token' })
      if (demasiadoRapido(token)) return json(res, 429, { error: 'Espera un poc, crack' })

      const r = app.añadir({
        cancion: cuerpo.cancion,
        nombre: cuerpo.nombre,
        missatge: cuerpo.missatge,
        foto: cuerpo.foto,
      })
      if (r.error) return json(res, 400, { error: r.error })
      emitir()
      return json(res, 200, { id: r.peticion.id })
    }

    if (ruta === '/api/reaccio') {
      const token = app.limpiar(cuerpo.token, 40)
      if (!token) return json(res, 400, { error: 'sin token' })

      const id = Number(cuerpo.id)
      const clave = `${token}:${id}:${cuerpo.reaccio}`
      // Repetir es un doble toque, no un error: contestamos que sí y no
      // sumamos. Si diéramos error, el móvil pintaría un aviso rojo por
      // tocar dos veces el mismo pato.
      if (yaReaccionado.has(clave)) return json(res, 200, { ok: true })

      // Apuntar solo si ha contado de verdad: si la canción aún no existe o
      // el pato no vale, un reintento legítimo tiene que poder sumar.
      if (!app.reaccionar(id, cuerpo.reaccio)) return json(res, 400, { error: 'no val' })
      recordarReaccion(clave)
      emitir()
      return json(res, 200, { ok: true })
    }

    // Lo único con clave: borrar. Es el botón de pánico del DJ.
    if (ruta === '/api/esborrar') {
      if (cuerpo.clave !== CLAVE_DJ) return json(res, 401, { error: 'clau' })
      if (!app.esborrar(Number(cuerpo.id))) return json(res, 404, { error: 'no existe' })
      emitir()
      return json(res, 200, { ok: true })
    }

    // Vaciar el mur entero. El botón nuclear de verdad: hasta que existió esto,
    // la única forma documentada de limpiar era «reinicia el servidor», y desde
    // que hay `estat.json` reiniciar ya no borra nada — recupera. A media fiesta
    // eso dejaba al DJ sin ninguna salida.
    if (ruta === '/api/buidar') {
      if (cuerpo.clave !== CLAVE_DJ) return json(res, 401, { error: 'clau' })
      const cuantas = app.buidar()
      emitir()
      // A disco ya, no dentro de cinco segundos: si el portátil se apaga justo
      // ahora, el mur tiene que seguir vacío al volver, no resucitar entero.
      guardar()
      console.log(`  · el DJ ha buidat el mur (${cuantas} cançons)`)
      return json(res, 200, { ok: true, esborrades: cuantas })
    }

    if (ruta === '/api/dj/comprovar') {
      if (cuerpo.clave !== CLAVE_DJ) return json(res, 401, { error: 'clau' })
      return json(res, 200, { ok: true })
    }
  }

  json(res, 404, { error: 'no encontrado' })
}

// --- Aguantar un reinicio ----------------------------------------------
// Tres horas de mur no se pueden ir porque alguien cierre la ventana negra o
// el portátil se reinicie. Se guarda el texto en un fichero al lado y se
// recupera al arrancar. Las fotos no: abultan y sin ellas se ve igual de bien.
// Al lado del código cuando es el portátil de casa. Publicado, el disco del
// proveedor se borra en cada despliegue y en cada reinicio, así que si hay un
// disco persistente montado se le pasa la ruta por `ESTAT` y el mur sobrevive.
// Sin disco esto sigue arrancando: se empieza de cero, como la primera vez.
const FICHERO = process.env.ESTAT || path.join(__dirname, 'estat.json')
let porGuardar = false

function guardar() {
  if (!porGuardar) return
  porGuardar = false
  try {
    // Escribir en un temporal y renombrar: si se corta la luz a media
    // escritura, el fichero bueno sigue entero en vez de quedar a medias.
    const temporal = FICHERO + '.tmp'
    fs.writeFileSync(temporal, JSON.stringify(app.instantania()))
    fs.renameSync(temporal, FICHERO)
  } catch (e) {
    console.error('No s\'ha pogut guardar l\'estat:', e.message)
  }
}

try {
  const recuperadas = app.restaurar(JSON.parse(fs.readFileSync(FICHERO, 'utf8')))
  if (recuperadas) console.log(`  · recuperades ${recuperadas} cançons de l'última vegada`)
} catch { /* primera vez, o fichero ilegible: se empieza de cero */ }

setInterval(guardar, 5000).unref()
// Ctrl-C y cierre de la ventana: guardar antes de irse.
for (const senyal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(senyal, () => { guardar(); process.exit(0) })
}

// Red final, para lo que ni el try/catch de arriba llegue a cazar (código que
// corre fuera del ciclo de la petición, un callback perdido, lo que sea). Sin
// esto, cualquier fallo inesperado apagaba la fiesta entera de golpe.
process.on('uncaughtException', (e) => console.error('Excepción no cazada, seguimos vivos:', e))
process.on('unhandledRejection', (e) => console.error('Promesa rechazada sin cazar, seguimos vivos:', e))

// Render ho demana per escrit: «Every Render web service must bind to a port on
// host 0.0.0.0 to serve HTTP requests». Sense host, Node escolta en `::` i
// l'escàner de ports del proveïdor pot no vore-ho MAI: el servei es queda per
// sempre en «waking up», el navegador no rep res, i en el panell tot apareix en
// verd perquè el contenidor sí que està viu. Dos hores de buscar-ho.
//
// En local es deixa el de Node, que escolta en les dos famílies alhora i fa que
// `localhost` òbriga igual per IPv4 que per IPv6.
const ESCOLTA = PUBLICAT ? { port: PUERTO, host: '0.0.0.0' } : { port: PUERTO }

servidor.listen(ESCOLTA, () => {
  console.log(`arjupponmela${PUBLICAT ? '  (publicat)' : '  (local)'}`)
  console.log(`  escoltant en    : ${ESCOLTA.host || '::'}:${PUERTO}`)
  console.log(`  en este portátil : http://localhost:${PUERTO}`)
  console.log(`  para los móviles : ${ENLLAC}      <-- este es el que se pasa a la peña`)
  console.log(`  el mur           : http://localhost:${PUERTO}/mur`)
  console.log(`  clave para borrar: ${CLAVE_DJ}`)
  if (CLAVE_DJ === 'arjup') console.log('  ⚠  cámbiala: CLAVE_DJ=loquesea npm start')
})

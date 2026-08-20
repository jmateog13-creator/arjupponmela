// Prova de càrrega: simula una festa amb molta gent alhora i mesura què surt
// pel stream, que és per on es pot ofegar el servidor.
const http = require('http')
const zlib = require('zlib')

const BASE = process.env.BASE || 'http://localhost:3000'
const MOBILS = Number(process.env.MOBILS || 100)
const SEGONS = Number(process.env.SEGONS || 10)

function post(ruta, cos) {
  return new Promise((resolve) => {
    const datos = JSON.stringify(cos)
    const req = http.request(BASE + ruta, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(datos) },
    }, (res) => {
      let cos = ''
      res.on('data', (t) => { cos += t })
      res.on('end', () => resolve({ codi: res.statusCode, cos }))
    })
    req.on('error', () => resolve({ codi: 0, cos: '' }))
    req.end(datos)
  })
}

// Ids que existeixen ara mateix. El servidor només guarda les 200 últimes: si
// reaccionàrem sempre als ids 1..20, a mitja prova ja no existirien i les
// reaccions es perdrien sense que el comptador ho diguera.
const idsVius = []
function recordarId(id) {
  idsVius.push(id)
  if (idsVius.length > 150) idsVius.shift()
}

// Cada "mòbil" obre el stream i compta quants bytes rep. Demana gzip, com fa
// qualsevol navegador: sense això mesuraríem el text pla, que no és el que
// passa pel wifi, i el número eixiria deu vegades més gran del que és.
function obrirStream(estadistiques) {
  return new Promise((resolve) => {
    const req = http.get(BASE + '/stream', { headers: { 'Accept-Encoding': 'gzip' } }, (res) => {
      // Els bytes que compten són els de la xarxa, abans de descomprimir.
      res.on('data', (trozo) => { estadistiques.bytes += trozo.length })

      const text = res.headers['content-encoding'] === 'gzip'
        ? res.pipe(zlib.createGunzip())
        : res
      text.on('data', (trozo) => {
        estadistiques.missatges += (trozo.toString().match(/^data: /gm) || []).length
      })
      text.on('error', () => {})
    })
    req.on('error', () => {})
    resolve(req)
  })
}

async function main() {
  const est = { bytes: 0, missatges: 0 }
  console.log(`Obrint ${MOBILS} connexions…`)
  const connexions = []
  for (let i = 0; i < MOBILS; i++) connexions.push(await obrirStream(est))
  await new Promise((r) => setTimeout(r, 1000))

  const bytesInicials = est.bytes
  est.bytes = 0
  est.missatges = 0

  console.log(`Bombardejant ${SEGONS}s: peticions i reaccions alhora…`)
  const inici = Date.now()
  let peticions = 0
  let reaccions = 0
  let rebutjades = 0
  let reaccionsPerdudes = 0

  const feines = []
  for (let i = 0; i < MOBILS; i++) {
    feines.push((async () => {
      while (Date.now() - inici < SEGONS * 1000) {
        if (Math.random() < 0.2 || !idsVius.length) {
          const r = await post('/api/peticion', {
            cancion: 'Cançó de prova ' + Math.random().toString(36).slice(2, 8),
            nombre: 'Mòbil' + i,
            missatge: 'Va per la penya',
            token: 'carrega-' + i + '-' + Math.random(),
          })
          if (r.codi === 200) {
            peticions++
            try { recordarId(JSON.parse(r.cos).id) } catch { /* res */ }
          } else rebutjades++
        } else {
          // Amb token, com el mòbil de veritat: el servidor només compta una
          // reacció per mòbil, cançó i pato. Repetir contesta 200 i no suma.
          const r = await post('/api/reaccio', {
            id: idsVius[Math.floor(Math.random() * idsVius.length)],
            reaccio: ['dj', 'ballar', 'rock', 'xupito', 'festa'][Math.floor(Math.random() * 5)],
            token: 'carrega-' + i,
          })
          r.codi === 200 ? reaccions++ : reaccionsPerdudes++
        }
        await new Promise((r) => setTimeout(r, 100 + Math.random() * 200))
      }
    })())
  }
  await Promise.all(feines)
  await new Promise((r) => setTimeout(r, 500))

  const segons = (Date.now() - inici) / 1000
  const mb = est.bytes / 1024 / 1024
  console.log('')
  console.log('  primer missatge (per mòbil) :', (bytesInicials / MOBILS / 1024).toFixed(1), 'KB')
  console.log('  peticions acceptades        :', peticions, '| rebutjades (límit):', rebutjades)
  console.log('  reaccions                   :', reaccions, '| perdudes:', reaccionsPerdudes)
  console.log('  missatges del stream        :', est.missatges)
  console.log('  DADES ENVIADES TOTAL        :', mb.toFixed(1), 'MB en', segons.toFixed(1), 's')
  console.log('  → per segon                 :', (mb / segons).toFixed(2), 'MB/s')
  console.log('  → per mòbil i minut         :', (mb / MOBILS / segons * 60 * 1024).toFixed(0), 'KB/min')

  connexions.forEach((c) => c.destroy())
  process.exit(0)
}

main()

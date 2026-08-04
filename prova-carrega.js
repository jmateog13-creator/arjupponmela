// Prova de càrrega: simula una festa amb molta gent alhora i mesura què surt
// pel stream, que és per on es pot ofegar el servidor.
const http = require('http')

const BASE = process.env.BASE || 'http://localhost:3000'
const MOBILS = Number(process.env.MOBILS || 100)
const SEGONS = Number(process.env.SEGONS || 10)

function post(ruta, cos) {
  return new Promise((resolve) => {
    const datos = JSON.stringify(cos)
    const req = http.request(BASE + ruta, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(datos) },
    }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)) })
    req.on('error', () => resolve(0))
    req.end(datos)
  })
}

// Cada "mòbil" obre el stream i compta quants bytes rep.
function obrirStream(estadistiques) {
  return new Promise((resolve) => {
    const req = http.get(BASE + '/stream', (res) => {
      res.on('data', (trozo) => {
        estadistiques.bytes += trozo.length
        estadistiques.missatges += (trozo.toString().match(/^data: /gm) || []).length
      })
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

  const feines = []
  for (let i = 0; i < MOBILS; i++) {
    feines.push((async () => {
      while (Date.now() - inici < SEGONS * 1000) {
        if (Math.random() < 0.2) {
          const codi = await post('/api/peticion', {
            cancion: 'Cançó de prova ' + Math.random().toString(36).slice(2, 8),
            nombre: 'Mòbil' + i,
            missatge: 'Va per la penya',
            token: 'carrega-' + i + '-' + Math.random(),
          })
          codi === 200 ? peticions++ : rebutjades++
        } else {
          const codi = await post('/api/reaccio', {
            id: 1 + Math.floor(Math.random() * 20),
            reaccio: ['dj', 'ballar', 'rock', 'xupito', 'festa'][Math.floor(Math.random() * 5)],
          })
          if (codi === 200) reaccions++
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
  console.log('  reaccions                   :', reaccions)
  console.log('  missatges del stream        :', est.missatges)
  console.log('  DADES ENVIADES TOTAL        :', mb.toFixed(1), 'MB en', segons.toFixed(1), 's')
  console.log('  → per segon                 :', (mb / segons).toFixed(2), 'MB/s')
  console.log('  → per mòbil i minut         :', (mb / MOBILS / segons * 60 * 1024).toFixed(0), 'KB/min')

  connexions.forEach((c) => c.destroy())
  process.exit(0)
}

main()

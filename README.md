# arjupponmela

Mur de peticions en directe per a L'Arjup (Benicarló). La gent escriu una cançó
amb la seua foto al mòbil i ix projectada al mur a l'instant. El hashtag de
Twitter de sempre, però sense Twitter i sense recarregar.

La interfaz está en catalán; este README y los comentarios del código, en
castellano.

Cero dependencias. Solo Node.

## Antes de nada: instala Node

Una vez, desde [nodejs.org](https://nodejs.org) — el botón LTS. Sin esto no
arranca nada, y los arrancadores te lo dirán en vez de fallar en silencio.

## Arrancar: los archivos, por orden

**Paso 1 — según tu ordenador. Solo uno de los dos:**

- **`1 - ARRANCAR (MAC).command`** — doble clic. La primera vez macOS lo
  bloquea por venir de internet: **clic derecho → Abrir → Abrir**, y ya está
  para siempre.
- **`1 - ARRANCAR (WINDOWS).bat`** — doble clic.

Los dos hacen lo mismo: levantan el servidor y abren solas las tres pestañas
(el mur, la vista de la gente y la del enlace con el QR). **No cierres la
ventana negra** durante la fiesta: si la cierras, se apaga todo. La clave para
borrar está arriba del archivo, en la línea `CLAVE_DJ=…`.

**Paso 2 — `2 - PROJECTOR.html`** — doble clic en el ordenador del proyector.
Lleva al mur; una vez dentro, doble clic para pantalla completa.

**Paso 3 — `3 - SOCIS.html`** — doble clic. Te enseña el enlace que
hay que pasar por el grupo, con un botón para copiarlo y el QR.

El paso 1 tiene que ser un `.command` o un `.bat`, y no un `.html`: **el
navegador no puede arrancar un servidor**, ninguna página web puede ejecutar
programas en tu ordenador. Los pasos 2 y 3 sí son `.html` normales.

### Las dos cosas que hay que hacer una vez

1. **Deja pasar a Node por el cortafuegos.** La primera vez que arranques,
   Windows o macOS preguntará. Di que **sí, en redes privadas**. Si dices que
   no, los móviles no entrarán y no verás ningún error que lo explique: la
   página simplemente no cargará.
2. **Que el ordenador no se duerma.** En Mac lo resuelve `caffeinate`, que ya
   va dentro del arrancador. **En Windows no hay equivalente**: ponlo a mano en
   *Configuración → Sistema → Inicio y suspensión → No suspender nunca*. Si el
   portátil se duerme a media fiesta, se acabó la fiesta.

Y prueba la dirección **desde tu propio móvil**, en el wifi del local, antes de
pasarla al grupo. Que cargue es la prueba de que el cortafuegos está bien.

A mano, si lo prefieres:

```bash
npm start
```

## El enlace que se pasa a la peña

Hay **dos modos**, y lo que decide cuál es si hay un nombre de host publicado.

### Publicado (el de la fiesta)

El enlace es `https://arjupponmela.onrender.com` y lo abre cualquiera: wifi del
local, datos móviles, desde casa. Es el modo que hay que usar en la fiesta, y la
razón es simple: **los móviles de la peña no van a estar en el mismo wifi que el
portátil**, y una IP `192.168.x.x` no existe fuera de esa red. Se escanea el QR,
el navegador se queda cargando para siempre, y no hay manera de arreglarlo desde
el portátil.

No hay que configurar la dirección: Render publica el nombre de host en
`RENDER_EXTERNAL_HOSTNAME` y el servidor lo coge de ahí. Si algún día compras un
dominio propio, `DIRECCION` manda sobre eso.

Ver [Desplegar](#desplegar) para cómo se monta.

### Local (para probar en casa)

Sin `DIRECCION`. El servidor coge la IP del portátil en su wifi y el enlace es
algo como `http://192.168.1.66:3000` — te la dice `3 - SOCIS.html`, la ventana
negra al arrancar, y también sale en grande abajo del mur.

Tres cosas que hay que saber de este modo:

- Los móviles tienen que estar en **el mismo wifi** que el ordenador. Con datos
  móviles no entran. No hay vuelta de hoja.
- Windows preguntará si permite conexiones a Node **la primera vez en cada red
  nueva**. Marca **las dos casillas** (privadas y públicas): si no, los móviles
  no entran aunque estén en el wifi correcto. El wifi de un local suele quedar
  catalogado como «pública», no como «privada».
- Si el ordenador cambia de red, la dirección cambia. El mur se actualiza solo
  en 30 s, pero el enlace que ya hayas pasado por WhatsApp deja de valer.

Y ojo con los routers de bar: muchos llevan *aislamiento de clientes* activado,
y entonces los móviles ven internet pero no ven al portátil. Eso tampoco tiene
arreglo desde aquí.

## Dos páginas, y nada más

- **`/`** — la persona. Escribe canción, nombre, **una frase** y foto, y
  reacciona con los patos a lo que ya está en el mur.
- **`/mur`** — **lo que se proyecta** y lo que el DJ tiene en su ordenador,
  como un muro de Facebook. Sin botones, sin nada que tocar. Doble clic para
  pantalla completa y ahí se queda toda la noche.

Todo lo que se envía sale directo al mur. El DJ no aprueba nada: mira el mur
como todos y pincha lo que le dé la gana.

## El mur

Arriba, el logo, en qué diapositiva vas de cuántas, y el contador de móviles
conectados.

**Una petición por pantalla**, a lo grande y centrada: foto, canción, la frase
que haya escrito la persona, quién la pide y los patos que le han caído.

- **Pasa sola** cada 8 segundos.
- **Se puede subir y bajar** a mano: rueda del ratón, flechas del teclado,
  barra espaciadora o el dedo. Usa `scroll-snap` del navegador, sin librerías.
  Al llegar al final da la vuelta.
- Si alguien la toca, el pase automático **se para 20 segundos** para no pelear
  con la mano.
- Cuando entra una petición nueva, **salta a ella** al momento.
- Arriba a la derecha, en qué diapositiva vas y cuántas hay.

Los mandos están juntos al principio de `public/mur.html`: `MAX_DIAPOSITIVES`
(cuántas se guardan, 40), `SEGONS_PER_DIAPO` (8000 ms) y
`PAUSA_DESPRES_DE_TOCAR` (20000 ms).

Tres cosas que costaron y conviene no deshacer: el CSS **no** lleva
`scroll-behavior: smooth` (combinado con `scroll-snap` obligatorio el navegador
cancela el desplazamiento y te devuelve a la primera); la clase `actual` solo
se reaplica cuando **cambia** la diapositiva (el evento `scroll` dispara decenas
de veces por gesto y reiniciaba la animación sin parar); y las tarjetas se
identifican por `id + ts`, no solo por `id` — al reiniciar el servidor los ids
vuelven a empezar por 1 y la pared reaprovechaba tarjetas viejas, enseñando
canciones que ya no existían.

## Nada de recargar: se actualiza solo

**No hay que refrescar nada.** Las dos páginas reciben los cambios en directo
por SSE; el mur salta a la petición nueva en cuanto entra.

Lo que sí puede pasar en una noche larga es que la conexión se caiga (el wifi,
el portátil que se duerme, el servidor que se reinicia). El peligro real es que
**se caiga en silencio**: el navegador cree que sigue conectado, no llega nada,
y la pared se queda toda la noche enseñando lo mismo sin que nadie lo note. Eso
lo vigila:

- El servidor manda un latido (`event: batec`) cada 20 s aunque no pase nada.
  Es un evento de verdad y no un comentario `: ping`, porque los comentarios no
  disparan nada en el navegador y no sirven como señal de vida.
- Si pasan **45 s sin recibir nada**, el mur enseña una banda roja
  «SENSE CONNEXIÓ — RECONNECTANT…» y vuelve a abrir el stream.
- Si a los **2 minutos** sigue caído, recarga la página entero él solo.
- En el móvil, lo mismo con un aviso pequeño y un botón **Refrescar** al lado.
  Además comprueba al volver del bloqueo de pantalla, sin esperar.
- En el mur, la tecla **R** recarga a mano. No hay botón a la vista a propósito:
  eso se está proyectando.

Probado matando el servidor a mitad: sale el aviso, la pared sigue pasando
diapositivas, y al volver el servidor se recupera sola en menos de un minuto.

Abajo, la URL grande y el QR.

## Las reacciones

En vez de emojis genéricos, los patos de L'Arjup: **TEMÀS** (pato DJ),
**A BALLAR** (bailarina), **ROCK** (punky), **XUPITO** (dos chupitos) y
**FESTA** (gorro de fiesta). Salen en la lista del móvil y acumulados en cada
tarjeta del mur.

Se cambian en `estado.js` (`REACCIONS`): añade el id y deja la imagen en
`public/reaccions/<id>.png`. El servidor solo acepta ids de esa lista — si no,
cualquiera podría pedir `../../loquesea` como reacción. Un voto por pato y por
móvil (`localStorage`); puedes darle a varios patos distintos en la misma
canción.

## Moderación

El DJ puede borrar. En la página de la gente, abajo del todo, hay un enlace
discreto («· sóc el DJ ·»): metes la clave y cada canción gana un botón
**«✕ Esborrar del mur»**. Borra la petición y su foto de memoria, así deja de
servirse también para quien tuviera la URL. Eso y vaciar el mur entero son las
dos únicas cosas con clave en toda la aplicación.

Además:

1. **Filtro de palabras** en `estado.js` (`PALABRAS_BLOQUEADAS`), castellano y
   catalán. **Amplíala con lo que se diga en Benicarló antes de la fiesta.** Escribe las entradas sin acentos (`mongolic`, no
   `mongòlic`): el filtro normaliza antes de comparar. No pilla `p·u·t·a` ni
   leetspeak.
2. **Botón nuclear**: en modo DJ, **`☢ BUIDAR EL MUR SENCER`**. Se lleva todas
   las canciones de golpe y deja la pared en blanco. Pide confirmación dos
   veces a propósito: esto se toca con prisa y a oscuras, y no tiene vuelta.

   Ojo: **reiniciar el servidor ya no vacía nada**. Desde que existe
   `estat.json`, arrancar de nuevo *recupera* el mur entero. Por eso hace falta
   este botón — si no, a media fiesta te quedas sin salida.

La clave por defecto es `arjup`; los dos arrancadores la ponen en `arjup2026`.
**Cámbiala antes de la fiesta**, que la de ejemplo está publicada aquí.

## Fotos

El móvil las reduce a 1200 px y JPEG antes de subirlas (una foto de cámara son
4 MB y en el proyector no se nota la diferencia), y las endereza leyendo la
orientación EXIF con `createImageBitmap` — sin eso, medio carrete del iPhone
saldría de lado en la pared. El campo no lleva `capture`, así que en iPhone se
puede elegir del carrete y no solo disparar la cámara.

El servidor rechaza lo que no sea JPG/PNG/WebP de verdad — comprueba la firma
del archivo, no lo que el navegador diga, para que nadie cuele un SVG con
scripts en el proyector. Tope 600 KB por foto, 60 fotos con imagen en memoria:
las más viejas sueltan la imagen y conservan el texto.

Los bytes se piden a `/foto/:id?v=<ts>` aparte del JSON, así el mur cachea cada
imagen en vez de recibirla en cada actualización. El `?v=` lleva el `ts` y no es
decorativo: la caché es de un día y `immutable`, y si el servidor arranca de
cero los ids vuelven a empezar por 1 — sin el `ts`, el proyector sacaría de su
caché la foto vieja del id 1 pegada a una canción nueva.

## Logo y QR

- `public/logo.png` — ya está el de L'Arjup. Sale en las dos páginas y como
  favicon.
- El QR lo genera el propio servidor en `/qr.svg`, con la dirección de esa
  noche. Sale en la esquina del mur y en «3 - SOCIS». No hay que
  prepararlo ni regenerarlo: si el portátil cambia de wifi y la IP cambia,
  basta con reiniciar y el QR ya apunta al sitio nuevo.

  Lo dibuja `qr.js`, sin dependencias (corrección M, versiones 1 a 6, hasta
  106 caracteres). `node qr.js` comprueba Reed-Solomon, las cadenas de
  formato y una huella de una matriz ya validada con un lector real.

## Aguantar la noche

Medido con 300 móviles conectados a la vez, machacando mucho más de lo que
machaca gente real:

| | antes | ahora |
|---|---|---|
| tráfico sostenido | 4,52 MB/s (36 Mbps) | **0,26 MB/s (2 Mbps)** |
| por móvil y minuto | 926 KB | **53 KB** |
| primer mensaje al entrar | 19,1 KB | **0,2 KB** |

Tres cosas lo consiguen, y las tres importan:

- **El stream va comprimido** (`gzip`, `Content-Encoding`). El mensaje son
  ~10 KB de JSON con el texto de 50 canciones que no cambia nunca; comprimido
  se queda en ~1 KB. El navegador lo descomprime solo.
- **Un aviso por segundo** como mucho, pase lo que pase (`MS_ENTRE_AVISOS`).
- **Los bytes de las fotos nunca van por el stream**, se piden a `/foto/:id`.

Y para que la noche no se caiga:

- **`estat.json`** — el texto del mur se guarda cada 5 segundos y se recupera
  al arrancar. Probado con `kill -9`: vuelven las canciones y sus votos. Las
  fotos no se guardan (abultan); las páginas ya saben pintar una canción sin
  foto. Un fichero corrupto u hostil no impide arrancar.
- **`caffeinate`** — `ARRANCAR (MAC).command` impide que el portátil se duerma
  mientras el servidor viva. Si se duerme, se acaba la fiesta.
- **Si cambia la IP** (el portátil se reengancha al wifi y el router le da otra),
  el servidor lo detecta en 30 s y actualiza la dirección del mur y el QR solos.

Memoria: unos 190 MB con 300 conectados, y con 700 fotos subidas se queda en
~360 MB y deja de crecer (sólo se guardan las 60 fotos más recientes).

## Desplegar

No hay dependencias, así que sirve cualquier host que corra Node: Render,
Railway, Fly, un VPS. Hay un `render.yaml` listo porque Render da un enlace
`https` gratis sin comprar dominio.

### GitHub Pages no vale

Conviene decirlo porque es la trampa obvia: **Pages solo sirve ficheros, no
ejecuta Node.** `jmateog13-creator.github.io/arjupponmela` cargaría la página y
nada más — `POST /api/peticion` daría 404, `/stream` no existiría, y `/qr.svg`
tampoco, que lo dibuja el servidor. El mur estaría muerto. GitHub guarda el
código; hace falta otro sitio que lo corra.

### Los pasos

1. **Sube el repositorio a GitHub** — ya está en
   `github.com/jmateog13-creator/arjupponmela` (privado vale).
2. **En Render**: *New → Blueprint*, elige el repo. Lee el `render.yaml` y crea
   el servicio y las variables solo.
3. **Copia la `CLAVE_DJ`** que Render ha generado: panel del servicio →
   *Environment*. Es la del botón de vaciar el mur; no está en el repositorio.
4. **Comprueba** que `https://arjupponmela.onrender.com` abre, y que el QR de
   abajo del mur lleva ahí.

La dirección no hay que ponerla en ningún sitio: Render publica el nombre de
host en `RENDER_EXTERNAL_HOSTNAME` y el servidor lo lee. Si el nombre
`arjupponmela` estuviera pillado, Render te dará otro y el QR se adaptará solo.

Si algún día quieres dominio propio: cómpralo (~12 €/año), añádelo en *Settings
→ Custom Domains*, copia los DNS en tu registrador, y pon una variable
`DIRECCION` con el dominio — manda sobre lo que diga Render.

### Variables

| | Para qué |
|---|---|
| `DIRECCION` | Solo si tienes dominio propio, sin esquema: `arjupponmela.com`. Manda sobre `RENDER_EXTERNAL_HOSTNAME`. |
| `CLAVE_DJ` | La clave de borrar y vaciar. **Obligatoria**: publicado, el servidor se niega a arrancar si sigue siendo la de por defecto. |
| `ESTAT` | Ruta del fichero de estado. Solo si montas disco persistente. |
| `ESQUEMA` | `http`/`https`. Solo si necesitas forzarlo; normalmente se deduce. |
| `PORT` | Lo pone el proveedor. No la toques. |

### Lo que hay que saber del plan gratis

- **Una sola instancia**, y esto no es negociable en ningún plan. Las fotos,
  quién está conectado al stream y quién ya ha reaccionado viven en memoria del
  proceso. Con dos instancias cada móvil vería media fiesta según dónde le
  mandara el balanceador. El `render.yaml` fija `numInstances: 1`.
- **Se duerme** a los 15 minutos sin visitas y tarda ~50 s en despertar. A media
  fiesta no pasa, hay tráfico constante, pero el primero que escanee el QR se
  come esos 50 segundos mirando una pantalla en blanco — y ese primero es el que
  decide si esto se usa. Truco barato: abre el enlace tú cinco minutos antes.
- **No hay disco**, así que cada despliegue y cada reinicio se lleva el mur
  entero por delante. Durante la fiesta no debería reiniciarse.

Los dos últimos se quitan con el plan starter (7 $/mes, se cancela al día
siguiente). El `render.yaml` lleva al final el bloque exacto que hay que añadir.

### Qué pasa con los arrancadores

`1 - ARRANCAR (…)` y el modo local siguen funcionando igual, para probar en casa.
`3 - SOCIS.html` pregunta primero al servidor publicado y, si no contesta, al
portátil, así que vale para los dos casos sin tocar nada.

## Aguante: qué pasa con 100 personas a la vez

Medido, no supuesto. `node prova-carrega.js` con el servidor arrancado: 100
móviles con el stream abierto, mandando peticiones y reacciones sin parar.

| | Antes | Ahora |
|---|---|---|
| Datos enviados (10 s) | 4.126 MB | **16 MB** |
| Por segundo | 383 MB/s | **1,5 MB/s** |
| Por móvil y minuto | 230 MB/min | **0,9 MB/min** |

El problema no era el número de peticiones: era que **cada toque de un pato
mandaba el estado entero a cada móvil conectado**. Dos cambios lo arreglaron:

1. **Avisos agrupados** (`MS_ENTRE_AVISOS` en `server.js`): pase lo que pase
   sale como mucho 1 mensaje por segundo. Un segundo de retraso que no
   nota nadie.
2. **Solo viajan las 50 más recientes** (`MAX_ENVIADAS` en `estado.js`): el mur
   enseña 40 y el móvil 30, mandar las 200 de memoria era tirar bytes.

**Memoria**: con 240 fotos de tamaño real (180 KB) se queda en **119 MB**. En el
peor caso imaginable — 400 fotos apuradas al tope de 600 KB — sube a 299 MB y
**ahí se queda**, no crece más: las fotos viejas sueltan la imagen. El plan free
de Render da 512 MB, así que entra con holgura.

**Lo que no aguantaría**: subir el tope de foto o `MAX_FOTOS` mucho. 60 fotos ×
600 KB ya son 36 MB solo de imágenes, y el vaivén de convertirlas multiplica el
consumo. Si alguna vez hace falta más, hay que guardarlas en disco o en un
servicio aparte, no en memoria.

## Límites conocidos

- **Las fotos** viven solo en memoria: si el servidor se reinicia, las canciones
  y sus votos vuelven (`estat.json`), pero sin imagen. Las páginas ya saben
  pintar una canción sin foto, así que se ve bien igual.
- Para vaciar el mur de verdad está el botón `☢ BUIDAR EL MUR SENCER` del modo
  DJ. Reiniciar **no** vale: recupera.
- El límite de 1 petición cada 15 s va por token de `localStorage`, no por IP
  (en una fiesta todos los móviles salen por el mismo router y limitar por IP
  bloquearía a la sala entera). Se salta borrando datos del navegador — frena
  el spam sin querer, no a alguien empeñado.
- El contador de móviles cuenta pestañas abiertas, no personas. Cuenta también
  el mur.
- La clave del DJ se guarda en `sessionStorage`: si cierras la pestaña, vuelves
  a meterla. A propósito, para que un móvil prestado no se quede abierto.
- Sin buscador de Spotify: la gente escribe el título a mano.
- El ratón se esconde solo a los 3 segundos quieto y vuelve al moverlo.

## El agujero que sí podía tirar el servidor

Node solo tiene un proceso. Si una petición lanza una excepción que nadie caza,
**no muere esa conexión: muere el proceso entero**, y con él la fiesta para las
100 personas a la vez.

Lo comprobé mandando un `POST /api/peticion` con el cuerpo `null` (JSON válido,
pero no es un objeto): la línea `cuerpo.token` explotaba con
`TypeError: Cannot read properties of null`, y como `http.createServer(async...)`
no espera la promesa que le devuelve el handler, esa excepción se convertía en
un rechazo sin cazar y Node se cerraba solo. Reproducido de verdad, no en
teoría: un `curl` bastaba para apagar la fiesta.

Dos capas ahora:

1. **La causa**: `leerCuerpo()` normaliza cualquier JSON que no sea un objeto
   (`null`, un número, un texto, un array) a `{}` antes de que ninguna ruta lo
   toque.
2. **La red**: todo el manejador vive dentro de un `try/catch`
   (`gestionar()` en `server.js`). Cualquier excepción — esta o una que no se
   me haya ocurrido — devuelve 500 a esa petición y dice el proceso vivo para
   todas las demás. Además, `process.on('uncaughtException'/'unhandledRejection')`
   como último resguardo para lo que corra fuera del ciclo de una petición.

Probado con una excepción inventada a propósito en una ruta que no existe en el
código real, solo para confirmar que la red caza cosas que no anticipé: 500 al
cliente, el servidor sigue vivo, sigue aceptando peticiones normales después.

## Comprobar que sigue bien

```bash
npm test
```

Y si tocas algo del stream, vuelve a medir el aguante:

```bash
MOBILS=100 SEGONS=10 node prova-carrega.js
```

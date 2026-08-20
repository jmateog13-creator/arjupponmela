#!/bin/bash
# Doble clic en este archivo y la fiesta está montada.
# (Un .html no puede hacer esto: el navegador no puede arrancar un servidor.)

# Cambia la clave aquí si quieres otra.
export CLAVE_DJ="arjup2026"
export PORT="${PORT:-3000}"

cd "$(dirname "$0")" || exit 1

echo ""
echo "  ARJUPPONMELA"
echo "  ==========="
echo ""

if ! command -v node > /dev/null 2>&1; then
  echo "  ✗ No tens Node instal·lat."
  echo "    Instal·la'l des de https://nodejs.org i torna a fer doble clic."
  echo ""
  read -r -p "  Prem Enter per a tancar. "
  exit 1
fi

# Si havia quedat un servidor obert d'abans, el tanquem.
ANTERIOR=$(lsof -ti:"$PORT" 2>/dev/null)
if [ -n "$ANTERIOR" ]; then
  echo "  · Tancant el servidor anterior…"
  echo "$ANTERIOR" | xargs kill 2>/dev/null
  sleep 1
fi

node server.js &
SERVIDOR=$!

# Que el portàtil no s'adorma a mitja festa: si s'adorm, s'acaba tot. El
# `-w` fa que este guardià se'n vaja tot sol quan el servidor pare.
caffeinate -dimsu -w "$SERVIDOR" 2>/dev/null &

# Si el servidor peta al arrancar, no obrim pestanyes a un lloc buit.
sleep 1.5
if ! kill -0 "$SERVIDOR" 2>/dev/null; then
  echo ""
  echo "  ✗ El servidor no ha arrancat. Mira l'error de dalt."
  echo ""
  read -r -p "  Prem Enter per a tancar. "
  exit 1
fi

# `open` és de macOS. Si algú obri este fitxer en un altre sistema (el Git Bash
# de Windows, per exemple), no existeix i les tres pestanyes no s'obrin. Abans
# igualment es cantava «✓ Tot llest, s'han obert tres pestanyes», que és mentira
# i et deixa esperant una finestra que no arribarà mai.
if command -v open > /dev/null 2>&1; then
  open "http://localhost:$PORT/mur"
  sleep 0.5
  open "http://localhost:$PORT/"
  sleep 0.5
  # També l'enllaç per al grup: porta el QR ja fet amb la IP d'esta nit.
  open "3 - SOCIS.html"

  echo ""
  echo "  ✓ Tot llest. S'han obert tres pestanyes:"
  echo "      · PROJECTOR → arrossega-la al projector i fes doble clic per a pantalla completa"
  echo "      · MÒBIL     → així és com ho veuran els socis al seu mòbil"
  echo "      · SOCIS     → l'enllaç i el QR per a passar pel grup"
  echo ""
else
  echo ""
  echo "  ⚠  Este fitxer és per a Mac i ací no hi ha 'open': no s'obrirà cap pestanya."
  echo "     Si estàs en Windows, tanca açò i fes doble clic en:"
  echo "         1 - ARRANCAR (WINDOWS).bat"
  echo ""
  echo "     El servidor sí que està amunt. Pots obrir-les a mà:"
  echo "         http://localhost:$PORT/mur"
  echo "         http://localhost:$PORT/"
  echo ""
fi
echo "  Clau per a esborrar: $CLAVE_DJ"
echo ""
echo "  ⚠  NO TANQUES ESTA FINESTRA durant la festa: si la tanques, s'apaga tot."
echo ""

# Al cerrar la ventana, el trap se lleva el servidor por delante.
trap 'kill $SERVIDOR 2>/dev/null' EXIT
wait $SERVIDOR

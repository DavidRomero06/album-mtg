# Álbum MTG

Colección, álbumes, mazos y precios de Magic: The Gathering. Página estática; la colección se guarda en el navegador de cada dispositivo y, si se activa en Ajustes, se sincroniza a través de Firestore (Firebase, plan gratuito).

- `node construir/catalogo.mjs`: descarga el catálogo de Scryfall y los precios de MTGJSON en `web/datos/`.
- `node construir/verificar.mjs`: comprueba que no falta ninguna carta respecto al recuento oficial por edición y a MTGJSON.
- Versiones casi iguales: el catálogo agrupa las impresiones con el mismo dibujo, marco y borde (`P.v`) y `pistas()` en `web/app.js` dice en qué fijarse. Si cambian los campos del catálogo, sube `FORMA` en `construir/catalogo.mjs`.
- `node construir/empaquetar.mjs`: crea un solo `album-mtg.html` que se abre con doble clic.
- `.github/workflows/publicar.yml`: rehace el catálogo cada día y publica `web/` en GitHub Pages.
- `firestore.rules`: reglas de acceso. No se publican solas: al cambiarlas hay que pegarlas en la consola de Firebase, en Firestore > Reglas.
- Si se pierden todos los dispositivos conectados: en la consola de Firebase, copiar el campo `s` del documento `meta/clave` y pegarlo en Ajustes, donde se escribe el código.
- Prueba de sincronización: `node pruebas/sinc.mjs CARPETA` (una copia de `web/` con datos ficticios), con el emulador de Firestore en marcha (`npx firebase-tools emulators:start --only firestore --project demo-album`, Java 25).
- Pruebas: `node pruebas/muestra.mjs D && node construir/catalogo.mjs D datos && node construir/empaquetar.mjs a.html datos && node pruebas/app.mjs a.html` (requiere Playwright).
- Cartas que faltan: `cartas/anadidas.json` (añadidas a mano) y `web/avisos.json` (respuestas), según [cartas/REVISION.md](cartas/REVISION.md). Prueba: `node pruebas/faltan.mjs CARPETA`.
- Baneadas: salen de las legalidades de Scryfall al construir el catálogo (un bit por formato en la posición 7 de cada carta), así que se renuevan con él cada día.
- Escáner (`web/escaner.js`, `web/huella.js`): compara la imagen de la cámara con una huella de cada carta, sin enviar nada fuera. `node construir/huellas.mjs` (requiere `npm install --no-save jpeg-js@0.4.4`) crea `web/datos/huellas.bin.gz`; parte del índice ya publicado y solo mira las cartas nuevas. El modelo sale de `construir/entrenar.py`. Prueba: `node pruebas/escaner.mjs`.

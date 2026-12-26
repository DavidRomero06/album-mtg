# Álbum MTG

Colección, álbumes, mazos y precios de Magic: The Gathering. Página estática; la colección se guarda en el navegador de cada dispositivo.

- `node construir/catalogo.mjs`: descarga el catálogo de Scryfall y los precios de MTGJSON en `web/datos/`.
- `node construir/verificar.mjs`: comprueba que no falta ninguna carta respecto al recuento oficial por edición y a MTGJSON.
- `node construir/empaquetar.mjs`: crea un solo `album-mtg.html` que se abre con doble clic.
- `.github/workflows/publicar.yml`: rehace el catálogo cada día y publica `web/` en GitHub Pages.
- Pruebas: `node pruebas/muestra.mjs D && node construir/catalogo.mjs D datos && node construir/empaquetar.mjs a.html datos && node pruebas/app.mjs a.html` (requiere Playwright).

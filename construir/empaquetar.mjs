// Une la app y los datos en un solo archivo HTML que se abre con doble clic.
import fs from 'node:fs';
const [, , salida = 'album-mtg.html', datos = 'web/datos'] = process.argv;
let h = fs.readFileSync('web/index.html', 'utf8');
const js = ['app', 'faltan', 'huella', 'escaner'].map((n) => fs.readFileSync(`web/${n}.js`, 'utf8')).join('\n').replaceAll('</script', '<\\/script');
const b64 = ['catalogo.json.gz', 'precios.json.gz', 'ids.bin.gz'].map((n) => `<script type="text/plain" data-archivo="${n}">${fs.readFileSync(`${datos}/${n}`).toString('base64')}</script>`).join('\n');
h = h.replace(/<link rel="(icon|apple-touch-icon)"[^>]*>\n?/g, '').replace(/<link rel="manifest"[^>]*>\n?/, '')
  .replace('<link rel="stylesheet" href="estilo.css">', () => `<style>${fs.readFileSync('web/estilo.css', 'utf8')}</style>`)
  .replace(/<script src="(faltan|huella|escaner)\.js"><\/script>\n?/g, '').replace('<script src="app.js"></script>', () => `${b64}\n<script>${js}</script>`);
fs.writeFileSync(salida, h);
console.log(salida, (h.length / 1e6).toFixed(1) + ' MB');

// Petición de una carta que falta, respuesta y aviso. Uso: node pruebas/faltan.mjs carpeta-web-con-datos-ficticios [capturas]
import { createRequire } from 'node:module'; import assert from 'node:assert/strict'; import http from 'node:http'; import fs from 'node:fs'; import zlib from 'node:zlib';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright'); const W = process.argv[2], cap = process.argv[3]; let avisos = [];
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0], f = W + (u === '/' ? '/index.html' : u); if (u === '/avisos.json') return r.end(JSON.stringify(avisos)); if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' }[f.split('.').pop()] || 'application/octet-stream'); r.end(fs.readFileSync(f)); }).listen(0);
const nav = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] }), errores = [], c = await nav.newContext({ viewport: { width: 1100, height: 850 }, serviceWorkers: 'block' }), p = await c.newPage();
p.setDefaultTimeout(5000); p.on('pageerror', (e) => errores.push(e.message)); await c.route(/scryfall/, (r) => r.abort()); const abrir = async (r) => { await p.goto(`http://localhost:${srv.address().port}/#${r}`); await p.reload(); await p.waitForSelector('#vista h1, #tot'); await p.waitForTimeout(250); };
const png = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 630; c.height = 880; const x = c.getContext('2d'); x.fillStyle = '#476'; x.fillRect(0, 0, 630, 880); return c.toDataURL('image/png').split(',')[1]; });
await abrir('faltan');
// mientras escribe, enseña lo que ya existe y no envía el formulario al abrirlo
await p.fill('#fpet [name=nombre]', 'relampago'); await p.waitForSelector('#parecidas .c'); if (cap) await p.screenshot({ path: cap + '/faltan-parecidas.png', fullPage: true }); await p.click('#parecidas .c'); await p.waitForSelector('#ficha[open] #otras'); await p.click('[data-a=cerrar]'); assert.equal(await p.evaluate(() => peticiones.length), 0);
assert.equal(await p.inputValue('#fpet [name=nombre]'), 'relampago');
const enviar = async (o) => { for (const [k, v] of Object.entries(o)) await (k === 'set' ? p.selectOption('#fpet [name=set]', v) : p.fill(`#fpet [name=${k}]`, v)); await p.setInputFiles('#fpet [name=foto]', { name: 'c.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }); await p.click('#fpet button.p'); await p.waitForTimeout(250); };
await enviar({ nombre: '<b>Promo</b>', edicion: 'Feria', num: '7' }); await enviar({ nombre: 'Rara de Feria', num: '' }); await enviar({ nombre: 'Otra', num: '' });
assert.equal(await p.locator('.pet').count(), 3); assert.match(await p.textContent('.pets'), /Pendiente de revisar/); assert.equal(await p.locator('#navavisos .num').count(), 0);
const [u1, u2] = await p.evaluate(() => peticiones.map((x) => x.u)), t = Date.now() + 1000, id = await p.evaluate(() => idDe(K.P.o[2]));
avisos = [{ p: u1, r: 'anadida', id, t }, { p: u2, r: 'datos', nota: 'Hace falta ver el número.', t }, { p: 'ajena', r: 'anadida', id, t }];
await abrir('coleccion'); assert.equal(await p.textContent('#navavisos .num'), '2');
// una carta añadida que este dispositivo aún no tiene en su catálogo no se anuncia todavía
avisos[0].id = '00000000-0000-4000-8000-000000000000'; await abrir('coleccion'); assert.equal(await p.textContent('#navavisos .num'), '1'); avisos[0].id = id;
await abrir('coleccion'); await p.click('#navavisos'); await p.waitForTimeout(150); assert.equal(await p.locator('.pet.nuevo').count(), 2); if (cap) await p.screenshot({ path: cap + '/avisos.png' });
await p.click('.pet [data-ver]'); await p.waitForSelector('#ficha[open] #otras'); await p.click('[data-a=cerrar]');
await abrir('avisos'); assert.equal(await p.locator('.pet.nuevo').count(), 0); assert.equal(await p.locator('#navavisos .num').count(), 0);
// completar datos descarta la respuesta anterior y conserva la foto
await p.waitForTimeout(900); await p.click('[data-a=completar-pet]'); await p.fill('#fpetc [name=num]', '9'); await p.click('#fpetc button.p'); await p.waitForTimeout(250); assert.equal(await p.locator('.pet').count(), 1); assert.ok(await p.evaluate(() => peticiones[1].foto.length > 100));
// si el catálogo diario trae esa edición y número con el mismo nombre, avisa solo
await p.evaluate(async () => { const x = peticiones[2]; Object.assign(x, { nombre: 'relámpago ficticio', set: 'aaa', num: '1' }); await guardar('peticiones'); }); await abrir('coleccion'); assert.equal(await p.textContent('#navavisos .num'), '1');
// pedida en un idioma que el catálogo no tiene: no vale la versión en otro idioma, ni escrita con ceros delante
await p.evaluate(async () => { const x = peticiones[2]; Object.assign(x, { num: '0001', idi: 'fr' }); await guardar('peticiones'); }); assert.equal(await p.evaluate(() => resultado(peticiones[2])), null); assert.equal(await p.evaluate(() => { const k = resultado({ ...peticiones[2], idi: 'es' })?.k; return k === undefined ? '' : idioma(k); }), 'es'); await p.evaluate(async () => { peticiones[2].idi = ''; await guardar('peticiones'); });
await p.setViewportSize({ width: 390, height: 844 }); for (const r of ['faltan', 'avisos']) { await abrir(r); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390); if (cap) await p.screenshot({ path: `${cap}/movil-${r}.png` }); }
await p.evaluate(() => { location.hash = 'faltan'; }); await p.click('[data-a=borrar-pet]'); await p.click('#fp button.p'); await p.waitForTimeout(250); assert.equal(await p.evaluate(() => peticiones.length), 2);
// cartas añadidas a mano: entran en el catálogo, salvo la que Scryfall ya trae
if (process.env.ANADIDAS) { const K = JSON.parse(zlib.gunzipSync(fs.readFileSync(W + '/datos/catalogo.json.gz'))); assert.equal(K.cartas.filter((c) => c[0] === 'Carta de Feria').length, 1); assert.ok(!K.cartas.some((c) => c[0] === 'Repetida')); }
assert.deepEqual(errores, []); console.log('Peticiones y avisos correctos'); await nav.close(); srv.close();

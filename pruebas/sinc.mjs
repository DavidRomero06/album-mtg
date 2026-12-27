// Tres dispositivos contra el emulador oficial de Firestore, con las reglas reales. Uso: node pruebas/sinc.mjs CARPETA (copia de web/ con datos ficticios)
// Antes: npx firebase-tools emulators:start --only firestore --project demo-album (puerto 8085, con firestore.rules)
import { createRequire } from 'node:module'; import assert from 'node:assert/strict'; import http from 'node:http'; import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright'); const W = process.argv[2], EMU = process.env.EMULADOR || 'http://127.0.0.1:8085'; let bajadas = 0;
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0], f = W + (u === '/' ? '/index.html' : u); if (u.includes('.gz')) bajadas++; if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', { html: 'text/html', js: 'text/javascript', css: 'text/css' }[f.split('.').pop()] || 'application/octet-stream'); let b = fs.readFileSync(f); if (u === '/app.js') b = String(b).replace(/const PROYECTO = '[^']*'/, "const PROYECTO = 'demo-album'"); r.end(b); }).listen(0); const URLA = `http://localhost:${srv.address().port}/`;
const RAIZ = EMU + '/v1/projects/demo-album/databases/(default)/documents';
await fetch(EMU + '/emulator/v1/projects/demo-album/databases/(default)/documents', { method: 'DELETE' });
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }; let commits = 0, leidos = 0, antesDeEscribir = null, cortado = false;
const puente = async (r) => { const q = r.request(); if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors }); if (cortado) return r.abort();
  const c = q.url().includes(':commit'); if (c) { commits++; if (antesDeEscribir) { const f = antesDeEscribir; antesDeEscribir = null; await f(); } }
  const x = await fetch(q.url().replace('https://firestore.googleapis.com', EMU), { method: q.method(), body: q.postData() ?? undefined }), t = await x.text(); if (q.url().includes(':runQuery') && x.ok) leidos += JSON.parse(t).filter((y) => y.document).length; await r.fulfill({ status: x.status, headers: cors, contentType: 'application/json', body: t }); };
const nav = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] }), errores = [];
const nuevo = async () => { const c = await nav.newContext({ serviceWorkers: 'block' }), p = await c.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', (e) => errores.push(e.message)); await c.route(/scryfall/, (r) => r.abort()); await c.route(/firestore\.googleapis\.com/, puente); await p.goto(URLA); await p.waitForSelector('#tot').catch(async (e) => { console.log(await p.textContent('#vista'), errores); throw e; }); return p; };
const ajustes = async (p) => { await p.evaluate(() => { if ($('#ficha').open) $('#ficha').close(); location.hash = 'ajustes'; ir(); }); await p.waitForSelector('#fs, #esinc'); };
const quieto = (p) => p.waitForFunction(() => !enCurso && sinc && /Sincronizado/.test(estadoS));
const ya = async (p) => { await p.evaluate(() => sincronizar()); await quieto(p); }, n = (p) => p.evaluate(() => [col.length, col.reduce((a, e) => a + e.n, 0), albumes.length]);
const codigo = async (p) => { await ajustes(p); await p.click('[data-a="otro-dispositivo"]'); await p.waitForSelector('.codigo'); const c = await p.textContent('.codigo'); await p.click('#ficha [data-a="cerrar"]'); return c; };
const con = async (p, k) => { await ajustes(p); await p.fill('#fs input', k); await p.click('#fs button'); await p.waitForTimeout(700); };
const add = (p, i, x = {}) => p.evaluate(async ([i, x]) => { col.push({ u: nuevoId(), n: 1, fin: 0, est: 'NM', ...x, ...refDe(K.P.o[i]) }); await guardarCol(); }, [i, x]);
const A = await nuevo(), B = await nuevo(); assert.equal(bajadas, 6); await A.reload(); await A.waitForSelector('#tot'); assert.equal(bajadas, 6, 'la segunda apertura no descarga datos');
// conexión: el primero activa, el segundo no puede activar y entra con un código de un solo uso
await add(A, 0, { n: 3 }); await add(B, 1, { firma: true });
await ajustes(A); await A.click('[data-a="primer-dispositivo"]'); await quieto(A);
await ajustes(B); await B.click('[data-a="primer-dispositivo"]'); await B.waitForTimeout(700); assert.equal(await B.evaluate(() => sinc), null, 'solo hay un primer dispositivo'); assert.match(await B.textContent('#aviso'), /ya hay otro/);
await con(B, 'AAAA-AAAA'); assert.equal(await B.evaluate(() => sinc), null); const c1 = await codigo(A); await con(B, c1.toLowerCase()); await quieto(B); await ya(A); assert.deepEqual(await n(A), [2, 4, 0]); assert.deepEqual(await n(B), [2, 4, 0]);
const C = await nuevo(); await con(C, c1); assert.equal(await C.evaluate(() => sinc), null, 'el código no sirve dos veces');
const antes = commits; await ya(A); await ya(B); assert.equal(commits, antes, 'sin cambios no se escribe');
// borrar en A y editar en B a la vez
await A.evaluate(async () => { col = col.filter((e) => !e.firma); await guardarCol(); }); await B.evaluate(async () => { col.find((e) => !e.firma).n = 5; albumes.push({ u: 'al', n: 'Z', tipo: 'libre', ids: [] }); await guardarCol(); await guardar('albumes'); });
await ya(A); await ya(B); await ya(A); for (const p of [A, B]) assert.deepEqual(await n(p), [1, 5, 1]);
// los dos cambian la misma carta y B se cuela entre la lectura y la escritura de A: gana el cambio más reciente
await A.evaluate(async () => { col[0].notas = 'viejo'; await guardarCol(); }); await B.waitForTimeout(20); await B.evaluate(async () => { col[0].notas = 'nuevo'; await guardarCol(); });
antesDeEscribir = () => ya(B); await ya(A); for (const p of [A, B]) assert.equal(await p.evaluate(() => col[0].notas), 'nuevo');
// ajustes, mazos y precios: cada uno cambia algo distinto y los dos acaban igual
const id = (p, i) => p.evaluate((i) => idDe(K.P.o[i]), i), luego = '2099-01-01T00:00:00Z';
await A.selectOption('#fuente', 'tcgplayer'); await ajustes(B); await B.fill('#cambio', '1.25'); await B.press('#cambio', 'Tab');
await A.evaluate(async () => { mazos.push({ u: 'mz', n: 'Mi mazo', f: 'modern', c: [{ id: idDe(K.P.o[0]), n: 4, z: 'm' }] }); await guardar('mazos'); });
const i0 = await id(A, 0), i1 = i0[0] + (await id(A, 1)).slice(1); // mismo grupo de precios
await A.evaluate(async ([i, t]) => { vivos[i] = { t, cardmarket: [111], tcgplayer: [222] }; await guardar('vivos'); }, [i0, luego]); await B.evaluate(async ([i, t]) => { vivos[i] = { t, cardmarket: [333], tcgplayer: [444] }; await guardar('vivos'); }, [i1, luego]);
await ya(A); await ya(B); await ya(A); await ya(B); const todo = (p) => p.evaluate(([a, b]) => ({ aj: { ...aj }, sel: $('#fuente').value, m: mazos.find((x) => x.u === 'mz')?.c[0].n, v: [vivos[a]?.tcgplayer[0], vivos[b]?.tcgplayer[0]] }), [i0, i1]);
for (const p of [A, B]) assert.deepEqual(await todo(p), { aj: { fuente: 'tcgplayer', cambio: 1.25 }, sel: 'tcgplayer', m: 4, v: [222, 444] });
{ const k = commits; await ya(A); await ya(B); assert.equal(commits, k, 'los precios no rebotan entre dispositivos'); }
// sin conexión: se avisa, no se pierde nada y luego se envía
cortado = true; await add(A, 2); await A.evaluate(() => sincronizar()); assert.match(await A.evaluate(() => estadoS), /Sin conexión/); cortado = false; await ya(A); await ya(B); assert.deepEqual(await n(B), [2, 6, 1]);
// colección grande y fotos: varios lotes y varias páginas; el tercer dispositivo lo recibe todo
await A.evaluate(async () => { for (let i = 0; i < 900; i++) col.push({ u: 'g' + i, n: 1, fin: 0, est: 'NM', nombre: 'G' + i, foto: i < 40 ? 'x'.repeat(150000) : '', t: 1 }); await guardarCol(); }); await ya(A);
await con(C, await codigo(A)); await quieto(C); assert.deepEqual(await n(C), [902, 906, 1]); assert.deepEqual((await todo(C)).aj, { fuente: 'tcgplayer', cambio: 1.25 }, 'un dispositivo nuevo recibe los ajustes, no los pisa'); assert.equal(await C.evaluate(() => col.filter((e) => e.foto?.length === 150000).length), 40);
await new Promise((r) => setTimeout(r, 10500)); await ya(C); leidos = 0; await ya(C); assert.equal(leidos, 0, 'sin cambios no se relee nada');
// peticiones: copia pública sin `visto`, y vacía al borrarla
const pub = async () => (await (await fetch(RAIZ + '/peticiones')).json()).documents.map((d) => d.fields.d.stringValue);
await A.evaluate(async () => { peticiones.push({ u: 'p1', nombre: 'Rara', visto: 1, m: Date.now() }); await sincronizar(); }); await quieto(A); assert.deepEqual(JSON.parse((await pub())[0]).nombre, 'Rara'); assert.ok(!(await pub())[0].includes('visto'));
await A.evaluate(async () => { recordar('peticiones'); peticiones = []; sellar('peticiones'); await sincronizar(); }); await quieto(A); assert.deepEqual(await pub(), ['']);
// un desconocido no puede leer, listar ni escribir
const s = await A.evaluate(() => sinc.s), mal = 'x'.repeat(43), D = 'projects/demo-album/databases/(default)/documents', w = (name, fields) => fetch(RAIZ + ':commit', { method: 'POST', body: JSON.stringify({ writes: [{ update: { name: `${D}/${name}`, fields } }] }) }).then((r) => r.status), v = (x) => ({ stringValue: x });
for (const r of ['/meta/clave', '/meta', '/codigos', '/datos', `/datos/${mal}/x`, `/datos/${mal}/x/al`]) assert.equal((await fetch(RAIZ + r)).status, 403, r);
assert.equal(await w('meta/clave', { s: v(mal) }), 403); assert.equal(await w(`datos/${mal}/x/z`, { m: { integerValue: '1' }, c: v('col'), d: v('') }), 403); assert.equal(await w('peticiones/p2', { m: { integerValue: '1' }, d: v('x'), h: v('x') }), 403); assert.equal(await w('codigos/AAAAAAAA', { s: v(mal), hasta: { timestampValue: new Date().toISOString() } }), 403);
await fetch(`${RAIZ}:commit`, { method: 'POST', body: JSON.stringify({ writes: [{ update: { name: `${D}/codigos/BBBBBBBB`, fields: { s: v(s), hasta: { timestampValue: new Date(Date.now() - 1000).toISOString() } } } }] }) }); assert.equal((await fetch(RAIZ + '/codigos/BBBBBBBB')).status, 403, 'código caducado');
// recuperar con la clave completa
const E = await nuevo(); await con(E, s); await quieto(E); assert.equal((await n(E))[0], 902);
await A.evaluate(() => { location.hash = 'coleccion'; }); await A.reload(); await A.waitForSelector('#tot'); await quieto(A); assert.equal((await n(A))[0], 902); for (const p of [A, E]) assert.deepEqual(await todo(p), { aj: { fuente: 'tcgplayer', cambio: 1.25 }, sel: 'tcgplayer', m: 4, v: [222, 444] });
// un álbum suelto de fichas que ya estaba en la nube se une al de su edición sin pisar el que otro dispositivo había renombrado
await A.evaluate(async () => { albumes.push({ u: 'ed-taaa', n: 'Edición taaa', tipo: 'set', set: 'taaa', hay: true }, { u: 'ed-aaa', n: 'Mi edición', tipo: 'set', set: 'aaa', hay: true }); await guardar('albumes'); }); await ya(A); await ya(E); await ya(E); await ya(A);
for (const p of [A, E]) assert.deepEqual(await p.evaluate(() => albumes.filter((a) => a.set).map((a) => [a.u, a.n])), [['ed-aaa', 'Mi edición']]);
// versión nueva del catálogo: se descarga en segundo plano y entra en la siguiente apertura
const vf = W + '/datos/version.json', o = fs.readFileSync(vf); bajadas = 0; fs.writeFileSync(vf, '{"v":"nueva"}'); await A.reload(); await A.waitForTimeout(800); assert.equal(bajadas, 3); await A.reload(); await A.waitForSelector('#tot'); assert.equal(await A.evaluate(() => VER), 'nueva'); assert.equal(await A.evaluate(async () => (await (await caches.open(CD)).keys()).length <= 6), true); fs.writeFileSync(vf, o);
assert.deepEqual(errores, []); console.log('Sincronización correcta'); await nav.close(); srv.close();

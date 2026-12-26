// Dos dispositivos contra un GitHub simulado. Uso: node pruebas/sinc.mjs carpeta-web-con-datos-ficticios
import { createRequire } from 'node:module'; import assert from 'node:assert/strict'; import http from 'node:http'; import fs from 'node:fs'; import crypto from 'node:crypto';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright'); const W = process.argv[2]; let bajadas = 0;
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0], f = W + (u === '/' ? '/index.html' : u); if (u.includes('.gz')) bajadas++; if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', { html: 'text/html', js: 'text/javascript', css: 'text/css' }[f.split('.').pop()] || 'application/octet-stream'); r.end(fs.readFileSync(f)); }).listen(0); const URLA = `http://localhost:${srv.address().port}/`;
let archivo = null, sha, privado = true, conflicto = 0, puts = 0; const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const api = async (r) => { const q = r.request(), u = new URL(q.url()).pathname, j = (o, s = 200) => r.fulfill({ status: s, headers: cors, contentType: 'application/json', body: JSON.stringify(o) });
  if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors }); if (q.headers().authorization !== 'Bearer buena') return j({}, 401);
  if (u === '/user') return j({ login: 'x' }); if (u === '/repos/x/album-mtg-datos') return j({ private: privado });
  if (u.includes('/git/blobs/')) return r.fulfill({ status: 200, headers: cors, body: archivo });
  if (q.method() === 'GET') return archivo ? j({ sha }) : j({}, 404);
  const b = q.postDataJSON(); if (conflicto-- > 0 || b.sha !== sha) return j({}, 409); puts++; archivo = Buffer.from(b.content, 'base64'); sha = crypto.randomUUID(); return j({}, 201); };
const nav = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] }), errores = [];
const nuevo = async () => { const c = await nav.newContext({ serviceWorkers: 'block' }), p = await c.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', (e) => errores.push(e.message)); await c.route(/scryfall/, (r) => r.abort()); await c.route(/api\.github\.com/, api); await p.goto(URLA); await p.waitForSelector('#tot').catch(async (e) => { console.log(await p.textContent('#vista'), errores); throw e; }); return p; };
const con = async (p, k = 'buena') => { await p.evaluate(() => { location.hash = 'ajustes'; }); await p.waitForSelector('#fs'); await p.fill('#fs input', k); await p.click('#fs button'); await p.waitForTimeout(500); };
const ya = (p) => p.evaluate(() => sincronizar()), n = (p) => p.evaluate(() => [col.length, col.reduce((a, e) => a + e.n, 0), albumes.length]);
const add = (p, i, x = {}) => p.evaluate(async ([i, x]) => { col.push({ u: nuevoId(), n: 1, fin: 0, est: 'NM', ...x, ...refDe(K.P.o[i]) }); await guardarCol(); }, [i, x]);
const A = await nuevo(), B = await nuevo(); assert.equal(bajadas, 6); await A.reload(); await A.waitForSelector('#tot'); assert.equal(bajadas, 6, 'la segunda apertura no descarga datos');
await con(A, 'mala'); assert.equal(await A.evaluate(() => sinc), null); privado = false; await con(A); assert.equal(await A.evaluate(() => sinc), null, 'rechaza un repositorio público'); privado = true;
await add(A, 0, { n: 3 }); await add(B, 1, { firma: true }); await con(A); await con(B); await ya(A); assert.deepEqual(await n(A), [2, 4, 0]); assert.deepEqual(await n(B), [2, 4, 0]);
const antes = puts; await ya(A); await ya(B); assert.equal(puts, antes, 'sin cambios no se escribe');
// borrar en A, editar otra en B, a la vez y con conflicto
await A.evaluate(async () => { col = col.filter((e) => !e.firma); await guardarCol(); }); await B.evaluate(async () => { col.find((e) => !e.firma).n = 5; albumes.push({ u: 'al', n: 'Z', tipo: 'libre', ids: [] }); await guardarCol(); await guardar('albumes'); });
conflicto = 1; await ya(A); await ya(B); await ya(A); for (const p of [A, B]) assert.deepEqual(await n(p), [1, 5, 1]);
await A.evaluate(() => { location.hash = 'coleccion'; }); await A.reload(); await A.waitForSelector('#tot'); await A.waitForTimeout(400); assert.deepEqual(await n(A), [1, 5, 1]);
// versión nueva del catálogo: se descarga en segundo plano y entra en la siguiente apertura
const v = W + '/datos/version.json', o = fs.readFileSync(v); fs.writeFileSync(v, '{"v":"nueva"}'); await A.reload(); await A.waitForTimeout(800); assert.equal(bajadas, 9); await A.reload(); await A.waitForSelector('#tot'); assert.equal(await A.evaluate(() => VER), 'nueva'); assert.equal(await A.evaluate(async () => (await (await caches.open(CD)).keys()).length <= 6), true); fs.writeFileSync(v, o);
assert.deepEqual(errores, []); console.log('Sincronización correcta'); await nav.close(); srv.close();

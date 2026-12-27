// Calcula la huella de cada carta para el escáner y la guarda en web/datos/huellas.bin.gz.
// Uso: node construir/huellas.mjs [datos] [índice-anterior]. Requiere jpeg-js y el catálogo ya construido.
// Solo descarga las imágenes que no estén en el índice anterior (por defecto, el publicado). La primera vez son unas 75.000.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import crypto from 'node:crypto'; import { createRequire } from 'node:module';
import '../web/huella.js';
const jpeg = createRequire(import.meta.url)(process.env.JPEG_JS || 'jpeg-js'), { Huella } = globalThis;
const DATOS = path.resolve(process.argv[2] || 'web/datos'), ANTERIOR = process.argv[3] || 'https://davidromero06.github.io/album-mtg/datos/huellas.bin.gz', CACHE = process.env.IMAGENES;
const m = fs.readFileSync(new URL('../web/huella-modelo.bin', import.meta.url)); Huella.modelo(m.buffer.slice(m.byteOffset, m.byteOffset + m.length));
const K = JSON.parse(zlib.gunzipSync(fs.readFileSync(DATOS + '/catalogo.json.gz'))), ids = zlib.gunzipSync(fs.readFileSync(DATOS + '/ids.bin.gz'));

const hay = new Map();
try {
  let b; if (/^https?:/.test(ANTERIOR)) { const r = await fetch(ANTERIOR); if (!r.ok) throw new Error('respondió ' + r.status); b = Buffer.from(await r.arrayBuffer()); } else b = fs.readFileSync(ANTERIOR);
  b = zlib.gunzipSync(b); const a = Huella.abrir(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  if (a.version === Huella.version) for (let i = 0; i < a.n; i++) hay.set(Buffer.from(a.ids.subarray(i * 8, i * 8 + 8)).toString('hex') + a.cara[i], a.h.slice(i * Huella.N, (i + 1) * Huella.N)); else console.log('El modelo ha cambiado: se rehacen todas las huellas');
} catch (e) { console.log('Sin índice anterior:', e.message); }

// Una imagen por cada aspecto distinto (K.P.v agrupa las casi iguales). El reverso cuenta aparte, salvo en las cartas de arte, donde todos se parecen.
const lista = [], vistos = new Set();
for (let i = 0; i < K.P.c.length; i++) {
  const k = K.P.o[i], v = K.P.v[i]; if (K.P.g[i] === '1' || K.L.i[k] === '0' || (v && vistos.has(v))) continue; if (v) vistos.add(v);
  const h = ids.toString('hex', k * 16, k * 16 + 16); lista.push([h, 0]); if (K.L.i[k] === '2' && K.sets[K.P.s[i]].t !== 'memorabilia') lista.push([h, 1]);
}
let sig = 0, nuevas = 0; const res = new Array(lista.length), mal = [];
async function imagen(h, c) {
  const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`, f = CACHE && `${CACHE}/${id}_${c}.jpg`; if (f && fs.existsSync(f)) return fs.readFileSync(f);
  for (let n = 0; ; n++) try { const r = await fetch(`https://cards.scryfall.io/small/${c ? 'back' : 'front'}/${h[0]}/${h[1]}/${id}.jpg`, { headers: { 'User-Agent': 'AlbumMTG/1.0' }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('respondió ' + r.status); return Buffer.from(await r.arrayBuffer()); } catch (e) { if (n === 3) throw e; await new Promise((ok) => setTimeout(ok, 700 * (n + 1))); }
}
await Promise.all(Array.from({ length: 24 }, async () => {
  while (sig < lista.length) {
    const n = sig++, [h, c] = lista[n], x = hay.get(h.slice(0, 16) + c), id = new Uint8Array(Buffer.from(h.slice(0, 16), 'hex')); if (x) { res[n] = { id, cara: c, h: x }; continue; }
    try { const j = jpeg.decode(await imagen(h, c), { useTArray: true }); res[n] = { id, cara: c, h: Huella.compacta(Huella.huella(j, [0, 0, j.width, 0, j.width, j.height, 0, j.height])) }; if (++nuevas % 10000 === 0) console.log(nuevas, 'huellas nuevas'); } catch (e) { mal.push([h, c, e.message]); }
  }
}));
if (mal.length > Math.max(20, lista.length * 0.01)) throw new Error(`No se han podido leer ${mal.length} imágenes: ${JSON.stringify(mal.slice(0, 3))}`);
const u = Huella.cerrar(res.filter(Boolean)); fs.writeFileSync(DATOS + '/huellas.bin.gz', zlib.gzipSync(u, { level: 9 }));
const fv = DATOS + '/version.json', v = JSON.parse(fs.readFileSync(fv)); fs.writeFileSync(fv, JSON.stringify({ ...v, h: crypto.createHash('sha1').update(u).digest('hex').slice(0, 10) }));
console.log(JSON.stringify({ imagenes: lista.length, nuevas, fallidas: mal.length, bytes: fs.statSync(DATOS + '/huellas.bin.gz').size }));

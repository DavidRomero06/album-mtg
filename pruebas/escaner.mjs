// Reconocimiento con cartas inventadas: índice, búsqueda de bordes, inclinación, luz distinta y mesa vacía. Uso: node pruebas/escaner.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict'; import '../web/huella.js';
const { Huella } = globalThis, m = fs.readFileSync('web/huella-modelo.bin'); Huella.modelo(m.buffer.slice(m.byteOffset, m.byteOffset + m.length));
let s = 11; const r = () => (s = (s * 48271) % 2147483647) / 2147483647, W = 146, H = 204, imagen = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(255) });
const poner = (o, x, y, c) => { const p = (y * o.width + x) * 4; for (let j = 0; j < 3; j++) o.data[p + j] = c[j]; }, color = () => [r() * 255, r() * 255, r() * 255];
function carta() { const o = imagen(W, H), marco = color(), z = Array.from({ length: 14 }, () => [r() * W, 20 + r() * 90, 8 + r() * 25, color()]); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let c = x < 7 || y < 7 || x > W - 8 || y > H - 12 ? [15, 15, 15] : y > 24 && y < 112 && x > 12 && x < W - 13 ? [90, 90, 90] : marco; if (c[0] === 90) for (const q of z) if (Math.hypot(x - q[0], y - q[1]) < q[2]) c = q[3]; poner(o, x, y, c); } return o; }
const cartas = Array.from({ length: 200 }, carta), todo = [0, 0, W, 0, W, H, 0, H];
const u = Huella.cerrar(cartas.map((c, i) => ({ id: new Uint8Array(8).fill(i), cara: i % 2, h: Huella.compacta(Huella.huella(c, todo)) }))), I = Huella.abrir(u.buffer);
assert.equal(I.n, 200); assert.equal(I.version, Huella.version); assert.equal(I.ids[7 * 8], 7); assert.equal(I.cara[7], 1); assert.throws(() => Huella.abrir(new ArrayBuffer(80)));
const g = { x: 40, y: 40, w: 160, h: 223.5 }; let bien = 0;
for (let n = 0; n < 40; n++) { // carta girada, movida y con otra luz, sobre una mesa clara
  const o = imagen(240, 304), a = (r() - 0.5) * 0.12, e = 0.9 + r() * 0.15, dx = (r() - 0.5) * 12, dy = (r() - 0.5) * 12, luz = 0.5 + r() * 0.5;
  for (let y = 0; y < 304; y++) for (let x = 0; x < 240; x++) { const px = x - 120 - dx, py = y - 151.7 - dy, k = e * 160 / W, cx = Math.floor((px * Math.cos(a) + py * Math.sin(a)) / k + W / 2), cy = Math.floor((py * Math.cos(a) - px * Math.sin(a)) / k + H / 2), q = (cy * W + cx) * 4, d = cartas[n].data; poner(o, x, y, cx >= 0 && cy >= 0 && cx < W && cy < H ? [d[q] * luz, d[q + 1] * luz * 0.9, d[q + 2] * luz * 0.8] : [190, 180, 170]); }
  const x = Huella.buscar(I, o, g); if (x.i === n && x.s > 0.8 && x.contraste > 10) bien++;
}
assert.ok(bien >= 38, `solo ${bien} de 40`); assert.ok(Huella.buscar(I, imagen(240, 304), g).contraste < 10); console.log(`Escáner: ${bien} de 40 y mesa vacía, correcto`);

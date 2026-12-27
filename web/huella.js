'use strict';
/* ---------- Huella de una carta ---------- */
// Lo usan el escáner (en el navegador) y construir/huellas.mjs (en Node), para que la foto y el catálogo se midan igual.
// Una huella son 64 números que resumen la carta entera a 20×28 puntos. La proyección (huella-modelo.bin) sale de
// construir/entrenar.py y da más peso a lo que distingue unas cartas de otras que a la luz, los reflejos o el encuadre.
globalThis.Huella = (() => {
  const W = 20, H = 28, S = 4, D = W * H * 3, N = 64;
  let mu, V, version = '';
  function modelo(buf) { // 8 letras de versión, media (D float32), escala (float32) y matriz (D×N int16)
    version = String.fromCharCode(...new Uint8Array(buf, 0, 8)); mu = new Float32Array(buf, 8, D);
    const e = new Float32Array(buf, 8 + D * 4, 1)[0], q = new Int16Array(buf, 12 + D * 4, D * N); V = Float32Array.from(q, (x) => x * e);
  }
  // Homografía que lleva el cuadrado unidad a las esquinas q = [x0,y0,x1,y1,x2,y2,x3,y3], en el sentido de las agujas del reloj desde arriba a la izquierda.
  function homografia([x0, y0, x1, y1, x2, y2, x3, y3]) {
    const a = x1 - x2, b = x3 - x2, c = x0 - x1 + x2 - x3, d = y1 - y2, e = y3 - y2, f = y0 - y1 + y2 - y3, z = a * e - b * d, g = (c * e - b * f) / z, h = (a * f - c * d) / z;
    return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
  }
  const tmp = new Float32Array(D); let contraste = 0; // de la última imagen medida; casi cero en una mesa lisa
  function rasgos({ data, width: w, height: h }, q) { // colores medios de la carta enderezada, sin el tono ni la intensidad de la luz
    const m = homografia(q), t = tmp.fill(0), ew = W * S, eh = H * S;
    for (let y = 0; y < eh; y++) for (let x = 0; x < ew; x++) {
      const u = (x + 0.5) / ew, v = (y + 0.5) / eh, k = m[6] * u + m[7] * v + 1;
      const px = Math.min(w - 1.001, Math.max(0, (m[0] * u + m[1] * v + m[2]) / k - 0.5)), py = Math.min(h - 1.001, Math.max(0, (m[3] * u + m[4] * v + m[5]) / k - 0.5));
      const ix = px | 0, iy = py | 0, fx = px - ix, fy = py - iy, o = (iy * w + ix) * 4, r = o + w * 4, d = ((y >> 2) * W + (x >> 2)) * 3, a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, e = fx * fy;
      for (let j = 0; j < 3; j++) t[d + j] += data[o + j] * a + data[o + 4 + j] * b + data[r + j] * c + data[r + 4 + j] * e;
    }
    contraste = 0; for (let j = 0; j < 3; j++) {
      let s = 0, s2 = 0; for (let i = j; i < D; i += 3) { const v = (t[i] /= S * S); s += v; s2 += v * v; }
      const n = W * H, med = s / n, des = Math.sqrt(Math.max(0, s2 / n - med * med)) + 8; contraste += (des - 8) / 3; for (let i = j; i < D; i += 3) t[i] = Math.min(3, Math.max(-3, (t[i] - med) / des));
    }
    return t;
  }
  function huella(img, q) { // vector de longitud 1
    const t = rasgos(img, q), r = new Float32Array(N); for (let i = 0; i < D; i++) { const v = t[i] - mu[i], o = i * N; for (let j = 0; j < N; j++) r[j] += v * V[o + j]; }
    let s = 0; for (const v of r) s += v * v; s = 1 / (Math.sqrt(s) || 1); for (let j = 0; j < N; j++) r[j] *= s; return r;
  }

  /* Bordes de la carta: en cada lado se buscan las rectas con más contraste cerca de la guía y se combinan las que forman un rectángulo con la proporción de una carta. */
  function bordes({ data, width: w, height: h }, g, margen = 0.2) { // g = guía {x, y, w, h}. Devuelve cuadriláteros candidatos, del más al menos probable
    const TOPE = 70, gx = new Float32Array(w * h), gy = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const o = (y * w + x) * 4, f = w * 4; let a = 0, b = 0;
      for (let j = 0; j < 3; j++) { const p = o + j; a += Math.abs(data[p + 4] * 2 + data[p + 4 - f] + data[p + 4 + f] - data[p - 4] * 2 - data[p - 4 - f] - data[p - 4 + f]); b += Math.abs(data[p + f] * 2 + data[p + f - 4] + data[p + f + 4] - data[p - f] * 2 - data[p - f - 4] - data[p - f + 4]); }
      gx[y * w + x] = Math.min(TOPE, a / 6); gy[y * w + x] = Math.min(TOPE, b / 6);
    }
    const lado = (vert, base) => { // rectas x = a + (b - a)·t (o y = …) con t de 0 a 1 a lo largo de la guía
      const G = vert ? gx : gy, largo = vert ? g.h : g.w, ini = vert ? g.y : g.x, R = Math.round(margen * g.w), T = Math.round(largo * 0.13), max = (vert ? w : h) - 1, n = 36, l = [];
      for (let a = -R; a <= R; a += 1.5) for (let b = Math.max(-R, a - T); b <= Math.min(R, a + T); b += 1.5) {
        let s = 0; for (let i = 0; i < n; i++) { const t = 0.1 + (0.8 * i) / (n - 1), p = Math.round(ini + t * largo), c = Math.round(base + a + (b - a) * t); if (c >= 0 && c <= max && p >= 0 && p < (vert ? h : w)) s += G[vert ? p * w + c : c * w + p]; }
        l.push([s / n, base + a, base + b]);
      }
      l.sort((p, q) => q[0] - p[0]); const r = []; for (const c of l) { if (r.every((x) => Math.abs(x[1] - c[1]) + Math.abs(x[2] - c[2]) > 7)) r.push(c); if (r.length === 6) break; } return r;
    };
    const I = lado(true, g.x), Dr = lado(true, g.x + g.w), A = lado(false, g.y), B = lado(false, g.y + g.h), res = [];
    const cruce = (v, z) => { const m = (v[2] - v[1]) / g.h, n = (z[2] - z[1]) / g.w, y = (z[1] + n * (v[1] - g.x - m * g.y)) / (1 - m * n); return [v[1] + m * (y - g.y), y]; };
    for (const i of I) for (const d of Dr) for (const a of A) for (const b of B) {
      const q = [...cruce(i, a), ...cruce(d, a), ...cruce(d, b), ...cruce(i, b)], L = (m, n) => Math.hypot(q[m] - q[n], q[m + 1] - q[n + 1]), ar = L(0, 2), ab = L(4, 6), iz = L(0, 6), de = L(2, 4), an = (ar + ab) / 2, al = (iz + de) / 2;
      const mal = Math.abs(Math.log(an / al / 0.716)), torc = Math.abs(ar - ab) / an + Math.abs(iz - de) / al; if (mal > 0.16 || torc > 0.35) continue;
      res.push([i[0] + d[0] + a[0] + b[0] - mal * 260 - torc * 60 + (30 * an) / g.w, q]);
    }
    res.sort((p, q) => q[0] - p[0]); const r = []; for (const [, q] of res) { if (r.every((x) => x.reduce((s, v, k) => s + Math.abs(v - q[k]), 0) > 14)) r.push(q); if (r.length === 9) break; } return r;
  }
  const guiaQ = ({ x, y, w, h }) => [x, y, x + w, y, x + w, y + h, x, y + h];
  const ampliar = (q, l, a, r, b) => { const m = homografia(q), p = (u, v) => { const k = m[6] * u + m[7] * v + 1; return [(m[0] * u + m[1] * v + m[2]) / k, (m[3] * u + m[4] * v + m[5]) / k]; }; return [...p(-l, -a), ...p(1 + r, -a), ...p(1 + r, 1 + b), ...p(-l, 1 + b)]; };
  // Posibles posiciones de la carta. Sobre fondo oscuro el borde negro no se ve y lo detectado es el marco interior: por eso se prueban también ampliadas.
  function posiciones(img, g, margen) { const b = bordes(img, g, margen); return [...b, ...b.slice(0, 3).map((q) => ampliar(q, 0.05, 0.035, 0.05, 0.06)), guiaQ(g)]; }

  /* Índice: 'HUE1', versión del modelo (8), cantidad (uint32), inicio del id de Scryfall (8 bytes), cara (1 byte) y huella (64 int8) de cada imagen. */
  function abrir(buf) {
    const u = new Uint8Array(buf), t = (a, n) => String.fromCharCode(...u.subarray(a, a + n)); if (t(0, 4) !== 'HUE1') throw new Error('Índice de huellas no válido');
    const n = new DataView(buf).getUint32(12, true); return { version: t(4, 8), n, ids: u.subarray(16, 16 + n * 8), cara: u.subarray(16 + n * 8, 16 + n * 9), h: new Int8Array(buf, 16 + n * 9, n * N) };
  }
  function cerrar(l) { // l = [{ id: Uint8Array(8), cara, h: Int8Array(64) }]
    const n = l.length, u = new Uint8Array(16 + n * (9 + N)); u.set(new TextEncoder().encode('HUE1' + version)); new DataView(u.buffer).setUint32(12, n, true);
    l.forEach((e, i) => { u.set(e.id, 16 + i * 8); u[16 + n * 8 + i] = e.cara; u.set(new Uint8Array(e.h.buffer, e.h.byteOffset, N), 16 + n * 9 + i * N); }); return u;
  }
  const Q = 200; const compacta = (r) => Int8Array.from(r, (v) => Math.max(-127, Math.min(127, Math.round(v * Q))));
  const parecido = (h, i, r) => { let s = 0; for (let j = 0, o = i * N; j < N; j++) s += h[o + j] * r[j]; return s / Q; };
  function comparar(h, n, r, sal) { for (let i = 0, o = 0; i < n; i++, o += N) { let s = 0; for (let j = 0; j < N; j += 4) s += h[o + j] * r[j] + h[o + j + 1] * r[j + 1] + h[o + j + 2] * r[j + 2] + h[o + j + 3] * r[j + 3]; sal[i] = s / Q; } return sal; }
  // Mira una imagen: prueba cada posición y se queda, para cada carta del índice, con el mayor parecido de la mejor posición.
  function buscar(ind, img, g, margen) {
    const sal = new Float32Array(ind.n); let mejor = null;
    for (const q of posiciones(img, g, margen)) { const r = huella(img, q); comparar(ind.h, ind.n, r, sal); let m = 0; for (let i = 1; i < ind.n; i++) if (sal[i] > sal[m]) m = i; if (!mejor || sal[m] > mejor.s) mejor = { s: sal[m], i: m, q, sal: sal.slice() }; }
    // Ajuste fino: mueve un poco las esquinas mientras aumente el parecido con la mejor candidata y vuelve a comparar con todas.
    for (let paso = g.w * 0.02, v = 0; v < 3; v++, paso /= 2) for (let k = 0; k < 8; k++) for (const d of [paso, -paso]) { const q = [...mejor.q]; q[k] += d; const s = parecido(ind.h, mejor.i, huella(img, q)); if (s > mejor.s) { mejor.s = s; mejor.q = q; break; } }
    comparar(ind.h, ind.n, huella(img, mejor.q), mejor.sal); mejor.contraste = contraste; return mejor;
  }
  return { N, D, modelo, huella, bordes, posiciones, abrir, cerrar, compacta, buscar, guiaQ, get version() { return version; } };
})();

'use strict';
/* ---------- Escáner de cartas con la cámara ---------- */
// Todo ocurre en el dispositivo: cada imagen se convierte en una huella (huella.js) y se compara con las del catálogo (datos/huellas.bin.gz).
// La huella reconoce el dibujo y el marco. Las impresiones que solo cambian en el símbolo de edición comparten huella, así que se ofrecen todas para elegir.
const CE = 'album-mtg-escaner';
let indice = null, cargandoI = null, kFila; // kFila: posición en el catálogo de cada fila del índice, o -1
const enWeb = () => /^http/.test(location.protocol);

async function traerIndice(progreso) {
  const c = self.caches && (await caches.open(CE)), v = await fetch('datos/version.json', { cache: 'no-store' }).then((r) => r.json()).then((x) => x.h, () => ''), ya = c && (await c.keys())[0], abrirI = async (r) => Huella.abrir(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  if (ya && (!v || ya.url.endsWith('v=' + v))) { const i = await abrirI(await c.match(ya)); if (i.version === Huella.version || !v) return i; }
  if (!v && navigator.onLine === false) throw new Error('la primera vez hace falta conexión');
  const n = 'datos/huellas.bin.gz?v=' + v, r = await fetch(n); if (!r.ok) throw new Error('los datos del escáner todavía no están publicados');
  const t = +r.headers.get('content-length') || 0, l = r.body.getReader(), z = []; let a = 0; for (let x; !(x = await l.read()).done;) { z.push(x.value); a += x.value.length; progreso?.(a, t); }
  const b = new Blob(z), i = await abrirI(new Response(b)); if (c) { for (const k of await c.keys()) await c.delete(k); await c.put(n, new Response(b)).catch(() => {}); } return i;
}
function prepararIndice() {
  return (cargandoI ||= (async () => {
    const m = await fetch('huella-modelo.bin'); if (!m.ok) throw new Error('faltan los datos del escáner'); Huella.modelo(await m.arrayBuffer());
    const i = await traerIndice((a, t) => decir(`Preparando el escáner (solo la primera vez): ${(a / 1e6).toFixed(1)}${t >= a ? ' de ' + (t / 1e6).toFixed(1) : ''} MB`));
    if (i.version !== Huella.version) throw new Error('hay una versión nueva; vuelve a abrir la app con conexión');
    const d = new DataView(i.ids.buffer, i.ids.byteOffset), f = new Map(); for (let j = 0; j < i.n; j++) { const h = d.getUint32(j * 8); f.has(h) ? f.get(h).push(j) : f.set(h, [j]); }
    kFila = new Int32Array(i.n).fill(-1); for (let k = 0; k < K.objetos; k++) { const l = f.get(DV.getUint32(k * 16)); if (l) for (const j of l) if (d.getUint32(j * 8 + 4) === DV.getUint32(k * 16 + 4)) kFila[j] = k; }
    indice = i;
  })().catch((e) => { cargandoI = null; throw e; }));
}

/* De la imagen a las posibles cartas */
const lienzos = [0, 1].map(() => document.createElement('canvas')), AG = 160; // AG: ancho de la carta en la imagen reducida
function recortar(fuente, aw, ah, g) { // g: dónde se espera la carta, en puntos de la fuente
  const m = g.w * 0.25, x = Math.max(0, g.x - m), y = Math.max(0, g.y - m), w = Math.min(aw, g.x + g.w + m) - x, h = Math.min(ah, g.y + g.h + m) - y, e = AG / g.w, [a, b] = lienzos; // en dos pasos, para que al reducir no aparezcan dientes
  a.width = Math.round(w * e * 2); a.height = Math.round(h * e * 2); const ca = a.getContext('2d'); ca.imageSmoothingQuality = 'high'; ca.drawImage(fuente, x, y, w, h, 0, 0, a.width, a.height);
  b.width = Math.round(w * e); b.height = Math.round(h * e); const cb = b.getContext('2d', { willReadFrequently: true }); cb.drawImage(a, 0, 0, b.width, b.height);
  return [cb.getImageData(0, 0, b.width, b.height), { x: (g.x - x) * e, y: (g.y - y) * e, w: AG, h: g.h * e }];
}
function mirar(img, g, margen) { // cartas ordenadas por parecido: [{ ci, s, filas }]
  const { sal, contraste } = Huella.buscar(indice, img, g, margen); if (contraste < 10) return []; // sin dibujo: no hay carta
  const max = sal.reduce((a, b) => Math.max(a, b), -1), l = []; for (let j = 0; j < sal.length; j++) if (sal[j] > max - 0.35 && kFila[j] >= 0) l.push(j); l.sort((a, b) => sal[b] - sal[a]);
  const r = new Map(); for (const j of l) { const ci = K.P.c[impDeK(kFila[j])], x = r.get(ci); if (x) x.filas.push([j, sal[j]]); else if (r.size < 12) r.set(ci, { ci, s: sal[j], filas: [[j, sal[j]]] }); } return [...r.values()];
}
const seguro = (l, s = 0.8, d = 0.1) => l.length && l[0].s >= s && l[0].s - (l[1]?.s ?? 0) >= d;
const PESO = { expansion: 0, core: 0, commander: 1, masters: 1, draft_innovation: 1, starter: 2, duel_deck: 2, box: 3, promo: 4, memorabilia: 5 }, pesoI = (i) => (edDe(i).c === 'plst' ? 4 : PESO[edDe(i).t] ?? 3);
function versionesDe(x) { // impresiones de la carta, primero las que más se parecen a la foto; las que no se han medido, al final
  const p = new Map(), todas = impDe[x.ci].filter((i) => K.P.g[i] !== '1'); for (const [j, s] of x.filas) { const i = impDeK(kFila[j]), v = K.P.v[i]; for (const y of v ? todas.filter((q) => K.P.v[q] === v) : [i]) p.set(y, Math.max(p.get(y) ?? -1, s)); }
  return todas.map((i) => [i, p.get(i) ?? -1]).sort((a, b) => b[1] - a[1] || pesoI(a[0]) - pesoI(b[0]) || (K.fechas[K.P.d[a[0]]] < K.fechas[K.P.d[b[0]]] ? 1 : -1));
}

/* Cámara */
let flujo = null, bucle = 0, pidiendo = false, esc_ = null; // esc_: { fase: 'busca' | 'hecho', ... }
const decir = (t) => { const e = $('#edice'); if (e && e.textContent !== t) e.textContent = t; };
function pararCamara() { cancelAnimationFrame(bucle); clearTimeout(bucle); bucle = 0; flujo?.getTracks().forEach((t) => t.stop()); flujo = null; }
const ERR = { NotAllowedError: 'No hay permiso para usar la cámara. Actívalo en los ajustes del navegador para esta página, o elige una foto.', NotFoundError: 'Este dispositivo no tiene cámara. Puedes elegir una foto.', NotReadableError: 'Otra aplicación está usando la cámara. Ciérrala y vuelve a intentarlo, o elige una foto.' };
async function encender() {
  if (pidiendo) return; pidiendo = true; const v = $('#evid'); $('[data-a=esc-camara]').hidden = true;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NotFoundError' });
    if (!flujo?.active) flujo = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    if (ruta()[0] !== 'escanear' || document.hidden) return pararCamara();
    v.srcObject = flujo; await v.play(); $('.visor').classList.add('on');
    const t = flujo.getVideoTracks()[0]; $('[data-a=esc-luz]').hidden = !t.getCapabilities?.().torch; t.onended = () => { pararCamara(); if (ruta()[0] === 'escanear' && !document.hidden) apagada('La cámara se ha detenido.'); };
    clearTimeout(bucle); bucle = setTimeout(paso, 60);
  } catch (e) { if (ruta()[0] === 'escanear') apagada(ERR[e.name] || 'No se ha podido abrir la cámara. Puedes elegir una foto.'); }
  finally { pidiendo = false; }
}
function apagada(t) { $('.visor')?.classList.remove('on'); const b = $('[data-a=esc-camara]'); if (b) b.hidden = false; decir(t); }
function guiaVideo(v) { // el visor recorta el vídeo (object-fit: cover); se pasa el marco dibujado a puntos del vídeo
  const c = $('.visor').getBoundingClientRect(), m = $('.visor .marco').getBoundingClientRect(), e = Math.max(c.width / v.videoWidth, c.height / v.videoHeight), dx = (v.videoWidth - c.width / e) / 2, dy = (v.videoHeight - c.height / e) / 2;
  return { x: (m.left - c.left) / e + dx, y: (m.top - c.top) / e + dy, w: m.width / e, h: m.height / e };
}
function paso() {
  const v = $('#evid'); if (!v || !flujo || esc_.fase === 'hecho') return; let t = 0;
  if (indice && v.videoWidth && !$('#ficha').open) { const a = performance.now(); try { valorar(mirar(...recortar(v, v.videoWidth, v.videoHeight, guiaVideo(v)))); } catch (e) { console.error(e); } t = performance.now() - a; }
  if (esc_.fase === 'busca') bucle = setTimeout(paso, Math.max(80, Math.min(500, t))); // descansa tanto como trabaja, para no calentar el móvil
}
// Una carta se da por buena si sale igual en dos imágenes seguidas. Si no se aclara, se proponen las que más se han repetido.
function valorar(l) {
  const e = esc_, ci = l[0]?.ci, ok = seguro(l);
  if (e.saltar !== undefined) { if (ok && ci === e.saltar) { e.fuera = 0; return decir('Lista. Pon la siguiente carta.'); } if (++e.fuera < 2) return; e.saltar = undefined; }
  if (ok && (e.ult === ci || seguro(l, 0.85, 0.2))) return hallada(l);
  e.ult = ok ? ci : undefined; if (!l.length || l[0].s < 0.65) { e.n = 0; e.votos = new Map(); decir('Pon la carta dentro del marco.'); return; }
  e.n++; for (const x of l.slice(0, 8)) { const y = e.votos.get(x.ci); if (!y) e.votos.set(x.ci, { ...x, p: x.s }); else { y.p += x.s; if (x.s > y.s) Object.assign(y, { s: x.s, filas: x.filas }); } }
  decir(e.n < 5 ? 'Buscando… No muevas la carta.' : 'No está claro. Acerca la carta al marco y evita los reflejos.');
  if (e.n >= 8 && e.n % 8 === 0) { const o = [...e.votos.values()].sort((a, b) => b.p - a.p).slice(0, 6); e.dudas = o; pintarDudas(o, 'Puede ser una de estas'); }
}
function hallada(l) { const v = versionesDe(l[0]); Object.assign(esc_, { fase: 'hecho', x: l[0], vs: v, i: v[0][0], otras: l.slice(1, 7).filter((x) => x.s > 0.45) }); navigator.vibrate?.(50); decir('Carta encontrada.'); pintarHallada(); $('#eres').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
const buscarDeNuevo = (saltar) => { esc_ = { fase: 'busca', n: 0, fuera: 0, votos: new Map(), saltar }; $('#eres').innerHTML = ''; $('.visor').classList.remove('foto'); decir('Pon la carta dentro del marco.'); if (flujo?.active) { clearTimeout(bucle); bucle = setTimeout(paso, 60); } else encender(); };

/* Pantalla */
let idiE = 'en', finE = 0; // se recuerdan de una carta a la siguiente
const elegible = (k, a, o) => celda(k, o).replace(/data-ver="(\d+)"/, `data-a="${a}" data-k="$1"`);
const pintarDudas = (l, t) => { $('#eres').innerHTML = `<h2>${t}</h2><p class="nota">Pulsa la tuya para elegir su versión.</p><div class="rej">${l.map((x) => elegible(K.P.o[versionesDe(x)[0][0]], 'esc-duda')).join('')}</div>`; };
function pintarHallada() {
  const { vs, i, otras } = esc_, p = P(i), op = ks(i), k = op.find((x) => idioma(x) === idiE) ?? op[0], n = tengoI.get(i) || 0, mejor = vs[0][1], pares = vs.filter(([, s]) => s > 0 && s >= mejor - 0.02).length;
  const c = (l) => l.map(([x]) => elegible(K.P.o[x], 'esc-version', { x: tengoI.get(x) ? '×' + tengoI.get(x) : 0, sub: `${esc(edDe(x).n)} ${esc(K.P.n[x])}` }).replace('class="c"', `class="c${x === i ? ' elegida' : ''}" aria-pressed="${x === i}"`)).join(''), corte = Math.max(6, Math.min(12, pares));
  $('#eres').innerHTML = `<div class="hallada"><span class="im">${foto(k)}</span><div><h2>${esc(impreso(k) || p.nombre)}</h2><p>${esc(p.s.n)} (${esc(p.s.c.toUpperCase())}) nº ${esc(p.num)} · ${p.fecha.slice(0, 4)}<br><strong>${dinero(minimo(i))}</strong> en ${esc(fuente().n)}${n ? ` · Ya tienes ${n}` : ''}</p></div>
  <form id="fesc"><div class="form"><label>Idioma<select name="k">${ops(op.map((x) => [x, nomIdioma(x)]), k)}</select></label><label>Acabado<select name="fin">${ops(acabados(k).map((j) => [j, ACABADO[j]]), acabados(k).includes(finE) ? finE : acabados(k)[0])}</select></label><label>Estado<select name="est">${ops(Object.entries(ESTADO), 'EX')}</select></label><label>Unidades<input name="n" type="number" min="1" value="1"></label></div>
  <div class="acc"><button class="p">Añadir y escanear otra</button><button type="button" data-a="esc-otra">Escanear otra</button><button type="button" data-ver="${k}">Ver la ficha</button></div></form></div>
  ${vs.length > 1 ? `<h2>¿Es esta versión?</h2><p class="nota">${pares > 1 ? `Hay ${pares} versiones con este mismo aspecto. Mira el símbolo de edición o el número de la carta y pulsa la tuya.` : 'Si la tuya es de otra edición, púlsala aquí.'}</p><div class="rej">${c(vs.slice(0, corte))}</div>${vs.length > corte ? `<details><summary>Ver las otras ${vs.length - corte} versiones</summary><div class="rej">${c(vs.slice(corte))}</div></details>` : ''}` : ''}
  ${otras.length ? `<details><summary>No es esta carta</summary><div class="rej">${otras.map((x) => elegible(K.P.o[versionesDe(x)[0][0]], 'esc-duda')).join('')}</div></details>` : ''}`;
}
function vEscanear() {
  if ($('.visor')) { if (esc_.fase === 'hecho') pintarHallada(); return; } // ya abierto: solo ha cambiado la página de precios
  $('#vista').innerHTML = `<h1>Escanear carta</h1>${enWeb() ? `<div class="escaner"><div><div class="visor"><video id="evid" playsinline muted></video><canvas id="efoto"></canvas><div class="marco"></div></div><p id="edice" role="status">Abriendo la cámara…</p><div class="acc"><button class="p" data-a="esc-camara" hidden>Activar la cámara</button><button data-a="esc-luz" hidden>Linterna</button><button data-a="esc-foto">Elegir una foto</button></div><input type="file" id="earch" accept="image/*" hidden><p class="nota">Pon la carta derecha, sobre un fondo liso y sin reflejos. Las imágenes se analizan en tu dispositivo y no se envían a ningún sitio.</p></div><div id="eres"></div></div>` : '<p>El escáner solo funciona en la versión publicada en internet, no en el archivo descargado.</p>'}`;
  if (!enWeb()) return; esc_ = { fase: 'busca', n: 0, fuera: 0, votos: new Map() };
  prepararIndice().then(() => { if (esc_.fase === 'busca' && flujo) decir('Pon la carta dentro del marco.'); }).catch((e) => { if (ruta()[0] === 'escanear') decir('No se ha podido preparar el escáner: ' + (e instanceof TypeError ? 'no hay conexión' : e.message) + '.'); });
  encender();
}
// En una foto la carta puede ocupar más o menos espacio: se prueba con varios tamaños de marco.
async function escanearFoto(f) {
  decir('Analizando la foto…'); clearTimeout(bucle); $('#eres').innerHTML = '';
  try {
    await prepararIndice(); let b; try { b = await createImageBitmap(f); } catch { throw new Error('usa una imagen JPG o PNG'); }
    const c = $('#efoto'), z = Math.min(1, 1200 / Math.max(b.width, b.height)); c.width = b.width * z; c.height = b.height * z; c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); $('.visor').classList.add('foto');
    esc_ = { fase: 'foto' }; let mejor = []; const alto = Math.min(b.height, (b.width * 88) / 63);
    for (const t of [1, 0.85, 0.7, 0.55, 0.42]) { const h = alto * t, w = (h * 63) / 88; await new Promise((ok) => setTimeout(ok)); const l = mirar(...recortar(b, b.width, b.height, { x: (b.width - w) / 2, y: (b.height - h) / 2, w, h })); if (l[0] && l[0].s > (mejor[0]?.s ?? 0)) mejor = l; if (seguro(mejor, 0.85, 0.15)) break; }
    if (ruta()[0] !== 'escanear' || esc_.fase !== 'foto') return;
    if (seguro(mejor)) return hallada(mejor);
    if (mejor.length && mejor[0].s >= 0.65) { decir('No está claro qué carta es.'); esc_.dudas = mejor.slice(0, 8); pintarDudas(esc_.dudas, 'Puede ser una de estas'); } else decir('No se reconoce ninguna carta en la foto. Prueba con la carta derecha, centrada y más cerca.');
    $('#eres').insertAdjacentHTML('beforeend', '<div class="acc"><button data-a="esc-otra">Volver a la cámara</button></div>');
  } catch (e) { decir('No se ha podido leer la foto: ' + (e instanceof TypeError ? 'no hay conexión' : e.message) + '.'); }
}
const abiertas = () => [esc_.x, ...(esc_.otras || []), ...(esc_.dudas || [])].filter(Boolean);
Object.assign(ACC, {
  'esc-camara': () => buscarDeNuevo(), 'esc-otra': () => { buscarDeNuevo(esc_.x?.ci); scrollTo({ top: 0, behavior: 'smooth' }); }, 'esc-foto': () => $('#earch').click(),
  'esc-luz': async (b) => { const on = b.getAttribute('aria-pressed') !== 'true'; try { await flujo.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); b.setAttribute('aria-pressed', on); } catch { avisar('No se ha podido encender la linterna.'); } },
  'esc-version': (b) => { esc_.i = impDeK(+b.dataset.k); pintarHallada(); $('#eres').scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  'esc-duda': (b) => { const ci = K.P.c[impDeK(+b.dataset.k)], x = abiertas().find((y) => y.ci === ci) || { ci, s: 0, filas: [] }; clearTimeout(bucle); hallada([x, ...abiertas().filter((y) => y !== x)].map((y) => ({ ...y }))); },
});
document.addEventListener('change', (e) => {
  const t = e.target; if (t.id === 'earch' && t.files[0]) { escanearFoto(t.files[0]); t.value = ''; }
  if (t.form?.id === 'fesc') { if (t.name === 'k') { idiE = idioma(+t.value); const s = t.form.fin; s.innerHTML = ops(acabados(+t.value).map((j) => [j, ACABADO[j]]), s.value); $('.hallada .im').innerHTML = foto(+t.value); } if (t.name === 'fin') finE = +t.value; }
});
document.addEventListener('submit', async (e) => { const f = e.target; if (f.id !== 'fesc') return; const ci = esc_.x.ci, x = await anadirCol(f); avisar(`${x.nombre}: añadida a tu colección y al álbum «${albumEd(x.set).n}».`); buscarDeNuevo(ci); scrollTo({ top: 0, behavior: 'smooth' }); });
document.addEventListener('visibilitychange', () => { if (ruta()[0] !== 'escanear' || !enWeb()) return; if (document.hidden) pararCamara(); else if (esc_?.fase === 'busca') encender(); });

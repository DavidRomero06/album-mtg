'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const IDIOMA = { en: 'Inglés', es: 'Español', fr: 'Francés', de: 'Alemán', it: 'Italiano', pt: 'Portugués', ja: 'Japonés', ko: 'Coreano', ru: 'Ruso', zhs: 'Chino simplificado', zht: 'Chino tradicional', he: 'Hebreo', la: 'Latín', grc: 'Griego antiguo', ar: 'Árabe', sa: 'Sánscrito', ph: 'Pirexiano', qya: 'Quenya', tlh: 'Klingon', dw: 'Enano' };
const RAREZA = { c: 'Común', u: 'Infrecuente', r: 'Rara', m: 'Mítica', s: 'Especial', b: 'Bonus' };
const ACABADO = ['Normal', 'Foil', 'Foil grabado'];
const ESTADO = { M: 'Mint', NM: 'Near Mint', EX: 'Excellent', GD: 'Good', LP: 'Light Played', PL: 'Played', PO: 'Poor' };
const FORMATO = { standard: 'Estándar', pioneer: 'Pioneer', modern: 'Modern', legacy: 'Legacy', vintage: 'Vintage', commander: 'Commander', pauper: 'Pauper', brawl: 'Brawl', historic: 'Historic', premodern: 'Premodern', oldschool: 'Old School', timeless: 'Timeless' };
const ETIQ = { fullart: 'Arte completo', textless: 'Sin texto', oversized: 'Gigante', variation: 'Variación', oldframe: 'Marco antiguo', border_borderless: 'Sin borde', border_white: 'Borde blanco', border_silver: 'Borde plateado', border_gold: 'Borde dorado', border_yellow: 'Borde amarillo', showcase: 'Showcase', extendedart: 'Arte extendido', etched: 'Marco grabado', inverted: 'Marco invertido', prerelease: 'Presentación', promopack: 'Promo pack', datestamped: 'Fecha estampada', stamped: 'Estampada', serialized: 'Numerada', surgefoil: 'Surge foil', galaxyfoil: 'Galaxy foil', textured: 'Foil texturizado', ripplefoil: 'Ripple foil', halofoil: 'Halo foil', confettifoil: 'Confetti foil', oilslick: 'Oil slick', gilded: 'Dorada en relieve', neonink: 'Tinta neón', buyabox: 'Buy-a-Box', judgegift: 'Regalo de juez', boosterfun: 'Booster Fun', fnm: 'FNM', signed: 'Firma impresa' };
const etq = (t) => ETIQ[t] || (t.startsWith('luces_') ? 'Luces ' + t.slice(6) : t.replace(/_/g, ' '));

/* ---------- Datos guardados en este dispositivo ---------- */
const bd = new Promise((ok, mal) => { const r = indexedDB.open('album-mtg', 1); r.onupgradeneeded = () => r.result.createObjectStore('d'); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
const leer = async (k) => { const b = await bd; return new Promise((ok, mal) => { const r = b.transaction('d').objectStore('d').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); }); };
const escribir = async (k, v) => { const b = await bd; return new Promise((ok, mal) => { const t = b.transaction('d', 'readwrite'); t.objectStore('d').put(v, k); t.oncomplete = ok; t.onerror = t.onabort = () => mal(t.error); }); };
let col = [], albumes = [], mazos = [], peticiones = [], aj = { fuente: 'cardmarket', cambio: 1.1 }, vivos = {}, ajustes = [], precios = [];
const guardar = (...ks) => { for (const k of ks) { if (k === 'aj') anotarAj(); if (k === 'vivos') anotarVivos(); const l = { aj: 'ajustes', vivos: 'precios' }[k] || k; if (listaDe[l]) { sellar(l); if (l !== k) ks = [...ks, l]; } } return Promise.all(ks.map((k) => escribir(k, { ...Object.fromEntries(LISTAS.map((c) => [c, listaDe[c]()])), aj, vivos }[k]))).catch((e) => avisar('No se ha podido guardar: ' + e.message)); };

/* ---------- Catálogo ---------- */
let K, PR, IDS, DV, nCartas, impDe, impSet, hijosDe, busq, porIdCache = new Map();
async function archivo(n) {
  const el = $(`script[data-archivo="${n}"]`);
  let s;
  if (!el && VER) { const c = await caches.open(CD), r = await c.match(`datos/${n}?v=${VER}`); if (r) return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))); }
  if (el) { const b = atob(el.textContent), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); el.remove(); s = new Blob([u]).stream(); }
  else { const r = await fetch('datos/' + n); if (!r.ok) throw new Error('No se encuentra ' + n); s = r.body; }
  return new Response(s.pipeThrough(new DecompressionStream('gzip')));
}
/* Los tres archivos de datos se guardan juntos por versión: así abre al instante, también sin conexión, y nunca se mezclan dos versiones. */
const CD = 'album-mtg-datos', ARCH = ['catalogo.json.gz', 'precios.json.gz', 'ids.bin.gz']; let VER = '';
const versionWeb = async () => { try { const r = await fetch('datos/version.json', { cache: 'no-store' }); return r.ok ? (await r.json()).v : ''; } catch { return ''; } };
async function descargarDatos(v, progreso) {
  const c = await caches.open(CD), q = encodeURIComponent(v); let hecho = 0, total = 0;
  await Promise.all(ARCH.map(async (n) => {
    const r = await fetch(`datos/${n}?v=${q}`); if (!r.ok) throw new Error('No se ha podido descargar ' + n);
    total += +r.headers.get('content-length') || 0; const trozos = [], l = r.body.getReader();
    for (let x; !(x = await l.read()).done;) { trozos.push(x.value); hecho += x.value.length; progreso?.(hecho, total); }
    await c.put(`datos/${n}?v=${q}`, new Response(new Blob(trozos)));
  }));
  for (const k of await c.keys()) if (!k.url.endsWith('v=' + q) && !(VER && k.url.endsWith('v=' + VER))) await c.delete(k);
  await escribir('version', q);
}
async function prepararDatos() {
  if ($('script[data-archivo]') || !self.caches) return;
  const g = await leer('version'), c = await caches.open(CD);
  if (g && (await Promise.all(ARCH.map((n) => c.match(`datos/${n}?v=${g}`)))).every(Boolean)) {
    VER = g; versionWeb().then(async (v) => { if (v && encodeURIComponent(v) !== g) { await descargarDatos(v); avisar('Hay precios y cartas nuevas. Se verán la próxima vez que abras la app.'); } }).catch(() => {}); return;
  }
  const v = await versionWeb(); if (!v) return;
  await descargarDatos(v, (a, t) => { const e = $('#carga'); if (e) e.textContent = `Descargando el catálogo (solo la primera vez): ${(a / 1e6).toFixed(1)}${t >= a ? ' de ' + (t / 1e6).toFixed(1) : ''} MB`; });
  VER = encodeURIComponent(v);
}
async function cargar() {
  await prepararDatos();
  const [a, b, c] = await Promise.all(['catalogo.json.gz', 'precios.json.gz', 'ids.bin.gz'].map(archivo));
  K = await a.json(); PR = await b.json(); IDS = new Uint8Array(await c.arrayBuffer()); DV = new DataView(IDS.buffer);
  K.nP = K.P.c.length; K.P.o.push(K.objetos);
  K.setDe = new Map(K.sets.map((s, i) => [s.c, i]));
  impDe = K.cartas.map(() => []); K.P.c.forEach((x, i) => impDe[x].push(i));
  impSet = K.sets.map(() => []); K.P.s.forEach((x, i) => impSet[x].push(i)); // en orden de número de carta
  hijosDe = new Map(); for (const x of K.sets) if (x.p && x.p !== x.c && K.setDe.has(x.p)) hijosDe.has(x.p) ? hijosDe.get(x.p).push(x.c) : hijosDe.set(x.p, [x.c]);
}
const hex = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
function idDe(k) { let s = ''; for (let i = 0; i < 16; i++) { s += hex[IDS[k * 16 + i]]; if (i === 3 || i === 5 || i === 7 || i === 9) s += '-'; } return s; }
function resolver(ids) { // ids de Scryfall -> posición; una sola pasada
  const f = new Map(); for (const id of ids) if (!porIdCache.has(id)) { const h = parseInt(id.slice(0, 8), 16); f.has(h) ? f.get(h).push(id) : f.set(h, [id]); }
  if (f.size) for (let k = 0; k < K.objetos; k++) { const c = f.get(DV.getUint32(k * 16)); if (c) { const id = idDe(k); if (c.includes(id)) porIdCache.set(id, k); } }
}
const kDe = (id) => { if (!porIdCache.has(id)) resolver([id]); return porIdCache.get(id); };
function impDeK(k) { let a = 0, b = K.nP - 1; const o = K.P.o; while (a < b) { const m = (a + b + 1) >> 1; o[m] <= k ? (a = m) : (b = m - 1); } return a; }
const P = (i) => { const c = K.cartas[K.P.c[i]], s = K.sets[K.P.s[i]]; return { i, c, s, nombre: c[0], num: K.P.n[i], rar: K.P.r[i], artista: K.artistas[K.P.a[i]], etiq: K.etiq[K.P.t[i]], fecha: K.fechas[K.P.d[i]], digital: K.P.g[i] === '1' }; };
const ks = (i) => { const r = []; for (let k = K.P.o[i]; k < K.P.o[i + 1]; k++) r.push(k); return r; };
const idioma = (k) => K.idiomas[K.L.l[k]];
const nomIdioma = (k) => IDIOMA[idioma(k)] || idioma(k);
const impreso = (k) => K.nombres[K.L.n[k]];
const mascara = (k) => +K.L.f[k];
const acabados = (k) => [0, 1, 2].filter((j) => mascara(k) & (1 << j));
function url(k, cara = 'front', t = 'normal') { if (K.L.i[k] === '0') k = K.P.o[impDeK(k)]; if (K.L.i[k] === '0') return peticiones.find((p) => p.foto && respuestas.some((r) => r.p === p.u && r.id === idDe(k)))?.foto || ''; const id = idDe(k); return `https://cards.scryfall.io/${t}/${cara}/${id[0]}/${id[1]}/${id}.jpg`; }
const foto = (k, t) => { const u = url(k, 'front', t), n = P(impDeK(k)).nombre; return `<i${u ? '' : ' style="display:grid"'}>${esc(n)}</i>` + (u ? `<img loading="lazy" src="${u}" alt="${esc(n)}" style="position:relative">` : ''); };
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') { const i = e.target.previousElementSibling; if (i) i.style.display = 'grid'; e.target.remove(); } }, true);

/* ---------- Precios ---------- */
const fuente = () => PR.fuentes.find((f) => f.c === aj.fuente) || PR.fuentes[0];
const dinero = (c, m = fuente().m) => (c ? (c / 100).toLocaleString('es-ES', { style: 'currency', currency: m }) : '—');
const precioDe = (i, j, f = fuente().c) => {
  const v = vivos[idDe(K.P.o[i])];
  if (v?.[f] && v.t > PR.creado && v[f][j]) return v[f][j];
  return PR.p[f]?.[j]?.[i] || 0;
};
const minimo = (i) => { for (const j of [0, 1, 2]) { const v = precioDe(i, j); if (v) return v; } return 0; };
function valor(e) { // céntimos en la moneda de la fuente elegida, por unidad
  if (e.manual) { const m = fuente().m; return Math.round(e.manual * (e.moneda === m ? 1 : m === 'USD' ? aj.cambio : 1 / aj.cambio)); }
  return e.i === undefined ? 0 : precioDe(e.i, e.fin);
}
function enlazar() { // une cada copia con el catálogo; si el id cambió, la busca por edición, número e idioma
  resolver(col.filter((e) => e.id).map((e) => e.id));
  for (const e of col) {
    if (!e.id) continue;
    let k = porIdCache.get(e.id);
    if (k === undefined) { const s = K.setDe.get(e.set); for (let i = 0; i < K.nP && k === undefined; i++) if (K.P.s[i] === s && K.P.n[i] === e.num) k = ks(i).find((x) => idioma(x) === e.idi) ?? K.P.o[i]; if (k !== undefined) e.id = idDe(k); }
    e.k = k; e.i = k === undefined ? undefined : impDeK(k);
  }
  contar();
}
let tengoI = new Map(), tengoC = new Map();
function contar() { tengoI = new Map(); tengoC = new Map(); for (const e of col) if (e.i !== undefined) { tengoI.set(e.i, (tengoI.get(e.i) || 0) + e.n); const c = K.P.c[e.i]; tengoC.set(c, (tengoC.get(c) || 0) + e.n); } }
const limpio = () => col.map(({ k, i, ...e }) => e);
const guardarCol = () => { sellar('col'); contar(); return escribir('col', limpio()).catch((e) => avisar('No se ha podido guardar: ' + e.message)); };

/* ---------- Búsqueda ---------- */
function prepararBusqueda() { if (busq) return; const t = K.cartas.map((c) => new Set([norm(c[0])])); for (let i = 0; i < K.nP; i++) for (let k = K.P.o[i]; k < K.P.o[i + 1]; k++) if (K.L.n[k]) t[K.P.c[i]].add(K.L.n[k]); const nn = K.nombres.map(norm); busq = t.map((s) => [...s].map((x) => (typeof x === 'number' ? nn[x] : x)).join('\n')); }
const vacioF = () => ({ q: '', set: '', idi: '', fin: '', rar: '', col: '', tipo: '', etq: '', art: '', dig: '', tengo: '', todas: '' });
function buscar(f, m) { // con un mazo, solo lo que ese mazo admite
  prepararBusqueda();
  const q = norm(f.q.trim()), pal = q.split(/\s+/).filter(Boolean), art = norm(f.art || ''), tipo = f.tipo.toLowerCase();
  const okC = K.cartas.map((c, i) => pal.every((p) => busq[i].includes(p)) && (!tipo || c[1].toLowerCase().includes(tipo)) && (!f.col || (f.col === 'X' ? !c[2] : f.col === 'M' ? c[2].length > 1 : c[2] === f.col)));
  const vb = m && !m.ban ? bitDe(m) : 0;
  const okE = f.etq ? K.etiq.map((e) => e.split(' ').includes(f.etq)) : null, okA = art ? K.artistas.map((a) => norm(a).includes(art)) : null;
  const s = f.set ? K.setDe.get(f.set) : -1, li = f.idi ? K.idiomas.indexOf(f.idi) : -1, r = [];
  for (let i = 0; i < K.nP; i++) {
    if (!okC[K.P.c[i]] || (s >= 0 && K.P.s[i] !== s) || (f.rar && K.P.r[i] !== f.rar) || (okE && !okE[K.P.t[i]]) || (okA && !okA[K.P.a[i]]) || (!f.dig && K.P.g[i] === '1')) continue;
    if (vb && K.cartas[K.P.c[i]][7] & vb) continue;
    if (m?.solo && !tengoI.has(i)) continue;
    if (f.tengo && (f.tengo === 'si') !== tengoI.has(i)) continue;
    let k = K.P.o[i];
    if (li >= 0 || f.fin !== '') { k = ks(i).find((x) => (li < 0 || K.L.l[x] === li) && (f.fin === '' || mascara(x) & (1 << f.fin))); if (k === undefined) continue; }
    r.push(k);
  }
  if (q && !f.todas) { // primero las coincidencias exactas
    const ex = (k) => { const n = busq[K.P.c[impDeK(k)]].split('\n'); return n.includes(q) ? 0 : n.some((x) => x.startsWith(q)) ? 1 : 2; };
    r.sort((a, b) => ex(a) - ex(b));
  }
  if (f.todas || f.set) return r;
  const v = new Set(); return r.filter((k) => { const c = K.P.c[impDeK(k)]; return v.has(c) ? false : v.add(c); });
}

/* ---------- Piezas de pantalla ---------- */
const elAviso = $('#aviso'); let tAviso; function avisar(t) { const a = elAviso; (($('#ficha').open ? $('#ficha') : document.body)).append(a); a.textContent = t; a.classList.add('on'); clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove('on'), 3200); }
const ops = (o, v, p) => (p !== undefined ? `<option value="">${p}</option>` : '') + o.map(([a, b]) => `<option value="${esc(a)}"${String(a) === String(v) ? ' selected' : ''}>${esc(b)}</option>`).join('');
const opSets = (v, p, l = K.sets) => ops(l.map((s) => [s.c, `${s.n} (${s.c.toUpperCase()}${s.d ? ', ' + s.d.slice(0, 4) : ''})`]), v, p);
function celda(k, { x = 0, falta = false, sub, precio, clave = '' } = {}) {
  const p = P(impDeK(k));
  return `<button class="c${falta ? ' falta' : ''}" data-ver="${k}" ${clave}><span class="im">${foto(k)}${x ? `<span class="x">${x}</span>` : ''}</span><span class="t">${esc(impreso(k) || p.nombre)}</span><span class="s">${sub ?? `${esc(p.s.c.toUpperCase())} ${esc(p.num)}`}</span><span class="e">${precio ?? dinero(minimo(p.i))}</span></button>`;
}
let obs; function porTandas(cont, lista, pinta, n = 60) {
  obs?.disconnect(); cont.innerHTML = ''; let a = 0; const fin = document.createElement('div'); fin.style.height = '1px'; cont.after(fin);
  const mas = () => { cont.insertAdjacentHTML('beforeend', lista.slice(a, a + n).map(pinta).join('')); a += n; if (a >= lista.length) obs.disconnect(); };
  obs = new IntersectionObserver((e) => e[0].isIntersecting && mas(), { rootMargin: '900px' }); mas(); if (a < lista.length) obs.observe(fin);
}
const extras = (e) => [ACABADO[e.fin], e.idi && e.idi !== 'en' ? IDIOMA[e.idi] || e.idi : '', e.est, e.firma ? 'Firmada' + (e.firmante ? ` por ${e.firmante}` : '') : '', e.alter ? 'Alterada' : '', e.error ? 'Error: ' + e.error : '', e.prueba ? 'Prueba de artista' : '', e.serie ? 'Nº ' + e.serie : '', e.grad].filter(Boolean).join(' · ');
const celdaE = (e, sub) => celda(e.k, { x: e.n > 1 ? '×' + e.n : 0, sub, precio: dinero(valor(e)) + (e.manual ? ' (tuyo)' : '') }).replace(/data-ver="\d+"/, `data-editar="${e.u}"`);
const nombreE = (e) => (e.k !== undefined ? impreso(e.k) || P(e.i).nombre : e.nombre);

/* ---------- Colección ---------- */
let fc = { q: '', set: '', fin: '', esp: '', ord: 'valor', modo: 'rej' };
function filtrarCol() {
  const q = norm(fc.q); const l = col.filter((e) => (!q || norm(`${e.nombre} ${nombreE(e)} ${e.notas || ''}`).includes(q)) && (!fc.set || e.set === fc.set) && (fc.fin === '' || e.fin === +fc.fin) && (!fc.esp || (fc.esp === 'sin' ? !valor(e) : fc.esp === 'error' ? e.error : e[fc.esp])));
  const o = { valor: (a, b) => valor(b) - valor(a), nombre: (a, b) => nombreE(a).localeCompare(nombreE(b)), nuevo: (a, b) => (b.t || 0) - (a.t || 0), set: (a, b) => (a.i ?? 1e9) - (b.i ?? 1e9) }[fc.ord];
  return l.sort(o);
}
function vColeccion() {
  const f = fuente(); let tot = 0, n = 0, sin = 0; for (const e of col) { const v = valor(e); tot += v * e.n; n += e.n; if (!v) sin += e.n; }
  const usados = [...new Set(col.map((e) => e.set).filter(Boolean))];
  $('#vista').innerHTML = `<div class="total"><div><span>Valor de tu colección en ${esc(f.n)}</span><b id="tot">${dinero(tot) === '—' ? dinero(0.0001) : dinero(tot)}</b></div><div class="m"><b>${n.toLocaleString('es-ES')}</b><span>cartas</span></div><div class="m"><b>${tengoI.size.toLocaleString('es-ES')}</b><span>impresiones distintas</span></div>${sin ? `<div class="m"><b>${sin}</b><span>sin precio en esta página</span></div>` : ''}</div>
  <p class="nota">${notaPrecios()}</p>
  <div class="filtros"><input type="search" id="cq" placeholder="Buscar en tu colección" value="${esc(fc.q)}"><select id="cset" aria-label="Edición">${ops(K.sets.filter((s) => usados.includes(s.c)).map((s) => [s.c, s.n]), fc.set, 'Todas las ediciones')}</select><select id="cfin" aria-label="Acabado">${ops(ACABADO.map((a, i) => [i, a]), fc.fin, 'Todos los acabados')}</select><select id="cesp" aria-label="Especiales">${ops([['firma', 'Firmadas'], ['alter', 'Alteradas'], ['error', 'Con error de imprenta'], ['prueba', 'Pruebas de artista'], ['grad', 'Gradeadas'], ['sin', 'Sin precio']], fc.esp, 'Todas las copias')}</select><select id="cord" aria-label="Orden">${ops([['valor', 'Más caras primero'], ['nombre', 'Por nombre'], ['set', 'Por edición'], ['nuevo', 'Últimas añadidas']], fc.ord)}</select><select id="cmodo" aria-label="Vista">${ops([['rej', 'Imágenes'], ['tab', 'Lista']], fc.modo)}</select><button data-a="refrescar">Actualizar precios</button><button data-a="manual">Carta fuera de catálogo</button></div><div id="res"></div>`;
  pintarCol();
}
const viejo = () => { const d = Math.floor((Date.now() - new Date(PR.creado)) / 864e5); return d > 4 ? `Atención: los precios llevan ${d} días sin renovarse. ` : ''; };
const notaPrecios = () => `${viejo()}Precios del ${new Date(PR.creado).toLocaleDateString('es-ES')}. Son precios de referencia por impresión y acabado: no tienen en cuenta el estado, el idioma ni la firma. En una copia especial puedes poner tu propio precio.`;
function pintarCol() {
  const l = filtrarCol(), r = $('#res');
  if (!col.length) { r.innerHTML = '<div class="vacio"><p>Todavía no has añadido ninguna carta.</p><button class="p" data-ir="catalogo">Buscar cartas en el catálogo</button> <button data-ir="escanear">Escanear con la cámara</button></div>'; return; }
  if (!l.length) { r.innerHTML = '<p class="vacio">Ninguna copia cumple esos filtros.</p>'; return; }
  const sub = (e) => `${esc((e.set || 'propia').toUpperCase())} ${esc(e.num || '')} · ${esc(extras(e))}`;
  if (fc.modo === 'tab') {
    r.innerHTML = `<div class="scroll"><table><thead><tr><th>Carta</th><th class="oc">Copia</th><th class="n">Uds.</th><th class="n">Precio</th><th class="n">Total</th></tr></thead><tbody></tbody></table></div>`;
    porTandas($('tbody', r), l, (e) => `<tr><td><button class="lk" data-editar="${e.u}">${esc(nombreE(e))}</button></td><td class="oc">${sub(e)}</td><td class="n">${e.n}</td><td class="n">${dinero(valor(e))}</td><td class="n">${dinero(valor(e) * e.n)}</td></tr>`, 150);
  } else {
    r.innerHTML = '<div class="rej"></div>';
    porTandas($('.rej', r), l, (e) => e.k !== undefined ? celdaE(e, sub(e))
      : `<button class="c" data-editar="${e.u}"><span class="im"><i>${esc(e.nombre)}</i>${e.foto ? `<img src="${esc(e.foto)}" alt="" style="position:relative">` : ''}${e.n > 1 ? `<span class="x">×${e.n}</span>` : ''}</span><span class="t">${esc(e.nombre)}</span><span class="s">${sub(e)}</span><span class="e">${dinero(valor(e))}</span></button>`);
  }
}
async function refrescar(b) {
  const ids = [...new Set(col.filter((e) => e.i !== undefined).map((e) => idDe(K.P.o[e.i])))]; if (!ids.length) return avisar('Añade alguna carta primero.');
  b.disabled = true; const c = (v) => (v ? Math.round(v * 100) : 0);
  try {
    for (let a = 0; a < ids.length; a += 75) {
      b.textContent = `Actualizando ${Math.min(a + 75, ids.length)} de ${ids.length}`;
      const r = await fetch('https://api.scryfall.com/cards/collection', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifiers: ids.slice(a, a + 75).map((id) => ({ id })) }) });
      if (!r.ok) throw new Error('Scryfall respondió ' + r.status);
      for (const x of (await r.json()).data) vivos[x.id] = { t: new Date().toISOString(), cardmarket: [c(x.prices.eur), c(x.prices.eur_foil), c(x.prices.eur_etched)], tcgplayer: [c(x.prices.usd), c(x.prices.usd_foil), c(x.prices.usd_etched)] };
      await new Promise((r) => setTimeout(r, 600));
    }
    await guardar('vivos'); avisar('Precios de Cardmarket y TCGplayer actualizados.');
  } catch (e) { avisar('No se han podido actualizar: ' + e.message); }
  if (ruta()[0] === 'coleccion') vColeccion();
}

/* ---------- Catálogo ---------- */
let ff = vacioF(), destino = null; // destino: mazo o álbum al que se está añadiendo
const TIPOS = [['creature', 'Criatura'], ['instant', 'Instantáneo'], ['sorcery', 'Conjuro'], ['artifact', 'Artefacto'], ['enchantment', 'Encantamiento'], ['planeswalker', 'Planeswalker'], ['land', 'Tierra'], ['battle', 'Batalla'], ['token', 'Ficha'], ['card', 'Otras (arte, etc.)']];
function vCatalogo() {
  const te = new Map(); K.etiq.forEach((e) => e.split(' ').forEach((t) => t && !t.startsWith('luces_') && te.set(t, etq(t))));
  const f = ff;
  $('#vista').innerHTML = `<h1>Catálogo</h1><p class="nota">${K.nP.toLocaleString('es-ES')} impresiones distintas de ${K.cartas.length.toLocaleString('es-ES')} cartas, ${K.objetos.toLocaleString('es-ES')} contando cada idioma, en ${K.sets.length} ediciones. <a href="#faltan">¿No encuentras una carta? Súbela</a></p>${barraMazo()}
  <div class="filtros" id="ff"><input type="search" id="q" data-f="q" placeholder="Nombre en cualquier idioma" value="${esc(f.q)}"><button class="cam" data-ir="escanear">Escanear</button><button class="mf" data-a="filtros">Filtros</button><select data-f="set" aria-label="Edición">${opSets(f.set, 'Todas las ediciones')}</select><select data-f="idi" aria-label="Idioma">${ops(K.idiomas.map((x) => [x, IDIOMA[x] || x]), f.idi, 'Cualquier idioma')}</select><select data-f="fin" aria-label="Acabado">${ops(ACABADO.map((a, i) => [i, a]), f.fin, 'Cualquier acabado')}</select><select data-f="etq" aria-label="Versión">${ops([...te].sort((a, b) => a[1].localeCompare(b[1])), f.etq, 'Cualquier versión')}</select><select data-f="rar" aria-label="Rareza">${ops(Object.entries(RAREZA), f.rar, 'Cualquier rareza')}</select><select data-f="col" aria-label="Color">${ops([['W', 'Blanco'], ['U', 'Azul'], ['B', 'Negro'], ['R', 'Rojo'], ['G', 'Verde'], ['M', 'Multicolor'], ['X', 'Incoloro']], f.col, 'Cualquier color')}</select><select data-f="tipo" aria-label="Tipo">${ops(TIPOS, f.tipo, 'Cualquier tipo')}</select><input data-f="art" placeholder="Artista" aria-label="Artista" value="${esc(f.art)}"><select data-f="tengo" aria-label="En mi colección">${ops([['si', 'Las que tengo'], ['no', 'Las que me faltan']], f.tengo, 'Las tenga o no')}</select>
  <label class="chk"><input type="checkbox" data-f="todas"${f.todas ? ' checked' : ''}> Todas las versiones</label><label class="chk"><input type="checkbox" data-f="dig"${f.dig ? ' checked' : ''}> Incluir solo digitales</label><button data-a="limpiar">Quitar filtros</button><button data-a="album-busqueda">Guardar como álbum</button></div><p class="nota" id="cuenta"></p><div id="res"><div class="rej"></div></div>`;
  pintarCat();
}
function pintarCat() {
  const l = buscar(ff, mazoCat()), agr = !ff.todas && !ff.set;
  $('#cuenta').textContent = `${l.length.toLocaleString('es-ES')} ${agr ? 'cartas; abre una para ver todas sus versiones' : 'impresiones'}`;
  porTandas($('#res .rej'), l, (k) => { const i = impDeK(k), c = K.P.c[i], n = agr ? tengoC.get(c) : tengoI.get(i), v = impDe[c].length; return celda(k, { x: n ? '×' + n : 0, sub: agr ? `${v} ${v === 1 ? 'versión' : 'versiones'}` : undefined }); });
}

/* ---------- Ficha de carta ---------- */
const campos = (e, k) => `<div class="form"><label>Idioma<select name="k">${ops(ks(impDeK(k)).map((x) => [x, nomIdioma(x)]), k)}</select></label><label>Acabado<select name="fin">${ops(acabados(k).map((j) => [j, ACABADO[j]]), e.fin)}</select></label><label>Número de carta<input readonly tabindex="-1" value="${esc(P(impDeK(k)).num)}"></label>${comunes(e, etqDe(impDeK(k)).includes('serialized'))}</div>`;
// El número de serie solo se pide en las cartas de tirada numerada (y fuera de catálogo); en las demás se confundía con el número de carta.
const comunes = (e, numerada = true) => `<label>Unidades<input name="n" type="number" min="1" value="${e.n || 1}"></label><label>Estado<select name="est">${ops(Object.entries(ESTADO), e.est || 'EX')}</select></label>
<label class="chk"><input type="checkbox" name="firma"${e.firma ? ' checked' : ''}> Firmada</label><label>Firmada por<input name="firmante" value="${esc(e.firmante)}" placeholder="Artista"></label><label class="chk"><input type="checkbox" name="alter"${e.alter ? ' checked' : ''}> Alterada</label><label class="chk"><input type="checkbox" name="prueba"${e.prueba ? ' checked' : ''}> Prueba de artista</label>
<label>Error de imprenta<input name="error" value="${esc(e.error)}" placeholder="Descentrada, sin tinta…"></label>${numerada || e.serie ? `<label>Número de serie (tirada numerada)<input name="serie" value="${esc(e.serie)}" placeholder="123/500"></label>` : ''}<label>Gradeo<input name="grad" value="${esc(e.grad)}" placeholder="PSA 9"></label>
<label>Tu precio por unidad<input name="manual" type="number" min="0" step="0.01" value="${e.manual ? e.manual / 100 : ''}" placeholder="Usar el de referencia"></label><label>Moneda<select name="moneda">${ops([['EUR', 'Euros'], ['USD', 'Dólares']], e.moneda || 'EUR')}</select></label><label class="ancho">Notas<input name="notas" value="${esc(e.notas)}"></label>`;
function leerForm(f) {
  const d = Object.fromEntries(new FormData(f)), t = (x) => (d[x] || '').trim();
  return { n: Math.max(1, parseInt(d.n, 10) || 1), est: d.est, fin: +(d.fin || 0), firma: !!d.firma, firmante: t('firmante'), alter: !!d.alter, prueba: !!d.prueba, error: t('error'), serie: t('serie'), grad: t('grad'), manual: Math.round((parseFloat(d.manual) || 0) * 100), moneda: d.moneda, notas: t('notas') };
}
const refDe = (k) => { const p = P(impDeK(k)); return { id: idDe(k), k, i: p.i, set: p.s.c, num: p.num, idi: idioma(k), nombre: p.nombre }; };
function abrir(h) { const d = $('#ficha'); d.innerHTML = `<button class="cerrar" data-a="cerrar" aria-label="Cerrar">✕</button>` + h; if (!d.open) d.showModal(); d.scrollTop = 0; }
/* ---------- Versiones casi iguales ---------- */
// Agrupa impresiones con la misma carta, dibujo, marco y borde (K.P.v) y dice en qué fijarse para distinguirlas.
// Cada pista lleva la zona de la carta donde se ve: esq (esquina inferior izquierda), dib (parte baja del dibujo y símbolo de edición) pie (borde inferior) o luz (números de las atracciones).
const ZONA = { dib: ['Dibujo y símbolo de edición', 0, 42, 100, 20], esq: ['Esquina inferior izquierda', 0, 88, 40, 12], pie: ['Borde inferior', 0, 87, 100, 13], luz: ['Luces de la atracción', 55, 62, 45, 28] };
const SIN_SIMBOLO = new Set(['lea', 'leb', '2ed', '3ed', '4ed', '5ed', 'ced', 'cei', 'psum']);
const PISTA_ED = {
  plst: ['esq', 'Tiene un pequeño símbolo de Planeswalker en la esquina inferior izquierda.'], ulst: ['esq', 'Tiene un pequeño símbolo de Planeswalker en la esquina inferior izquierda.'], cmb1: ['esq', 'Tiene un pequeño símbolo de Planeswalker en la esquina inferior izquierda.'], cmb2: ['esq', 'No tiene símbolo de Planeswalker en la esquina inferior izquierda.'],
  lea: ['pie', 'Esquinas mucho más redondeadas que las de cualquier otra edición.'], leb: ['pie', 'Esquinas redondeadas normales, como las de una carta actual.'],
  ced: ['pie', 'Esquinas cuadradas. El reverso tiene el borde dorado y pone «Collectors’ Edition».'], cei: ['pie', 'Esquinas cuadradas. El reverso tiene el borde dorado y pone «International Edition».'],
  '2ed': ['pie', 'No lleva año. El marco tiene un bisel alrededor y el nombre casi toca su borde izquierdo.'], '3ed': ['pie', 'En inglés no lleva año. Colores más claros y una sola línea negra alrededor del marco.'],
  sum: ['pie', 'Pone 1994 junto al nombre del ilustrador y los colores son más intensos.'], '4ed': ['pie', 'Tiene una segunda línea pequeña abajo que empieza por «© 1995».'],
};
const PISTA_ETQ = [['datestamped', 'dib', 'Lleva la fecha o el año estampado sobre el dibujo.'], ['promopack', 'dib', 'Lleva un símbolo de Planeswalker estampado sobre el dibujo, abajo a la derecha.'], ['serialized', 'dib', 'Lleva impreso su número de serie, por ejemplo 001/500.'], ['variation', 'pie', 'Variante de imprenta: tiene una pequeña diferencia en el texto o en el dibujo.']];
const edDe = (i) => K.sets[K.P.s[i]], etqDe = (i) => K.etiq[K.P.t[i]].split(' '), acabDe = (i) => [0, 1, 2].filter((j) => ks(i).some((k) => mascara(k) & (1 << j))), idiDe = (i) => [...new Set(ks(i).map(idioma))];
function simboloDe(i) { // símbolo de edición impreso; null si puede ser cualquiera
  const s = edDe(i); if (s.c === 'ulst') return null; if (/^cmb[12]$/.test(s.c)) return 'cmb';
  const o = s.c === 'plst' ? K.sets[K.setDe.get(K.P.n[i].split('-')[0].toLowerCase())] || s : s; return SIN_SIMBOLO.has(o.i) ? '' : o.i;
}
const numImpreso = (i) => (K.fechas[K.P.d[i]] < '1998-06-15' || edDe(i).t === 'memorabilia' ? '' : K.P.n[i].replace(/^.*-(?=\d)|^\D+/, '').replace(/\D+$/, ''));
function parecidas(i) {
  const v = K.P.v?.[i]; if (!v) return { casi: [], otras: [] };
  const s = simboloDe(i), g = impDe[K.P.c[i]].filter((x) => x !== i && K.P.v[x] === v), igual = (x) => { const y = simboloDe(x); return y === s || y === null || s === null; };
  return { casi: g.filter(igual), otras: g.filter((x) => !igual(x)) };
}
function pistas(i, g) { // qué tiene la impresión i que no tengan todas las de g
  const r = [], s = edDe(i).c, e = etqDe(i), a = acabDe(i), dif = (f) => g.some((x) => f(x) !== f(i)), ed = PISTA_ED[s];
  if (ed && dif((x) => edDe(x).c)) r.push(ed);
  for (const [t, z, x] of PISTA_ETQ) if (e.includes(t) && (t !== 'promopack' || e.includes('stamped')) && dif((y) => etqDe(y).includes(t))) r.push([z, x]);
  const marca = (y) => /^(plst|ulst|cmb1)$/.test(edDe(y).c), sello = (y) => etqDe(y).some((t) => t === 'datestamped' || t === 'stamped');
  if (!marca(i) && s !== 'cmb2' && g.some(marca)) r.push(['esq', 'No tiene ningún símbolo de Planeswalker en la esquina inferior izquierda.']);
  if (!sello(i) && !e.includes('serialized') && g.some((y) => sello(y) && !/^a/.test(edDe(y).c))) r.push(['dib', 'No lleva nada estampado sobre el dibujo.']);
  if (e.includes('stamped') && !e.includes('promopack') && dif((y) => etqDe(y).includes('stamped'))) r.push(['pie', 'Lleva la firma del artista estampada en dorado.']);
  const luces = (y) => etqDe(y).find((t) => t.startsWith('luces_'))?.slice(6) || '', jug = (y) => (/^(ptc|wc\d\d)$/.test(edDe(y).c) ? K.P.n[y].match(/^\D*/)[0].toUpperCase() : ''), sb = (y) => !!jug(y) && /sb$/.test(K.P.n[y]);
  if (luces(i) && dif(luces)) r.push(['luz', `Tiene encendidos los números ${luces(i).replaceAll('-', ', ')}.`]);
  if (jug(i) && dif(jug)) r.push(['dib', `Lleva la firma dorada del jugador ${jug(i)}, según las iniciales del catálogo.`]);
  if (dif(sb)) r.push(['pie', sb(i) ? 'Lleva un sello «SB» abajo a la derecha: es del banquillo.' : 'No lleva el sello «SB» abajo a la derecha.']);
  const n = numImpreso(i); if (n && dif(numImpreso)) r.push(['pie', `Lleva impreso el número ${n}.`]);
  const foil = e.find((t) => /foil$|^(textured|gilded|neonink|oilslick|doublerainbow|silverscroll|stepandcompleat|invisibleink)$/.test(t));
  if (dif((x) => acabDe(x).join())) r.push(['', a.length > 1 ? `Existe en ${a.map((j) => ACABADO[j].toLowerCase()).join(' y ')}.` : a[0] ? `Solo existe en ${foil ? 'foil, con acabado ' + etq(foil) : ACABADO[a[0]].toLowerCase()}.` : 'No existe en foil.']);
  else if (foil && dif((x) => etqDe(x).includes(foil))) r.push(['', `Acabado ${etq(foil)}.`]);
  const l = idiDe(i); if (g.some((x) => !idiDe(x).some((y) => l.includes(y)))) r.push(['', `Solo existe en ${l.map((x) => (IDIOMA[x] || x).toLowerCase()).join(', ')}.`]);
  return r;
}
const recorte = (k, z) => { const [n, x, y, w, h] = ZONA[z], u = url(k, 'front', 'large'); return u ? `<span class="zona" style="aspect-ratio:${w * 63}/${h * 88}"><i style="display:none">Sin imagen</i><img loading="lazy" src="${u}" alt="${n} de ${esc(edDe(impDeK(k)).n)}" style="width:${1e4 / w}%;left:${(-x / w) * 100}%;top:${(-y / h) * 100}%"></span>` : ''; };
// `u` es la copia que se está editando: en ese caso el botón cambia la versión de la copia en vez de abrir otra ficha.
function bloqueParecidas(k, u) {
  const i = impDeK(k), { casi, otras } = parecidas(i); if (!casi.length && !otras.length) return '';
  const boton = (x) => u ? `<button data-a="cambiar-version" data-u="${u}" data-k="${K.P.o[x]}">Mi carta es esta</button>` : `<button data-ver="${K.P.o[x]}">Mi carta es esta</button>`;
  const tarjeta = (g, zonas) => (x) => { const p = P(x), t = pistas(x, g.filter((y) => y !== x)); return `<div class="ver${x === i ? ' esta' : ''}"><b>${esc(p.s.n)}</b><small>${esc(p.s.c.toUpperCase())} ${esc(p.num)} · ${p.fecha.slice(0, 4)} · ${dinero(minimo(x))}</small>${zonas.map((z) => recorte(x === i ? k : K.P.o[x], z)).join('')}<ul>${t.map(([, q]) => `<li>${esc(q)}</li>`).join('') || '<li>Sin ninguna de las marcas de las otras.</li>'}</ul>${x === i ? '<span class="chk">La que estás viendo</span>' : boton(x)}</div>`; };
  let h = '';
  if (casi.length) {
    const g = [i, ...casi], claves = g.map((x) => pistas(x, g.filter((y) => y !== x))), z = Object.keys(ZONA).filter((q) => claves.some((t) => t.some((y) => y[0] === q))), dudas = new Set(claves.map((t) => t.map((y) => y[1]).join())).size < g.length;
    h += `<h2>${casi.length === 1 ? 'Hay otra versión casi igual' : `Hay otras ${casi.length} versiones casi iguales`}</h2><p class="nota">Tienen el mismo dibujo y el mismo símbolo de edición. Compara tu carta con estos detalles.${dudas ? ' Algunas no tienen ninguna marca conocida que las diferencie; en ese caso guíate por el producto del que salió.' : ''}</p><div class="versiones">${g.slice(0, 24).map(tarjeta(g, z.length ? z : ['dib', 'pie'])).join('')}</div>`;
  }
  if (otras.length) h += `<details><summary>${otras.length === 1 ? 'Otra versión lleva' : `Otras ${otras.length} versiones llevan`} este dibujo con distinto símbolo de edición</summary><p class="nota">Mira el símbolo que hay a la derecha, justo debajo del dibujo. Las ediciones más antiguas no llevan ninguno.</p><div class="versiones">${[i, ...otras].map((x) => { const p = P(x); return `<div class="ver${x === i ? ' esta' : ''}"><b>${esc(p.s.n)}</b><small>${esc(p.s.c.toUpperCase())} ${esc(p.num)} · ${p.fecha.slice(0, 4)}</small>${recorte(x === i ? k : K.P.o[x], 'dib')}${x === i ? '<span class="chk">La que estás viendo</span>' : boton(x)}</div>`; }).join('')}</div></details>`;
  return h;
}
async function cambiarVersion(b) {
  const e = col.find((x) => x.u === b.dataset.u), i = impDeK(+b.dataset.k), op = ks(i), k = op.find((x) => idioma(x) === e.idi) ?? op[0];
  Object.assign(e, refDe(k)); if (!acabados(k).includes(e.fin)) e.fin = acabados(k)[0];
  await guardarCol(); await crearAlbumesEd([e.set]); repintar(); editar(e.u); avisar(`Versión cambiada a ${P(i).s.n}. Revisa el idioma y el acabado.`);
}

let kVer;
function ficha(k) {
  kVer = k; const i = impDeK(k), p = P(i), c = p.c, otras = impDe[K.P.c[i]], mias = col.filter((e) => e.i === i), ac = [0, 1, 2].filter((j) => ks(i).some((x) => mascara(x) & (1 << j)));
  abrir(`<div class="dos"><div class="iz"><span class="im">${foto(k)}</span>${K.L.i[k] === '2' ? `<span class="im" style="margin-top:10px"><img src="${url(k, 'back')}" alt="Reverso"></span>` : ''}</div><div><h1>${esc(impreso(k) || p.nombre)}</h1>
  <p>${impreso(k) ? esc(p.nombre) + '<br>' : ''}${esc(c[1])}${c[4] ? ' · ' + esc(c[4]) : ''}<br>${esc(p.s.n)} (${esc(p.s.c.toUpperCase())}) nº ${esc(p.num)} · ${RAREZA[p.rar]} · ${esc(p.fecha)}<br>Ilustración: ${esc(p.artista)}</p>
  <div>${p.etiq.split(' ').filter(Boolean).map((t) => `<span class="tag">${esc(etq(t))}</span>`).join('')}${p.digital ? '<span class="tag">Solo digital</span>' : ''}${baneadaEn(c).length ? `<span class="tag ban">Baneada en ${baneadaEn(c).map((f) => FORMATO[f]).join(', ')}</span>` : ''}</div>
  <div class="scroll"><table><thead><tr><th>Página</th>${ac.map((j) => `<th class="n">${ACABADO[j]}</th>`).join('')}</tr></thead><tbody>${PR.fuentes.map((f) => `<tr${f.c === fuente().c ? ' style="font-weight:700"' : ''}><td>${esc(f.n)}</td>${ac.map((j) => `<td class="n">${dinero(precioDe(i, j, f.c), f.m)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  ${mias.length ? `<h2>Tus copias</h2>${mias.map((e) => `<div><button class="lk" data-editar="${e.u}">×${e.n} ${esc(extras(e))}</button></div>`).join('')}` : ''}
  ${bloqueParecidas(k)}
  <h2>Añadir a tu colección</h2><form id="fa">${campos({ fin: acabados(k)[0] }, k)}<div class="acc"><button class="p">Añadir a la colección</button></div></form>
  <div class="acc"><select id="adest" aria-label="Álbum o mazo">${ops([...albumes.filter((a) => a.tipo === 'libre').map((a) => ['a' + a.u, 'Álbum: ' + a.n]), ...mazos.flatMap((m) => [['m' + m.u, 'Mazo: ' + m.n], ['s' + m.u, `Banquillo: ${m.n}`]])], destino, 'Elige un álbum o mazo')}</select><button data-a="a-destino">Añadir</button></div></div></div>
  <h2>${otras.length} ${otras.length === 1 ? 'versión' : 'versiones'} de esta carta</h2><div class="rej" id="otras"></div>`);
  $('#otras').innerHTML = [...otras].sort((a, b) => (K.fechas[K.P.d[a]] < K.fechas[K.P.d[b]] ? 1 : -1)).slice(0, 80).map((x) => celda(K.P.o[x], { x: tengoI.get(x) ? '×' + tengoI.get(x) : 0, sub: `${esc(K.sets[K.P.s[x]].n)} ${esc(K.P.n[x])}` })).join('') + (otras.length > 80 ? `<button data-a="mas-otras">Ver las ${otras.length}</button>` : '');
}
function editar(u) {
  const e = col.find((x) => x.u === u); if (!e) return;
  abrir(`<div class="dos"><div class="iz"><span class="im">${e.k !== undefined ? foto(e.k) : `<i>${esc(e.nombre)}</i>${e.foto ? `<img src="${esc(e.foto)}" alt="" style="position:relative">` : ''}`}</span></div><div><h1>${esc(nombreE(e))}</h1><p>${e.k !== undefined ? `${esc(P(e.i).s.n)} nº ${esc(e.num)} <button class="lk" data-ver="${e.k}">Ver la carta y sus versiones</button>` : 'Carta fuera de catálogo'}</p><p><strong>${dinero(valor(e))}</strong> por unidad</p>
  <form id="fe" data-u="${e.u}">${e.k !== undefined ? campos(e, e.k) : `<div class="form">${propios(e)}${comunes(e)}</div>`}<div class="acc"><button class="p">Guardar</button>${e.n > 1 ? `<button type="button" data-a="separar" data-u="${e.u}">Separar una copia</button>` : ''}<button type="button" data-a="borrar-copia" data-u="${e.u}">Quitar de la colección</button></div></form>${e.k !== undefined ? bloqueParecidas(e.k, e.u) : ''}</div></div>`);
}
const propios = (e) => `<label class="ancho">Nombre<input name="nombre" required value="${esc(e.nombre)}"></label><label>Acabado<select name="fin">${ops(ACABADO.map((a, i) => [i, a]), e.fin || 0)}</select></label><label>Foto<input name="foto" type="file" accept="image/*"></label>`;
const manual = () => abrir(`<h1>Carta fuera de catálogo</h1><p>Para lo que ninguna base de datos recoge: errores únicos, cartas de prueba, alteraciones, promociones sin registrar.</p><form id="fm"><div class="form">${propios({})}${comunes({})}</div><div class="acc"><button class="p">Añadir a la colección</button></div></form>`);
async function reducir(f) { if (!f?.size) return ''; const b = await createImageBitmap(f), s = Math.min(1, 680 / b.height), c = document.createElement('canvas'); c.width = b.width * s; c.height = b.height * s; c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.82); }
// Solo se suman cantidades entre copias corrientes e idénticas; una copia con cualquier modificación va siempre aparte.
const especial = (e) => !!(e.firma || e.alter || e.prueba || e.error || e.serie || e.grad || e.manual || e.notas || e.aparte);
const igual = (a, b) => !especial(a) && !especial(b) && ['id', 'fin', 'est'].every((x) => (a[x] || '') === (b[x] || ''));

async function anadirCol(f) { const e = { ...leerForm(f), ...refDe(+f.k.value), t: Date.now() }, x = col.find((y) => igual(y, e)); x ? (x.n += e.n) : col.push({ u: nuevoId(), ...e }); await guardarCol(); await crearAlbumesEd([e.set]); navigator.storage?.persist?.(); return e; }

/* ---------- Álbumes ---------- */
const huecos = (a) => {
  if (a.tipo === 'libre') { resolver(a.ids); return a.ids.map((id) => kDe(id)).filter((k) => k !== undefined).map((k) => ({ k, j: null })); }
  const l = a.tipo === 'set' ? (impSet[K.setDe.get(a.set)] || []).map((i) => K.P.o[i]) : buscar({ ...vacioF(), ...a.f, tengo: '' });
  return a.acab ? l.flatMap((k) => acabados(k).map((j) => ({ k, j }))) : l.map((k) => ({ k, j: null }));
};
const tieneH = (h) => { const i = impDeK(h.k); return h.j === null ? tengoI.get(i) || 0 : col.reduce((n, e) => n + (e.i === i && e.fin === h.j ? e.n : 0), 0); };
// a.hay enseña solo lo que se tiene; sin él, todas las cartas. En los álbumes de edición cada copia distinta va por separado.
const modificaciones = (e) => (e.fin !== acabDe(e.i)[0]) + !!e.firma + !!e.alter + !!e.prueba + !!e.error + !!e.grad;
// Scryfall separa fichas, promociones, mazos de Commander, etc. en ediciones propias que cuelgan de la principal (`p`). Un álbum las reúne: la principal primero y las fichas al final.
const ORDEN_ED = { commander: 2, eternal: 2, alchemy: 3, promo: 4, minigame: 5, memorabilia: 5, token: 6 };
const setC = (c) => K.sets[K.setDe.get(c)];
function raiz(c) { for (let n = 0, x; n < 9 && (x = setC(c)?.p) && K.setDe.has(x); n++) c = x; return c; }
function familia(c) { // [edición, ...subediciones en orden]
  const r = []; (function baja(x, n) { if (n > 8 || r.some((y) => y.c === x)) return; r.push({ c: x, n, o: n ? ORDEN_ED[setC(x).t] || 1 : 0 }); for (const y of hijosDe.get(x) || []) baja(y, n + 1); })(c, 0);
  return r.sort((x, y) => x.o - y.o || x.n - y.n || (setC(x.c).n < setC(y.c).n ? -1 : 1)).map((x) => x.c);
}
// Las subediciones solo digitales no se enseñan salvo que se tenga alguna carta de ellas.
const seccionesDe = (a) => (K.setDe.has(a.set) ? familia(a.set) : []).filter((c) => { const l = impSet[K.setDe.get(c)]; return l.length && (c === a.set || !setC(c).g || l.some((i) => tengoI.has(i))); });
const nomSeccion = (a, c) => (c === a.set ? 'Colección principal' : setC(c).n);
function piezas(a) { // por número de carta y, dentro de cada número, de menos a más modificaciones
  const mias = new Map(); for (const e of col) if (e.i !== undefined && edDe(e.i).c === a.set) mias.has(e.i) ? mias.get(e.i).push(e) : mias.set(e.i, [e]);
  return (impSet[K.setDe.get(a.set)] || []).flatMap((i) => {
    const l = (mias.get(i) || []).map((e) => ({ e, k: e.k, j: e.fin, o: modificaciones(e) })), k = K.P.o[i];
    if (!a.hay) { if (a.acab) acabados(k).forEach((j, q) => { if (!l.some((x) => x.j === j)) l.push({ k, j, o: +(q > 0) }); }); else if (!l.length) l.push({ k, j: null, o: 0 }); }
    return l.sort((x, y) => x.o - y.o || x.j - y.j || x.k - y.k || (x.e?.t || 0) - (y.e?.t || 0));
  });
}
const albumEd = (set) => albumes.find((a) => a.tipo === 'set' && a.set === raiz(set));
const sinAlbum = () => [...new Set(col.filter((e) => e.i !== undefined).map((e) => raiz(edDe(e.i).c)))].filter((c) => !albumEd(c));
async function crearAlbumesEd(sets) { // el identificador fijo evita álbumes repetidos si dos dispositivos crean el mismo
  const l = [...new Set(sets.map(raiz))].filter((c) => !albumEd(c)); for (const c of l) albumes.push({ u: 'ed-' + c, n: setC(c).n, tipo: 'set', set: c, hay: true });
  if (l.length) await guardar('albumes');
}
// Antes se creaba un álbum por cada subedición: los que siguen tal como se crearon pasan al de su edición. Los renombrados o hechos a mano se quedan.
async function juntarAlbumes() {
  const l = albumes.filter((a) => a.u === 'ed-' + a.set && K.setDe.has(a.set) && raiz(a.set) !== a.set && a.n === setC(a.set).n); if (!l.length) return;
  albumes = albumes.filter((a) => !l.includes(a));
  for (const c of new Set(l.map((a) => raiz(a.set)))) if (!albumEd(c)) albumes.push({ u: 'ed-' + c, n: setC(c).n, tipo: 'set', set: c, hay: l.filter((a) => raiz(a.set) === c).every((a) => a.hay) });
  await guardar('albumes'); if (ruta()[0] === 'albumes' && !$('#ficha').open) repintar();
}
function vAlbumes(u) {
  if (u) return vAlbum(u);
  const sa = sinAlbum().length;
  $('#vista').innerHTML = `<h1>Álbumes</h1><form class="filtros" id="fal"><input name="n" placeholder="Nombre del álbum" aria-label="Nombre"><select name="set" aria-label="Contenido">${opSets('', 'Álbum libre: elijo yo las cartas', K.sets.filter((x) => raiz(x.c) === x.c))}</select><button class="p">Crear álbum</button></form><p class="nota">Al añadir una carta a tu colección se crea solo el álbum de su edición, con sus fichas, promociones y demás subediciones en secciones aparte. También puedes elegir aquí una edición para tener un hueco por cada carta, crear uno libre o guardar como álbum una búsqueda del catálogo.</p>${sa ? `<p><button data-a="albumes-ed">${sa === 1 ? 'Crear el álbum de la edición que falta' : `Crear los álbumes de las ${sa} ediciones que faltan`}</button></p>` : ''}<div class="lista">${albumes.map((a) => { const h = huecos(a), t = h.filter(tieneH).length; return `<a href="#albumes-${a.u}"><b>${esc(a.n)}</b><small>${t} de ${h.length} cartas${a.tipo === 'set' ? masExtras(a) : ''}</small><div class="bar"><i style="width:${h.length ? (t / h.length) * 100 : 0}%"></i></div></a>`; }).join('')}</div>${albumes.length ? '' : '<p class="vacio">Aún no tienes álbumes.</p>'}`;
}
const masExtras = (a) => { const n = seccionesDe(a).slice(1).reduce((s, c) => s + impSet[K.setDe.get(c)].filter((i) => tengoI.has(i)).length, 0); return n ? ` y ${n} de otras secciones` : ''; };
let pagA = 0, modoA = 'hoja', soloF = false, secA = '', ultA; // secA: sección que se mira, o todas; soloF: solo las que faltan, mientras se mira el álbum
function vAlbum(u) {
  const a = albumes.find((x) => x.u === u); if (!a) return (location.hash = 'albumes'); if (ultA !== u) { ultA = u; pagA = 0; soloF = false; secA = ''; }
  const h = huecos(a), t = h.filter(tieneH).length, ed = a.tipo === 'set', falta = (x) => (ed ? !x.e : !tieneH(x));
  const secs = ed ? seccionesDe(a) : [a.set]; if (!secs.includes(secA)) secA = '';
  const ve = (x) => (soloF ? falta(x) : !a.hay || !falta(x)), pz = (c, hay) => piezas({ ...a, set: c, hay });
  const grupos = secs.filter((c) => !secA || c === secA).map((c) => ({ c, v: (ed ? pz(c, !soloF && a.hay) : h).filter(ve) })).filter((g) => g.v.length);
  const titulo = (c) => { if (!ed || secs.length < 2) return ''; const q = huecos({ ...a, set: c }); return `<h2 class="sec">${esc(nomSeccion(a, c))} <small>${q.filter(tieneH).length} de ${q.length}</small></h2>`; };
  const hojas = grupos.flatMap(({ c, v }) => Array.from({ length: Math.ceil(v.length / 9) }, (_, n) => ({ c, v: v.slice(n * 9, n * 9 + 9) }))), np = Math.max(1, hojas.length); pagA = Math.min(pagA, np - 1);
  const val = ed ? secs.flatMap((c) => pz(c, true)).reduce((s, x) => s + valor(x.e) * x.e.n, 0) : h.reduce((s, x) => s + (tieneH(x) ? (x.j === null ? minimo(impDeK(x.k)) : precioDe(impDeK(x.k), x.j)) : 0), 0);
  $('#vista').innerHTML = `<a href="#albumes">Todos los álbumes</a><h1 style="margin-top:8px">${esc(a.n)}</h1><p class="nota">Tienes ${t} de ${h.length} ${ed && !a.acab ? 'cartas' : 'huecos'}${ed && secs.length > 1 ? ' de la colección principal' + masExtras(a) : ''}. ${val ? `${ed ? 'Todas tus copias valen' : 'Una copia de cada una de las que tienes vale'} ${dinero(val)} en ${esc(fuente().n)}.` : ''}</p>
  <div class="filtros"><select id="aver" aria-label="Cartas">${ops([['todas', 'Todas las cartas'], ['mias', 'Solo las que tengo'], ['faltan', 'Solo las que me faltan']], soloF ? 'faltan' : a.hay ? 'mias' : 'todas')}</select>${ed && secs.length > 1 ? `<select id="asec" aria-label="Sección">${ops(secs.map((c) => [c, nomSeccion(a, c)]), secA, 'Todas las secciones')}</select>` : ''}<select id="amodo" aria-label="Vista">${ops([['hoja', 'Hojas de 9'], ['todo', 'Seguidas']], modoA)}</select>${a.tipo !== 'libre' && (!a.hay || soloF) ? `<label class="chk"><input type="checkbox" id="aacab"${a.acab ? ' checked' : ''}> Un hueco por cada acabado</label>` : ''}<button data-a="ren-album">Cambiar nombre</button><button data-a="borrar-album">Eliminar álbum</button></div><div id="res"></div>`;
  const luz = a.hay || soloF ? '' : ' luz';
  const pinta = (x) => { const num = esc(P(impDeK(x.k)).num); if (x.e) return celdaE(x.e, `${num} · ${esc(extras(x.e))}`); const n = ed ? 0 : tieneH(x); return celda(x.k, { falta: !n, x: n ? '×' + n : 0, sub: `${num}${x.j !== null ? ' · ' + ACABADO[x.j] : ''}`, precio: x.j !== null ? dinero(precioDe(impDeK(x.k), x.j)) : undefined }); };
  if (!grupos.length) $('#res').innerHTML = h.length && soloF ? '<p class="vacio">No te falta ninguna carta aquí.</p>' : `<div class="vacio"><p>${h.length && !ed ? 'Todavía no tienes ninguna carta de este álbum.' : ed ? secA ? 'No tienes cartas de esta sección.' : 'No tienes cartas de esta edición. Las que añadas a tu colección aparecerán aquí.' : 'Este álbum está vacío. Abre una carta del catálogo y añádela aquí.'}</p><button class="p" data-ir="catalogo">Ir al catálogo</button></div>`;
  else if (modoA === 'hoja') $('#res').innerHTML = `${titulo(hojas[pagA].c)}<div class="pag${luz}">${hojas[pagA].v.map(pinta).join('')}</div><div class="acc" style="justify-content:center"><button data-pag="-1"${pagA ? '' : ' disabled'}>Anterior</button><span class="chk">Hoja ${pagA + 1} de ${np}</span><button data-pag="1"${pagA < np - 1 ? '' : ' disabled'}>Siguiente</button></div>`;
  else { $('#res').innerHTML = `<div class="rej${luz}"></div>`; porTandas($('#res .rej'), grupos.flatMap(({ c, v }) => [{ t: titulo(c) }, ...v]), (x) => x.t ?? pinta(x)); }
}

/* ---------- Mazos ---------- */
// m.ban: admite cartas baneadas en su formato. m.solo: solo admite copias que estén en la colección.
const bitDe = (m) => { const i = K.formatos.indexOf(m.f); return i < 0 ? 0 : 1 << i; };
const hayBan = () => K.cartas[0]?.[7] !== undefined; // un catálogo guardado antes de esta versión no trae las baneadas
const baneadaEn = (c) => K.formatos.filter((_, i) => c[7] & (1 << i));
let paraMazo = ''; // mazo para el que se está mirando el catálogo
const mazoCat = () => mazos.find((m) => m.u === paraMazo);
const reglas = (m) => [m.solo ? 'solo cartas de tu colección' : 'cualquier carta, la tengas o no', bitDe(m) ? (m.ban ? 'con baneadas' : 'sin baneadas en ' + FORMATO[m.f]) : ''].filter(Boolean).join(', ');
function barraMazo() { const m = mazoCat(); return m ? `<div class="barra"><span>Añadiendo a <b>${esc(m.n)}</b>: ${esc(reglas(m))}.</span><button class="p" data-ir="mazos-${m.u}">Volver al mazo</button><button data-a="soltar-mazo">Ver todo el catálogo</button></div>` : ''; }
function elegir(m, k) { // la copia que entra en el mazo, o por qué no puede entrar
  const i = impDeK(k), ci = K.P.c[i], c = K.cartas[ci];
  if (!m.ban && c[7] & bitDe(m)) return { no: `${c[0]} está baneada en ${FORMATO[m.f]}` };
  if (!m.solo) return { k };
  const us = new Map(); let usadas = 0; for (const x of m.c) { const q = kDe(x.id); if (q === undefined) continue; const j = impDeK(q); us.set(j, (us.get(j) || 0) + x.n); if (K.P.c[j] === ci) usadas += x.n; }
  const mias = col.filter((e) => e.i !== undefined && K.P.c[e.i] === ci), n = tengoC.get(ci) || 0;
  if (!n) return { no: `${c[0]} no está en tu colección` };
  if (usadas >= n) return { no: `Solo tienes ${n} de ${c[0]} y ya ${n === 1 ? 'está' : 'están'} en el mazo` };
  const libre = (j) => tengoI.get(j) > (us.get(j) || 0), e = mias.find((x) => x.k === k && libre(x.i)) || mias.find((x) => x.i === i && libre(x.i)) || mias.find((x) => libre(x.i)) || mias[0];
  return { k: e.k };
}
function sumar(m, k, n, z) { // añade hasta n copias respetando las opciones del mazo
  let p = 0, r; while (p < n) { r = elegir(m, k); if (r.no) break; const q = m.solo ? 1 : n - p; meter(m, r.k, q, z); p += q; }
  return { p, k: r?.k, no: r?.no };
}
function verBaneadas(m) {
  const b = bitDe(m), l = K.cartas.filter((c) => c[7] & b).map((c) => c[0]).sort((a, b) => a.localeCompare(b));
  abrir(`<h1>Baneadas en ${esc(FORMATO[m.f])}</h1><p class="nota">${l.length} cartas, según Scryfall el ${new Date(K.creado).toLocaleDateString('es-ES')}. La lista se renueva cada día.</p><ul class="cols">${l.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`);
}
const ORIGEN = [['', 'Cualquier carta'], ['1', 'Solo mi colección']];
function vMazos(u) {
  if (u) return vMazo(u);
  $('#vista').innerHTML = `<h1>Mazos</h1><form class="filtros" id="fma"><input name="n" placeholder="Nombre del mazo" aria-label="Nombre" required><select name="f" aria-label="Formato">${ops(Object.entries(FORMATO), 'commander', 'Sin formato')}</select><select name="solo" aria-label="Cartas del mazo">${ops(ORIGEN, '')}</select><label class="chk"><input type="checkbox" name="ban"> Permitir baneadas</label><button class="p">Crear mazo</button></form><div class="lista">${mazos.map((m) => `<a href="#mazos-${m.u}"><b>${esc(m.n)}</b><small>${FORMATO[m.f] || 'Sin formato'} · ${m.c.reduce((s, x) => s + (x.z === 's' ? 0 : x.n), 0)} cartas${m.solo ? ' · Solo mi colección' : ''}${m.ban ? ' · Con baneadas' : ''}</small></a>`).join('')}</div>${mazos.length ? '' : '<p class="vacio">Aún no tienes mazos.</p>'}`;
}
const mazoAct = () => mazos.find((m) => m.u === ruta()[1]), albumAct = () => albumes.find((a) => a.u === ruta()[1]);
function grupoTipo(t) { t = t.toLowerCase(); for (const [a, b] of [['creature', 'Criaturas'], ['planeswalker', 'Planeswalkers'], ['land', 'Tierras'], ['instant', 'Instantáneos'], ['sorcery', 'Conjuros'], ['artifact', 'Artefactos'], ['enchantment', 'Encantamientos'], ['battle', 'Batallas']]) if (t.includes(a)) return b; return 'Otras'; }
const basica = (c) => /^Basic /.test(c[1]);
function vMazo(u) {
  const m = mazos.find((x) => x.u === u); if (!m) return (location.hash = 'mazos');
  resolver(m.c.map((x) => x.id));
  const l = m.c.map((x) => { const k = kDe(x.id); return k === undefined ? null : { x, k, i: impDeK(k), c: K.cartas[K.P.c[impDeK(k)]], ci: K.P.c[impDeK(k)] }; }).filter(Boolean);
  const cu = (z) => l.filter((y) => z.includes(y.x.z)).reduce((s, y) => s + y.x.n, 0), princ = cu('mc'), banq = cu('s');
  const tot = l.reduce((s, y) => s + minimo(y.i) * y.x.n, 0), nec = new Map(); l.forEach((y) => nec.set(y.ci, (nec.get(y.ci) || 0) + y.x.n));
  let faltan = 0, coste = 0; nec.forEach((n, ci) => { const q = Math.max(0, n - (tengoC.get(ci) || 0)); if (q) { faltan += q; coste += q * minimo(l.find((y) => y.ci === ci).i); } });
  const fi = K.formatos.indexOf(m.f), av = [], bit = bitDe(m), esBan = (y) => !!(y.c[7] & bit);
  if (m.solo) { const no = [...nec].filter(([ci, n]) => n > (tengoC.get(ci) || 0)); if (no.length) av.push('No están en tu colección: ' + no.map(([ci, n]) => `${n - (tengoC.get(ci) || 0)} ${K.cartas[ci][0]}`).join(', ')); }
  if (fi >= 0) {
    const bn = [...new Set(l.filter(esBan).map((y) => y.c[0]))]; if (bn.length) av.push(`Baneadas en ${FORMATO[m.f]}: ${bn.join(', ')}. ${m.ban ? 'Este mazo las permite, pero no vale para juego oficial.' : 'Quítalas o marca «Permitir baneadas».'}`);
    const mal = l.filter((y) => !(y.c[5] & bit) && !esBan(y)); if (mal.length) av.push('No legales en ' + FORMATO[m.f] + ': ' + [...new Set(mal.map((y) => y.c[0]))].join(', '));
    const uno = ['commander', 'brawl'].includes(m.f);
    nec.forEach((n, ci) => { const c = K.cartas[ci], max = uno || c[6] & (1 << fi) ? 1 : 4; if (n > max && !basica(c)) av.push(`${n} copias de ${c[0]}; lo normal es un máximo de ${max}`); });
    if (m.f === 'commander') { if (princ !== 100) av.push(`Un mazo de Commander tiene 100 cartas y este lleva ${princ}`); const com = l.filter((y) => y.x.z === 'c'); if (!com.length) av.push('Falta elegir comandante'); else { const id = com.map((y) => y.c[2]).join(''), f = l.filter((y) => [...y.c[2]].some((q) => !id.includes(q))); if (f.length) av.push('Fuera de la identidad de color: ' + f.map((y) => y.c[0]).join(', ')); } }
    else if (!uno && princ < 60) av.push(`El mínimo es 60 cartas y este lleva ${princ}`); if (!uno && banq > 15) av.push(`El banquillo admite 15 cartas y este lleva ${banq}`);
  }
  const cur = Array(8).fill(0); l.forEach((y) => y.x.z !== 's' && !/Land/.test(y.c[1]) && (cur[Math.min(7, Math.floor(y.c[3]))] += y.x.n)); const mx = Math.max(1, ...cur);
  const gr = new Map(); l.forEach((y) => { const g = y.x.z === 'c' ? 'Comandante' : y.x.z === 's' ? 'Banquillo' : grupoTipo(y.c[1]); gr.has(g) ? gr.get(g).push(y) : gr.set(g, [y]); });
  const ord = ['Comandante', 'Criaturas', 'Planeswalkers', 'Instantáneos', 'Conjuros', 'Artefactos', 'Encantamientos', 'Batallas', 'Otras', 'Tierras', 'Banquillo'];
  $('#vista').innerHTML = `<a href="#mazos">Todos los mazos</a><h1 style="margin-top:8px">${esc(m.n)}</h1><div class="total"><div class="m"><b>${princ}${banq ? ' + ' + banq : ''}</b><span>cartas</span></div><div class="m"><b>${dinero(tot)}</b><span>precio en ${esc(fuente().n)}</span></div><div class="m"><b>${faltan}</b><span>te faltan${coste ? ` (${dinero(coste)})` : ''}</span></div></div>
  <div class="filtros"><select id="mfor" aria-label="Formato">${ops(Object.entries(FORMATO), m.f, 'Sin formato')}</select><select id="msolo" aria-label="Cartas del mazo">${ops(ORIGEN, m.solo ? '1' : '')}</select><label class="chk"><input type="checkbox" id="mban"${m.ban ? ' checked' : ''}${bit ? '' : ' disabled'}> Permitir baneadas</label><button class="p" data-a="buscar-mazo">Añadir cartas</button><button data-a="pegar">Pegar una lista</button><button data-a="copiar">Copiar la lista</button><button data-a="ren-mazo">Cambiar nombre</button><button data-a="borrar-mazo">Eliminar mazo</button></div>
  <p class="nota">${!bit ? 'Elige un formato para saber qué cartas están baneadas.' : hayBan() ? `Baneadas actualizadas el ${new Date(K.creado).toLocaleDateString('es-ES')}. <button class="lk" data-a="ver-baneadas">Ver la lista de ${esc(FORMATO[m.f])}</button>` : 'La lista de baneadas se está descargando. La verás la próxima vez que abras la app.'}</p>
  ${av.length ? `<ul>${av.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}${l.length ? `<h2>Curva de maná</h2><div class="curva">${cur.map((n, i) => `<div>${n || ''}<i style="height:${(n / mx) * 75}%"></i>${i === 7 ? '7+' : i}</div>`).join('')}</div>` : '<p class="vacio">Mazo vacío.</p>'}
  ${ord.filter((g) => gr.has(g)).map((g) => `<h2>${g} (${gr.get(g).reduce((s, y) => s + y.x.n, 0)})</h2><table><tbody>${gr.get(g).sort((a, b) => a.c[3] - b.c[3] || a.c[0].localeCompare(b.c[0])).map((y) => { const q = m.c.indexOf(y.x), te = tengoC.get(y.ci) || 0; return `<tr><td><button class="lk" data-ver="${y.k}">${esc(impreso(y.k) || y.c[0])}</button>${esBan(y) ? ' <span class="tag ban">Baneada</span>' : ''}</td><td class="oc">${esc(y.c[4])}</td><td class="oc">${te >= nec.get(y.ci) ? 'La tienes' : `Tienes ${te} de ${nec.get(y.ci)}`}</td><td class="n">${dinero(minimo(y.i))}</td><td class="n"><button data-mq="${q},-1" aria-label="Quitar una">−</button> ${y.x.n} <button data-mq="${q},1" aria-label="Añadir una">+</button></td><td class="oc"><select data-mz="${q}" aria-label="Zona">${ops([['m', 'Principal'], ['s', 'Banquillo'], ['c', 'Comandante']], y.x.z)}</select></td></tr>`; }).join('')}</tbody></table>`).join('')}`;
}
function meter(m, k, n, z) { const id = idDe(k), x = m.c.find((y) => y.id === id && y.z === z); x ? (x.n += n) : m.c.push({ id, n, z }); }
function pegarLista(m, t) {
  const mapa = new Map(); K.cartas.forEach((c, i) => { for (const n of [c[0], c[0].split(' // ')[0]]) { const q = norm(n); if (!mapa.has(q) || /Token|^Card/.test(K.cartas[mapa.get(q)][1])) mapa.set(q, i); } });
  prepararBusqueda(); let z = 'm'; const mal = [], fuera = [];
  for (let l of t.split(/\r?\n/)) {
    l = l.trim(); if (!l || l.startsWith('//')) continue;
    if (/^(sideboard|banquillo|sb)\b:?$/i.test(l)) { z = 's'; continue; } if (/^(commander|comandante):?$/i.test(l)) { z = 'c'; continue; } if (/^(deck|mazo|main(deck)?|principal):?$/i.test(l)) { z = 'm'; continue; }
    let zz = z; if (/^SB:/i.test(l)) { zz = 's'; l = l.slice(3).trim(); }
    const r = l.match(/^(?:(\d+)\s*x?\s+)?(.+?)(?:\s+[([]([a-z0-9]{2,6})[)\]](?:\s+(\S+))?)?(?:\s+\*[FE]\*)?$/i); const q = norm(r[2]);
    let ci = mapa.get(q); if (ci === undefined) ci = busq.findIndex((b) => b.split('\n').includes(q)); if (ci === undefined || ci < 0) { mal.push(l); continue; }
    const im = impDe[ci]; let i; if (r[3]) i = im.find((x) => K.sets[K.P.s[x]].c === r[3].toLowerCase() && (!r[4] || K.P.n[x] === r[4])) ?? im.find((x) => K.sets[K.P.s[x]].c === r[3].toLowerCase());
    i ??= im.find((x) => tengoI.has(x)) ?? im.filter((x) => K.P.g[x] === '0' && minimo(x)).sort((a, b) => minimo(a) - minimo(b))[0] ?? im[0];
    const n = +(r[1] || 1), s = sumar(m, K.P.o[i], n, zz); if (s.p < n) fuera.push(`${n - s.p} ${K.cartas[ci][0]}: ${s.no}`);
  }
  return { mal, fuera };
}
const listaTexto = (m) => [['c', 'Commander'], ['m', 'Deck'], ['s', 'Sideboard']].map(([z, t]) => { const x = m.c.filter((y) => y.z === z); return x.length ? t + '\n' + x.map((y) => { const k = kDe(y.id); if (k === undefined) return ''; const p = P(impDeK(k)); return `${y.n} ${p.nombre} (${p.s.c.toUpperCase()}) ${p.num}`; }).filter(Boolean).join('\n') : ''; }).filter(Boolean).join('\n\n');

/* ---------- Sincronización entre dispositivos (Firestore) ---------- */
// Cada elemento lleva su fecha de cambio (m); al unir dos dispositivos gana el cambio más reciente de cada uno y los borrados se recuerdan en `quitados`.
// Solo viajan los elementos cambiados: `sinc.desde` marca hasta dónde se ha leído y `subido` la última versión de cada elemento que ya está en la nube.
const PROYECTO = 'album-mtg'; // identificador del proyecto de Firebase; no es secreto, el acceso lo limita firestore.rules
const DOCS = `projects/${PROYECTO}/databases/(default)/documents`, FS = 'https://firestore.googleapis.com/v1/' + DOCS;
let quitados = {}, sinc = null, subido = {}, previo = {}, estadoS = '', tSinc, enCurso = false, otra = false;
// Todo lo que se guarda pasa por aquí: para sincronizar algo nuevo basta con añadirlo a listaDe y ponDe.
const listaDe = { col: () => col, albumes: () => albumes, mazos: () => mazos, peticiones: () => peticiones, ajustes: () => ajustes, precios: () => precios }, LISTAS = Object.keys(listaDe);
const ponDe = { col: (v) => { col = v; }, albumes: (v) => { albumes = v; }, mazos: (v) => { mazos = v; }, peticiones: (v) => { peticiones = v; }, ajustes: (v) => { ajustes = v; for (const e of v) aj[e.u.slice(3)] = e.v; }, precios: (v) => { precios = v; for (const e of v) Object.assign(vivos, masNuevos(vivos, e.v)); } };
// Ajustes: un elemento por opción. Precios al momento: 16 grupos según el identificador de la carta, para no gastar una escritura por carta.
const AJ0 = { ...aj };
function anotarAj() { for (const [n, v] of Object.entries(aj)) { const e = ajustes.find((x) => x.u === 'aj-' + n); if (e) e.v = v; else ajustes.push({ u: 'aj-' + n, v, m: v === AJ0[n] ? 1 : 2 }); } }
function anotarVivos() { const g = {}; for (const [id, v] of Object.entries(vivos)) if (v.t > PR.creado) (g[id[0]] ||= {})[id] = v; for (const [x, v] of Object.entries(g)) { const e = precios.find((y) => y.u === 'vi-' + x); if (e) e.v = v; else precios.push({ u: 'vi-' + x, v }); } }
const masNuevos = (a, b) => { const r = {}; for (const id in b) r[id] = a[id]?.t > b[id].t ? a[id] : b[id]; return r; };
function juntarPrecios(x) { // une carta a carta; si aquí había algo que el otro no tiene, el resultado se vuelve a enviar
  const e = precios.find((y) => y.u === x.u); if (!e) return x; const v = { ...e.v, ...masNuevos(e.v, x.v) };
  return Object.keys(v).every((id) => v[id].t === x.v[id]?.t) ? x : { ...x, v, m: Math.max(x.m, e.m || 0) + 1 };
}
const publico = { peticiones: ({ visto, ...e }) => e }; // listas que además se copian a un sitio legible sin clave, y qué se copia
const texto = (o) => { const { k, i, m, ...e } = o; return JSON.stringify(Object.fromEntries(Object.entries(e).sort(([a], [b]) => (a < b ? -1 : 1)))); };
const recordar = (c) => { previo[c] = new Map(listaDe[c]().map((e) => [e.u, texto(e)])); };
function sellar(c) {
  const t = Date.now(), p = previo[c] || new Map(), n = new Map();
  for (const e of listaDe[c]()) { const x = texto(e); if (p.get(e.u) !== x || !e.m) e.m = Math.max(t, (quitados[e.u] || 0) + 1); delete quitados[e.u]; n.set(e.u, x); }
  for (const u of p.keys()) if (!n.has(u)) quitados[u] = t;
  previo[c] = n; escribir('quitados', quitados).catch(() => {}); programar();
}
function unir(a, b, q) { const r = new Map(); for (const e of [...a, ...b]) { const v = r.get(e.u); if (!v || (e.m || 0) > (v.m || 0)) r.set(e.u, e); } return [...r.values()].filter((e) => !(q[e.u] >= (e.m || 0))); }
const huella = () => JSON.stringify([LISTAS.map((c) => listaDe[c]().map((e) => [e.u, e.m || 0]).sort()), Object.entries(quitados).sort()]);
async function fs(ruta, op = {}) {
  const r = await fetch(FS + ruta, { cache: 'no-store', ...op, ...(op.body ? { method: 'POST', body: JSON.stringify(op.body) } : {}) }); if (r.ok) return r.json();
  throw Object.assign(new Error(r.status === 429 ? 'se ha llegado al límite gratuito de hoy; seguirá mañana' : r.status === 403 ? 'este dispositivo no tiene permiso' : 'el servicio respondió ' + r.status), { estado: r.status });
}
const escribirNube = (writes) => fs(':commit', { body: { writes } });
const sha256 = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((x) => hex[x]).join('');
async function bajarCambios(s, desde) {
  const cambios = []; let hasta, tras;
  do {
    const r = await fs(`/datos/${s}:runQuery`, { body: { structuredQuery: { from: [{ collectionId: 'x' }], where: { fieldFilter: { field: { fieldPath: 't' }, op: 'GREATER_THAN', value: { timestampValue: desde } } }, orderBy: [{ field: { fieldPath: 't' } }, { field: { fieldPath: '__name__' } }], limit: 300, ...(tras ? { startAt: { values: tras, before: false } } : {}) } } });
    const d = r.filter((x) => x.document).map((x) => x.document); hasta ||= r.find((x) => x.readTime).readTime;
    for (const { name, fields: f } of d) cambios.push({ u: name.split('/').pop(), c: f.c.stringValue, m: +f.m.integerValue, d: f.d.stringValue });
    const z = d.at(-1); tras = d.length === 300 && [{ timestampValue: z.fields.t.timestampValue }, { referenceValue: z.name }];
  } while (tras);
  return { cambios, hasta: new Date(new Date(hasta) - 10000).toISOString() }; // 10 s de margen por si otra escritura iba a medias
}
function pendientes() {
  const r = [], hay = new Set();
  for (const c of LISTAS) for (const e of listaDe[c]()) { hay.add(e.u); if (subido[e.u]?.[0] !== e.m) { const { k, i, ...x } = e; r.push({ u: e.u, c, m: e.m, d: JSON.stringify(x) }); } }
  for (const [u, m] of Object.entries(quitados)) if (!hay.has(u) && subido[u]?.[0] !== m) r.push({ u, c: subido[u]?.[1] || '', m, d: '' });
  return r;
}
async function subirCambios(p) {
  for (let n = 0; n < p.length;) {
    const lote = [], w = []; let peso = 0;
    while (n < p.length && lote.length < 200 && (!lote.length || peso + p[n].d.length < 2e6)) { peso += p[n].d.length; lote.push(p[n++]); }
    const t = [{ fieldPath: 't', setToServerValue: 'REQUEST_TIME' }];
    for (const x of lote) {
      const f = { m: { integerValue: String(x.m) }, d: { stringValue: x.d } };
      w.push({ update: { name: `${DOCS}/datos/${sinc.s}/x/${x.u}`, fields: { ...f, c: { stringValue: x.c } } }, updateTransforms: t });
      if (publico[x.c]) w.push({ update: { name: `${DOCS}/${x.c}/${x.u}`, fields: { m: f.m, d: { stringValue: x.d && JSON.stringify(publico[x.c](JSON.parse(x.d))) }, h: { stringValue: await sha256(sinc.s + x.u) } } }, updateTransforms: t });
    }
    await escribirNube(w); for (const x of lote) subido[x.u] = [x.m, x.c]; await escribir('subido', subido);
  }
}
const INICIO = '2000-01-01T00:00:00Z';
const programar = (ms = 4000) => { if (!sinc) return; clearTimeout(tSinc); tSinc = setTimeout(sincronizar, ms); };
async function sincronizar() {
  if (!sinc) return; if (enCurso) { otra = true; return; } if ($('#ficha').open) return programar(3000);
  enCurso = true; clearTimeout(tSinc); tSinc = 0; ponerEstado('Sincronizando…'); const yo = sinc;
  try {
    let grandes = 0;
    for (let n = 0; ; n++) {
      const { cambios, hasta } = await bajarCambios(yo.s, yo.desde);
      if (sinc !== yo) return; if ($('#ficha').open) { programar(3000); return; }
      const antes = huella(), d = Object.fromEntries(LISTAS.map((c) => [c, []]));
      for (const x of cambios) { subido[x.u] = [x.m, x.c]; if (x.d) d[x.c]?.push(JSON.parse(x.d)); else quitados[x.u] = Math.max(quitados[x.u] || 0, x.m); }
      d.precios = d.precios.map(juntarPrecios);
      for (const c of LISTAS) ponDe[c](c === 'ajustes' ? unir(d[c], listaDe[c](), quitados) : unir(listaDe[c](), d[c], quitados)); // a igual fecha, los ajustes de la nube mandan
      for (const c of LISTAS) for (const e of listaDe[c]()) delete quitados[e.u];
      if (huella() !== antes) { enlazar(); LISTAS.forEach(recordar); await Promise.all([...LISTAS.map((c) => escribir(c, c === 'col' ? limpio() : listaDe[c]())), escribir('aj', aj), escribir('vivos', vivos), escribir('quitados', quitados)]); pintarFuente(); pintarNavAvisos(); if (!/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) repintar(); }
      if (cambios.length) await escribir('subido', subido); yo.desde = hasta; if (sinc !== yo) return; await escribir('sinc', yo);
      const todo = pendientes(), p = todo.filter((x) => new Blob([x.d]).size < 9e5); grandes = todo.length - p.length; if (!p.length) break;
      try { await subirCambios(p); break; } catch (e) { if (e.estado !== 403 && e.estado !== 409 || n > 3) throw e; } // otro dispositivo acaba de cambiar lo mismo: se vuelve a leer y se une
    }
    await juntarAlbumes(); // después de unir, para no pisar el álbum que ya tenga otro dispositivo
    ponerEstado('Sincronizado a las ' + new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) + (grandes ? `. ${grandes} elementos ocupan demasiado y se quedan solo en este dispositivo.` : ''));
  } catch (e) { ponerEstado(navigator.onLine === false || e instanceof TypeError ? 'Sin conexión. Se sincronizará al recuperarla.' : 'No se ha podido sincronizar: ' + e.message); }
  finally { enCurso = false; if (otra) { otra = false; programar(1000); } }
}
function ponerEstado(t) { estadoS = t; const e = $('#esinc'); if (e) e.textContent = t; }
async function conectar(s) { sinc = { s, desde: INICIO, listas: LISTAS.join() }; subido = {}; await escribir('subido', subido); await escribir('sinc', sinc); vAjustes(); await sincronizar(); }
const alAzar = (n) => crypto.getRandomValues(new Uint8Array(n));
async function primerDispositivo() {
  const s = (await leer('clave-nueva')) || btoa(String.fromCharCode(...alAzar(32))).replaceAll('+', '-').replaceAll('/', '_').replace('=', ''); await escribir('clave-nueva', s); // si se corta la conexión a medias, se reintenta con la misma
  try { await escribirNube([{ update: { name: DOCS + '/meta/clave', fields: { s: { stringValue: s } } }, currentDocument: { exists: false } }]); }
  catch (e) { if (e.estado !== 403 && e.estado !== 409) throw e; await bajarCambios(s, new Date().toISOString()).catch(() => { throw new Error('ya hay otro dispositivo conectado. Pide un código en sus Ajustes y escríbelo aquí'); }); }
  await conectar(s);
}
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
async function nuevoCodigo() {
  let c = ''; while (c.length < 8) { const x = alAzar(1)[0]; if (x < 248) c += LETRAS[x % 31]; }
  await escribirNube([{ update: { name: `${DOCS}/codigos/${c}`, fields: { s: { stringValue: sinc.s }, hasta: { timestampValue: new Date(Date.now() + 6e5).toISOString() } } } }]);
  abrir(`<h1>Código nuevo</h1><p>Abre Álbum MTG en el otro dispositivo, entra en Ajustes y escribe este código:</p><p class="codigo" style="font-size:2rem;font-weight:700;letter-spacing:.12em;text-align:center">${c.slice(0, 4)}-${c.slice(4)}</p><p class="nota">Sirve una sola vez y caduca en 10 minutos. No se lo des a nadie.</p><div class="acc"><button class="p" data-a="cerrar">Hecho</button></div>`);
}
async function usarCodigo(t) {
  if (/^[\w-]{43}$/.test(t)) return conectar(t); // la clave completa, para recuperar la colección si se pierden todos los dispositivos
  const c = t.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length !== 8) throw new Error('el código tiene 8 letras y números');
  const d = await fs('/codigos/' + c).catch((e) => { throw e.estado === 403 || e.estado === 404 ? new Error('el código no es correcto o ha caducado') : e; });
  await escribirNube([{ delete: `${DOCS}/codigos/${c}` }]).catch(() => {}); await conectar(d.fields.s.stringValue);
}
const intentar = async (f) => { try { await f(); } catch (e) { avisar('No se ha podido conectar: ' + (e instanceof TypeError ? 'no hay conexión' : e.message) + '.'); } };
const bloqueSinc = () => !PROYECTO ? '<p>La sincronización todavía no está activada.</p>' : sinc ? `<p id="esinc">${esc(estadoS || 'Conectado')}</p><div class="acc"><button class="p" data-a="otro-dispositivo">Añadir otro dispositivo</button><button data-a="sincronizar">Sincronizar ahora</button><button data-a="desconectar">Desconectar este dispositivo</button></div>`
  : '<p>Ten lo mismo en todos tus dispositivos: colección, álbumes, mazos, fotos, precios y ajustes. Si ya tienes cartas en varios, se juntan todas.</p><h3>Si es el primero que conectas</h3><div class="acc"><button class="p" data-a="primer-dispositivo">Activar la sincronización</button></div><h3>Si ya tienes otro conectado</h3><p>En el otro dispositivo, abre Ajustes y pulsa «Añadir otro dispositivo». Escribe aquí el código que aparece.</p><form id="fs" class="filtros"><input name="clave" autocomplete="off" autocapitalize="characters" spellcheck="false" required placeholder="ABCD-EFGH" aria-label="Código del otro dispositivo" style="flex:1 1 200px"><button class="p">Conectar</button></form>';

/* ---------- Ajustes ---------- */
function vAjustes() {
  $('#vista').innerHTML = `<h1>Ajustes</h1><h2>Sincronización entre dispositivos</h2>${bloqueSinc()}<h2>Copia de seguridad</h2><p>${sinc ? 'Tu colección se guarda en este dispositivo y en tu cuenta de Firebase.' : 'Tu colección se guarda solo en este navegador.'} Descarga una copia de vez en cuando.</p><div class="acc"><button class="p" data-a="exportar">Descargar copia</button><button data-a="importar">Cargar copia</button><button data-a="csv">Descargar colección en CSV</button></div><input type="file" id="arch" accept=".json" hidden>
  <h2>Cambio de moneda</h2><label>1 € equivale a <input id="cambio" type="number" step="0.01" min="0.1" value="${aj.cambio}" style="width:110px"> dólares</label><p class="nota">Solo se usa con los precios que pones tú, cuando la página elegida trabaja en la otra moneda.</p>
  <h2>Catálogo</h2><p>${K.objetos.toLocaleString('es-ES')} cartas registradas (${K.nP.toLocaleString('es-ES')} impresiones en todos sus idiomas) con datos de Scryfall del ${new Date(K.creado).toLocaleDateString('es-ES')}. Los precios vienen de ${PR.fuentes.map((f) => esc(f.n)).join(', ')}, a través de Scryfall y MTGJSON.</p><p class="nota">Aplicación no oficial, amparada por la Política de contenido de fans de Wizards of the Coast. No está aprobada ni respaldada por Wizards. Parte del material es propiedad de Wizards of the Coast. © Wizards of the Coast LLC.</p>`;
}
function bajar(n, t, tipo) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: tipo })); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
const hoy = () => new Date().toLocaleDateString('sv');
async function importar(f) {
  try {
    const d = JSON.parse(await f.text()); if (d.app !== 'album-mtg' || !Array.isArray(d.col)) throw new Error('no es una copia de Álbum MTG');
    if (col.length && !(await preguntar('Cargar copia', `Se sustituirá lo que hay en este dispositivo (${col.length} entradas) por la copia (${d.col.length} entradas).`, null, 'Sustituir'))) return;
    col = d.col; albumes = d.albumes || []; mazos = d.mazos || []; peticiones = d.peticiones || []; aj = { ...aj, ...d.aj }; enlazar(); await guardarCol(); await guardar('albumes', 'mazos', 'peticiones', 'aj'); pintarFuente(); avisar('Copia cargada.'); ir();
  } catch (e) { avisar('No se ha podido cargar: ' + e.message); }
}
function preguntar(t, x, v, ok = 'Aceptar') { return new Promise((res) => { abrir(`<h1>${esc(t)}</h1>${x ? `<p>${esc(x)}</p>` : ''}<form id="fp">${v !== null ? `<input name="v" aria-label="${esc(t)}" value="${esc(v)}" required style="width:100%">` : ''}<div class="acc"><button class="p">${esc(ok)}</button><button type="button" data-a="cerrar">Cancelar</button></div></form>`); const d = $('#ficha'); let r = false; $('#fp').onsubmit = (e) => { e.preventDefault(); e.stopPropagation(); r = v !== null ? $('#fp').v.value.trim() : true; d.close(); }; d.addEventListener('close', () => res(r), { once: true }); }); }

/* ---------- Navegación y eventos ---------- */
const ruta = () => { const [a, ...b] = (location.hash.slice(1) || 'coleccion').split('-'); return [a, b.join('-')]; };
function ir() { const [r, u] = ruta(); if (r !== 'catalogo') paraMazo = ''; if (r !== 'escanear') pararCamara(); document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('on', a.hash === '#' + r)); obs?.disconnect(); ({ coleccion: vColeccion, catalogo: vCatalogo, escanear: vEscanear, albumes: vAlbumes, mazos: vMazos, faltan: vFaltan, avisos: vAvisos, ajustes: vAjustes }[r] || vColeccion)(u); }
const repintar = () => { if ($('#fpet')?.nombre.value || ruta()[0] === 'escanear') return; const y = scrollY; if (ruta()[0] === 'catalogo') pintarCat(); else ir(); scrollTo(0, y); };
const pintarFuente = () => { $('#fuente').innerHTML = ops(PR.fuentes.map((f) => [f.c, `${f.n} (${f.m === 'EUR' ? '€' : '$'})`]), fuente().c); };
let espera; const luego = (f) => { clearTimeout(espera); espera = setTimeout(f, 220); };

const ACC = {
  filtros: () => $('#ff').classList.toggle('ab'), cerrar: () => $('#ficha').close(), refrescar, manual, 'cambiar-version': cambiarVersion, limpiar: () => { ff = vacioF(); vCatalogo(); },
  'album-busqueda': async () => { const n = await preguntar('Guardar como álbum', 'El álbum tendrá un hueco por cada resultado de esta búsqueda y se actualizará con las cartas nuevas.', ff.q || 'Mi álbum'); if (!n) return; const a = { u: nuevoId(), n, tipo: 'busqueda', f: { ...ff } }; albumes.push(a); await guardar('albumes'); location.hash = 'albumes-' + a.u; },
  'a-destino': async () => { const v = $('#adest').value; if (!v) return avisar('Elige un álbum o un mazo.'); destino = v; const u = v.slice(1); if (v[0] === 'a') { const a = albumes.find((x) => x.u === u); if (a.ids.includes(idDe(kVer))) return avisar('Ya está en ese álbum.'); a.ids.push(idDe(kVer)); await guardar('albumes'); avisar('Añadida a ' + a.n); } else { const m = mazos.find((x) => x.u === u); const s = sumar(m, kVer, 1, v[0]); if (!s.p) return avisar(s.no + '.'); await guardar('mazos'); const q = P(impDeK(s.k)); avisar(`Añadida a ${m.n}${q.i !== impDeK(kVer) ? ` con la versión que tienes: ${q.s.n} nº ${q.num}` : ''}.`); } repintar(); },
  sincronizar, 'primer-dispositivo': () => intentar(primerDispositivo), 'otro-dispositivo': () => intentar(nuevoCodigo),
  desconectar: async () => { if (await preguntar('Desconectar este dispositivo', 'La colección se queda aquí, pero dejará de actualizarse con los demás.', null, 'Desconectar')) { sinc = null; clearTimeout(tSinc); await escribir('sinc', null); vAjustes(); } },
  'mas-otras': (b) => { const o = impDe[K.P.c[impDeK(kVer)]]; b.parentNode.innerHTML = o.map((x) => celda(K.P.o[x], { x: tengoI.get(x) ? '×' + tengoI.get(x) : 0, sub: `${esc(K.sets[K.P.s[x]].n)} ${esc(K.P.n[x])}` })).join(''); },
  'borrar-copia': async (b) => { const q = col.find((e) => e.u === b.dataset.u); if (await preguntar('Quitar de la colección', `${nombreE(q)}, ${extras(q)}`, null, 'Quitar')) { col = col.filter((e) => e !== q); await guardarCol(); repintar(); } },
  separar: async (b) => { const e = col.find((x) => x.u === b.dataset.u); if (e.n < 2) return; e.n--; const x = { ...e, u: nuevoId(), n: 1, aparte: true, t: Date.now() }; col.push(x); await guardarCol(); repintar(); editar(x.u); avisar('Copia separada. Marca aquí en qué se diferencia.'); },
  'albumes-ed': async () => { await crearAlbumesEd(sinAlbum()); ir(); },
  'ren-album': async () => { const a = albumAct(), n = await preguntar('Cambiar nombre', '', a.n); if (n) { a.n = n; await guardar('albumes'); ir(); } },
  'borrar-album': async () => { const a = albumAct(); if (await preguntar('Eliminar álbum', `Se eliminará «${a.n}». Tus cartas siguen en la colección.`, null, 'Eliminar')) { albumes = albumes.filter((x) => x !== a); await guardar('albumes'); location.hash = 'albumes'; } },
  'ren-mazo': async () => { const m = mazoAct(), n = await preguntar('Cambiar nombre', '', m.n); if (n) { m.n = n; await guardar('mazos'); ir(); } },
  'borrar-mazo': async () => { const m = mazoAct(); if (await preguntar('Eliminar mazo', `Se eliminará «${m.n}».`, null, 'Eliminar')) { mazos = mazos.filter((x) => x !== m); await guardar('mazos'); location.hash = 'mazos'; } },
  'buscar-mazo': () => { paraMazo = ruta()[1]; destino = 'm' + paraMazo; ff.tengo = ''; location.hash = 'catalogo'; avisar('Abre una carta y pulsa Añadir para meterla en el mazo.'); },
  'soltar-mazo': () => { paraMazo = ''; vCatalogo(); }, 'ver-baneadas': () => verBaneadas(mazoAct()),
  pegar: () => abrir('<h1>Pegar una lista</h1><p>Una carta por línea, por ejemplo «4 Lightning Bolt» o «1 Sol Ring (C21) 263». Se admiten los apartados Commander, Deck y Sideboard.</p><form id="fl"><textarea name="t" aria-label="Lista" required></textarea><div class="acc"><button class="p">Añadir al mazo</button></div></form>'),
  copiar: async () => { const t = listaTexto(mazoAct()); try { await navigator.clipboard.writeText(t); avisar('Lista copiada.'); } catch { abrir(`<h1>Lista del mazo</h1><textarea readonly>${esc(t)}</textarea>`); } },
  exportar: () => bajar(`album-mtg-${hoy()}.json`, JSON.stringify({ app: 'album-mtg', v: 1, fecha: new Date().toISOString(), col: limpio(), albumes, mazos, peticiones, aj }), 'application/json'),
  importar: () => $('#arch').click(),
  csv: () => { const q = (v) => { v = String(v ?? ''); if (/^[=+@\-\t]/.test(v)) v = "'" + v; return `"${v.replaceAll('"', '""')}"`; }; bajar(`coleccion-${hoy()}.csv`, '\ufeff' + [['Cantidad', 'Nombre', 'Edición', 'Número', 'Idioma', 'Acabado', 'Estado', 'Firmada', 'Firmante', 'Alterada', 'Prueba de artista', 'Error', 'Serie', 'Gradeo', 'Notas', `Precio ${fuente().n} (${fuente().m})`, 'Scryfall ID'], ...col.map((e) => [e.n, e.nombre, e.set, e.num, e.idi, ACABADO[e.fin], e.est, e.firma ? 'sí' : '', e.firmante, e.alter ? 'sí' : '', e.prueba ? 'sí' : '', e.error, e.serie, e.grad, e.notas, valor(e) / 100, e.id])].map((l) => l.map(q).join(',')).join('\r\n'), 'text/csv'); },
};
document.addEventListener('click', async (ev) => {
  if (ev.target === $('#ficha')) return $('#ficha').close();
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.a) return ACC[d.a](b); if (d.ver) return ficha(+d.ver); if (d.editar) return editar(d.editar); if (d.ir) return (location.hash = d.ir);
  if (d.pag) { pagA += +d.pag; return repintar(); }
  if (d.mq) { const [q, n] = d.mq.split(',').map(Number), m = mazoAct(), x = m.c[q]; if (n > 0) { const s = sumar(m, kDe(x.id), n, x.z); if (!s.p) return avisar(s.no + '.'); } else if ((x.n += n) < 1) m.c.splice(q, 1); await guardar('mazos'); repintar(); }
});
document.addEventListener('input', (ev) => { const t = ev.target; if (t.id === 'cq') { fc.q = t.value; luego(pintarCol); } else if (t.dataset.f && t.tagName === 'INPUT') { ff[t.dataset.f] = t.type === 'checkbox' ? (t.checked ? '1' : '') : t.value; luego(pintarCat); } });
document.addEventListener('change', async (ev) => {
  const t = ev.target;
  if (t.id === 'fuente') { aj.fuente = t.value; await guardar('aj'); const y = scrollY; ir(); scrollTo(0, y); }
  else if (t.dataset.f && t.tagName === 'SELECT') { ff[t.dataset.f] = t.value; pintarCat(); }
  else if ({ cset: 1, cfin: 1, cesp: 1, cord: 1, cmodo: 1 }[t.id]) { fc[t.id.slice(1)] = t.value; pintarCol(); }
  else if (t.id === 'amodo') { modoA = t.value; ir(); } else if (t.id === 'asec') { secA = t.value; pagA = 0; ir(); } else if (t.id === 'aver') { pagA = 0; soloF = t.value === 'faltan'; if (!soloF) { albumAct().hay = t.value === 'mias'; await guardar('albumes'); } ir(); } else if (t.id === 'aacab') { albumAct().acab = t.checked; await guardar('albumes'); ir(); }
  else if (t.id === 'mfor') { mazoAct().f = t.value; await guardar('mazos'); ir(); } else if (t.id === 'msolo' || t.id === 'mban') { mazoAct()[t.id.slice(1)] = t.id === 'mban' ? t.checked : !!t.value; await guardar('mazos'); repintar(); } else if (t.dataset.mz) { const m = mazoAct(), [x] = m.c.splice(+t.dataset.mz, 1), k = kDe(x.id); meter(m, k, x.n, t.value); await guardar('mazos'); repintar(); }
  else if (t.id === 'cambio') { aj.cambio = +t.value > 0 ? +t.value : 1.1; guardar('aj'); } else if (t.id === 'arch' && t.files[0]) { await importar(t.files[0]); t.value = ''; }
  else if (t.name === 'k' && t.form) { const s = t.form.fin, v = s.value; s.innerHTML = ops(acabados(+t.value).map((j) => [j, ACABADO[j]]), v); const im = $('.iz .im', $('#ficha')); if (im) im.innerHTML = foto(+t.value); }
});
document.addEventListener('submit', async (ev) => {
  const f = ev.target; ev.preventDefault();
  if (f.id === 'fa') { const e = await anadirCol(f); repintar(); ficha(e.k); avisar(`Añadida a tu colección y al álbum «${albumEd(e.set).n}».`); }
  else if (f.id === 'fe') { const e = col.find((y) => y.u === f.dataset.u); Object.assign(e, leerForm(f), f.k ? refDe(+f.k.value) : { nombre: f.nombre.value.trim() }); if (f.foto?.files[0]) e.foto = await reducir(f.foto.files[0]); await guardarCol(); $('#ficha').close(); repintar(); avisar('Cambios guardados.'); }
  else if (f.id === 'fm') { col.push({ u: nuevoId(), ...leerForm(f), nombre: f.nombre.value.trim(), foto: await reducir(f.foto.files[0]), t: Date.now() }); await guardarCol(); $('#ficha').close(); repintar(); }
  else if (f.id === 'fal') { const s = f.set.value, ya = s && !f.n.value.trim() && albumEd(s); if (ya) { ya.hay = false; soloF = false; secA = ''; await guardar('albumes'); return (location.hash = 'albumes-' + ya.u); } const n = f.n.value.trim() || (s ? K.sets[K.setDe.get(s)].n : 'Mi álbum'), a = { u: nuevoId(), n, tipo: s ? 'set' : 'libre', ...(s ? { set: s } : { ids: [] }) }; albumes.push(a); await guardar('albumes'); location.hash = 'albumes-' + a.u; }
  else if (f.id === 'fma') { const m = { u: nuevoId(), n: f.n.value.trim(), f: f.f.value, solo: !!f.solo.value, ban: f.ban.checked, c: [] }; mazos.push(m); await guardar('mazos'); location.hash = 'mazos-' + m.u; }
  else if (f.id === 'fs') { const c = f.clave.value.trim(); f.reset(); await intentar(() => usarCodigo(c)); }
  else if (f.id === 'fl') { const m = mazoAct(), { mal, fuera } = pegarLista(m, f.t.value), ul = (t, l) => (l.length ? `<h2>${t}</h2><ul>${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''); await guardar('mazos'); ir(); if (mal.length + fuera.length) abrir(`<h1>Algunas cartas no han entrado</h1><p>El resto se ha añadido al mazo.</p>${ul('No encontradas', mal)}${ul('No permitidas en este mazo', fuera)}`); else { $('#ficha').close(); avisar('Lista añadida.'); } }
});
addEventListener('hashchange', () => { if ($('#ficha').open) $('#ficha').close(); ir(); scrollTo(0, 0); });
(async () => {
  try {
    await cargar(); col = (await leer('col')) || []; albumes = (await leer('albumes')) || []; mazos = (await leer('mazos')) || []; peticiones = (await leer('peticiones')) || []; aj = { ...aj, ...(await leer('aj')) }; vivos = (await leer('vivos')) || {};
    ajustes = (await leer('ajustes')) || []; precios = (await leer('precios')) || []; anotarAj(); if (!precios.length) anotarVivos(); quitados = (await leer('quitados')) || {}; subido = (await leer('subido')) || {}; sinc = (await leer('sinc')) || null; if (!sinc?.s || !PROYECTO) sinc = null; /* las conexiones antiguas eran con GitHub */ else if (sinc.listas !== LISTAS.join()) Object.assign(sinc, { desde: INICIO, listas: LISTAS.join() }); /* lista nueva: se relee todo */ for (const c of LISTAS) for (const e of listaDe[c]()) e.m ||= e.t || 1; LISTAS.forEach(recordar);
    enlazar(); if (!sinc) await juntarAlbumes(); pintarFuente(); ir(); cargarAvisos(); sincronizar(); document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); else if (tSinc) sincronizar(); }); addEventListener('online', () => sincronizar()); setInterval(() => { if (!document.hidden) sincronizar(); }, 30000); if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
  } catch (e) { console.error(e); $('#vista').innerHTML = `<p class="vacio">No se ha podido abrir el catálogo: ${esc(e.message)}</p>`; }
})();

// Descarga el catálogo completo de Scryfall y los precios de MTGJSON y los
// compacta en web/datos/. Uso: node construir/catalogo.mjs [carpeta-de-descargas]
// Si en la carpeta ya hay all-cards.json, sets.json, precios.json(.gz), etc., no los vuelve a bajar.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import readline from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const DESC = path.resolve(process.argv[2] || 'descargas');
const SALIDA = path.resolve(process.argv[3] || 'web/datos');
fs.mkdirSync(DESC, { recursive: true });
fs.mkdirSync(SALIDA, { recursive: true });
const ANADIDAS = process.env.ANADIDAS || 'cartas/anadidas.json';
const CAB = { 'User-Agent': 'AlbumMTG/1.0', Accept: '*/*' };

async function bajar(url, nombre) {
  const destino = path.join(DESC, nombre);
  if (fs.existsSync(destino)) return destino;
  console.log('Descargando', url);
  const r = await fetch(url, { headers: CAB });
  if (!r.ok) throw new Error(`${url} respondió ${r.status}`);
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(destino + '.parcial'));
  fs.renameSync(destino + '.parcial', destino);
  return destino;
}
const leer = (f) => { const b = fs.readFileSync(f); return JSON.parse(b[0] === 0x1f ? zlib.gunzipSync(b) : b); };
function lineas(f) {
  const fd = fs.openSync(f, 'r'), m = Buffer.alloc(2); fs.readSync(fd, m, 0, 2, 0); fs.closeSync(fd);
  let s = fs.createReadStream(f);
  if (m[0] === 0x1f && m[1] === 0x8b) s = s.pipe(zlib.createGunzip());
  return readline.createInterface({ input: s, crlfDelay: Infinity });
}

export const FORMATOS = ['standard', 'pioneer', 'modern', 'legacy', 'vintage', 'commander', 'pauper', 'brawl', 'historic', 'premodern', 'oldschool', 'timeless'];
const FORMA = 3; // súbelo al cambiar los campos del catálogo, para que los dispositivos vuelvan a descargarlo
const LEGAL = 5, RESTR = 6, BAN = 7; // posiciones en cada carta: un bit por formato
const RAREZA = { common: 'c', uncommon: 'u', rare: 'r', mythic: 'm', special: 's', bonus: 'b' };
const interno = () => { const m = new Map(), l = []; return { l, id: (v) => { let i = m.get(v); if (i === undefined) { i = l.length; l.push(v); m.set(v, i); } return i; } }; };

const simbolo = (u) => (u || '').split('/').pop().split('.')[0]; // qué símbolo de edición lleva impreso

function etiquetas(c) {
  const t = [...(c.promo_types || []), ...(c.frame_effects || [])];
  if (c.full_art) t.push('fullart');
  if (c.textless) t.push('textless');
  if (c.oversized) t.push('oversized');
  if (c.variation) t.push('variation');
  if (c.border_color && c.border_color !== 'black') t.push('border_' + c.border_color);
  if (c.frame === '1993' || c.frame === '1997') t.push('oldframe');
  if (c.attraction_lights) t.push('luces_' + c.attraction_lights.join('-'));
  return [...new Set(t)].sort().join(' ');
}

// Dos impresiones se parecen si comparten carta, dibujo, marco y borde. La app agrupa por esta clave para explicar cómo distinguirlas.
function aspecto(c, clave) {
  const dibujo = c.illustration_id || c.card_faces?.[0]?.illustration_id;
  if (!dibujo || c.digital) return '';
  return [clave, dibujo, c.frame, c.border_color, !!c.full_art, !!c.textless, !!c.oversized, (c.frame_effects || []).filter((x) => x !== 'legendary').sort(), c.flavor_name || ''].join('|');
}
const dibujoDe = (x) => x.split('|')[1];

async function main() {
  const indice = leer(await bajar('https://api.scryfall.com/bulk-data', 'bulk.json'));
  const todo = indice.data.find((d) => d.type === 'all_cards');
  const setsJson = leer(await bajar('https://api.scryfall.com/sets', 'sets.json'));
  const fCartas = await bajar(todo.jsonl_download_uri || todo.download_uri, 'all-cards.json');

  const sets = setsJson.data.map((s) => ({ c: s.code, n: s.name, d: s.released_at || '', t: s.set_type, g: s.digital ? 1 : 0, p: s.parent_set_code || '', i: simbolo(s.icon_svg_uri) }))
    .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : a.c < b.c ? -1 : 1));
  const setIdx = new Map(sets.map((s, i) => [s.c, i]));

  const cartas = [], cartaIdx = new Map();
  const grupos = new Map();
  const artistas = interno(), etiq = interno(), nombres = interno();
  nombres.id('');
  const vistos = new Set();
  let objetos = 0;

  const incluir = (c) => {
    if (vistos.has(c.id)) throw new Error('Id repetido ' + c.id);
    vistos.add(c.id); objetos++;
    const caras = c.card_faces || [];
    const clave = c.oracle_id || caras[0]?.oracle_id || 'n:' + c.name;
    let ci = cartaIdx.get(clave);
    if (ci === undefined) {
      ci = cartas.length; cartaIdx.set(clave, ci);
      cartas.push([c.name, c.type_line || caras.map((x) => x.type_line).filter(Boolean).join(' // '), (c.color_identity || []).join(''), c.cmc ?? caras[0]?.cmc ?? 0, c.mana_cost ?? caras.map((x) => x.mana_cost).filter(Boolean).join(' // '), 0, 0, 0]);
    }
    // En Old School la legalidad depende de la impresión: la carta vale si vale alguna de ellas.
    const ca = cartas[ci];
    FORMATOS.forEach((f, i) => { const v = c.legalities?.[f], b = 1 << i; if (v === 'legal' || v === 'restricted') ca[LEGAL] |= b; if (v === 'restricted') ca[RESTR] |= b; if (v === 'banned') ca[BAN] |= b; });
    if (!setIdx.has(c.set)) { setIdx.set(c.set, sets.length); sets.push({ c: c.set, n: c.set_name, d: c.released_at, t: c.set_type, g: c.digital ? 1 : 0, p: '', i: c.set }); }
    const impreso = c.printed_name || caras.map((x) => x.printed_name).filter(Boolean).join(' // ');
    const fin = (c.finishes || []).reduce((m, f) => m | ({ nonfoil: 1, foil: 2, etched: 4 }[f] || 0), 0) || 1;
    const img = c.image_status === 'missing' || c.image_status === 'placeholder' ? 0 : !c.image_uris && caras[1]?.image_uris ? 2 : 1;
    const kg = c.set + '\u0000' + c.collector_number;
    let g = grupos.get(kg);
    if (!g) grupos.set(kg, (g = []));
    const pc = (v) => (v ? Math.round(v * 100) : 0), p = c.prices || {};
    g.push({
      id: c.id, l: c.lang, ci, s: setIdx.get(c.set), n: c.collector_number, r: RAREZA[c.rarity] || 'c',
      a: artistas.id(c.artist || caras.map((x) => x.artist).filter(Boolean).join(' & ')), f: fin, t: etiq.id(etiquetas(c)), d: c.released_at,
      x: aspecto(c, clave), g: c.digital ? 1 : 0, img, pn: nombres.id(impreso && impreso !== c.name ? impreso : ''),
      cm: [pc(p.eur), pc(p.eur_foil), pc(p.eur_etched)], tcg: [pc(p.usd), pc(p.usd_foil), pc(p.usd_etched)],
    });
    if (objetos % 100000 === 0) console.log(objetos, 'cartas leídas');
  };
  for await (let l of lineas(fCartas)) {
    l = l.trim();
    if (l[0] !== '{') continue;
    if (l.endsWith(',')) l = l.slice(0, -1);
    incluir(JSON.parse(l));
  }
  // Cartas añadidas a mano, con los mismos campos que Scryfall. Si Scryfall ya trae esa edición, número e idioma, manda la suya.
  const textoAnadidas = fs.readFileSync(ANADIDAS, 'utf8');
  for (const c of JSON.parse(textoAnadidas)) {
    for (const q of ['id', 'name', 'lang', 'set', 'set_name', 'collector_number', 'released_at', 'type_line', 'fuente']) if (!c[q]) throw new Error(`A una carta añadida le falta ${q}: ${JSON.stringify(c)}`);
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(c.id)) throw new Error('Identificador no válido: ' + c.id);
    if (grupos.get(c.set + '\u0000' + c.collector_number)?.some((x) => x.l === c.lang)) { console.log('Scryfall ya incluye', c.name, c.set, c.collector_number); continue; }
    incluir({ ...c, image_status: 'missing' });
  }

  const num = (s) => parseInt(s.replace(/^\D+/, ''), 10) || 0;
  const lista = [...grupos.values()].map((g) => { g.sort((a, b) => (b.l === 'en') - (a.l === 'en') || (a.l < b.l ? -1 : 1)); return g; })
    .sort((A, B) => A[0].s - B[0].s || num(A[0].n) - num(B[0].n) || (A[0].n < B[0].n ? -1 : 1));

  // Las cartas de The List repiten otra impresión: comparten siempre grupo con la original.
  for (const g of lista) {
    if (sets[g[0].s].c !== 'plst') continue;
    const [, s, n] = g[0].n.match(/^([^-]+)-(.+)$/) || [], o = s && grupos.get(s.toLowerCase() + '\u0000' + n);
    if (o?.[0].x && g[0].x && dibujoDe(o[0].x) === dibujoDe(g[0].x)) g[0].x = o[0].x;
  }
  const veces = new Map(); for (const [b] of lista) if (b.x) veces.set(b.x, (veces.get(b.x) || 0) + 1);
  const parecidas = interno(); parecidas.id('');

  const P = { c: [], s: [], n: [], r: '', a: [], t: [], d: [], g: '', o: [], v: [] };
  const L = { l: [], f: '', i: '', n: [] };
  const idiomas = interno(), fechas = interno();
  const ids = Buffer.alloc(objetos * 16);
  const deId = new Map();
  const precio = {}; // fuente -> [normal[], foil[], etched[]]
  const nuevo = () => [0, 1, 2].map(() => new Array(lista.length).fill(0));
  precio.cardmarket = nuevo(); precio.tcgplayer = nuevo();
  let k = 0;
  lista.forEach((g, i) => {
    const b = g[0];
    P.c.push(b.ci); P.s.push(b.s); P.n.push(b.n); P.r += b.r; P.a.push(b.a); P.t.push(b.t); P.d.push(fechas.id(b.d)); P.g += b.g; P.o.push(k); P.v.push(parecidas.id(veces.get(b.x) > 1 ? b.x : ''));
    for (const x of g) {
      ids.write(x.id.replaceAll('-', ''), k * 16, 'hex'); deId.set(x.id, i);
      L.l.push(idiomas.id(x.l)); L.f += x.f; L.i += x.img; L.n.push(x.pn); k++;
      for (let j = 0; j < 3; j++) { precio.cardmarket[j][i] ||= x.cm[j]; precio.tcgplayer[j][i] ||= x.tcg[j]; }
    }
  });
  if (k !== objetos || vistos.size !== objetos) throw new Error(`Faltan cartas: ${k} de ${objetos}`);

  const FUENTES = { cardmarket: ['Cardmarket', 'EUR'], tcgplayer: ['TCGplayer', 'USD'], cardkingdom: ['Card Kingdom', 'USD'], manapool: ['Mana Pool', 'USD'], cardsphere: ['Cardsphere', 'USD'] };
  let fechaMj = '';
  try {
    const mj = leer(await bajar('https://mtgjson.com/api/v5/AllPricesToday.json.gz', 'precios.json.gz'));
    fechaMj = mj.meta?.date || '';
    const uuid = new Map();
    for (const f of ['cardIdentifiers', 'tokenIdentifiers']) {
      let cab;
      for await (const l of lineas(await bajar(`https://mtgjson.com/api/v5/csv/${f}.csv`, f + '.csv'))) {
        const v = [...l.matchAll(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)].map((m) => m[1].replace(/^"|"$/g, ''));
        if (!cab) { cab = { u: v.indexOf('uuid'), s: v.indexOf('scryfallId') }; if (cab.u < 0 || cab.s < 0) throw new Error('Columnas cambiadas en ' + f); continue; }
        const i = deId.get(v[cab.s]); if (i !== undefined) uuid.set(v[cab.u], i);
      }
    }
    for (const [u, d] of Object.entries(mj.data)) {
      const i = uuid.get(u); if (i === undefined || !d.paper) continue;
      for (const [f, q] of Object.entries(d.paper)) {
        if (!FUENTES[f] || !q.retail) continue;
        const t = (precio[f] ||= nuevo());
        ['normal', 'foil', 'etched'].forEach((n, j) => { const v = q.retail[n] && Object.values(q.retail[n]).at(-1); if (v) t[j][i] ||= Math.round(v * 100); });
      }
    }
  } catch (e) { if (process.env.ESTRICTO) throw e; console.warn('AVISO: sin precios de MTGJSON:', e.message); }

  // Si Scryfall cambiara la forma de dar las legalidades, mejor no publicar que dar por buenas todas las cartas.
  const baneadas = FORMATOS.map((_, i) => cartas.filter((c) => c[BAN] & (1 << i)).length);
  if (process.env.ESTRICTO) for (const f of ['modern', 'legacy', 'commander']) if (!baneadas[FORMATOS.indexOf(f)]) throw new Error('Sin cartas baneadas en ' + f);
  const catalogo = { v: 1, creado: todo.updated_at, objetos, formatos: FORMATOS, sets, cartas, artistas: artistas.l, etiq: etiq.l, nombres: nombres.l, idiomas: idiomas.l, fechas: fechas.l, P, L };
  const precios = { creado: todo.updated_at, fechaMj, fuentes: Object.keys(precio).map((c) => ({ c, n: FUENTES[c][0], m: FUENTES[c][1] })), p: precio };
  const gz = (n, d) => { const b = zlib.gzipSync(d, { level: 9 }); fs.writeFileSync(path.join(SALIDA, n), b); return b.length; };
  const tam = [gz('catalogo.json.gz', JSON.stringify(catalogo)), gz('precios.json.gz', JSON.stringify(precios)), gz('ids.bin.gz', ids)];
  fs.writeFileSync(path.join(SALIDA, 'version.json'), JSON.stringify({ v: `${todo.updated_at}_${fechaMj}_${FORMA}_${crypto.createHash('sha1').update(textoAnadidas).digest('hex').slice(0, 8)}` }));
  console.log(JSON.stringify({ objetos, impresiones: lista.length, cartas: cartas.length, ediciones: sets.length, idiomas: idiomas.l, bytes: tam, baneadas: Object.fromEntries(FORMATOS.map((f, i) => [f, baneadas[i]])),
    conPrecio: Object.fromEntries(Object.entries(precio).map(([f, t]) => [f, t[0].filter((_, i) => t[0][i] || t[1][i] || t[2][i]).length])) }, null, 1));
}
main().catch((e) => { console.error(e); process.exit(1); });

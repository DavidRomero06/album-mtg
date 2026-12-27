// Genera descargas ficticias con la forma de Scryfall y MTGJSON para las pruebas.
import fs from 'node:fs'; import crypto from 'node:crypto';
const d = process.argv[2]; fs.mkdirSync(d, { recursive: true });
const id = (s) => { const h = crypto.createHash('md5').update(s).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; };
const leg = { commander: 'legal', legacy: 'legal', vintage: 'restricted', modern: 'not_legal' }, o = [];
const c = (name, set, num, x = {}) => { const { langs = { en: null }, ...r } = x; for (const [l, pn] of Object.entries(langs)) o.push({ id: id(set + num + l), oracle_id: id(name), name, lang: l, printed_name: pn || undefined, set, set_name: set, collector_number: num, released_at: '2020-01-01', type_line: 'Instant', cmc: 1, mana_cost: '{R}', color_identity: ['R'], legalities: leg, rarity: 'common', artist: 'Artista Uno', finishes: ['nonfoil', 'foil'], image_status: 'highres_scan', image_uris: {}, border_color: 'black', frame: '2015', prices: l === 'en' ? { eur: '1.50', eur_foil: '4.00', usd: '2.00' } : {}, ...r }); };
c('Rayo de Prueba', 'aaa', '1', { langs: { en: null, es: 'Relámpago ficticio', ja: '試験' } });
c('Rayo de Prueba', 'bbb', '10★', { finishes: ['etched'], promo_types: ['serialized'], frame_effects: ['showcase'], prices: { eur_etched: '99.95' } });
c('Rayo de Prueba', 'bbb', '2a', { langs: { ja: '試験' }, prices: {} });
c('Cara // Cruz', 'aaa', '2', { image_uris: undefined, mana_cost: undefined, type_line: 'Creature // Land', cmc: 3, card_faces: [{ name: 'Cara', mana_cost: '{2}{G}', image_uris: {} }, { name: 'Cruz', mana_cost: '', image_uris: {} }] });
c('Reversible', 'bbb', '3', { oracle_id: undefined, type_line: undefined, cmc: undefined, card_faces: [{ oracle_id: id('Reversible'), type_line: 'Artifact', cmc: 2, image_uris: {} }, { oracle_id: id('Reversible'), type_line: 'Artifact', cmc: 2, image_uris: {} }], image_uris: undefined });
c('Solo Digital', 'ddd', '1', { digital: true });
const gemela = { illustration_id: 'dibujo-gemela', langs: { en: null, es: 'Vigía de Prueba' } };
c('Vigía Gemela', 'aaa', '72', gemela); c('Vigía Gemela', 'plst', 'AAA-72', { ...gemela, langs: { en: null }, finishes: ['nonfoil'] }); c('Vigía Gemela', 'bbb', '40', { ...gemela, langs: { en: null } });
c('Prohibida', 'bbb', '4', { legalities: { ...leg, commander: 'banned', vintage: 'banned' } });
for (let i = 3; i <= 30; i++) c('Carta ' + i, 'aaa', String(i));
c('Carta 7', 'taaa', '1'); c('Carta 8', 'aac', '1'); c('Carta 9', 'taac', '1'); c('Carta 10', 'yaaa', '1', { digital: true }); // subediciones de aaa
const w = (n, v) => fs.writeFileSync(`${d}/${n}`, v);
w('all-cards.json', '[\n' + o.map((x) => JSON.stringify(x)).join(',\n') + '\n]');
w('bulk.json', JSON.stringify({ data: [{ type: 'all_cards', updated_at: '2026-12-26T10:00:00Z', download_uri: 'x' }] }));
w('sets.json', JSON.stringify({ data: ['aaa', 'bbb', 'ddd', 'plst'].map((s, i) => ({ code: s, icon_svg_uri: `https://x/sets/${s === 'plst' ? 'planeswalker' : s}.svg?1`, name: 'Edición ' + s, released_at: `202${i}-01-01`, set_type: 'expansion', digital: s === 'ddd' })).concat([['taaa', 'token', 'aaa'], ['aac', 'commander', 'aaa'], ['taac', 'token', 'aac'], ['yaaa', 'alchemy', 'aaa']].map(([code, set_type, parent_set_code]) => ({ code, set_type, parent_set_code, name: 'Edición ' + code, released_at: '2020-01-01', digital: code === 'yaaa' }))) }));
w('cardIdentifiers.csv', `cardKingdomId,scryfallId,uuid\n1,${id('aaa1en')},u1\n"2,3",${id('bbb10★en')},u2\n`); w('tokenIdentifiers.csv', 'scryfallId,uuid\n');
w('precios.json.gz', JSON.stringify({ meta: { date: '2026-12-26' }, data: { u1: { paper: { cardkingdom: { retail: { normal: { '2026-12-26': 3.49 } } } } }, u2: { paper: { cardkingdom: { retail: { etched: { '2026-12-26': 120 } } } } } } }));

// Compara el catálogo generado con el recuento oficial por edición y con los identificadores de MTGJSON.
import fs from 'node:fs'; import zlib from 'node:zlib';
const D = process.argv[2] || 'descargas', S = process.argv[3] || 'web/datos';
const K = JSON.parse(zlib.gunzipSync(fs.readFileSync(S + '/catalogo.json.gz'))), ids = zlib.gunzipSync(fs.readFileSync(S + '/ids.bin.gz'));
const propias = new Set(JSON.parse(fs.readFileSync(process.env.ANADIDAS || 'cartas/anadidas.json')).map((c) => c.id.replaceAll('-', ''))); // las añadidas a mano no cuentan en el recuento oficial
const n = {}; K.P.s.forEach((s, i) => propias.has(ids.toString('hex', K.P.o[i] * 16, K.P.o[i] * 16 + 16)) || (n[K.sets[s].c] = (n[K.sets[s].c] || 0) + 1));
const sets = JSON.parse(fs.readFileSync(D + '/sets.json')).data, mal = sets.filter((s) => s.card_count !== (n[s.code] || 0)).map((s) => [s.code, s.card_count, n[s.code] || 0]);
const nuestro = new Set(); for (let i = 0; i < ids.length; i += 16) nuestro.add(ids.toString('hex', i, i + 16));
const mj = new Set(); for (const f of ['cardIdentifiers', 'tokenIdentifiers']) { const l = fs.readFileSync(`${D}/${f}.csv`, 'utf8').split(/\r?\n/), c = l[0].split(',').indexOf('scryfallId'); for (const x of l.slice(1)) { const v = [...x.matchAll(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)][c]?.[1].replaceAll('"', '').replaceAll('-', ''); if (v?.length === 32) mj.add(v); } }
const faltan = [...mj].filter((x) => !nuestro.has(x));
if (mal.length || nuestro.size !== K.objetos) process.exitCode = 1;
console.log(JSON.stringify({ suma_oficial: sets.reduce((a, s) => a + s.card_count, 0), impresiones: K.P.c.length, ediciones_distintas: mal.length, ejemplos: mal.slice(0, 15), ids_mtgjson: mj.size, ids_mtgjson_ausentes: faltan.length, ej: faltan.slice(0, 5), ids_unicos: nuestro.size, sin_imagen: [...K.L.i].filter((x) => x === '0').length, etiquetas: [...new Set(K.etiq.flatMap((e) => e.split(' ')))].length }, null, 1));

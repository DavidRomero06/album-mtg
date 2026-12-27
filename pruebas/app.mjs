// Recorrido completo por la app con datos ficticios. Uso: node pruebas/app.mjs archivo.html [carpeta-capturas]
import { createRequire } from 'node:module'; import assert from 'node:assert/strict'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const cap = process.argv[3], nav = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] });
const p = await (await nav.newContext({ viewport: { width: 1200, height: 850 }, acceptDownloads: true })).newPage(); const errores = []; p.setDefaultTimeout(5000);
p.on('pageerror', (e) => errores.push(e.message)); await p.route(/scryfall/, (r) => r.abort());
const h = (x) => p.evaluate((x) => { location.hash = x; }, x).then(() => p.waitForTimeout(150)), tot = () => p.textContent('#tot');
const eq = (a, b) => assert.equal(a.replace(/\s/g, ' '), b);
await p.goto('file://' + path.resolve(process.argv[2])); await p.waitForSelector('#tot'); eq(await tot(), '0,00 €');
// catálogo: nombre español, una por carta, digital oculta
await h('catalogo'); assert.match(await p.textContent('#cuenta'), /^33 cartas/);
await p.fill('#q', 'relampago'); await p.waitForTimeout(400); assert.equal(await p.locator('#res .c').count(), 1);
await p.click('#res .c'); assert.equal(await p.locator('#otras .c').count(), 3); await p.click('#otras .c:has-text("Edición aaa")');
// 3 iguales se suman; la firmada va aparte
const add = async (o) => { for (const [k, v] of Object.entries(o)) typeof v === 'boolean' ? await p.check(`#fa [name=${k}]`) : /^(k|fin|est)$/.test(k) ? await p.selectOption(`#fa [name=${k}]`, v) : await p.fill(`#fa [name=${k}]`, v); await p.click('#fa button.p'); await p.waitForTimeout(150); };
assert.equal(await p.inputValue('#fa [name=est]'), 'EX'); assert.equal(await p.inputValue('#fa [readonly]'), '1'); assert.equal(await p.locator('#fa [name=serie]').count(), 0);
await add({ n: '2' }); await add({}); await add({ firma: true, firmante: 'Artista Uno', manual: '20' }); await add({ fin: '1', k: { label: 'Español' } });
await p.click('[data-a=cerrar]'); await h('coleccion'); assert.equal(await p.locator('#res .c').count(), 3); eq(await tot(), '28,50 €');
if (cap) await p.screenshot({ path: cap + '/coleccion.png' });
// versiones casi iguales: explica la marca y deja corregir la versión de una copia
await h('catalogo'); await p.fill('#q', 'vigia'); await p.waitForTimeout(400); await p.click('#res .c'); await p.click('#otras .c:has-text("aaa 72")');
assert.equal(await p.locator('.versiones').first().locator('.ver').count(), 2); assert.match(await p.textContent('.ver:has-text("AAA-72")'), /símbolo de Planeswalker en la esquina/); assert.match(await p.textContent('.ver.esta'), /No tiene ningún símbolo de Planeswalker/); assert.equal(await p.locator('#ficha details .ver').count(), 2);
await p.selectOption('#fa [name=fin]', '1'); await p.click('#fa button.p'); await p.waitForTimeout(150); await p.click('[data-a=cerrar]'); await h('coleccion'); await p.click('#res .c:has-text("Vigía")');
await p.click('.ver:has-text("AAA-72") button'); await p.waitForTimeout(200); assert.match(await p.textContent('#ficha .dos p'), /plst nº AAA-72|Edición plst/); assert.equal(await p.inputValue('#fe [name=fin]'), '0');
await p.click('[data-a=borrar-copia]'); await p.click('#fp button.p'); await p.waitForTimeout(200); eq(await tot(), '28,50 €');
// separar una copia de las tres
await p.click('#res .c:has-text("×3")'); await p.click('[data-a=separar]'); await p.check('#fe [name=alter]'); await p.click('#fe button.p'); await p.waitForTimeout(150);
assert.equal(await p.locator('#res .c').count(), 4); eq(await tot(), '28,50 €');
await p.selectOption('#fuente', 'cardkingdom'); await p.waitForTimeout(150); eq(await tot(), '32,47 US$'); // 3×3,49 + 20€×1,1 ; foil sin precio
await p.selectOption('#fuente', 'cardmarket');
// álbum de edición creado solo: por número y, dentro, básica, una modificación, dos o más
await h('albumes'); assert.equal(await p.locator('.lista a').count(), 2); await p.click('.lista a:has-text("Edición aaa")'); await p.waitForTimeout(150); assert.equal(await p.inputValue('#amodo'), 'hoja');
const subs = () => p.locator('#res .c .s').allTextContents(), previas = await subs(); assert.equal(previas.length, 4); assert.match(previas[0], /^1 · Normal · Excellent$|^1 · Normal · EX$/); if (cap) await p.screenshot({ path: cap + '/album-edicion.png' });
await p.evaluate(async () => { const i = impSet[K.setDe.get('aaa')], mk = (q, x) => col.push({ u: nuevoId(), n: 1, fin: 0, est: 'EX', ...x, ...refDe(K.P.o[i[q]]) }); mk(9, {}); mk(1, { fin: 1, firma: true }); mk(1, { firma: true }); mk(1, { fin: 1 }); mk(1, {}); await guardarCol(); ir(); });
assert.deepEqual((await subs()).slice(4), ['2 · Normal · EX', '2 · Normal · EX · Firmada', '2 · Foil · EX', '2 · Foil · EX · Firmada', '10 · Normal · EX']);
await p.selectOption('#aver', 'todas'); await p.selectOption('#amodo', 'todo'); await p.waitForTimeout(150); assert.equal(await p.locator('#res .c').count(), 40); assert.equal(await p.locator('#res.luz .c, .luz .c:not(.falta)').count(), 9); assert.deepEqual((await subs()).slice(4, 10).map((x) => parseInt(x)), [2, 2, 2, 2, 3, 4]); if (cap) await p.screenshot({ path: cap + '/album-todas.png' });
await p.selectOption('#aver', 'faltan'); await p.waitForTimeout(150); assert.equal(await p.locator('#res .falta').count(), 31); assert.equal(await p.locator('#res .c').count(), 31); await p.selectOption('#aver', 'mias'); await p.waitForTimeout(150); assert.equal(await p.locator('#res .c').count(), 9); await p.selectOption('#amodo', 'hoja');
await p.evaluate(async () => { col.splice(-5); await guardarCol(); });
// un solo álbum por edición: principal, Commander y fichas al final; los álbumes antiguos de subediciones se unen
await p.evaluate(async () => { for (const c of ['taaa', 'taac']) col.push({ u: 'q' + c, n: 1, fin: 0, est: 'EX', ...refDe(K.P.o[impSet[K.setDe.get(c)][0]]) }); await guardarCol(); albumes.push({ u: 'ed-taaa', n: 'Edición taaa', tipo: 'set', set: 'taaa', hay: true }, { u: 'ed-taac', n: 'Mis fichas', tipo: 'set', set: 'taac', hay: true }); await guardar('albumes'); await crearAlbumesEd(['taac']); await juntarAlbumes(); ir(); });
assert.deepEqual(await p.evaluate(() => albumes.map((a) => a.u).filter((u) => /aa/.test(u))), ['ed-aaa', 'ed-taac']); await p.evaluate(async () => { albumes = albumes.filter((a) => a.u !== 'ed-taac'); await guardar('albumes'); });
const tit = () => p.locator('#res .sec').allTextContents(); await p.selectOption('#amodo', 'todo'); await p.waitForTimeout(150); assert.deepEqual(await tit(), ['Colección principal 1 de 31', 'Edición taaa 1 de 1', 'Edición taac 1 de 1']); assert.match(await p.textContent('.nota'), /1 de 31 cartas de la colección principal y 2 de otras secciones/);
await p.selectOption('#aver', 'todas'); await p.waitForTimeout(150); assert.deepEqual((await tit()).map((x) => x.split(' ')[1]), ['principal', 'aac', 'taaa', 'taac']); await p.selectOption('#amodo', 'hoja'); await p.selectOption('#asec', 'taaa'); await p.waitForTimeout(150); assert.equal(await p.locator('#res .c').count(), 1); assert.match(await p.textContent('#res'), /Hoja 1 de 1/); await p.selectOption('#aver', 'mias');
await p.evaluate(async () => { col.splice(-2); await guardarCol(); });
// si se borra, se vuelve a crear al añadir otra carta de la edición; el botón crea los que falten
await h('albumes'); await p.click('.lista a:has-text("Edición aaa")'); await p.waitForTimeout(150); await p.click('[data-a=borrar-album]'); await p.click('#fp button.p'); await p.waitForTimeout(200); assert.equal(await p.locator('.lista a').count(), 1); await p.click('[data-a=albumes-ed]'); await p.waitForTimeout(150); assert.equal(await p.locator('.lista a').count(), 2);
await h('albumes'); await p.selectOption('#fal select', 'aaa'); await p.click('#fal button'); await p.waitForTimeout(200); assert.match(await p.textContent('.nota'), /1 de 31/); assert.equal(await p.locator('.pag .c').count(), 9);
await p.click('[data-pag="1"]'); assert.match(await p.textContent('#res'), /Hoja 2 de 7/); if (cap) await p.screenshot({ path: cap + '/album.png' });
await h('albumes'); await p.fill('#fal input', 'Favoritas'); await p.click('#fal button'); await p.waitForTimeout(150);
await h('catalogo'); await p.click('#res .c'); await p.selectOption('#adest', { label: 'Álbum: Favoritas' }); await p.click('[data-a=a-destino]'); await p.waitForTimeout(150); await p.click('[data-a=cerrar]');
// mazos
await h('mazos'); await p.fill('#fma input', 'Rojo'); await p.selectOption('#fma select', 'vintage'); await p.click('#fma button'); await p.waitForTimeout(150);
await p.click('[data-a=pegar]'); await p.fill('#fl textarea', 'Deck\n4 Rayo de Prueba (AAA) 1\n2 Cara\n1 No Existe\nSideboard\n1 Reversible'); await p.click('#fl button'); await p.waitForTimeout(200);
assert.match(await p.textContent('#ficha'), /No Existe/); await p.click('[data-a=cerrar]'); const m = await p.textContent('#vista'); assert.match(m, /6 \+ 1/); assert.match(m, /máximo de 1/); if (cap) await p.screenshot({ path: cap + '/mazo.png' });
// baneadas: no entran salvo que el mazo las permita
const pega = async (t) => { await p.click('[data-a=pegar]'); await p.fill('#fl textarea', t); await p.click('#fl button'); await p.waitForTimeout(200); const d = await p.evaluate(() => $('#ficha').open ? $('#ficha').textContent : ''); if (d) await p.click('[data-a=cerrar]'); return d; };
const vista = () => p.textContent('#vista'), crear = async (n, f, solo, ban) => { await h('mazos'); await p.fill('#fma input[name=n]', n); await p.selectOption('#fma [name=f]', f); await p.selectOption('#fma [name=solo]', solo); if (ban) await p.check('#fma [name=ban]'); await p.click('#fma button'); await p.waitForTimeout(150); };
assert.match(await pega('1 Prohibida'), /Prohibida está baneada en Vintage/); await p.check('#mban'); await p.waitForTimeout(150); assert.equal(await pega('1 Prohibida'), ''); assert.match(await vista(), /Este mazo las permite/); assert.equal(await p.locator('td .tag.ban').count(), 1);
await p.uncheck('#mban'); await p.waitForTimeout(150); assert.match(await vista(), /Quítalas o marca/); await p.click('tr:has-text("Prohibida") [aria-label="Añadir una"]'); await p.waitForTimeout(150); assert.match(await p.textContent('#aviso'), /baneada en Vintage/);
await p.selectOption('#mfor', ''); await p.waitForTimeout(150); assert.equal(await p.isDisabled('#mban'), true); assert.equal(await p.locator('td .tag.ban').count(), 0);
await crear('Libre', 'commander', '', false); await p.click('[data-a=buscar-mazo]'); await p.waitForTimeout(200); assert.match(await vista(), /Añadiendo a Libre/); await p.fill('#q', ''); await p.waitForTimeout(400); assert.match(await p.textContent('#cuenta'), /^32 cartas/); await p.click('[data-a=soltar-mazo]'); assert.match(await p.textContent('#cuenta'), /^33 cartas/);
// solo mi colección: tengo 5 Rayo de Prueba, todas de aaa
await crear('Mío', 'legacy', '1', true); assert.match(await pega('9 Rayo de Prueba (BBB) 2a\n1 Carta 7'), /4 Rayo de Prueba: Solo tienes 5.*1 Carta 7: Carta 7 no está en tu colección/s); assert.match(await vista(), /La tienes/); assert.match(await p.evaluate(() => listaTexto(mazoAct())), /^Deck\n(\d Rayo de Prueba \(AAA\) 1\n?)+$/);
await p.click('[aria-label="Quitar una"]'); await p.waitForTimeout(150); if (cap) await p.screenshot({ path: cap + '/mazo-solo.png' }); await p.click('[data-a=buscar-mazo]'); await p.waitForTimeout(200); assert.match(await p.textContent('#cuenta'), /^1 cartas?/); if (cap) await p.screenshot({ path: cap + '/catalogo-mazo.png' });
await p.click('#res .c'); await p.click('#otras .c:has-text("Edición bbb")'); await p.click('[data-a=a-destino]'); await p.waitForTimeout(150); assert.match(await p.textContent('#aviso'), /con la versión que tienes: Edición aaa/); await p.click('[data-a=a-destino]'); await p.waitForTimeout(150); assert.match(await p.textContent('#aviso'), /Solo tienes 5/); await p.click('[data-a=cerrar]');
await p.click('.barra [data-ir]'); await p.waitForTimeout(150); await h('catalogo'); assert.match(await p.textContent('#cuenta'), /^33 cartas/);
// fuera de catálogo, persistencia y copia de seguridad
await h('coleccion'); await p.click('[data-a=manual]'); await p.fill('#fm [name=nombre]', '<b>Rara</b>'); await p.fill('#fm [name=manual]', '5'); await p.click('#fm button.p'); await p.waitForTimeout(200); eq(await tot(), '33,50 €');
await p.reload(); await p.waitForSelector('#tot'); eq(await tot(), '33,50 €'); await h('ajustes'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-a=exportar]')]); const f = await dl.path();
const q = await (await nav.newContext({ viewport: { width: 390, height: 844 } })).newPage(); q.on('pageerror', (e) => errores.push(e.message)); await q.route(/scryfall/, (r) => r.abort());
await q.goto('file://' + path.resolve(process.argv[2]) + '#ajustes'); await q.waitForSelector('#arch', { state: 'attached' }); await q.setInputFiles('#arch', f); await q.waitForTimeout(500); await q.click('a[href="#coleccion"]'); await q.waitForSelector('#tot'); eq(await q.textContent('#tot'), '33,50 €');
for (const r of ['coleccion', 'catalogo', 'albumes', 'mazos', 'ajustes']) { await q.evaluate((r) => { location.hash = r; }, r); await q.waitForTimeout(150); assert.equal(await q.evaluate(() => document.documentElement.scrollWidth), 390, r); if (cap) await q.screenshot({ path: `${cap}/movil-${r}.png` }); }
await q.evaluate(() => { location.hash = 'catalogo'; }); await q.waitForTimeout(200); await q.click('#res .c'); await q.waitForTimeout(200); if (cap) await q.screenshot({ path: cap + '/movil-ficha.png' });
assert.deepEqual(errores, []); console.log('Todo correcto'); await nav.close();

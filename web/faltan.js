'use strict';
/* ---------- Cartas que faltan en el catálogo y avisos ---------- */
// Cada petición se guarda en `peticiones` y se sincroniza como el resto. Las respuestas de la revisión llegan en avisos.json,
// que es público: solo lleva el identificador de la petición, el resultado y la carta del catálogo.
let respuestas = [];
const MOTIVO = {
  anadida: ['Añadida al catálogo', 'Ya puedes guardarla en tu colección.'],
  existe: ['Ya estaba en el catálogo', 'Aparece con otro nombre, edición o número.'],
  datos: ['Faltan datos para encontrarla', 'Completa la petición y se volverá a buscar.'],
  no: ['No se ha encontrado', 'No aparece en ninguna fuente fiable. Se seguirá buscando.'],
};
const sinCeros = (n) => n.toLowerCase().replace(/^0+(?=\d)/, ''); // en la carta pone 0007 y en el catálogo es 7
const buscarImp = (set, num) => { const s = K.setDe.get(set); if (s === undefined || !num) return; for (let i = 0; i < K.nP; i++) if (K.P.s[i] === s && sinCeros(K.P.n[i]) === sinCeros(num)) return i; };
const enIdioma = (i, idi) => (i === undefined ? undefined : idi ? ks(i).find((k) => idioma(k) === idi) : K.P.o[i]); // si se pidió en un idioma, otro no vale
const mismoNombre = (i, n) => { prepararBusqueda(); return busq[K.P.c[i]].split('\n').some((x) => x === n || x.split(' // ').includes(n)); };

// Resultado de una petición: la respuesta publicada, o la propia carta si el catálogo diario ya la trae con esa edición y número.
function resultado(p) {
  const r = respuestas.filter((x) => x.p === p.u && !(x.t < (p.cambio || 0))).sort((a, b) => b.t - a.t)[0];
  if (r && MOTIVO[r.r]) {
    const k = r.id ? kDe(r.id) : undefined, c = k ?? (r.set ? enIdioma(buscarImp(r.set, r.num), p.idi) : undefined);
    if (c !== undefined || (r.r !== 'anadida' && r.r !== 'existe')) return { r: r.r, k: c, t: r.t, nota: r.nota };
    return null; // el catálogo con esa carta aún no ha llegado a este dispositivo
  }
  const i = buscarImp(p.set, p.num), k = enIdioma(i, p.idi);
  return k !== undefined && mismoNombre(i, norm(p.nombre)) ? { r: 'anadida', k, t: +new Date(K.creado) } : null;
}
const avisosDe = () => peticiones.map((p) => ({ p, x: resultado(p) })).filter((a) => a.x).sort((a, b) => b.x.t - a.x.t);
const sinLeer = (a) => a.p.visto !== a.x.r + (a.x.k === undefined ? '' : idDe(a.x.k)) + (a.x.nota || '');
const marcar = (a) => { a.p.visto = a.x.r + (a.x.k === undefined ? '' : idDe(a.x.k)) + (a.x.nota || ''); };
function pintarNavAvisos() { const n = avisosDe().filter(sinLeer).length, e = $('#navavisos'); if (e) e.innerHTML = `Avisos${n ? ` <span class="num" aria-label="${n} sin leer">${n}</span>` : ''}`; }
async function cargarAvisos() {
  if (/^http/.test(location.protocol)) try { const r = await fetch('avisos.json', { cache: 'no-store' }); if (r.ok) respuestas = await r.json(); } catch { /* sin conexión: se verán la próxima vez */ }
  pintarNavAvisos(); if (['avisos', 'faltan'].includes(ruta()[0]) && !$('#ficha').open ) repintar();
}

const fotoP = (p) => `<span class="im"><i>${esc(p.nombre)}</i>${p.foto ? `<img src="${esc(p.foto)}" alt="" style="position:relative">` : ''}</span>`;
const fechaC = (t) => new Date(t).toLocaleDateString('es-ES');
const datosP = (p) => [p.set ? K.sets[K.setDe.get(p.set)]?.n || p.set : p.edicion, p.num ? 'nº ' + p.num : '', IDIOMA[p.idi], p.notas].filter(Boolean).join(' · ');

const camposP = (p = {}) => `<div class="form"><label class="ancho">Nombre, tal como aparece en la carta<input name="nombre" required value="${esc(p.nombre)}"></label>
<label>Edición<select name="set">${opSets(p.set, 'No lo sé o no está en la lista')}</select></label><label>Si no está, escríbela<input name="edicion" value="${esc(p.edicion)}" placeholder="Nombre o símbolo"></label>
<label>Número de coleccionista<input name="num" value="${esc(p.num)}" placeholder="Abajo a la izquierda"></label><label>Idioma<select name="idi">${ops(Object.entries(IDIOMA), p.idi, 'No lo sé')}</select></label>
<label class="ancho">Foto de la carta<input name="foto" type="file" accept="image/*"></label><label class="ancho">Qué la distingue<input name="notas" value="${esc(p.notas)}" placeholder="Artista, año, sello, promoción…"></label></div>`;
function vFaltan() {
  const l = [...peticiones].sort((a, b) => b.t - a.t);
  $('#vista').innerHTML = `<h1>Cartas que faltan</h1><p>¿Tienes una carta que no sale en el catálogo? Súbela aquí. Se buscará en cada revisión y, cuando esté añadida, lo verás en <a href="#avisos">Avisos</a>.</p><p class="nota">Lo que envíes aquí se guarda en un sitio que se puede consultar desde internet. No pongas datos personales en la foto ni en el texto.</p>
  <form id="fpet">${camposP()}<div id="parecidas"></div><div class="acc"><button class="p">Enviar carta</button></div></form>
  ${l.length ? `<h2>Cartas enviadas</h2><div class="pets">${l.map((p) => { const x = resultado(p); return `<article class="pet">${fotoP(p)}<div><b>${esc(p.nombre)}</b><small>${esc(datosP(p))}</small><small>Enviada el ${fechaC(p.t)}</small><span class="tag">${x ? MOTIVO[x.r][0] : 'Pendiente de revisar'}</span><div>${x?.k !== undefined ? `<button class="lk" data-ver="${x.k}">Ver la carta</button>` : `<button class="lk" data-a="completar-pet" data-u="${p.u}">Completar datos</button>`}<button class="lk" data-a="borrar-pet" data-u="${p.u}">Quitar</button></div></div></article>`; }).join('')}</div>` : ''}`;
}
// Antes de enviar, enseña las cartas del catálogo con ese nombre: muchas veces la carta sí está.
function sugerir(f) {
  const n = f.nombre.value.trim(), e = $('#parecidas'); if (!e) return; if (norm(n).length < 3) { e.innerHTML = ''; return; }
  const i = buscarImp(f.set.value, f.num.value.trim()), l = i !== undefined && mismoNombre(i, norm(n)) ? [K.P.o[i]] : buscar({ ...vacioF(), q: n, set: f.set.value, dig: '1' }).slice(0, 6);
  e.innerHTML = l.length ? `<h2>¿Es alguna de estas?</h2><p class="nota">Abre una para ver todas sus versiones. Si la tuya está, no hace falta enviarla.</p><div class="rej">${l.map((k) => { const v = impDe[K.P.c[impDeK(k)]].length; return celda(k, { sub: `${v} ${v === 1 ? 'versión' : 'versiones'}` }).replace('<button', '<button type="button"'); }).join('')}</div>` : '';
}
async function leerP(f, p = {}) {
  const t = (x) => f[x].value.trim(); let foto = p.foto || '';
  if (f.foto.files[0]) try { foto = await reducir(f.foto.files[0]); } catch { throw new Error('No se ha podido leer la foto. Prueba con una imagen JPG o PNG.'); }
  return { nombre: t('nombre'), set: f.set.value, edicion: t('edicion'), num: t('num'), idi: f.idi.value, notas: t('notas'), foto };
}
function vAvisos() {
  const l = avisosDe(), nuevos = new Set(l.filter(sinLeer).map((a) => a.p.u));
  $('#vista').innerHTML = `<h1>Avisos</h1>${l.length ? `<div class="pets">${l.map(({ p, x }) => `<article class="pet${nuevos.has(p.u) ? ' nuevo' : ''}">${x.k !== undefined && url(x.k) ? `<span class="im">${foto(x.k)}</span>` : fotoP(p)}<div><b>${esc(p.nombre)}: ${MOTIVO[x.r][0].toLowerCase()}</b><small>${esc(x.nota || MOTIVO[x.r][1])}</small><small>${fechaC(x.t)}${nuevos.has(p.u) ? ' · Nuevo' : ''}</small><div>${x.k !== undefined ? `<button data-ver="${x.k}">Ver la carta</button>` : `<button data-a="completar-pet" data-u="${p.u}">Completar datos</button>`}</div></div></article>`).join('')}</div>` : `<div class="vacio"><p>No hay avisos. Cuando se añada una carta que hayas enviado, aparecerá aquí.</p><button class="p" data-ir="faltan">Enviar una carta que falta</button></div>`}`;
  if (nuevos.size) { l.forEach(marcar); guardar('peticiones'); pintarNavAvisos(); }
}
Object.assign(ACC, {
  'completar-pet': (b) => { const p = peticiones.find((x) => x.u === b.dataset.u); abrir(`<h1>Completar datos</h1><form id="fpetc" data-u="${p.u}">${camposP(p)}<div class="acc"><button class="p">Guardar y volver a buscar</button></div></form>`); },
  'borrar-pet': async (b) => { const p = peticiones.find((x) => x.u === b.dataset.u); if (await preguntar('Quitar petición', `Se dejará de buscar «${p.nombre}».`, null, 'Quitar')) { peticiones = peticiones.filter((x) => x !== p); await guardar('peticiones'); pintarNavAvisos(); ir(); } },
});
let tPar; for (const ev of ['input', 'change']) document.addEventListener(ev, (e) => { const f = e.target.form; if (f?.id === 'fpet' && ['nombre', 'set', 'num'].includes(e.target.name)) { clearTimeout(tPar); tPar = setTimeout(() => f.isConnected && sugerir(f), 300); } });
document.addEventListener('submit', async (ev) => {
  const f = ev.target; if (f.id !== 'fpet' && f.id !== 'fpetc') return; ev.preventDefault();
  const b = $('button.p', f); b.disabled = true;
  try {
    if (f.id === 'fpet') { const t = Date.now(); peticiones.push({ u: nuevoId(), ...(await leerP(f)), t, cambio: t }); }
    else { const p = peticiones.find((x) => x.u === f.dataset.u); Object.assign(p, await leerP(f, p), { cambio: Date.now(), visto: '' }); $('#ficha').close(); }
    await guardar('peticiones'); pintarNavAvisos(); ir(); avisar(sinc ? 'Carta enviada. Se buscará en la próxima revisión.' : 'Carta guardada. Activa la sincronización en Ajustes para que pueda revisarse.');
  } catch (e) { b.disabled = false; avisar(e.message); }
});

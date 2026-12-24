import * as D from './datos.js';
import * as M from './montana.js';
import { alturaSol, ortoOcaso, luna } from './astro.js';
import { escena } from './escena.js';
import {
  $, ok, esc, ahora, seg, hora, dia, clave, hace, h2, miles, grados, deci, kmh, mm, rumbo, rumboLargo, flecha, icono, TEXTO,
  grafica, tarjeta, fallo, cargando, mayus,
} from './ui.js';

const LAT = 28.27, LON = -16.6;
const esDeDia = t => alturaSol(t - 1800, LAT, LON) > -1;
const LIMITES = { racha: [30, 40, 50, 60, 70], sensacion: [-15, -10, -5, 0, 5] };
let estado = null, series = {}, sel = 0;

// Medida de ahora a unos 2400 m: Observatorio del Teide y, si no contesta, Izaña.
export function medidaActual(torres, izana) {
  const t = ahora(), buenas = (torres ?? []).map(x => x.ultima).filter(u => ok(u.temp) && t - u.time < 3600);
  const media = k => { const v = buenas.map(b => b[k]).filter(ok); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const u = izana?.serie?.at(-1);
  if (buenas.length) return { time: Math.max(...buenas.map(b => b.time)), temp: media('temp'), viento: media('viento'), origen: 'Observatorio del Teide' };
  if (u && t - seg(u.t) < 5400) return { time: seg(u.t), temp: u.temp, viento: u.viento, origen: 'Izaña' };
  return null;
}

function calcular(alt) {
  if (series[alt]) return series[alt];
  const { runs, cal, medida } = estado;
  let s = M.serie(runs, alt, cal);
  if (medida) {
    const ref = M.serie(runs, 2390, cal).find(h => Math.abs(h.time - medida.time) <= 1800);
    s = M.anclar(s, { ...medida, base: ref }, ahora(), alt, cal?.memoria ?? 8);
  }
  return (series[alt] = s);
}

export async function montana(raiz, lugares) {
  const sitios = lugares.filter(l => l.zona === 'montana').sort((a, b) => a.alt - b.alt);
  let lugar = sitios.find(l => l.id === D.preferencia('cota', 'pico')) ?? sitios.at(-1);
  if (!estado) raiz.innerHTML = `<div class="escena vacia"></div>${cargando}`;
  const extra = D.sinEsperar([D.observatorio(), D.publicado('izana'), D.publicado('boletin', 30), D.publicado('avisos'), D.aire({ id: 'cumbre', lat: LAT, lon: LON }), D.publicado('teide')],
    () => { if (raiz.isConnected && sel === 0 && !document.querySelector('dialog[open]')) { const y = scrollY; montana(raiz, lugares).then(() => scrollTo(0, y)); } });
  const [alt, cal, perfil] = await Promise.all([D.altura(), D.fijo('calibracion.json'), D.fijo('perfil.json')].map(p => p.catch(() => null)));
  if (!alt || !perfil) { raiz.innerHTML = fallo('No se ha podido bajar la previsión de montaña. Comprueba la conexión.'); return; }
  const [torres, iz, bol, av, ai, th] = await extra;
  series = {};
  estado = { runs: alt.datos, bajado: alt.bajado / 1000, viejo: alt.viejo, torres: torres?.datos, izana: iz?.datos, bol: bol?.datos, avisos: av?.datos, cal, perfil, aire: ai?.datos, teide: th?.datos };
  estado.medida = medidaActual(estado.torres, estado.izana);
  const base = calcular(lugar.alt);
  const horas = base.filter(h => h.time > ahora() - 1800).slice(0, 72);
  if (!horas.length) { raiz.innerHTML = fallo('La previsión guardada ya ha caducado. Conéctate para actualizarla.'); return; }
  const inicio = horas[0].time;
  sel = 0;

  raiz.innerHTML = `
    <div class="escena" id="escena"></div>
    <div class="mando"><div class="cuando"><strong id="cuando"></strong><button class="boton chico" id="volver" hidden>Ahora</button></div>
      <input type="range" id="hora" min="0" max="${horas.length - 1}" value="0" step="1" aria-label="Hora de la previsión">
      <div class="dias-regla" aria-hidden="true">${reglaDias(horas)}</div></div>
    <div class="fichas cotas" role="group" aria-label="Altitud">${sitios.map(l => `<button data-lugar="${l.id}">${l.nombre}<small>${miles(l.alt)} m</small></button>`).join('')}</div>
    <div id="resumen"></div>
    <div id="avisos">${avisosHTML(estado.avisos)}${calimaHTML(estado.aire)}</div>
    <div id="medido">${medidoHTML()}</div><div id="detalle"></div>
    ${marNubesHTML(calcular(2371))}${accesosHTML(estado.teide)}
    ${boletinHTML(estado.bol)}${camaras()}<div id="fiable">${fiabilidad()}</div>`;

  const pintaEscena = () => {
    const t = inicio + sel * 3600;
    const punto = id => { const l = sitios.find(s => s.id === id); return calcular(l.alt).find(h => h.time === t); };
    const h = punto(lugar.id), P = estado.perfil;
    if (!h) return;
    const marcas = [
      { id: 'pico', i: P.pico, tx: 152, dy: -14 }, { id: 'rambleta', i: P.pico + 2, tx: 160, dy: 14 },
      { id: 'guajara', i: P.guajara, tx: 262, dy: -14 }, { id: 'pico-viejo', i: P.pico - 7, tx: 114, lado: 'izq', dy: -24 }, { id: 'canadas', i: 113, tx: 196, dy: 28 },
    ].map(m => { const l = sitios.find(s => s.id === m.id), q = punto(m.id); return { ...m, nombre: l.nombre, alt: l.alt, temp: q?.temp, viento: q?.viento }; });
    if (!marcas.some(m => m.id === lugar.id)) {
      const izq = lugar.id === 'altavista';
      const k = marcas.findIndex(m => m.id === (izq ? 'pico-viejo' : 'canadas'));
      marcas[k] = { ...marcas[k], id: lugar.id, nombre: lugar.nombre, alt: lugar.alt, temp: h.temp, viento: h.viento, i: izq ? P.pico - 5 : 118 };
    }
    $('#escena').innerHTML = escena(P, { ...h, sueloNieve: estado.izana?.serie?.at(-1)?.nieve ? 2300 : null }, marcas, lugar.alt, alturaSol(t, LAT, LON));
    $('#cuando').textContent = sel === 0 ? `Ahora, ${hora(t)}` : `${dia(t)}, ${hora(t)}`;
    $('#volver').hidden = sel === 0;
    $('#hora').style.setProperty('--p', `${sel / (horas.length - 1) * 100}%`);
    $('#hora').setAttribute('aria-valuetext', `${dia(t)} a las ${hora(t)}`);
    $('#resumen').innerHTML = resumen(h, lugar);
  };
  const pintaDetalle = () => {
    raiz.querySelectorAll('[data-lugar]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lugar === lugar.id));
    $('#detalle').innerHTML = detalle(calcular(lugar.alt).filter(h => h.time > ahora() - 1800), lugar);
  };
  const elegir = id => { const l = sitios.find(s => s.id === id); if (!l) return; lugar = l; D.recordar('cota', id); pintaEscena(); pintaDetalle(); };
  let cuadro = 0;
  $('#hora').oninput = e => { sel = +e.target.value; cancelAnimationFrame(cuadro); cuadro = requestAnimationFrame(pintaEscena); };
  $('#volver').onclick = () => { sel = 0; $('#hora').value = 0; pintaEscena(); };
  raiz.onclick = e => {
    const b = e.target.closest('[data-lugar]'), m = e.target.closest('[data-alt]'), l = e.target.closest('[data-limite]'), c = e.target.closest('[data-camara]');
    if (b) elegir(b.dataset.lugar);
    else if (m) elegir(m.dataset.alt);
    else if (c) abrirCamara(c);
    else if (l) {
      const [k, paso] = l.dataset.limite.split(':'), lista = LIMITES[k], lim = limites();
      lim[k] = lista[Math.min(lista.length - 1, Math.max(0, lista.indexOf(lim[k]) + +paso))];
      D.recordar('limites', lim);
      $('#ventanas').outerHTML = ventanasHTML(calcular(lugar.alt).filter(h => h.time > ahora() - 1800), lugar);
    }
  };
  raiz.onkeydown = e => { if (e.key === 'Enter' && e.target.dataset?.alt) elegir(e.target.dataset.alt); };
  pintaEscena(); pintaDetalle();
  const activa = $('[aria-pressed="true"]', raiz);
  activa?.parentElement.scrollTo({ left: activa.offsetLeft - 120 });
}

function reglaDias(horas) {
  return horas.map((h, i) => (i === 0 || h2(h.time) === '00' ? `<span style="left:${i / (horas.length - 1) * 100}%">${i && i < 8 ? '' : i > horas.length - 8 ? '' : dia(h.time, true).split(' ')[0]}</span>` : '')).join('');
}

function frase(h) {
  if (h.cencellada) return 'Dentro de la nube y bajo cero: puede formarse hielo';
  if (h.cielo === 'niebla') return 'Dentro de la nube, con poca visibilidad';
  const base = TEXTO[h.cielo] ?? 'Sin dato de nubes';
  return h.mar?.techo && ['despejado', 'intervalos'].includes(h.cielo) ? `${base}, con mar de nubes por debajo` : base;
}

function resumen(h, l) {
  const [a, b] = h.rangoTemp, [va, vb] = h.rangoViento ?? [null, null];
  const lluvia = h.nieve > 0.05 ? `${deci(h.nieve)} cm de nieve` : h.precip >= 0.1 ? `${mm(h.precip)} mm` : 'Seco';
  return `<div class="ahora"><div class="cabeza">${icono(h.cielo, esDeDia(h.time), 58)}<div><p class="grande">${grados(h.temp)}</p><p class="frase">${frase(h)}</p></div></div>
    <dl class="datos">
      <div><dt>Sensación</dt><dd>${grados(h.sensacion)}</dd></div>
      <div><dt>Viento</dt><dd>${kmh(h.viento)}<small> km/h</small> ${flecha(h.dir)}</dd><p>del ${rumboLargo(h.dir) || 'variable'}</p></div>
      <div><dt>Rachas</dt><dd>${kmh(h.racha)}<small> km/h</small></dd>${ok(h.racha) && ok(estado.cal?.margenRacha) ? `<p>con margen, ${kmh(h.racha + estado.cal.margenRacha)}</p>` : ''}</div>
      <div><dt>Precipitación</dt><dd class="texto">${lluvia}</dd><p>${h.votosLluvia} de ${h.modelos} modelos</p></div>
      <div><dt>Humedad</dt><dd>${ok(h.rh) ? Math.round(h.rh) : '–'}<small> %</small></dd></div>
      <div><dt>Isoterma 0 °C</dt><dd>${h.cero ? miles(Math.round(h.cero / 50) * 50) : '–'}<small> m</small></dd></div>
    </dl>
    <p class="nota">${acuerdo(b - a, (vb - va) * 3.6)} Los ${h.modelos} modelos dan entre ${deci(a)}° y ${deci(b)}°, y viento de ${kmh(va)} a ${kmh(vb)} km/h.</p></div>`;
}
const POLVO = [[150, 'Calima intensa'], [50, 'Calima moderada'], [20, 'Calima ligera'], [0, 'Aire limpio']];
export const calima = p => (ok(p) ? POLVO.find(x => p >= x[0])[1] : null);
// Resumen de los próximos tres días. Solo aparece si la calima llega a notarse.
export function calimaHTML(a) {
  if (!a) return '';
  const s = a.time.map((t, i) => ({ t, v: a.dust[i] })).filter(x => x.t > ahora() - 1800 && x.t < ahora() + 72 * 3600 && ok(x.v)), pico = s.reduce((m, x) => (x.v > m.v ? x : m), { v: 0 });
  if (pico.v < 50) return '';
  const ini = s.find(x => x.v >= 50), yaEsta = s[0].v >= 50, fin = s.slice(s.indexOf(pico)).find(x => x.v < 50);
  return `<div class="aviso calima"><b>${calima(pico.v)} ${yaEsta ? 'ahora' : `desde ${dia(ini.t).toLowerCase()} a las ${hora(ini.t)}`}</b><small>Máximo de ${Math.round(pico.v / 10) * 10} µg/m³ de polvo ${dia(pico.t).toLowerCase()} a las ${hora(pico.t)}${fin ? `. Se va notando menos ${dia(fin.t, false).toLowerCase().replace(/^(?!hoy|mañana)/, 'el ')}` : ''}. Modelo CAMS de Copernicus, no es un aviso oficial.</small></div>`;
}
function acuerdo(dt, dv) {
  if (dt <= 3 && dv <= 25) return '<b class="bien">Modelos de acuerdo.</b>';
  if (dt <= 6 && dv <= 45) return '<b class="medio">Acuerdo parcial.</b>';
  return '<b class="mal">Modelos en desacuerdo.</b>';
}

// Columnas de una hora. Con `ahora`, la primera es la hora actual.
function tira(hs, desdeAhora) {
  return `<div class="tira">${hs.map((h, i) => `${desdeAhora && i && h2(h.time) === '00' ? `<div class="salto">${dia(h.time, true)}</div>` : ''}
      <div class="h"><span>${i || !desdeAhora ? h2(h.time) : 'Ahora'}</span>${icono(h.cielo, esDeDia(h.time), 30)}<b>${grados(h.temp)}</b><em>${grados(h.sensacion)}</em>
      <span class="vi">${flecha(h.dir, 12)}${kmh(h.viento)}</span><span class="ra r${Math.min(4, Math.floor((h.racha ?? 0) * 3.6 / 25))}">${kmh(h.racha)}</span>
      <span class="ll">${h.nieve > 0.05 ? deci(h.nieve) + ' cm' : h.precip >= 0.1 ? mm(h.precip) + ' mm' : ''}</span></div>`).join('')}</div>`;
}
function detalle(hs, l) {
  const dos = hs.slice(0, 48), t = dos.map(h => h.time);
  const hayNieve = dos.some(h => h.nieve > 0.05);
  return tarjeta('Hora a hora', `${tira(dos, true)}
      <p class="nota">Cada columna: temperatura, sensación, viento medio y rachas en km/h${hayNieve ? ', y lluvia o nieve' : ''}.</p>`, { extra: `${l.nombre}, ${miles(l.alt)} m` })
    + ventanasHTML(hs, l) + dias(hs, l)
    + tarjeta('Viento, 48 h', grafica({ t, uni: 'km/h', series: [{ nombre: 'Rachas', v: dos.map(h => h.racha * 3.6), clase: 's2' }, { nombre: 'Viento medio', v: dos.map(h => h.viento * 3.6), clase: 's1' }], min: 0 }), { extra: 'km/h' })
    + tarjeta('Temperatura, 48 h', grafica({ t, uni: '°C', series: [{ nombre: 'Temperatura', v: dos.map(h => h.temp), clase: 's3' }, { nombre: 'Sensación', v: dos.map(h => h.sensacion), clase: 's4' }], refs: [{ v: 0, nombre: '' }] }), { extra: '°C' })
    + cieloNocturno(hs);
}

const limites = () => D.preferencia('limites', { racha: 50, sensacion: -5 });
function ventanasHTML(hs, l) {
  const lim = limites(), v = M.ventanas(hs.slice(0, 96), { racha: lim.racha / 3.6, sensacion: lim.sensacion }, esDeDia);
  const ajuste = (k, texto) => `<div class="ajuste"><span>${texto}</span><button data-limite="${k}:-1" aria-label="Bajar el límite">−</button><button data-limite="${k}:1" aria-label="Subir el límite">+</button></div>`;
  return tarjeta('Mejores horas para subir', `${v.length ? `<ul class="ventanas">${v.slice(0, 4).map(t => {
    const r = Math.max(...t.horas.map(h => h.racha)), s = Math.min(...t.horas.map(h => h.sensacion)), p = pegas(t.desde, t.hasta);
    return `<li><b>${dia(t.desde)}</b><span>${hora(t.desde - 3600 < hs[0].time ? hs[0].time : t.desde)} a ${hora(t.hasta)}</span><small>rachas hasta ${kmh(r)} km/h, sensación mínima ${grados(s)}</small>${p.length ? `<small class="pega">Ojo: ${p.join(' y ')}</small>` : ''}</li>`;
  }).join('')}</ul>` : `<p class="vacio-corto">En los próximos 4 días no hay 3 horas de luz seguidas que cumplan tus límites en ${l.nombre}.</p>`}
    <div class="ajustes">${ajuste('racha', `Rachas de menos de <b>${lim.racha} km/h</b>`)}${ajuste('sensacion', `Sensación de más de <b>${grados(lim.sensacion)}</b>`)}</div>
    <p class="nota">Horas de luz, sin lluvia y fuera de la nube. Es una ayuda para planear, no una garantía: mira también los avisos y si el teleférico y los senderos están abiertos.</p>`, { extra: l.nombre, id: 'ventanas' });
}

function dias(hs) {
  const g = new Map();
  hs.forEach(h => { const k = clave(h.time); g.set(k, [...(g.get(k) ?? []), h]); });
  const d = [...g.values()].filter(x => x.length >= 20 || clave(x[0].time) === clave(ahora())).slice(0, 7);
  const lo = Math.min(...hs.map(h => h.temp)), hi = Math.max(...hs.map(h => h.temp)), p = v => (v - lo) / Math.max(1, hi - lo) * 100;
  return tarjeta('Próximos días', `<div class="dias">${d.map(x => {
    const a = Math.min(...x.map(h => h.temp)), b = Math.max(...x.map(h => h.temp)), r = Math.max(...x.map(h => h.racha));
    const luz = x.filter(h => esDeDia(h.time)), c = {}; (luz.length ? luz : x).forEach(h => { if (h.cielo) c[h.cielo] = (c[h.cielo] ?? 0) + 1; });
    const pr = x.reduce((s, h) => s + (h.precip ?? 0), 0), ni = x.reduce((s, h) => s + (h.nieve ?? 0), 0);
    const main = pr >= 0.5 ? x.filter(h => h.precip >= 0.1).sort((m, n) => n.precip - m.precip)[0]?.cielo : Object.keys(c).sort((m, n) => c[n] - c[m])[0];
    const dif = Math.max(...x.map(h => (h.rangoViento ? h.rangoViento[1] - h.rangoViento[0] : 0))) * 3.6;
    return `<details><summary class="d"><b>${dia(x[0].time, true)}</b>${icono(main, true, 28)}<span class="pr">${ni >= 0.1 ? `${deci(ni)} cm` : pr >= 0.1 ? `${mm(pr)} mm` : ''}</span>
      <span class="mi">${grados(a)}</span><i class="barra-t"><i style="left:${p(a)}%;right:${100 - p(b)}%"></i></i><span class="ma">${grados(b)}</span><span class="ra r${Math.min(4, Math.floor(r * 3.6 / 25))}" title="Racha máxima">${kmh(r)}</span></summary>${tira(x)}</details>`;
  }).join('')}</div><p class="nota">Toca un día para verlo por horas. El último número es la racha máxima en km/h. A partir del quinto día la previsión es solo orientativa.</p>`);
}

function cieloNocturno(hs) {
  const noches = [];
  for (let n = 0; n < 3; n++) {
    const { ocaso } = ortoOcaso(ahora() + n * 86400 - (n === 0 && new Date().getUTCHours() < 7 ? 86400 : 0), LAT, LON), { orto } = ortoOcaso(ocaso + 43200, LAT, LON);
    const x = hs.filter(h => h.time > ocaso + 4800 && h.time < orto - 4800);
    if (x.length < 3) continue;
    const nub = x.reduce((s, h) => s + (h.dentro * 2 >= h.modelos ? 100 : h.nubesEncima ?? 100), 0) / x.length, lu = luna((ocaso + orto) / 2), polvo = polvoMax(ocaso, orto);
    noches.push(`<li><b>${noches.length ? dia(ocaso) : 'Esta noche'}</b><span>${nub < 55 && polvo >= 50 ? 'Sin muchas nubes, pero con calima' : nub < 20 ? 'Cielo limpio' : nub < 55 ? 'Con nubes a ratos' : 'Tapado'}</span><small>${lu.nombre}, ${Math.round(lu.iluminada * 100)} % iluminada. Viento de hasta ${kmh(Math.max(...x.map(h => h.viento)))} km/h</small></li>`);
  }
  const s = ortoOcaso(ahora(), LAT, LON);
  return tarjeta('Sol y noche', `<div class="sol"><span>Amanece <b>${hora(s.orto)}</b></span><span>Anochece <b>${hora(s.ocaso)}</b></span></div><p class="nota">Primera luz a las ${hora(s.alba)} y última a las ${hora(s.noche)}.</p><ul class="ventanas">${noches.join('')}</ul>`);
}

function medidoHTML() {
  const { torres, izana, medida } = estado, u = izana?.serie?.at(-1);
  if (!medida && !u) return tarjeta('Medido en la montaña', '<p class="vacio-corto">Las estaciones de Izaña no contestan ahora mismo.</p>');
  const filas = [];
  (torres ?? []).forEach((t, i) => { if (ahora() - t.ultima.time < 10800) filas.push(fila(`Observatorio ${i + 1}`, 2400, t.ultima.time, t.ultima)); });
  if (u) filas.push(fila('Izaña, AEMET', 2371, seg(u.t), { ...u, dir: u.dir }));
  const c = estado.teide?.medida, cumbre = c && ahora() - seg(c.t) < 5400 ? c : null;
  if (cumbre) {
    const app = calcular(cumbre.alt).find(h => Math.abs(h.time - seg(cumbre.t)) <= 1800);
    filas.unshift(`<div class="medida"><div><b>Teleférico, La Rambleta</b><small>${miles(cumbre.alt)} m, ${hace(seg(cumbre.t))}</small></div><span>${grados(cumbre.temp)}</span><span>${app ? `<small>la app calcula ${grados(app.temp)}</small>` : ''}</span><span>${cumbre.hum}<small> %</small></span></div>`);
  }
  const s = izana?.serie?.slice(-25) ?? [];
  return tarjeta('Medido en la montaña', `<div class="medidas">${filas.join('')}</div>
    ${u?.nieve ? `<p class="destacado">Nieve en el suelo en Izaña: ${u.nieve} cm</p>` : ''}
    ${s.length > 6 ? `<h3>Viento en Izaña, últimas 24 h</h3>${grafica({ t: s.map(x => seg(x.t)), alto: 110, min: 0, uni: 'km/h', series: [{ nombre: 'Racha', v: s.map(x => (ok(x.racha) ? x.racha * 3.6 : null)), clase: 's2' }, { nombre: 'Viento medio', v: s.map(x => (ok(x.viento) ? x.viento * 3.6 : null)), clase: 's1' }] })}` : ''}`, { extra: medida ? hace(medida.time) : '' });
}
const fila = (n, alt, t, u) => `<div class="medida"><div><b>${n}</b><small>${miles(alt)} m, ${hace(t)}</small></div><span>${deci(u.temp)}°</span><span>${kmh(u.viento)}${ok(u.racha) ? `<small> máx. ${kmh(u.racha)}</small>` : ''} <small>km/h</small> ${flecha(u.dir, 12)}</span><span>${ok(u.hum) ? Math.round(u.hum) : '–'}<small> %</small></span></div>`;

export function avisosHTML(a, zonas) {
  const n = { yellow: 'amarillo', orange: 'naranja', red: 'rojo' };
  const l = (a?.avisos ?? []).filter(x => seg(x.hasta) > ahora() && (!zonas || x.zonas.some(z => zonas.some(q => z.endsWith(q)))));
  return l.map(x => `<details class="aviso ${x.nivel}"><summary><b>${esc(x.titulo.replace(/ de nivel \w+$/, ''))}, nivel ${n[x.nivel]}</b><small>${esc(x.zonas.map(z => z.replace(/ de Tenerife$/, '')).join(', '))}. ${tramo(seg(x.desde), seg(x.hasta) + 1)}</small></summary><p>${esc(x.texto)}</p><small>Fuente: AEMET</small></details>`).join('');
}

// Avisos y calima que coinciden con un rato concreto.
function pegas(desde, hasta) {
  const a = (estado.avisos?.avisos ?? []).filter(x => seg(x.desde) < hasta && seg(x.hasta) > desde).map(x => `aviso de ${esc(x.titulo.replace(/^Aviso (de |por )?/i, '').replace(/ de nivel \w+$/, '').toLowerCase())} en ${esc(x.zonas.map(z => z.replace(/ de Tenerife$/, '')).join(', '))}`);
  const polvo = polvoMax(desde, hasta);
  if (polvo >= 50) a.push(`${calima(polvo).toLowerCase()} (${Math.round(polvo / 10) * 10} µg/m³)`);
  return [...new Set(a)];
}
function polvoMax(desde, hasta) {
  const a = estado.aire;
  return a ? Math.max(0, ...a.time.map((t, i) => (t >= desde && t <= hasta && ok(a.dust[i]) ? a.dust[i] : 0))) : 0;
}
const tramo = (a, b) => (clave(a) === clave(b) ? `${dia(a)} de ${hora(a)} a ${hora(b)}` : `De ${dia(a).toLowerCase()} ${hora(a)} a ${dia(b).toLowerCase()} ${hora(b)}`);

function boletinHTML(b) {
  if (!b) return '';
  const hoy = clave(ahora()), d = b.dias.filter(x => x.dia >= hoy);
  if (!d.length) return '';
  return tarjeta('Boletín de AEMET para el Teide', d.map((x, i) => `<details class="parte"${i ? '' : ' open'}><summary>${dia(seg(x.dia + 'T12:00Z'))}</summary>
    ${x.cotas.length ? `<table><thead><tr><th>Lugar</th><th>Mín.</th><th>Máx.</th></tr></thead><tbody>${x.cotas.map(c => `<tr><td>${esc(c.nombre)} <small>${miles(c.alt)} m</small></td><td>${grados(c.min)} <small>sens. ${grados(c.stMin)}</small></td><td>${grados(c.max)} <small>sens. ${grados(c.stMax)}</small></td></tr>`).join('')}</tbody></table>` : ''}
    <dl>${x.apartados.map(([k, t]) => `<div><dt>${esc(k)}</dt><dd>${esc(t)}</dd></div>`).join('')}${x.viento3000 ? `<div><dt>Viento libre a 3.000 m</dt><dd>${esc(x.viento3000)}</dd></div>` : ''}${x.iso0 ? `<div><dt>Isoterma de 0 °C</dt><dd>${miles(x.iso0)} m</dd></div>` : ''}</dl></details>`).join('')
    + '<p class="nota">Escrito por los meteorólogos de AEMET. © AEMET.</p>', { extra: `${dia(seg(b.emitido + ':00Z'))} ${b.emitido.slice(11)}` });
}

// Mar de nubes visto desde Izaña: qué ratos de luz de cada día lo hay y hasta qué altura llega.
function marNubesHTML(hs) {
  const g = new Map();
  hs.filter(h => h.time > ahora() - 1800 && esDeDia(h.time)).forEach(h => { const k = clave(h.time); g.set(k, [...(g.get(k) ?? []), h]); });
  const dias4 = [...g.values()].slice(0, 4), nota = '<p class="nota">En la vertiente norte: nubes por debajo de 2.300 m y cielo más abierto encima, si lo ve la mitad de los modelos. La altura es aproximada.</p>';
  if (!dias4.flat().some(h => h.mar?.techo)) return tarjeta('Mar de nubes', `<p class="vacio-corto">No se espera de día en los próximos ${dias4.length} días.</p>${nota}`);
  const filas = dias4.map(x => {
    const con = x.filter(h => h.mar?.techo), techo = con.map(h => h.mar.techo).sort((a, b) => a - b)[Math.floor(con.length / 2)];
    const que = !con.length ? 'No se espera' : con.length >= x.length * 0.7 ? 'Casi todo el día' : con.at(-1).time <= x[Math.floor(x.length / 2)].time ? 'Por la mañana' : con[0].time >= x[Math.floor(x.length / 2)].time ? 'Por la tarde' : 'A ratos';
    return `<li><b>${dia(x[0].time)}</b><span>${que}</span>${con.length ? `<small>nubes hasta unos ${miles(Math.round(techo / 100) * 100)} m</small>` : ''}</li>`;
  });
  return tarjeta('Mar de nubes', `<ul class="ventanas">${filas.join('')}</ul>${nota}`);
}

function accesosHTML(a) {
  const enlaces = '<p class="enlaces"><a href="https://www.tenerifeon.es/" target="_blank" rel="noopener">Senderos en TenerifeON</a><a href="https://cic.tenerife.es/e-Traffic3/Control?act=detMapInci" target="_blank" rel="noopener">Carreteras cortadas</a><a href="https://www.volcanoteide.com/es/teide-hoy" target="_blank" rel="noopener">Teleférico</a></p>';
  const vale = a && ahora() - seg(a.hora) < 3 * 3600;
  const filas = vale ? [...a.instalaciones.filter(x => /telef/i.test(x.nombre)), ...a.senderos].map(x => `<li><span>${esc(x.nombre)}</span><b class="${/abiert/i.test(x.estado) ? 'bien' : 'mal'}">${esc(x.estado)}</b></li>`).join('') : '';
  return tarjeta('Teleférico y senderos', `${filas ? `<ul class="accesos">${filas}</ul>` : '<p class="vacio-corto">No hay información reciente. Míralo en los enlaces.</p>'}${enlaces}<p class="nota">Según Volcano Teide. En los senderos manda el Cabildo: compruébalo en TenerifeON, y recuerda que el Pico y Montaña Blanca piden reserva.</p>`, { extra: vale ? hace(seg(a.hora)) : '' });
}

const CAMARAS = [
  ['Teide y Orotava', 'https://izana.aemet.es/wp-content/rtime/camaras/orotava.jpg', 'Izaña, AEMET'],
  ['Vista al norte', 'https://izana.aemet.es/wp-content/rtime/camaras/north.jpg', 'Izaña, AEMET'],
  ['Vista al sur', 'https://izana.aemet.es/wp-content/rtime/camaras/south.jpg', 'Izaña, AEMET'],
  ['Valle de Güímar', 'https://izana.aemet.es/wp-content/rtime/camaras/guimar.jpg', 'Izaña, AEMET'],
  ['Anaga', 'https://izana.aemet.es/wp-content/rtime/camaras/anaga.jpg', 'Izaña, AEMET'],
  ['Observatorio 1', 'https://song.phys.au.dk/tenerife/webcams/ot_cam_1_image.php', 'SONG'],
  ['Observatorio 2', 'https://song.phys.au.dk/tenerife/webcams/ot_cam_5_image.php', 'SONG'],
];
function camaras() {
  const s = Math.floor(ahora() / 300);
  return tarjeta('Cámaras en directo', `<div class="camaras">${CAMARAS.map(([n, u, f]) => `<button data-camara="${u}" aria-label="Ampliar ${n}"><img loading="lazy" src="${u}?${s}" alt="${n}" onerror="this.closest('button').remove()"><span>${n}<small>${f}</small></span></button>`).join('')}</div><p class="nota">Toca una imagen para verla grande. De noche se ven oscuras.</p>`);
}
function abrirCamara(b) {
  const v = document.createElement('dialog');
  v.className = 'visor';
  v.innerHTML = `<img src="${b.dataset.camara}?${Math.floor(ahora() / 60)}" alt=""><p>${b.innerText.replace('\n', ', ')}</p><button class="boton">Cerrar</button>`;
  v.onclick = () => v.close();
  v.onclose = () => v.remove();
  document.body.append(v); v.showModal();
}

function fiabilidad() {
  const e = estado.cal?.prueba;
  const cuerpo = e ? `<p>${esc(e.texto)}</p><table class="prueba"><thead><tr><th>Error medio en Izaña</th><th>Esta app</th><th>${esc(e.rival)}</th></tr></thead><tbody>${e.filas.map(f => `<tr><td>${esc(f[0])}</td><td><b>${esc(f[1])}</b></td><td>${esc(f[2])}</td></tr>`).join('')}</tbody></table><p class="nota">${esc(e.nota)}</p>` : '';
  return tarjeta('Hasta qué punto fiarse', cuerpo + `<p class="nota">Más arriba, entre 3.000 y 3.700 m, la temperatura se desvió medio grado de media frente a 58 globos sonda lanzados desde Güímar (20/11 al 18/12), y el viento unos 5 km/h.</p><p class="nota">Previsión: ${estado.runs.map(r => D.MODELOS[r.model]).join(', ')}, vía Open-Meteo. Descargada ${hace(estado.bajado)}${estado.viejo ? ' (sin conexión ahora)' : ''}.</p>`);
}

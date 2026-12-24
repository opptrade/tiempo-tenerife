import * as D from './datos.js';
import * as W from './meteo.js';
import { alturaSol, ortoOcaso } from './astro.js';
import { avisosHTML, calima, calimaHTML } from './vista-montana.js';
import {
  $, ok, ahora, seg, hora, h2, dia, hace, miles, grados, deci, kmh, mm, rumboLargo, flecha, icono, TEXTO, grafica, tarjeta, plegable, cifras, nivelRacha, fallo, cargando, clave,
} from './ui.js';

const ZONAS_AVISO = { 'santa-cruz': ['Área metropolitana de Tenerife'], 'la-laguna': ['Área metropolitana de Tenerife'], norte: ['Norte de Tenerife'], sur: ['Este, sur y oeste de Tenerife'], montana: ['Norte de Tenerife', 'Este, sur y oeste de Tenerife'] };
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 98);

// Estación más parecida al lugar: cerca y a una altitud similar.
export function estacionCercana(l, lista) {
  const c = (lista ?? []).filter(e => ok(e.temp) && ahora() - seg(e.t) < 7200)
    .map(e => ({ e, km: km(l, e), dz: Math.abs(l.alt - e.alt) })).filter(x => x.km < 14 && x.dz < 260)
    .sort((a, b) => a.km + a.dz / 30 - b.km - b.dz / 30)[0];
  return c ? { ...c.e, km: c.km } : null;
}

export async function isla(raiz, lugares) {
  const sitios = lugares.filter(l => l.zona !== 'montana');
  const elegido = D.preferencia('lugar', 'la-laguna');
  let l = (elegido === 'aqui' && D.preferencia('aqui', null)) || sitios.find(x => x.id === elegido) || sitios[0];
  raiz.innerHTML = `<button class="selector" id="elegir"><span>${l.nombre}</span><small>${miles(l.alt)} m, cambiar de lugar</small></button><div id="cuerpo">${cargando}</div>`;
  const pintar = async () => {
    $('#elegir').innerHTML = `<span>${l.nombre}</span><small>${miles(l.alt)} m, cambiar de lugar</small>`;
    $('#cuerpo').innerHTML = cargando;
    const pedido = l.id;
    const r = await Promise.allSettled([D.superficie(l), D.publicado('estaciones'), D.publicado('avisos'), D.aire(l), l.costa ? D.mar(l) : null, D.publicado('harmonie', 20)]);
    if (pedido !== l.id || !$('#cuerpo')) return;
    const [sup, est, av, ai, ma, har] = r.map(x => (x.status === 'fulfilled' ? x.value : null));
    if (!sup) { $('#cuerpo').innerHTML = fallo(`No se ha podido bajar la previsión de ${l.nombre}. Comprueba la conexión.`); return; }
    $('#cuerpo').innerHTML = cuerpo(l, sup, est?.datos, av?.datos, ai?.datos, ma?.datos, har?.datos);
  };
  $('#elegir').onclick = () => elegir(sitios, l, async n => { l = n; D.recordar('lugar', n.id); if (n.id === 'aqui') D.recordar('aqui', n); await pintar(); });
  await pintar();
}

async function elegir(sitios, actual, alElegir) {
  const v = document.createElement('dialog');
  v.className = 'hoja';
  const lista = datos => ['norte', 'sur'].map(z => `<h3>${z === 'norte' ? 'Norte y área metropolitana' : 'Sur y sudeste'}</h3>${sitios.filter(s => s.zona === z).map(s => {
    const h = datos?.find(d => d.id === s.id)?.hourly, i = h ? h.time.findIndex(t => t >= ahora() - 1800) : -1;
    const c = i >= 0 ? W.condition({ precip: h.precipitation[i], cloud: h.cloud_cover[i], temp: h.temperature_2m[i], fogVotes: +(h.weather_code[i] === 45), stormVotes: +(h.weather_code[i] >= 95), models: 1 }) : null;
    return `<button data-id="${s.id}"${s.id === actual.id ? ' aria-current="true"' : ''}><span>${s.nombre}<small>${miles(s.alt)} m</small></span>${c ? `${icono(c, alturaSol(ahora(), s.lat, s.lon) > -1, 28)}<b>${grados(h.temperature_2m[i])}</b>` : ''}</button>`;
  }).join('')}`).join('');
  v.innerHTML = `<header><h2>Lugares</h2><button class="boton chico" data-cerrar>Cerrar</button></header><button class="boton aqui" data-aqui>Usar mi ubicación</button><p class="nota" id="aviso-aqui"></p><div class="lista">${lista(D.copiaLocal('vistazo')?.datos)}</div>`;
  v.onclick = e => {
    const b = e.target.closest('[data-id]');
    if (e.target.closest('[data-aqui]')) { miSitio().then(n => { v.close(); alElegir(n); }, error => { $('#aviso-aqui', v).textContent = error.message; }); $('#aviso-aqui', v).textContent = 'Buscando dónde estás…'; return; }
    if (b) { v.close(); alElegir(sitios.find(s => s.id === b.dataset.id)); } else if (e.target === v || e.target.closest('[data-cerrar]')) v.close();
  };
  v.onclose = () => v.remove();
  document.body.append(v); v.showModal();
  D.vistazo(sitios).then(r => { if (v.open) $('.lista', v).innerHTML = lista(r.datos); }).catch(() => {});
}

// La posición se redondea a unos 100 m y solo se usa para pedir la previsión.
async function miSitio() {
  if (!navigator.geolocation) throw new Error('Este teléfono no da la ubicación.');
  const p = await new Promise((bien, mal) => navigator.geolocation.getCurrentPosition(bien, mal, { timeout: 15000, maximumAge: 300000 }))
    .catch(e => { throw new Error(e.code === 1 ? 'No hay permiso para usar la ubicación. Se cambia en Ajustes, Privacidad, Localización, Safari.' : 'No se ha podido encontrar tu posición. Prueba al aire libre.'); });
  const lat = +p.coords.latitude.toFixed(3), lon = +p.coords.longitude.toFixed(3);
  if (lat < 27.95 || lat > 28.65 || lon < -16.98 || lon > -16.05) throw new Error('Estás fuera de Tenerife, y la app solo cubre la isla.');
  return { id: 'aqui', nombre: 'Mi ubicación', lat, lon, alt: await D.altitud(lat, lon).catch(() => Math.round(p.coords.altitude ?? 0)) };
}

const uvTexto = u => (u < 3 ? 'bajo' : u < 6 ? 'moderado' : u < 8 ? 'alto' : u < 11 ? 'muy alto' : 'extremo');

function tira(hs, deDia, desdeAhora) {
  return `<div class="tira">${hs.map((x, i) => `${desdeAhora && i && h2(x.time) === '00' ? `<div class="salto">${dia(x.time, true)}</div>` : ''}<div class="h"><span>${i || !desdeAhora ? h2(x.time) : 'Ahora'}</span>${icono(x.condition, deDia(x.time), 30)}<b>${grados(x.temp)}</b><span class="vi">${flecha(x.dir, 12)}${kmh(x.wind)}</span><span class="ll">${x.precip >= 0.1 ? mm(x.precip) + ' mm' : ''}</span></div>`).join('')}</div>`;
}

function cuerpo(l, sup, est, av, ai, ma, har) {
  const t0 = ahora(), e = estacionCercana(l, est?.estaciones);
  let hs = W.combine(sup.datos).filter(h => h.time > t0 - 1800);
  if (!hs.length) return fallo('La previsión guardada ya ha caducado. Conéctate para actualizarla.');
  // La estación más cercana corrige las primeras horas, con la diferencia de altitud descontada.
  if (e && t0 - seg(e.t) < 5400) {
    const real = e.temp + (e.alt - l.alt) * 0.0065, dif = Math.max(-4, Math.min(4, real - hs[0].temp)) * 0.7;
    hs = hs.map((h, i) => ({ ...h, temp: h.temp + dif * Math.exp(-i / 5), feels: ok(h.feels) ? h.feels + dif * Math.exp(-i / 5) : h.feels }));
  }
  const h = hs[0], dias = W.daily(hs), dos = hs.slice(0, 48), deDia = t => alturaSol(t - 1800, l.lat, l.lon) > -1;
  const s = ortoOcaso(t0, l.lat, l.lon), ia = ai ? ai.time.findIndex(t => t >= t0 - 1800) : -1;
  const uv = ai ? Math.max(0, ...ai.uv_index.filter((u, i) => ok(u) && clave(ai.time[i]) === clave(t0))) : null;
  const im = ma ? ma.time.findIndex(t => t >= t0 - 1800) : -1;
  const hp = har?.puntos?.[l.id], hi24 = har ? har.horas.map(seg).map((t, i) => (t > t0 && t < t0 + 86400 ? i : -1)).filter(i => i >= 0) : [];
  const maxH = k => (hp && hi24.length ? Math.max(...hi24.map(i => hp[k][i] ?? 0)) : null);
  const proxima = dos.slice(0, 24).find(x => x.precip >= 0.1 && x.wetVotes * 2 >= x.rainModels);
  const hoy = dias[0], ll24 = W.lluviaPorModelo(sup.datos, t0 - 1800, t0 + 82800);
  return `<div class="ahora isla"><div class="cabeza">${icono(h.condition, deDia(h.time), 92)}<div><p class="grande">${grados(h.temp)}</p><p class="frase">${TEXTO[h.condition] ?? ''}</p></div></div>
      <p class="lead">${proxima ? (proxima === h ? 'Los modelos ven lluvia a esta hora.' : `Lluvia posible hacia las ${hora(proxima.time)}${dia(proxima.time) === 'Hoy' ? '' : ' de mañana'}.`) : 'Sin lluvia a la vista en 24 horas.'}</p>
      ${cifras([
    ['Lluvia 24 h', ll24.mm >= 0.1 ? mm(ll24.mm) : 'No', ll24.mm >= 0.1 ? 'mm' : '', `${ll24.votos} de ${ll24.modelos} modelos`],
    ['Viento', `${kmh(h.wind)}${flecha(h.dir, 15)}`, 'km/h', rumboLargo(h.dir) ? `del ${rumboLargo(h.dir)}` : ''],
    ['Rachas', kmh(h.gust), 'km/h', '', `con-color r${nivelRacha(h.gust)}`],
    ['Sensación', grados(h.feels), '', `quedan hoy ${grados(hoy.min)} a ${grados(hoy.max)}`],
  ])}
      <dl class="datos"><div><dt>Humedad</dt><dd>${ok(h.humidity) ? Math.round(h.humidity) : '–'}<small> %</small></dd></div>${ok(uv) ? `<div><dt>UV máximo hoy</dt><dd>${Math.round(uv)}</dd><p>${uvTexto(Math.round(uv))}</p></div>` : ''}${ia >= 0 ? `<div><dt>Calima</dt><dd class="texto">${calima(ai.dust[ia]) ?? '–'}</dd><p>${ok(ai.dust[ia]) ? Math.round(ai.dust[ia]) + ' µg/m³ de polvo' : ''}</p></div>` : ''}</dl></div>
    ${avisosHTML(av, ZONAS_AVISO[l.id] ?? ZONAS_AVISO[l.zona])}${calimaHTML(ai)}
    ${tarjeta('Hora a hora', `${tira(dos, deDia, true)}`)}
    ${proximos(dias, sup.datos, deDia, t0)}
    <h2 class="apartado">Más información</h2>
    ${e ? plegable('Medido cerca', `${e.nombre}: ${deci(e.temp)}° y viento de ${kmh(e.viento)} km/h, ${hace(seg(e.t))}`, `<div class="medidas"><div class="medida"><div><b>${e.nombre}</b><small>${miles(e.alt)} m, a ${deci(e.km)} km</small></div><span>${deci(e.temp)}°</span><span>${kmh(e.viento)} <small>km/h</small> ${flecha(e.dir, 12)}</span><span>${ok(e.lluvia24) ? mm(e.lluvia24) : '–'}<small> mm 24 h</small></span></div></div>`) : ''}
    ${dos.some(x => x.precip >= 0.1) ? plegable('Lluvia, 48 horas', `Hasta ${deci(Math.max(...dos.map(x => x.precip ?? 0)))} mm en una hora`, grafica({ t: dos.map(x => x.time), barras: true, min: 0, uni: 'mm', formato: v => deci(v), series: [{ nombre: 'Lluvia', v: dos.map(x => x.precip), clase: 's1' }] }) + '<p class="nota">Milímetros por hora.</p>') : ''}
    ${hp ? plegable('AEMET en alta resolución', `Próximas 24 h: ${grados(Math.min(...hi24.map(i => hp.temp[i])))} a ${grados(maxH('temp'))}, rachas de ${tramo(maxH('racha'), 10)} km/h`, `<dl class="datos tres"><div><dt>Racha máxima</dt><dd>${tramo(maxH('racha'), 10)}<small> km/h</small></dd></div><div><dt>Lluvia en 1 hora</dt><dd class="${maxH('lluvia') < 0.5 ? 'texto' : ''}">${maxH('lluvia') < 0.5 ? '&lt; 0,5 mm' : deci(maxH('lluvia')) + '<small> mm</small>'}</dd></div><div><dt>Temperatura</dt><dd>${grados(Math.min(...hi24.map(i => hp.temp[i])))} a ${grados(maxH('temp'))}</dd></div></dl><p class="nota">Modelo HARMONIE-AROME de 2,5 km, próximas 24 horas. AEMET lo publica por tramos, así que son valores aproximados. © AEMET.</p>`) : ''}
    ${im >= 0 ? mar(l, ma, im) : ''}
    ${ai && ai.dust.some(ok) ? plegable('Calima, próximos días', `${calima(ai.dust[ia]) ?? 'Sin dato'} ahora, ${calima(Math.max(...ai.dust.slice(ia, ia + 96).filter(ok))).toLowerCase()} como máximo en 4 días`, grafica({ t: ai.time.slice(ia, ia + 96), min: 0, max: Math.max(50, ...ai.dust.slice(ia, ia + 96).filter(ok)), cada: 24, uni: 'µg/m³', series: [{ nombre: 'Polvo', v: ai.dust.slice(ia, ia + 96), clase: 's3' }] }) + '<p class="nota">Polvo sahariano cerca del suelo, modelo CAMS de Copernicus. Desde unos 50 µg/m³ se suele notar.</p>') : ''}
    ${plegable('Sol', `Amanece a las ${hora(s.orto)} y anochece a las ${hora(s.ocaso)}`, `<div class="sol"><span>Amanece <b>${hora(s.orto)}</b></span><span>Anochece <b>${hora(s.ocaso)}</b></span></div>`)}
    <p class="pie">Mediana de ${h.models} modelos, vía Open-Meteo. Descargada ${hace(sup.bajado / 1000)}${sup.viejo ? ', sin conexión ahora' : ''}.</p>`;
}
const SEGUROS = 5;
function proximos(dias, runs, deDia, t0) {
  const ds = dias.filter(d => d.complete || d.key === clave(t0)).slice(0, 10), ult = ds.at(-1);
  const lo = Math.min(...ds.map(d => d.min)), hi = Math.max(...ds.map(d => d.max)), p = v => (v - lo) / Math.max(1, hi - lo) * 100;
  return tarjeta(`Próximos ${ds.length} días`, `<div class="dias">${ds.map((d, i) => {
    const ll = W.lluviaPorModelo(runs, d.hours[0].time, d.hours.at(-1).time), pr = Math.max(ll.mm ?? 0, d.precip);
    const c = pr >= 0.5 && !['tormenta', 'nieve'].includes(d.condition) ? (pr > 12 ? 'lluvia-fuerte' : pr > 2 ? 'lluvia' : 'llovizna') : d.condition;
    const agua = pr >= 0.5 ? `${mm(pr)} mm (${ll.votos}/${ll.modelos})` : ll.votos * 4 >= ll.modelos ? `Lluvia posible (${ll.votos}/${ll.modelos})` : ll.votos ? 'Lluvia poco probable' : 'Sin lluvia';
    return `${i === SEGUROS ? '<p class="tendencia">A partir de aquí es solo una tendencia</p>' : ''}<details${i >= SEGUROS ? ' class="lejos"' : ''}><summary class="dd"><b>${dia(d.hours[0].time, true)}</b>${icono(c, true, 34)}
      <span class="que"><strong>${TEXTO[c] ?? ''}</strong><small${pr >= 0.5 ? ' class="agua"' : ''}>${agua}</small><i class="barra-t"><i style="left:${p(d.min)}%;right:${100 - p(d.max)}%"></i></i></span>
      <span class="ra r${nivelRacha(d.gust)}" title="Racha máxima">${kmh(d.gust)}</span><span class="tt"><b>${grados(d.max)}</b><small>${grados(d.min)}</small></span></summary>${tira(d.hours, deDia)}</details>`;
  }).join('')}</div><p class="nota">El número en color es la racha máxima en km/h, y a la derecha van la máxima y la mínima. Entre paréntesis, cuántos modelos ven lluvia. Toca un día para verlo por horas. Hoy se cuenta con ${dias[0].hours[0].models} modelos; el último día, con ${ult.models}.</p>`);
}
const tramo = (v, a) => (ok(v) ? `${Math.round(v - a / 2)}–${Math.round(v + a / 2)}` : '–');

function mar(l, m, i) {
  const n = m.sea_level_height_msl, mareas = [];
  for (let k = Math.max(1, i); k < Math.min(n.length - 1, i + 26); k++) {
    if (![n[k - 1], n[k], n[k + 1]].every(ok)) continue;
    // Ajuste de una parábola para afinar la hora entre dos marcas.
    const den = n[k - 1] - 2 * n[k] + n[k + 1], dx = den ? 0.5 * (n[k - 1] - n[k + 1]) / den : 0;
    if (n[k] > n[k - 1] && n[k] >= n[k + 1]) mareas.push(['Pleamar', m.time[k] + dx * 3600]);
    if (n[k] < n[k - 1] && n[k] <= n[k + 1]) mareas.push(['Bajamar', m.time[k] + dx * 3600]);
  }
  const fut = mareas.filter(x => x[1] > ahora()).slice(0, 4);
  return plegable('Mar', `Olas de ${deci(m.wave_height[i])} m, agua a ${deci(m.sea_surface_temperature[i], 0)}°${fut[0] ? `, ${fut[0][0].toLowerCase()} a las ${hora(fut[0][1])}` : ''}`, `<dl class="datos tres"><div><dt>Olas</dt><dd>${deci(m.wave_height[i])}<small> m</small> ${flecha(m.wave_direction[i])}</dd><p>cada ${ok(m.wave_period[i]) ? Math.round(m.wave_period[i]) : '–'} s</p></div><div><dt>Agua</dt><dd>${deci(m.sea_surface_temperature[i], 0)}°</dd></div><div><dt>Máximo en 24 h</dt><dd>${deci(Math.max(...m.wave_height.slice(i, i + 24).filter(ok)))}<small> m</small></dd></div></dl>
    ${fut.length ? `<div class="mareas">${fut.map(([k, t]) => `<span>${k}<b>${hora(t)}</b></span>`).join('')}</div>` : ''}<p class="nota">Mar abierto frente a ${l.nombre}. Mareas calculadas por modelo, aproximadas: no sirven para navegar.</p>`);
}

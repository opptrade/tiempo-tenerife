import * as D from './datos.js';
import { ok, ahora, seg, hace, miles, deci, kmh, mm, flecha, grafica, fallo, cargando, $ } from './ui.js';

const MEDIDAS = {
  temp: { nombre: 'Temperatura', v: e => e.temp, txt: v => `${deci(v)}°`, uni: '' },
  viento: { nombre: 'Viento', v: e => e.viento, txt: v => kmh(v), uni: ' km/h' },
  lluvia: { nombre: 'Lluvia 24 h', v: e => e.lluvia24, txt: v => mm(v), uni: ' mm' },
  hum: { nombre: 'Humedad', v: e => e.hum, txt: v => Math.round(v), uni: ' %' },
};
const TRAMOS = { todas: ['Todas', 0, 9999], alta: ['Más de 1.500 m', 1500, 9999], media: ['500 a 1.500 m', 500, 1500], costa: ['Menos de 500 m', 0, 500] };

export async function estaciones(raiz) {
  raiz.innerHTML = cargando;
  const [est, iz, ob] = (await Promise.allSettled([D.publicado('estaciones'), D.publicado('izana'), D.observatorio()])).map(r => (r.status === 'fulfilled' ? r.value.datos : null));
  const lista = (est?.estaciones ?? []).filter(e => ahora() - seg(e.t) < 6 * 3600).map(e => ({ ...e, fuente: 'Cabildo de Tenerife' }));
  const u = iz?.serie?.at(-1);
  if (u) {
    const s = iz.serie.slice(-24);
    lista.push({ id: 'izana', nombre: 'Izaña', municipio: 'La Orotava', alt: 2371, t: u.t, temp: u.temp, hum: u.hum, viento: u.viento, dir: u.dir, racha: u.racha, lluvia24: s.length > 20 ? s.reduce((a, x) => a + (x.lluvia ?? 0), 0) : null, min: Math.min(...s.map(x => x.temp).filter(ok)), max: Math.max(...s.map(x => x.temp).filter(ok)), vientoMax: Math.max(...s.map(x => x.viento).filter(ok)), serie: s.map(x => [x.t, x.temp]), fuente: 'AEMET' });
  }
  (ob ?? []).forEach((o, i) => { if (ahora() - o.ultima.time < 10800) lista.push({ id: o.id, nombre: `Observatorio del Teide ${i + 1}`, municipio: 'Izaña', alt: 2400, t: new Date(o.ultima.time * 1000).toISOString(), ...o.ultima, serie: o.serie.filter((_, k) => k % 4 === 0).map(x => [new Date(x.time * 1000).toISOString(), x.temp]), fuente: 'Instituto de Astrofísica de Canarias' }); });
  if (!lista.length) { raiz.innerHTML = fallo('No hay datos recientes de las estaciones. Se vuelven a pedir cada 20 minutos.'); return; }
  let medida = D.preferencia('medida', 'temp'), tramo = 'todas', orden = 'alt';

  const pintar = () => {
    const m = MEDIDAS[medida], [, a, b] = TRAMOS[tramo];
    const v = lista.filter(e => e.alt >= a && e.alt < b && ok(m.v(e))).sort((x, y) => (orden === 'alt' ? y.alt - x.alt : m.v(y) - m.v(x)));
    const top = Math.max(...lista.map(m.v).filter(ok), medida === 'lluvia' ? 1 : 0), ext = (f, s) => lista.filter(e => ok(f(e))).sort((x, y) => s * (f(y) - f(x)))[0];
    const cal = ext(e => e.temp, 1), fri = ext(e => e.temp, -1), vie = ext(e => e.viento, 1), llu = ext(e => e.lluvia24, 1);
    const caja = (t, e, x) => (e ? `<div><dt>${t}</dt><dd>${x}</dd><p>${e.nombre}</p></div>` : '');
    raiz.innerHTML = `<div class="titulo"><h1>Estaciones</h1><p>${lista.length} estaciones midiendo. Última lectura ${hace(Math.max(...lista.map(e => seg(e.t))))}</p></div>
      <dl class="datos extremos">${caja('Más calor', cal, deci(cal?.temp) + '°')}${caja('Más frío', fri, deci(fri?.temp) + '°')}${caja('Más viento', vie, kmh(vie?.viento) + '<small> km/h</small>')}${llu && llu.lluvia24 >= 0.1 ? caja('Más lluvia 24 h', llu, mm(llu.lluvia24) + '<small> mm</small>') : '<div><dt>Lluvia 24 h</dt><dd class="texto">Nada</dd><p>en ninguna estación</p></div>'}</dl>
      <div class="segmentos" role="group" aria-label="Medida">${Object.entries(MEDIDAS).map(([k, x]) => `<button data-m="${k}" aria-pressed="${k === medida}">${x.nombre}</button>`).join('')}</div>
      <div class="fichas" role="group" aria-label="Altitud">${Object.entries(TRAMOS).map(([k, x]) => `<button data-t="${k}" aria-pressed="${k === tramo}">${x[0]}</button>`).join('')}<button data-o aria-pressed="${orden !== 'alt'}">Mayor a menor</button></div>
      <div class="lista-est">${v.map(e => `<details name="est"><summary><span class="nom"><b>${e.nombre}</b><small>${miles(e.alt)} m${ahora() - seg(e.t) > 5400 ? `, ${hace(seg(e.t))}` : ''}</small></span><i class="medidor"><i style="width:${Math.max(2, m.v(e) / Math.max(1e-6, top) * 100)}%"></i></i><span class="val">${m.txt(m.v(e))}<small>${m.uni}</small>${medida === 'viento' ? flecha(e.dir, 12) : ''}</span></summary><div data-det="${e.id}"></div></details>`).join('') || '<p class="vacio-corto">Ninguna estación de esta zona da este dato ahora.</p>'}</div>
      <p class="pie">Fuentes: Cabildo de Tenerife (CC BY), AEMET e Instituto de Astrofísica de Canarias. Datos sin revisar.</p>`;
  };
  raiz.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.m) { medida = b.dataset.m; D.recordar('medida', medida); } else if (b.dataset.t) tramo = b.dataset.t; else if ('o' in b.dataset) orden = orden === 'alt' ? 'valor' : 'alt'; else return;
    pintar();
  };
  raiz.addEventListener('toggle', e => {
    if (!e.target.open || !e.target.closest('.lista-est')) return;
    const c = $('[data-det]', e.target), s = lista.find(x => String(x.id) === c.dataset.det);
    c.innerHTML = `<dl class="datos"><div><dt>Temperatura</dt><dd>${deci(s.temp)}°</dd><p>${ok(s.min) ? `24 h: ${deci(s.min)}° a ${deci(s.max)}°` : ''}</p></div><div><dt>Viento</dt><dd>${kmh(s.viento)}<small> km/h</small> ${flecha(s.dir)}</dd><p>${ok(s.vientoMax) ? `máx. 24 h: ${kmh(s.vientoMax)}` : ''}</p></div><div><dt>Lluvia 24 h</dt><dd>${mm(s.lluvia24)}<small> mm</small></dd></div></dl>
      ${s.serie?.length > 5 ? grafica({ t: s.serie.map(x => seg(x[0])), series: [{ nombre: 'Temperatura', v: s.serie.map(x => x[1]), clase: 's3' }], alto: 110, uni: '°C', formato: (n, d) => (d ? deci(n) : Math.round(n)) }) : ''}<p class="nota">${s.municipio}. ${s.fuente}, ${hace(seg(s.t))}.</p>`;
  }, true);
  pintar();
}

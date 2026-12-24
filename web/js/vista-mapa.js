import * as D from './datos.js';
import { $, ok, ahora, seg, hora, dia, kmh, deci, mm, hace, grados } from './ui.js';

const WMS = 'https://view.eumetsat.int/geoserver/wms';
const CAPAS = {
  satelite: { nombre: 'Satélite' }, racha: { nombre: 'Rachas', uni: 'km/h' }, viento: { nombre: 'Viento', uni: 'km/h' },
  lluvia: { nombre: 'Lluvia', uni: 'mm/h' }, nubes: { nombre: 'Nubes' }, temp: { nombre: 'Temperatura', uni: '°C' },
};
const VIENTO = [['#ebf5f5', '0'], ['#96d7cd', '15'], ['#5ab48c', '30'], ['#e1c84b', '45'], ['#eb8737', '60'], ['#cd3c41', '80'], ['#8c2d82', '110']];
const LEYENDAS = {
  viento: VIENTO, racha: VIENTO,
  lluvia: [['#96cdf0', '0,5'], ['#55a5e6', '1'], ['#2d73d2', '3'], ['#414bbe', '7'], ['#8c3cb4', '15'], ['#cd3c82', '30']],
  temp: [['#e1eefa', '0'], ['#78b9eb', '4'], ['#4696d7', '8'], ['#3cafa5', '12'], ['#78be5f', '16'], ['#e1cd50', '20'], ['#f0a03c', '24'], ['#e26437', '28']],
};
const TF = [[27.97, -16.96], [28.62, -16.08]], CAN = [[27.4, -18.4], [29.6, -13.2]], SAT = [[23.5, -21.5], [33.5, -10]];
let mapa = null, reloj = null;

export function pararMapa() { clearInterval(reloj); reloj = null; }

export async function vistaMapa(raiz, lugares) {
  pararMapa();
  if (mapa) { mapa.remove(); mapa = null; }
  raiz.innerHTML = `<div class="mapa-caja"><div id="mapa"></div>
    <div class="segmentos flota" role="group" aria-label="Capa">${Object.entries(CAPAS).map(([k, c]) => `<button data-c="${k}">${c.nombre}</button>`).join('')}</div>
    <div class="zooms"><button data-z="tf">Tenerife</button><button data-z="can">Canarias</button><button data-e aria-pressed="true">Medidas</button></div>
    <div class="mando mapa-mando"><div id="leyenda"></div><div class="fila"><button class="play" id="play" aria-label="Reproducir"></button><input type="range" id="cuadro" min="0" value="0" step="1" aria-label="Hora del mapa"><output id="cual"></output></div><p class="nota" id="origen"></p></div></div>`;
  const [har, est, iz, ob, fle] = (await Promise.allSettled([D.publicado('harmonie', 20), D.publicado('estaciones'), D.publicado('izana'), D.observatorio(), D.publicado('flechas', 20)])).map(r => (r.status === 'fulfilled' ? r.value.datos : null));
  if (!$('#mapa')) return;
  mapa = L.map('mapa', { zoomControl: false, attributionControl: false, minZoom: 6, maxZoom: 13, zoomSnap: 0.25, maxBounds: [[24, -21], [33, -10.5]], maxBoundsViscosity: 0.8 });
  mapa.createPane('capa').style.zIndex = 250; mapa.createPane('flechas').style.zIndex = 270; mapa.getPane('flechas').style.pointerEvents = 'none'; mapa.createPane('costa').style.zIndex = 260;
  L.imageOverlay('img/relieve-can.webp', CAN, { pane: 'tilePane' }).addTo(mapa);
  L.imageOverlay('img/relieve-tf.webp', TF, { pane: 'tilePane' }).addTo(mapa);
  L.imageOverlay('img/costa.svg', CAN, { pane: 'costa' }).addTo(mapa);
  const encuadrar = b => mapa.fitBounds(b, { paddingTopLeft: [4, 70], paddingBottomRight: [4, 150], animate: false });
  encuadrar(TF);

  let rosa = null;
  let capa = D.preferencia('capa', 'satelite'), cuadros = [], idx = 0, encima = null, turno = 0;
  const medidas = L.layerGroup().addTo(mapa);
  const puntos = (est?.estaciones ?? []).filter(e => ahora() - seg(e.t) < 7200);
  const u = iz?.serie?.at(-1);
  if (u) puntos.push({ nombre: 'Izaña', lat: 28.309, lon: -16.4994, alt: 2371, t: u.t, temp: u.temp, viento: u.viento, dir: u.dir, lluvia24: null, fijo: true });
  else if (ob?.[0]) puntos.push({ nombre: 'Observatorio', lat: 28.3, lon: -16.51, alt: 2400, t: new Date(ob[0].ultima.time * 1000).toISOString(), ...ob[0].ultima, fijo: true });
  let conMedidas = true;
  const pintaMedidas = () => {
    medidas.clearLayers();
    if (!conMedidas) return;
    const k = { viento: 'viento', racha: 'viento', lluvia: 'lluvia24' }[capa] ?? 'temp', puestos = [];
    // Se colocan de más alta a más baja y se saltan las que taparían a otra.
    for (const e of [...puntos].sort((a, b) => b.alt - a.alt)) {
      if (!ok(e[k])) continue;
      const p = mapa.latLngToContainerPoint([e.lat, e.lon]);
      if (puestos.some(q => Math.abs(q.x - p.x) < 38 && Math.abs(q.y - p.y) < 24)) continue;
      puestos.push(p);
      const txt = k === 'temp' ? grados(e.temp) : k === 'viento' ? kmh(e.viento) : mm(e.lluvia24);
      L.marker([e.lat, e.lon], { icon: L.divIcon({ className: 'chapa' + (e.alt >= 2000 ? ' alta' : ''), html: `<span>${txt}</span>`, iconSize: [36, 22] }), title: e.nombre })
        .bindPopup(`<b>${e.nombre}</b><br>${e.alt} m, ${hace(seg(e.t))}<br>${deci(e.temp)} °C, viento ${kmh(e.viento)} km/h${ok(e.lluvia24) ? `<br>Lluvia 24 h: ${mm(e.lluvia24)} mm` : ''}`).addTo(medidas);
    }
  };
  mapa.on('zoomend moveend', pintaMedidas);

  const preparar = () => {
    if (capa === 'satelite') {
      const fin = Math.floor((ahora() - 1500) / 600) * 600;
      cuadros = Array.from({ length: 13 }, (_, i) => fin - (12 - i) * 1200).map(t => ({
        t, url: `${WMS}?service=WMS&version=1.3.0&request=GetMap&layers=mtg_fd:rgb_geocolour&styles=&format=image/jpeg&crs=EPSG:3857&bbox=${mercator(SAT)}&width=800&height=776&time=${new Date(t * 1000).toISOString().slice(0, 19)}Z`,
        caja: SAT, op: 1,
      }));
      idx = cuadros.length - 1;
    } else {
      cuadros = (har?.horas ?? []).map(h => ({ t: seg(h), url: `data/mapas/${capa}-${h.slice(0, 13).replace(/[-T]/g, '')}.webp`, caja: har.caja, op: capa === 'nubes' ? 0.95 : 0.85 }));
      idx = Math.max(0, cuadros.findIndex(c => c.t >= ahora() - 1800));
    }
    $('#cuadro').max = Math.max(0, cuadros.length - 1);
    raiz.querySelectorAll('[data-c]').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === capa));
    const ley = LEYENDAS[capa];
    $('#leyenda').innerHTML = ley ? `<div class="escala"><span>${CAPAS[capa].uni}</span>${ley.map(([c, v]) => `<i style="background:${c}"></i><b>${v}</b>`).join('')}</div>` : '';
    $('#origen').textContent = !cuadros.length ? 'Este mapa no está disponible ahora. Prueba dentro de un rato.' : capa === 'satelite' ? 'Imagen real del satélite Meteosat, © EUMETSAT. De noche las nubes salen azuladas y las luces son las de los pueblos.' : `Previsión de HARMONIE-AROME, © AEMET. Los números son medidas de estaciones${{ racha: ' (viento medio, no racha)', viento: ' (viento medio)', lluvia: ' (lluvia en 24 h)' }[capa] ?? ''}.`;
    if (encima) { mapa.removeLayer(encima); encima = null; }
    poner(idx); pintaMedidas();
  };
  // Cambia de cuadro solo cuando la imagen nueva ya está descargada, para que no parpadee.
  const poner = async i => {
    idx = i;
    const c = cuadros[i], mio = ++turno;
    if (!c) { $('#cual').textContent = ''; return; }
    $('#cuadro').value = i;
    $('#cuadro').style.setProperty('--p', `${i / Math.max(1, cuadros.length - 1) * 100}%`);
    $('#cual').innerHTML = `<b>${hora(c.t)}</b> ${dia(c.t, true)}`;
    flechas(c.t);
    const im = new Image();
    im.src = c.url;
    try { await im.decode(); } catch { if (mio === turno && capa === 'satelite') $('#origen').textContent = 'Esta imagen del satélite no ha llegado. Prueba otra hora.'; return; }
    if (mio !== turno || !mapa) return;
    if (encima) encima.setUrl(c.url).setOpacity(c.op); else encima = L.imageOverlay(c.url, c.caja, { pane: 'capa', opacity: c.op, className: capa === 'satelite' ? '' : 'prevision' }).addTo(mapa);
  };
  // Hacia dónde sopla el viento, una flecha cada 0,2°. El tamaño va con el zoom.
  const flechas = t => {
    if (rosa) { mapa.removeLayer(rosa); rosa = null; }
    const fila = (capa === 'viento' || capa === 'racha') && fle?.horas?.[new Date(t * 1000).toISOString().slice(0, 13) + ':00:00Z'];
    if (!fila) return;
    const { lons, lats } = fle, an = lons.length, o = lons[0] - 0.1, n = lats[0] + 0.1, w = an * 0.2, h = lats.length * 0.2;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${an * 100} ${lats.length * 100}`); svg.setAttribute('preserveAspectRatio', 'none');
    svg.innerHTML = fila.map((g, i) => (ok(g) ? `<path transform="translate(${(i % an) * 100 + 50} ${Math.floor(i / an) * 100 + 50}) rotate(${g})" d="M0 24V-22M-11 -9L0 -23L11 -9"/>` : '')).join('');
    rosa = L.svgOverlay(svg, [[n - h, o], [n, o + w]], { pane: 'flechas', className: 'flechas', opacity: 1 }).addTo(mapa);
  };
  const boton = p => { $('#play').innerHTML = p ? '<svg viewBox="0 0 20 20" width="18" height="18"><path d="M6 4h3v12H6zM11 4h3v12h-3z" fill="currentColor"/></svg>' : '<svg viewBox="0 0 20 20" width="18" height="18"><path d="M6 3.5l11 6.500-11 6.500z" fill="currentColor"/></svg>'; $('#play').setAttribute('aria-label', p ? 'Parar' : 'Reproducir'); };
  const parar = () => { pararMapa(); boton(false); };
  $('#play').onclick = () => {
    if (reloj) { parar(); return; }
    boton(true);
    cuadros.forEach(c => { new Image().src = c.url; });
    reloj = setInterval(() => poner((idx + 1) % cuadros.length), capa === 'satelite' ? 550 : 450);
  };
  $('#cuadro').oninput = e => { parar(); poner(+e.target.value); };
  raiz.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c) { capa = b.dataset.c; D.recordar('capa', capa); parar(); preparar(); b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }
    if (b.dataset.z) encuadrar(b.dataset.z === 'tf' ? TF : [[27.6, -18.2], [29.45, -13.35]]);
    if ('e' in b.dataset) { conMedidas = !conMedidas; b.setAttribute('aria-pressed', conMedidas); pintaMedidas(); }
  };
  boton(false); preparar();
}

function mercator([[s, o], [n, e]]) {
  const R = 6378137, x = g => R * g * Math.PI / 180, y = g => R * Math.log(Math.tan(Math.PI / 4 + g * Math.PI / 360));
  return [x(o), y(s), x(e), y(n)].map(v => v.toFixed(0)).join();
}

import * as D from './datos.js';
import * as M from './montana.js';
import { ok, ahora, seg, dia, h2, miles, grados, deci, clave, hace, grafica, tarjeta, fallo, cargando } from './ui.js';

const COTAS = [3715, 3555, 3000, 2718, 2371, 2150];
const NOMBRES = { 3715: 'Pico', 3555: 'La Rambleta', 3000: '', 2718: 'Guajara', 2371: 'Izaña', 2150: 'Las Cañadas' };

export async function nieve(raiz) {
  raiz.innerHTML = cargando;
  const [alt, iz, cal] = (await Promise.allSettled([D.altura(), D.publicado('izana'), D.fijo('calibracion.json')])).map(r => (r.status === 'fulfilled' ? r.value : null));
  if (!alt) { raiz.innerHTML = fallo('No se ha podido bajar la previsión de nieve. Comprueba la conexión.'); return; }
  const runs = alt.datos, ini = Math.floor(ahora() / 21600) * 21600;
  const filas = COTAS.map(z => ({ z, b: M.nievePorTramos(runs, z, cal, ini, 48), s: M.serie(runs, z, cal).filter(h => h.time > ahora() - 1800) }));
  const alta = filas[0].s.filter(h => h.time < ahora() + 7 * 86400), dias = new Map();
  filas[0].s.forEach(h => { const k = clave(h.time); dias.set(k, [...(dias.get(k) ?? []), h]); });
  const pico = alta.reduce((a, h) => a + (h.nieve ?? 0), 0);
  const primera = alta.find(h => h.nieve >= 0.05) ?? alta.find(h => h.nieve > 0), alguno = alta.map(h => h.nieveModelos.filter(v => v >= 0.05).length / h.modelos);
  const prob = Math.max(0, ...alguno), suelo = iz?.datos.serie.filter(x => ok(x.nieve)).at(-1);
  const hielo = alta.filter(h => h.cencellada), helada = filas.at(-1).s.filter(h => h.temp <= 0 && h.time < ahora() + 7 * 86400);
  const titular = pico >= 0.5 ? `${deci(pico, pico < 10 ? 1 : 0)} cm en el Pico en 7 días` : prob >= 0.25 ? 'Nieve poco probable' : 'Sin nieve a la vista';
  const sub = pico >= 0.5 ? `Empezaría ${dia(primera.time).toLowerCase()} hacia las ${h2(primera.time)} h. Los modelos dan ${deci(Math.min(...rangoTotal(alta)))} a ${deci(Math.max(...rangoTotal(alta)))} cm.` : prob >= 0.25 ? 'Algún modelo da algo de nieve en el Pico, pero la mayoría no.' : 'Ningún grupo de modelos da nieve en el Teide en los próximos 7 días.';
  const muestra = alta.filter((_, i) => i % 3 === 0);
  raiz.innerHTML = `<div class="titulo nieve"><h1>${titular}</h1><p>${sub}</p></div>
    ${suelo ? `<p class="destacado">Nieve en el suelo en Izaña: <b>${suelo.nieve} cm</b>, ${hace(seg(suelo.t))}</p>` : ''}
    ${tarjeta('Nieve nueva por altitud, 48 h', `<div class="rejilla-caja"><table class="rejilla"><thead><tr><th>Altitud</th>${filas[0].b.map((b, i) => `<th>${i === 0 || h2(b.desde) < '06' ? `<b>${dia(b.desde, true).split(' ')[0]}</b>` : '<b>&nbsp;</b>'}${h2(b.desde)}–${h2(b.desde + 21600)}</th>`).join('')}</tr></thead><tbody>${filas.map(f => `<tr><th>${miles(f.z)} m<small>${NOMBRES[f.z]}</small></th>${f.b.map(b => `<td class="n${nivel(b.cm)}">${!ok(b.cm) ? '–' : b.cm < 0.1 ? '0' : deci(b.cm)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="nota">Centímetros en tramos de 6 horas, hora canaria. Se calcula con la temperatura y la humedad de cada altitud y 1 mm de agua como 0,7 cm de nieve; el viento puede acumular mucho más en unos sitios que en otros.</p>`)}
    ${tarjeta('Nieve, próximos 10 días', `<table class="tabla-dias"><thead><tr><th>En cm</th><th>Pico</th><th>Izaña</th><th>Cañadas</th><th>0 °C mín.</th></tr></thead><tbody>${[...dias.values()].filter(x => x.length > 6).slice(0, 10).map(x => {
    const k = clave(x[0].time), por = z => filas.find(f => f.z === z).s.filter(h => clave(h.time) === k);
    const cm = z => por(z).reduce((a, h) => a + (h.nieve ?? 0), 0), ceros = x.map(h => h.cero).filter(ok);
    return `<tr><th>${dia(x[0].time, true)}</th>${[3715, 2371, 2150].map(z => celda(cm(z))).join('')}<td>${ceros.length ? miles(Math.round(Math.min(...ceros) / 100) * 100) + ' m' : '–'}</td></tr>`;
  }).join('')}</tbody></table><p class="nota">Desde el sexto día es solo una tendencia.</p>`)}
    ${tarjeta('Isoterma de 0 °C', grafica({ t: muestra.map(h => h.time), cada: 24, alto: 170, uni: 'm', formato: (v, d) => (d ? miles(Math.round(v / 50) * 50) : (v / 1000).toString().replace('.', ',')), refs: [{ v: 3715, nombre: 'Pico, 3.715 m', incluir: true }, { v: 2150, nombre: 'Las Cañadas, 2.150 m', incluir: true }], series: [{ nombre: 'Isoterma 0 °C', v: muestra.map(h => h.cero), clase: 's1' }] }) + '<p class="nota">Por encima de la línea hiela al aire libre. La nieve suele llegar unos 200 o 300 m más abajo.</p>', { extra: 'miles de metros' })}
    ${tarjeta('Hielo', `<ul class="ventanas"><li><b>Cencellada en el Pico</b><span>${hielo.length ? `Posible ${dia(hielo[0].time).toLowerCase()} desde las ${h2(hielo[0].time)} h` : 'No se espera en 7 días'}</span></li><li><b>Heladas en Las Cañadas</b><span>${helada.length ? `${dia(helada[0].time)} hacia las ${h2(helada[0].time)} h, mínima ${grados(Math.min(...helada.map(h => h.temp)))}` : 'No se esperan en 7 días'}</span></li></ul><p class="nota">En hondonadas de Las Cañadas puede helar aunque el aire esté por encima de cero.</p>`)}
    <p class="pie">Mediana de ${runs.length} modelos, vía Open-Meteo. Descargada ${hace(alt.bajado / 1000)}${alt.viejo ? ', sin conexión ahora' : ''}. Nieve medida: AEMET, Izaña.</p>`;
}
// Total de cada modelo, solo con los que cubren todo el periodo.
const rangoTotal = s => s[0].cuales.filter(m => s.every(h => h.cuales.includes(m))).map(m => s.reduce((a, h) => a + (h.nieveModelos[h.cuales.indexOf(m)] ?? 0), 0));
const nivel = v => (!ok(v) || v < 0.1 ? 0 : v < 1 ? 1 : v < 5 ? 2 : v < 15 ? 3 : 4);
const celda = v => (v < 0.1 ? '<td class="cero">0</td>' : `<td>${deci(v, v < 10 ? 1 : 0)}</td>`);

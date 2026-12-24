// El corte de la isla: costa norte, Teide, Guajara y costa sur, con el tiempo de la hora elegida.
import { grados, kmh, miles, ok } from './ui.js';

const W = 390, H = 340, ZMIN = 500, ZMAX = 4750;
const y = z => H - 14 - (H - 40) * (Math.min(ZMAX, z) - ZMIN) / (ZMAX - ZMIN);
const mezcla = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
const rgb = c => `rgb(${c})`;

// Cielo según la altura del sol, en grados: [altura, arriba, medio, horizonte]
const CIELOS = [
  [-18, [9, 17, 33], [16, 30, 52], [28, 46, 70]], [-8, [17, 32, 62], [44, 60, 96], [98, 88, 112]],
  [-2, [36, 64, 108], [122, 112, 140], [226, 146, 104]], [4, [62, 116, 172], [142, 172, 198], [244, 194, 142]],
  [14, [52, 128, 196], [112, 176, 222], [190, 220, 234]], [40, [36, 112, 188], [88, 160, 218], [168, 210, 234]],
];
function cielo(sol, gris) {
  let i = CIELOS.findIndex(c => c[0] >= sol);
  if (i < 0) i = CIELOS.length - 1;
  const b = CIELOS[i], a = CIELOS[Math.max(0, i - 1)], k = i && b[0] !== a[0] ? Math.max(0, (sol - a[0]) / (b[0] - a[0])) : 0;
  const luz = Math.max(0, Math.min(1, (sol + 8) / 20)), nublado = mezcla([22, 30, 42], [150, 166, 180], luz);
  return [1, 2, 3].map(n => mezcla(mezcla(a[n], b[n], Math.min(1, k)), nublado, gris * 0.85));
}

const azar = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const ESTRELLAS = Array.from({ length: 60 }, (_, i) => `<circle cx="${(azar(i) * W).toFixed(1)}" cy="${(azar(i + 99) * 190).toFixed(1)}" r="${(0.4 + azar(i + 7) * 0.8).toFixed(2)}" opacity="${(0.35 + azar(i + 31) * 0.65).toFixed(2)}"/>`).join('');

function banco(z, alfa, grosor, semilla, ancho = 1) {
  let s = '';
  for (let i = 0; i < 9; i++) {
    const cx = (i + azar(semilla + i) * 0.8) * W / 8.5 * ancho, r = grosor * (0.7 + azar(semilla + i * 3) * 0.6);
    s += `<ellipse cx="${cx.toFixed(0)}" cy="${(y(z) + r * 0.55 + azar(semilla + i * 5) * 5).toFixed(1)}" rx="${(38 + azar(semilla + i * 7) * 26).toFixed(0)}" ry="${r.toFixed(1)}"/>`;
  }
  return `<g opacity="${alfa.toFixed(2)}">${s}</g>`;
}

// Sol y luna cruzan el cielo de izquierda a derecha y salen por detrás de la montaña.
const enCielo = p => [W / 2 + Math.max(-1.1, Math.min(1.1, p.horario / 100)) * 178, 206 - 160 * Math.sin(Math.max(-20, Math.min(90, p.altura * 1.7)) * Math.PI / 180)];
function faseLuna(angulo, r) {
  const a = angulo <= 180 ? angulo : 360 - angulo, rx = Math.abs(Math.cos(a * Math.PI / 180)) * r;
  return `<path${angulo > 180 ? ' transform="scale(-1 1)"' : ''} d="M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${rx.toFixed(2)} ${r} 0 0 ${a < 90 ? 0 : 1} 0 ${-r}Z" fill="#fdf6e0"/>`;
}

// Todo lo que cambia con la luz va en variables del SVG: así la animación solo mueve colores y astros, sin redibujar.
export function luz(svg, h, astros) {
  const { sol, luna } = astros, tapado = ok(h.nubesEncima) ? h.nubesEncima / 100 : 0;
  const [a, b, c] = cielo(sol.altura, tapado), k = Math.max(0, Math.min(1, (sol.altura + 6) / 16)), claro = 1 - tapado;
  const [sx, sy] = enCielo(sol), [lx, ly] = enCielo(luna), noche = Math.max(0, Math.min(1, (-2 - sol.altura) / 8));
  const v = {
    c1: rgb(a), c2: rgb(b), c3: rgb(c), r1: rgb(mezcla([20, 25, 33], [92, 74, 62], k)), r2: rgb(mezcla([13, 18, 25], [56, 62, 52], k)),
    nb: rgb(mezcla([86, 100, 122], [250, 251, 252], k)), ns: rgb(mezcla([128, 146, 170], [244, 248, 251], k)),
    es: (noche * claro).toFixed(2), so: (sol.altura > -6 ? 1 - tapado * 0.8 : 0).toFixed(2), lo: ((0.25 + 0.75 * noche) * (1 - tapado * 0.75)).toFixed(2),
  };
  for (const n in v) svg.style.setProperty('--' + n, v[n]);
  svg.querySelector('#sol').setAttribute('transform', `translate(${sx.toFixed(1)} ${sy.toFixed(1)})`);
  svg.querySelector('#luna').setAttribute('transform', `translate(${lx.toFixed(1)} ${ly.toFixed(1)})`);
}

export function escena(perfil, h, marcas, elegida, astros) {
  // Solo los 24 km centrales: con la isla entera el Teide parecería una aguja.
  const x = i => (i - 45) / 145 * W;
  const tapado = ok(h.nubesEncima) ? h.nubesEncima / 100 : 0;
  const borde = perfil.z.map((z, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(Math.max(z, ZMIN - 200)).toFixed(1)}`).join('');
  const tierra = `${borde}L${x(perfil.z.length - 1)} ${H}L${x(0)} ${H}Z`;
  const nieveSuelo = h.sueloNieve ? `<path d="${tierra}" style="fill:var(--ns)" clip-path="url(#sobreNieve)"/>` : '';
  let capas = '';
  if (h.mar?.techo) capas += banco(h.mar.techo, 0.55, 17, 3) + banco(h.mar.techo - 130, 0.95, 24, 11);
  const altas = tapado > 0.15 ? banco(4500, tapado * 0.75, 15, 21) + (tapado > 0.6 ? banco(4050, tapado * 0.6, 17, 41) : '') : '';
  const niebla = h.dentro * 2 >= h.modelos ? `<g filter="url(#difuso)" style="fill:var(--nb)">${banco(elegida + 200, 0.6, 26, 61)}${banco(elegida - 150, 0.55, 24, 71)}</g>` : '';
  const lluvia = h.precip >= 0.1
    ? `<g stroke="${h.nieve > 0.03 ? '#fff' : '#bfe0f7'}" stroke-width="${h.nieve > 0.03 ? 2.6 : 1.3}" stroke-linecap="round" opacity=".7">${Array.from({ length: Math.min(70, 22 + h.precip * 14) }, (_, i) => {
      const px = azar(i) * W, py = 60 + azar(i + 50) * 210; return h.nieve > 0.03 ? `<path d="M${px.toFixed(0)} ${py.toFixed(0)}h.01"/>` : `<path d="M${px.toFixed(0)} ${py.toFixed(0)}l-3 9"/>`;
    }).join('')}</g>` : '';
  const cero = h.cero && h.cero < 4600 ? `<g class="cota"><line x1="0" x2="${W}" y1="${y(h.cero)}" y2="${y(h.cero)}"/><text x="${W - 12}" y="${y(h.cero) - 5}" text-anchor="end">0 °C a ${miles(Math.round(h.cero / 50) * 50)} m</text></g>` : '';
  const astro = `<g fill="#fff" style="opacity:var(--es)">${ESTRELLAS}</g>
    <g id="luna" style="opacity:var(--lo)"><circle r="30" fill="#dfe8ff" opacity=".1"/><circle r="13" fill="#8d9bb5" opacity=".28"/>${faseLuna(astros.fase, 13)}</g>
    <g id="sol" style="opacity:var(--so)"><circle r="44" fill="#fff3cf" opacity=".16"/><circle r="28" fill="#fff3cf" opacity=".22"/><circle r="17" fill="#fff0c0"/></g>`;
  const puntos = marcas.map(m => {
    const sel = m.alt === elegida, py = y(m.alt), px = x(m.i), lado = m.lado === 'izq' ? -1 : 1;
    const tx = m.tx, ty = y(m.alt) + (m.dy ?? 0);
    const ancla = `text-anchor="${lado > 0 ? 'start' : 'end'}"`;
    // El punto elegido ya sale en grande arriba: aquí basta con su nombre.
    return `<g class="marca${sel ? ' sel' : ''}" data-alt="${m.id}" role="button" tabindex="0" aria-label="${m.nombre}, ${m.alt} metros, ${grados(m.temp)}, viento de ${kmh(m.viento)} kilómetros por hora">
      <path d="M${px.toFixed(1)} ${py.toFixed(1)}L${tx - lado * 4} ${ty}" class="guia"/>${sel ? `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="10" class="halo"/>` : ''}<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${sel ? 6 : 4}"/>
      <rect x="${lado > 0 ? tx - 6 : tx - 94}" y="${ty - 22}" width="100" height="44" rx="10" class="toque"/>
      <text x="${tx}" y="${ty + 1}" ${ancla}>${sel ? '' : `<tspan class="t">${grados(m.temp)}</tspan>`}<tspan dx="${sel ? 0 : 6}" class="n">${m.nombre}</tspan></text>
      <text x="${tx}" y="${ty + 15}" ${ancla} class="v">${kmh(m.viento)} km/h</text></g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" role="group" aria-label="Corte de Tenerife de norte a sur con la previsión por altitud">
    <defs><linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--c1)"/><stop offset=".55" style="stop-color:var(--c2)"/><stop offset="1" style="stop-color:var(--c3)"/></linearGradient>
    <linearGradient id="roca" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--r1)"/><stop offset=".62" style="stop-color:var(--r2)"/></linearGradient>
    <filter id="difuso" x="-10%" y="-60%" width="120%" height="220%"><feGaussianBlur stdDeviation="7"/></filter>
    ${h.sueloNieve ? `<clipPath id="sobreNieve"><rect x="-30" y="0" width="${W + 60}" height="${y(h.sueloNieve)}"/></clipPath>` : ''}</defs>
    <rect y="-120" width="${W}" height="121" style="fill:var(--c1)"/><rect width="${W}" height="${H}" fill="url(#cielo)"/>${astro}<g filter="url(#difuso)" style="fill:var(--nb)">${altas}</g>
    <path d="${tierra}" fill="url(#roca)"/>${nieveSuelo}<g filter="url(#difuso)" style="fill:var(--nb)">${capas}</g>${niebla}${lluvia}${cero}${puntos}
    <text x="12" y="${H - 6}" class="lado">Norte</text><text x="${W - 12}" y="${H - 6}" text-anchor="end" class="lado">Sur</text></svg>`;
}

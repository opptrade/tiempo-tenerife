// Piezas comunes: textos, formatos, iconos y gráficas.
export const ok = v => typeof v === 'number' && Number.isFinite(v);
export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const TZ = 'Atlantic/Canary';
const f = o => new Intl.DateTimeFormat('es-ES', { timeZone: TZ, ...o });
const fHora = f({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), fH = f({ hour: '2-digit', hourCycle: 'h23' });
const fDia = f({ weekday: 'long' }), fCorto = f({ weekday: 'short' }), fNum = f({ day: 'numeric' }), fMes = f({ day: 'numeric', month: 'long' });
const fClave = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const d = t => new Date(t * 1000);
export const ahora = () => Date.now() / 1000;
export const seg = iso => Date.parse(iso) / 1000;
export const hora = t => fHora.format(d(t));
export const h2 = t => fH.format(d(t));
export const clave = t => fClave.format(d(t));
export const mayus = s => s.charAt(0).toUpperCase() + s.slice(1);
export function dia(t, corto) {
  const k = clave(t);
  if (k === clave(ahora())) return 'Hoy';
  if (k === clave(ahora() + 86400)) return corto ? 'Mañ.' : 'Mañana';
  return corto ? mayus(fCorto.format(d(t)).replace('.', '')) + ' ' + fNum.format(d(t)) : mayus(fDia.format(d(t))) + ' ' + fNum.format(d(t));
}
export const fecha = t => fMes.format(d(t));
export function hace(t) {
  const m = Math.round((ahora() - t) / 60);
  if (m < 2) return 'ahora mismo';
  if (m < 60) return `hace ${m} min`;
  if (m < 1440) return `hace ${Math.round(m / 60)} h`;
  return `hace ${Math.round(m / 1440)} días`;
}

export const miles = v => Math.round(v).toLocaleString('es-ES', { useGrouping: 'always' });
export const grados = v => (ok(v) ? `${Math.round(v) === 0 ? 0 : Math.round(v)}°`.replace('-', '−') : '–');
export const deci = (v, n = 1) => (ok(v) ? v.toFixed(n).replace('.', ',').replace('-', '−') : '–');
export const kmh = v => (ok(v) ? String(Math.round(v * 3.6)) : '–');
export const mm = v => (!ok(v) ? '–' : v < 0.1 ? '0' : v < 10 ? deci(v) : String(Math.round(v)));
export const rumbo = g => (ok(g) ? ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(g / 45) % 8] : '');
const RUMBOS = { N: 'norte', NE: 'nordeste', E: 'este', SE: 'sudeste', S: 'sur', SO: 'sudoeste', O: 'oeste', NO: 'noroeste' };
export const rumboLargo = g => RUMBOS[rumbo(g)] ?? '';
// La flecha señala hacia dónde va el viento.
export const flecha = (g, t = 14) => (ok(g) ? `<svg class="flecha" width="${t}" height="${t}" viewBox="0 0 16 16" style="transform:rotate(${Math.round(g + 180)}deg)" aria-hidden="true"><path d="M8 1.5l4.6 12L8 11 3.4 13.5z" fill="currentColor"/></svg>` : '');

export const TEXTO = {
  tormenta: 'Tormenta', nieve: 'Nieve', 'lluvia-fuerte': 'Lluvia fuerte', lluvia: 'Lluvia', llovizna: 'Lluvia débil',
  niebla: 'Niebla', despejado: 'Despejado', intervalos: 'Nubes y claros', nuboso: 'Nuboso', cubierto: 'Cubierto',
};

const SOL = '<circle cx="16" cy="16" r="6.2" fill="var(--sol)"/><g stroke="var(--sol)" stroke-width="2.2" stroke-linecap="round"><path d="M16 3.5v3M16 25.5v3M3.5 16h3M25.5 16h3M7.2 7.2l2.1 2.1M22.7 22.7l2.1 2.1M24.8 7.2l-2.1 2.1M9.3 22.7l-2.1 2.1"/></g>';
const LUNA = '<path d="M21.5 19.5A9.5 9.5 0 0 1 12.5 6.6a9.8 9.8 0 1 0 12 12.3 9.6 9.6 0 0 1-3 .6z" fill="var(--luna)"/>';
const nube = (x, y, k, c) => `<path transform="translate(${x} ${y}) scale(${k})" d="M7 18a5 5 0 0 1-.6-9.96A7 7 0 0 1 20 7.6 5.3 5.3 0 0 1 20.5 18z" fill="${c}"/>`;
const gotas = (n, c = 'var(--agua)') => Array.from({ length: n }, (_, i) => `<path d="M${16 + (i - (n - 1) / 2) * 5.5} 23.5l-1.7 4.5" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/>`).join('');
export function icono(c, deDia = true, t = 32) {
  const astro = deDia ? SOL : LUNA;
  const chico = `<g transform="translate(${deDia ? 7 : 8} -2) scale(.72)">${astro}</g>`;
  const cuerpo = {
    despejado: astro,
    intervalos: chico + nube(2, 8, 0.95, 'var(--nube)'),
    nuboso: `<g transform="translate(9 -3) scale(.6)">${astro}</g>` + nube(3, 5, 1.02, 'var(--nube)'),
    cubierto: nube(9, 2, 0.8, 'var(--nube2)') + nube(2, 7, 1.02, 'var(--nube)'),
    niebla: '<g stroke="var(--nube)" stroke-width="2.6" stroke-linecap="round"><path d="M6 10h15M11 15.5h15M5 21h17M12 26.5h11"/></g>',
    llovizna: nube(3, 2, 1, 'var(--nube)') + gotas(2), lluvia: nube(3, 2, 1, 'var(--nube)') + gotas(3), 'lluvia-fuerte': nube(3, 2, 1, 'var(--nube2)') + gotas(4),
    nieve: nube(3, 2, 1, 'var(--nube)') + '<g fill="var(--nieve)"><circle cx="10.5" cy="25" r="1.9"/><circle cx="16.5" cy="28" r="1.9"/><circle cx="22" cy="25" r="1.9"/></g>',
    tormenta: nube(3, 2, 1, 'var(--nube2)') + '<path d="M17.5 20l-5 6h3.8l-1.8 5 6-7h-3.8l2.3-4z" fill="var(--sol)"/>',
  }[c] ?? '<path d="M11 16h10" stroke="var(--tinta3)" stroke-width="2.5" stroke-linecap="round"/>';
  return `<svg width="${t}" height="${t}" viewBox="0 0 32 32" role="img" aria-label="${TEXTO[c] ?? 'Sin dato'}">${cuerpo}</svg>`;
}

// Gráfica de línea con lectura al pasar el dedo. series: [{ nombre, v:[...], clase }]
let nGraf = 0;
export function grafica({ t, series, alto = 130, uni = '', formato = v => Math.round(v), refs = [], min, max, cada = 6, barras = false }) {
  const w = 340, izq = 30, aba = 20, arr = 8, todos = [...series.flatMap(s => s.v), ...(refs.filter(r => r.incluir).map(r => r.v))].filter(ok);
  if (!todos.length) return '<p class="nota">Sin datos para esta gráfica.</p>';
  let lo = min ?? Math.min(...todos), hi = max ?? Math.max(...todos);
  const paso = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].find(p => (hi - lo) / p <= 4) ?? 5000;
  lo = Math.floor(lo / paso) * paso; hi = Math.max(lo + paso, Math.ceil(hi / paso) * paso);
  const x = i => izq + (w - izq - 6) * (barras ? (i + 0.5) / t.length : i / Math.max(1, t.length - 1)), y = v => arr + (alto - arr - aba) * (1 - (v - lo) / (hi - lo));
  let g = '';
  for (let v = lo; v <= hi + 1e-9; v += paso) g += `<line x1="${izq}" x2="${w - 6}" y1="${y(v)}" y2="${y(v)}" class="reja"/><text x="${izq - 6}" y="${y(v) + 3.5}" text-anchor="end">${formato(v)}</text>`;
  t.forEach((s, i) => {
    const hh = +h2(s);
    if (cada < 24 ? hh % cada === 0 : hh === 12) g += `<text x="${x(i)}" y="${alto - 4}" text-anchor="middle"${hh === 0 && cada < 24 ? ' class="fuerte"' : ''}>${cada >= 24 || hh === 0 ? dia(s, true).split(' ')[0] : hh}</text>`;
    if (hh === 0 && i) g += `<line x1="${x(i)}" x2="${x(i)}" y1="${arr}" y2="${alto - aba}" class="reja"/>`;
  });
  refs.forEach(r => { if (r.v >= lo && r.v <= hi) g += `<line x1="${izq}" x2="${w - 6}" y1="${y(r.v)}" y2="${y(r.v)}" class="ref"/><text x="${izq + 4}" y="${y(r.v) + 12}">${r.nombre}</text>`; });
  for (const s of series) {
    if (barras) {
      const b = Math.max(1.5, (w - izq - 6) / t.length - 2);
      s.v.forEach((v, i) => { if (ok(v) && v > lo) g += `<path class="${s.clase} barra" d="M${x(i) - b / 2} ${y(lo)}V${Math.min(y(v) + 1.5, y(lo))}q0-1.5 1.5-1.5h${Math.max(0, b - 3)}q1.5 0 1.5 1.5V${y(lo)}z"/>`; });
      continue;
    }
    let p = '', dentro = false;
    s.v.forEach((v, i) => { if (!ok(v)) { dentro = false; return; } p += `${dentro ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; dentro = true; });
    g += `<path d="${p}" class="${s.clase} linea"/>`;
  }
  const id = 'g' + nGraf++;
  graficas.set(id, { t, series, formato, uni, x, y, w });
  const leyenda = series.length > 1 ? `<div class="leyenda">${series.map(s => `<span><i class="${s.clase}"></i>${s.nombre}</span>`).join('')}</div>` : '';
  return `${leyenda}<div class="graf" data-graf="${id}"><svg viewBox="0 0 ${w} ${alto}" role="img" aria-label="${esc(series.map(s => s.nombre).join(' y '))}">${g}<line class="cursor" y1="${arr}" y2="${alto - aba}" hidden/></svg><output hidden></output></div>`;
}
const graficas = new Map();
export function leerGraficas(raiz) {
  const mover = e => {
    const caja = e.target.closest?.('.graf');
    if (!caja) return;
    const g = graficas.get(caja.dataset.graf), svg = $('svg', caja), r = svg.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * g.w;
    let i = 0;
    g.t.forEach((_, k) => { if (Math.abs(g.x(k) - px) < Math.abs(g.x(i) - px)) i = k; });
    const c = $('.cursor', caja), o = $('output', caja);
    c.removeAttribute('hidden'); c.setAttribute('x1', g.x(i)); c.setAttribute('x2', g.x(i));
    o.hidden = false;
    o.innerHTML = `<b>${dia(g.t[i], true)} ${hora(g.t[i])}</b> ${g.series.map(s => `${g.series.length > 1 ? s.nombre + ' ' : ''}${ok(s.v[i]) ? g.formato(s.v[i], true) : '–'} ${g.uni}`).join(' · ')}`;
  };
  raiz.addEventListener('pointerdown', mover);
  raiz.addEventListener('pointermove', mover);
}

export const tarjeta = (titulo, cuerpo, { extra = '', clase = '', id = '' } = {}) =>
  `<section class="tarjeta ${clase}"${id ? ` id="${id}"` : ''}><header><h2>${titulo}</h2>${extra ? `<small>${extra}</small>` : ''}</header>${cuerpo}</section>`;
// Sección recogida: el título lleva al lado, en una línea, lo que hay dentro. Recuerda si estaba abierta.
const abiertas = new Set();
export const plegable = (titulo, linea, cuerpo, { extra = '', id = '' } = {}) =>
  `<details class="tarjeta plegable" data-titulo="${titulo}"${id ? ` id="${id}"` : ''}${abiertas.has(titulo) ? ' open' : ''}><summary><span><h2>${titulo}</h2><small>${linea}</small></span></summary><div>${cuerpo}${extra ? `<p class="nota">Dato de ${extra}.</p>` : ''}</div></details>`;
document.addEventListener('toggle', e => { const t = e.target.dataset?.titulo; if (t) abiertas[e.target.open ? 'add' : 'delete'](t); }, true);
// Las cifras que se miran primero: [nombre, valor, unidad, detalle, clase]
export const cifras = l => `<dl class="cifras">${l.map(([n, v, u = '', p = '', c = '']) => `<div class="${c}"><dt>${n}</dt><dd>${v}</dd><p>${[u, p].filter(Boolean).join('<br>')}</p></div>`).join('')}</dl>`;
export const nivelRacha = r => Math.min(4, Math.floor((r ?? 0) * 3.6 / 25));
export const fallo = (que, reintentar = true) => `<div class="vacio"><p>${que}</p>${reintentar ? '<button class="boton" data-accion="actualizar">Volver a intentarlo</button>' : ''}</div>`;
export const cargando = '<div class="cargando" aria-label="Cargando"><i></i><i></i><i></i></div>';

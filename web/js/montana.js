// Previsión por altitud, a partir de los niveles de presión de cada modelo. Sin red ni DOM.
import { median, range, meanDirection } from './meteo.js';

const ok = v => typeof v === 'number' && Number.isFinite(v);
const RAD = Math.PI / 180;

export const NIVELES = [925, 900, 850, 800, 700, 600, 500];
const NIVELES_NUBE = [925, 900, 850, 800, 700, 600, 500, 400, 300];
const ALTURA_TIPO = { 925: 800, 900: 1030, 850: 1500, 800: 2000, 700: 3100, 600: 4350, 500: 5750, 400: 7400, 300: 9500 };

// Temperatura de bulbo húmedo (Stull 2011): decide mejor que la del aire si cae nieve o lluvia.
export function bulboHumedo(t, rh) {
  if (!ok(t) || !ok(rh)) return null;
  const h = Math.min(99, Math.max(5, rh));
  return t * Math.atan(0.151977 * Math.sqrt(h + 8.313659)) + Math.atan(t + h) - Math.atan(h - 1.676331)
    + 0.00391838 * h ** 1.5 * Math.atan(0.023101 * h) - 4.686035;
}

// Parte de la precipitación que llega como nieve: toda con bulbo húmedo de 0 °C o menos, nada desde 1,5 °C.
export const parteNieve = tw => (ok(tw) ? Math.min(1, Math.max(0, (1.5 - tw) / 1.5)) : null);

// Sensación térmica por viento (fórmula del Servicio Meteorológico de Canadá, la que usa AEMET). viento en m/s.
export function sensacion(t, viento) {
  if (!ok(t) || !ok(viento)) return null;
  const v = viento * 3.6;
  if (t > 10 || v < 4.8) return t;
  return Math.min(t, 13.12 + 0.6215 * t + (0.3965 * t - 11.37) * v ** 0.16);
}

function interpola(puntos, z, campo) {
  const p = puntos.filter(q => ok(q[campo]));
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i];
    if (z >= a.z && z <= b.z) return a[campo] + (b[campo] - a[campo]) * (z - a.z) / (b.z - a.z);
  }
  return null;
}

// Columna de aire de un modelo en una hora: niveles ordenados por altura.
export function columna(hourly, i) {
  const out = [];
  for (const p of NIVELES) {
    const z = hourly[`geopotential_height_${p}hPa`]?.[i], t = hourly[`temperature_${p}hPa`]?.[i];
    if (!ok(z) || !ok(t)) continue;
    const v = hourly[`wind_speed_${p}hPa`]?.[i], d = hourly[`wind_direction_${p}hPa`]?.[i];
    out.push({
      z, t, rh: hourly[`relative_humidity_${p}hPa`]?.[i],
      u: ok(v) && ok(d) ? v * Math.sin(d * RAD) : null, w: ok(v) && ok(d) ? v * Math.cos(d * RAD) : null, v,
    });
  }
  return out.sort((a, b) => a.z - b.z);
}

function nubes(hourly, i) {
  return NIVELES_NUBE.map(p => ({ z: hourly[`geopotential_height_${p}hPa`]?.[i] ?? ALTURA_TIPO[p], c: hourly[`cloud_cover_${p}hPa`]?.[i] }))
    .filter(n => ok(n.c));
}

// Corrección aprendida con las medidas de Izaña. Pierde peso con la altitud: en el pico no hay medidas que la respalden.
const pesoSuelo = z => Math.min(1, Math.max(0, (3400 - z) / (3400 - 2400)));

const IZANA = 2371;

// Grados que hay que sumar a la altitud de Izaña: media de dos caminos, el aire libre y el suelo de ICON, cada uno con su error medio por hora.
function correccionTemp(runs, i, cal, horaUTC) {
  const a = cal?.temp?.[horaUTC];
  if (!ok(a)) return 0;
  const suelo = runs.find(r => r.suelo)?.suelo?.[i], b = cal.tempIcon?.[horaUTC];
  const libre = median(runs.map(r => interpola(columna(r.hourly, i), IZANA, 't')));
  return ok(suelo) && ok(b) && ok(libre) ? (a + suelo + b - libre) / 2 : a;
}

export function enAltitud(runs, i, z, cal, horaUTC) {
  const filas = [];
  for (const { model, hourly } of runs) {
    const col = columna(hourly, i);
    const t = interpola(col, z, 't');
    if (t === null) continue;
    const rh = interpola(col, z, 'rh'), v = interpola(col, z, 'v');
    const u = interpola(col, z, 'u'), w = interpola(col, z, 'w');
    const n = nubes(hourly, i);
    const encima = n.filter(q => q.z > z + 150).map(q => q.c);
    const propia = n.filter(q => Math.abs(q.z - z) <= 400).map(q => q.c);
    filas.push({
      model, t, rh, v, dir: u === null || w === null ? null : (Math.atan2(u, w) / RAD + 360) % 360,
      encima: encima.length ? Math.max(...encima) : null,
      dentro: ok(rh) && (rh >= 96 || (propia.length > 0 && Math.max(...propia) >= 80 && rh >= 88)),
      precip: hourly.precipitation?.[i] ?? null,
      codigo: hourly.weather_code?.[i] ?? null,
    });
  }
  if (!filas.length) return null;
  const c = k => filas.map(f => f[k]);
  const s = pesoSuelo(z);
  const dT = s ? correccionTemp(runs, i, cal, horaUTC) * s : 0;
  const a = 1 + ((cal?.viento?.b ?? 1) - 1) * s, a0 = (cal?.viento?.a ?? 0) * s;
  const ajV = v => (ok(v) ? Math.max(0, a0 + a * v) : null);
  const temp = median(c('t')) + dT;
  const viento = ajV(median(c('v')));
  const rh = median(c('rh'));
  const precip = median(c('precip'));
  const dentro = c('dentro').filter(Boolean).length;
  const tw = bulboHumedo(temp, rh);
  const h = {
    z, temp, viento, rh, precip, modelos: filas.length, cuales: c('model'),
    rangoTemp: range(c('t')).map(x => x + dT), rangoViento: range(c('v'))?.map(ajV) ?? null,
    dir: meanDirection(c('dir')), racha: ok(viento) ? viento * (cal?.racha ?? 1.4) : null,
    sensacion: sensacion(temp, viento), nubesEncima: median(c('encima')), dentro,
    tormenta: c('codigo').filter(x => ok(x) && x >= 95).length,
    votosLluvia: c('precip').filter(v => ok(v) && v >= 0.1).length,
    nieve: ok(precip) && tw !== null ? precip * parteNieve(tw) * 0.7 : null,
    nieveModelos: filas.map(f => {
      const w = bulboHumedo(f.t + dT, f.rh);
      return ok(f.precip) && w !== null ? f.precip * parteNieve(w) * 0.7 : null;
    }),
  };
  h.cielo = cielo(h);
  // Cencellada: hielo que se pega con niebla, frío y viento. Solo si lo ven la mitad de los modelos.
  h.cencellada = dentro * 2 >= filas.length && temp <= 0;
  return h;
}

export function cielo(h) {
  if (h.tormenta * 2 >= h.modelos && h.modelos) return 'tormenta';
  if (h.precip >= 0.1) {
    const f = parteNieve(bulboHumedo(h.temp, h.rh));
    if (f >= 0.5) return 'nieve';
    return h.precip >= 4 ? 'lluvia-fuerte' : h.precip >= 0.5 ? 'lluvia' : 'llovizna';
  }
  if (h.dentro * 2 >= h.modelos) return 'niebla';
  if (!ok(h.nubesEncima)) return null;
  return h.nubesEncima < 20 ? 'despejado' : h.nubesEncima < 60 ? 'intervalos' : h.nubesEncima < 88 ? 'nuboso' : 'cubierto';
}

function cruce(col, campo, valor) {
  // Altura más alta en la que el perfil pasa de estar por encima a estar por debajo del valor.
  for (let i = col.length - 1; i > 0; i--) {
    const a = col[i - 1][campo], b = col[i][campo];
    if (ok(a) && ok(b) && a >= valor && b < valor) return col[i - 1].z + (a - valor) / (a - b) * (col[i].z - col[i - 1].z);
  }
  return null;
}

// Isoterma de 0 °C y cota de nieve: mediana de modelos. Si todo el perfil está bajo cero no se inventa un valor.
export function cotas(runs, i) {
  const cero = [], nieve = [];
  for (const { hourly } of runs) {
    const col = columna(hourly, i);
    if (col.length < 3) continue;
    col.forEach(p => { p.tw = bulboHumedo(p.t, p.rh); });
    cero.push(cruce(col, 't', 0));
    nieve.push(cruce(col, 'tw', 0.8));
  }
  return { cero: median(cero), cotaNieve: median(nieve), rangoCero: range(cero) };
}

// Mar de nubes en la vertiente norte: capa bajo 2300 m y poco por encima.
export function marDeNubes(runs, i) {
  const techos = [];
  let modelos = 0;
  for (const { hourly, norte } of runs) {
    const n = nubes(norte ?? hourly, i);
    const bajas = n.filter(q => q.z < 2300), medias = n.filter(q => q.z >= 2300 && q.z < 5000);
    if (!bajas.length || !medias.length) continue;
    modelos++;
    const capas = bajas.filter(q => q.c >= 40);
    if (capas.length && Math.max(...medias.map(q => q.c)) < 50) techos.push(Math.max(...capas.map(q => q.z)));
  }
  return { modelos, votos: techos.length, techo: techos.length * 2 >= modelos && modelos ? median(techos) : null };
}

// Serie completa para una altitud. runs: [{ model, hourly }] con el mismo hourly.time (segundos UTC).
export function serie(runs, z, cal) {
  if (!runs.length) return [];
  return runs[0].hourly.time.map((time, i) => {
    const h = enAltitud(runs, i, z, cal, new Date(time * 1000).getUTCHours());
    return h && { time, ...h, ...cotas(runs, i), mar: marDeNubes(runs, i) };
  }).filter(Boolean);
}

// Acerca las primeras horas a lo que se está midiendo ahora mismo. El efecto se apaga en unas horas.
export function anclar(horas, medida, ahora, z, memoria = 5) {
  if (!medida || ahora - medida.time > 5400) return horas;
  const s = pesoSuelo(z);
  const ref = horas.find(h => Math.abs(h.time - medida.time) <= 1800);
  if (!ref || !s || !medida.base) return horas;
  const eT = ok(medida.temp) ? medida.temp - medida.base.temp : 0;
  const eV = ok(medida.viento) && ok(medida.base.viento) ? medida.viento - medida.base.viento : 0;
  return horas.map(h => {
    const lapso = (h.time - medida.time) / 3600;
    if (lapso < -1 || lapso > memoria * 4) return h;
    const k = s * Math.exp(-Math.max(0, lapso) / memoria);
    const temp = h.temp + eT * k, viento = Math.max(0, h.viento + eV * k);
    return { ...h, temp, viento, racha: h.viento > 0 ? h.racha * Math.max(viento, 0.1) / h.viento : h.racha, sensacion: sensacion(temp, viento) };
  });
}

// Tramos seguidos de horas de luz que cumplen los límites elegidos. viento en m/s.
export function ventanas(horas, limites, esDeDia) {
  const out = [];
  let tramo = null;
  for (const h of horas) {
    const vale = esDeDia(h.time) && h.racha <= limites.racha && h.precip < 0.1 && h.dentro * 2 < h.modelos
      && !(h.tormenta * 2 >= h.modelos) && h.sensacion >= limites.sensacion;
    if (vale && tramo && h.time - tramo.hasta === 3600) { tramo.hasta = h.time; tramo.horas.push(h); }
    else if (vale) { tramo = { desde: h.time, hasta: h.time, horas: [h] }; out.push(tramo); }
    else tramo = null;
  }
  return out.filter(t => t.horas.length >= 3);
}

// Cómo viene un día para subir, con los límites elegidos. Solo cuentan las horas de luz.
// Devuelve bueno, ratos o malo, y qué lo estropea, de más a menos horas.
export function juicio(horas, limites, esDeDia) {
  const luz = horas.filter(h => esDeDia(h.time));
  if (luz.length < 3) return null;
  const pasa = {
    racha: h => h.racha > limites.racha, frio: h => h.sensacion < limites.sensacion, tormenta: h => h.tormenta * 2 >= h.modelos,
    lluvia: h => h.precip >= 0.1, nube: h => h.dentro * 2 >= h.modelos,
  };
  const motivos = Object.entries(pasa).map(([que, f]) => ({ que, horas: luz.filter(f).length })).filter(m => m.horas).sort((a, b) => b.horas - a.horas);
  const v = ventanas(luz, limites, esDeDia).sort((a, b) => b.horas.length - a.horas.length)[0] ?? null, buenas = luz.filter(h => !Object.values(pasa).some(f => f(h))).length;
  return {
    nivel: v && buenas >= luz.length * 0.75 ? 'bueno' : v ? 'ratos' : 'malo', motivos, ventana: v,
    racha: Math.max(...luz.map(h => h.racha)), sensacion: Math.min(...luz.map(h => h.sensacion)),
  };
}

// Nieve en tramos de 6 h. La precipitación de una hora es la acumulada en la hora anterior a su marca.
export function nievePorTramos(runs, z, cal, desde, horas = 48) {
  const s = serie(runs, z, cal), out = [];
  for (let b = 0; b < horas; b += 6) {
    const t0 = desde + b * 3600, tramo = s.filter(h => h.time > t0 && h.time <= t0 + 21600);
    const n = tramo[0]?.nieveModelos.length ?? 0;
    if (tramo.length < 6 || tramo.some(h => h.nieveModelos.length !== n)) { out.push({ desde: t0, cm: null }); continue; }
    const totales = Array.from({ length: n }, (_, m) => tramo.reduce((a, h) => a + (h.nieveModelos[m] ?? NaN), 0)).filter(ok);
    out.push({
      desde: t0, cm: median(totales), rango: range(totales), modelos: totales.length,
      lluvia: tramo.reduce((a, h) => a + Math.max(0, (h.precip ?? 0) - (h.nieve ?? 0) / 0.7), 0),
      tempMin: Math.min(...tramo.map(h => h.temp)),
    });
  }
  return out;
}

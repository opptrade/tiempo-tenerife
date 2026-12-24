// Cálculos puros: sin red ni DOM, para poder probarlos.
const ok = v => typeof v === 'number' && Number.isFinite(v);

export function median(values) {
  const v = values.filter(ok).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

export function range(values) {
  const v = values.filter(ok);
  return v.length ? [Math.min(...v), Math.max(...v)] : null;
}

// Media vectorial: 350° y 10° dan 0°, no 180°.
export function meanDirection(degrees) {
  const v = degrees.filter(ok);
  if (!v.length) return null;
  const r = Math.PI / 180;
  const x = v.reduce((s, d) => s + Math.cos(d * r), 0);
  const y = v.reduce((s, d) => s + Math.sin(d * r), 0);
  if (Math.hypot(x, y) / v.length < 0.1) return null;
  return (Math.round(Math.atan2(y, x) / r) + 360) % 360;
}

// Temperatura del aire a una altitud, interpolando entre niveles de presión.
// levels: [{ z, t }]. No extrapola: fuera del rango devuelve null.
export function tempAtAltitude(levels, altitude) {
  const l = levels.filter(p => ok(p.z) && ok(p.t)).sort((a, b) => a.z - b.z);
  for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i];
    if (altitude >= a.z && altitude <= b.z) {
      return b.z === a.z ? a.t : a.t + (b.t - a.t) * (altitude - a.z) / (b.z - a.z);
    }
  }
  return null;
}

// Parte de la precipitación que cae como nieve: toda a 0 °C o menos, nada a 2 °C o más.
export const snowFraction = t => (ok(t) ? Math.min(1, Math.max(0, (2 - t) / 2)) : null);

// 10 mm de agua equivalen a unos 7 cm de nieve.
export function snowCm(precipMm, t) {
  const f = snowFraction(t);
  return ok(precipMm) && f !== null ? precipMm * f * 0.7 : null;
}

export function condition(h) {
  const { precip, cloud, temp, fogVotes = 0, stormVotes = 0, models = 0 } = h;
  if (precip === null && cloud === null) return null;
  if (models && stormVotes * 2 >= models) return 'tormenta';
  if (precip >= 0.1) {
    if (snowFraction(temp) >= 0.5) return 'nieve';
    return precip >= 4 ? 'lluvia-fuerte' : precip >= 0.5 ? 'lluvia' : 'llovizna';
  }
  if (models && fogVotes * 2 >= models) return 'niebla';
  if (cloud === null) return null;
  return cloud < 20 ? 'despejado' : cloud < 60 ? 'intervalos' : cloud < 88 ? 'nuboso' : 'cubierto';
}

export const CONDITION_TEXT = {
  tormenta: 'Tormenta', nieve: 'Nieve', 'lluvia-fuerte': 'Lluvia fuerte', lluvia: 'Lluvia',
  llovizna: 'Lluvia débil', niebla: 'Niebla', despejado: 'Despejado', intervalos: 'Nubes y claros',
  nuboso: 'Nuboso', cubierto: 'Cubierto',
};

// Une las series horarias de varios modelos. runs: [{ model, hourly }], con hourly.time en segundos UTC.
export function combine(runs) {
  const byTime = new Map();
  for (const run of runs) {
    run.hourly.time.forEach((t, i) => {
      if (!byTime.has(t)) byTime.set(t, []);
      const row = {};
      for (const k in run.hourly) if (k !== 'time') row[k] = run.hourly[k]?.[i] ?? null;
      if (ok(row.temperature_2m)) byTime.get(t).push(row);
    });
  }
  return [...byTime.entries()].filter(([, r]) => r.length).sort((a, b) => a[0] - b[0]).map(([time, rows]) => {
    const col = k => rows.map(r => r[k]);
    const h = {
      time, models: rows.length,
      temp: median(col('temperature_2m')), tempRange: range(col('temperature_2m')),
      feels: median(col('apparent_temperature')), humidity: median(col('relative_humidity_2m')),
      precip: median(col('precipitation')), precipRange: range(col('precipitation')),
      wetVotes: col('precipitation').filter(v => ok(v) && v >= 0.1).length,
      rainModels: col('precipitation').filter(ok).length,
      cloud: median(col('cloud_cover')), wind: median(col('wind_speed_10m')),
      gust: median(col('wind_gusts_10m')), dir: meanDirection(col('wind_direction_10m')),
      fogVotes: col('weather_code').filter(c => c === 45 || c === 48).length,
      stormVotes: col('weather_code').filter(c => ok(c) && c >= 95).length,
      isDay: rows.some(r => r.is_day === 1),
    };
    h.condition = condition(h);
    return h;
  });
}

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Atlantic/Canary', year: 'numeric', month: '2-digit', day: '2-digit' });
export const dayKey = seconds => dayFmt.format(new Date(seconds * 1000));

const SEVERITY = ['despejado', 'intervalos', 'nuboso', 'cubierto', 'niebla', 'llovizna', 'lluvia', 'nieve', 'lluvia-fuerte', 'tormenta'];

export function daily(hours) {
  const days = new Map();
  for (const h of hours) {
    const k = dayKey(h.time);
    if (!days.has(k)) days.set(k, []);
    days.get(k).push(h);
  }
  return [...days.entries()].map(([key, hs]) => {
    const temps = hs.map(h => h.temp).filter(ok);
    const light = hs.filter(h => h.isDay && h.condition);
    const pool = light.length ? light : hs.filter(h => h.condition);
    const count = {};
    pool.forEach(h => { count[h.condition] = (count[h.condition] || 0) + 1; });
    const main = Object.keys(count).sort((a, b) => count[b] - count[a] || SEVERITY.indexOf(b) - SEVERITY.indexOf(a))[0] ?? null;
    return {
      key, hours: hs, complete: hs.length >= 23, min: Math.min(...temps), max: Math.max(...temps),
      precip: hs.reduce((s, h) => s + (h.precip ?? 0), 0),
      gust: hs.reduce((m, h) => Math.max(m, h.gust ?? 0), 0), condition: main,
      models: Math.min(...hs.map(h => h.models)),
    };
  });
}

// Lluvia de un tramo según cada modelo que lo cubre entero: mediana del total y cuántos ven al menos `minimo` mm.
export function lluviaPorModelo(runs, desde, hasta, minimo = 0.5) {
  const totales = [];
  for (const { hourly } of runs) {
    let suma = 0, n = 0;
    hourly.time.forEach((t, i) => { if (t >= desde && t <= hasta && ok(hourly.precipitation?.[i])) { suma += hourly.precipitation[i]; n++; } });
    if (n && n >= (hasta - desde) / 3600) totales.push(suma);
  }
  return { mm: median(totales), votos: totales.filter(v => v >= minimo).length, modelos: totales.length };
}

export const PRESSURE = [925, 850, 800, 700, 600];

// Perfil vertical por hora: mediana entre modelos de temperatura, humedad y altura de cada nivel.
export function verticalProfile(runs, time) {
  const rows = [];
  for (const run of runs) {
    const i = run.hourly.time.indexOf(time);
    if (i >= 0) rows.push(k => run.hourly[k]?.[i]);
  }
  return PRESSURE.map(p => ({
    p, z: median(rows.map(r => r(`geopotential_height_${p}hPa`))),
    t: median(rows.map(r => r(`temperature_${p}hPa`))),
    rh: median(rows.map(r => r(`relative_humidity_${p}hPa`))),
  })).filter(l => ok(l.z) && ok(l.t));
}

// Nieve por altitud en tramos de 6 h. Cada modelo se calcula por separado y luego se toma la mediana.
export function snowForecast(runs, altitudes, from, hours = 48) {
  const start = Math.floor(from / 3600) * 3600;
  return altitudes.map(alt => {
    const blocks = [];
    for (let b = 0; b < hours; b += 6) {
      const totals = [];
      for (const run of runs) {
        let sum = 0, valid = true;
        for (let k = 0; k < 6 && valid; k++) {
          // La precipitación de una hora es la acumulada en la hora anterior a su marca.
          const i = run.hourly.time.indexOf(start + (b + k + 1) * 3600);
          const lv = PRESSURE.map(p => ({ z: run.hourly[`geopotential_height_${p}hPa`]?.[i], t: run.hourly[`temperature_${p}hPa`]?.[i] }));
          const cm = i < 0 ? null : snowCm(run.hourly.precipitation?.[i], tempAtAltitude(lv, alt));
          if (cm === null) valid = false; else sum += cm;
        }
        if (valid) totals.push(sum);
      }
      blocks.push({ from: start + b * 3600, cm: median(totals), range: range(totals), models: totals.length });
    }
    return { alt, blocks };
  });
}

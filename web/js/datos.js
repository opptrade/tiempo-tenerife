// Todas las llamadas de red. Cada respuesta se guarda en el teléfono para poder abrir la app sin cobertura.
const OM = 'https://api.open-meteo.com/v1/forecast';
const IAC = 'https://ocan.iac.es/meteo/api/v1/station/';

export const MODELOS = {
  ecmwf_ifs025: 'ECMWF', ecmwf_aifs025_single: 'ECMWF IA', gfs_global: 'GFS', icon_global: 'ICON', icon_eu: 'ICON-EU',
  meteofrance_arpege_europe: 'ARPEGE', ukmo_global_deterministic_10km: 'Met Office', gem_global: 'GEM', ecmwf_ifs: 'ECMWF 9 km',
};
const EN_ALTURA = ['ecmwf_ifs025', 'ecmwf_aifs025_single', 'gfs_global', 'icon_global', 'icon_eu', 'meteofrance_arpege_europe', 'ukmo_global_deterministic_10km', 'gem_global'];
const EN_SUPERFICIE = ['ecmwf_ifs', 'ecmwf_aifs025_single', 'gfs_global', 'icon_global', 'icon_eu', 'meteofrance_arpege_europe', 'ukmo_global_deterministic_10km', 'gem_global'];

const enCurso = new Map();

function leer(clave) {
  try { return JSON.parse(localStorage.getItem('tt:' + clave)); } catch { return null; }
}
function escribir(clave, valor) {
  const texto = JSON.stringify(valor);
  try { localStorage.setItem('tt:' + clave, texto); } catch {
    // Sin sitio: se tiran las copias más pesadas y se reintenta una vez.
    Object.keys(localStorage).filter(k => k.startsWith('tt:isla:') || k.startsWith('tt:altura')).forEach(k => localStorage.removeItem(k));
    try { localStorage.setItem('tt:' + clave, texto); } catch { /* la app funciona igual, sin copia */ }
  }
}

async function pedir(url, espera = 25000) {
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), espera);
  try {
    const r = await fetch(url, { signal: corte.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(reloj); }
}

// Devuelve { datos, bajado, viejo }. Usa la copia si es reciente o si la red falla.
async function conCopia(clave, minutos, traer) {
  const copia = leer(clave), ahora = Date.now();
  if (copia && ahora - copia.bajado < minutos * 60000) return { ...copia, viejo: false };
  if (enCurso.has(clave)) return enCurso.get(clave);
  const p = (async () => {
    try {
      const nuevo = { datos: await traer(), bajado: Date.now() };
      escribir(clave, nuevo);
      return { ...nuevo, viejo: false };
    } catch (error) {
      if (copia) return { ...copia, viejo: true, error: String(error) };
      throw error;
    } finally { enCurso.delete(clave); }
  })();
  enCurso.set(clave, p);
  return p;
}

export const copiaLocal = clave => leer(clave);
export function olvidar() {
  Object.keys(localStorage).filter(k => k.startsWith('tt:') && !k.startsWith('tt:pref')).forEach(k => {
    const v = leer(k.slice(3));
    if (v) { v.bajado = 0; escribir(k.slice(3), v); }
  });
}
export const preferencia = (k, defecto) => leer('pref:' + k) ?? defecto;
export const recordar = (k, v) => escribir('pref:' + k, v);

const redondear = v => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);

// Separa la respuesta de Open-Meteo por modelo y quita los modelos y campos sin datos.
export function separar(json, modelos) {
  const { hourly } = json;
  return modelos.map(model => {
    const sufijo = '_' + model, h = { time: hourly.time };
    for (const k in hourly) {
      if (k.endsWith(sufijo) && hourly[k].some(v => v !== null)) h[k.slice(0, -sufijo.length)] = hourly[k].map(redondear);
    }
    return { model, hourly: h };
  }).filter(r => Object.keys(r.hourly).length > 1);
}

export function altura() {
  const niveles = [925, 850, 800, 700, 600, 500];
  const v = niveles.flatMap(p => ['temperature', 'geopotential_height', 'wind_speed', 'wind_direction', 'relative_humidity'].map(n => `${n}_${p}hPa`));
  v.push(...[925, 900, 850, 800, 700, 600, 500, 400, 300].map(p => `cloud_cover_${p}hPa`), 'precipitation', 'weather_code');
  const q = `latitude=28.27&longitude=-16.6&hourly=${v}&models=${EN_ALTURA}&wind_speed_unit=ms&timeformat=unixtime&forecast_days=7`;
  // El mar de nubes se forma en la vertiente norte: sus nubes se miran allí, no sobre el Teide.
  const n = `latitude=28.52&longitude=-16.6&hourly=${[925, 900, 850, 800, 700, 600, 500].map(p => `cloud_cover_${p}hPa`)}&models=${EN_ALTURA}&timeformat=unixtime&forecast_days=7`;
  return conCopia('altura3', 30, async () => {
    const [cumbre, norte] = await Promise.all([pedir(`${OM}?${q}`, 40000), pedir(`${OM}?${n}`, 40000).catch(() => null)]);
    const nubes = norte ? separar(norte, EN_ALTURA) : [];
    return separar(cumbre, EN_ALTURA).map(r => ({ ...r, norte: nubes.find(x => x.model === r.model)?.hourly }));
  });
}

export function superficie(l) {
  const v = 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day';
  const q = `latitude=${l.lat}&longitude=${l.lon}&elevation=${l.alt}&hourly=${v}&models=${EN_SUPERFICIE}&wind_speed_unit=ms&timeformat=unixtime&forecast_days=8`;
  return conCopia(`isla:${l.id}${l.id === 'aqui' ? l.lat + ',' + l.lon : ''}`, 30, async () => separar(await pedir(`${OM}?${q}`), EN_SUPERFICIE));
}

// Vistazo a todos los lugares con dos modelos, para la lista.
export function vistazo(lugares) {
  const j = k => lugares.map(l => l[k]).join();
  const q = `latitude=${j('lat')}&longitude=${j('lon')}&elevation=${j('alt')}&hourly=temperature_2m,weather_code,cloud_cover,precipitation&models=ecmwf_ifs&timeformat=unixtime&forecast_days=2`;
  return conCopia('vistazo', 60, async () => (await pedir(`${OM}?${q}`)).map((d, i) => ({ id: lugares[i].id, hourly: d.hourly })));
}

export const altitud = async (lat, lon) => Math.round((await pedir(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`, 10000)).elevation[0]);

export function aire(l) {
  const q = `latitude=${l.lat}&longitude=${l.lon}&hourly=dust,pm10,uv_index&timeformat=unixtime&forecast_days=5`;
  return conCopia(`aire:${l.id}${l.id === 'aqui' ? l.lat + ',' + l.lon : ''}`, 90, async () => (await pedir(`https://air-quality-api.open-meteo.com/v1/air-quality?${q}`)).hourly);
}

export function mar(l) {
  const q = `latitude=${l.lat}&longitude=${l.lon}&hourly=wave_height,wave_period,wave_direction,sea_surface_temperature,sea_level_height_msl&timeformat=unixtime&forecast_days=3&cell_selection=sea`;
  return conCopia('mar:' + l.id, 90, async () => (await pedir(`https://marine-api.open-meteo.com/v1/marine?${q}`)).hourly);
}

// Observatorio del Teide, a 2400 m: dos torres del IAC que informan cada pocos minutos.
const num = (v, a, b) => (typeof v === 'number' && v >= a && v <= b ? v : null);
export function observatorio() {
  return conCopia('observatorio', 4, async () => {
    const torres = await Promise.allSettled(['song', 'gong'].map(async s => {
      const [u, r] = await Promise.all([pedir(IAC + s + '/last', 12000), pedir(IAC + s + '/recent?time_range=PT24H', 20000)]);
      const limpia = d => ({
        time: Date.parse(/Z$/.test(d.time) ? d.time : d.time + 'Z') / 1000,
        temp: num(d.temperature, -25, 40), hum: num(d.humidity, 0, 100), viento: num(d.wind_speed, 0, 90), dir: num(d.wind_direction, 0, 360),
      });
      return { id: s, ultima: limpia(u), serie: r.map(limpia).filter((_, i) => i % 3 === 0) };
    }));
    const buenas = torres.filter(t => t.status === 'fulfilled').map(t => t.value);
    if (!buenas.length) throw new Error('Observatorio sin respuesta');
    return buenas;
  });
}

export const publicado = (nombre, minutos = 8) => conCopia('pub:' + nombre, minutos, () => pedir(`data/${nombre}.json?t=${Math.floor(Date.now() / 300000)}`));
export const fijo = async nombre => (await fetch(nombre)).json();

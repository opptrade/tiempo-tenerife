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

const pausa = ms => new Promise(r => { setTimeout(r, ms); });
async function pedir(url, espera = 25000) {
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), espera);
  try {
    for (let i = 0; ; i++) {
      const r = await fetch(url, { signal: corte.signal });
      if (r.ok) return await r.json();
      // Open-Meteo limita las llamadas a la vez: se espera un poco y se repite.
      if (r.status !== 429 || i === 3) throw new Error(`HTTP ${r.status}`);
      await pausa(400 * 2 ** i + Math.random() * 300);
    }
  } finally { clearTimeout(reloj); }
}

// Devuelve { datos, bajado, viejo }. Usa la copia si es reciente o si la red falla.
async function conCopia(clave, minutos, traer) {
  const copia = leer(clave), ahora = Date.now();
  if (copia && ahora - copia.bajado < minutos * 60000) return { ...copia, viejo: false };
  if (enCurso.has(clave)) return enCurso.get(clave);
  const p = (async () => {
    try {
      const r = await traer(), nuevo = r?.bajado ? r : { datos: r, bajado: Date.now() };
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

// Lo secundario no hace esperar a la pantalla: si tarda, se pinta sin ello y `alLlegar` avisa después.
export async function sinEsperar(promesas, alLlegar, tope = 2500) {
  let tarde = false;
  const reloj = new Promise(r => { setTimeout(r, tope); }), todas = promesas.map(p => Promise.resolve(p).catch(() => null));
  const listas = await Promise.all(todas.map(p => Promise.race([p, reloj.then(() => { tarde = true; return undefined; })])));
  if (listas.includes(undefined) && tarde) Promise.all(todas).then(r => { if (r.some((v, i) => v && listas[i] === undefined)) alLlegar(); });
  return listas.map(v => v ?? null);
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

const urlsAltura = () => {
  const niveles = [925, 850, 800, 700, 600, 500];
  const v = niveles.flatMap(p => ['temperature', 'geopotential_height', 'wind_speed', 'wind_direction', 'relative_humidity'].map(n => `${n}_${p}hPa`));
  v.push(...[925, 900, 850, 800, 700, 600, 500, 400, 300].map(p => `cloud_cover_${p}hPa`), 'precipitation', 'weather_code');
  const fin = 'wind_speed_unit=ms&timeformat=unixtime&forecast_days=11';
  return [
    `${OM}?latitude=28.27&longitude=-16.6&hourly=${v}&models=${EN_ALTURA}&${fin}`,
    // El mar de nubes se forma en la vertiente norte: sus nubes se miran allí, no sobre el Teide.
    `${OM}?latitude=28.52&longitude=-16.6&hourly=${[925, 900, 850, 800, 700, 600, 500].map(p => `cloud_cover_${p}hPa`)}&models=${EN_ALTURA}&${fin}`,
    // ICON "del suelo" en Izaña ve el calor del día y el frío de la noche que el aire libre no ve.
    `${OM}?latitude=28.309&longitude=-16.499&elevation=2371&hourly=temperature_2m&models=icon_global&${fin}`,
  ];
};
export function montar([cumbre, norte, izana]) {
  const nubes = norte ? separar(norte, EN_ALTURA) : [];
  return separar(cumbre, EN_ALTURA).map(r => ({ ...r, norte: nubes.find(x => x.model === r.model)?.hourly, suelo: r.model === 'icon_global' ? izana?.hourly.temperature_2m : undefined }));
}
// Previsión de montaña. Si Open-Meteo tarda o falla, vale la copia que el servidor renueva cada hora.
export function altura() {
  return conCopia('altura5', 30, async () => {
    const [u, n, z] = urlsAltura();
    const directa = Promise.all([pedir(u, 30000), pedir(n, 12000).catch(() => null), pedir(z, 12000).catch(() => null)]).then(montar);
    const reserva = async () => {
      const r = await pedir(`data/altura.json?t=${Math.floor(Date.now() / 300000)}`, 20000), bajado = Date.parse(r.hora);
      if (Date.now() - bajado > 12 * 3600000) throw new Error('copia vieja');
      return { datos: montar(r.partes), bajado };
    };
    return Promise.any([directa, Promise.race([pausa(4000), directa.then(() => pausa(60000), () => {})]).then(reserva)]);
  });
}

export function superficie(l) {
  const v = 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day';
  const q = `latitude=${l.lat}&longitude=${l.lon}&elevation=${l.alt}&hourly=${v}&models=${EN_SUPERFICIE}&wind_speed_unit=ms&timeformat=unixtime&forecast_days=11`;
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

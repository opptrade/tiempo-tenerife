import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../web/js/montana.js';
import { ortoOcaso, luna } from '../web/js/astro.js';

const T0 = Date.UTC(2026, 11, 24, 12) / 1000;
// Modelo inventado: `base` grados a 3000 m, 6,5 °C menos por km, viento constante del oeste.
function modelo({ base = 0, viento = 10, precip = 0, rh = 30, bajas = 0, horas = 24, nombre = 'x' } = {}) {
  const z = { 925: 800, 900: 1030, 850: 1500, 800: 2000, 700: 3100, 600: 4350, 500: 5750 }, hourly = { time: Array.from({ length: horas }, (_, i) => T0 + i * 3600) };
  const fijo = v => hourly.time.map(() => v);
  for (const [p, h] of Object.entries(z)) {
    hourly[`geopotential_height_${p}hPa`] = fijo(h);
    hourly[`temperature_${p}hPa`] = fijo(base - (h - 3000) * 0.0065);
    hourly[`relative_humidity_${p}hPa`] = fijo(rh);
    hourly[`wind_speed_${p}hPa`] = fijo(viento);
    hourly[`wind_direction_${p}hPa`] = fijo(270);
    hourly[`cloud_cover_${p}hPa`] = fijo(h < 2300 ? bajas : 0);
  }
  hourly.precipitation = fijo(precip);
  return { model: nombre, hourly };
}
const cerca = (a, b, e = 0.05) => assert.ok(Math.abs(a - b) <= e, `${a} no es ${b}`);

test('interpola la temperatura y el viento a la altitud pedida', () => {
  const h = M.enAltitud([modelo()], 0, 3715, null, 12);
  cerca(h.temp, -4.65); cerca(h.viento, 10); cerca(h.dir, 270); assert.equal(h.cielo, 'despejado');
});
test('la mediana aguanta un modelo disparatado', () => {
  cerca(M.enAltitud([modelo(), modelo({ base: 1 }), modelo({ base: 40 })], 0, 3000, null, 12).temp, 1);
});
test('no inventa datos fuera de los niveles', () => assert.equal(M.enAltitud([modelo()], 0, 9000, null, 12), null));
test('isoterma de 0 °C y cota de nieve por debajo', () => {
  const c = M.cotas([modelo({ rh: 95 })], 0);
  cerca(c.cero, 3000, 20); assert.ok(c.cotaNieve < c.cero);
});
test('la corrección de Izaña se apaga con la altitud', () => {
  const cal = { temp: Array(24).fill(2), viento: { a: 0, b: 1 } }, sin = z => M.enAltitud([modelo()], 0, z, null, 12).temp, con = z => M.enAltitud([modelo()], 0, z, cal, 12).temp;
  cerca(con(2300) - sin(2300), 2); cerca(con(2900) - sin(2900), 1); cerca(con(3715) - sin(3715), 0);
});
test('mezcla el aire libre con el suelo de ICON en Izaña', () => {
  const r = modelo(), cal = { temp: Array(24).fill(-2), tempIcon: Array(24).fill(0) }, libre = M.enAltitud([r], 0, 2371, null, 12).temp;
  r.suelo = Array(24).fill(libre + 1);
  cerca(M.enAltitud([r], 0, 2371, cal, 12).temp - libre, -0.5);
});
test('las medidas mandan al principio y pierden peso después', () => {
  const s = M.serie([modelo()], 2371, null), base = s[0];
  const r = M.anclar(s, { time: T0, temp: base.temp + 3, viento: base.viento, base }, T0, 2371, 5);
  cerca(r[0].temp - s[0].temp, 3); cerca(r[5].temp - s[5].temp, 3 / Math.E); cerca(r[23].temp, s[23].temp);
});
test('una medida vieja no se usa', () => {
  const s = M.serie([modelo()], 2371, null);
  assert.equal(M.anclar(s, { time: T0, temp: 30, viento: 1, base: s[0] }, T0 + 7200, 2371), s);
});
test('nieva con frío y llueve con calor', () => {
  const frio = M.enAltitud([modelo({ base: -5, precip: 2, rh: 95 })], 0, 3000, null, 12), calor = M.enAltitud([modelo({ base: 6, precip: 2, rh: 95 })], 0, 3000, null, 12);
  assert.equal(frio.cielo, 'nieve'); cerca(frio.nieve, 1.4); assert.equal(calor.nieve, 0); assert.equal(calor.cielo, 'lluvia');
});
test('nieve por tramos de 6 h', () => cerca(M.nievePorTramos([modelo({ base: -5, precip: 1, rh: 95 })], 3000, null, T0, 12)[0].cm, 4.2));
test('mar de nubes', () => {
  assert.ok(M.marDeNubes([modelo({ bajas: 90 })], 0).techo < 2300);
  assert.equal(M.marDeNubes([modelo()], 0).techo, null);
});
test('sensación térmica con la fórmula oficial', () => { cerca(M.sensacion(-5, 30 / 3.6), -12.99, 0.1); assert.equal(M.sensacion(15, 10), 15); });
test('ventanas: respeta el límite de rachas y pide 3 horas', () => {
  const s = M.serie([modelo({ base: 8 })], 3000, { racha: 1.4 }), dia = t => t < T0 + 5 * 3600;
  assert.equal(M.ventanas(s, { racha: 15, sensacion: -5 }, dia).length, 1);
  assert.equal(M.ventanas(s, { racha: 13, sensacion: -5 }, dia).length, 0);
  assert.equal(M.ventanas(s, { racha: 15, sensacion: -5 }, t => t < T0 + 2 * 3600).length, 0);
});
test('juicio del día: bueno, a ratos o malo, y por qué', () => {
  const h = (i, x = {}) => ({ time: T0 + i * 3600, racha: 5, precip: 0, dentro: 0, modelos: 8, tormenta: 0, sensacion: 5, ...x });
  const dia = f => Array.from({ length: 10 }, (_, i) => h(i, f(i))), lim = { racha: 14, sensacion: -5 }, luz = () => true;
  assert.equal(M.juicio(dia(() => ({})), lim, luz).nivel, 'bueno');
  const ratos = M.juicio(dia(i => (i > 4 ? { racha: 20 } : {})), lim, luz);
  assert.equal(ratos.nivel, 'ratos'); assert.equal(ratos.motivos[0].que, 'racha'); assert.equal(ratos.ventana.horas.length, 5);
  assert.equal(M.juicio(dia(() => ({ sensacion: -9 })), lim, luz).nivel, 'malo');
  assert.equal(M.juicio(dia(() => ({})), lim, () => false), null);
});
test('sol y luna en Tenerife', () => {
  const { orto, ocaso } = ortoOcaso(T0, 28.27, -16.6), min = t => (t - Date.UTC(2026, 11, 24) / 1000) / 60;
  cerca(min(orto), 7 * 60 + 55, 4); cerca(min(ocaso), 18 * 60 + 15, 4);
  assert.equal(luna(T0).nombre, 'Luna llena'); assert.ok(luna(T0).iluminada > 0.98);
});

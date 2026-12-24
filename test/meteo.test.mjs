import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../web/js/meteo.js';

test('mediana ignora huecos', () => { assert.equal(m.median([null, 3, 1, undefined, 2]), 2); assert.equal(m.median([null]), null); });
test('dirección cruza el norte', () => { assert.equal(m.meanDirection([350, 10]), 0); assert.equal(m.meanDirection([0, 180]), null); });
test('temperatura en altura interpola y no extrapola', () => {
  const l = [{ z: 1500, t: 10 }, { z: 3000, t: 0 }];
  assert.equal(m.tempAtAltitude(l, 2250), 5);
  assert.equal(m.tempAtAltitude(l, 3500), null);
});
test('nieve según temperatura', () => { assert.equal(m.snowCm(10, -3), 7); assert.equal(m.snowCm(10, 1), 3.5); assert.equal(m.snowCm(10, 4), 0); assert.equal(m.snowCm(null, 0), null); });
test('combine cuenta solo modelos con dato', () => {
  const run = (t, p) => ({ hourly: { time: [0], temperature_2m: [t], precipitation: [p], cloud_cover: [50] } });
  const [h] = m.combine([run(20, 0), run(22, 1), run(null, 5)]);
  assert.equal(h.models, 2); assert.equal(h.temp, 21); assert.equal(h.wetVotes, 1);
});
test('los días se cortan en hora canaria', () => {
  assert.equal(m.dayKey(Date.UTC(2026, 6, 1, 23, 30) / 1000), '2026-07-02');
  assert.equal(m.dayKey(Date.UTC(2026, 11, 1, 23, 30) / 1000), '2026-12-01');
});
test('nieve por tramos: 6 h y sin inventar si falta un nivel', () => {
  const n = 13, time = Array.from({ length: n }, (_, i) => i * 3600), fill = v => Array(n).fill(v);
  const run = { hourly: { time, precipitation: fill(1), geopotential_height_850hPa: fill(1500), temperature_850hPa: fill(5), geopotential_height_700hPa: fill(3100), temperature_700hPa: fill(-5), geopotential_height_600hPa: fill(4300), temperature_600hPa: fill(-12) } };
  const [hi, low] = m.snowForecast([run], [3000, 1000], 0, 12);
  assert.equal(hi.blocks.length, 2);
  assert.ok(Math.abs(hi.blocks[0].cm - 4.2) < 1e-9);
  assert.equal(low.blocks[0].cm, null);
});
test('lluvia por modelo: solo cuentan los que cubren todo el día', () => {
  const time = [0, 3600, 7200], r = p => ({ model: 'x', hourly: { time, precipitation: p } });
  assert.deepEqual(m.lluviaPorModelo([r([1, 1, 0]), r([0, 0, 0]), r([5, null, null])], 0, 7200), { mm: 1, votos: 1, modelos: 2 });
});

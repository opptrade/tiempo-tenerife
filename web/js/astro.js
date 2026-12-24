// Sol y luna, con fórmulas de baja precisión (error de un par de minutos). Tiempos en segundos UTC.
const RAD = Math.PI / 180;
const dias = t => t / 86400 - 10957.5; // desde J2000

function solar(t) {
  const d = dias(t), g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = (23.439 - 0.00000036 * d) * RAD;
  return { ar: Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec: Math.asin(Math.sin(e) * Math.sin(l)), lon: l / RAD };
}

// Altura y ángulo horario, en grados. El ángulo es negativo hacia el este y positivo hacia el oeste.
function posicion(t, lat, lon, { ar, dec }) {
  const h = (280.46061837 + 360.98564736629 * dias(t) + lon) * RAD - ar;
  const altura = Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(h)) / RAD;
  return { altura, horario: Math.atan2(Math.sin(h), Math.cos(h)) / RAD };
}
export const sitioSol = (t, lat, lon) => posicion(t, lat, lon, solar(t));
// La latitud de la luna se desprecia: hasta 5 grados de error, de sobra para dibujarla.
export function sitioLuna(t, lat, lon) {
  const l = lonLuna(t) * RAD, e = 23.439 * RAD;
  return posicion(t, lat, lon, { ar: Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec: Math.asin(Math.sin(e) * Math.sin(l)) });
}

export function alturaSol(t, lat, lon) {
  const { ar, dec } = solar(t);
  const h = (280.46061837 + 360.98564736629 * dias(t) + lon) * RAD - ar;
  return Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(h)) / RAD;
}

// Orto y ocaso del día UTC que contiene t. En Canarias el día UTC y el local casi coinciden.
export function ortoOcaso(t, lat, lon) {
  const ini = Math.floor(t / 86400) * 86400;
  const busca = (a, b, borde = 0.833) => {
    const f = x => alturaSol(x, lat, lon) + borde;
    for (let i = 0; i < 20; i++) { const m = (a + b) / 2; if (f(a) * f(m) <= 0) b = m; else a = m; }
    return (a + b) / 2;
  };
  const medio = ini + 43200 - lon * 240;
  return { orto: busca(medio - 43200, medio), ocaso: busca(medio, medio + 43200), alba: busca(medio - 43200, medio, 6), noche: busca(medio, medio + 43200, 6) };
}

const FASES = ['Luna nueva', 'Luna creciente', 'Cuarto creciente', 'Gibosa creciente', 'Luna llena', 'Gibosa menguante', 'Cuarto menguante', 'Luna menguante'];

function lonLuna(t) {
  const d = dias(t), l = 218.316 + 13.176396 * d, m = (134.963 + 13.064993 * d) * RAD;
  const ms = (357.529 + 0.98560028 * d) * RAD, D = (297.85 + 12.190749 * d) * RAD;
  return l + 6.289 * Math.sin(m) + 1.274 * Math.sin(2 * D - m) + 0.658 * Math.sin(2 * D) - 0.186 * Math.sin(ms);
}

export function luna(t) {
  const edad = (((lonLuna(t) - solar(t).lon) % 360) + 360) % 360;
  return { angulo: edad, iluminada: (1 - Math.cos(edad * RAD)) / 2, nombre: FASES[Math.round(edad / 45) % 8] };
}

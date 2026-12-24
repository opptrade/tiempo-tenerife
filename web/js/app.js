import * as D from './datos.js';
import { $, leerGraficas, fallo } from './ui.js';
import { montana } from './vista-montana.js';
import { isla } from './vista-isla.js';
import { vistaMapa, pararMapa } from './vista-mapa.js';
import { estaciones } from './vista-estaciones.js';
import { nieve } from './vista-nieve.js';

const VISTAS = { montana, isla, mapa: vistaMapa, estaciones, nieve };
const raiz = $('#vista');
let lugares = null, actual = null, pintado = 0;

async function abrir(nombre) {
  if (!VISTAS[nombre]) nombre = 'montana';
  if (actual === 'mapa' && nombre !== 'mapa') pararMapa();
  const cambia = actual !== nombre;
  actual = nombre; pintado = Date.now();
  document.body.dataset.vista = nombre;
  document.querySelectorAll('nav a').forEach(a => (a.hash === '#' + nombre ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  // Cada vista estrena contenedor: así una respuesta lenta de la anterior no pinta encima.
  const caja = document.createElement('div');
  caja.className = 'vista ' + nombre;
  raiz.replaceChildren(caja);
  if (cambia) scrollTo(0, 0);
  try {
    lugares ??= await D.fijo('lugares.json');
    if (caja.isConnected) await VISTAS[nombre](caja, lugares);
  } catch (error) {
    console.error(error);
    if (caja.isConnected) caja.innerHTML = fallo('Algo ha fallado al preparar esta pantalla.');
  }
}

addEventListener('hashchange', () => abrir(location.hash.slice(1)));
document.addEventListener('click', e => { if (e.target.closest('[data-accion="actualizar"]')) { D.olvidar(); abrir(actual); } });
$('nav').addEventListener('click', e => { const a = e.target.closest('a'); if (a && a.hash === '#' + actual) scrollTo({ top: 0, behavior: 'smooth' }); });
// Al volver a la app tras un rato se refresca sola, sin perder el sitio.
const refrescar = async () => {
  if (document.visibilityState !== 'visible' || document.querySelector('dialog[open]') || Date.now() - pintado < 10 * 60000 || actual === 'mapa') return;
  const y = scrollY;
  await abrir(actual); scrollTo(0, y);
};
addEventListener('scroll', () => document.body.classList.toggle('bajado', scrollY > 200), { passive: true });
document.addEventListener('visibilitychange', refrescar);
setInterval(refrescar, 60000);
leerGraficas(document.body);
abrir(location.hash.slice(1) || 'montana');
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');

"""Descarga los datos que el navegador no puede pedir por su cuenta y los deja en web/data.

Si una fuente falla se conserva la última copia publicada, con su hora original:
la app enseña siempre de cuándo es cada dato.
"""
import ast
import datetime as dt
import html
import http.client
import io
import json
import pathlib
import re
import subprocess
import sys
import tarfile
import time
import urllib.request
from zoneinfo import ZoneInfo

import numpy as np
from PIL import Image

RAIZ = pathlib.Path(__file__).resolve().parent.parent
SALIDA = RAIZ / "web" / "data"
PUBLICADO = "https://opptrade.github.io/tiempo-tenerife/data/"
UTC = dt.timezone.utc

OGIMET = "https://www.ogimet.com/cgi-bin/getsynop"
AVISOS = "https://feeds.meteoalarm.org/api/v1/warnings/feeds-spain"
HARMONIE = "https://www.aemet.es/es/api-eltiempo/modelos/download/harmonie/CAN"
BOLETIN = "https://www.aemet.es/documentos/es/eltiempo/prediccion/montana/boletin_montana/BM_Teide.pdf"
TEIDE_HOY = "https://www.volcanoteide.com/es/teide-hoy"

# Recorte de los mapas: archipiélago completo.
OESTE, ESTE, SUR, NORTE = -18.5, -13.2, 25.6, 31.3


def bajar(url, espera=60, intentos=3):
    for i in range(intentos):
        try:
            peticion = urllib.request.Request(url, headers={"User-Agent": "tiempo-tenerife/1.0"})
            with urllib.request.urlopen(peticion, timeout=espera) as r:
                return r.read()
        except Exception:
            if i == intentos - 1:
                raise
            time.sleep(3 * (i + 1))


def iso(t):
    return t.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def guardar(nombre, datos):
    SALIDA.mkdir(parents=True, exist_ok=True)
    (SALIDA / nombre).write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")))


# --- Izaña, 2371 m -----------------------------------------------------------

def _temp(grupo):
    return (-1 if grupo[1] == "1" else 1) * int(grupo[2:]) / 10


def leer_synop(linea):
    """Convierte una línea de Ogimet en valores. Devuelve None si no trae datos."""
    campos = linea.strip().split(",")
    if len(campos) < 7 or not campos[0].isdigit() or "NIL" in campos[6]:
        return None
    t = dt.datetime(*map(int, campos[1:6]), tzinfo=UTC)
    grupos = campos[6].replace("=", "").split()
    if len(grupos) < 5 or grupos[0] != "AAXX":
        return None
    en_nudos = grupos[1][-1] in "34"
    a_ms = 0.514444 if en_nudos else 1.0
    cuerpo = grupos[3:]
    corte = cuerpo.index("333") if "333" in cuerpo else len(cuerpo)
    uno, tres = cuerpo[:corte], cuerpo[corte + 1:]
    if len(uno) < 2:
        return None
    d = {"t": iso(t)}
    vv = uno[0][3:]
    if vv.isdigit():
        v = int(vv)
        if v <= 50:
            d["vis"] = v / 10
        elif 56 <= v <= 80:
            d["vis"] = v - 50
    viento = re.fullmatch(r"[/\d](\d\d)(\d\d)", uno[1])
    if viento:
        d["dir"] = int(viento[1]) * 10 % 360
        d["viento"] = round(int(viento[2]) * a_ms, 1)
    for g in uno[2:]:
        if re.fullmatch(r"1[01]\d{3}", g):
            d["temp"] = _temp(g)
        elif re.fullmatch(r"2[01]\d{3}", g):
            d["rocio"] = _temp(g)
        elif re.fullmatch(r"3\d{4}", g):
            d["presion"] = int(g[1:]) / 10
    for i, g in enumerate(tres):
        if g == "90710" and i + 1 < len(tres) and re.fullmatch(r"911\d\d", tres[i + 1]):
            d["racha"] = round(int(tres[i + 1][3:]) * a_ms, 1)
        lluvia = re.fullmatch(r"6(\d{3})5", g)
        if lluvia:
            r = int(lluvia[1])
            d["lluvia"] = (r - 990) / 10 if r >= 990 else r
        nieve = re.fullmatch(r"4[/\d](\d{3})", g)
        if nieve and int(nieve[1]) < 997:
            d["nieve"] = int(nieve[1])
    if "temp" in d and "rocio" in d:
        e = lambda x: np.exp(17.625 * x / (243.04 + x))
        d["hum"] = round(float(100 * e(d["rocio"]) / e(d["temp"])))
    return d


def izana(ahora):
    ini = ahora - dt.timedelta(hours=49)
    url = f"{OGIMET}?begin={ini:%Y%m%d%H}00&end={ahora:%Y%m%d%H}59&block=60010"
    serie = [d for d in map(leer_synop, bajar(url).decode("latin1").splitlines()) if d]
    if not serie:
        raise ValueError("Izaña sin partes")
    guardar("izana.json", {"serie": serie, "hora": serie[-1]["t"]})


# --- Estaciones del Cabildo --------------------------------------------------

def resumen_estacion(valores):
    """Último valor de cada sensor y resumen de 24 h. valores: {alias: [(datetime, v)]}."""
    ultimas = [v[-1][0] for v in valores.values() if v]
    if not ultimas:
        return None
    fin = max(ultimas)
    d = {"t": iso(fin)}
    for alias, clave in (("TEMP", "temp"), ("HUM", "hum"), ("WSP", "viento"), ("WDR", "dir")):
        s = valores.get(alias)
        if s and fin - s[-1][0] <= dt.timedelta(minutes=30):
            d[clave] = round(s[-1][1], 1)
    dia = fin - dt.timedelta(hours=24)
    temp = [v for t, v in valores.get("TEMP", []) if t > dia]
    if len(temp) >= 100:
        d["min"], d["max"] = min(temp), max(temp)
    lluvia = [(t, v) for t, v in valores.get("RAIN", []) if t > dia]
    if lluvia:
        d["lluvia24"] = round(sum(v for _, v in lluvia), 1)
        d["lluvia1"] = round(sum(v for t, v in lluvia if t > fin - dt.timedelta(hours=1)), 1)
    viento = [v for t, v in valores.get("WSP", []) if t > dia]
    if viento:
        d["vientoMax"] = max(viento)
    horas = {}
    for t, v in valores.get("TEMP", []):
        if t > dia and t.minute == 0:
            horas[iso(t)] = v
    d["serie"] = [[k, v] for k, v in sorted(horas.items())]
    return d


# Valores imposibles en Tenerife: se descartan como fallo del sensor.
LIMITES = {"TEMP": (-15, 50), "HUM": (0, 100), "WSP": (0, 70), "WDR": (0, 360), "RAIN": (0, 60)}


class Cabildo:
    """Una sola conexión para todas las lecturas: el servidor corta a quien abre muchas."""

    def __init__(self):
        self.con = None

    def leer(self, ruta):
        for intento in (0, 1):
            try:
                self.con = self.con or http.client.HTTPSConnection("datos.tenerife.es", timeout=15)
                self.con.request("GET", "/api/meteo/latest" + ruta, headers={"User-Agent": "tiempo-tenerife/1.0"})
                return json.loads(self.con.getresponse().read())
            except (OSError, http.client.HTTPException):
                self.cerrar()
                if intento:
                    raise
                time.sleep(2)

    def cerrar(self):
        if self.con:
            self.con.close()
        self.con = None


def estaciones(ahora, pausa=0.35, tope=420):
    """Vamos despacio y de más alta a más baja: si algo falla, que no sea la montaña."""
    cabildo = Cabildo()
    fichas = json.loads((RAIZ / "scripts" / "estaciones.json").read_text())
    desde, hasta = (ahora - dt.timedelta(days=1)).date(), ahora.date() + dt.timedelta(days=1)
    empieza, salida, fallos = time.time(), [], 0
    for f in fichas:
        valores = {}
        for alias, sensor in f["sensores"].items():
            if time.time() - empieza > tope or fallos > 12:
                break
            ruta = f"/readings/station/{f['id']}/sensor/{sensor}/from/{desde}/to/{hasta}/1"
            try:
                bruto = cabildo.leer(ruta)["readings"]["sensors"][0]["values"]
                lo, hi = LIMITES[alias]
                valores[alias] = [
                    (dt.datetime.fromisoformat(v["observation_date"]).replace(tzinfo=UTC), float(v["observation_value"]))
                    for v in bruto
                    if isinstance(v["observation_value"], (int, float)) and lo <= v["observation_value"] <= hi
                ]
                fallos = 0
            except Exception as error:
                fallos += 1
                print("  sensor sin leer", f["nombre"], alias, repr(error)[:80])
                time.sleep(4)
            time.sleep(pausa)
        d = resumen_estacion(valores)
        if d:
            salida.append({k: f[k] for k in ("id", "nombre", "municipio", "lat", "lon", "alt")} | d)
    if len(salida) < 10:
        raise ValueError(f"solo {len(salida)} estaciones con datos")
    anteriores = {e["id"]: e for e in (previo("estaciones.json") or {}).get("estaciones", [])}
    vistas = {e["id"] for e in salida}
    salida += [e for i, e in anteriores.items() if i not in vistas]
    guardar("estaciones.json", {"hora": max(e["t"] for e in salida), "estaciones": salida})


# --- Avisos ------------------------------------------------------------------

ZONAS = ("Norte de Tenerife", "Este, sur y oeste de Tenerife", "Área metropolitana de Tenerife")


def avisos(ahora):
    lista = []
    for aviso in json.loads(bajar(AVISOS, 90))["warnings"]:
        for info in aviso["alert"].get("info", []):
            if not info.get("language", "").startswith("es"):
                continue
            zonas = [a["areaDesc"] for a in info.get("area", []) if a["areaDesc"].endswith(ZONAS)]
            fin = info.get("expires")
            if not zonas or not fin or dt.datetime.fromisoformat(fin) < ahora:
                continue
            nivel = next((p["value"] for p in info.get("parameter", []) if p["valueName"] == "awareness_level"), "")
            color = next((c for c in ("red", "orange", "yellow") if c in nivel), None)
            if color:
                lista.append({
                    "zonas": zonas, "nivel": color, "titulo": info.get("event", ""), "texto": info.get("description", ""),
                    "desde": info.get("onset") or info.get("effective"), "hasta": fin,
                })
    unicos = {json.dumps(a, sort_keys=True): a for a in lista}
    guardar("avisos.json", {"hora": iso(ahora), "avisos": sorted(unicos.values(), key=lambda a: a["desde"])})


# --- Boletín de montaña del Teide --------------------------------------------

def leer_boletin(texto):
    texto = re.split(r"\f", texto)
    texto = "\n".join(texto)
    # El pie legal se repite en cada página y parte los apartados.
    pie = re.compile(r"^\s*(AEMET: autorizado|Están a su disposición|AEMET en www|con alcance hasta).*$", re.M)
    texto = pie.sub("", texto)
    m = re.search(r"Día (\d+) de (\w+) de (\d+) a las (\d+):(\d+)", texto)
    if not m:
        raise ValueError("boletín sin fecha")
    meses = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()
    fecha = dt.date(int(m[3]), meses.index(m[2].lower()) + 1, int(m[1]))
    trozos = re.split(r"^\s*\d\.-\s*", texto, flags=re.M)[1:]
    dias = []
    for trozo in trozos:
        cab = re.match(r"Pron[oó]stico para el d[ií]a (\d+)", trozo)
        if not cab:
            continue
        dia = fecha
        while dia.day != int(cab[1]):
            dia += dt.timedelta(days=1)
        d = {"dia": str(dia), "apartados": [], "cotas": []}
        cuerpo = trozo.split("\n", 1)[1]
        limpio = lambda s: re.sub(r"\s+", " ", s).strip()
        for titulo in ("Estado del cielo", "Precipitaciones", "Tormentas", "Viento", "Temperaturas"):
            a = re.search(rf"^{titulo}:\s*(.+?)(?=^\S[^\n:]{{2,60}}:|^Viento en la|^Temperatura y|\Z)", cuerpo, re.S | re.M)
            if a:
                d["apartados"].append([titulo, limpio(a[1])])
        for z, v in re.findall(r"Viento en la atmósfera libre a (\d+) m:\s*([^\n]+)", cuerpo):
            d[f"viento{z}"] = limpio(v)
        for nombre, z, a, sa, b, sb in re.findall(
                r"^(\S[^\n(]*?) \((\d+) m\)\s+(-?\d+)\s+\(\s*(-?\d+)\)\s+(-?\d+)\s+\(\s*(-?\d+)\)", cuerpo, re.M):
            d["cotas"].append({"nombre": nombre, "alt": int(z), "min": int(a), "stMin": int(sa), "max": int(b), "stMax": int(sb)})
        iso0 = re.search(r"isoterma de 0 ºC[^:]*:\s*(\d+)", cuerpo)
        if iso0:
            d["iso0"] = int(iso0[1])
        dias.append(d)
    if not dias:
        raise ValueError("boletín sin pronóstico")
    return {"emitido": f"{fecha}T{int(m[4]):02d}:{m[5]}", "dias": dias}


def boletin(_):
    pdf = bajar(BOLETIN)
    texto = subprocess.run(["pdftotext", "-layout", "-", "-"], input=pdf, capture_output=True, check=True).stdout.decode()
    guardar("boletin.json", leer_boletin(texto))


# --- Teleférico y senderos ---------------------------------------------------

def leer_teide_hoy(pagina):
    """Página pública "Teide hoy" de Volcano Teide: apertura y termómetro de la estación superior, a 3555 m."""
    def tabla(titulo):
        trozo = pagina.split(titulo, 1)[1].split("</table>", 1)[0] if titulo in pagina else ""
        filas = []
        for f in re.findall(r"<tr.*?</tr>", trozo, re.S):
            celdas = [html.unescape(re.sub(r"<[^>]+>", "", c)).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", f, re.S)]
            estado = re.search(r"<span[^>]*>\s*([^<]{3,40}?)\s*</span>", f)
            if len(celdas) == 3 and estado:
                filas.append({"nombre": celdas[1].replace("Teleferico", "Teleférico"), "estado": html.unescape(estado[1])})
        return filas
    d = {"instalaciones": tabla("Estado de las instalaciones</h3>"), "senderos": tabla("Estado de los senderos</h3>")}
    m = re.search(r'\\"date\\":\\"(\d{4}-\d\d-\d\d \d\d:\d\d):\d\d\\",\\"temperature\\":\\"(-?[\d.]+) ?°C\\",\\"humidity\\":\\"(\d+) ?%', pagina)
    if m:
        d["medida"] = {"t": iso(dt.datetime.fromisoformat(m[1]).replace(tzinfo=ZoneInfo("Atlantic/Canary"))), "temp": float(m[2]), "hum": int(m[3]), "alt": 3555}
    if not d["instalaciones"]:
        raise ValueError("la página del Teide ha cambiado")
    return d


def teide(ahora):
    guardar("teide.json", {"hora": iso(ahora)} | leer_teide_hoy(bajar(TEIDE_HOY).decode("utf8")))


# --- Mapas HARMONIE-AROME ----------------------------------------------------

CAMPOS = {"11": "temp", "32": "viento", "228": "racha", "71": "nubes", "61_1HH": "lluvia"}
PALETAS = {
    "temp": [(-10, (120, 70, 190)), (-4, (150, 130, 225)), (0, (225, 238, 250)), (4, (120, 185, 235)), (8, (70, 150, 215)),
             (12, (60, 175, 165)), (16, (120, 190, 95)), (20, (225, 205, 80)), (24, (240, 160, 60)), (28, (226, 100, 55)),
             (34, (180, 45, 60)), (40, (110, 25, 60))],
    "viento": [(0, (235, 245, 245)), (15, (150, 215, 205)), (30, (90, 180, 140)), (45, (225, 200, 75)), (60, (235, 135, 55)),
               (80, (205, 60, 65)), (110, (140, 45, 130))],
    "lluvia": [(0.5, (150, 205, 240)), (1.5, (85, 165, 230)), (3.5, (45, 115, 210)), (7.5, (65, 75, 190)), (15, (140, 60, 180)),
               (30, (205, 60, 130)), (60, (230, 90, 60))],
}
PALETAS["racha"] = PALETAS["viento"]


def descodificar(im):
    """Pasa los colores de AEMET al valor central de su tramo. Sin dato: nan."""
    escala = re.search(r'ESCALA">(.*?)</Item>', str(im.tag_v2[42112]), re.S)[1].replace("&quot;", '"').replace("&apos;", "'")
    tramos = ast.literal_eval(escala)["Lista RGBA"]
    colores = np.array([[int(c) for c in t["RGBA"][:3]] for t in tramos], np.int32)
    valores = []
    for t in tramos:
        a, b = t["Valores"]
        valores.append(float(a) if b == "" else (float(a) + float(b)) / 2)
    a = np.asarray(im).astype(np.int32)
    d = ((a[..., None, :3] - colores) ** 2).sum(-1)
    v = np.array(valores, np.float32)[d.argmin(-1)]
    return np.where(a[..., 3] < 128, np.nan, v)


def suavizar(a, veces):
    """El JPEG de origen mete ruido en los bordes de cada tramo."""
    for _ in range(veces):
        p = np.pad(a, 1, mode="edge")
        a = (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:] + 2 * a) / 6
    return a


def mediana3(a):
    p = np.pad(a, 1, mode="edge")
    return np.median(np.stack([p[1 + i:p.shape[0] - 1 + i, 1 + j:p.shape[1] - 1 + j] for i in (-1, 0, 1) for j in (-1, 0, 1)]), 0)


def pintar(campo, a):
    ampliado = np.asarray(Image.fromarray(a.astype(np.float32)).resize((a.shape[1] * 3, a.shape[0] * 3), Image.BICUBIC))
    if campo == "nubes":
        rgb = np.full(ampliado.shape + (3,), 245, np.uint8)
        alfa = np.clip((ampliado - 15) / 85, 0, 1) * 225
    else:
        p = PALETAS[campo]
        xs = [v for v, _ in p]
        rgb = np.stack([np.interp(ampliado, xs, [c[i] for _, c in p]) for i in range(3)], -1).astype(np.uint8)
        alfa = np.clip((ampliado - 0.2) / 0.5, 0, 1) * 215 if campo == "lluvia" else np.full(ampliado.shape, 190.0)
    return Image.fromarray(np.dstack([rgb, alfa.astype(np.uint8)]), "RGBA")


def harmonie(ahora):
    lugares = json.loads((RAIZ / "web" / "lugares.json").read_text())
    tar = tarfile.open(fileobj=io.BytesIO(bajar(HARMONIE, 120)))
    patron = re.compile(r"down_(.+?)_(11|32|228|71|61_1HH)\.tif$")
    fotos, flechas = {}, {}
    # La dirección viene en grados hacia donde sopla (90 = hacia el este), en una rejilla de 0,2°.
    lons, lats = [round(-18.4 + i * 0.2, 1) for i in range(26)], [round(31.2 - i * 0.2, 1) for i in range(28)]
    for miembro in tar:
        d = re.search(r"down_(.+?)_direcc_viento_33\.geojson$", miembro.name)
        if d and miembro.isfile() and miembro.size < 1_000_000:
            rejilla = {tuple(round(v, 1) for v in f["geometry"]["coordinates"]): f["properties"]["ang_viento"]
                       for f in json.load(tar.extractfile(miembro))["features"]}
            flechas[iso(dt.datetime.fromisoformat(d[1]))] = [rejilla.get((x, y)) for y in lats for x in lons]
        m = patron.search(miembro.name)
        if m and miembro.isfile() and miembro.size < 5_000_000:
            fotos[(CAMPOS[m[2]], dt.datetime.fromisoformat(m[1]))] = tar.extractfile(miembro).read()
    horas = sorted({t for _, t in fotos})
    if len(horas) < 24:
        raise ValueError("HARMONIE incompleto")
    carpeta = SALIDA / "mapas"
    carpeta.mkdir(parents=True, exist_ok=True)
    puntos = {l["id"]: {c: [] for c in CAMPOS.values()} for l in lugares}
    for t in horas:
        for campo in CAMPOS.values():
            bruto = fotos.get((campo, t))
            if bruto is None:
                for p in puntos.values():
                    p[campo].append(None)
                continue
            im = Image.open(io.BytesIO(bruto))
            x0, y0 = -20.0125, 31.4875
            v = descodificar(im)
            v = np.where(np.isnan(v), 0.0, v)
            if campo != "lluvia":
                v = mediana3(mediana3(v))
            for l in lugares:
                f, c = int((y0 - l["lat"]) / 0.025), int((l["lon"] - x0) / 0.025)
                puntos[l["id"]][campo].append(round(float(v[f, c]), 2))
            f0, f1 = round((y0 - NORTE) / 0.025), round((y0 - SUR) / 0.025)
            c0, c1 = round((OESTE - x0) / 0.025), round((ESTE - x0) / 0.025)
            pintar(campo, suavizar(v[f0:f1, c0:c1], 1 if campo == "lluvia" else 2)).save(
                carpeta / f"{campo}-{t:%Y%m%d%H}.webp", quality=72, method=4)
    caja = [[y0 - f1 * 0.025, x0 + c0 * 0.025], [y0 - f0 * 0.025, x0 + c1 * 0.025]]
    guardar("flechas.json", {"lons": lons, "lats": lats, "horas": flechas})
    guardar("harmonie.json", {"hora": iso(ahora), "horas": [iso(t) for t in horas], "caja": caja, "puntos": puntos})


# --- Marcha general ----------------------------------------------------------

def previo(nombre):
    try:
        return json.loads(bajar(PUBLICADO + nombre, 20, 2))
    except Exception:
        return None


def conservar(nombre):
    d = previo(nombre)
    if d is None:
        return False
    guardar(nombre, d)
    if nombre == "harmonie.json":
        conservar("flechas.json")
        (SALIDA / "mapas").mkdir(parents=True, exist_ok=True)
        for h in d["horas"]:
            for campo in CAMPOS.values():
                f = f"{campo}-{h[:4]}{h[5:7]}{h[8:10]}{h[11:13]}.webp"
                try:
                    (SALIDA / "mapas" / f).write_bytes(bajar(PUBLICADO + "mapas/" + f, 20, 1))
                except Exception:
                    pass
    return True


OPEN_METEO = "https://api.open-meteo.com/v1/forecast"


def urls_altura():
    """Las mismas peticiones que hace la app en web/js/datos.js (urlsAltura)."""
    fuente = (RAIZ / "web" / "js" / "datos.js").read_text()
    modelos = re.findall(r"'(\w+)'", re.search(r"EN_ALTURA = \[(.*?)\]", fuente)[1])
    v = [f"{n}_{p}hPa" for p in (925, 850, 800, 700, 600, 500)
         for n in ("temperature", "geopotential_height", "wind_speed", "wind_direction", "relative_humidity")]
    v += [f"cloud_cover_{p}hPa" for p in (925, 900, 850, 800, 700, 600, 500, 400, 300)] + ["precipitation", "weather_code"]
    nubes = [f"cloud_cover_{p}hPa" for p in (925, 900, 850, 800, 700, 600, 500)]
    fin = "wind_speed_unit=ms&timeformat=unixtime&forecast_days=11"
    return (f"{OPEN_METEO}?latitude=28.27&longitude=-16.6&hourly={','.join(v)}&models={','.join(modelos)}&{fin}",
            f"{OPEN_METEO}?latitude=28.52&longitude=-16.6&hourly={','.join(nubes)}&models={','.join(modelos)}&{fin}",
            f"{OPEN_METEO}?latitude=28.309&longitude=-16.499&elevation=2371&hourly=temperature_2m&models=icon_global&{fin}")


def altura(ahora):
    """Copia de reserva de la previsión de montaña. Una vez por hora, para no abusar de Open-Meteo."""
    d = previo("altura.json")
    if not d or ahora - dt.datetime.fromisoformat(d["hora"]) > dt.timedelta(minutes=50):
        d = {"hora": iso(ahora), "partes": [json.loads(bajar(u, 60, 4)) for u in urls_altura()]}
    guardar("altura.json", d)


TAREAS = {"izana": izana, "avisos": avisos, "boletin": boletin, "teide": teide, "altura": altura, "harmonie": harmonie, "estaciones": estaciones}


def main(argumentos):
    """Sin argumentos lo baja todo. --rapido reutiliza las estaciones ya publicadas (tardan minutos)."""
    ahora = dt.datetime.now(UTC)
    rapido = "--rapido" in argumentos
    pedidas = [a for a in argumentos if a in TAREAS]
    estado = {}
    for nombre in pedidas or TAREAS:
        t = time.time()
        if rapido and nombre == "estaciones" and conservar("estaciones.json"):
            estado[nombre] = "copia anterior"
            continue
        try:
            TAREAS[nombre](ahora)
            estado[nombre] = "ok"
        except Exception as error:
            print("FALLO", nombre, repr(error)[:300])
            estado[nombre] = "copia anterior" if conservar(f"{nombre}.json") else "sin datos"
        print(f"{nombre}: {estado[nombre]} ({time.time() - t:.0f} s)")
    guardar("estado.json", {"hora": iso(ahora), "fuentes": estado})


if __name__ == "__main__":
    main(sys.argv[1:])

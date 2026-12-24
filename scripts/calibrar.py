"""Aprende de las medidas de Izaña (2371 m) cuánto se equivocan los modelos y escribe web/calibracion.json.

Se ejecuta una vez al mes con los últimos 45 días. Los errores que se publican salen siempre de días
que no se usaron para ajustar (validación por bloques), y solo se guarda si la corrección mejora.
"""
import datetime as dt
import json
import sys
import time

import numpy as np

from datos import OGIMET, RAIZ, UTC, bajar, iso, leer_synop

ALT, DIAS, BLOQUES = 2371, 45, 6
MODELOS = ("ecmwf_ifs025", "gfs_global", "icon_global", "icon_eu")
NIVELES = (850, 800, 700)
HISTORICO = "https://historical-forecast-api.open-meteo.com/v1/forecast"


def previsiones(ini, fin):
    alto = [f"{v}_{p}hPa" for p in NIVELES for v in ("temperature", "geopotential_height", "wind_speed")]
    suelo = ["temperature_2m", "wind_speed_10m", "wind_gusts_10m"]
    salida = {}
    for m in MODELOS:
        url = (f"{HISTORICO}?latitude=28.309&longitude=-16.499&elevation={ALT}&hourly={','.join(alto + suelo)}"
               f"&models={m}&wind_speed_unit=ms&start_date={ini}&end_date={fin}")
        salida[m] = json.loads(bajar(url, 280, 4))["hourly"]
        time.sleep(5)
    return salida


def medidas(ini, fin):
    url = f"{OGIMET}?begin={ini:%Y%m%d}0000&end={fin:%Y%m%d}2359&block=60010"
    partes = [d for d in map(leer_synop, bajar(url, 120).decode("latin1").splitlines()) if d]
    return {p["t"]: p for p in partes}


def al_aire(h, i, variable):
    """Valor del modelo interpolado a la altitud de Izaña entre niveles de presión."""
    par = [(h[f"geopotential_height_{p}hPa"][i], h[f"{variable}_{p}hPa"][i]) for p in NIVELES]
    par = sorted(x for x in par if None not in x)
    return np.interp(ALT, *zip(*par)) if len(par) > 1 and par[0][0] <= ALT <= par[-1][0] else np.nan


def reunir(modelos, obs):
    num = lambda v: np.nan if v is None else float(v)  # noqa: E731
    filas = []
    for i, t in enumerate(modelos["icon_global"]["time"]):
        o = obs.get(t + ":00Z")
        if not o or o.get("temp") is None or o.get("viento") is None:
            continue
        aire = [[al_aire(h, i, v) for h in modelos.values()] for v in ("temperature", "wind_speed")]
        if np.isfinite(aire).sum(1).min() < 2:
            continue
        icon, ec = modelos["icon_global"], modelos["ecmwf_ifs025"]
        filas.append([dt.datetime.fromisoformat(t).replace(tzinfo=UTC).timestamp() / 3600, *np.nanmedian(aire, 1),
                      num(icon["temperature_2m"][i]), num(ec["temperature_2m"][i]), num(ec["wind_speed_10m"][i]), num(ec["wind_gusts_10m"][i]),
                      o["temp"], o["viento"], num(o.get("racha"))])
    f = np.array(filas)
    return dict(zip(("t", "aire", "viento", "icon", "ec_t", "ec_v", "ec_g", "o_t", "o_v", "o_g"), f.T))


def por_hora(error, hora):
    """Error medio de cada hora del día, suavizado con las vecinas."""
    crudo = np.array([np.nanmean(error[hora == h]) for h in range(24)])
    return sum(p * np.roll(crudo, k) for k, p in ((-2, 1), (-1, 2), (0, 3), (1, 2), (2, 1))) / 9


def ajustar(d):
    hora = (d["t"] % 24).astype(int)
    pendiente = np.polyfit(d["viento"], d["o_v"], 1)[0]
    # A medio camino entre mínimos cuadrados y conservar la variabilidad: si no, los días fuertes se quedan cortos.
    b = (pendiente + d["o_v"].std() / d["viento"].std()) / 2
    c = {"temp": por_hora(d["o_t"] - d["aire"], hora), "tempIcon": por_hora(d["o_t"] - d["icon"], hora),
         "a": d["o_v"].mean() - b * d["viento"].mean(), "b": b}
    v = np.maximum(0, c["a"] + b * d["viento"])
    q = np.isfinite(d["o_g"]) & (v > 4)
    c["racha"] = (d["o_g"][q] * v[q]).sum() / (v[q] ** 2).sum()
    return c


def aplicar(c, d):
    hora = (d["t"] % 24).astype(int)
    temp = (d["aire"] + c["temp"][hora] + d["icon"] + c["tempIcon"][hora]) / 2
    viento = np.maximum(0, c["a"] + c["b"] * d["viento"])
    return temp, viento, viento * c["racha"]


def validar(d):
    n = len(d["t"])
    bloque = np.arange(n) * BLOQUES // n
    p = np.full((3, n), np.nan)
    for b in range(BLOQUES):
        dentro = bloque == b
        p[:, dentro] = aplicar(ajustar({k: v[~dentro] for k, v in d.items()}), {k: v[dentro] for k, v in d.items()})
    return p


def con_medida(t, error, memoria, plazo):
    """Error que queda a `plazo` horas si se corrige con lo medido ahora."""
    donde = {round(x): i for i, x in enumerate(t)}
    pares = [(i, donde[round(x) + plazo]) for i, x in enumerate(t) if round(x) + plazo in donde]
    a, b = np.array(pares).T
    return np.nanmean(np.abs(error[b] - error[a] * np.exp(-plazo / memoria)))


def coma(v, n=1):
    return f"{v:.{n}f}".replace(".", ",")


def main():
    fin = dt.datetime.now(UTC).date() - dt.timedelta(days=2)
    ini = fin - dt.timedelta(days=DIAS - 1)
    d = reunir(previsiones(ini, fin), medidas(ini, fin))
    n = len(d["t"])
    print("horas", n)
    if n < 500:
        sys.exit("Pocas horas para ajustar: se deja la calibración anterior.")
    pt, pv, pg = validar(d)
    eam = lambda p, o: float(np.nanmean(np.abs(p - o)))  # noqa: E731
    app = [eam(pt, d["o_t"]), eam(pv, d["o_v"]) * 3.6, eam(pg, d["o_g"]) * 3.6]
    otra = [eam(d["ec_t"], d["o_t"]), eam(d["ec_v"], d["o_v"]) * 3.6, eam(d["ec_g"], d["o_g"]) * 3.6]
    memoria = 8
    cerca = [con_medida(d["t"], d["o_t"] - pt, memoria, 1), con_medida(d["t"], d["o_v"] - pv, memoria, 1) * 3.6]
    print("app", app, "ECMWF", otra, "a 1 h", cerca)
    if app[0] >= otra[0] or app[1] >= otra[1]:
        sys.exit("La corrección no mejora: se deja la calibración anterior.")
    c = ajustar(d)
    margen = float(np.nanpercentile(d["o_g"] - pg, 90))
    salida = {
        "temp": [round(float(x), 2) for x in c["temp"]], "tempIcon": [round(float(x), 2) for x in c["tempIcon"]],
        "viento": {"a": round(float(c["a"]), 2), "b": round(float(c["b"]), 3)}, "racha": round(float(c["racha"]), 2),
        "margenRacha": round(margen, 1), "memoria": memoria, "hecha": iso(dt.datetime.now(UTC)),
        "prueba": {
            "rival": "ECMWF sin corregir",
            "texto": f"Comparado con {n} horas medidas en Izaña, a 2.371 m, del {ini:%d/%m} al {fin:%d/%m}.",
            "filas": [["Temperatura", f"{coma(app[0])} °C", f"{coma(otra[0])} °C"],
                      ["Viento medio", f"{app[1]:.0f} km/h", f"{otra[1]:.0f} km/h"], ["Rachas", f"{app[2]:.0f} km/h", f"{otra[2]:.0f} km/h"]],
            "nota": f"Previsiones del mismo día, probadas en días que no se usaron para ajustar; a varios días el error crece. Para la próxima hora, "
                    f"con lo medido en el momento, el error baja a {coma(cerca[0])} °C y {cerca[1]:.0f} km/h de viento. "
                    f"1 de cada 10 rachas supera lo previsto en más de {margen * 3.6:.0f} km/h: cuenta con ese margen.",
        },
    }
    (RAIZ / "web" / "calibracion.json").write_text(json.dumps(salida, ensure_ascii=False, indent=1) + "\n")


if __name__ == "__main__":
    main()

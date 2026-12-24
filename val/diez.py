import json, sys, re
sys.path.insert(0, '../scripts')
import datos as D
g = lambda u: json.loads(D.bajar(u, 60, 4))
json.dump({"hora": D.iso(D.dt.datetime.now(D.dt.timezone.utc)), "partes": [g(u) for u in D.urls_altura()]}, open('altura.json', 'w'))
f = open('../web/js/datos.js').read()
mod = ','.join(re.findall(r"'(\w+)'", re.search(r"EN_SUPERFICIE = \[(.*?)\]", f)[1]))
v = re.search(r"const v = '(temperature_2m,.*?)'", f)[1]
for n, a, b, z in (('la-laguna', 28.4874, -16.3159, 545), ('santa-cruz', 28.4636, -16.2518, 10)):
    json.dump(g(f"{D.OPEN_METEO}?latitude={a}&longitude={b}&elevation={z}&hourly={v}&models={mod}&wind_speed_unit=ms&timeformat=unixtime&forecast_days=11"), open(f'isla-{n}.json', 'w'))

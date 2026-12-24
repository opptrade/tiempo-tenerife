import json,urllib.request,datetime as D,concurrent.futures as cf,time,os
P=[850,800,700,600]
V=[f'{v}_{p}hPa' for p in P for v in('temperature','geopotential_height','wind_speed','wind_direction','relative_humidity')]+['temperature_2m','wind_speed_10m','wind_gusts_10m','precipitation']
M='ecmwf_ifs025 gfs_global icon_global icon_eu meteofrance_arpege_europe ukmo_global_deterministic_10km gem_global ecmwf_aifs025_single'.split()
J=[(D.date(2026,11,20)+D.timedelta(i),m) for i in range(0,33) for m in M]
T0=time.time()
def f(j):
    d,m=j
    if time.time()-T0>900: return
    u=f"https://single-runs-api.open-meteo.com/v1/forecast?latitude=28.309&longitude=-16.499&elevation=2371&hourly={','.join(V)}&wind_speed_unit=ms&run={d}T00:00&forecast_days=3&models={m}"
    for i in range(3):
        try: json.dump(json.load(urllib.request.urlopen(u,timeout=120)),open(f'r_{d}_{m}.json','w')); return
        except urllib.error.HTTPError as e: r=e.read()[:120]
        except Exception as e: r=repr(e)
        time.sleep(4)
    print(j,r,flush=True)
with cf.ThreadPoolExecutor(4) as ex: list(ex.map(f,J))
print('fin',time.time()-T0)

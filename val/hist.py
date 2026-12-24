import json,urllib.request,os,time
MS='ecmwf_ifs025 ecmwf_ifs gfs_global icon_global icon_eu meteofrance_arpege_europe ukmo_global_deterministic_10km gem_global ecmwf_aifs025_single'.split()
P=[850,800,750,700,650,600]
V=[f'{v}_{p}hPa' for p in P for v in('temperature','geopotential_height','wind_speed','wind_direction','relative_humidity')]+['temperature_2m','wind_speed_10m','wind_gusts_10m','precipitation']
D1=[f'{v}_previous_day{d}' for d in(1,2) for v in('temperature_2m','wind_speed_10m','wind_gusts_10m','precipitation')]
def get(u,p):
    if os.path.exists(p): return
    t=time.time()
    for i in range(6):
        try: json.dump(json.load(urllib.request.urlopen(u,timeout=150)),open(p,'w')); print(p,round(time.time()-t),flush=True); return
        except urllib.error.HTTPError as e: r=e.read()[:150]
        except Exception as e: r=repr(e)
        print(p,r,flush=True); time.sleep(6)
B="latitude=28.309&longitude=-16.499&elevation=2371&wind_speed_unit=ms&start_date=2026-11-20&end_date=2026-12-22"
for m in MS:
    get(f"https://historical-forecast-api.open-meteo.com/v1/forecast?{B}&hourly={','.join(V)}&models={m}",f'h_{m}.json')
for m in MS:
    get(f"https://previous-runs-api.open-meteo.com/v1/forecast?{B}&hourly={','.join(D1)}&models={m}",f'p_{m}.json')
print('fin')

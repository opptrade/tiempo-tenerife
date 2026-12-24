# Tiempo Tenerife

App web del tiempo en Tenerife, pensada para el iPhone y centrada en la montaña a partir de 2.100 m.

**https://opptrade.github.io/tiempo-tenerife/**

Para tenerla como una app: ábrela en Safari, toca Compartir y elige "Añadir a pantalla de inicio".

## Pantallas

- **Montaña**: temperatura, viento, rachas, sensación, nubes y nieve a siete altitudes, medidas reales a 2.400 y 3.555 m, si conviene subir cada uno de los próximos 10 días, mar de nubes, teleférico y senderos, boletín de AEMET y cámaras.
- **Isla**: quince lugares y tu ubicación, con previsión a 10 días, lluvia, calima, ultravioleta y mar.
- **Mapa**: satélite y mapas de viento, rachas, lluvia, nubes y temperatura.
- **Estaciones**: medidas de toda la isla.
- **Nieve**: nieve nueva por altitud, isoterma de 0 °C y hielo.

## Cómo se calcula la montaña

Los modelos ven un Teide mucho más bajo que el real, así que su dato "del suelo" no sirve arriba. Aquí se toma el aire libre de cada modelo a la altitud exacta, interpolando entre niveles de presión, y se usa la mediana de ocho modelos. Una corrección aprendida con las medidas de Izaña se aplica hasta 2.400 m y se apaga hacia 3.400 m. Las primeras horas se acercan a lo que se está midiendo en ese momento.

La previsión llega a 10 días. Los modelos de más detalle se acaban antes: hay ocho hasta el cuarto día y cuatro al final (ECMWF, ECMWF IA, GFS y GEM), así que desde el sexto día se presenta como tendencia.

La corrección y la prueba con datos que no se usaron para calcularla están en `web/calibracion.json`.

## Datos

| Fuente | Uso |
| --- | --- |
| [Open-Meteo](https://open-meteo.com) (CC BY 4.0) | Modelos ECMWF, GFS, ICON, ARPEGE, Met Office y GEM, calima de CAMS y mar |
| [AEMET](https://www.aemet.es) (© AEMET) | HARMONIE-AROME, boletín de montaña, avisos (por MeteoAlarm), Izaña (por Ogimet) y cámaras |
| [Cabildo de Tenerife](https://datos.tenerife.es) (CC BY) | Red de estaciones |
| [IAC](https://ocan.iac.es) | Observatorio del Teide, 2.400 m |
| [EUMETSAT](https://view.eumetsat.int) | Satélite Meteosat |
| [Volcano Teide](https://www.volcanoteide.com/es/teide-hoy) | Teleférico, senderos y termómetro de La Rambleta |

## Funcionamiento

La web es estática y no lleva compilación. `.github/workflows/datos.yml` baja cada 20 minutos lo que el navegador no puede pedir (`scripts/datos.py`) y publica en GitHub Pages. El resto lo pide el teléfono directamente. Si GitHub no arranca la tarea programada, `relevo.yml` la relanza. Cada fuente que falla conserva su última copia con su hora.

```
npm test                                  # pruebas
python3 scripts/datos.py --rapido         # datos en web/data
python3 -m http.server 8123 -d web        # abrir en local
```

Es una ayuda para planear, no sustituye a los avisos oficiales.

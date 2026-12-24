import datetime as dt
import pathlib
import sys
import unittest

RAIZ = pathlib.Path(__file__).parent
sys.path.insert(0, str(RAIZ.parent / "scripts"))
import datos  # noqa: E402


class Lectores(unittest.TestCase):
    def test_synop_izana(self):
        d = datos.leer_synop("60010,2026,12,23,22,00,AAXX 23221 60010 26/70 /1013 10078 21090 37729 47178 53002 333 006// "
                             "55300 59020 60005 91016 90710 91118==")
        self.assertEqual(d["t"], "2026-12-23T22:00:00Z")
        self.assertEqual((d["temp"], d["dir"], d["viento"], d["racha"]), (7.8, 100, 13, 18))

    def test_synop_nulo(self):
        self.assertIsNone(datos.leer_synop("60010,2026,12,23,22,00,NIL="))

    def test_boletin(self):
        b = datos.leer_boletin((RAIZ / "muestras" / "boletin.txt").read_text())
        self.assertGreaterEqual(len(b["dias"]), 3)
        teide = b["dias"][0]["cotas"][0]
        self.assertEqual(teide["alt"], 3715)
        self.assertLessEqual(teide["min"], teide["max"])

    def test_teide_hoy(self):
        d = datos.leer_teide_hoy((RAIZ / "muestras" / "teide-hoy.html").read_text())
        self.assertEqual(d["instalaciones"][0], {"nombre": "Teleférico", "estado": "Abierto"})
        self.assertIn({"nombre": "Pico del Teide", "estado": "Abierto"}, d["senderos"])
        self.assertEqual((d["medida"]["t"], d["medida"]["temp"]), ("2026-12-24T00:30:00Z", 5.0))

    def test_estacion(self):
        fin = dt.datetime(2026, 12, 24, 12, tzinfo=dt.timezone.utc)
        t = [fin - dt.timedelta(minutes=10 * i) for i in range(150)][::-1]
        r = datos.resumen_estacion({"TEMP": [(x, 10.0) for x in t], "RAIN": [(x, 0.1) for x in t]})
        self.assertEqual((r["temp"], r["lluvia24"], r["lluvia1"]), (10.0, 14.4, 0.6))


if __name__ == "__main__":
    unittest.main()

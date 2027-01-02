# @funcion Verificar la base del proyecto
# @criterio Exige documentos, instrucciones coherentes y pruebas que se conservan
# @riesgo alto
# @archivos scripts/cierre.py
import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("cierre", Path(__file__).with_name("cierre.py"))
cierre = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cierre)


class Cierre(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        for nombre in cierre.DOCS:
            (self.root / nombre).write_text("Reglas", encoding="utf8")
        (self.root / "test.py").write_text("def test_control(): pass", encoding="utf8")

    def test_importacion(self):
        (self.root / "CLAUDE.md").write_text("@AGENTS.md", encoding="utf8")
        cierre.verificar(self.root, ["test.py"])

    def test_instrucciones_distintas(self):
        (self.root / "CLAUDE.md").write_text("Otra regla", encoding="utf8")
        with self.assertRaisesRegex(ValueError, "CLAUDE"):
            cierre.verificar(self.root, ["test.py"])

    def test_falta_prueba(self):
        with self.assertRaisesRegex(ValueError, "test_ausente"):
            cierre.verificar(self.root, ["test_ausente.py"])

    def test_documento_vacio(self):
        (self.root / "STATUS.md").write_text(" ", encoding="utf8")
        with self.assertRaisesRegex(ValueError, "STATUS"):
            cierre.verificar(self.root, ["test.py"])


if __name__ == "__main__":
    unittest.main()

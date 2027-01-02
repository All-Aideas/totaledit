"""Control de cierre. No instala paquetes ni publica, no lee credenciales."""
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
DOCS = "README.md AGENTS.md CLAUDE.md STATUS.md BITACORA.md MEMORY.md MATRIZ.md".split()
PRUEBAS = ["tests/umbral.test.mjs","tests/pausas.test.mjs"]
COMANDOS = [["node","--test","tests/umbral.test.mjs","tests/pausas.test.mjs"]]


def verificar(root, pruebas):
    print("[INICIO] verificar documentación y registro", flush=True)
    for nombre in DOCS + pruebas:
        p = root / nombre
        if not p.is_file() or p.is_symlink() or not p.read_text(encoding="utf-8-sig").strip():
            raise ValueError("Ausente o vacío " + nombre)
    regla = (root/"AGENTS.md").read_text(encoding="utf-8-sig").strip()
    claude = (root/"CLAUDE.md").read_text(encoding="utf-8-sig").strip()
    if claude != regla and claude != "@AGENTS.md":
        raise ValueError("CLAUDE.md y AGENTS.md tienen instrucciones distintas")
    print("[OK] verificar documentación y registro", flush=True)


def ejecutar(orden):
    nombre = " ".join(orden)
    print("[INICIO]", nombre, flush=True)
    binario = sys.executable if orden[0] == "python" else shutil.which(orden[0])
    if not binario:
        raise ValueError("Falta " + orden[0])
    r = subprocess.run([binario, *orden[1:]], cwd=ROOT, timeout=600)
    if r.returncode:
        raise ValueError(nombre + " terminó con código " + str(r.returncode))
    print("[OK]", nombre, flush=True)


def main():
    try:
        verificar(ROOT, PRUEBAS)
        ejecutar(["python", "scripts/test_cierre.py"])
        for orden in COMANDOS:
            ejecutar(orden)
        return 0
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        origen = exc.__traceback__
        while origen.tb_next and origen.tb_next.tb_frame.f_code.co_filename == __file__:
            origen = origen.tb_next
        motivo = str(exc) if type(exc) is ValueError else type(exc).__name__
        print("[ERROR]", origen.tb_frame.f_code.co_name, "scripts/cierre.py", origen.tb_lineno, motivo, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())

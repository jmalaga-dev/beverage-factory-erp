"""Genera MANUAL.pdf desde MANUAL.md (python-markdown + Chrome sin ventana).

Uso, desde la raíz del repo:  python backend/scripts/generar_manual_pdf.py

El estilo es el mismo con que se armó el PDF desde el 27-10-2026; antes vivía en un
scratchpad de Claude y se guardó aquí el 19-12-2026 para no perderlo.
Edge sin ventana no escribe el PDF en esta PC: se usa Chrome.
"""
import subprocess
import sys
import tempfile
from pathlib import Path

import markdown

RAIZ = Path(__file__).resolve().parents[2]
CHROME = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")
CABEZA = (
    '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Manual de uso — Fábrica V2</title><style>'
    "@page{size:Letter;margin:18mm 16mm}body{font-family:'Segoe UI',sans-serif;font-size:10.5pt;line-height:1.45;color:#222}\n"
    "h1{font-size:20pt;border-bottom:2px solid #555;padding-bottom:4px}h2{font-size:14pt;margin-top:1.4em;border-bottom:1px solid #aaa}h3{font-size:12pt}\n"
    "table{border-collapse:collapse;width:100%;font-size:9.5pt}th,td{border:1px solid #bbb;padding:3px 6px;text-align:left;vertical-align:top}th{background:#eee}\n"
    "code{font-family:Consolas,monospace;font-size:9pt;background:#f2f2f2;padding:0 2px}pre{background:#f2f2f2;padding:6px}</style></head><body>"
)


def main() -> int:
    cuerpo = markdown.markdown((RAIZ / "MANUAL.md").read_text(encoding="utf-8"), extensions=["tables", "fenced_code"])
    with tempfile.TemporaryDirectory() as tmp:
        html = Path(tmp) / "manual.html"
        pdf = Path(tmp) / "MANUAL.pdf"
        html.write_text(CABEZA + cuerpo + "</body></html>", encoding="utf-8")
        # Perfil propio y temporal: no se mezcla con el Chrome que José Luis tenga abierto.
        subprocess.run([str(CHROME), "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
                        f"--user-data-dir={Path(tmp) / 'perfil'}",
                        f"--print-to-pdf={pdf}", html.as_uri()], capture_output=True, timeout=120)
        if not pdf.is_file() or pdf.stat().st_size == 0:
            print("Chrome no escribió el PDF.", file=sys.stderr)
            return 1
        (RAIZ / "MANUAL.pdf").write_bytes(pdf.read_bytes())
    print(f"MANUAL.pdf listo ({(RAIZ / 'MANUAL.pdf').stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())

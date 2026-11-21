import os, sys, shutil, subprocess, tempfile, time, json
from pathlib import Path
from playwright.sync_api import sync_playwright

repo = Path(sys.argv[1])
out = Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
tmp = Path(tempfile.mkdtemp(prefix="pdfcheck-"))
ws = tmp / "workspace"; ws.mkdir()
shutil.copy(repo / "tests/fixtures/pdf/multipage.pdf", ws / "multipage.pdf")
real = Path(r"C:\Users\MuhammadShazil\Documents\DDTech.Operations (2)\docs\DDTech-Operations-Architecture.pdf")
if real.exists(): shutil.copy(real, ws / "real.pdf")
env = dict(os.environ, AG_DATA=str(tmp), AG_TOKEN="pdfcheck-token-0123456789")
port = 8799
proc = subprocess.Popen([str(repo / ".venv/Scripts/python.exe"), "-m", "agents_dialpad", "serve", "--port", str(port), "--quiet"],
                        cwd=str(repo), env=env, stdout=subprocess.DEVNULL, stderr=open(out / "server.log", "w"))
time.sleep(4)
results = {}
try:
    with sync_playwright() as p:
        b = p.webkit.launch()
        ctx = b.new_context(**p.devices["iPhone 15 Pro Max"])
        page = ctx.new_page()
        logs = []
        page.on("console", lambda m: logs.append(f"{m.type}: {m.text}"))
        page.on("pageerror", lambda e: logs.append(f"pageerror: {e}"))
        page.goto(f"http://127.0.0.1:{port}/#token=pdfcheck-token-0123456789")
        page.wait_for_timeout(2500)
        for name in ["multipage.pdf", "real.pdf"]:
            if not (ws / name).exists(): continue
            page.evaluate(f"openFileViewer('workspace', '{name}')")
            page.wait_for_timeout(5000)
            page.screenshot(path=str(out / f"{name}.png"))
            results[name] = page.evaluate("""() => ({
              reader: !!document.querySelector('dialog.pdf-reader-dlg[open]'),
              canvases: [...document.querySelectorAll('.pdf-pages canvas')].filter(c => c.width > 0).length,
              indicator: (document.querySelector('.pdf-page-indicator')||{}).textContent || null,
              toast: (document.getElementById('toast')||{}).textContent || null,
            })""")
            page.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close())")
            page.wait_for_timeout(500)
        b.close()
finally:
    proc.terminate()
print(json.dumps(results, indent=1))
print("\n".join(logs[-30:]))

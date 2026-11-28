"""Copy static/ into dist/ and rebuild dist/index.html from the template, no Oracle needed.

Run:  python tools/sync_html.py
"""
import os
import re
import shutil

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DIST = os.path.join(ROOT, "dist")

with open(os.path.join(DIST, "index.html"), encoding="utf-8") as f:
    old = f.read()
stamp = re.search(r'EBIKE_SNAPSHOT = "([^"]+)"', old).group(1)

with open(os.path.join(ROOT, "templates", "index.html"), encoding="utf-8") as f:
    html = f.read()
html = re.sub(r"\{\{ url_for\('static', filename='([^']+)'\) \}\}", r"/static/\1", html)
html = html.replace("{{ good }}", "95").replace("{{ watch }}", "92")
flag = f'<script>window.EBIKE_STATIC = true; window.EBIKE_SNAPSHOT = "{stamp}";</script>\n  '
html = html.replace('<script src="https://unpkg.com/maplibre-gl', flag + '<script src="https://unpkg.com/maplibre-gl', 1)

with open(os.path.join(DIST, "index.html"), "w", encoding="utf-8", newline="\n") as f:
    f.write(html)
shutil.copytree(os.path.join(ROOT, "static"), os.path.join(DIST, "static"), dirs_exist_ok=True)
print("dist synced, snapshot", stamp)

"""Build a read-only snapshot of the app for static hosting (Vercel).

Reads everything from Oracle once through the Flask routes and writes dist/:
index.html, static/, data/*.json. The online copy shows the data; the actions
(log service, swap battery) stay in the live local demo because they run PL/SQL.

Run:  set EBIKE_DB_PASSWORD=...  then  python tools/export_static.py
"""
import datetime
import json
import os
import shutil
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, ROOT)
from app import app  # noqa: E402

DIST = os.path.join(ROOT, "dist")


def get(client, path):
    r = client.get(path)
    if r.status_code != 200:
        raise SystemExit(f"{path} -> {r.status_code}")
    return r.get_json()


def main():
    if os.path.isdir(DIST):
        shutil.rmtree(DIST)
    os.makedirs(os.path.join(DIST, "data"))
    shutil.copytree(os.path.join(ROOT, "static"), os.path.join(DIST, "static"))
    stamp = datetime.date.today().isoformat()

    with app.test_client() as c:
        data = {
            "bikes": get(c, "/api/bikes"),
            "options": get(c, "/api/options"),
            "summary": get(c, "/api/summary"),
            "activity": get(c, "/api/activity"),
            "overdue": get(c, "/api/overdue?limit=12"),
        }
        details = {str(b["bike_id"]): get(c, f"/api/bike/{b['bike_id']}") for b in data["bikes"]}
        html = c.get("/").get_data(as_text=True)

    for name, obj in {**data, "bike_details": details}.items():
        with open(os.path.join(DIST, "data", f"{name}.json"), "w", encoding="utf-8") as f:
            json.dump(obj, f, separators=(",", ":"), default=str)

    flag = f'<script>window.EBIKE_STATIC = true; window.EBIKE_SNAPSHOT = "{stamp}";</script>\n  '
    html = html.replace('<script src="https://unpkg.com/maplibre-gl', flag + '<script src="https://unpkg.com/maplibre-gl', 1)
    with open(os.path.join(DIST, "index.html"), "w", encoding="utf-8") as f:
        f.write(html)
    print(f"snapshot {stamp}: {len(data['bikes'])} bikes, {len(details)} details -> {DIST}")


if __name__ == "__main__":
    main()

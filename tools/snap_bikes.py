"""Place every bike on a real Kigali road (updates BIKE.lat / BIKE.lon in Oracle).

Run once after fetch_roads.py:  python tools/snap_bikes.py
"""
import json
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from db import get_conn  # noqa: E402

ROADS = os.path.join(os.path.dirname(__file__), "..", "static", "data", "kigali_roads.geojson")


def main():
    random.seed(29273)
    with open(ROADS, encoding="utf-8") as f:
        roads = json.load(f)["features"]
    # main and secondary roads, where moto-taxis wait and ride
    points = [c for r in roads if r["properties"]["rank"] <= 2 for c in r["geometry"]["coordinates"]]
    with get_conn() as conn:
        cur = conn.cursor()
        cur.execute("select bike_id from bike order by bike_id")
        ids = [r[0] for r in cur.fetchall()]
        rows = [(lat, lon, bid) for bid in ids for lon, lat in [random.choice(points)]]
        cur.executemany("update bike set lat = :1, lon = :2 where bike_id = :3", rows)
        conn.commit()
    print(f"placed {len(ids)} bikes on {len(points)} road points")


if __name__ == "__main__":
    main()

"""Download Kigali roads from OpenStreetMap (Overpass API) and save them as GeoJSON.

Run once:  python tools/fetch_roads.py
Output:    static/data/kigali_roads.geojson
"""
import json
import os
import urllib.parse
import urllib.request

BBOX = (-2.02, 29.98, -1.88, 30.17)  # south, west, north, east (Kigali)
OUT = os.path.join(os.path.dirname(__file__), "..", "static", "data", "kigali_roads.geojson")

QUERY = f"""
[out:json][timeout:120];
(
  way["highway"~"^(trunk|primary|secondary|tertiary|trunk_link|primary_link|secondary_link|tertiary_link|unclassified|residential)$"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
);
out geom;
"""

MAJOR = {"trunk": 1, "trunk_link": 1, "primary": 1, "primary_link": 1,
         "secondary": 2, "secondary_link": 2, "tertiary": 2, "tertiary_link": 2}


def main():
    data = urllib.parse.urlencode({"data": QUERY}).encode()
    req = urllib.request.Request("https://overpass-api.de/api/interpreter", data=data,
                                 headers={"User-Agent": "ebikecare-student-project/1.0"})
    with urllib.request.urlopen(req, timeout=180) as r:
        raw = json.load(r)

    features = []
    for el in raw.get("elements", []):
        geom = el.get("geometry")
        if el.get("type") != "way" or not geom or len(geom) < 2:
            continue
        hw = el.get("tags", {}).get("highway", "")
        coords = [[round(p["lon"], 5), round(p["lat"], 5)] for p in geom]
        features.append({
            "type": "Feature",
            "properties": {"rank": MAJOR.get(hw, 3), "name": el.get("tags", {}).get("name", "")},
            "geometry": {"type": "LineString", "coordinates": coords},
        })

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": features}, f, separators=(",", ":"))
    counts = {k: sum(1 for x in features if x["properties"]["rank"] == k) for k in (1, 2, 3)}
    print(f"saved {len(features)} roads ({counts}) to {os.path.abspath(OUT)}")


if __name__ == "__main__":
    main()

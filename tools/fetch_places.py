"""Download Kigali neighbourhood names and a few landmarks from OpenStreetMap (Overpass).

Run once:  python tools/fetch_places.py
Output:    static/data/kigali_places.geojson
"""
import json
import os
import urllib.parse
import urllib.request

BBOX = "-2.02,29.98,-1.88,30.17"
OUT = os.path.join(os.path.dirname(__file__), "..", "static", "data", "kigali_places.geojson")

QUERY = f"""
[out:json][timeout:90];
(
  node["place"~"^(suburb|neighbourhood|quarter)$"]["name"]({BBOX});
  nwr["aeroway"="aerodrome"]["name"]({BBOX});
  nwr["leisure"="stadium"]["name"]({BBOX});
  nwr["amenity"="bus_station"]["name"]({BBOX});
  nwr["amenity"="marketplace"]["name"]({BBOX});
  nwr["tourism"="museum"]["name"]({BBOX});
);
out center;
"""


# OSM has lots of small shops and stops; keep the places people actually give directions by
LANDMARKS = {"Kigali International Airport", "Amahoro National Stadium", "BK Arena", "Kigali Pelé Stadium",
             "Kigali Genocide Memorial", "Kimironko Market", "Nyabugogo Bus Station", "Remera Bus Station",
             "Kicukiro Market", "Kandt House Museum", "Campaign Against Genocide Museum", "Kigali CBD Bus Station",
             "Nyamirambo Market Place"}
SKIP = {"Deutsche Welle"}


def kind(tags):
    if "place" in tags:
        return "area"
    return "landmark"


def main():
    data = urllib.parse.urlencode({"data": QUERY}).encode()
    req = urllib.request.Request("https://overpass-api.de/api/interpreter", data=data,
                                 headers={"User-Agent": "ebikecare-student-project/1.0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        raw = json.load(r)

    seen, features = set(), []
    for el in raw.get("elements", []):
        tags = el.get("tags", {})
        name = tags.get("name:en") or tags.get("name")
        lat = el.get("lat") or el.get("center", {}).get("lat")
        lon = el.get("lon") or el.get("center", {}).get("lon")
        if not name or lat is None or name.lower() in seen:
            continue
        seen.add(name.lower())
        k = kind(tags)
        if name in SKIP or (k == "landmark" and name not in LANDMARKS):
            continue
        features.append({
            "type": "Feature",
            "properties": {"name": name, "kind": k, "rank": 1 if tags.get("place") == "suburb" else 2},
            "geometry": {"type": "Point", "coordinates": [round(lon, 5), round(lat, 5)]},
        })

    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": features}, f, ensure_ascii=False, separators=(",", ":"))
    print(len(features), "places;", sum(f["properties"]["kind"] == "landmark" for f in features), "landmarks")


if __name__ == "__main__":
    main()

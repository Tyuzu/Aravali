import json
from pathlib import Path

root = Path(__file__).resolve().parent.parent
source = root / ".cache-india-maps" / "district" / "india_district.geojson"
out = root / "front" / "public" / "assets" / "maps" / "data" / "haryana-districts.json"

with source.open("r", encoding="utf-8") as handle:
    collection = json.load(handle)

features = []
for feature in collection["features"]:
    properties = feature["properties"]
    if properties.get("NAME_1") == "Haryana":
        name = properties.get("NAME_2")
        aliases = {
            "Gurgaon": "Gurugram",
            "Sonepat": "Sonipat",
            "Yamuna Nagar": "Yamunanagar",
        }
        features.append({
            "name": aliases.get(name, name),
            "geometry": feature["geometry"],
        })

out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps({"features": features}, separators=(",", ":")), encoding="utf-8")
print(f"Generated {len(features)} Haryana district boundaries at {out}")

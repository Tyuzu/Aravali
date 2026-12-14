import html
import json
from pathlib import Path

root = Path(__file__).resolve().parent.parent
geo_path = root / ".cache-india-maps/state/india_telengana.geojson"
out_dir = root / "front/public/assets/maps/india"
out_dir.mkdir(parents=True, exist_ok=True)

with geo_path.open("r", encoding="utf-8") as f:
    collection = json.load(f)

features = collection["features"]
coords = []
for feature in features:
    geometry = feature["geometry"]
    polygons = geometry["coordinates"] if geometry["type"] == "Polygon" else [poly for multi in geometry["coordinates"] for poly in multi]
    for polygon in polygons:
        ring = polygon if isinstance(polygon[0][0], (int, float)) else polygon[0]
        coords.extend(ring)

longitudes = [point[0] for point in coords]
latitudes = [point[1] for point in coords]
min_lon, max_lon = min(longitudes), max(longitudes)
min_lat, max_lat = min(latitudes), max(latitudes)

width = height = 4096
padding = 260
scale = min((width - padding * 2) / (max_lon - min_lon), (height - padding * 2) / (max_lat - min_lat))
map_width = (max_lon - min_lon) * scale
map_height = (max_lat - min_lat) * scale
offset_x = (width - map_width) / 2
offset_y = (height - map_height) / 2

def project(lon, lat):
    x = offset_x + (lon - min_lon) * scale
    y = offset_y + (max_lat - lat) * scale
    return f"{x:.1f},{y:.1f}"

def polygon_points(ring):
    return " ".join(project(point[0], point[1]) for point in ring)

def geometry_polygons(geometry):
    if geometry["type"] == "Polygon":
        return geometry["coordinates"]
    return [ring for multi in geometry["coordinates"] for ring in multi]

map_entities = {
    "andaman-nicobar": ["Andaman and Nicobar"],
    "andhra-pradesh": ["Andhra Pradesh"],
    "arunachal-pradesh": ["Arunachal Pradesh"],
    "assam": ["Assam"],
    "bihar": ["Bihar"],
    "chandigarh": ["Chandigarh"],
    "chhattisgarh": ["Chhattisgarh"],
    "dadra-nagar-haveli-daman-diu": ["Dadra and Nagar Haveli", "Daman and Diu"],
    "delhi": ["Delhi"],
    "goa": ["Goa"],
    "gujarat": ["Gujarat"],
    "haryana": ["Haryana"],
    "himachal-pradesh": ["Himachal Pradesh"],
    "jammu-kashmir": ["Jammu and Kashmir"],
    "jharkhand": ["Jharkhand"],
    "karnataka": ["Karnataka"],
    "kerala": ["Kerala"],
    "ladakh": [],
    "lakshadweep": ["Lakshadweep"],
    "madhya-pradesh": ["Madhya Pradesh"],
    "maharashtra": ["Maharashtra"],
    "manipur": ["Manipur"],
    "meghalaya": ["Meghalaya"],
    "mizoram": ["Mizoram"],
    "nagaland": ["Nagaland"],
    "odisha": ["Orissa"],
    "puducherry": ["Puducherry"],
    "punjab": ["Punjab"],
    "rajasthan": ["Rajasthan"],
    "sikkim": ["Sikkim"],
    "tamil-nadu": ["Tamil Nadu"],
    "telangana": ["Telangana"],
    "tripura": ["Tripura"],
    "uttar-pradesh": ["Uttar Pradesh"],
    "uttarakhand": ["Uttaranchal"],
    "west-bengal": ["West Bengal"],
}

for entity, source_names in map_entities.items():
    title_feature = next((f for f in features if f["properties"]["NAME_1"] in source_names), None)
    title = {
        "andaman-nicobar": "Andaman and Nicobar Islands",
        "dadra-nagar-haveli-daman-diu": "Dadra and Nagar Haveli and Daman and Diu",
        "odisha": "Odisha",
        "ladakh": "Ladakh",
        "uttarakhand": "Uttarakhand",
    }.get(entity, title_feature["properties"]["NAME_1"] if title_feature else entity.replace("-", " ").title())

    paths = []
    for feature in features:
        name = feature["properties"]["NAME_1"]
        if name not in source_names:
            continue
        for polygon in geometry_polygons(feature["geometry"]):
            ring = polygon
            paths.append(f'<polygon points="{polygon_points(ring)}" fill="#54a4c8" fill-opacity="0.62" stroke="#0b6ea8" stroke-width="20" stroke-linejoin="round"/>')

    background_paths = []
    for feature in features:
        name = feature["properties"]["NAME_1"]
        if name in source_names:
            continue
        for polygon in geometry_polygons(feature["geometry"]):
            background_paths.append(f'<polygon points="{polygon_points(polygon)}" fill="#eee8d5" stroke="#8f846c" stroke-width="7" stroke-linejoin="round"/>')

    safe_title = html.escape(title)
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4096 4096" role="img" aria-label="{safe_title} map">
  <defs>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#1f2d2d" flood-opacity="0.20"/>
    </filter>
  </defs>
  <rect width="4096" height="4096" fill="#f7f1df"/>
  <g id="india-outline">{"".join(background_paths)}</g>
  <g id="selected-state" filter="url(#shadow)">{"".join(paths)}</g>
  <g font-family="Segoe UI, Arial, sans-serif" text-anchor="middle">
    <rect x="1160" y="3580" width="1776" height="230" rx="115" fill="#fff" fill-opacity="0.92" stroke="#d4c9ae" stroke-width="8"/>
    <text x="2048" y="3735" fill="#1f2d2d" font-size="92" font-weight="700">{safe_title}</text>
  </g>
</svg>'''

    (out_dir / f"{entity}.svg").write_text(svg, encoding="utf-8")

print(f"Generated {len(map_entities)} state SVG maps in {out_dir}")

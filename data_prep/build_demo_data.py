"""
Builds data.js for the Engagement Network public dashboard DEMO.

REAL (public City data, fetched when this script runs, cached in data_prep/cache/):
  * the 5 council district boundaries           (maps.raleighnc.gov, Boundaries MapServer layer 2)
  * the Citizen Advisory Council boundaries     (public CAC layer: name, description, location, cadence only)
  * the 20 community center / meeting space points (EN_Park_Centers public layer: name and council district only)
FICTIONAL (generated here, deterministic):
  * ~64 Engagement Network groups, their descriptions, contacts, and their meetings

Nothing personal is used. Every fictional group has an example.org website/email and a 555-01xx phone number.
Dates for meetings are stored as "days from today" so the demo never goes stale.

Run:  python build_demo_data.py          (writes ../data.js)
"""
import json
import math
import random
import sys
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "data.js"
CACHE = HERE / "cache"
SEED = 20261211
rng = random.Random(SEED)

SOURCES = {
    "districts": ("https://maps.raleighnc.gov/arcgis/rest/services/Boundaries/MapServer/2/query",
                  {"outFields": "COUNCIL_DIST"}),
    "cacs": ("https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/Raleigh_Citizen_Advisory_Council/"
             "FeatureServer/0/query", {"outFields": "name,description,location,cadence"}),
    "spaces": ("https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/EN_Park_Centers/FeatureServer/0/query",
               {"outFields": "Description,Council_District"}),
}


def fetch(name):
    base, extra = SOURCES[name]
    params = {"where": "1=1", "outSR": "4326", "f": "geojson", "geometryPrecision": "5",
              "maxAllowableOffset": "0.0003" if name != "spaces" else "0"}
    params.update(extra)
    url = base + "?" + urllib.parse.urlencode(params)
    CACHE.mkdir(exist_ok=True)
    cache_file = CACHE / f"{name}.geojson"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; EN-demo-build)"})
        with urllib.request.urlopen(req, timeout=60) as r:
            data = json.load(r)
        if not data.get("features"):
            raise ValueError("no features")
        cache_file.write_text(json.dumps(data), encoding="utf-8")
        print(f"  fetched {name}: {len(data['features'])} features")
        return data
    except Exception as exc:                                    # noqa: BLE001
        if cache_file.exists():
            print(f"  {name}: could not fetch ({exc}); using cache")
            return json.loads(cache_file.read_text(encoding="utf-8"))
        raise SystemExit(f"Could not fetch {name} and there is no cache: {exc}")


# ----------------------------------------------------------------------------- geometry helpers
def rings(geom):
    if geom["type"] == "Polygon":
        return [geom["coordinates"]]
    return geom["coordinates"]           # MultiPolygon: list of polygons (each a list of rings)


def in_ring(x, y, ring):
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-18) + xi:
            inside = not inside
        j = i
    return inside


def in_geom(x, y, geom):
    for poly in rings(geom):
        if in_ring(x, y, poly[0]) and not any(in_ring(x, y, h) for h in poly[1:]):
            return True
    return False


def bbox(geom):
    xs, ys = [], []
    for poly in rings(geom):
        for x, y in poly[0]:
            xs.append(x)
            ys.append(y)
    return min(xs), min(ys), max(xs), max(ys)


def centroid(geom):
    best = max(rings(geom), key=lambda p: len(p[0]))[0]
    return sum(p[0] for p in best) / len(best), sum(p[1] for p in best) / len(best)


def miles(a, b):
    r = 3958.8
    p1, p2 = math.radians(a[1]), math.radians(b[1])
    dphi, dl = p2 - p1, math.radians(b[0] - a[0])
    h = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


# ----------------------------------------------------------------------------- fictional content
GROUPS = [   # (group, color is chosen in the page), types, count
    ("Nonprofit", ["Registered Nonprofit (501c3)"], 28),
    ("Education & Youth", ["Education Services", "Youth Services"], 9),
    ("Community & Social", ["Social Group", "Cultural Awareness Focus", "Geographic-Based Group", "Housing Services",
                            "Immigrant / Non-English Speaking"], 11),
    ("Civic & Advocacy", ["Social Justice-Based", "Political Advocacy", "Environmental-Based"], 8),
    ("Faith-Based", ["Faith-Based"], 4),
    ("Other", ["Other"], 4),
]
POPULATIONS = ["Anyone", "Youth (under 18)", "Young Adults (18-25)", "Seniors (65+)", "Parents (any age)", "Veterans",
               "People with Disabilities", "LGBTQIA+", "Immigrant / Non-English Speaking", "Professionals"]
POP_BY_TYPE = {
    "Education Services": ["Youth (under 18)", "Young Adults (18-25)", "Parents (any age)"],
    "Youth Services": ["Youth (under 18)", "Young Adults (18-25)"],
    "Immigrant / Non-English Speaking": ["Immigrant / Non-English Speaking", "Parents (any age)"],
    "Housing Services": ["Anyone", "Seniors (65+)", "Veterans"],
    "Social Group": ["Seniors (65+)", "Young Adults (18-25)", "Parents (any age)", "Veterans", "Anyone"],
    "Cultural Awareness Focus": ["Immigrant / Non-English Speaking", "Anyone", "Youth (under 18)"],
    "Faith-Based": ["Anyone", "Seniors (65+)", "Youth (under 18)", "Parents (any age)"],
    "Social Justice-Based": ["Anyone", "LGBTQIA+", "People with Disabilities"],
}
AREAS = ["Oakridge", "Fairview", "Cedar Hollow", "Willow Creek", "Northgate", "Riverbend", "Maple Court", "Stonebridge",
         "Brightwater", "Lakeshore", "Hillcrest", "Pinecrest", "Meadowbrook", "Sunridge", "Eastbrook", "Greenway",
         "Millstone", "Harbor Oaks", "Birchwood", "Summit Park"]
CAUSES = ["Literacy", "Food Access", "Youth Mentoring", "Clean Streams", "Community Arts", "Health Outreach",
          "Tech Skills", "Housing Hope", "Veterans Support", "Senior Care", "Pet Rescue", "Job Readiness",
          "Neighborhood Safety", "Music Education", "Tree Planting", "Legal Help"]
NAME_TEMPLATES = {
    "Registered Nonprofit (501c3)": ["{a} {c} Alliance", "{a} {c} Foundation", "The {c} Project of {a}", "{a} {c} Network"],
    "Education Services": ["{a} Learning Collaborative", "{a} Tutoring Circle", "{a} Parents & Teachers Forum"],
    "Youth Services": ["{a} Youth League", "{a} Teen Council", "{a} Kids Club"],
    "Social Group": ["{a} Book Circle", "{a} Garden Club", "{a} Walking Group", "{a} Chess Society", "{a} Quilting Guild"],
    "Cultural Awareness Focus": ["{a} Cultural Exchange", "{a} Heritage Society", "{a} Festival Committee"],
    "Geographic-Based Group": ["{a} Area Neighbors", "{a} Community Voices", "{a} Residents Table"],
    "Housing Services": ["{a} Home Repair Helpers", "{a} Tenant Support Group"],
    "Immigrant / Non-English Speaking": ["{a} Welcome Network", "{a} Language Partners"],
    "Social Justice-Based": ["{a} Equity Coalition", "{a} Justice Circle"],
    "Political Advocacy": ["{a} Civic Action League", "{a} Voters Forum"],
    "Environmental-Based": ["{a} Green Team", "{a} Creek Keepers", "{a} Climate Action Group"],
    "Faith-Based": ["{a} Interfaith Council", "{a} Fellowship Outreach"],
    "Other": ["{a} Neighbors Association", "{a} Makers Collective"],
}
DESCRIPTIONS = [
    "A volunteer-run group that brings neighbors together for regular meetings, shared projects and local events.",
    "We organize workshops, volunteer days and open meetings so residents can learn, connect and take action.",
    "Our members meet to share resources, plan community activities and welcome new people to the area.",
    "A small group focused on practical help, hosting meetings and trainings that anyone is welcome to attend.",
    "We partner with City staff and other groups to bring information, events and support to our community.",
]
CADENCES = ["First Tuesday of each month", "Second Thursday monthly", "Every other Saturday morning",
            "Monthly, evenings", "Quarterly", "Weekly on Wednesdays", "Third Sunday of each month"]
MEETING_TITLES = ["Monthly Meeting", "Volunteer Orientation", "Community Forum", "Board Meeting", "Planning Session",
                  "Open House", "Workshop", "Listening Session", "Committee Meeting", "Neighbor Social"]
MEETING_DESC = [
    "Open to everyone. Come share ideas and hear updates.",
    "An agenda-driven business meeting for members and guests.",
    "Learn what we are working on and how to get involved.",
    "A working session to plan upcoming projects and events.",
    "Light refreshments provided. Newcomers welcome.",
]


def main():
    print("Fetching public City layers...")
    districts = fetch("districts")
    cacs = fetch("cacs")
    spaces_raw = fetch("spaces")

    # --- districts / cacs / spaces
    for f in districts["features"]:
        f["properties"] = {"district": str(f["properties"].get("COUNCIL_DIST", "")).strip()}
    for f in cacs["features"]:
        p = f["properties"]
        f["properties"] = {"name": (p.get("name") or "").strip(), "description": (p.get("description") or "").strip(),
                           "location": (p.get("location") or "").strip(), "cadence": (p.get("cadence") or "").strip()}
    spaces = {"type": "FeatureCollection", "features": []}
    for i, f in enumerate(spaces_raw["features"]):
        p = f["properties"]
        spaces["features"].append({"type": "Feature", "geometry": f["geometry"],
                                   "properties": {"id": i, "name": (p.get("Description") or f"Space {i + 1}").strip(),
                                                  "district": (p.get("Council_District") or "").strip()}})
    centers = [s["geometry"]["coordinates"][:2] for s in spaces["features"]]

    # --- fictional organizations (placed inside the real council districts)
    used_names, orgs = set(), []
    n_id = 0
    plan = []
    for group, types, count in GROUPS:
        for k in range(count):
            plan.append((group, types[k % len(types)]))
    rng.shuffle(plan)
    for group, otype in plan:
        for _ in range(50):
            a, c = rng.choice(AREAS), rng.choice(CAUSES)
            name = rng.choice(NAME_TEMPLATES[otype]).format(a=a, c=c)
            if name not in used_names:
                used_names.add(name)
                break
        # a point inside a district, often near a meeting space
        for _try in range(500):
            roll = rng.random()
            if roll < 0.28:                                     # a downtown cluster so a typical address search finds groups
                x, y = -78.6382 + rng.gauss(0, 0.011), 35.7796 + rng.gauss(0, 0.009)
            elif roll < 0.62:
                cx, cy = rng.choice(centers)
                x, y = cx + rng.gauss(0, 0.012), cy + rng.gauss(0, 0.010)
            else:
                dist = rng.choice(districts["features"])
                x0, y0, x1, y1 = bbox(dist["geometry"])
                x, y = rng.uniform(x0, x1), rng.uniform(y0, y1)
            d_hit = next((d for d in districts["features"] if in_geom(x, y, d["geometry"])), None)
            if d_hit:
                break
        cac_hit = next((c["properties"]["name"] for c in cacs["features"] if in_geom(x, y, c["geometry"])), "")
        base = POP_BY_TYPE.get(otype) or ["Anyone"] + rng.sample(POPULATIONS, 3)
        picks = {rng.choice(base)}
        if rng.random() < 0.6:
            picks.add(rng.choice(POPULATIONS))
        if rng.random() < 0.3:
            picks.add(rng.choice(POPULATIONS))
        if rng.random() < 0.3:
            picks.add("Anyone")
        serves = sorted(picks)
        n_id += 1
        slug = "".join(ch.lower() if ch.isalnum() else "-" for ch in name).strip("-")
        slug = "-".join(filter(None, slug.split("-")))
        contact = rng.choice([f"info@{slug[:24]}.example.org", f"(919) 555-01{rng.randint(0, 99):02d}",
                              f"hello@{slug[:24]}.example.org"])
        orgs.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(x, 6), round(y, 6)]},
                     "properties": {"id": n_id, "name": name, "org_type": otype, "group": group, "serves": serves,
                                    "description": rng.choice(DESCRIPTIONS), "cadence": rng.choice(CADENCES),
                                    "website": f"https://www.example.org/{slug[:30]}", "contact": contact,
                                    "district": d_hit["properties"]["district"], "cac": cac_hit}})

    # --- fictional meetings at the real centers
    meetings, host_pool = [], [o for o in orgs if rng.random() < 0.8]
    weights = [rng.choice([1, 1, 2, 3, 5]) for _ in centers]
    weights[rng.randrange(len(centers))] = 9                    # one busy center to show the "everything here" view
    order = list(range(len(centers)))
    for k in range(52):
        sid = order[k] if k < len(order) else rng.choices(order, weights=weights, k=1)[0]
        org = rng.choice(host_pool)
        offset = rng.choice([0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 12, 14, 16, 19, 21, 24, 28, 33, 38, 45, 52, 60, 70])
        hour = rng.choice([9, 10, 13, 14, 17, 18, 18, 19])
        meetings.append({"id": k + 1, "space_id": sid, "org_id": org["properties"]["id"],
                         "title": rng.choice(MEETING_TITLES), "description": rng.choice(MEETING_DESC),
                         "days_from_today": offset, "hour": hour, "minute": rng.choice([0, 0, 30]),
                         "hours": rng.choice([1, 1.5, 2, 2, 2.5, 3])})
    meetings.sort(key=lambda m: (m["days_from_today"], m["hour"], m["minute"]))

    payload = {
        "built": date.today().isoformat(),
        "note": "Fictional groups and meetings; real council district, CAC and meeting center geography.",
        "orgs": {"type": "FeatureCollection", "features": orgs},
        "meetings": meetings, "spaces": spaces, "districts": districts, "cacs": cacs,
        "populations": POPULATIONS,
        "groups": [g for g, _t, _n in GROUPS],
    }
    OUT.write_text("window.EN_DEMO = " + json.dumps(payload, separators=(",", ":")) + ";\n", encoding="utf-8")
    kb = OUT.stat().st_size / 1024
    print(f"\nWrote {OUT} ({kb:.0f} KB): {len(orgs)} groups, {len(meetings)} meetings, {len(spaces['features'])} meeting "
          f"spaces, {len(districts['features'])} districts, {len(cacs['features'])} CACs")
    by_group = {}
    for o in orgs:
        by_group[o["properties"]["group"]] = by_group.get(o["properties"]["group"], 0) + 1
    print("groups:", by_group)


if __name__ == "__main__":
    main()

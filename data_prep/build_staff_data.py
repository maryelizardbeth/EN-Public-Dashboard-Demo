"""
Builds staff-data.js for the STAFF TRACKER demo tab.

Everything here is fictional. It extends the public demo's 64 groups and 52 upcoming meetings (data.js) into the fuller set
a staff team would manage: applications waiting for review, lapsed and denied groups, past meetings, reservation requests
with rule problems, renewals, resource requests, funding and a change history.

All dates are stored as "days from today" (negative = in the past) so the demo is always current.
Run (after build_demo_data.py):  python build_staff_data.py   -> ../staff-data.js
"""
import json
import random
from datetime import date, timedelta
from pathlib import Path

import build_demo_data as B

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "staff-data.js"
rng = random.Random(20261212)

src = (HERE.parent / "data.js").read_text(encoding="utf-8")
PUB = json.loads(src[src.index("=") + 1:].rstrip().rstrip(";"))
pub_orgs = PUB["orgs"]["features"]
pub_meetings = PUB["meetings"]
spaces = PUB["spaces"]["features"]
districts = PUB["districts"]["features"]
cacs = PUB["cacs"]["features"]
TODAY = date.today()

FIRST = ["Jordan", "Taylor", "Morgan", "Casey", "Riley", "Avery", "Quinn", "Parker", "Rowan", "Jamie", "Dakota", "Skyler",
         "Reese", "Harper", "Emerson", "Sage", "Devon", "Kendall", "Logan", "Marlow"]
LAST = ["Ellis", "Nguyen", "Okafor", "Brooks", "Santos", "Patel", "Kim", "Hughes", "Reyes", "Foster", "Bennett", "Lopez",
        "Webb", "Hayes", "Shah", "Murphy", "Carver", "Dunn", "Ortiz", "Pruitt"]
ROLES = ["Volunteer", "Coordinator", "Member", "Staff", "Elected official", "Other"]
STAFF = ["Staff A", "Staff B"]
used_people = set()


def person(domain):
    for _ in range(100):
        f, l = rng.choice(FIRST), rng.choice(LAST)
        if (f, l) not in used_people:
            used_people.add((f, l))
            break
    return {"name": f"{f} {l}", "email": f"{f.lower()}.{l.lower()}@{domain}", "phone": f"919-555-01{rng.randint(0, 99):02d}",
            "role": rng.choice(ROLES)}


def yr(off):
    return (TODAY + timedelta(days=off)).year


def point_in_city():
    for _ in range(500):
        dist = rng.choice(districts)
        x0, y0, x1, y1 = B.bbox(dist["geometry"])
        x, y = rng.uniform(x0, x1), rng.uniform(y0, y1)
        if B.in_geom(x, y, dist["geometry"]):
            return x, y, dist["properties"]["district"]
    raise SystemExit("no point")


def cac_for(x, y):
    return next((c["properties"]["name"] for c in cacs if B.in_geom(x, y, c["geometry"])), "")


# ------------------------------------------------------------------ organizations
orgs = []                       # one record per group, whatever its status
by_pub = {}
used_names = {f["properties"]["name"] for f in pub_orgs}


def new_name(otype):
    for _ in range(80):
        n = rng.choice(B.NAME_TEMPLATES[otype]).format(a=rng.choice(B.AREAS), c=rng.choice(B.CAUSES))
        if n not in used_names:
            used_names.add(n)
            return n
    return n + " II"


def org_base(oid, name, otype, group, serves, desc, cadence, x, y, district, cac):
    slug = "".join(ch.lower() if ch.isalnum() else "-" for ch in name).strip("-")[:26]
    prim = person(f"{slug}.example.org")
    rec = {"oid": oid, "name": name, "org_type": otype, "group": group, "serves": serves, "description": desc, "cadence": cadence,
           "website": f"https://www.example.org/{slug}", "public_contact": f"info@{slug}.example.org",
           "primary": prim, "backup": person(f"{slug}.example.org") if rng.random() < 0.6 else None,
           "mailing_address": f"{rng.randint(100, 9999)} Test Street, Raleigh, NC" if rng.random() < 0.9 else "",
           "lon": round(x, 6), "lat": round(y, 6), "district": district, "cac": cac,
           "default_pin": False, "elig_count": 6, "staff_owner": rng.choice(STAFF), "notes": "",
           "org_id": None, "tier": None, "applied_off": None, "approved_off": None, "renewed_off": None,
           "renewal_due_off": None, "elig_reviewed_off": None, "welcome_sent": None, "status": "Registered", "limit": 10}
    return rec


# the 64 public groups are the Registered ones
for f in pub_orgs:
    p = f["properties"]
    x, y = f["geometry"]["coordinates"]
    rec = org_base(p["id"], p["name"], p["org_type"], p["group"], p["serves"], p["description"], p["cadence"], x, y, p["district"], p["cac"])
    rec["website"], rec["public_contact"] = p["website"], p["contact"]
    rec["default_pin"] = abs(x + 78.642463) < 0.0006 and abs(y - 35.786706) < 0.0006
    orgs.append(rec)
    by_pub[p["id"]] = rec
registered = list(by_pub.values())
rng.shuffle(registered)

# approval dates arranged so renewals show every state: due soon, overdue, recently renewed, comfortably later
plan = ([("due30", rng.randint(335, 364)) for _ in range(7)] + [("due90", rng.randint(275, 334)) for _ in range(8)]
        + [("grace", rng.randint(366, 388)) for _ in range(2)] + [("grace", rng.randint(398, 410))] + [("renewed", rng.randint(420, 700)) for _ in range(15)]
        + [("later", rng.randint(3, 274)) for _ in range(len(registered) - 33)])
for rec, (kind, ago) in zip(registered, plan):
    rec["approved_off"] = -ago
    rec["applied_off"] = -ago - rng.randint(3, 16)
    if kind == "renewed":
        rec["renewed_off"] = -rng.randint(20, 330)
        rec["renewal_due_off"] = rec["renewed_off"] + 365
    else:
        rec["renewal_due_off"] = -ago + 365
    rec["tier"] = rng.choices(["General Membership", "Tier 2", "Tier 1"], weights=[46, 11, 4])[0]
    rec["elig_reviewed_off"] = rec["applied_off"] + rng.randint(1, 6)
    rec["welcome_sent"] = "Yes"
for rec in rng.sample(registered, 4):
    rec["public_contact"] = ""                                # data-quality demo: nothing to show publicly
for rec in rng.sample(registered, 3):
    rec["backup"] = None
# one duplicate contact email (data-quality demo)
a, b = rng.sample(registered, 2)
b["primary"]["email"] = a["primary"]["email"]

# lapsed groups (approved long ago, never renewed)
next_oid = 65
for _ in range(6):
    otype = rng.choice(["Registered Nonprofit (501c3)", "Social Group", "Education Services", "Environmental-Based"])
    group = next(g for g, ts, _n in B.GROUPS if otype in ts)
    x, y, d = point_in_city()
    rec = org_base(next_oid, new_name(otype), otype, group, ["Anyone"], rng.choice(B.DESCRIPTIONS), rng.choice(B.CADENCES), x, y, d, cac_for(x, y))
    ago = rng.randint(480, 760)
    rec.update({"status": "Lapsed", "tier": "General Membership", "approved_off": -ago, "applied_off": -ago - rng.randint(3, 14),
                "renewal_due_off": -ago + 365, "elig_reviewed_off": -ago - 5, "welcome_sent": "Yes"})
    rec["notes"] = "Did not renew; moved to Lapsed after the grace period."
    orgs.append(rec)
    next_oid += 1
# denied applications
reasons = ["Neighborhood-based group: referred to the Raleigh Neighborhood Registry.", "Not non-partisan.",
           "No officers or contact person after two requests.", "Duplicate of an existing member.", "Did not meet the meeting requirement."]
for k in range(5):
    otype = rng.choice(["Social Group", "Geographic-Based Group", "Political Advocacy", "Registered Nonprofit (501c3)"])
    group = next(g for g, ts, _n in B.GROUPS if otype in ts)
    x, y, d = point_in_city()
    rec = org_base(next_oid, new_name(otype), otype, group, ["Anyone"], rng.choice(B.DESCRIPTIONS), rng.choice(B.CADENCES), x, y, d, cac_for(x, y))
    rec.update({"status": "Denied", "applied_off": -rng.randint(40, 380), "notes": reasons[k % len(reasons)], "elig_count": rng.choice([4, 5, 6])})
    orgs.append(rec)
    next_oid += 1
# applications waiting for review
for k in range(8):
    otype = rng.choice([t for _g, ts, _n in B.GROUPS for t in ts])
    group = next(g for g, ts, _n in B.GROUPS if otype in ts)
    x, y, d = point_in_city()
    if k == 0:
        x, y = -78.642463, 35.786706                       # left the map pin at the form's default
    rec = org_base(next_oid, new_name(otype), otype, group, rng.sample(B.POPULATIONS, 2), rng.choice(B.DESCRIPTIONS), rng.choice(B.CADENCES), x, y,
                   d if k else "C", cac_for(x, y))
    rec.update({"status": "Under Review", "applied_off": -rng.choice([0, 1, 1, 2, 3, 4, 6, 9]) if k < 7 else -26,
                "default_pin": k == 0})
    if k == 3:
        rec["public_contact"] = ""
    orgs.append(rec)
    next_oid += 1

# Engagement Network IDs: year of approval * 10000 + a running count that never resets
seq = 0
for rec in sorted([o for o in orgs if o["approved_off"] is not None], key=lambda o: o["approved_off"]):
    seq += 1
    rec["org_id"] = yr(rec["approved_off"]) * 10000 + seq
org_by_oid = {o["oid"]: o for o in orgs}

# ------------------------------------------------------------------ reservations
space_ids = [f["properties"]["id"] for f in spaces]
res = []


def add_res(**kw):
    base = {"oid": None, "title": "", "desc": "", "start_off": 0, "hour": 18, "minute": 0, "hours": 2, "attendance": 30,
            "req_off": -10, "status": "Registered", "first": 0, "backups": [], "confirmed": None, "final_att": None,
            "reviewer": None, "notes": "", "email_mismatch": False, "decided_off": None}
    base.update(kw)
    res.append(base)
    return base


def lead_window(start_off):
    lo, hi = max(-70, start_off - 90), min(-1, start_off - 14)
    return rng.randint(lo, hi) if lo <= hi else -1


for m in pub_meetings:                                      # the 52 meetings the public dashboard lists
    first = m["space_id"] if rng.random() < 0.85 else rng.choice(space_ids)
    r = add_res(oid=m["org_id"], title=m["title"], desc=m["description"], start_off=m["days_from_today"], hour=m["hour"], minute=m["minute"],
                hours=m["hours"], attendance=rng.choice([8, 12, 15, 20, 25, 30, 40, 50, 60]), first=first,
                backups=rng.sample([s for s in space_ids if s != m["space_id"]], rng.choice([1, 1, 2])), confirmed=m["space_id"],
                reviewer=rng.choice(STAFF))
    r["req_off"] = lead_window(r["start_off"])
    r["decided_off"] = min(-1, r["req_off"] + rng.randint(1, 5))
# past approved meetings
for _ in range(70):
    org = rng.choice(registered)
    so = -rng.randint(1, 330)
    sp = rng.choice(space_ids)
    att = rng.choice([10, 15, 20, 25, 30, 40, 50, 60])
    r = add_res(oid=org["oid"], title=rng.choice(B.MEETING_TITLES), desc=rng.choice(B.MEETING_DESC), start_off=so, hour=rng.choice([9, 10, 13, 17, 18, 19]),
                hours=rng.choice([1, 1.5, 2, 2, 3]), attendance=att, first=sp, backups=[], confirmed=sp, final_att=int(att * rng.uniform(0.55, 1.1)),
                reviewer=rng.choice(STAFF))
    r["req_off"] = so - rng.randint(15, 70)
    r["decided_off"] = r["req_off"] + rng.randint(1, 6)
# one busy group near the allotment limit this calendar year
busy = max(registered, key=lambda o: sum(1 for r in res if r["oid"] == o["oid"]))
this_year = [r for r in res if r["oid"] == busy["oid"] and yr(r["start_off"]) == TODAY.year and r["status"] == "Registered"]
while len(this_year) < 9:
    so = rng.randint(-(TODAY - date(TODAY.year, 1, 1)).days, 60)
    sp = rng.choice(space_ids)
    r = add_res(oid=busy["oid"], title=rng.choice(B.MEETING_TITLES), desc=rng.choice(B.MEETING_DESC), start_off=so, hour=rng.choice([17, 18, 19]), hours=2,
                attendance=30, first=sp, confirmed=sp, final_att=28 if so < 0 else None, reviewer="Staff A")
    r["req_off"] = lead_window(so) if so > 14 else so - 30
    r["decided_off"] = r["req_off"] + 2
    this_year.append(r)

# requests waiting for a decision, each with something for the checks to notice
approved_future = [r for r in res if r["status"] == "Registered" and r["start_off"] > 3]
pend = [
    dict(oid=rng.choice(registered)["oid"], start_off=22, req_off=-2),
    dict(oid=rng.choice(registered)["oid"], start_off=31, req_off=-4),
    dict(oid=rng.choice(registered)["oid"], start_off=40, req_off=-1),
    dict(oid=rng.choice(registered)["oid"], start_off=55, req_off=-6),
    dict(oid=rng.choice(registered)["oid"], start_off=8, req_off=-2, note="short notice"),
    dict(oid=rng.choice(registered)["oid"], start_off=96, req_off=-3, note="too far ahead"),
    dict(oid=rng.choice(registered)["oid"], start_off=27, req_off=-5, attendance=120, note="over capacity"),
    dict(oid=busy["oid"], start_off=16, req_off=-2, note="allotment"),
    dict(oid=rng.choice(registered)["oid"], start_off=29, req_off=-3, email_mismatch=True),
]
clash = rng.choice([r for r in approved_future if 10 < r["start_off"] < 60])
pend.append(dict(oid=rng.choice(registered)["oid"], start_off=clash["start_off"], hour=clash["hour"], first=clash["confirmed"], req_off=-2, note="conflict"))
for p in pend:
    sp = p.get("first", rng.choice(space_ids))
    add_res(oid=p["oid"], title=rng.choice(B.MEETING_TITLES), desc=rng.choice(B.MEETING_DESC), start_off=p["start_off"], hour=p.get("hour", rng.choice([17, 18, 19])),
            hours=2, attendance=p.get("attendance", rng.choice([15, 25, 40])), req_off=p["req_off"], status="Under Review", first=sp,
            backups=rng.sample([s for s in space_ids if s != sp], 2), email_mismatch=p.get("email_mismatch", False))
# denied and cancelled
deny_reasons = ["Not a business meeting (social event).", "Attendance over the 99-person limit.", "Center unavailable on all three dates.",
                "Request made fewer than 14 days ahead.", "Group was lapsed at the time of the request."]
for k in range(8):
    org = rng.choice(registered)
    sp = rng.choice(space_ids)
    r = add_res(oid=org["oid"], title=rng.choice(B.MEETING_TITLES), desc=rng.choice(B.MEETING_DESC), start_off=rng.randint(-200, 60), first=sp, status="Denied",
                reviewer=rng.choice(STAFF), notes=deny_reasons[k % len(deny_reasons)], attendance=rng.choice([20, 40, 120]))
    r["req_off"] = r["start_off"] - rng.randint(5, 40)
    r["decided_off"] = r["req_off"] + 2
for k in range(3):
    org = rng.choice(registered)
    sp = rng.choice(space_ids)
    r = add_res(oid=org["oid"], title=rng.choice(B.MEETING_TITLES), desc=rng.choice(B.MEETING_DESC), start_off=rng.randint(-100, 40), first=sp, confirmed=sp,
                status="Cancelled", reviewer=rng.choice(STAFF), notes="Cancelled by the group.")
    r["req_off"] = r["start_off"] - rng.randint(20, 50)
    r["decided_off"] = r["req_off"] + 2
res.sort(key=lambda r: r["req_off"])
for i, r in enumerate(res, start=1):
    r["id"] = i
    r["code"] = f"R-{yr(r['req_off'])}-{i:04d}"

# ------------------------------------------------------------------ renewals
renewals = []
for o in registered:
    if o["renewed_off"] is not None:
        renewals.append({"oid": o["oid"], "submitted_off": o["renewed_off"] - 2, "status": "Approved", "testimonial_ok": rng.random() < 0.6,
                         "summary": "Hosted regular meetings and joined two City workshops."})
soon = sorted([o for o in registered if o["renewed_off"] is None], key=lambda o: o["renewal_due_off"])
for o in [x for x in soon if 0 <= x["renewal_due_off"] <= 40][:3]:
    renewals.append({"oid": o["oid"], "submitted_off": -rng.randint(1, 5), "status": "Submitted", "testimonial_ok": rng.random() < 0.6,
                     "summary": "Used meeting space and equipment; partnered with two other groups on a neighborhood event."})

# ------------------------------------------------------------------ resource requests and funding (intake still in Asana)
req_types = ["Equipment Rental", "One-on-One Consultation", "Printed Materials and/or Mailers", "Staff Participation at Meeting",
             "Priority Access to Participation Requests", "Zoom License (Tier 2 Only)"]
requests = []
for k in range(36):
    org = rng.choice(registered)
    t = rng.choice(req_types[:5]) if org["tier"] != "Tier 2" or rng.random() < 0.7 else req_types[5]
    st = rng.choices(["Under Review", "Registered", "Completed", "Denied", "Cancelled"], weights=[5, 14, 12, 2, 3])[0]
    sub = -rng.randint(1, 150)
    requests.append({"id": 1000 + k, "oid": org["oid"], "type": t, "status": st, "submitted_off": sub, "needed_off": sub + rng.randint(15, 60),
                     "quantity": rng.choice([25, 50, 100]) if "Printed" in t else None, "ref": f"ASANA-{rng.randint(2000, 2999)}"})
funding = []
for k in range(16):
    org = rng.choice(registered)
    grant = org["tier"] == "Tier 2" and rng.random() < 0.7
    st = rng.choices(["Applied", "Approved", "Completed", "Denied"], weights=[3, 4, 7, 2])[0]
    req_amt = 1000 if grant else rng.choice([120, 200, 250, 300])
    funding.append({"id": 500 + k, "oid": org["oid"], "program": "Engagement Network Grant" if grant else "General Membership Fund",
                    "fy": rng.choice(["FY2026", "FY2027"]), "applied_off": -rng.randint(5, 260), "requested": req_amt,
                    "awarded": req_amt if st in ("Approved", "Completed") else 0, "status": st, "ref": f"ASANA-{rng.randint(3000, 3999)}"})

# ------------------------------------------------------------------ history (change log)
hist = []


def H(entity, key, oid, field, old, new, off, by="System (notebook)"):
    hist.append({"entity": entity, "key": key, "oid": oid, "field": field, "old": old, "new": new, "off": off, "by": by})


for o in orgs:
    if o["applied_off"] is not None:
        H("Organization", o["oid"], o["oid"], "Application", "", "Submitted", o["applied_off"], "Survey")
    if o["approved_off"] is not None:
        H("Organization", o["oid"], o["oid"], "Status", "Under Review", "Registered", o["approved_off"], rng.choice(STAFF))
        H("Organization", o["oid"], o["oid"], "Engagement Network ID", "", str(o["org_id"]), o["approved_off"])
        H("Organization", o["oid"], o["oid"], "Welcome email", "", "Sent", o["approved_off"])
    if o["status"] == "Lapsed":
        H("Organization", o["oid"], o["oid"], "Status", "Registered", "Lapsed", o["renewal_due_off"] + 30)
    if o["status"] == "Denied":
        H("Organization", o["oid"], o["oid"], "Status", "Under Review", "Denied", o["applied_off"] + 6, rng.choice(STAFF))
    if o["renewed_off"] is not None:
        H("Organization", o["oid"], o["oid"], "Renewal", "Due", "Approved", o["renewed_off"], rng.choice(STAFF))
    if o["tier"] in ("Tier 1", "Tier 2"):
        H("Organization", o["oid"], o["oid"], "Tier", "General Membership", o["tier"], o["approved_off"] + rng.randint(30, 200) if o["approved_off"] else -20, rng.choice(STAFF))
for r in res:
    H("Reservation", r["id"], r["oid"], "Request", "", "Submitted", r["req_off"], "Survey")
    if r["status"] != "Under Review":
        H("Reservation", r["id"], r["oid"], "Status", "Under Review", r["status"], r["decided_off"] if r["decided_off"] is not None else r["req_off"] + 2, r["reviewer"] or "Staff A")
hist = [h for h in hist if h["off"] <= 0]
hist.sort(key=lambda h: -h["off"])

payload = {
    "built": TODAY.isoformat(), "note": "Fictional staff-tracker data (see build_staff_data.py).",
    "orgs": orgs, "reservations": res, "renewals": renewals, "requests": requests, "funding": funding, "history": hist,
    "spaces": [{"id": f["properties"]["id"], "name": f["properties"]["name"], "district": f["properties"]["district"], "capacity": 99} for f in spaces],
    "cacs": [c["properties"]["name"] for c in cacs], "populations": B.POPULATIONS, "groups": [g for g, _t, _n in B.GROUPS],
    "settings": {"limit": 10, "grace_days": 30},
}
OUT.write_text("window.EN_STAFF = " + json.dumps(payload, separators=(",", ":")) + ";\n", encoding="utf-8")
by_status = {}
for o in orgs:
    by_status[o["status"]] = by_status.get(o["status"], 0) + 1
print(f"wrote {OUT} ({OUT.stat().st_size / 1024:.0f} KB): {len(orgs)} groups {by_status}, {len(res)} reservations, "
      f"{len(renewals)} renewals, {len(requests)} requests, {len(funding)} funding, {len(hist)} history entries")
print("under review reservations:", sum(1 for r in res if r["status"] == "Under Review"), "| busy group approved this year:",
      len([r for r in res if r["oid"] == busy["oid"] and r["status"] == "Registered" and yr(r["start_off"]) == TODAY.year]))

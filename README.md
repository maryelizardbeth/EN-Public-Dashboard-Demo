# Raleigh Engagement Network: public dashboard demo

A clickable prototype of the new public Raleigh Engagement Network dashboard, built to get feedback on **functionality and
design** before any real surveys, layers or apps are built. It is a static web page (HTML, CSS, vanilla JavaScript,
the ArcGIS Maps SDK for JavaScript 5.1 for the map, and [Turf.js](https://turfjs.org/) for distance and buffer geometry).
The map is set up the same way as the Housing Landscape dashboard, including the City's public, key-free Community
(US Edition) vector basemap. It uses **no ArcGIS Online layers, apps or items**: the groups, meetings and boundaries are
in `data.js`.

**All groups and meetings are fictional.** The geography is real public City data: the five council districts, the 18
Citizen Advisory Council (CAC) areas, and the 20 community centers where meetings can be held.

## Two versions to compare

Use **Version A / Version B** in the header to switch (or add `#b` to the web address to open Version B directly). Both use
the same data, map and search state, so the search carries over.

- **Version A, map and search panel:** an address box, distance slider, filters and Groups / Meetings / CACs tabs in one panel.
- **Version B, this week's agenda:** leads with what is happening. A strip of the next 14 days (with a count on each day)
  filters an agenda grouped by day; distance is one-click buttons; filters live in a menu; a *My area* tab shows your council
  district, your Citizen Advisory Council, the next meetings near you and the groups around you. The map greys out meeting
  locations with nothing on the chosen day.

## A third tab: the staff tracker

**Staff tracker** in the header (or `#staff` on the web address) is a demo of the "dream state" tool program staff would
use to maintain their data, monitor the program and report out. It is separate from the public views and uses
`staff-data.js`, a fictional dataset built on the same 64 groups (plus applications under review, lapsed and denied groups,
past meetings, renewals and a 600-entry change history).

- **Overview:** four counts, a "Needs attention" list, groups by status and meetings per month.
- **Review queue:** applications and meeting requests with automatic rule checks (14-day notice, 90-day horizon, 99 people,
  allotment, center double-booking, email mismatch, map pin left at the default). Approve assigns the next ID
  (year x 10000 + running count), sets renewal one year out and "queues" the welcome email; deny needs a reason.
- **Groups:** searchable list with a detail panel for editing; fields the system sets (ID, dates, district, CAC) are read-only.
  Each group shows its allotment meter and recent history.
- **Meeting requests:** all requests, the allotment rule (calendar year, fiscal year or rolling 12 months, an editable limit,
  and a switch for counting pending requests) a Parks export (CSV) of upcoming approved meetings, and a **Create Parks form (prefilled)** button on each approved meeting: it fills the Parks rental form with what we know (group/contact/date/center/attendance/equipment/food), marks standard answers and blanks, and can be printed, downloaded as CSV or copied.
- **Renewals:** who is due or late, a 30-day grace period, approve a submitted renewal, a "run the lapse check" button.
- **Reports:** program snapshot, applications and meeting space use, each with a date range, CSV, print and copy summary.

Edits are kept in memory only, so they disappear when the page is refreshed (**Reset demo data** restores the sample).
Public views do not change when you edit staff data. Regenerate the data with `python data_prep/build_staff_data.py`
(run `build_demo_data.py` first).

## What it does (shared by both)

- Type an address or click the map: see the groups, upcoming meetings, CACs and council districts within a distance you
  choose (a quarter mile to five miles). The default is one mile.
- Or leave the location off and browse all of Raleigh, filtering by type of group, who they serve, keyword and when
  meetings happen.
- Groups are colored on the map by type (six colors, color-blind safe).
- Click a meeting location (a navy square): see **every** upcoming meeting there, with no other filter applied.
- Click a group for its details and its upcoming meetings.
- Works on a phone: the map sits on top and the lists below.
- "Demo notes and questions" (top right) holds the list of questions to put to the group.

## Open it

**Easiest:** double-click `Start demo.cmd`. It starts a small local web server (using ArcGIS Pro's Python) and opens the
demo at `http://localhost:8131/`. Leave its window open while you present.

Opening `index.html` directly as a file may also work, but some browsers restrict maps loaded from `file://` pages. If the
map area shows a notice, use `Start demo.cmd` or the published web address. (An earlier version used OpenStreetMap's
tiles, which block pages opened as files; that is why the map now matches your other dashboards.)

It needs an internet connection for the map, the libraries (loaded from public CDNs) and address search.

## Publish it on GitHub Pages

Same approach as the Housing Landscape dashboard. Nothing is published until you do this.

1. Create a repository in the City's GitHub organization, for example `EN-Public-Dashboard-Demo`.
2. From this folder, commit and push the files (`index.html`, `app.js`, `styles.css`, `data.js`, `README.md`, and optionally
   `data_prep/`):

```powershell
cd "C:\Users\smithmy\ClaudeOutpts\EN-Public-Dashboard-Demo"
git init
git add .
git commit -m "Engagement Network public dashboard demo"
git branch -M main
git remote add origin https://github.com/CORaleigh/EN-Public-Dashboard-Demo.git
git push -u origin main
```

3. In the repository: Settings, then Pages, then "Deploy from a branch", branch `main`, folder `/ (root)`. The site appears at
   `https://CORaleigh.github.io/EN-Public-Dashboard-Demo/` after a minute or two.

## Rebuild the demo data

`data.js` is generated by `data_prep/build_demo_data.py` (it is deterministic; the same seed gives the same groups).

```powershell
& "C:\Program Files\ArcGIS\Pro\bin\Python\envs\arcgispro-py3\python.exe" "C:\Users\smithmy\ClaudeOutpts\EN-Public-Dashboard-Demo\data_prep\build_demo_data.py"
```

It fetches the three public City layers (and caches them in `data_prep/cache/`), generates the fictional groups inside the
real council districts, and writes `data.js`. Meeting dates are stored as "days from today", so there are always upcoming
meetings whenever the demo is opened.

## From demo to the real thing

The fields shown for a group match the planned public view of the real data (`EN_Organizations_Public`): name, type, type
group, population served, description, meeting cadence, website, public contact, council district, CAC. Meetings match
`EN_Reservations_Public` plus the meeting space. When the real layers exist, the page would fetch from those views instead
of `data.js`. Still to decide or replace for production:

- **Basemap:** uses the City's Community (US Edition) vector basemap, as the Housing Landscape dashboard does.
- **Address search:** the demo sends typed text to OpenStreetMap's free search service. Production should use the City's
  address search.
- **Map accessibility:** the lists beside the map carry the same information as the markers. Marker-by-marker keyboard
  navigation of the map is not built.
- **Shareable links** (a URL that restores the search) are not built.
- **Citizen Advisory Councils** are shown as areas with their meeting schedule. They are not groups on the map yet.

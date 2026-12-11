/* Engagement Network public dashboard - DEMO
   Plain JavaScript + the ArcGIS Maps SDK for JavaScript (same set-up and Community basemap as the Housing Landscape
   dashboard) + Turf (distance / buffer geometry). No ArcGIS Online items or services are used: the data is in data.js
   (window.EN_DEMO), built by data_prep/build_demo_data.py. */
(function () {
  "use strict";
  const D = window.EN_DEMO;
  if (!D) { document.body.insertAdjacentHTML("afterbegin", "<p style='padding:20px'>data.js did not load.</p>"); return; }

  // ------------------------------------------------------------------ constants and helpers
  const COLORS = {   // colour-blind-safe (Okabe-Ito based); the legend, chips and map all use these
    "Nonprofit": "#0072B2", "Education & Youth": "#E69F00", "Community & Social": "#009E73",
    "Civic & Advocacy": "#CC79A7", "Faith-Based": "#56B4E9", "Other": "#7F7F7F",
  };
  // Same public, key-free basemap style the Housing Landscape dashboard uses
  const COMMUNITY_STYLE = "https://www.arcgis.com/sharing/rest/content/items/188219e2c8e44fe780c2fd3b3bb021f6/resources/styles/root.json";
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDay = new Intl.DateTimeFormat("en-US", { weekday: "short" });
  const fmtMon = new Intl.DateTimeFormat("en-US", { month: "short" });
  const fmtTime = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
  const miles = (a, b) => turf.distance(turf.point(a), turf.point(b), { units: "miles" });
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a == null ? 1 : a]; };

  const state = {
    loc: null,                 // { lat, lng, label }
    radius: 1,
    q: "", serves: "", when: "all",
    groups: new Set(D.groups),
    tab: "groups",
    selOrg: null, selSpace: null,
    version: "a",              // "a" = map + search panel, "b" = this week's agenda
    day: null,                 // version B: selected day (days from today) or null for all days
    bTab: "agenda",            // version B: agenda | groups | area
  };

  // ------------------------------------------------------------------ prepare data
  const now = new Date();
  const today0 = new Date(now); today0.setHours(0, 0, 0, 0);
  D.meetings.forEach((m) => {
    const s = new Date(today0); s.setDate(s.getDate() + m.days_from_today); s.setHours(m.hour, m.minute, 0, 0);
    m.start = s; m.end = new Date(s.getTime() + m.hours * 3600e3);
  });
  const orgs = D.orgs.features;
  const spaces = D.spaces.features;
  const orgById = new Map(orgs.map((f) => [f.properties.id, f]));
  const spaceById = new Map(spaces.map((f) => [f.properties.id, f]));
  const upcoming = D.meetings.filter((m) => m.end >= now).sort((a, b) => a.start - b.start);
  const meetingsAt = (sid) => upcoming.filter((m) => m.space_id === sid);

  // ------------------------------------------------------------------ map (ArcGIS Maps SDK, set up like the Housing Landscape dashboard)
  const M = { ok: false, view: null, el: null, layers: {}, orgG: new Map(), spaceG: new Map(), cacG: [], distExtent: null, Graphic: null, Polygon: null, Point: null };

  const toPolygon = (geom) => {
    // GeoJSON outer rings run counter-clockwise, Esri expects clockwise: reverse every ring
    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
    const rings = [];
    polys.forEach((p) => p.forEach((r) => rings.push(r.slice().reverse())));
    return new M.Polygon({ rings, spatialReference: { wkid: 4326 } });
  };
  const orgSymbol = (group, on, big) => ({
    type: "simple-marker", style: "circle", size: big ? 17 : (on ? 11 : 6),
    color: rgba(COLORS[group] || "#777777", on ? 0.95 : 0.2), outline: { color: [255, 255, 255, on ? 1 : 0.3], width: big ? 2.5 : 1.5 },
  });
  // meeting locations: a plain navy square (amber when selected); no counter.
  // Version B greys out locations that have no meetings in the current agenda (quiet = false).
  const spaceSymbol = (id, sel, quiet) => ({
    type: "simple-marker", style: "square", size: sel ? 17 : (quiet ? 9 : 13),
    color: sel ? [251, 174, 64, 1] : (quiet ? [138, 143, 148, 0.8] : [1, 66, 106, 1]), outline: { color: [255, 255, 255, 1], width: quiet ? 1.5 : 2 },
  });
  const CAC_STYLE = { type: "simple-fill", color: [115, 171, 69, 0.07], outline: { color: [76, 140, 64, 0.9], width: 1.5, style: "dash" } };
  const CAC_HL = { type: "simple-fill", color: [115, 171, 69, 0.28], outline: { color: [13, 105, 55, 1], width: 2.5, style: "solid" } };
  const DIST_STYLE = { type: "simple-fill", color: [1, 66, 106, 0], outline: { color: [1, 66, 106, 0.85], width: 2 } };
  const BUF_STYLE = { type: "simple-fill", color: [168, 50, 45, 0.08], outline: { color: [168, 50, 45, 1], width: 2 } };
  const HERE_STYLE = { type: "simple-marker", style: "circle", size: 13, color: [168, 50, 45, 1], outline: { color: [255, 255, 255, 1], width: 3 } };

  async function initMap() {
    const t0 = Date.now();
    while (typeof $arcgis === "undefined" && Date.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 100));
    if (typeof $arcgis === "undefined") throw new Error("the ArcGIS Maps SDK did not load");
    const [Graphic, GraphicsLayer, Polygon, Point, VectorTileLayer, Basemap] = await Promise.all([
      $arcgis.import("@arcgis/core/Graphic.js"), $arcgis.import("@arcgis/core/layers/GraphicsLayer.js"),
      $arcgis.import("@arcgis/core/geometry/Polygon.js"), $arcgis.import("@arcgis/core/geometry/Point.js"),
      $arcgis.import("@arcgis/core/layers/VectorTileLayer.js"), $arcgis.import("@arcgis/core/Basemap.js"),
    ]);
    Object.assign(M, { Graphic, Polygon, Point });
    const el = $("arcgis-map");
    await customElements.whenDefined("arcgis-map");
    el.center = [-78.64, 35.80]; el.zoom = 10;
    await Promise.race([el.viewOnReady().catch(() => {}), new Promise((r) => setTimeout(r, 8000))]);
    // the City's Community (US Edition) vector basemap: public and key-free (as in the Housing Landscape dashboard)
    el.map.basemap = new Basemap({ baseLayers: [new VectorTileLayer({ url: COMMUNITY_STYLE })], title: "Community", id: "community" });
    M.el = el; M.view = el.view;

    const L = M.layers = { cac: new GraphicsLayer({ title: "CAC" }), dist: new GraphicsLayer({ title: "Districts" }),
      buffer: new GraphicsLayer({ title: "Search area" }), org: new GraphicsLayer({ title: "Groups" }),
      space: new GraphicsLayer({ title: "Meeting locations" }), here: new GraphicsLayer({ title: "Search point" }) };
    el.map.addMany([L.cac, L.dist, L.buffer, L.org, L.space, L.here]);

    D.cacs.features.forEach((f) => {
      const geom = toPolygon(f.geometry);
      const g = new Graphic({ geometry: geom, symbol: CAC_STYLE, attributes: { kind: "cac", tip: f.properties.name + " Citizen Advisory Council" } });
      L.cac.add(g); M.cacG.push({ name: f.properties.name, graphic: g, geom });
    });
    let ext = null;
    D.districts.features.forEach((f) => {
      const geom = toPolygon(f.geometry);
      L.dist.add(new Graphic({ geometry: geom, symbol: DIST_STYLE, attributes: { kind: "dist" } }));
      const lp = turf.pointOnFeature(f).geometry.coordinates;          // a label point guaranteed to be inside the district
      L.dist.add(new Graphic({ geometry: { type: "point", longitude: lp[0], latitude: lp[1] }, attributes: { kind: "label" }, symbol: {
        type: "text", text: "District " + f.properties.district, color: [1, 66, 106, 1], haloColor: [255, 255, 255, 1], haloSize: 2.5,
        font: { size: 14, weight: "bold", family: "Arial Unicode MS" } } }));
      ext = ext ? ext.union(geom.extent) : geom.extent.clone();
    });
    M.distExtent = ext;
    orgs.forEach((f) => {
      const p = f.properties;
      const g = new Graphic({ geometry: { type: "point", longitude: f.geometry.coordinates[0], latitude: f.geometry.coordinates[1] },
        symbol: orgSymbol(p.group, true, false), attributes: { kind: "org", id: p.id, tip: p.name, group: p.group } });
      M.orgG.set(p.id, g);
    });
    spaces.forEach((f) => {
      const p = f.properties;
      const g = new Graphic({ geometry: { type: "point", longitude: f.geometry.coordinates[0], latitude: f.geometry.coordinates[1] },
        symbol: spaceSymbol(p.id, false), attributes: { kind: "space", id: p.id, tip: p.name } });
      M.spaceG.set(p.id, g); L.space.add(g);
    });
    M.view.goTo(M.distExtent.expand(1.05), { animate: false }).catch(() => {});

    // click: a group or a meeting location opens its details; anywhere else sets the search point
    M.view.on("click", async (evt) => {
      const hit = await M.view.hitTest(evt, { include: [L.org, L.space] });
      const g = hit.results.length ? hit.results[0].graphic : null;
      if (g && g.attributes.kind === "org") showOrg(g.attributes.id, true);
      else if (g && g.attributes.kind === "space") showSpace(g.attributes.id, true);
      else setLocation(evt.mapPoint.latitude, evt.mapPoint.longitude, "the spot you clicked");
    });
    // hover tooltip
    const tip = $("#maptip");
    let busy = false;
    M.view.on("pointer-move", (evt) => {
      if (busy) return; busy = true;
      M.view.hitTest(evt, { include: [L.org, L.space, L.cac] }).then((hit) => {
        const g = hit.results.length ? hit.results[0].graphic : null;
        if (g && g.attributes.tip) { tip.textContent = g.attributes.tip; tip.style.left = evt.x + 12 + "px"; tip.style.top = evt.y + 12 + "px"; tip.hidden = false; }
        else tip.hidden = true;
      }).catch(() => {}).finally(() => { busy = false; });
    });
    M.view.on("pointer-leave", () => { tip.hidden = true; });
    M.ok = true;
  }
  function polygonFromTurf(f) { return toPolygon(f.geometry); }
  function paintMap(match, cacNames, buffer, fit) {
    if (!M.ok) return;
    const L = M.layers;
    // groups: dimmed ones first so matching groups draw on top
    L.org.removeAll();
    const dim = [], on = [];
    M.orgG.forEach((g, id) => { const m = match.has(id); g.symbol = orgSymbol(g.attributes.group, m, false); (m ? on : dim).push(g); });
    L.org.addMany(dim.concat(on));
    M.cacG.forEach((c) => { c.graphic.symbol = state.loc && cacNames.has(c.name) ? CAC_HL : CAC_STYLE; });
    paintSpaces();
    L.buffer.removeAll(); L.here.removeAll();
    if (state.loc && buffer) {
      const poly = polygonFromTurf(buffer);
      L.buffer.add(new M.Graphic({ geometry: poly, symbol: BUF_STYLE }));
      L.here.add(new M.Graphic({ geometry: { type: "point", longitude: state.loc.lng, latitude: state.loc.lat }, symbol: HERE_STYLE }));
      if (fit) M.view.goTo(poly.extent.expand(1.25), { duration: 600 }).catch(() => {});
    }
  }
  function paintSpaces() {
    if (!M.ok) return;
    const active = state.version === "b" && current && current.spaceActive;
    M.spaceG.forEach((g, id) => { g.symbol = spaceSymbol(id, state.selSpace === id, active ? !active.has(id) : false); });
  }
  function flyTo(lng, lat) { if (M.ok) M.view.goTo({ center: [lng, lat], zoom: Math.max(M.view.zoom, 14) }, { duration: 500 }).catch(() => {}); }

  // ------------------------------------------------------------------ filtering
  const tokens = () => state.q.toLowerCase().split(/\s+/).filter(Boolean);
  function orgText(p) { return [p.name, p.org_type, p.group, p.description, p.cadence, p.serves.join(" ")].join(" ").toLowerCase(); }
  function orgPasses(p, ignoreGroup) {
    if (!ignoreGroup && !state.groups.has(p.group)) return false;
    if (state.serves && !p.serves.includes(state.serves)) return false;
    const t = tokens();
    if (t.length) { const h = orgText(p); if (!t.every((w) => h.includes(w))) return false; }
    return true;
  }
  function within(coords) { return !state.loc || miles([state.loc.lng, state.loc.lat], coords) <= state.radius; }
  function windowOk(m) {
    if (state.when === "all") return true;
    const end = new Date(today0); end.setDate(end.getDate() + Number(state.when) + 1);
    return m.start < end;
  }
  function compute() {
    const orgList = orgs.filter((f) => orgPasses(f.properties) && within(f.geometry.coordinates))
      .map((f) => ({ f, d: state.loc ? miles([state.loc.lng, state.loc.lat], f.geometry.coordinates) : null }))
      .sort((a, b) => (a.d != null ? a.d - b.d : a.f.properties.name.localeCompare(b.f.properties.name)));
    const t = tokens();
    const meetingList = upcoming.filter((m) => {
      const sp = spaceById.get(m.space_id), host = orgById.get(m.org_id);
      if (!windowOk(m) || !within(sp.geometry.coordinates)) return false;
      if (!orgPasses(host.properties)) {
        // keyword may match the meeting text instead of the host's text
        if (!t.length || !state.groups.has(host.properties.group) || (state.serves && !host.properties.serves.includes(state.serves))) return false;
        const h = [m.title, m.description, sp.properties.name, host.properties.name].join(" ").toLowerCase();
        return t.every((w) => h.includes(w));
      }
      return true;
    });
    let cacList = D.cacs.features, distList = D.districts.features, buffer = null;
    if (state.loc) {
      buffer = turf.circle([state.loc.lng, state.loc.lat], state.radius, { units: "miles", steps: 72 });
      cacList = cacList.filter((c) => turf.booleanIntersects(buffer, c));
      distList = distList.filter((d) => turf.booleanIntersects(buffer, d));
    }
    // version B also narrows the agenda to one chosen day and greys out locations with nothing on that day
    const bMeetings = state.day == null ? meetingList : meetingList.filter((m) => m.days_from_today === state.day);
    const spaceActive = new Set(bMeetings.map((m) => m.space_id));
    return { orgList, meetingList, cacList, distList, buffer, bMeetings, spaceActive };
  }

  // ------------------------------------------------------------------ rendering
  let current = null;
  function refresh(fit) {
    current = compute();
    const { orgList, meetingList, cacList, distList, buffer } = current;
    paintMap(new Set(orgList.map((o) => o.f.properties.id)), new Set(cacList.map((c) => c.properties.name)), buffer, fit);
    const active = (state.q ? 1 : 0) + (state.serves ? 1 : 0) + (state.when !== "all" ? 1 : 0) + (state.groups.size < D.groups.length ? 1 : 0);
    $("#filter-count").textContent = active ? active + " active" : "";
    $("#near-opts").hidden = !state.loc;
    $("#n-groups").textContent = orgList.length;
    $("#n-meetings").textContent = meetingList.length;
    $("#n-areas").textContent = cacList.length;
    renderChips();
    renderSummary(current);
    renderResults(current);
    renderB(current);
    syncInputs();
  }

  function renderChips() {
    const base = orgs.filter((f) => orgPasses(f.properties, true) && within(f.geometry.coordinates));
    const counts = {};
    base.forEach((f) => { counts[f.properties.group] = (counts[f.properties.group] || 0) + 1; });
    const html = D.groups.map((g) =>
      `<button type="button" class="chip" data-group="${esc(g)}" aria-pressed="${state.groups.has(g)}"><span class="dot" style="background:${COLORS[g]}"></span>${esc(g)} (${counts[g] || 0})</button>`).join("");
    $("#type-chips").innerHTML = html;
    $("#legend-chips").innerHTML = html;
    $("#b-type-chips").innerHTML = html;
  }

  function renderSummary(c) {
    const where = state.loc
      ? `Within <strong>${state.radius} mi</strong> of <strong>${esc(state.loc.label)}</strong>`
      : "Showing <strong>all of Raleigh</strong>. Type an address or click the map to see what is nearby.";
    const bits = [`${c.orgList.length} group${c.orgList.length === 1 ? "" : "s"}`, `${c.meetingList.length} upcoming meeting${c.meetingList.length === 1 ? "" : "s"}`];
    if (state.loc) bits.push(`${c.cacList.length} Citizen Advisory Council${c.cacList.length === 1 ? "" : "s"}`, `${c.distList.length} council district${c.distList.length === 1 ? "" : "s"}`);
    $("#summary").innerHTML = `<div>${where}</div><div class="counts">${bits.map((b) => `<span>${b}</span>`).join("")}</div>`;
  }

  function orgCard(o) {
    const p = o.f.properties, c = COLORS[p.group];
    return `<article class="card" data-hl-org="${p.id}">
      <h3><span class="dot" style="background:${c};margin-top:5px"></span><button type="button" class="link" data-org="${p.id}">${esc(p.name)}</button></h3>
      <div class="meta">${esc(p.org_type)} &middot; serves ${esc(p.serves.join(", "))}</div>
      <div class="row">${esc(p.cadence)}</div>
      <div class="row">${o.d != null ? `<span class="pill dist">${o.d.toFixed(1)} mi away</span> ` : ""}<span class="pill">District ${esc(p.district)}</span>${p.cac ? ` <span class="pill">${esc(p.cac)} CAC</span>` : ""}</div>
    </article>`;
  }
  function meetingCard(m, withSpaceLink) {
    const sp = spaceById.get(m.space_id).properties, host = orgById.get(m.org_id).properties;
    const sameDay = m.start.toDateString() === m.end.toDateString();
    const when = `${fmtTime.format(m.start)} &ndash; ${fmtTime.format(m.end)}${sameDay ? "" : " (next day)"}`;
    const today = m.start.toDateString() === now.toDateString();
    return `<article class="card meeting">
      <div class="datebox" aria-hidden="true"><div class="m">${fmtMon.format(m.start).toUpperCase()}</div><div class="d">${m.start.getDate()}</div><div class="w">${today ? "Today" : fmtDay.format(m.start)}</div></div>
      <div><h3><span>${esc(host.name)}: ${esc(m.title)}</span></h3>
        <div class="row"><strong>${fmtDay.format(m.start)}, ${fmtMon.format(m.start)} ${m.start.getDate()}</strong> &middot; ${when}</div>
        <div class="row">${withSpaceLink ? `<button type="button" class="link" data-space="${sp.id}">${esc(sp.name)}</button>` : esc(sp.name)} &middot; <button type="button" class="link" data-org="${host.id}">About this group</button></div>
        <div class="row">${esc(m.description)} <span class="pill">Open to the public</span></div></div>
    </article>`;
  }
  function cacCard(c) {
    const p = c.properties, d = (p.description || "").replace(/\s+/g, " ");
    return `<article class="card"><h3><button type="button" class="link" data-cac="${esc(p.name)}">${esc(p.name)} Citizen Advisory Council</button></h3>
      ${p.cadence ? `<div class="row"><strong>Meets:</strong> ${esc(p.cadence)}</div>` : ""}
      ${p.location ? `<div class="row"><strong>Where:</strong> ${esc(p.location)}</div>` : ""}
      ${d ? `<div class="meta">${esc(d.length > 170 ? d.slice(0, 170).trim() + "..." : d)}</div>` : ""}</article>`;
  }
  function renderResults(c) {
    let html = "";
    if (state.tab === "groups") {
      html = c.orgList.length ? c.orgList.map(orgCard).join("") : `<div class="empty">No groups match. Try a bigger distance or fewer filters.</div>`;
    } else if (state.tab === "meetings") {
      html = c.meetingList.length ? c.meetingList.map((m) => meetingCard(m, true)).join("") : `<div class="empty">No upcoming meetings match. Try a bigger distance or "All upcoming".</div>`;
    } else {
      const here = state.loc ? c.distList.filter((d) => turf.booleanPointInPolygon(turf.point([state.loc.lng, state.loc.lat]), d)).map((d) => d.properties.district) : [];
      html = `<div class="section-title">Citizen Advisory Councils (${c.cacList.length})</div>` +
        (c.cacList.length ? c.cacList.map(cacCard).join("") : `<div class="empty">None in this area.</div>`) +
        `<div class="section-title">Council districts (${c.distList.length})</div>` +
        c.distList.slice().sort((a, b) => a.properties.district.localeCompare(b.properties.district)).map((d) =>
          `<article class="card"><h3>District ${esc(d.properties.district)}</h3>${here.includes(d.properties.district) ? '<div class="row"><span class="pill">Your search point is in this district</span></div>' : ""}</article>`).join("");
    }
    $("#results").innerHTML = html;
  }

  // ------------------------------------------------------------------ version B: "this week's agenda"
  const dateFor = (off) => { const d = new Date(today0); d.setDate(d.getDate() + off); return d; };
  const dayName = (off) => (off === 0 ? "Today" : off === 1 ? "Tomorrow" : fmtDay.format(dateFor(off)));
  function agendaItem(m, withDate) {
    const sp = spaceById.get(m.space_id).properties, host = orgById.get(m.org_id).properties;
    const d = m.start, hrs = m.hours === 1 ? "1 hr" : m.hours + " hrs";
    return `<article class="ag-item">
      <div class="ag-time"><strong>${fmtTime.format(m.start)}</strong><span>${hrs}</span></div>
      <div class="ag-body">
        <div class="ag-title">${esc(host.name)}: ${esc(m.title)}</div>
        <div class="ag-meta">${withDate ? `<strong>${dayName(m.days_from_today)}, ${fmtMon.format(d)} ${d.getDate()}</strong> &middot; ` : ""}<button type="button" class="link" data-space="${sp.id}">${esc(sp.name)}</button> &middot; <button type="button" class="link" data-org="${host.id}">About this group</button></div>
        <div class="ag-desc">${esc(m.description)}</div>
      </div></article>`;
  }
  function areaView(c) {
    if (!state.loc) {
      return `<div class="empty"><strong>See your own area</strong><br>Type an address or click the map to find your Citizen Advisory Council, your council district, the next meetings near you, and the groups around you.</div>`;
    }
    const pt = turf.point([state.loc.lng, state.loc.lat]);
    const myCacs = D.cacs.features.filter((x) => turf.booleanPointInPolygon(pt, x));
    const myDist = D.districts.features.find((x) => turf.booleanPointInPolygon(pt, x));
    const others = c.cacList.filter((x) => !myCacs.includes(x)).map((x) => x.properties.name);
    const byGroup = {};
    c.orgList.forEach((o) => { byGroup[o.f.properties.group] = (byGroup[o.f.properties.group] || 0) + 1; });
    let html = `<div class="area-hero">
      <div><span class="k">Council district</span><strong>${myDist ? "District " + esc(myDist.properties.district) : "Outside the council districts"}</strong></div>
      <div><span class="k">Citizen Advisory Council${myCacs.length === 1 ? "" : "s"}</span><strong>${myCacs.length ? myCacs.map((x) => esc(x.properties.name)).join(" &middot; ") : "None at this spot"}</strong></div></div>`;
    html += myCacs.map(cacCard).join("");
    if (others.length) html += `<p class="hint">Also within ${state.radius} mi: ${others.map(esc).join(", ")}.</p>`;
    const next = c.meetingList.slice(0, 3);
    html += `<div class="section-title">Next meetings near you</div>` +
      (next.length ? next.map((m) => agendaItem(m, true)).join("") : `<div class="empty">No upcoming meetings in this area. Try a larger distance.</div>`);
    html += `<div class="section-title">Groups within ${state.radius} mi (${c.orgList.length})</div><ul class="typecount">` +
      (D.groups.filter((g) => byGroup[g]).map((g) => `<li><span class="dot" style="background:${COLORS[g]}"></span>${esc(g)}<b>${byGroup[g]}</b></li>`).join("") || "<li>None</li>") + "</ul>";
    return html;
  }
  function renderB(c) {
    if (state.version !== "b") return;
    const n = c.bMeetings.length, where = state.loc ? `within ${state.radius} mi of ${esc(state.loc.label)}` : "across Raleigh";
    const when = state.day == null ? "coming up" : (state.day === 0 ? "today" : state.day === 1 ? "tomorrow" : "on " + dayName(state.day) + ", " + fmtMon.format(dateFor(state.day)) + " " + dateFor(state.day).getDate());
    $("#vb-summary").innerHTML = `<strong>${n}</strong> meeting${n === 1 ? "" : "s"} ${when} ${where} &middot; <strong>${c.orgList.length}</strong> group${c.orgList.length === 1 ? "" : "s"}`;
    // day strip: the next 14 days with how many meetings each has under the current filters
    let strip = `<button type="button" class="day${state.day == null ? " sel" : ""}" data-day="all" aria-pressed="${state.day == null}" aria-label="All days, ${c.meetingList.length} meetings"><span class="dw">All</span><span class="dd">days</span><span class="dn">${c.meetingList.length}</span></button>`;
    for (let i = 0; i < 14; i++) {
      const d = dateFor(i), k = c.meetingList.filter((m) => m.days_from_today === i).length;
      strip += `<button type="button" class="day${state.day === i ? " sel" : ""}${k ? "" : " zero"}" data-day="${i}" aria-pressed="${state.day === i}" aria-label="${dayName(i)} ${fmtMon.format(d)} ${d.getDate()}, ${k} meetings"><span class="dw">${i === 0 ? "Today" : fmtDay.format(d)}</span><span class="dd">${d.getDate()}</span><span class="dn">${k}</span></button>`;
    }
    $("#daystrip").innerHTML = strip;
    $("#bn-agenda").textContent = n; $("#bn-groups").textContent = c.orgList.length;
    document.querySelectorAll(".vb-tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.btab === state.bTab)));
    $("#daystrip").hidden = state.bTab !== "agenda";
    let html = "";
    if (state.bTab === "agenda") {
      if (!n) html = `<div class="empty">${state.day == null ? "No upcoming meetings match." : "Nothing is scheduled for this day with these filters."} Try another day, a larger distance, or fewer filters.</div>`;
      let last = null;
      c.bMeetings.forEach((m) => {
        if (m.days_from_today !== last) {
          last = m.days_from_today; const d = dateFor(last);
          const full = `${fmtDay.format(d)}, ${fmtMon.format(d)} ${d.getDate()}`;
          html += last <= 1 ? `<h3 class="ag-day">${last === 0 ? "Today" : "Tomorrow"}<span>${full}</span></h3>` : `<h3 class="ag-day">${full}</h3>`;
        }
        html += agendaItem(m, false);
      });
    } else if (state.bTab === "groups") {
      html = c.orgList.length ? c.orgList.map(orgCard).join("") : `<div class="empty">No groups match. Try a bigger distance or fewer filters.</div>`;
    } else {
      html = areaView(c);
    }
    $("#vb-results").innerHTML = html;
  }
  // keep the controls of both versions showing the same values, so switching versions keeps your search
  function syncInputs() {
    const set = (sel, val) => { const el = $(sel); if (el && el !== document.activeElement && el.value !== String(val)) el.value = val; };
    set("#kw", state.q); set("#b-kw", state.q); set("#serves", state.serves); set("#b-serves", state.serves); set("#when", state.when);
    set("#radius", state.radius); $("#radius-val").textContent = state.radius + " mi";
    document.querySelectorAll(".vb-dist button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.r) === state.radius)));
    const active = (state.q ? 1 : 0) + (state.serves ? 1 : 0) + (state.groups.size < D.groups.length ? 1 : 0);
    $("#b-filter-count").textContent = active ? active + " active" : "";
    $("#b-clear").hidden = !state.loc;
  }

  // ------------------------------------------------------------------ detail views
  // A detail view takes over the whole results area; "Back to results" (or Esc) brings the search and results back.
  const detailOpen = () => !$("#detail").hidden || !$("#vb-detail").hidden;
  function setDetailMode(on) {
    const b = state.version === "b";
    $("#detail").hidden = !(on && !b); $("#vb-detail").hidden = !(on && b);
    ["#results", "#panel .tabs", "#summary", ".controls"].forEach((s) => { $(s).hidden = on && !b; });
    $("#vb-body").hidden = on && b;
    $("#panel").scrollTop = 0; $("#vb-main").scrollTop = 0;
  }
  function openDetail(html) { $(state.version === "b" ? "#vb-detail" : "#detail").innerHTML = html; setDetailMode(true); }
  function closeDetail() {
    state.selOrg = state.selSpace = null;
    setDetailMode(false);
    refresh(false);
  }
  function showOrg(id, fly) {
    const f = orgById.get(id), p = f.properties;
    state.selOrg = id; state.selSpace = null; paintSpaces();
    const meets = upcoming.filter((m) => m.org_id === id);
    openDetail(`<button type="button" class="btn secondary small back" data-back>&larr; Back to results</button>
      <h2><span class="dot" style="background:${COLORS[p.group]};display:inline-block;margin-right:8px"></span>${esc(p.name)}<span class="demo-tag">Sample group</span></h2>
      <span class="pill">${esc(p.org_type)}</span>
      <dl><dt>Serves</dt><dd>${esc(p.serves.join(", "))}</dd>
        <dt>About</dt><dd>${esc(p.description)}</dd>
        <dt>Meets</dt><dd>${esc(p.cadence)}</dd>
        <dt>Website</dt><dd><a href="${esc(p.website)}" rel="noopener noreferrer" target="_blank">${esc(p.website)}</a></dd>
        <dt>Contact</dt><dd>${esc(p.contact)}</dd>
        <dt>Area</dt><dd>Council District ${esc(p.district)}${p.cac ? `; ${esc(p.cac)} Citizen Advisory Council area` : ""}</dd>
        <dt>On the map</dt><dd>Shown where the group chose to place its pin.</dd></dl>
      <div class="section-title" style="margin-left:0">Upcoming meetings (${meets.length})</div>
      ${meets.length ? meets.map((m) => meetingCard(m, true)).join("") : '<div class="empty">No upcoming meetings listed.</div>'}`);
    if (fly) flyTo(f.geometry.coordinates[0], f.geometry.coordinates[1]);
  }
  function showSpace(id, fly) {
    const f = spaceById.get(id), p = f.properties;
    state.selSpace = id; state.selOrg = null; paintSpaces();
    const meets = meetingsAt(id);
    openDetail(`<button type="button" class="btn secondary small back" data-back>&larr; Back to results</button>
      <h2>${esc(p.name)}</h2>
      <span class="pill">Council District ${esc(p.district)}</span>
      <p class="hint">Every upcoming meeting at this location is listed below. Your search area and filters are not applied here.</p>
      <div class="section-title" style="margin-left:0">Upcoming meetings (${meets.length})</div>
      ${meets.length ? meets.map((m) => meetingCard(m, false)).join("") : '<div class="empty">No upcoming meetings at this location.</div>'}`);
    if (fly) flyTo(f.geometry.coordinates[0], f.geometry.coordinates[1]);
  }

  // ------------------------------------------------------------------ location and search
  function setLocation(lat, lng, label) {
    state.loc = { lat, lng, label };
    if (detailOpen()) setDetailMode(false);
    state.selOrg = state.selSpace = null;
    $("#where-label").textContent = label;
    $("#suggest").innerHTML = ""; $("#b-suggest").innerHTML = "";
    refresh(true);
  }
  function clearLocation() {
    state.loc = null; $("#addr").value = ""; $("#b-addr").value = "";
    refresh(false);
    if (M.ok) M.view.goTo(M.distExtent.expand(1.05), { duration: 500 }).catch(() => {});
  }
  async function geocode(q) {
    const query = /raleigh/i.test(q) ? q : q + ", Raleigh, NC";
    const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&countrycodes=us&bounded=1&viewbox=-78.95,36.00,-78.35,35.55&q=" + encodeURIComponent(query);
    const r = await fetch(url, { headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }
  // both versions have their own address box and suggestion list; they share this logic
  async function doSearch(input, box) {
    const q = input.value.trim(); if (!q) return;
    box.innerHTML = '<li style="padding:7px 10px">Searching...</li>';
    try {
      const res = await geocode(q);
      if (!res.length) { box.innerHTML = '<li style="padding:7px 10px">No match found. Try adding a street number, or click the map instead.</li>'; return; }
      box.innerHTML = res.map((r, i) => `<li><button type="button" data-i="${i}">${esc(r.display_name.replace(/, United States$/, ""))}</button></li>`).join("");
      box._res = res;
      if (res.length === 1) pickSuggestion(box, 0);
    } catch (e) {
      box.innerHTML = '<li style="padding:7px 10px">Address search is not available right now. You can still click the map.</li>';
    }
  }
  function pickSuggestion(box, i) {
    const r = box._res[i];
    const a = r.address || {};
    const label = (a.house_number && a.road) ? `${a.house_number} ${a.road}` : (r.name || r.display_name.split(",")[0]).trim();
    $("#addr").value = label; $("#b-addr").value = label;
    setLocation(parseFloat(r.lat), parseFloat(r.lon), label);
  }
  function useMyLocation(box) {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => setLocation(pos.coords.latitude, pos.coords.longitude, "your location"), () => {
      box.innerHTML = '<li style="padding:7px 10px">Could not get your location. Type an address or click the map.</li>';
    });
  }

  // ------------------------------------------------------------------ switching between version A and version B
  const SUBTITLE = $(".subtitle").textContent;
  function setVersion(v, quiet) {
    state.version = v;
    document.body.classList.toggle("v-a", v === "a"); document.body.classList.toggle("v-b", v === "b"); document.body.classList.toggle("v-s", v === "s");
    $("#v-a").setAttribute("aria-pressed", String(v === "a")); $("#v-b").setAttribute("aria-pressed", String(v === "b")); $("#v-s").setAttribute("aria-pressed", String(v === "s"));
    $(".subtitle").textContent = v === "s" ? "Staff tracker: maintain, monitor and report on groups and programs" : SUBTITLE;
    if (v === "s") {                                   // staff tab: no map, own screens
      if (!quiet) history.replaceState(null, "", "#staff");
      window.ENStaff.show();
      return;
    }
    state.when = "all"; state.day = null; state.selOrg = state.selSpace = null;     // same search, but start the new version clean
    setDetailMode(false);
    if (!quiet) history.replaceState(null, "", v === "b" ? "#b" : "#a");
    refresh(false);
    setTimeout(() => window.dispatchEvent(new Event("resize")), 150);          // let the map settle into its new place
  }

  // ------------------------------------------------------------------ events
  $("#addr-go").addEventListener("click", () => doSearch($("#addr"), $("#suggest")));
  $("#addr").addEventListener("keydown", (e) => { if (e.key === "Enter") doSearch($("#addr"), $("#suggest")); });
  $("#suggest").addEventListener("click", (e) => { const b = e.target.closest("button[data-i]"); if (b) pickSuggestion($("#suggest"), Number(b.dataset.i)); });
  $("#locate").addEventListener("click", () => useMyLocation($("#suggest")));
  // version B controls
  $("#b-addr-go").addEventListener("click", () => doSearch($("#b-addr"), $("#b-suggest")));
  $("#b-addr").addEventListener("keydown", (e) => { if (e.key === "Enter") doSearch($("#b-addr"), $("#b-suggest")); });
  $("#b-suggest").addEventListener("click", (e) => { const b = e.target.closest("button[data-i]"); if (b) pickSuggestion($("#b-suggest"), Number(b.dataset.i)); });
  $("#b-locate").addEventListener("click", () => useMyLocation($("#b-suggest")));
  $("#b-clear").addEventListener("click", clearLocation);
  $("#b-kw").addEventListener("input", (e) => { state.q = e.target.value.trim(); refresh(false); });
  $("#b-serves").addEventListener("change", (e) => { state.serves = e.target.value; refresh(false); });
  $(".vb-dist").addEventListener("click", (e) => { const b = e.target.closest("button[data-r]"); if (b) { state.radius = Number(b.dataset.r); refresh(!!state.loc); } });
  $("#v-a").addEventListener("click", () => setVersion("a"));
  $("#v-b").addEventListener("click", () => setVersion("b"));
  $("#v-s").addEventListener("click", () => setVersion("s"));
  $("#radius").addEventListener("input", (e) => {
    state.radius = Number(e.target.value); $("#radius-val").textContent = state.radius + " mi";
    if (state.loc) refresh(false);
  });
  $("#radius").addEventListener("change", () => { if (state.loc) refresh(true); });
  $("#clear-loc").addEventListener("click", clearLocation);
  $("#kw").addEventListener("input", (e) => { state.q = e.target.value.trim(); refresh(false); });
  $("#when").addEventListener("change", (e) => { state.when = e.target.value; refresh(false); });
  $("#serves").addEventListener("change", (e) => { state.serves = e.target.value; refresh(false); });
  D.populations.forEach((p) => { ["#serves", "#b-serves"].forEach((s) => $(s).insertAdjacentHTML("beforeend", `<option>${esc(p)}</option>`)); });
  document.addEventListener("click", (e) => {
    const chip = e.target.closest("button[data-group]");
    if (chip) { const g = chip.dataset.group; state.groups.has(g) ? state.groups.delete(g) : state.groups.add(g); refresh(false); return; }
    const dayBtn = e.target.closest("button[data-day]");
    if (dayBtn) { state.day = dayBtn.dataset.day === "all" ? null : Number(dayBtn.dataset.day); refresh(false); return; }
    const bt = e.target.closest("button[data-btab]");
    if (bt) { state.bTab = bt.dataset.btab; renderB(current); return; }
    const t = e.target.closest("#panel .tab"); if (t) { state.tab = t.dataset.tab; document.querySelectorAll("#panel .tab").forEach((x) => x.setAttribute("aria-selected", String(x === t))); renderResults(current); return; }
    const o = e.target.closest("button[data-org]"); if (o) { showOrg(Number(o.dataset.org), true); return; }
    const s = e.target.closest("button[data-space]"); if (s) { showSpace(Number(s.dataset.space), true); return; }
    const c = e.target.closest("button[data-cac]");
    if (c) { const hit = M.cacG.find((x) => x.name === c.dataset.cac); if (hit && M.ok) M.view.goTo(hit.geom.extent.expand(1.2), { duration: 500 }).catch(() => {}); return; }
    if (e.target.closest("[data-back]")) closeDetail();
  });
  $("#results").addEventListener("mouseover", (e) => {
    const c = e.target.closest("[data-hl-org]"); if (!c || !M.ok) return;
    const g = M.orgG.get(Number(c.dataset.hlOrg)); if (g) { g.symbol = orgSymbol(g.attributes.group, true, true); c.classList.add("hl"); }
  });
  $("#results").addEventListener("mouseout", (e) => {
    const c = e.target.closest("[data-hl-org]"); if (!c || !M.ok) return;
    const g = M.orgG.get(Number(c.dataset.hlOrg)); if (g) { g.symbol = orgSymbol(g.attributes.group, true, false); c.classList.remove("hl"); }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && detailOpen()) closeDetail(); });
  const toggle = (sel, name) => $(sel).addEventListener("change", (e) => { if (M.ok) M.layers[name].visible = e.target.checked; });
  toggle("#lyr-dist", "dist"); toggle("#lyr-cacs", "cac"); toggle("#lyr-spaces", "space");
  const dlg = $("#notes");
  $("#notes-btn").addEventListener("click", () => dlg.showModal());
  $("#notes-close").addEventListener("click", () => dlg.close());

  if (window.innerHeight < 820 || window.innerWidth <= 860) $("#legend").removeAttribute("open");   // keep the map clear on small screens
  if (window.innerHeight < 800 || window.innerWidth <= 860) $("#filters").removeAttribute("open");  // filters collapse on short screens
  setVersion(location.hash === "#b" ? "b" : location.hash === "#staff" ? "s" : "a", true);   // lists and filters work even if the map cannot start
  window.__EN_DEMO_STATE = state;
  window.__EN_MAPSTATE = M;                        // handy when poking at the demo from the browser console
  window.__EN_API = { setLocation, showOrg, showSpace, closeDetail, setVersion };
  initMap().then(() => refresh(false)).catch((err) => {
    console.error("The map could not start; the lists and filters still work.", err);
    $("#map-fail").hidden = false;
  });
})();

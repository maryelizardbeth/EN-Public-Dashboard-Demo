/* Staff tracker: a clickable demo of the "dream state" tool staff would use to maintain, monitor and report on their data.
   Everything is fictional sample data (staff-data.js). Edits live in memory only and reset when the page is refreshed. */
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const ME = "You (demo)";

  // ------------------------------------------------------------------ dates (everything is stored as days from today)
  const T0 = new Date(); T0.setHours(0, 0, 0, 0);
  const dOf = (off) => new Date(T0.getFullYear(), T0.getMonth(), T0.getDate() + off);
  const fmt = (off) => (off == null ? "—" : dOf(off).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }));
  const fmtS = (off) => dOf(off).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const yr = (off) => dOf(off).getFullYear();
  const fy = (off) => { const d = dOf(off); return d.getMonth() >= 6 ? d.getFullYear() + 1 : d.getFullYear(); };
  const monthIdx = (off) => { const d = dOf(off); return d.getFullYear() * 12 + d.getMonth(); };
  const monthLabel = (idx) => new Date(Math.floor(idx / 12), idx % 12, 1).toLocaleDateString("en-US", { month: "short", year: "2-digit" });
  const iso = (off) => { const d = dOf(off); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const offOfIso = (v) => { const [y, m, d] = v.split("-").map(Number); return Math.round((new Date(y, m - 1, d) - T0) / 864e5); };
  const t12 = (h, m) => (h % 12 || 12) + ":" + String(m).padStart(2, "0") + " " + (h >= 12 ? "PM" : "AM");
  const timeRange = (r) => { const e = r.hour + r.minute / 60 + r.hours; return t12(r.hour, r.minute) + " – " + t12(Math.floor(e) % 24, Math.round((e % 1) * 60)); };
  const money = (n) => "$" + Math.round(n).toLocaleString();
  const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");

  // ------------------------------------------------------------------ data + state
  let S = null;                       // working copy of the sample data
  let O = new Map();                  // oid -> organization
  let SP = new Map();                 // space id -> space
  const st = {
    sec: "overview", oStatus: "all", oQ: "", rStatus: "all", rWhen: "upcoming", rQ: "", rFlags: false, rParks: false, parks: null,
    period: "calendar", countPending: false, reportKind: "snapshot", repFrom: -365, repTo: 0,
    drawer: null,
  };
  function load() {
    S = clone(window.EN_STAFF);
    O = new Map(S.orgs.map((o) => [o.oid, o]));
    SP = new Map(S.spaces.map((s) => [s.id, s]));
    S.settings.countPending = false;
  }
  const nm = (oid) => (O.get(oid) || { name: "(unknown)" }).name;
  const spName = (id) => (SP.get(id) || { name: "—" }).name;
  const hist = (entity, key, oid, field, oldV, newV, by) => S.history.unshift({ entity, key, oid, field, old: oldV, new: newV, off: 0, by: by || ME });

  // ------------------------------------------------------------------ business rules (the same ones the real notebooks would run)
  const inPeriod = (d, ref, mode) => {
    if (st.period === "calendar") return yr(d) === yr(ref);
    if (st.period === "fiscal") return fy(d) === fy(ref);
    return d > ref - 365 && (mode === "now" || d <= ref);
  };
  const periodLabel = (ref) => (st.period === "calendar" ? "calendar year " + yr(ref) : st.period === "fiscal" ? "FY" + fy(ref) + " (Jul–Jun)" : "rolling 12 months");
  const counts = (r) => r.status === "Registered" || (st.countPending && r.status === "Under Review");
  const used = (oid, ref, mode, exclude) => S.reservations.filter((r) => r.oid === oid && r.id !== exclude && counts(r) && inPeriod(r.start_off, ref, mode)).length;

  function resFlags(r) {
    if (r.status !== "Under Review") return [];
    const f = [], org = O.get(r.oid), lead = r.start_off - r.req_off;
    if (org && org.status !== "Registered") f.push({ s: "red", t: "Group is " + org.status });
    if (lead < 14) f.push({ s: "red", t: `Short notice: ${lead} days ahead (14 required)` });
    if (lead > 90) f.push({ s: "red", t: `Too far ahead: ${lead} days (90 maximum)` });
    if (r.attendance > 99) f.push({ s: "red", t: `Expected attendance ${r.attendance} is over the 99-person limit` });
    if (r.hours > 3) f.push({ s: "amber", t: `${r.hours} hours is longer than the usual 3` });
    const n = used(r.oid, r.start_off, "req", r.id), lim = S.settings.limit;
    if (n + 1 > lim) f.push({ s: "red", t: `Over allotment: this would be meeting ${n + 1} of ${lim} (${periodLabel(r.start_off)})` });
    else if (n + 1 === lim) f.push({ s: "amber", t: `Uses the group's last meeting (${n + 1} of ${lim}, ${periodLabel(r.start_off)})` });
    const s1 = r.hour + r.minute / 60, e1 = s1 + r.hours;
    const clash = S.reservations.find((x) => x.id !== r.id && x.status === "Registered" && x.confirmed === r.first && x.start_off === r.start_off && x.hour + x.minute / 60 < e1 && x.hour + x.minute / 60 + x.hours > s1);
    if (clash) f.push({ s: "red", t: `${spName(r.first)} is already booked then (${nm(clash.oid)}, ${timeRange(clash)})` });
    if (r.email_mismatch) f.push({ s: "amber", t: "Requester's email is not one of the group's contacts on file" });
    return f;
  }
  function appFlags(o) {
    const f = [];
    if (o.elig_count < 6) f.push({ s: "red", t: `Only ${o.elig_count} of 6 eligibility answers are "yes"` });
    if (o.default_pin) f.push({ s: "amber", t: "Map pin was left at the form's default spot" });
    if (!o.public_contact) f.push({ s: "amber", t: "No public contact given" });
    if (!o.backup) f.push({ s: "grey", t: "No backup contact" });
    if (-o.applied_off > 14) f.push({ s: "amber", t: `Waiting ${-o.applied_off} days` });
    return f;
  }
  const worst = (f) => (f.some((x) => x.s === "red") ? "red" : f.some((x) => x.s === "amber") ? "amber" : "ok");
  const chips = (f) => f.map((x) => `<span class="pill ${x.s}">${esc(x.t)}</span>`).join(" ");
  const statusPill = (s) => `<span class="pill ${({ Registered: "green", "Under Review": "amber", Lapsed: "grey", Denied: "red", Cancelled: "grey", Completed: "blue", Approved: "green", Applied: "amber", Submitted: "amber" })[s] || "grey"}">${esc(s)}</span>`;

  function renewalState(o) {
    if (o.status === "Lapsed") return { k: "lapsed", t: "Lapsed", c: "grey" };
    if (o.status !== "Registered") return { k: "na", t: "—", c: "grey" };
    if (S.renewals.some((r) => r.oid === o.oid && r.status === "Submitted")) return { k: "submitted", t: "Renewal submitted", c: "blue" };
    const d = o.renewal_due_off;
    if (d < -S.settings.grace_days) return { k: "pastgrace", t: "Past grace period", c: "red" };
    if (d < 0) return { k: "overdue", t: `Overdue ${-d} days (grace period)`, c: "amber" };
    if (d <= 30) return { k: "due30", t: `Due in ${d} days`, c: "amber" };
    if (d <= 90) return { k: "due90", t: `Due in ${d} days`, c: "blue" };
    return { k: "ok", t: "Current", c: "green" };
  }

  // ------------------------------------------------------------------ actions that change data
  function nextOrgId() { const seq = Math.max(...S.orgs.filter((o) => o.org_id).map((o) => o.org_id % 10000)); return yr(0) * 10000 + seq + 1; }
  function approveOrg(oid) {
    const o = O.get(oid); if (!o || o.status !== "Under Review") return;
    o.org_id = nextOrgId(); o.status = "Registered"; o.tier = "General Membership"; o.approved_off = 0; o.renewal_due_off = 365; o.elig_reviewed_off = 0; o.welcome_sent = "Queued";
    hist("Organization", oid, oid, "Status", "Under Review", "Registered"); hist("Organization", oid, oid, "Engagement Network ID", "", String(o.org_id)); hist("Organization", oid, oid, "Welcome email", "", "Queued");
    toast(`Approved. ${o.name} is now ID ${o.org_id}; the welcome email is queued and the renewal date is ${fmt(365)}.`);
  }
  function denyOrg(oid, reason) {
    const o = O.get(oid); if (!o || !reason.trim()) { toast("Add a reason first; it goes in the history and the email.", true); return false; }
    o.status = "Denied"; o.notes = reason.trim(); hist("Organization", oid, oid, "Status", "Under Review", "Denied"); toast(`${o.name} denied; the reason is saved on the record.`); return true;
  }
  function approveRes(id, center) {
    const r = S.reservations.find((x) => x.id === id); if (!r) return;
    r.status = "Registered"; r.confirmed = center; r.decided_off = 0; r.reviewer = ME;
    hist("Reservation", id, r.oid, "Status", "Under Review", "Registered"); hist("Reservation", id, r.oid, "Confirmed center", "", spName(center));
    toast(`Approved at ${spName(center)}. The details email to the group is queued.`);
  }
  function denyRes(id, reason) {
    const r = S.reservations.find((x) => x.id === id); if (!r || !reason.trim()) { toast("Add a reason first; it goes in the email to the group.", true); return false; }
    r.status = "Denied"; r.notes = reason.trim(); r.decided_off = 0; r.reviewer = ME; hist("Reservation", id, r.oid, "Status", "Under Review", "Denied"); toast("Request denied; the reason is queued in the email."); return true;
  }
  function approveRenewal(oid) {
    const o = O.get(oid), rn = S.renewals.find((x) => x.oid === oid && x.status === "Submitted"); if (!o || !rn) return;
    rn.status = "Approved"; const old = o.renewal_due_off; o.renewed_off = 0; o.renewal_due_off = 365;
    hist("Organization", oid, oid, "Renewal", "Submitted", "Approved"); hist("Organization", oid, oid, "Renewal due", fmt(old), fmt(365));
    toast(`Renewal approved. ${o.name} is current until ${fmt(365)}.`);
  }
  function setOrgStatus(o, v) { if (o.status === v) return; hist("Organization", o.oid, o.oid, "Status", o.status, v); o.status = v; if (v === "Registered" && o.renewal_due_off < 0) { o.renewal_due_off = 365; hist("Organization", o.oid, o.oid, "Renewal due", "", fmt(365)); } }

  // ------------------------------------------------------------------ small UI helpers
  let toastTimer = null;
  function toast(msg, warn) {
    const t = $("#st-toast"); t.textContent = msg; t.className = "st-toast show" + (warn ? " warn" : "");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = "st-toast"; }, 5200);
  }
  function download(name, text, type) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: type || "text/csv" })); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }
  const csvCell = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const csvText = (cols, rows) => [cols, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
  const hbar = (items, cls) => {
    const max = Math.max(1, ...items.map((i) => i.value));
    return `<div class="hbars">${items.map((i) => `<div class="hb"><span class="hb-l" title="${esc(i.label)}">${esc(i.label)}</span><span class="hb-t"><i class="${cls || ""}" style="width:${(i.value / max) * 100}%"></i></span><b>${i.value}</b></div>`).join("")}</div>`;
  };
  const cols = (items, cls) => {
    const max = Math.max(1, ...items.map((i) => i.value));
    return `<div class="cbars">${items.map((i) => `<div class="cb"><b>${i.value}</b><i class="${cls || ""}" style="height:${Math.max(2, (i.value / max) * 100)}%"></i><span>${esc(i.label)}</span></div>`).join("")}</div>`;
  };
  const lastMonths = (n) => { const cur = monthIdx(0); return Array.from({ length: n }, (_, i) => cur - (n - 1 - i)); };
  const table = (heads, rows, cls) => `<div class="tbl-wrap"><table class="tbl ${cls || ""}"><thead><tr>${heads.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${rows.join("") || `<tr><td colspan="${heads.length}" class="empty">Nothing matches.</td></tr>`}</tbody></table></div>`;
  const orgLink = (oid) => `<button type="button" class="link" data-act="org" data-id="${oid}">${esc(nm(oid))}</button>`;
  const meter = (n, lim) => `<span class="meter ${n >= lim ? "full" : n >= lim * 0.8 ? "near" : ""}" title="${n} of ${lim}"><i style="width:${Math.min(100, (n / lim) * 100)}%"></i></span> <span class="meter-n">${n} / ${lim}</span>`;

  // ------------------------------------------------------------------ sections
  const SECTIONS = [
    { id: "overview", label: "Overview", sub: "What needs attention and how the program is doing" },
    { id: "queue", label: "Review queue", sub: "New applications and meeting requests waiting for a decision" },
    { id: "orgs", label: "Groups", sub: "Look up and update a group's record" },
    { id: "res", label: "Meeting requests", sub: "All requests, the allotment rule and the Parks export" },
    { id: "renewals", label: "Renewals", sub: "Who is due, who is late, who should lapse" },
    { id: "reports", label: "Reports", sub: "Build a report, download it, print it" },
  ];
  const pendingApps = () => S.orgs.filter((o) => o.status === "Under Review");
  const pendingRes = () => S.reservations.filter((r) => r.status === "Under Review");

  // ---- Overview
  function secOverview() {
    const reg = S.orgs.filter((o) => o.status === "Registered");
    const late = reg.filter((o) => o.renewal_due_off <= 30).length;
    const up30 = S.reservations.filter((r) => r.status === "Registered" && r.start_off >= 0 && r.start_off <= 30).length;
    const pa = pendingApps(), pr = pendingRes();
    const redRes = pr.filter((r) => worst(resFlags(r)) === "red").length;
    const tile = (n, l, go, cls) => `<button type="button" class="kpi ${cls || ""}" data-go="${go}"><b>${n}</b><span>${l}</span></button>`;
    const attn = [];
    if (pa.length) attn.push(`<li><b>${plural(pa.length, "application")}</b> waiting for review; the oldest has waited ${Math.max(...pa.map((o) => -o.applied_off))} days. <button class="link" data-go="queue">Open the queue</button></li>`);
    if (pr.length) attn.push(`<li><b>${plural(pr.length, "meeting request")}</b> waiting, ${redRes} with rule problems to look at. <button class="link" data-go="queue">Open the queue</button></li>`);
    const sub = S.renewals.filter((r) => r.status === "Submitted").length;
    if (sub) attn.push(`<li><b>${plural(sub, "renewal")}</b> submitted and ready to approve. <button class="link" data-go="renewals">Renewals</button></li>`);
    const noParks = S.reservations.filter((r) => parksReady(r) && r.parks_form_off == null).length;
    if (noParks) attn.push(`<li><b>${plural(noParks, "approved meeting")}</b> with no Parks form created yet. <button class="link" data-go="res" data-parks="1">Show them</button></li>`);
    const overdue = reg.filter((o) => o.renewal_due_off < 0).length;
    if (overdue) attn.push(`<li><b>${plural(overdue, "group")}</b> past their renewal date (the grace period is ${S.settings.grace_days} days). <button class="link" data-go="renewals">Renewals</button></li>`);
    const byStatus = ["Registered", "Under Review", "Lapsed", "Denied"].map((s) => ({ label: s, value: S.orgs.filter((o) => o.status === s).length }));
    const mtgs = lastMonths(12).map((m) => ({ label: monthLabel(m), value: S.reservations.filter((r) => r.status === "Registered" && r.start_off <= 0 && monthIdx(r.start_off) === m).length }));
    return { top: "", list: `
      <div class="kpis">${tile(reg.length, "registered groups", "orgs")}${tile(pa.length + pr.length, "waiting for review", "queue", pa.length + pr.length ? "warn" : "")}${tile(late, "renewals due within 30 days or late", "renewals", overdue ? "warn" : "")}${tile(up30, "meetings in the next 30 days", "res")}</div>
      <div class="grid2">
        <section class="card"><h3>Needs attention</h3>${attn.length ? `<ul class="attn">${attn.join("")}</ul>` : '<p class="muted">Nothing is waiting. Nice.</p>'}</section>
        <section class="card"><h3>Groups by status</h3>${hbar(byStatus)}</section>
        <section class="card" style="grid-column:1/-1"><h3>Meetings held per month</h3>${cols(mtgs, "navy")}</section>
      </div>` };
  }

  // ---- Review queue
  function secQueue() {
    const pa = pendingApps().sort((a, b) => a.applied_off - b.applied_off);
    const pr = pendingRes().sort((a, b) => a.start_off - b.start_off);
    const appCard = (o) => {
      const f = appFlags(o);
      return `<article class="qcard ${worst(f)}"><div class="qmain"><h4><button class="link" data-act="org" data-id="${o.oid}">${esc(o.name)}</button></h4>
        <p class="muted">${esc(o.org_type)} · applied ${fmt(o.applied_off)} · District ${esc(o.district)}${o.cac ? " · " + esc(o.cac) : ""}</p>
        <p>${esc(o.primary.name)} · ${esc(o.primary.email)}</p><p class="chips">${f.length ? chips(f) : '<span class="pill green">Nothing to flag</span>'}</p></div>
        <div class="qbtns"><button class="btn small" data-act="approve-org" data-id="${o.oid}">Approve</button><button class="btn small secondary" data-act="org" data-id="${o.oid}">Review &amp; decide</button></div></article>`;
    };
    const resCard = (r) => {
      const f = resFlags(r), bad = worst(f) === "red";
      return `<article class="qcard ${worst(f)}"><div class="qmain"><h4><button class="link" data-act="res" data-id="${r.id}">${esc(r.title)}</button></h4>
        <p>${orgLink(r.oid)} · <b>${fmt(r.start_off)}</b>, ${timeRange(r)} · ${r.attendance} people</p>
        <p class="muted">First choice: ${esc(spName(r.first))} · requested ${fmt(r.req_off)}</p><p class="chips">${f.length ? chips(f) : '<span class="pill green">All checks pass</span>'}</p></div>
        <div class="qbtns">${bad ? "" : `<button class="btn small" data-act="approve-res" data-id="${r.id}">Approve at first choice</button>`}<button class="btn small secondary" data-act="res" data-id="${r.id}">Review &amp; decide</button></div></article>`;
    };
    return { top: "", list: `<div class="grid2 top-align">
      <section><h3 class="sec-h">Group applications <span class="count">${pa.length}</span></h3>${pa.map(appCard).join("") || '<p class="empty-card">No applications are waiting.</p>'}</section>
      <section><h3 class="sec-h">Meeting requests <span class="count">${pr.length}</span></h3>${pr.map(resCard).join("") || '<p class="empty-card">No meeting requests are waiting.</p>'}</section></div>
      <p class="note">In the real tool the same checks run automatically when a form comes in, so a staff member only opens the ones that need a human decision.</p>` };
  }

  // ---- Groups
  function secOrgs() {
    const top = `<div class="filters"><label>Search<input type="search" id="f-oq" value="${esc(st.oQ)}" placeholder="Name, ID, contact or type"></label>
      <label>Status<select id="f-os">${["all", "Registered", "Under Review", "Lapsed", "Denied"].map((s) => `<option value="${s}" ${st.oStatus === s ? "selected" : ""}>${s === "all" ? "All statuses" : s}</option>`).join("")}</select></label>
    </div>`;
    return { top, list: orgsList() };
  }
  function orgRowsData() {
    let a = S.orgs.slice();
    if (st.oStatus !== "all") a = a.filter((o) => o.status === st.oStatus);
    if (st.oQ) { const q = st.oQ.toLowerCase(); a = a.filter((o) => (o.name + " " + (o.org_id || "") + " " + o.primary.name + " " + o.primary.email + " " + o.org_type + " " + o.group).toLowerCase().includes(q)); }
    const u = new Map(a.map((o) => [o.oid, used(o.oid, 0, "now")]));
    return { a: a.sort((x, y) => x.name.localeCompare(y.name)), u };
  }
  function orgsList() {
    const { a, u } = orgRowsData();
    return `<p class="muted count-line">${plural(a.length, "group")}</p>` + table(["ID", "Group", "Type", "Status", "Tier", "Renewal", `Meetings (${periodLabel(0)})`, "District · CAC"],
      a.map((o) => `<tr><td>${o.org_id || '<span class="muted">not assigned</span>'}</td><td><button class="link" data-act="org" data-id="${o.oid}">${esc(o.name)}</button></td><td>${esc(o.org_type)}</td><td>${statusPill(o.status)}</td><td>${esc(o.tier || "—")}</td>
        <td>${o.status === "Registered" ? `<span class="pill ${renewalState(o).c}">${fmt(o.renewal_due_off)}</span>` : "—"}</td><td>${o.status === "Registered" ? meter(u.get(o.oid), S.settings.limit) : "—"}</td><td>${esc(o.district)}${o.cac ? " · " + esc(o.cac) : ""}</td></tr>`));
  }

  // ---- Meeting requests
  function resRowsData() {
    let a = S.reservations.slice();
    if (st.rStatus !== "all") a = a.filter((r) => r.status === st.rStatus);
    if (st.rWhen === "upcoming") a = a.filter((r) => r.start_off >= 0); else if (st.rWhen === "past") a = a.filter((r) => r.start_off < 0);
    if (st.rQ) { const q = st.rQ.toLowerCase(); a = a.filter((r) => (nm(r.oid) + " " + r.title + " " + r.code + " " + spName(r.confirmed || r.first)).toLowerCase().includes(q)); }
    if (st.rFlags) a = a.filter((r) => resFlags(r).length);
    if (st.rParks) a = a.filter((r) => parksReady(r) && r.parks_form_off == null);
    return a.sort((x, y) => (st.rWhen === "past" ? y.start_off - x.start_off : x.start_off - y.start_off));
  }
  function secRes() {
    const opt = (cur, arr) => arr.map(([v, l]) => `<option value="${v}" ${cur === v ? "selected" : ""}>${l}</option>`).join("");
    const top = `<div class="filters"><label>Search<input type="search" id="f-rq" value="${esc(st.rQ)}" placeholder="Group, title, center or request number"></label>
      <label>Status<select id="f-rs">${opt(st.rStatus, [["all", "All statuses"], ["Under Review", "Under Review"], ["Registered", "Approved"], ["Denied", "Denied"], ["Cancelled", "Cancelled"]])}</select></label>
      <label>When<select id="f-rw">${opt(st.rWhen, [["upcoming", "Upcoming"], ["past", "Past"], ["all", "All dates"]])}</select></label>
      <label class="chk"><input type="checkbox" id="f-rf" ${st.rFlags ? "checked" : ""}> Only requests with rule problems</label>
      <label class="chk"><input type="checkbox" id="f-rp" ${st.rParks ? "checked" : ""}> Approved, no Parks form yet</label>
      <button class="btn small" id="r-parks" type="button">Download Parks export (CSV)</button></div>
      <div class="filters"><b class="flt-t">Allotment rule <span class="muted">(how it is counted is still to be decided)</span></b>
        <label>Count meetings per<select id="f-ap">${opt(st.period, [["calendar", "Calendar year"], ["fiscal", "Fiscal year (Jul–Jun)"], ["rolling", "Rolling 12 months"]])}</select></label>
        <label>Limit per group<input type="number" id="f-al" min="1" max="50" value="${S.settings.limit}" style="width:5em"></label>
        <label class="chk"><input type="checkbox" id="f-ac" ${st.countPending ? "checked" : ""}> Also count requests still under review</label></div>`;
    return { top, list: resList() };
  }
  function resList() {
    const a = resRowsData();
    return `<p class="muted count-line">${plural(a.length, "request")}</p>` + table(["Request", "Group", "Meeting", "Date &amp; time", "Center", "People", "Status", "Checks"],
      a.map((r) => { const f = resFlags(r); return `<tr><td>${esc(r.code)}</td><td>${orgLink(r.oid)}</td><td><button class="link" data-act="res" data-id="${r.id}">${esc(r.title)}</button></td><td>${fmt(r.start_off)}<br><span class="muted">${timeRange(r)}</span></td>
        <td>${esc(spName(r.confirmed || r.first))}${r.confirmed ? "" : '<br><span class="muted">first choice</span>'}</td><td>${r.final_att != null ? r.final_att + ' <span class="muted">actual</span>' : r.attendance}</td><td>${statusPill(r.status === "Registered" ? "Registered" : r.status)}</td>
        <td>${r.status === "Under Review" ? (f.length ? `<span class="pill ${worst(f)}">${plural(f.length, "problem")}</span>` : '<span class="pill green">Clear</span>') : "—"}</td></tr>`; }));
  }
  function parksExport() {
    const rows = S.reservations.filter((r) => r.status === "Registered" && r.start_off >= 0).sort((a, b) => a.start_off - b.start_off).map((r) => {
      const o = O.get(r.oid), e = r.hour + r.minute / 60 + r.hours;
      return [r.code, o.org_id, o.name, o.primary.name, o.primary.email, o.primary.phone, iso(r.start_off), t12(r.hour, r.minute), t12(Math.floor(e) % 24, Math.round((e % 1) * 60)), spName(r.confirmed), r.attendance, r.title];
    });
    download("EN-meetings-for-Parks.csv", csvText(["Request", "Engagement Network ID", "Group", "Contact", "Email", "Phone", "Date", "Start", "End", "Center", "Expected attendance", "Meeting title"], rows));
    toast(`Downloaded ${plural(rows.length, "upcoming meeting")} for Parks. (Demo file with fictional data.)`);
  }

  // ---- Renewals
  function secRenewals() {
    const top = `<div class="filters"><button class="btn small secondary" id="rn-sweep" type="button">Run the lapse check now</button>
      <span class="muted">A renewal is due one year after approval; there is a ${S.settings.grace_days}-day grace period before a group moves to Lapsed.</span></div>`;
    return { top, list: renewalsList() };
  }
  function renewalsList() {
    const sub = S.renewals.filter((r) => r.status === "Submitted").map((r) => `<article class="qcard blue"><div class="qmain"><h4>${orgLink(r.oid)}</h4><p class="muted">Submitted ${fmt(r.submitted_off)} · ${esc((O.get(r.oid) || {}).tier || "")} · testimonial ${r.testimonial_ok ? "OK to use" : "not allowed"}</p><p>${esc(r.summary)}</p></div>
      <div class="qbtns"><button class="btn small" data-act="approve-renewal" data-id="${r.oid}">Approve renewal</button></div></article>`).join("");
    let a = S.orgs.filter((o) => o.status === "Registered" || o.status === "Lapsed");
    a = a.filter((o) => o.status === "Lapsed" || o.renewal_due_off <= 90);        // lapsed groups, plus anyone due within 90 days or late
    a.sort((x, y) => (x.renewal_due_off ?? 0) - (y.renewal_due_off ?? 0));
    const act = (o) => {
      const s = renewalState(o), b = [];
      if (o.status === "Lapsed") b.push(`<button class="btn small secondary" data-act="reinstate" data-id="${o.oid}">Reinstate</button>`);
      else { if (s.k !== "submitted") b.push(`<button class="btn small secondary" data-act="remind" data-id="${o.oid}">Send reminder</button>`); if (s.k === "pastgrace" || s.k === "overdue") b.push(`<button class="btn small secondary" data-act="lapse" data-id="${o.oid}">Mark lapsed</button>`); }
      return b.join(" ");
    };
    return (sub ? `<h3 class="sec-h">Renewals to review <span class="count">${S.renewals.filter((r) => r.status === "Submitted").length}</span></h3><div class="qlist">${sub}</div>` : "") +
      `<h3 class="sec-h">Renewal dates <span class="count">${a.length}</span></h3>` +
      table(["Group", "Tier", "Approved", "Last renewed", "Renewal due", "State", ""], a.map((o) => { const s = renewalState(o);
        return `<tr><td>${orgLink(o.oid)}</td><td>${esc(o.tier || "—")}</td><td>${fmt(o.approved_off)}</td><td>${fmt(o.renewed_off)}</td><td>${o.status === "Lapsed" ? "—" : fmt(o.renewal_due_off)}</td><td><span class="pill ${s.c}">${esc(s.t)}</span></td><td class="actions">${act(o)}</td></tr>`; }));
  }

  // ---- Reports
  function buildReport() {
    const a = st.repFrom, b = st.repTo, inR = (o) => o != null && o >= a && o <= b, rng = `${fmt(a)} to ${fmt(b)}`;
    const reg = S.orgs.filter((o) => o.status === "Registered");
    const tally = (arr, key) => { const m = {}; arr.forEach((x) => { const k = typeof key === "function" ? key(x) : x[key]; m[k || "(none)"] = (m[k || "(none)"] || 0) + 1; }); return Object.entries(m).sort((x, y) => y[1] - x[1]); };
    const held = S.reservations.filter((r) => r.status === "Registered" && r.start_off <= 0 && inR(r.start_off));
    const att = (r) => (r.final_att != null ? r.final_att : r.attendance);
    const mIdx = []; for (let m = monthIdx(a); m <= monthIdx(b); m++) mIdx.push(m);
    if (st.reportKind === "snapshot") return { title: "Program snapshot", sub: "As of today; activity for " + rng,
      kpis: [["Registered groups", reg.length], ["New groups approved in range", S.orgs.filter((o) => inR(o.approved_off)).length], ["Meetings held in range", held.length], ["People at those meetings", held.reduce((n, r) => n + att(r), 0)]],
      tables: [{ t: "Registered groups by status of all groups", h: ["Status", "Groups"], r: tally(S.orgs, "status"), bar: true }, { t: "Registered groups by type of group", h: ["Type", "Groups"], r: tally(reg, "group"), bar: true },
        { t: "Registered groups by council district", h: ["District", "Groups"], r: tally(reg, "district").sort((x, y) => x[0].localeCompare(y[0])), bar: true }, { t: "Registered groups by membership tier", h: ["Tier", "Groups"], r: tally(reg, "tier"), bar: true },
        { t: "Who the groups serve", h: ["Population", "Groups"], r: (() => { const m = {}; reg.forEach((o) => o.serves.forEach((s) => { m[s] = (m[s] || 0) + 1; })); return Object.entries(m).sort((x, y) => y[1] - x[1]); })(), bar: true }] };
    if (st.reportKind === "applications") {
      const rec = S.orgs.filter((o) => inR(o.applied_off)), appr = S.orgs.filter((o) => inR(o.approved_off)), days = appr.filter((o) => o.applied_off != null).map((o) => o.approved_off - o.applied_off);
      return { title: "Applications", sub: rng, kpis: [["Applications received", rec.length], ["Approved", appr.length], ["Denied", rec.filter((o) => o.status === "Denied").length], ["Average days to decision", days.length ? (days.reduce((n, x) => n + x, 0) / days.length).toFixed(1) : "—"]],
        tables: [{ t: "By month", h: ["Month", "Received", "Approved", "Denied"], r: mIdx.map((m) => [monthLabel(m), S.orgs.filter((o) => o.applied_off != null && monthIdx(o.applied_off) === m).length, S.orgs.filter((o) => o.approved_off != null && monthIdx(o.approved_off) === m).length, S.orgs.filter((o) => o.status === "Denied" && monthIdx(o.applied_off) === m).length]), bar: true },
          { t: "Denied applications and the reason given", h: ["Group", "Applied", "Reason"], r: S.orgs.filter((o) => o.status === "Denied" && inR(o.applied_off)).map((o) => [o.name, fmt(o.applied_off), o.notes]) }] };
    }
    if (st.reportKind === "space") {
      const byC = {}; held.forEach((r) => { const k = spName(r.confirmed); byC[k] = byC[k] || [0, 0]; byC[k][0]++; byC[k][1] += att(r); });
      const up = S.reservations.filter((r) => r.status === "Registered" && r.start_off >= 0).length;
      return { title: "Meeting space use", sub: rng, kpis: [["Meetings held", held.length], ["Total attendance", held.reduce((n, r) => n + att(r), 0)], ["Average attendance", held.length ? Math.round(held.reduce((n, r) => n + att(r), 0) / held.length) : "—"], ["Upcoming approved meetings", up]],
        tables: [{ t: "By center", h: ["Center", "Meetings", "Attendance"], r: Object.entries(byC).sort((x, y) => y[1][0] - x[1][0]).map(([k, v]) => [k, v[0], v[1]]), bar: true },
          { t: "By month", h: ["Month", "Meetings", "Attendance"], r: mIdx.map((m) => { const x = held.filter((r) => monthIdx(r.start_off) === m); return [monthLabel(m), x.length, x.reduce((n, r) => n + att(r), 0)]; }), bar: true },
          { t: "Groups that used the most meetings", h: ["Group", "Meetings"], r: tally(held, (r) => nm(r.oid)).slice(0, 10), bar: true }] };
    }
  }
  function secReports() {
    const kinds = [["snapshot", "Program snapshot"], ["applications", "Applications"], ["space", "Meeting space use"]];
    const top = `<div class="filters"><label>Report<select id="f-rk">${kinds.map(([v, l]) => `<option value="${v}" ${st.reportKind === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label>From<input type="date" id="f-rfrom" value="${iso(st.repFrom)}"></label><label>To<input type="date" id="f-rto" value="${iso(st.repTo)}"></label>
      <button class="btn small secondary" data-rep="week" type="button">Last 12 months</button><button class="btn small secondary" data-rep="year" type="button">This calendar year</button>
      <span class="spacer"></span><button class="btn small" id="rp-csv" type="button">Download CSV</button><button class="btn small secondary" id="rp-print" type="button">Print</button><button class="btn small secondary" id="rp-copy" type="button">Copy summary</button></div>`;
    return { top, list: reportHtml() };
  }
  function reportHtml() {
    const r = buildReport();
    return `<article class="report"><h2>${esc(r.title)}</h2><p class="muted">${esc(r.sub)} · prepared ${fmt(0)} · Raleigh Engagement Network · sample data</p>
      <div class="kpis">${r.kpis.map(([l, v]) => `<div class="kpi static"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join("")}</div>
      ${r.tables.map((t) => { const max = Math.max(1, ...t.r.map((x) => (typeof x[1] === "number" ? x[1] : 0)));
        return `<h3 class="sec-h">${esc(t.t)}</h3>` + table(t.h.map(esc), t.r.map((x) => `<tr>${x.map((c, i) => `<td>${i === 1 && t.bar && typeof c === "number" ? `<span class="inbar"><i style="width:${(c / max) * 100}%"></i></span> ` : ""}${esc(c)}</td>`).join("")}</tr>`)); }).join("")}</article>`;
  }
  function reportCsv() {
    const r = buildReport();
    const lines = [[r.title], [r.sub], [], ...r.kpis.map(([l, v]) => [l, v]), []];
    r.tables.forEach((t) => { lines.push([t.t], t.h, ...t.r, []); });
    return lines.map((x) => x.map(csvCell).join(",")).join("\r\n");
  }
  function reportText() {
    const r = buildReport(); const t0 = r.tables[0];
    return `${r.title} (${r.sub})\n` + r.kpis.map(([l, v]) => `• ${l}: ${v}`).join("\n") + (t0 ? `\n\n${t0.t}:\n` + t0.r.slice(0, 6).map((x) => `• ${x[0]}: ${x[1]}`).join("\n") : "") + "\n(Sample data)";
  }

  const SEC_FN = { overview: secOverview, queue: secQueue, orgs: secOrgs, res: secRes, renewals: secRenewals, reports: secReports };
  const LIST_FN = { orgs: orgsList, res: resList, renewals: renewalsList, reports: reportHtml };

  // ------------------------------------------------------------------ Parks facility rental form, prefilled from what we know
  const parksReady = (r) => r.status === "Registered" && r.start_off >= 0 && !!r.confirmed;
  const SRC = { record: ["Prefilled", "green", "From the group/request record"], standard: ["Standard answer", "blue", ""], staff: ["Staff to complete", "amber", ""] };
  function parksForm(r) {
    const o = O.get(r.oid), e = r.hour + r.minute / 60 + r.hours, parts = o.primary.name.split(" ");
    const addr = (o.mailing_address || "").split(",").map((x) => x.trim()), hasAddr = addr.length >= 3;
    const rec = (v) => ({ v, s: "record" }), std = (v, hint) => ({ v, s: "standard", hint }), need = (hint) => ({ v: "", s: "staff", hint });
    const nonprofit = o.org_type.includes("501c3");
    const av = [r.av_wifi, r.screen ? "portable screen" : "", r.projector ? "portable projector" : ""].filter((x) => x && x !== "No").join("; ") || "No";
    return [
      { t: "Rental details", rows: [["Facility", rec(spName(r.confirmed))], ["Date", rec(fmt(r.start_off))], ["Start time", rec(t12(r.hour, r.minute))], ["End time", rec(t12(Math.floor(e) % 24, Math.round((e % 1) * 60)))], ["Engagement Network request", rec(r.code)]] },
      { t: "Setting up an account", rows: [["Account type", rec("Organization")], ["Organization name", rec(o.name)]] },
      { t: "Primary contact", rows: [["First name", rec(parts[0])], ["Last name", rec(parts.slice(1).join(" "))], ["Primary phone", rec(o.primary.phone)], ["Primary phone type", need("Not collected. Ask the group.")], ["Primary email", rec(o.primary.email)]] },
      { t: "Household information", rows: [["Address 1", hasAddr ? rec(addr[0]) : need("No mailing address on file.")], ["City", hasAddr ? rec(addr[1]) : need("")], ["State", hasAddr ? rec(addr[2]) : need("")], ["Zip code", need("Not on file.")]] },
      { t: "Rental questions", rows: [
        ["Reservation purpose", rec(r.title)],
        ["Expected attendance", rec(String(r.attendance))],
        ["501(c)(3) name and EIN", nonprofit ? (o.ein ? rec(o.name + ", EIN " + o.ein) : need("EIN is missing from the group record.")) : std("Not applicable", "The group is not a 501(c)(3).")],
        ["Set up/clean up time is included", need("The group should confirm. Time over the rental is billed at double the hourly rate.")],
        ["Event items (rides, animals, tents, vendors...)", std("None of these", "Standard for Engagement Network meetings. Confirm if unsure.")],
        ["Food", rec(r.food.length ? r.food.join(", ") : "No food")],
        ["Alcohol", std("No", "Standard for Engagement Network meetings.")],
        ["Charging/selling/donations", rec(r.charging ? "Yes" : "No")],
        ["Open to the public", std("Yes", "Every Engagement Network meeting is public.")],
        ["Event notes", rec(r.desc)],
        ["How it is advertised", std("Listed on the Raleigh Engagement Network public dashboard", "Add anything else the group says it will do.")],
        ["Giving away food/products/information", need("Not collected.")],
        ["Tables needed", rec(String(r.tables))],
        ["Chairs needed", rec(String(r.chairs))],
        ["Audio/visual equipment or Wi-Fi", rec(av)],
        ["Final attendance (after the rental)", r.final_att != null ? rec(String(r.final_att)) : need("Enter after the meeting.")]] },
    ];
  }
  function parksHtml(r) {
    const o = O.get(r.oid), secs = parksForm(r), all = secs.flatMap((s) => s.rows), n = (k) => all.filter((x) => x[1].s === k).length;
    return `<header class="pk-head"><div><h2 id="pk-title">Parks facility rental request (prefilled)</h2><p class="muted">${esc(o.name)} · ${esc(spName(r.confirmed))} · ${fmt(r.start_off)}, ${timeRange(r)}</p></div><button class="dclose" data-pk="close" aria-label="Close">×</button></header>
      <div class="pk-body"><p class="pk-sum"><span class="pill green">${n("record")} prefilled</span> <span class="pill blue">${n("standard")} standard answers</span> <span class="pill amber">${n("staff")} for staff to complete</span></p>
      ${secs.map((s) => `<h3>${esc(s.t)}</h3>` + table(["Question", "Answer", "Source"], s.rows.map(([q, a]) => `<tr><td>${esc(q)}</td><td>${a.v ? esc(a.v) : '<span class="muted">(blank)</span>'}</td><td><span class="pill ${SRC[a.s][1]}">${SRC[a.s][0]}</span>${a.hint ? ` <span class="muted">${esc(a.hint)}</span>` : ""}</td></tr>`))).join("")}
      <p class="note">Questions for individuals only (birthday, gender, race, ethnicity, mail marketing) are not asked for organizations. Print this and review the amber rows with the group, or use the CSV to fill in the Parks system.</p></div>
      <footer class="pk-foot"><button class="btn" data-pk="print">Print / save as PDF</button><button class="btn secondary" data-pk="csv">Download CSV</button><button class="btn secondary" data-pk="copy">Copy as text</button>
      <span class="spacer"></span>${r.parks_form_off != null ? `<span class="pill green">Marked created ${fmt(r.parks_form_off)}</span>` : '<button class="btn" data-pk="mark">Mark as created</button>'}</footer>`;
  }
  const parksFor = () => S.reservations.find((x) => x.id === st.parks);
  function openParks(id) {
    st.parks = id; const r = parksFor();
    $("#st-parks-body").innerHTML = parksHtml(r);
    const d = $("#st-parks"); if (!d.open) d.showModal();
  }
  function onParks(e) {
    const b = e.target.closest("[data-pk]"); if (!b) return;
    const r = parksFor(), k = b.dataset.pk;
    if (k === "close") $("#st-parks").close();
    else if (k === "print") { document.body.classList.add("print-parks"); window.print(); setTimeout(() => document.body.classList.remove("print-parks"), 500); }
    else if (k === "csv") { const rows = parksForm(r).flatMap((s) => s.rows.map(([q, a]) => [s.t, q, a.v, SRC[a.s][0]])); download("Parks-rental-" + r.code + ".csv", csvText(["Section", "Question", "Answer", "Source"], rows)); toast("Downloaded. Rows marked Staff to complete have a blank answer."); }
    else if (k === "copy") { const txt = parksForm(r).map((s) => s.t.toUpperCase() + "\n" + s.rows.map(([q, a]) => `${q}: ${a.v || "(staff to complete)"}`).join("\n")).join("\n\n"); (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast("Copied. Paste it into the Parks system or an email."), () => toast("Your browser blocked copying here.", true)); }
    else if (k === "mark") { r.parks_form_off = 0; hist("Reservation", r.id, r.oid, "Parks form", "", "Created"); toast("Marked as created. It is saved on the request."); $("#st-parks-body").innerHTML = parksHtml(r); render(); refreshDrawer(); }
  }

  // ------------------------------------------------------------------ drawer (group and meeting request details)
  function orgDrawer(o) {
    const f = o.status === "Under Review" ? appFlags(o) : [], lim = S.settings.limit, u = used(o.oid, 0, "now");
    const myRes = S.reservations.filter((r) => r.oid === o.oid).sort((a, b) => b.start_off - a.start_off).slice(0, 6);
    const myHist = S.history.filter((h) => h.oid === o.oid).sort((a, b) => b.off - a.off).slice(0, 5);
    const ro = (l, v) => `<div class="ro"><span>${l}</span><b>${v}</b></div>`;
    const field = (l, id, v, type) => `<label>${l}<input type="${type || "text"}" id="${id}" value="${esc(v)}"></label>`;
    const status = o.status === "Registered" || o.status === "Lapsed" ? `<label>Status<select id="d-status"><option ${o.status === "Registered" ? "selected" : ""}>Registered</option><option ${o.status === "Lapsed" ? "selected" : ""}>Lapsed</option></select></label>` : `<div class="ro"><span>Status</span><b>${statusPill(o.status)}</b></div>`;
    const decide = o.status === "Under Review" ? `<section class="dsec decide"><h4>Decision</h4>${f.length ? `<p class="chips">${chips(f)}</p>` : ""}
      <button class="btn" data-act="approve-org" data-id="${o.oid}">Approve and register</button><p class="muted">Approving assigns the next Engagement Network ID, sets the renewal date one year out and queues the welcome email.</p>
      <label>Reason, if denying<textarea id="d-reason" rows="2" placeholder="This goes in the history and the email to the group"></textarea></label><button class="btn secondary" data-act="deny-org" data-id="${o.oid}">Deny</button></section>` : "";
    return `<header class="dhead"><div><h2 id="dr-title">${esc(o.name)}</h2><p>${statusPill(o.status)} ${o.org_id ? `<span class="muted">ID ${o.org_id}</span>` : '<span class="muted">No ID until approved</span>'} · ${esc(o.org_type)}</p></div><button class="dclose" data-act="close" aria-label="Close">×</button></header>
      <div class="dbody">${decide}
      <section class="dsec"><h4>Edit</h4><div class="two">${status}<label>Membership tier<select id="d-tier" ${o.status === "Under Review" || o.status === "Denied" ? "disabled" : ""}>${["General Membership", "Tier 2", "Tier 1"].map((t) => `<option ${o.tier === t ? "selected" : ""}>${t}</option>`).join("")}</select></label></div>
        ${field("Public contact (shown on the public dashboard)", "d-public", o.public_contact)}
        <div class="two">${field("Primary contact", "d-pname", o.primary.name)}${field("Primary email", "d-pemail", o.primary.email, "email")}</div>
        ${field("Primary phone", "d-pphone", o.primary.phone)}
        <label>Staff notes<textarea id="d-notes" rows="3">${esc(o.notes)}</textarea></label><button class="btn" data-act="save-org" data-id="${o.oid}">Save changes</button></section>
      <section class="dsec"><h4>Set by the system <span class="muted">(read-only so staff cannot break the rules)</span></h4><div class="ros">${ro("Applied", fmt(o.applied_off))}${ro("Approved", fmt(o.approved_off))}${ro("Renewal due", o.status === "Registered" ? fmt(o.renewal_due_off) : "—")}${ro("Council district", esc(o.district))}${ro("CAC", esc(o.cac || "—"))}</div></section>
      ${o.status === "Registered" ? `<section class="dsec"><h4>Meeting allotment</h4><p>${meter(u, lim)} in ${periodLabel(0)}</p></section>` : ""}
      <section class="dsec"><h4>Meeting requests</h4>${myRes.length ? `<ul class="mini">${myRes.map((r) => `<li><button class="link" data-act="res" data-id="${r.id}">${esc(r.title)}</button> · ${fmtS(r.start_off)} · ${statusPill(r.status)}</li>`).join("")}</ul>` : '<p class="muted">None yet.</p>'}</section>
      <section class="dsec"><h4>History</h4>${myHist.length ? `<ul class="mini">${myHist.map((h) => `<li><span class="when">${fmtS(h.off)}</span> ${esc(h.field)}: ${h.old ? esc(h.old) + " → " : ""}<b>${esc(h.new)}</b> <span class="muted">${esc(h.by)}</span></li>`).join("")}</ul>` : '<p class="muted">No history yet.</p>'}</section></div>`;
  }
  function resDrawer(r) {
    const f = resFlags(r), o = O.get(r.oid), pending = r.status === "Under Review";
    const others = S.spaces.filter((s) => s.id !== r.first && !r.backups.includes(s.id));
    const centerSel = `<label>Confirmed center<select id="d-center"><optgroup label="Their choices"><option value="${r.first}">${esc(spName(r.first))} (first choice)</option>${r.backups.map((b) => `<option value="${b}">${esc(spName(b))} (backup)</option>`).join("")}</optgroup><optgroup label="Other centers">${others.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</optgroup></select></label>`;
    const ro = (l, v) => `<div class="ro"><span>${l}</span><b>${v}</b></div>`;
    const decide = pending ? `<section class="dsec decide"><h4>Decision</h4>${f.length ? `<p class="chips">${chips(f)}</p>` : '<p><span class="pill green">All checks pass</span></p>'}${centerSel}<button class="btn" data-act="approve-res" data-id="${r.id}" data-pick="1">Approve</button>
      <label>Reason, if denying<textarea id="d-reason" rows="2" placeholder="This goes in the email to the group"></textarea></label><button class="btn secondary" data-act="deny-res" data-id="${r.id}">Deny</button></section>`
      : r.status === "Registered" ? (r.start_off < 0 ? `<section class="dsec"><h4>After the meeting</h4><label>Actual attendance<input type="number" id="d-final" min="0" value="${r.final_att ?? ""}" style="width:7em"></label> <button class="btn small" data-act="save-final" data-id="${r.id}">Save</button></section>`
        : `<section class="dsec"><h4>Change</h4><button class="btn secondary" data-act="cancel-res" data-id="${r.id}">Cancel this meeting</button><p class="muted">The group and the center are told automatically.</p></section>`) : (r.notes ? `<section class="dsec"><h4>Note</h4><p>${esc(r.notes)}</p></section>` : "");
    return `<header class="dhead"><div><h2 id="dr-title">${esc(r.title)}</h2><p>${statusPill(r.status)} <span class="muted">${esc(r.code)}</span></p></div><button class="dclose" data-act="close" aria-label="Close">×</button></header>
      <div class="dbody">${parksReady(r) ? `<section class="dsec decide"><h4>Parks rental form</h4><p>${r.parks_form_off != null ? `<span class="pill green">Created ${fmt(r.parks_form_off)}</span>` : '<span class="pill amber">Not created yet</span>'}</p><p class="muted">Fills in the Parks form with everything we already know about this group and meeting. Staff finish the rest.</p><button class="btn" data-act="parks" data-id="${r.id}">${r.parks_form_off != null ? "Open the Parks form" : "Create Parks form (prefilled)"}</button></section>` : ""}${decide}<section class="dsec"><h4>Request</h4><div class="ros">${ro("Group", orgLink(r.oid))}${ro("Date", fmt(r.start_off))}${ro("Time", timeRange(r))}${ro("Expected attendance", r.attendance)}${ro("First choice", esc(spName(r.first)))}${ro("Backups", esc(r.backups.map(spName).join(", ") || "—"))}${ro("Requested", fmt(r.req_off))}${ro("Confirmed center", esc(r.confirmed ? spName(r.confirmed) : "—"))}${ro("Decided by", esc(r.reviewer || "—"))}</div><p>${esc(r.desc)}</p></section>
      <section class="dsec"><h4>Group</h4><p><button class="link" data-act="org" data-id="${o.oid}">${esc(o.name)}</button> · ${statusPill(o.status)} · ${esc(o.primary.name)}, ${esc(o.primary.email)}</p></section></div>`;
  }
  function openDrawer(kind, id) {
    st.drawer = { kind, id };
    const dr = $("#st-drawer"), body = $("#st-drawer-body");
    body.innerHTML = kind === "org" ? orgDrawer(O.get(id)) : resDrawer(S.reservations.find((r) => r.id === id));
    dr.classList.add("open"); $("#st-scrim").classList.add("open"); dr.setAttribute("aria-hidden", "false");
    const x = $(".dclose", body); if (x) x.focus();
  }
  function closeDrawer() { st.drawer = null; $("#st-drawer").classList.remove("open"); $("#st-scrim").classList.remove("open"); $("#st-drawer").setAttribute("aria-hidden", "true"); }
  function refreshDrawer() { if (st.drawer) openDrawer(st.drawer.kind, st.drawer.id); }

  function saveOrg(id) {
    const o = O.get(id), g = (s) => $(s).value.trim(), ch = [];
    const set = (label, cur, nv, apply) => { if (String(cur ?? "") !== nv) { ch.push([label, String(cur ?? ""), nv]); apply(nv); } };
    const stSel = $("#d-status"), statusChanged = !!stSel && stSel.value !== o.status; if (stSel) setOrgStatus(o, stSel.value);
    const tier = $("#d-tier"); if (tier && !tier.disabled) set("Tier", o.tier, tier.value, (v) => { o.tier = v; });
    set("Public contact", o.public_contact, g("#d-public"), (v) => { o.public_contact = v; });
    set("Primary contact", o.primary.name, g("#d-pname"), (v) => { o.primary.name = v; }); set("Primary email", o.primary.email, g("#d-pemail"), (v) => { o.primary.email = v; }); set("Primary phone", o.primary.phone, g("#d-pphone"), (v) => { o.primary.phone = v; });
    set("Staff notes", o.notes, g("#d-notes"), (v) => { o.notes = v; });
    ch.forEach(([l, a, b]) => hist("Organization", id, id, l, a.length > 40 ? a.slice(0, 40) + "…" : a, b.length > 40 ? b.slice(0, 40) + "…" : b));
    toast(ch.length || statusChanged ?"Saved. In the real tracker this writes straight to the group's record and the history table." : "Nothing changed.");
  }

  // ------------------------------------------------------------------ render + events
  function renderNav() {
    const q = pendingApps().length + pendingRes().length;
    $("#st-nav").innerHTML = SECTIONS.map((s) => `<button type="button" data-go="${s.id}" ${s.id === st.sec ? 'aria-current="page"' : ""}>${s.label}${s.id === "queue" && q ? `<span class="nbadge">${q}</span>` : ""}</button>`).join("");
  }
  function render() {
    renderNav();
    const meta = SECTIONS.find((s) => s.id === st.sec), r = SEC_FN[st.sec]();
    const main = $("#st-main"), keep = main.scrollTop;
    main.innerHTML = `<div class="st-head"><h2>${meta.label}</h2><p>${meta.sub}</p></div>${r.top}<div id="st-list">${r.list}</div>`;
    main.scrollTop = keep;
  }
  function relist() { const f = LIST_FN[st.sec]; if (f) $("#st-list").innerHTML = f(); }
  function go(sec) { st.sec = sec; closeDrawer(); render(); $("#st-main").scrollTop = 0; }
  function rerender() { render(); refreshDrawer(); }

  function onClick(e) {
    const g = e.target.closest("[data-go]");
    if (g) { if (g.dataset.parks) { st.rParks = true; st.rWhen = "upcoming"; st.rStatus = "all"; st.rQ = ""; st.rFlags = false; } go(g.dataset.go); return; }
    const rep = e.target.closest("[data-rep]");
    if (rep) { if (rep.dataset.rep === "year") { st.repFrom = -Math.round((T0 - new Date(T0.getFullYear(), 0, 1)) / 864e5); st.repTo = 0; } else { st.repFrom = -365; st.repTo = 0; } render(); return; }
    const t = e.target.closest("[data-act]"); if (!t) { if (e.target.id === "st-reset") { load(); closeDrawer(); render(); toast("Sample data restored."); } return; }
    const id = Number(t.dataset.id), act = t.dataset.act;
    if (act === "org") openDrawer("org", id);
    else if (act === "res") openDrawer("res", id);
    else if (act === "parks") openParks(id);
    else if (act === "close") closeDrawer();
    else if (act === "approve-org") { approveOrg(id); rerender(); }
    else if (act === "deny-org") { if (denyOrg(id, $("#d-reason") ? $("#d-reason").value : "")) { closeDrawer(); render(); } }
    else if (act === "save-org") { saveOrg(id); rerender(); }
    else if (act === "approve-res") { const pick = $("#d-center"); const r = S.reservations.find((x) => x.id === id); approveRes(id, pick && st.drawer ? Number(pick.value) : r.first); closeDrawer(); render(); }
    else if (act === "deny-res") { if (denyRes(id, $("#d-reason") ? $("#d-reason").value : "")) { closeDrawer(); render(); } }
    else if (act === "cancel-res") { const r = S.reservations.find((x) => x.id === id); r.status = "Cancelled"; hist("Reservation", id, r.oid, "Status", "Registered", "Cancelled"); toast("Meeting cancelled; the group and the center are notified."); closeDrawer(); render(); }
    else if (act === "save-final") { const r = S.reservations.find((x) => x.id === id), v = $("#d-final").value; if (v === "") { toast("Enter the number of people who came.", true); return; } hist("Reservation", id, r.oid, "Final attendance", String(r.final_att ?? ""), v); r.final_att = Number(v); toast("Attendance saved; it feeds the reports."); rerender(); }
    else if (act === "approve-renewal") { approveRenewal(id); rerender(); }
    else if (act === "remind") { const o = O.get(id); hist("Organization", id, id, "Renewal reminder", "", "Queued"); toast(`Reminder email queued for ${o.name}.`); }
    else if (act === "lapse") { const o = O.get(id); setOrgStatus(o, "Lapsed"); toast(`${o.name} marked Lapsed.`); rerender(); }
    else if (act === "reinstate") { const o = O.get(id); setOrgStatus(o, "Registered"); toast(`${o.name} reinstated; renewal due ${fmt(o.renewal_due_off)}.`); rerender(); }
  }
  function onInput(e) {
    const id = e.target.id;
    if (id === "f-oq") { st.oQ = e.target.value.trim(); relist(); } else if (id === "f-rq") { st.rQ = e.target.value.trim(); relist(); }
  }
  function onChange(e) {
    const t = e.target, id = t.id;
    if (id === "f-os") { st.oStatus = t.value; relist(); }
    else if (id === "f-rs") { st.rStatus = t.value; relist(); } else if (id === "f-rw") { st.rWhen = t.value; relist(); } else if (id === "f-rf") { st.rFlags = t.checked; relist(); } else if (id === "f-rp") { st.rParks = t.checked; relist(); }
    else if (id === "f-ap") { st.period = t.value; relist(); } else if (id === "f-ac") { st.countPending = t.checked; relist(); }
    else if (id === "f-al") { const v = Math.max(1, Math.min(50, Number(t.value) || 10)); S.settings.limit = v; relist(); }
    else if (id === "f-rk") { st.reportKind = t.value; relist(); }
    else if (id === "f-rfrom" && t.value) { st.repFrom = offOfIso(t.value); relist(); } else if (id === "f-rto" && t.value) { st.repTo = offOfIso(t.value); relist(); }
  }
  function onMain(e) {
    const id = e.target.id;
    if (id === "r-parks") parksExport();
    else if (id === "rn-sweep") { const n = S.orgs.filter((o) => renewalState(o).k === "pastgrace"); n.forEach((o) => setOrgStatus(o, "Lapsed")); toast(n.length ? `${plural(n.length, "group")} past the grace period moved to Lapsed.` : "Nobody is past the grace period right now."); rerender(); }
    else if (id === "rp-csv") { download(`EN-report-${st.reportKind}.csv`, reportCsv()); toast("Report downloaded."); }
    else if (id === "rp-print") window.print();
    else if (id === "rp-copy") { const txt = reportText(); (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast("Summary copied. Paste it into an email or a slide."), () => toast("Your browser blocked copying here.", true)); }
  }

  let ready = false;
  function init() {
    if (ready) return; ready = true; load();
    const root = $("#staff-app");
    root.addEventListener("click", onClick); root.addEventListener("click", onMain); root.addEventListener("input", onInput); root.addEventListener("change", onChange);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && st.drawer) closeDrawer(); });
    $("#st-scrim").addEventListener("click", closeDrawer);
    $("#st-parks").addEventListener("click", onParks);
  }
  window.ENStaff = { show() { init(); render(); }, _state: st };
})();

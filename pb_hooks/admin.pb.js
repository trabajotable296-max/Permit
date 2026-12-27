// Admin dashboard: figures, orders, maintenance switches, plus the public status + usage counter.
// Handlers declare everything they use inside themselves.

routerAdd("GET", "/api/haul/status", (e) => {
  let on = false, message = "", paused = false;
  try {
    const s = JSON.parse($app.findFirstRecordByFilter("app_settings", "key = 'maintenance'").getString("value") || "{}");
    on = s.on === true; message = String(s.message || ""); paused = s.radioPaused === true;
  } catch (err) { /* nothing set yet */ }
  return e.json(200, { ok: true, maintenance: on, message: message, radioPaused: paused });
});

routerAdd("POST", "/api/haul/track", (e) => {
  const TYPES = ["visit", "summary_copy", "route_copy", "quote_copy", "permit_print", "quote_print", "txpros_click", "fee_click", "permit_saved", "permit_card_open", "permit_link_copy", "pdf_download", "trip_start", "pilot_request"];
  const type = String((e.requestInfo().body || {}).type || "");
  if (TYPES.indexOf(type) < 0) return e.json(400, { ok: false });
  const r = new Record($app.findCollectionByNameOrId("site_events"));
  r.set("type", type);
  $app.save(r);
  return e.json(200, { ok: true });
});

routerAdd("GET", "/api/haul/admin/overview", (e) => {
  if (e.auth.getString("role") !== "admin") return e.json(403, { ok: false, message: "Company admins only." });
  const DAY = 86400000;
  const at = (v) => { const t = new Date(String(v || "").replace(" ", "T")).getTime(); return isNaN(t) ? 0 : t; };
  const now = Date.now();
  const ago = (d) => new Date(now - d * DAY).toISOString().replace("T", " ");

  const members = $app.findRecordsByFilter("members", "id != ''", "-created", 5000, 0);
  const m = { total: members.length, admins: 0, paid: 0, trial: 0, expired: 0, noTrial: 0, radio: 0, new7: 0, new30: 0 };
  for (let i = 0; i < members.length; i++) {
    const r = members[i];
    const created = at(r.getString("created"));
    if (created > now - 7 * DAY) m.new7++;
    if (created > now - 30 * DAY) m.new30++;
    if (r.getBool("radio")) m.radio++;
    if (r.getString("role") === "admin") { m.admins++; continue; }
    if (at(r.getString("planUntil")) > now) m.paid++;
    else if (!r.getBool("noTrial") && created + 3 * DAY > now) m.trial++;
    else { m.expired++; if (r.getBool("noTrial")) m.noTrial++; }
  }

  let orders = [];
  try { orders = $app.findRecordsByFilter("orders", "id != ''", "-created", 5000, 0); } catch (err) { /* none */ }
  const o = { requested: 0, activated: 0, dismissed: 0, revenue: 0, revenue30: 0, revenue7: 0, requestedValue: 0 };
  for (let i = 0; i < orders.length; i++) {
    const r = orders[i];
    const st = r.getString("status");
    const amt = r.getFloat("amount");
    const t = at(r.getString("created"));
    if (st === "requested") { o.requested++; o.requestedValue += amt; }
    else if (st === "dismissed") o.dismissed++;
    else { o.activated++; o.revenue += amt; if (t > now - 30 * DAY) o.revenue30 += amt; if (t > now - 7 * DAY) o.revenue7 += amt; }
  }

  let events = [];
  try { events = $app.findRecordsByFilter("site_events", "created > {:t}", "-created", 20000, 0, { t: ago(30) }); } catch (err) { /* none */ }
  const byType = {}, days = {};
  for (let i = 0; i < events.length; i++) {
    const ty = events[i].getString("type");
    const t = at(events[i].getString("created"));
    if (!byType[ty]) byType[ty] = { d1: 0, d7: 0, d30: 0 };
    byType[ty].d30++;
    if (t > now - 7 * DAY) byType[ty].d7++;
    if (t > now - DAY) byType[ty].d1++;
    if (ty !== "visit") {
      const key = new Date(t).toISOString().slice(0, 10);
      days[key] = (days[key] || 0) + 1;
    }
  }
  const series = [];
  for (let d = 13; d >= 0; d--) {
    const key = new Date(now - d * DAY).toISOString().slice(0, 10);
    series.push({ day: key, n: days[key] || 0 });
  }

  const pins = { unused: 0, used: 0, revoked: 0 };
  try {
    const codes = $app.findRecordsByFilter("radio_codes", "id != ''", "-created", 2000, 0);
    for (let i = 0; i < codes.length; i++) { const s = codes[i].getString("status"); if (pins[s] !== undefined) pins[s]++; }
  } catch (err) { /* none */ }

  let frames = 0, claims = 0, keyVersion = 0;
  try { frames = $app.findRecordsByFilter("radio_frames", "id != ''", "", 2000, 0).length; } catch (err) { /* none */ }
  try { claims = $app.findRecordsByFilter("trial_claims", "id != ''", "", 20000, 0).length; } catch (err) { /* none */ }
  try { keyVersion = $app.findFirstRecordByFilter("radio_secrets", "name = 'convoy'").getInt("version"); } catch (err) { /* none */ }

  let maint = { on: false, message: "", radioPaused: false };
  try { maint = JSON.parse($app.findFirstRecordByFilter("app_settings", "key = 'maintenance'").getString("value") || "{}"); } catch (err) { /* none */ }

  return e.json(200, { ok: true, members: m, orders: o, events: byType, series: series, pins: pins, health: { frames: frames, claims: claims, keyVersion: keyVersion }, maintenance: { on: maint.on === true, message: String(maint.message || ""), radioPaused: maint.radioPaused === true } });
}, $apis.requireAuth("members"));

routerAdd("GET", "/api/haul/admin/orders", (e) => {
  if (e.auth.getString("role") !== "admin") return e.json(403, { ok: false, message: "Company admins only." });
  const list = $app.findRecordsByFilter("orders", "id != ''", "-created", 300, 0).map((r) => ({
    id: r.id,
    memberId: r.getString("memberId"),
    email: r.getString("memberEmail"),
    name: r.getString("memberName"),
    plan: r.getString("plan"),
    amount: r.getFloat("amount"),
    days: r.getInt("days"),
    status: r.getString("status"),
    source: r.getString("source"),
    note: r.getString("note"),
    created: r.getString("created"),
  }));
  return e.json(200, { ok: true, orders: list });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/admin/maintenance", (e) => {
  if (e.auth.getString("role") !== "admin") return e.json(403, { ok: false, message: "Company admins only." });
  const b = e.requestInfo().body || {};
  const value = JSON.stringify({ on: b.on === true, message: String(b.message || "").trim().slice(0, 300), radioPaused: b.radioPaused === true });
  let rec = null;
  try { rec = $app.findFirstRecordByFilter("app_settings", "key = 'maintenance'"); } catch (err) {
    rec = new Record($app.findCollectionByNameOrId("app_settings"));
    rec.set("key", "maintenance");
  }
  rec.set("value", value);
  $app.save(rec);
  return e.json(200, { ok: true });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/admin/cleanup", (e) => {
  if (e.auth.getString("role") !== "admin") return e.json(403, { ok: false, message: "Company admins only." });
  const what = String((e.requestInfo().body || {}).what || "");
  let n = 0;
  if (what === "frames") {
    const old = $app.findRecordsByFilter("radio_frames", "id != ''", "", 2000, 0);
    for (let i = 0; i < old.length; i++) { $app.delete(old[i]); n++; }
  } else if (what === "pins") {
    const old = $app.findRecordsByFilter("radio_codes", "status != 'unused'", "", 2000, 0);
    for (let i = 0; i < old.length; i++) { $app.delete(old[i]); n++; }
  } else if (what === "events") {
    const cutoff = new Date(Date.now() - 90 * 86400000).toISOString().replace("T", " ");
    const old = $app.findRecordsByFilter("site_events", "created < {:t}", "", 5000, 0, { t: cutoff });
    for (let i = 0; i < old.length; i++) { $app.delete(old[i]); n++; }
  } else {
    return e.json(400, { ok: false, message: "Choose what to tidy." });
  }
  return e.json(200, { ok: true, removed: n });
}, $apis.requireAuth("members"));

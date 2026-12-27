// Live convoy tracking: a driver shares their position, office staff follow it with a private code.
// Only the latest position is kept (no history). Handlers declare everything they use inside themselves.

routerAdd("POST", "/api/haul/trip/start", (e) => {
  const b = e.requestInfo().body || {};
  const str = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
  const num = (v, max) => { const x = Number(v); return isFinite(x) && x > 0 && x <= max ? x : 0; };
  const stamp = (ms) => new Date(ms).toISOString().replace("T", " ");

  let mine = [];
  try { mine = $app.findRecordsByFilter("trips", "memberId = {:m} && status = 'active'", "", 20, 0, { m: e.auth.id }); } catch (err) { mine = []; }
  for (let i = 0; i < mine.length; i++) { mine[i].set("status", "ended"); mine[i].set("endedAt", stamp(Date.now())); $app.save(mine[i]); }
  try {
    const old = $app.findRecordsByFilter("trips", "status = 'ended' && endedAt < {:t}", "", 100, 0, { t: stamp(Date.now() - 2 * 86400000) });
    for (let i = 0; i < old.length; i++) $app.delete(old[i]);
  } catch (err) { /* nothing old */ }

  let code = "";
  for (let i = 0; i < 12 && !code; i++) {
    const c = "TRK-" + $security.randomStringWithAlphabet(5, "ABCDEFGHJKMNPQRSTUVWXYZ23456789");
    try { $app.findFirstRecordByFilter("trips", "code = {:c}", { c: c }); } catch (err) { code = c; }
  }
  if (!code) return e.json(500, { ok: false, message: "We couldn’t start the trip. Please try again." });

  const l = b.load || {};
  const load = { width: num(l.width, 40), height: num(l.height, 40), length: num(l.length, 300), gvw: num(l.gvw, 2000000) };
  const ch = Math.round(Number(b.channel));
  const rec = new Record($app.findCollectionByNameOrId("trips"));
  rec.set("memberId", e.auth.id);
  rec.set("name", str(e.auth.getString("name"), 80) || "Driver");
  rec.set("code", code);
  rec.set("label", str(b.label, 120) || "Oversize load");
  rec.set("route", str(b.route, 160));
  rec.set("channel", ch >= 1 && ch <= 5 ? ch : 1);
  rec.set("status", "active");
  rec.set("state", "rolling");
  rec.set("startedAt", stamp(Date.now()));
  rec.set("phone", str(b.phone, 24));
  rec.set("permitConf", str(b.permitConf, 40));
  rec.set("load", load);
  rec.set("watchers", "");
  $app.save(rec);
  return e.json(200, { ok: true, id: rec.id, code: code });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/trip/ping", (e) => {
  const b = e.requestInfo().body || {};
  let r = null;
  try { r = $app.findRecordById("trips", String(b.id || "")); } catch (err) { return e.json(404, { ok: false, message: "Trip not found." }); }
  if (r.getString("memberId") !== e.auth.id) return e.json(403, { ok: false, message: "Not your trip." });
  if (r.getString("status") !== "active") return e.json(409, { ok: false, message: "This trip has ended." });
  const lat = Number(b.lat), lng = Number(b.lng);
  if (b.lat != null && b.lng != null && isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    r.set("lat", lat);
    r.set("lng", lng);
    const sp = Number(b.speed), hd = Number(b.heading), ac = Number(b.accuracy);
    r.set("speed", isFinite(sp) && sp >= 0 && sp < 250 ? Math.round(sp) : 0);
    r.set("heading", isFinite(hd) && hd >= 0 && hd <= 360 ? Math.round(hd) : 0);
    r.set("accuracy", isFinite(ac) && ac >= 0 && ac < 100000 ? Math.round(ac) : 0);
    r.set("pingAt", new Date().toISOString().replace("T", " "));
  }
  if (["rolling", "stopped", "hazard", "inspection"].indexOf(String(b.state)) >= 0) r.set("state", String(b.state));
  const ch = Math.round(Number(b.channel));
  if (ch >= 1 && ch <= 5) r.set("channel", ch);
  $app.save(r);
  return e.json(200, { ok: true });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/trip/end", (e) => {
  const b = e.requestInfo().body || {};
  let r = null;
  try { r = $app.findRecordById("trips", String(b.id || "")); } catch (err) { return e.json(404, { ok: false, message: "Trip not found." }); }
  if (r.getString("memberId") !== e.auth.id) return e.json(403, { ok: false, message: "Not your trip." });
  if (r.getString("status") === "active") {
    r.set("status", "ended");
    r.set("endedAt", new Date().toISOString().replace("T", " "));
    $app.save(r);
  }
  return e.json(200, { ok: true });
}, $apis.requireAuth("members"));

routerAdd("GET", "/api/haul/trip/mine", (e) => {
  let r = null;
  try { r = $app.findFirstRecordByFilter("trips", "memberId = {:m} && status = 'active'", { m: e.auth.id }); } catch (err) { return e.json(200, { ok: true, trip: null }); }
  const ids = String(r.getString("watchers")).split(",").filter((x) => x);
  const names = [];
  for (let i = 0; i < ids.length; i++) {
    try { names.push(String($app.findRecordById("members", ids[i]).getString("name") || "Office")); } catch (err) { /* member gone */ }
  }
  return e.json(200, { ok: true, trip: { id: r.id, code: r.getString("code"), label: r.getString("label"), route: r.getString("route"), channel: r.getInt("channel"), state: r.getString("state"), startedAt: r.getString("startedAt"), watchers: names } });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/trip/follow", (e) => {
  const code = String((e.requestInfo().body || {}).code || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!/^TRK-[A-Z0-9]{5}$/.test(code)) return e.json(400, { ok: false, message: "Enter the tracking code, like TRK-AB123." });
  let r = null;
  try { r = $app.findFirstRecordByFilter("trips", "code = {:c}", { c: code }); } catch (err) { return e.json(404, { ok: false, message: "We couldn’t find that tracking code. Check it with the driver." }); }
  if (r.getString("status") !== "active") {
    const ended = new Date(String(r.getString("endedAt")).replace(" ", "T")).getTime();
    if (isNaN(ended) || ended < Date.now() - 6 * 3600000) return e.json(410, { ok: false, message: "That trip has ended." });
  }
  const ids = String(r.getString("watchers")).split(",").filter((x) => x);
  if (ids.indexOf(e.auth.id) < 0) {
    if (ids.length >= 25) return e.json(400, { ok: false, message: "That trip already has 25 people following it." });
    ids.push(e.auth.id);
    r.set("watchers", ids.join(","));
    $app.save(r);
  }
  return e.json(200, { ok: true });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/trip/unfollow", (e) => {
  const id = String((e.requestInfo().body || {}).id || "");
  let r = null;
  try { r = $app.findRecordById("trips", id); } catch (err) { return e.json(200, { ok: true }); }
  const ids = String(r.getString("watchers")).split(",").filter((x) => x && x !== e.auth.id);
  r.set("watchers", ids.join(","));
  $app.save(r);
  return e.json(200, { ok: true });
}, $apis.requireAuth("members"));

routerAdd("GET", "/api/haul/trip/watch", (e) => {
  const admin = e.auth.getString("role") === "admin";
  const all = admin && String(e.request.url.query().get("all") || "") === "1";
  const since = new Date(Date.now() - 6 * 3600000).toISOString().replace("T", " ");
  const filter = "(status = 'active' || endedAt > {:t})" + (all ? "" : " && watchers ~ {:m}");
  let list = [];
  try { list = $app.findRecordsByFilter("trips", filter, "-startedAt", 100, 0, { t: since, m: e.auth.id }); } catch (err) { list = []; }
  const now = Date.now();
  const out = list.map((r) => {
    const ping = new Date(String(r.getString("pingAt")).replace(" ", "T")).getTime();
    return {
      id: r.id,
      code: r.getString("code"),
      name: r.getString("name"),
      label: r.getString("label"),
      route: r.getString("route"),
      channel: r.getInt("channel"),
      status: r.getString("status"),
      state: r.getString("state"),
      lat: r.getString("pingAt") ? r.getFloat("lat") : null,
      lng: r.getString("pingAt") ? r.getFloat("lng") : null,
      speed: r.getInt("speed"),
      heading: r.getInt("heading"),
      accuracy: r.getInt("accuracy"),
      ageSec: isNaN(ping) ? null : Math.max(0, Math.round((now - ping) / 1000)),
      startedAt: r.getString("startedAt"),
      endedAt: r.getString("endedAt"),
      phone: r.getString("phone"),
      permitConf: r.getString("permitConf"),
      load: r.get("load"),
      mine: r.getString("memberId") === e.auth.id,
    };
  });
  return e.json(200, { ok: true, trips: out, all: all });
}, $apis.requireAuth("members"));

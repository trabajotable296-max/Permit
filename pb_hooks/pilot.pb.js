// Pilot services: a public directory with rates, a dashboard for pilot-car companies (their listing,
// booking requests, membership tier) and admin controls. Tier time is set by an admin after payment.
// Handlers declare everything they use inside themselves.

routerAdd("GET", "/api/haul/pilot/list", (e) => {
  const tierOf = (r) => {
    const t = r.getString("tier");
    if (!t || t === "free") return "free";
    const u = new Date(String(r.getString("tierUntil")).replace(" ", "T")).getTime();
    return !isNaN(u) && u > Date.now() ? t : "free";
  };
  const rank = { fleet: 0, pro: 1, free: 2 };
  let list = [];
  try { list = $app.findRecordsByFilter("pilot_services", "listed = true && hidden = false", "name", 300, 0); } catch (err) { list = []; }
  const out = list.map((r) => ({
    id: r.id,
    name: r.getString("name"),
    contact: r.getString("contact"),
    phone: r.getString("phone"),
    area: r.getString("area"),
    services: r.getString("services").split(",").filter((x) => x),
    perMile: r.getFloat("perMile"),
    dayRate: r.getFloat("dayRate"),
    minCharge: r.getFloat("minCharge"),
    standbyHr: r.getFloat("standbyHr"),
    vehicles: r.getInt("vehicles"),
    certs: r.getString("certs"),
    bio: r.getString("bio"),
    available: r.getBool("available"),
    tier: tierOf(r),
  }));
  out.sort((a, b) => (rank[a.tier] - rank[b.tier]) || ((b.available ? 1 : 0) - (a.available ? 1 : 0)) || a.name.localeCompare(b.name));
  return e.json(200, { ok: true, pilots: out });
});

routerAdd("GET", "/api/haul/pilot/mine", (e) => {
  const tierOf = (r) => {
    const t = r.getString("tier");
    if (!t || t === "free") return "free";
    const u = new Date(String(r.getString("tierUntil")).replace(" ", "T")).getTime();
    return !isNaN(u) && u > Date.now() ? t : "free";
  };
  let r = null;
  try { r = $app.findFirstRecordByFilter("pilot_services", "memberId = {:m}", { m: e.auth.id }); } catch (err) { return e.json(200, { ok: true, listing: null, requests: [] }); }
  let reqs = [];
  try { reqs = $app.findRecordsByFilter("pilot_requests", "pilotId = {:p}", "-created", 100, 0, { p: r.id }); } catch (err) { reqs = []; }
  const d = new Date();
  const monthStart = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString().replace("T", " ");
  let locked = 0, thisMonth = 0;
  const requests = [];
  const paid = tierOf(r) !== "free";
  for (let i = 0; i < reqs.length; i++) {
    const q = reqs[i];
    if (q.getBool("locked") && !paid) { locked++; continue; }
    if (q.getString("created") >= monthStart) thisMonth++;
    requests.push({ id: q.id, created: q.getString("created"), fromName: q.getString("fromName"), fromPhone: q.getString("fromPhone"), date: q.getString("date"), route: q.getString("route"), load: q.getString("load"), message: q.getString("message"), status: q.getString("status") });
  }
  const tier = tierOf(r);
  return e.json(200, {
    ok: true,
    listing: {
      id: r.id, name: r.getString("name"), contact: r.getString("contact"), phone: r.getString("phone"), email: r.getString("email"), area: r.getString("area"),
      services: r.getString("services").split(",").filter((x) => x), perMile: r.getFloat("perMile"), dayRate: r.getFloat("dayRate"), minCharge: r.getFloat("minCharge"), standbyHr: r.getFloat("standbyHr"),
      vehicles: r.getInt("vehicles"), certs: r.getString("certs"), bio: r.getString("bio"), available: r.getBool("available"), listed: r.getBool("listed"), hidden: r.getBool("hidden"),
      tier: tier, tierUntil: tier === "free" ? "" : r.getString("tierUntil"), reqTier: r.getString("reqTier"),
    },
    requests: requests,
    lockedCount: locked,
    monthCount: thisMonth,
  });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/pilot/save", (e) => {
  const b = e.requestInfo().body || {};
  const str = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
  const money = (v, max) => { const x = Number(v); return isFinite(x) && x >= 0 && x <= max ? Math.round(x * 100) / 100 : 0; };
  const SERVICES = ["lead", "chase", "pole", "survey", "steer", "night"];
  const CAPS = { free: 2, pro: 6, fleet: 30 };
  const tierOf = (r) => {
    const t = r.getString("tier");
    if (!t || t === "free") return "free";
    const u = new Date(String(r.getString("tierUntil")).replace(" ", "T")).getTime();
    return !isNaN(u) && u > Date.now() ? t : "free";
  };
  const name = str(b.name, 80);
  if (name.length < 2) return e.json(400, { ok: false, message: "Enter your company or pilot-car name." });
  const phone = str(b.phone, 24);
  if (phone.replace(/\D/g, "").length < 10) return e.json(400, { ok: false, message: "Enter a phone number drivers can call, with area code." });
  const services = (Array.isArray(b.services) ? b.services : []).map((s) => String(s)).filter((s, i, a) => SERVICES.indexOf(s) >= 0 && a.indexOf(s) === i);
  if (!services.length) return e.json(400, { ok: false, message: "Tick at least one service you offer." });
  const vehicles = Math.max(1, Math.min(99, Math.round(Number(b.vehicles) || 1)));

  let r = null, fresh = false;
  try { r = $app.findFirstRecordByFilter("pilot_services", "memberId = {:m}", { m: e.auth.id }); } catch (err) { fresh = true; }
  if (fresh) { r = new Record($app.findCollectionByNameOrId("pilot_services")); r.set("memberId", e.auth.id); r.set("tier", "free"); r.set("hidden", false); }
  const tier = fresh ? "free" : tierOf(r);
  if (vehicles > CAPS[tier]) return e.json(400, { ok: false, message: "Your membership covers up to " + CAPS[tier] + " vehicles. Upgrade to list more." });

  r.set("name", name);
  r.set("contact", str(b.contact, 80));
  r.set("phone", phone);
  r.set("email", str(b.email, 120));
  r.set("area", str(b.area, 200));
  r.set("services", services.join(","));
  r.set("perMile", money(b.perMile, 50));
  r.set("dayRate", money(b.dayRate, 5000));
  r.set("minCharge", money(b.minCharge, 5000));
  r.set("standbyHr", money(b.standbyHr, 500));
  r.set("vehicles", vehicles);
  r.set("certs", str(b.certs, 160));
  r.set("bio", str(b.bio, 500));
  r.set("available", b.available !== false);
  r.set("listed", b.listed !== false);
  $app.save(r);
  return e.json(200, { ok: true, id: r.id });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/pilot/remove", (e) => {
  let r = null;
  try { r = $app.findFirstRecordByFilter("pilot_services", "memberId = {:m}", { m: e.auth.id }); } catch (err) { return e.json(200, { ok: true }); }
  try {
    const reqs = $app.findRecordsByFilter("pilot_requests", "pilotId = {:p}", "", 500, 0, { p: r.id });
    for (let i = 0; i < reqs.length; i++) $app.delete(reqs[i]);
  } catch (err) { /* none */ }
  $app.delete(r);
  return e.json(200, { ok: true });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/pilot/tier-request", (e) => {
  const tier = String((e.requestInfo().body || {}).tier || "");
  if (["pro", "fleet", ""].indexOf(tier) < 0) return e.json(400, { ok: false, message: "Choose Pro or Fleet." });
  let r = null;
  try { r = $app.findFirstRecordByFilter("pilot_services", "memberId = {:m}", { m: e.auth.id }); } catch (err) { return e.json(400, { ok: false, message: "Create your listing first." }); }
  r.set("reqTier", tier);
  r.set("reqAt", tier ? new Date().toISOString().replace("T", " ") : "");
  $app.save(r);
  return e.json(200, { ok: true });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/pilot/request", (e) => {
  const b = e.requestInfo().body || {};
  const str = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
  const tierOf = (r) => {
    const t = r.getString("tier");
    if (!t || t === "free") return "free";
    const u = new Date(String(r.getString("tierUntil")).replace(" ", "T")).getTime();
    return !isNaN(u) && u > Date.now() ? t : "free";
  };
  let p = null;
  try { p = $app.findRecordById("pilot_services", String(b.pilotId || "")); } catch (err) { return e.json(404, { ok: false, message: "That pilot service isn’t listed any more." }); }
  if (!p.getBool("listed") || p.getBool("hidden")) return e.json(404, { ok: false, message: "That pilot service isn’t listed any more." });
  if (p.getString("memberId") === e.auth.id) return e.json(400, { ok: false, message: "That’s your own listing." });
  const date = str(b.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return e.json(400, { ok: false, message: "Choose the day you need a pilot." });
  const route = str(b.route, 160);
  if (route.length < 3) return e.json(400, { ok: false, message: "Say where the load is going (for example Pecos to Midland)." });
  const phone = str(b.phone, 24);
  if (phone.replace(/\D/g, "").length < 10) return e.json(400, { ok: false, message: "Enter a phone number the pilot can call you on." });

  const dayAgo = new Date(Date.now() - 86400000).toISOString().replace("T", " ");
  let recent = [];
  try { recent = $app.findRecordsByFilter("pilot_requests", "fromId = {:f} && created > {:t}", "", 20, 0, { f: e.auth.id, t: dayAgo }); } catch (err) { recent = []; }
  if (recent.length >= 5) return e.json(429, { ok: false, message: "You’ve sent 5 requests today. Try again tomorrow, or call the pilots directly." });
  for (let i = 0; i < recent.length; i++) if (recent[i].getString("pilotId") === p.id) return e.json(400, { ok: false, message: "You already asked this pilot service today." });

  const d = new Date();
  const monthStart = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString().replace("T", " ");
  let used = 0;
  try { used = $app.findRecordsByFilter("pilot_requests", "pilotId = {:p} && locked = false && created >= {:t}", "", 100, 0, { p: p.id, t: monthStart }).length; } catch (err) { used = 0; }
  const locked = tierOf(p) === "free" && used >= 3;

  const q = new Record($app.findCollectionByNameOrId("pilot_requests"));
  q.set("pilotId", p.id);
  q.set("fromId", e.auth.id);
  q.set("fromName", str(e.auth.getString("name"), 80) || "Driver");
  q.set("fromPhone", phone);
  q.set("date", date);
  q.set("route", route);
  q.set("load", str(b.load, 200));
  q.set("message", str(b.message, 600));
  q.set("status", "new");
  q.set("locked", locked);
  $app.save(q);

  // The request is saved above; the email is a courtesy and must never fail the driver's request.
  // A request beyond the free allowance only says that one is waiting, with no details.
  try {
    const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    let addr = p.getString("email");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) {
      try { addr = $app.findRecordById("members", p.getString("memberId")).getString("email"); } catch (err2) { addr = ""; }
    }
    if (addr) {
      const settings = $app.settings();
      const fromName = str(e.auth.getString("name"), 80) || "A driver";
      let subject, html;
      if (locked) {
        subject = "Texas Haulmaster: a driver is waiting to book " + p.getString("name");
        html = "<p>A driver has asked for your pilot service, but this month’s 3 free requests are used up.</p>" +
          "<p>Upgrade to Pro or Fleet in the Pilot services section (Manage listing) to open this request and every new one.</p>";
      } else {
        subject = "Texas Haulmaster: new booking request from " + fromName;
        html = "<p><strong>" + esc(fromName) + "</strong> wants to book <strong>" + esc(p.getString("name")) + "</strong>.</p>" +
          "<table cellpadding=\"4\">" +
          "<tr><td><strong>Day</strong></td><td>" + esc(date) + "</td></tr>" +
          "<tr><td><strong>Route</strong></td><td>" + esc(route) + "</td></tr>" +
          (str(b.load, 200) ? "<tr><td><strong>Load</strong></td><td>" + esc(str(b.load, 200)) + "</td></tr>" : "") +
          "<tr><td><strong>Call</strong></td><td>" + esc(phone) + "</td></tr>" +
          (str(b.message, 600) ? "<tr><td><strong>Note</strong></td><td>" + esc(str(b.message, 600)) + "</td></tr>" : "") +
          "</table>" +
          "<p>Open Pilot services, Manage listing, to accept or decline. You can also just call the driver.</p>";
      }
      $app.newMailClient().send(new MailerMessage({
        from: { address: settings.meta.senderAddress, name: settings.meta.senderName },
        to: [{ address: addr }],
        subject: subject,
        html: html,
      }));
    }
  } catch (err) {
    $app.logger().error("pilot request mail not sent", "error", String(err));
  }
  return e.json(200, { ok: true });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/pilot/respond", (e) => {
  const b = e.requestInfo().body || {};
  const status = String(b.status || "");
  if (["accepted", "declined", "new"].indexOf(status) < 0) return e.json(400, { ok: false });
  let q = null, p = null;
  try { q = $app.findRecordById("pilot_requests", String(b.id || "")); p = $app.findRecordById("pilot_services", q.getString("pilotId")); } catch (err) { return e.json(404, { ok: false, message: "Request not found." }); }
  if (p.getString("memberId") !== e.auth.id) return e.json(403, { ok: false, message: "Not your request." });
  const t = p.getString("tier");
  const until = new Date(String(p.getString("tierUntil")).replace(" ", "T")).getTime();
  const paid = t && t !== "free" && !isNaN(until) && until > Date.now();
  if (q.getBool("locked") && !paid) return e.json(402, { ok: false, message: "Upgrade your membership to open this request." });
  q.set("status", status);
  $app.save(q);
  return e.json(200, { ok: true });
}, $apis.requireAuth("members"));

routerAdd("GET", "/api/haul/pilot/sent", (e) => {
  let list = [];
  try { list = $app.findRecordsByFilter("pilot_requests", "fromId = {:f}", "-created", 30, 0, { f: e.auth.id }); } catch (err) { list = []; }
  const out = list.map((q) => {
    let name = "Pilot service", phone = "";
    try { const p = $app.findRecordById("pilot_services", q.getString("pilotId")); name = p.getString("name"); phone = p.getString("phone"); } catch (err) { /* listing removed */ }
    return { id: q.id, created: q.getString("created"), date: q.getString("date"), route: q.getString("route"), status: q.getString("status"), pilot: name, phone: phone };
  });
  return e.json(200, { ok: true, requests: out });
}, $apis.requireAuth("members"));

routerAdd("GET", "/api/haul/pilot/admin", (e) => {
  if (e.auth.getString("role") !== "admin") return e.json(403, { ok: false, message: "Company admins only." });
  const tierOf = (r) => {
    const t = r.getString("tier");
    if (!t || t === "free") return "free";
    const u = new Date(String(r.getString("tierUntil")).replace(" ", "T")).getTime();
    return !isNaN(u) && u > Date.now() ? t : "free";
  };
  let list = [];
  try { list = $app.findRecordsByFilter("pilot_services", "id != ''", "-created", 500, 0); } catch (err) { list = []; }
  let reqCount = 0;
  try { reqCount = $app.findRecordsByFilter("pilot_requests", "id != ''", "", 5000, 0).length; } catch (err) { reqCount = 0; }
  const out = list.map((r) => {
    let owner = "";
    try { owner = $app.findRecordById("members", r.getString("memberId")).getString("email"); } catch (err) { owner = ""; }
    return { id: r.id, name: r.getString("name"), owner: owner, phone: r.getString("phone"), area: r.getString("area"), vehicles: r.getInt("vehicles"), listed: r.getBool("listed"), hidden: r.getBool("hidden"), tier: tierOf(r), tierUntil: r.getString("tierUntil"), reqTier: r.getString("reqTier"), reqAt: r.getString("reqAt") };
  });
  out.sort((a, b) => (b.reqTier ? 1 : 0) - (a.reqTier ? 1 : 0));
  return e.json(200, { ok: true, pilots: out, requests: reqCount });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/pilot/admin/tier", (e) => {
  if (e.auth.getString("role") !== "admin") return e.json(403, { ok: false, message: "Company admins only." });
  const b = e.requestInfo().body || {};
  let r = null;
  try { r = $app.findRecordById("pilot_services", String(b.id || "")); } catch (err) { return e.json(404, { ok: false, message: "Listing not found." }); }
  if (b.hide === true || b.hide === false) {
    r.set("hidden", b.hide === true);
    $app.save(r);
    return e.json(200, { ok: true });
  }
  if (b.dismiss === true) {
    r.set("reqTier", "");
    r.set("reqAt", "");
    $app.save(r);
    return e.json(200, { ok: true });
  }
  const tier = String(b.tier || "");
  const days = Math.round(Number(b.days));
  if (["free", "pro", "fleet"].indexOf(tier) < 0 || isNaN(days) || days < 0 || days > 400) return e.json(400, { ok: false, message: "Choose a tier and a length." });
  if (tier === "free" || days === 0) {
    r.set("tier", "free");
    r.set("tierUntil", "");
  } else {
    const cur = new Date(String(r.getString("tierUntil")).replace(" ", "T")).getTime();
    const same = r.getString("tier") === tier;
    const start = same && !isNaN(cur) && cur > Date.now() ? cur : Date.now();
    r.set("tier", tier);
    r.set("tierUntil", new Date(start + days * 86400000).toISOString().replace("T", " "));
  }
  r.set("reqTier", "");
  r.set("reqAt", "");
  $app.save(r);
  return e.json(200, { ok: true });
}, $apis.requireAuth("members"));

// Deleting an account removes its pilot listing and the requests sent to it.
onRecordAfterDeleteSuccess((e) => {
  try {
    const list = $app.findRecordsByFilter("pilot_services", "memberId = {:m}", "", 5, 0, { m: e.record.id });
    for (let i = 0; i < list.length; i++) {
      const reqs = $app.findRecordsByFilter("pilot_requests", "pilotId = {:p}", "", 500, 0, { p: list[i].id });
      for (let j = 0; j < reqs.length; j++) $app.delete(reqs[j]);
      $app.delete(list[i]);
    }
  } catch (err) { /* nothing saved */ }
  try {
    const trips = $app.findRecordsByFilter("trips", "memberId = {:m}", "", 50, 0, { m: e.record.id });
    for (let i = 0; i < trips.length; i++) $app.delete(trips[i]);
  } catch (err) { /* none */ }
  e.next();
}, "members");

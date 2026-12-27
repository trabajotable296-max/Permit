// Plans: every member gets a 3-day free trial from sign-up; a company admin extends paid time.
// Each payment request / activation is also written to `orders` for the admin dashboard.
// Handlers declare everything they use inside themselves.

routerAdd("GET", "/api/haul/plan/members", (e) => {
  if (e.auth.getString("role") !== "admin") return e.json(403, { ok: false, message: "Company admins only." });
  const list = $app.findRecordsByFilter("members", "id != ''", "-created", 500, 0).map((r) => ({
    id: r.id,
    name: r.getString("name"),
    email: r.getString("email"),
    role: r.getString("role"),
    created: r.getString("created"),
    planUntil: r.getString("planUntil"),
    phone: r.getString("phone"),
    noTrial: r.getBool("noTrial"),
    radio: r.getBool("radio"),
    paidPlan: r.getString("paidPlan"),
    paidAt: r.getString("paidAt"),
  }));
  return e.json(200, { ok: true, members: list });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/plan/set", (e) => {
  if (e.auth.getString("role") !== "admin") return e.json(403, { ok: false, message: "Company admins only." });
  const PLANS = { monthly: 29, annual: 249, fleet: 99 };
  const body = e.requestInfo().body || {};
  let m = null;
  try { m = $app.findRecordById("members", String(body.id || "")); } catch (err) { return e.json(404, { ok: false, message: "Member not found." }); }
  const pending = () => {
    try { return $app.findRecordsByFilter("orders", "memberId = {:m} && status = 'requested'", "-created", 20, 0, { m: m.id }); } catch (err) { return []; }
  };
  if (body.dismiss === true) {
    m.set("paidPlan", "");
    m.set("paidAt", "");
    $app.save(m);
    const open = pending();
    for (let i = 0; i < open.length; i++) { open[i].set("status", "dismissed"); $app.save(open[i]); }
    return e.json(200, { ok: true });
  }
  const days = Math.round(Number(body.days));
  if (isNaN(days) || days < 0 || days > 400) return e.json(400, { ok: false, message: "Choose a plan length." });
  if (days === 0) {
    m.set("planUntil", "");
  } else {
    const cur = new Date(String(m.getString("planUntil") || "").replace(" ", "T")).getTime();
    const start = !isNaN(cur) && cur > Date.now() ? cur : Date.now();
    m.set("planUntil", new Date(start + days * 86400000).toISOString().replace("T", " "));
  }
  m.set("paidPlan", "");
  m.set("paidAt", "");
  $app.save(m);
  if (days > 0) {
    const open = pending();
    const asked = String(body.plan || "");
    if (open.length > 0) {
      for (let i = 0; i < open.length; i++) {
        const p = open[i].getString("plan");
        open[i].set("status", "activated");
        open[i].set("days", days);
        open[i].set("amount", PLANS[p] || 0);
        $app.save(open[i]);
      }
    } else {
      const o = new Record($app.findCollectionByNameOrId("orders"));
      o.set("memberId", m.id);
      o.set("memberEmail", m.getString("email"));
      o.set("memberName", m.getString("name"));
      o.set("plan", PLANS[asked] ? asked : "time added");
      o.set("amount", PLANS[asked] || 0);
      o.set("days", days);
      o.set("status", "activated");
      o.set("source", "admin");
      o.set("note", PLANS[asked] ? "Payment recorded by admin" : "Time added by admin, no payment");
      $app.save(o);
    }
  }
  return e.json(200, { ok: true, planUntil: m.getString("planUntil") });
}, $apis.requireAuth("members"));

// A driver says they have paid: the company admin sees it in the dashboard and adds the time.
routerAdd("POST", "/api/haul/plan/paid", (e) => {
  const PLANS = { monthly: 29, annual: 249, fleet: 99 };
  const body = e.requestInfo().body || {};
  const plan = String(body.plan || "");
  if (!PLANS[plan]) return e.json(400, { ok: false, message: "Choose the plan you paid for." });
  const m = $app.findRecordById("members", e.auth.id);
  let alreadyTold = false;
  try {
    const recent = $app.findRecordsByFilter("orders", "memberId = {:m} && status = 'requested' && plan = {:p}", "-created", 1, 0, { m: m.id, p: plan });
    if (recent.length > 0) {
      const t = new Date(String(recent[0].getString("created")).replace(" ", "T")).getTime();
      alreadyTold = !isNaN(t) && Date.now() - t < 600000;
    }
  } catch (err) { /* nothing open */ }
  m.set("paidPlan", plan);
  m.set("paidAt", new Date().toISOString().replace("T", " "));
  $app.save(m);
  try {
    const open = $app.findRecordsByFilter("orders", "memberId = {:m} && status = 'requested'", "-created", 20, 0, { m: m.id });
    for (let i = 0; i < open.length; i++) { open[i].set("status", "dismissed"); open[i].set("note", "Replaced by a newer request"); $app.save(open[i]); }
  } catch (err) { /* none open */ }
  const o = new Record($app.findCollectionByNameOrId("orders"));
  o.set("memberId", m.id);
  o.set("memberEmail", m.getString("email"));
  o.set("memberName", m.getString("name"));
  o.set("plan", plan);
  o.set("amount", PLANS[plan]);
  o.set("status", "requested");
  o.set("source", "driver");
  $app.save(o);
  // The request is saved above; the alert is a courtesy and must never fail the driver's request.
  // One message to every company admin, only once per ten minutes for the same driver and plan.
  if (!alreadyTold) {
    try {
      const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
      const NAMES = { monthly: "Driver (monthly)", annual: "Driver (annual)", fleet: "Fleet (monthly)" };
      const admins = $app.findRecordsByFilter("members", "role = 'admin'", "", 20, 0);
      const to = [];
      for (let i = 0; i < admins.length; i++) {
        const addr = admins[i].getString("email");
        if (addr) to.push({ address: addr });
      }
      if (to.length > 0) {
        const settings = $app.settings();
        const who = m.getString("name") || m.getString("email");
        $app.newMailClient().send(new MailerMessage({
          from: { address: settings.meta.senderAddress, name: settings.meta.senderName },
          to: to,
          subject: "Texas Haulmaster: " + who + " says they have paid",
          html: "<p><strong>" + esc(who) + "</strong> (" + esc(m.getString("email")) + ") says they paid for <strong>" + esc(NAMES[plan]) + "</strong> — $" + PLANS[plan] + ".</p>" +
            "<p>Check Stripe, then open the Admin dashboard, Orders &amp; payments, and press Activate. Not paid yet? Press Not paid.</p>",
          headers: { "Reply-To": m.getString("email") },
        }));
      }
    } catch (err) {
      $app.logger().error("payment alert not sent", "error", String(err));
    }
  }
  return e.json(200, { ok: true });
}, $apis.requireAuth("members"));

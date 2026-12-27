// Live convoy radio: hands the convoy's shared scrambling key to unlocked members only,
// lets a company admin change it, and keeps the relay of short voice frames tidy.
// Everything each handler needs is declared inside it (handlers cannot see this file's top level).

routerAdd("GET", "/api/haul/radio/key", (e) => {
  const isAdmin = e.auth.getString("role") === "admin";
  if (!isAdmin && !e.auth.getBool("radio")) return e.json(403, { ok: false, message: "Unlock your radio with a one-time PIN first." });
  try {
    const ms = JSON.parse($app.findFirstRecordByFilter("app_settings", "key = 'maintenance'").getString("value") || "{}");
    if (ms.on === true && ms.radioPaused === true && !isAdmin) return e.json(503, { ok: false, message: "The radio is paused for maintenance. Please try again soon." });
  } catch (err) { /* no maintenance set */ }
  const day = 86400000;
  const at = (v) => { const t = new Date(String(v || "").replace(" ", "T")).getTime(); return isNaN(t) ? 0 : t; };
  const paid = at(e.auth.getString("planUntil")) > Date.now();
  const trial = !e.auth.getBool("noTrial") && at(e.auth.getString("created")) + 3 * day > Date.now();
  if (!isAdmin && !paid && !trial) return e.json(402, { ok: false, message: "Your free trial has ended. Subscribe to keep using the convoy radio." });
  let rec = null;
  try {
    rec = $app.findFirstRecordByFilter("radio_secrets", "name = 'convoy'");
  } catch (err) {
    rec = new Record($app.findCollectionByNameOrId("radio_secrets"));
    rec.set("name", "convoy");
    rec.set("value", $security.randomString(48));
    rec.set("version", 1);
    $app.save(rec);
  }
  return e.json(200, { ok: true, key: rec.getString("value"), version: rec.getInt("version") });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/radio/key/rotate", (e) => {
  if (e.auth.getString("role") !== "admin") return e.json(403, { ok: false, message: "Company admins only." });
  let rec = null;
  try {
    rec = $app.findFirstRecordByFilter("radio_secrets", "name = 'convoy'");
  } catch (err) {
    rec = new Record($app.findCollectionByNameOrId("radio_secrets"));
    rec.set("name", "convoy");
    rec.set("version", 0);
  }
  rec.set("value", $security.randomString(48));
  rec.set("version", rec.getInt("version") + 1);
  $app.save(rec);
  return e.json(200, { ok: true, version: rec.getInt("version") });
}, $apis.requireAuth("members"));

onRecordCreateRequest((e) => {
  const who = e.auth;
  if (who && who.getString("role") !== "admin") {
    try {
      const ms = JSON.parse($app.findFirstRecordByFilter("app_settings", "key = 'maintenance'").getString("value") || "{}");
      if (ms.on === true && ms.radioPaused === true) throw new ForbiddenError("The radio is paused for maintenance.");
    } catch (err) { if (err instanceof ForbiddenError) throw err; }
    const at = (v) => { const t = new Date(String(v || "").replace(" ", "T")).getTime(); return isNaN(t) ? 0 : t; };
    const ok = at(who.getString("planUntil")) > Date.now() || (!who.getBool("noTrial") && at(who.getString("created")) + 3 * 86400000 > Date.now());
    if (!ok) throw new ForbiddenError("Your free trial has ended.");
  }
  const kind = e.record.getString("kind");
  const ch = e.record.getInt("ch");
  const blob = e.record.getString("blob");
  if (["a", "p", "e"].indexOf(kind) < 0 || ch < 1 || ch > 5 || blob.length > 12000 || blob.length < 1) {
    throw new BadRequestError("That radio frame isn’t valid.");
  }
  e.record.set("name", e.record.getString("name").slice(0, 60));
  e.next();
  // Voice is only relayed, never kept: clear anything older than a few seconds.
  try {
    const cutoff = new Date(Date.now() - 20000).toISOString().replace("T", " ");
    const old = $app.findRecordsByFilter("radio_frames", "created < {:t}", "", 300, 0, { t: cutoff });
    for (let i = 0; i < old.length; i++) $app.delete(old[i]);
  } catch (err) {
    $app.logger().error("radio cleanup", "error", String(err));
  }
}, "radio_frames");

// Convoy radio access: a company admin issues one-time PINs, a signed-in driver redeems one.
// Everything each handler needs is declared inside it (handlers cannot see this file's top level).

routerAdd("POST", "/api/haul/radio/redeem", (e) => {
  const body = e.requestInfo().body || {};
  let code = String(body.code || "").trim().toUpperCase().replace(/\s+/g, "");
  if (/^\d{6}$/.test(code)) code = "TXH-" + code;
  if (!/^TXH-\d{6}$/.test(code)) {
    return e.json(400, { ok: false, message: "Enter the 6-digit PIN your company admin gave you." });
  }

  const member = $app.findRecordById("members", e.auth.id);
  if (member.getBool("radio")) {
    return e.json(200, { ok: true, message: "Your radio is already unlocked." });
  }

  let rec = null;
  try {
    rec = $app.findFirstRecordByFilter("radio_codes", "code = {:c}", { c: code });
  } catch (err) {
    return e.json(404, { ok: false, message: "That PIN wasn’t found. Check the digits or ask your company admin." });
  }
  const status = rec.getString("status");
  if (status === "used") return e.json(409, { ok: false, message: "That PIN has already been used. Ask your company admin for a new one." });
  if (status === "revoked") return e.json(409, { ok: false, message: "That PIN was cancelled. Ask your company admin for a new one." });

  rec.set("status", "used");
  rec.set("usedBy", member.getString("name") || member.getString("email"));
  rec.set("usedAt", new Date().toISOString());
  $app.save(rec);

  member.set("radio", true);
  $app.save(member);
  return e.json(200, { ok: true, message: "PIN accepted. Your radio is unlocked." });
}, $apis.requireAuth("members"));

routerAdd("GET", "/api/haul/radio/admin", (e) => {
  if (e.auth.getString("role") !== "admin") return e.json(403, { ok: false, message: "Company admins only." });
  const codes = $app.findRecordsByFilter("radio_codes", "id != ''", "-created", 100, 0).map((r) => ({
    code: r.getString("code"),
    note: r.getString("note"),
    status: r.getString("status"),
    usedBy: r.getString("usedBy"),
    created: r.getString("created"),
  }));
  const drivers = $app.findRecordsByFilter("members", "radio = true", "name", 100, 0).map((r) => ({
    id: r.id,
    name: r.getString("name"),
    email: r.getString("email"),
  }));
  return e.json(200, { ok: true, codes: codes, drivers: drivers });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/radio/codes", (e) => {
  if (e.auth.getString("role") !== "admin") return e.json(403, { ok: false, message: "Company admins only." });
  const body = e.requestInfo().body || {};
  const note = String(body.note || "").trim().slice(0, 120);
  let code = "";
  for (let i = 0; i < 20; i++) {
    code = "TXH-" + $security.randomStringWithAlphabet(6, "0123456789");
    let clash = true;
    try { $app.findFirstRecordByFilter("radio_codes", "code = {:c}", { c: code }); } catch (err) { clash = false; }
    if (!clash) break;
  }
  const rec = new Record($app.findCollectionByNameOrId("radio_codes"));
  rec.set("code", code);
  rec.set("note", note || "Team member");
  rec.set("status", "unused");
  rec.set("createdBy", e.auth.getString("name") || e.auth.getString("email"));
  $app.save(rec);
  return e.json(200, { ok: true, code: code });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/radio/codes/revoke", (e) => {
  if (e.auth.getString("role") !== "admin") return e.json(403, { ok: false, message: "Company admins only." });
  const code = String((e.requestInfo().body || {}).code || "").trim().toUpperCase();
  let rec = null;
  try { rec = $app.findFirstRecordByFilter("radio_codes", "code = {:c}", { c: code }); } catch (err) {
    return e.json(404, { ok: false, message: "PIN not found." });
  }
  if (rec.getString("status") !== "unused") return e.json(409, { ok: false, message: "Only unused PINs can be cancelled." });
  rec.set("status", "revoked");
  $app.save(rec);
  return e.json(200, { ok: true });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/radio/drivers/remove", (e) => {
  if (e.auth.getString("role") !== "admin") return e.json(403, { ok: false, message: "Company admins only." });
  const id = String((e.requestInfo().body || {}).id || "");
  let m = null;
  try { m = $app.findRecordById("members", id); } catch (err) { return e.json(404, { ok: false, message: "Driver not found." }); }
  m.set("radio", false);
  $app.save(m);
  // Change the convoy's scrambling key so a removed driver can no longer unscramble the channel.
  try {
    const k = $app.findFirstRecordByFilter("radio_secrets", "name = 'convoy'");
    k.set("value", $security.randomString(48));
    k.set("version", k.getInt("version") + 1);
    $app.save(k);
  } catch (err) { /* no key issued yet */ }
  return e.json(200, { ok: true });
}, $apis.requireAuth("members"));

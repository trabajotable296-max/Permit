// Permit pack: after buying on TxPROS a driver saves the permit details (confirmation number,
// dates, load, operator) on their account and gets a private link + QR code to show an officer.
// The link works without signing in. The record is driver-entered and is NOT verified with TxDMV.
// Handlers declare everything they use inside themselves.

routerAdd("POST", "/api/haul/permit/save", (e) => {
  const b = e.requestInfo().body || {};
  const str = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
  const num = (v, max) => { const x = Number(v); return isFinite(x) && x > 0 && x <= max ? x : 0; };
  const confirmation = str(b.confirmation, 40);
  if (!/^[A-Za-z0-9][A-Za-z0-9 \-_\/]{3,39}$/.test(confirmation)) {
    return e.json(400, { ok: false, message: "Enter the confirmation number from TxPROS (4 to 40 letters or numbers)." });
  }
  const permitNo = str(b.permitNo, 40);
  if (permitNo && !/^[A-Za-z0-9][A-Za-z0-9 \-_\/]{2,39}$/.test(permitNo)) {
    return e.json(400, { ok: false, message: "The permit number can only use letters, numbers and dashes." });
  }
  const validFrom = str(b.validFrom, 10);
  const validTo = str(b.validTo, 10);
  const dateOk = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(new Date(d + "T00:00:00Z").getTime());
  if (!dateOk(validFrom) || !dateOk(validTo)) return e.json(400, { ok: false, message: "Choose the dates the permit is valid from and to." });
  const span = (new Date(validTo + "T00:00:00Z").getTime() - new Date(validFrom + "T00:00:00Z").getTime()) / 86400000;
  if (span < 0 || span > 400) return e.json(400, { ok: false, message: "The valid-through date must be on or after the start date." });

  const l = b.load || {};
  const load = { width: num(l.width, 40), height: num(l.height, 40), length: num(l.length, 300), gvw: num(l.gvw, 2000000) };
  if (!load.width || !load.height || !load.length || !load.gvw) return e.json(400, { ok: false, message: "Fill in the load size and weight first (step 1 of the wizard)." });
  const o = b.operator || {};
  const operator = { name: str(o.name, 80), company: str(o.company, 100), usdot: str(o.usdot, 12), plate: str(o.plate, 12), plateState: str(o.plateState, 4), insurance: str(o.insurance, 40), phone: str(o.phone, 24) };
  if (!operator.name || !operator.usdot || !operator.plate) return e.json(400, { ok: false, message: "Fill in the owner-operator details first (step 2 of the wizard)." });
  const es = b.escorts || {};
  const escorts = { count: Math.max(0, Math.min(4, Math.round(Number(es.count) || 0))), lead: !!es.lead, rear: !!es.rear, highPole: !!es.highPole };

  let have = [];
  try { have = $app.findRecordsByFilter("permits", "memberId = {:m}", "-created", 60, 0, { m: e.auth.id }); } catch (err) { have = []; }
  if (have.length >= 40) return e.json(400, { ok: false, message: "You have 40 saved permits. Remove an old one first." });

  const token = $security.randomStringWithAlphabet(20, "abcdefghjkmnpqrstuvwxyz23456789");
  const rec = new Record($app.findCollectionByNameOrId("permits"));
  rec.set("memberId", e.auth.id);
  rec.set("token", token);
  rec.set("confirmation", confirmation);
  rec.set("permitNo", permitNo);
  rec.set("validFrom", validFrom);
  rec.set("validTo", validTo);
  rec.set("data", { load, operator, escorts, permitClass: str(b.permitClass, 60), route: str(b.route, 160), miles: num(b.miles, 5000) });
  $app.save(rec);
  return e.json(200, { ok: true, id: rec.id, token });
}, $apis.requireAuth("members"));

routerAdd("GET", "/api/haul/permit/mine", (e) => {
  let list = [];
  try { list = $app.findRecordsByFilter("permits", "memberId = {:m}", "-created", 60, 0, { m: e.auth.id }); } catch (err) { list = []; }
  return e.json(200, {
    ok: true,
    permits: list.map((r) => ({
      id: r.id, token: r.getString("token"), confirmation: r.getString("confirmation"), permitNo: r.getString("permitNo"),
      validFrom: r.getString("validFrom"), validTo: r.getString("validTo"), created: r.getString("created"),
      data: r.get("data"),
    })),
  });
}, $apis.requireAuth("members"));

routerAdd("POST", "/api/haul/permit/remove", (e) => {
  const b = e.requestInfo().body || {};
  let rec = null;
  try { rec = $app.findRecordById("permits", String(b.id || "")); } catch (err) { return e.json(404, { ok: false, message: "That permit was not found." }); }
  if (rec.getString("memberId") !== e.auth.id) return e.json(404, { ok: false, message: "That permit was not found." });
  $app.delete(rec);
  return e.json(200, { ok: true });
}, $apis.requireAuth("members"));

// Public: whoever holds the private link (an officer, a dispatcher) can read this one record.
routerAdd("GET", "/api/haul/permit/view/{token}", (e) => {
  const token = String(e.request.pathValue("token") || "");
  if (!/^[a-z0-9]{20}$/.test(token)) return e.json(404, { ok: false, message: "Permit link not found." });
  let rec = null;
  try { rec = $app.findFirstRecordByFilter("permits", "token = {:t}", { t: token }); } catch (err) { return e.json(404, { ok: false, message: "Permit link not found. The driver may have removed it." }); }
  return e.json(200, {
    ok: true,
    permit: {
      confirmation: rec.getString("confirmation"), permitNo: rec.getString("permitNo"),
      validFrom: rec.getString("validFrom"), validTo: rec.getString("validTo"), saved: rec.getString("created"),
      data: rec.get("data"),
    },
  });
});

// Deleting an account also removes its permit links.
onRecordAfterDeleteSuccess((e) => {
  try {
    const list = $app.findRecordsByFilter("permits", "memberId = {:m}", "", 100, 0, { m: e.record.id });
    for (let i = 0; i < list.length; i++) $app.delete(list[i]);
  } catch (err) { /* nothing saved */ }
  e.next();
}, "members");

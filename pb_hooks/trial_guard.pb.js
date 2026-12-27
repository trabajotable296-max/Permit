// Fair trials: one free trial per person.
// On sign-up we (1) require a phone number, (2) refuse a phone number or an email "variation"
// (Gmail dots / +tags, iCloud +tags, me.com / mac.com) that has already had an account, and
// (3) give no free trial once 3 trial accounts have been opened from the same network in 30 days.
// Claims live in the private `trial_claims` store, so deleting an account does not free them up.
// Everything the handler uses is declared inside it.

onRecordCreateRequest((e) => {
  if (e.hasSuperuserAuth()) return e.next(); // accounts the owner sets up by hand

  const fail = (field, code, msg) => {
    const errs = {};
    errs[field] = new ValidationError(code, msg);
    throw new BadRequestError(msg, errs);
  };

  const body = e.requestInfo().body || {};

  // ---- phone ----
  let digits = String(body.phone || "").replace(/\D/g, "");
  if (digits.length === 11 && digits[0] === "1") digits = digits.slice(1);
  if (digits.length < 10 || digits.length > 15 || /^(\d)\1+$/.test(digits) || digits === "1234567890") {
    fail("phone", "phone_invalid", "Enter a real mobile number with area code, for example 432 555 0123.");
  }

  // ---- email, reduced to the one real mailbox behind any alias ----
  const raw = String(e.record.getString("email") || "").toLowerCase().trim();
  const at = raw.lastIndexOf("@");
  let local = at > 0 ? raw.slice(0, at).split("+")[0] : raw;
  let domain = at > 0 ? raw.slice(at + 1) : "";
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "me.com" || domain === "mac.com") domain = "icloud.com";
  if (domain === "gmail.com") local = local.replace(/\./g, "");
  const emailKey = "email:" + local + "@" + domain;
  const phoneKey = "phone:" + digits;

  const taken = (key) => {
    try { $app.findFirstRecordByFilter("trial_claims", "key = {:k}", { k: key }); return true; } catch (err) { return false; }
  };
  if (taken(emailKey)) fail("email", "email_alias", "This email, or a version of it, already has a Haulmaster account. Please sign in instead.");
  if (taken(phoneKey)) fail("phone", "phone_used", "This phone number already has a Haulmaster account. Please sign in instead.");

  // ---- network (never the platform's own address: only public addresses count) ----
  const isPublic = (ip) => {
    if (!ip) return false;
    if (ip.indexOf(":") >= 0) return !/^(::1?$|fe80|fc|fd)/i.test(ip);
    const p = ip.split(".").map(Number);
    if (p.length !== 4 || p.some((n) => isNaN(n) || n < 0 || n > 255)) return false;
    return !(p[0] === 10 || p[0] === 127 || p[0] === 0 || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 169 && p[1] === 254) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127));
  };
  const heads = e.requestInfo().headers || {};
  const hdr = (n) => String(heads[n.toLowerCase().replace(/-/g, "_")] || "");
  const seen = (hdr("X-Forwarded-For") + "," + hdr("X-Real-IP")).split(",").map((s) => s.trim()).filter(Boolean);
  let ip = "";
  for (let i = seen.length - 1; i >= 0; i--) { if (isPublic(seen[i])) { ip = seen[i]; break; } }
  if (ip.indexOf(":") >= 0) ip = ip.split(":").slice(0, 4).join(":"); // IPv6: the household /64
  const ipHash = ip ? $security.sha256("txh-net:" + ip) : "";

  let noTrial = false;
  if (ipHash) {
    const since = new Date(Date.now() - 30 * 86400000).toISOString().replace("T", " ");
    const recent = $app.findRecordsByFilter("trial_claims", "kind = 'ip' && key ~ {:p} && created > {:d}", "", 10, 0, { p: "ip:" + ipHash + ":", d: since });
    if (recent.length >= 3) noTrial = true;
  }

  e.record.set("phone", digits);
  e.record.set("noTrial", noTrial);
  e.next();

  // ---- remember the claims (the account is saved by now) ----
  const claim = (kind, key) => {
    try {
      const c = new Record($app.findCollectionByNameOrId("trial_claims"));
      c.set("kind", kind); c.set("key", key); c.set("member", e.record.id);
      $app.save(c);
    } catch (err) { $app.logger().error("trial claim not saved", "kind", kind, "error", String(err)); }
  };
  claim("email", emailKey);
  claim("phone", phoneKey);
  if (ipHash) claim("ip", "ip:" + ipHash + ":" + e.record.id);
}, "members");

import { useCallback, useEffect, useMemo, useState } from "react";
import Phone from "icon:phone";
import Truck from "icon:truck";
import Check from "icon:circle-check";
import ExternalLink from "icon:external-link";
import { pb } from "../lib/pb.js";
import { track } from "./track.js";
import { useHaul } from "./state.jsx";
import { useAccount } from "./account.jsx";
import { fmtDate } from "./plans.js";
import { PILOT_PAYMENT_LINKS, PILOT_SERVICES, PILOT_TIERS, money, serviceName, tierName } from "./pilots.js";
import { SectionHead, btnGhost, btnPrimary, inputCls, panel } from "./ui.jsx";

const when = (v) => { const t = new Date(String(v || "").replace(" ", "T")).getTime(); return t ? fmtDate(t) : "—"; };
const day = (s) => { const [y, m, d] = String(s || "").split("-").map(Number); return y ? new Date(y, m - 1, d).toLocaleDateString("en-US", { dateStyle: "medium" }) : "—"; };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const errText = (e, d) => e?.response?.message || d;

function TierBadge({ tier }) {
  if (tier === "free" || !tier) return null;
  return <span className={`rounded border px-2 py-0.5 font-mono text-xs font-bold uppercase ${tier === "fleet" ? "border-amber bg-amber text-ink-950" : "border-amber/70 bg-ink-900 text-amber"}`}>{tierName(tier)}</span>;
}

function Rates({ p }) {
  const rows = [[p.perMile, money(p.perMile) + " / mile"], [p.dayRate, money(p.dayRate, 0) + " / day"], [p.minCharge, money(p.minCharge, 0) + " minimum"], [p.standbyHr, money(p.standbyHr, 0) + " / hr standby"]].filter(([v]) => v > 0);
  if (!rows.length) return <p className="bg-ink-900 font-mono text-sm text-mist">Call for rates</p>;
  return <ul className="bg-ink-900 flex flex-wrap gap-x-4 gap-y-1 font-mono text-sm text-bone">{rows.map(([, t]) => <li key={t}>{t}</li>)}</ul>;
}

// ───────────────────────── Directory ─────────────────────────
function RequestForm({ pilot, onDone }) {
  const h = useHaul();
  const [f, setF] = useState({ date: today(), route: h.routeName, load: h.summary, phone: h.operator.phone || "", message: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const id = `rq-${pilot.id}`;
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setErr(""); setBusy(true);
    try {
      await pb.send("/api/haul/pilot/request", { method: "POST", body: { ...f, pilotId: pilot.id }, requestKey: null });
      track("pilot_request");
      onDone();
    } catch (x) { setErr(errText(x, "We couldn’t send that. Please try again.")); }
    finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="mt-3 grid gap-3 border-t border-ink-700 pt-4 sm:grid-cols-2" noValidate>
      <div className="grid gap-1.5"><label htmlFor={id + "d"} className="text-sm font-semibold">Day you need a pilot</label><input id={id + "d"} type="date" min={today()} className={inputCls} value={f.date} onChange={set("date")} required /></div>
      <div className="grid gap-1.5"><label htmlFor={id + "p"} className="text-sm font-semibold">Phone they can call you on</label><input id={id + "p"} type="tel" className={inputCls} value={f.phone} onChange={set("phone")} autoComplete="tel" required /></div>
      <div className="grid gap-1.5 sm:col-span-2"><label htmlFor={id + "r"} className="text-sm font-semibold">Route</label><input id={id + "r"} className={inputCls} value={f.route} onChange={set("route")} maxLength={160} required /></div>
      <div className="grid gap-1.5 sm:col-span-2"><label htmlFor={id + "l"} className="text-sm font-semibold">Load</label><input id={id + "l"} className={inputCls} value={f.load} onChange={set("load")} maxLength={200} /></div>
      <div className="grid gap-1.5 sm:col-span-2"><label htmlFor={id + "m"} className="text-sm font-semibold">Anything else (optional)</label><textarea id={id + "m"} rows={2} className={inputCls + " py-2"} value={f.message} onChange={set("message")} maxLength={600} /></div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="submit" className={btnPrimary} disabled={busy}>{busy ? "Sending…" : "Send request"}</button>
        <p role="alert" className="bg-ink-900 text-sm font-semibold text-alert empty:hidden">{err}</p>
      </div>
    </form>
  );
}

function PilotCard({ p, sample, onSent }) {
  const acct = useAccount();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  return (
    <li className={`${panel} grid content-start gap-3 p-4 sm:p-5 ${p.tier === "fleet" ? "border-amber" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-display text-2xl font-bold uppercase leading-none text-bone">{p.name}</h4>
        <TierBadge tier={p.tier} />
        {sample ? <span className="rounded border border-ink-600 px-2 py-0.5 font-mono text-xs uppercase text-mist">Sample listing</span> : null}
        <span className={`ml-auto font-mono text-sm font-semibold ${p.available ? "text-ok" : "text-mist"}`}>{p.available ? "Taking jobs" : "Fully booked"}</span>
      </div>
      <p className="text-sm text-mist">{p.area || "Service area not given"}{p.vehicles ? ` · ${p.vehicles} vehicle${p.vehicles === 1 ? "" : "s"}` : ""}</p>
      <ul className="flex flex-wrap gap-1.5">{p.services.map((s) => <li key={s} className="rounded border border-ink-600 bg-ink-800 px-2 py-0.5 text-sm text-bone">{serviceName(s)}</li>)}</ul>
      <Rates p={p} />
      {p.certs ? <p className="text-sm text-mist">Says: {p.certs}</p> : null}
      {p.bio ? <p className="text-sm text-bone">{p.bio}</p> : null}
      {!sample ? (
        <div className="flex flex-wrap items-center gap-3">
          <a className={btnGhost + " min-h-11"} href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}><Phone width="18" height="18" aria-hidden="true" /> {p.phone}</a>
          {acct.user ? (
            <button type="button" className={btnPrimary + " min-h-11"} aria-expanded={open} onClick={() => setOpen((v) => !v)} disabled={sent}>{sent ? "Request sent" : open ? "Close" : "Request this pilot"}</button>
          ) : (
            <button type="button" className={btnPrimary + " min-h-11"} onClick={() => acct.openDialog("login")}>Sign in to request</button>
          )}
        </div>
      ) : <p className="text-sm text-mist">This is what a listing looks like. Real pilot services appear here once they sign up.</p>}
      {sent ? <p role="status" className="flex items-center gap-2 text-sm font-semibold text-ok"><Check width="16" height="16" aria-hidden="true" /> Sent. They’ll call you on the number you gave. Check “Your requests” below for their answer.</p> : null}
      {open && !sent && !sample ? <RequestForm pilot={p} onDone={() => { setSent(true); setOpen(false); onSent(); }} /> : null}
    </li>
  );
}

const SAMPLE = { id: "sample", name: "Example Pilot Cars", phone: "", area: "Permian Basin · Midland to Pecos", vehicles: 3, services: ["lead", "chase", "pole"], perMile: 1.85, dayRate: 550, minCharge: 450, standbyHr: 35, certs: "Texas-certified escort drivers", bio: "Insured, GPS-tracked cars with 18-foot poles.", available: true, tier: "pro" };

function Sent({ refreshKey }) {
  const acct = useAccount();
  const [list, setList] = useState([]);
  useEffect(() => {
    if (!acct.user) return undefined;
    const c = new AbortController();
    pb.send("/api/haul/pilot/sent", { requestKey: null, signal: c.signal }).then((r) => setList(r.requests || [])).catch(() => {});
    return () => c.abort();
  }, [acct.user, refreshKey]);
  if (!acct.user || !list.length) return null;
  const word = { new: "Waiting for an answer", accepted: "Accepted", declined: "Declined" };
  return (
    <div className={`${panel} p-4 sm:p-5`}>
      <h3 className="font-display text-2xl font-bold uppercase tracking-wide text-bone">Your requests</h3>
      <ul className="mt-3 grid gap-2">
        {list.map((r) => (
          <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 border border-ink-700 bg-ink-800 p-3">
            <span className="text-bone"><strong>{r.pilot}</strong> · {day(r.date)} · {r.route}</span>
            <span className={`font-mono text-sm font-semibold ${r.status === "accepted" ? "text-ok" : r.status === "declined" ? "text-alert" : "text-amber"}`}>{word[r.status] || r.status}{r.status === "accepted" && r.phone ? ` · ${r.phone}` : ""}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Directory({ version, bump, go }) {
  const [pilots, setPilots] = useState(null);
  const [svc, setSvc] = useState("");
  const [avail, setAvail] = useState(false);
  const [q, setQ] = useState("");
  const [fail, setFail] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    pb.send("/api/haul/pilot/list", { requestKey: null, signal: c.signal }).then((r) => { setPilots(r.pilots || []); setFail(false); }).catch(() => { if (!c.signal.aborted) { setPilots([]); setFail(true); } });
    return () => c.abort();
  }, [version]);

  const shown = useMemo(() => (pilots || []).filter((p) => (!svc || p.services.includes(svc)) && (!avail || p.available) && (!q.trim() || (p.name + " " + p.area).toLowerCase().includes(q.trim().toLowerCase()))), [pilots, svc, avail, q]);
  const avg = useMemo(() => {
    const mean = (k) => { const v = (pilots || []).map((p) => p[k]).filter((x) => x > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
    return { perMile: mean("perMile"), dayRate: mean("dayRate"), minCharge: mean("minCharge"), n: (pilots || []).length };
  }, [pilots]);

  return (
    <div className="grid gap-5">
      {avg.n ? (
        <dl className="grid grid-cols-2 gap-px bg-ink-700 sm:grid-cols-4">
          {[["Pilot services", String(avg.n)], ["Average per mile", avg.perMile ? money(avg.perMile) : "—"], ["Average day rate", avg.dayRate ? money(avg.dayRate, 0) : "—"], ["Average minimum", avg.minCharge ? money(avg.minCharge, 0) : "—"]].map(([k, v]) => (
            <div key={k} className="bg-ink-900 px-4 py-3"><dt className="font-mono text-xs uppercase text-mist">{k}</dt><dd className="font-display text-3xl font-black text-bone">{v}</dd></div>
          ))}
        </dl>
      ) : null}
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid min-w-0 flex-1 basis-52 gap-1.5"><label htmlFor="pf-q" className="text-sm font-semibold">Search by name or area</label><input id="pf-q" className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Midland, Pecos, Odessa…" /></div>
        <div className="grid gap-1.5"><label htmlFor="pf-s" className="text-sm font-semibold">Service</label>
          <select id="pf-s" className={inputCls} value={svc} onChange={(e) => setSvc(e.target.value)}><option value="">All services</option>{PILOT_SERVICES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <label className="flex min-h-12 items-center gap-2 text-sm font-semibold"><input type="checkbox" className="size-5 accent-amber" checked={avail} onChange={(e) => setAvail(e.target.checked)} /> Taking jobs now</label>
      </div>
      {pilots === null ? <p role="status" className="bg-ink-950 text-mist">Loading pilot services…</p> : null}
      {fail ? <p role="alert" className="bg-ink-950 text-alert">We couldn’t load the directory right now. Please try again in a moment.</p> : null}
      {pilots && !pilots.length ? (
        <div className="grid gap-4">
          <div className={`${panel} p-5`}>
            <h3 className="font-display text-2xl font-bold uppercase text-bone">No pilot services listed yet</h3>
            <p className="mt-1 max-w-2xl text-mist">Run a pilot-car company? List yours free in a couple of minutes and drivers can find your rates and send you requests.</p>
            <button type="button" className={btnPrimary + " mt-3"} onClick={() => go("dash")}>List my pilot service</button>
          </div>
          <ul className="grid gap-4 lg:grid-cols-2"><PilotCard p={SAMPLE} sample onSent={bump} /></ul>
        </div>
      ) : null}
      {pilots && pilots.length && !shown.length ? <p className="bg-ink-950 text-mist">No pilot service matches that. Try clearing the filters.</p> : null}
      {shown.length ? <ul className="grid gap-4 lg:grid-cols-2">{shown.map((p) => <PilotCard key={p.id} p={p} onSent={bump} />)}</ul> : null}
      <Sent refreshKey={version} />
      <p className="bg-ink-950 text-sm text-mist">Pilot services describe themselves. Texas Haulmaster doesn’t check their certifications, insurance or rates, so confirm these with the pilot service and your permit before you book.</p>
    </div>
  );
}

// ───────────────────────── Membership tiers ─────────────────────────
function Tiers({ current, requested, onRequest, busy, signedIn, hasListing, go }) {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {PILOT_TIERS.map((t) => {
        const isCur = current === t.id;
        const link = PILOT_PAYMENT_LINKS[t.id];
        return (
          <div key={t.id} className={`${panel} relative flex flex-col p-5 ${t.best ? "border-amber" : ""}`}>
            {t.best ? <p className="absolute -top-3 left-4 rounded bg-amber px-2 py-0.5 font-mono text-xs font-bold uppercase text-ink-950">Most popular</p> : null}
            <h4 className="font-display text-3xl font-extrabold uppercase text-bone">{t.name}</h4>
            <p className="mt-1"><span className="font-display text-5xl font-black text-amber">{t.price}</span> <span className="text-mist">{t.per}</span></p>
            <p className="mt-1 text-sm text-mist">{t.note}</p>
            <ul className="mt-3 grid flex-1 content-start gap-1.5">{t.features.map((f) => <li key={f} className="flex gap-2 text-bone"><Check width="18" height="18" aria-hidden="true" className="mt-0.5 shrink-0 text-ok" />{f}</li>)}</ul>
            <div className="mt-4 grid gap-2">
              {isCur ? <p className="rounded border border-ok/60 px-3 py-2 text-center font-semibold text-ok">Your current membership</p>
                : t.id === "free" ? (signedIn && hasListing ? null : <button type="button" className={btnGhost} onClick={() => go("dash")}>List my pilot service</button>)
                  : !signedIn || !hasListing ? <button type="button" className={btnPrimary} onClick={() => go("dash")}>Create a listing first</button>
                    : (
                      <>
                        {link ? <a href={link} target="_blank" rel="noopener noreferrer" className={btnPrimary}>Subscribe <ExternalLink width="16" height="16" aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a> : null}
                        <button type="button" className={link ? btnGhost : btnPrimary} disabled={busy || requested === t.id} onClick={() => onRequest(t.id)}>{requested === t.id ? "Requested — your admin will be in touch" : `Request ${t.name}`}</button>
                      </>
                    )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ───────────────────────── Dashboard for pilot-service companies ─────────────────────────
const EMPTY = { name: "", contact: "", phone: "", email: "", area: "", services: ["lead"], perMile: "", dayRate: "", minCharge: "", standbyHr: "", vehicles: 1, certs: "", bio: "", available: true, listed: true };

function ListingForm({ initial, onSaved, exists }) {
  const acct = useAccount();
  const [f, setF] = useState(() => ({ ...EMPTY, contact: acct.user?.name || "", email: acct.user?.email || "", ...initial }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const toggle = (id) => setF((x) => ({ ...x, services: x.services.includes(id) ? x.services.filter((s) => s !== id) : [...x.services, id] }));
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setErr(""); setOk(""); setBusy(true);
    try {
      await pb.send("/api/haul/pilot/save", { method: "POST", body: f, requestKey: null });
      if (!exists) track("pilot_listed");
      setOk(f.listed ? "Saved. Your listing is in the directory." : "Saved. Your listing is hidden from the directory.");
      onSaved();
    } catch (x) { setErr(errText(x, "We couldn’t save that. Please try again.")); }
    finally { setBusy(false); }
  };
  const txt = (k, label, props = {}) => (
    <div className={`grid gap-1.5 ${props.wide ? "sm:col-span-2" : ""}`}><label htmlFor={"pl-" + k} className="text-sm font-semibold">{label}</label><input id={"pl-" + k} className={inputCls} value={f[k]} onChange={set(k)} {...props.input} /></div>
  );
  return (
    <form onSubmit={submit} className={`${panel} grid gap-4 p-4 sm:grid-cols-2 sm:p-6`} noValidate>
      {txt("name", "Company or pilot-car name", { input: { required: true, maxLength: 80 } })}
      {txt("contact", "Contact person", { input: { maxLength: 80 } })}
      {txt("phone", "Phone shown to drivers", { input: { type: "tel", required: true, maxLength: 24, autoComplete: "tel" } })}
      {txt("email", "Email (private, only you and your admin see it)", { input: { type: "email", maxLength: 120 } })}
      {txt("area", "Where you work (towns, counties, corridors)", { wide: true, input: { maxLength: 200, placeholder: "Permian Basin, I-20 Pecos to Midland" } })}
      <fieldset className="sm:col-span-2">
        <legend className="text-sm font-semibold">Services you offer</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {PILOT_SERVICES.map((s) => (
            <label key={s.id} className="flex min-h-12 items-center gap-3 rounded-md border border-ink-600 bg-ink-800 px-3"><input type="checkbox" className="size-5 accent-amber" checked={f.services.includes(s.id)} onChange={() => toggle(s.id)} /><span><span className="block font-semibold text-bone">{s.name}</span><span className="block text-xs text-mist">{s.blurb}</span></span></label>
          ))}
        </div>
      </fieldset>
      <fieldset className="grid gap-4 sm:col-span-2 sm:grid-cols-4">
        <legend className="mb-2 text-sm font-semibold">Your rates (US dollars; leave blank to say “call for rates”)</legend>
        {[["perMile", "Per mile"], ["dayRate", "Day rate"], ["minCharge", "Minimum charge"], ["standbyHr", "Standby per hour"]].map(([k, l]) => (
          <div key={k} className="grid gap-1.5"><label htmlFor={"pl-" + k} className="text-sm font-semibold">{l}</label><input id={"pl-" + k} type="number" inputMode="decimal" min="0" step="0.01" className={inputCls} value={f[k]} onChange={set(k)} /></div>
        ))}
      </fieldset>
      {txt("vehicles", "Number of pilot vehicles", { input: { type: "number", min: 1, max: 99 } })}
      {txt("certs", "Certifications you hold (in your own words)", { input: { maxLength: 160, placeholder: "Texas-certified escort drivers" } })}
      <div className="grid gap-1.5 sm:col-span-2"><label htmlFor="pl-bio" className="text-sm font-semibold">About your service</label><textarea id="pl-bio" rows={3} className={inputCls + " py-2"} value={f.bio} onChange={set("bio")} maxLength={500} /></div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 sm:col-span-2">
        <label className="flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" className="size-5 accent-amber" checked={f.available} onChange={set("available")} /> I’m taking jobs</label>
        <label className="flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" className="size-5 accent-amber" checked={f.listed} onChange={set("listed")} /> Show my listing in the directory</label>
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="submit" className={btnPrimary} disabled={busy}><Truck width="18" height="18" aria-hidden="true" /> {busy ? "Saving…" : exists ? "Save my listing" : "Create my listing"}</button>
        <p role="alert" className="text-sm font-semibold text-alert empty:hidden">{err}</p>
        <p role="status" className="text-sm font-semibold text-ok empty:hidden">{ok}</p>
      </div>
      <p className="text-sm text-mist sm:col-span-2">Your name, phone, area, services and rates are public once listed. Texas Haulmaster doesn’t verify what you enter.</p>
    </form>
  );
}

function RequestsPanel({ data, reload }) {
  const [err, setErr] = useState("");
  const respond = async (id, status) => {
    setErr("");
    try { await pb.send("/api/haul/pilot/respond", { method: "POST", body: { id, status }, requestKey: null }); reload(); } catch (x) { setErr(errText(x, "We couldn’t update that.")); }
  };
  const tier = data.listing.tier;
  return (
    <div className={`${panel} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-2xl font-bold uppercase tracking-wide text-bone">Booking requests</h3>
        <p className="font-mono text-sm text-mist">{tier === "free" ? `${Math.min(data.monthCount, 3)} of 3 free requests used this month` : `${data.monthCount} this month · unlimited`}</p>
      </div>
      {data.lockedCount ? <p role="status" className="mt-3 border border-amber/60 bg-ink-800 p-3 font-semibold text-amber">{data.lockedCount} more request{data.lockedCount === 1 ? " is" : "s are"} waiting. Upgrade to Pro below to open {data.lockedCount === 1 ? "it" : "them"}.</p> : null}
      {!data.requests.length && !data.lockedCount ? <p className="mt-3 text-mist">No requests yet. When a driver asks for your service it appears here with their phone number.</p> : null}
      <ul className="mt-3 grid gap-3">
        {data.requests.map((r) => (
          <li key={r.id} className="grid gap-2 border border-ink-700 bg-ink-800 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2"><p className="font-display text-xl font-bold uppercase text-bone">{r.fromName} · {day(r.date)}</p><p className={`font-mono text-sm font-semibold ${r.status === "accepted" ? "text-ok" : r.status === "declined" ? "text-alert" : "text-amber"}`}>{r.status === "new" ? "New" : r.status === "accepted" ? "Accepted" : "Declined"}</p></div>
            <p className="text-bone">{r.route}</p>
            {r.load ? <p className="text-sm text-mist">{r.load}</p> : null}
            {r.message ? <p className="text-sm text-mist">“{r.message}”</p> : null}
            <div className="flex flex-wrap items-center gap-2">
              <a className={btnPrimary + " min-h-11 text-sm"} href={`tel:${r.fromPhone.replace(/[^\d+]/g, "")}`}><Phone width="16" height="16" aria-hidden="true" /> Call {r.fromPhone}</a>
              {r.status !== "accepted" ? <button type="button" className={btnGhost + " min-h-11 text-sm"} onClick={() => respond(r.id, "accepted")}>Accept</button> : null}
              {r.status !== "declined" ? <button type="button" className={btnGhost + " min-h-11 text-sm"} onClick={() => respond(r.id, "declined")}>Decline</button> : null}
            </div>
          </li>
        ))}
      </ul>
      <p role="alert" className="mt-2 text-sm font-semibold text-alert empty:hidden">{err}</p>
    </div>
  );
}

function Dashboard({ bump, go }) {
  const acct = useAccount();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [sure, setSure] = useState(false);
  const reload = useCallback(() => pb.send("/api/haul/pilot/mine", { requestKey: null }).then((r) => { setData(r); bump(); }).catch(() => setData((p) => p || { listing: null, requests: [] })), [bump]);
  useEffect(() => { if (acct.user) reload(); }, [acct.user, reload]);

  if (!acct.user) {
    return (
      <div className={`${panel} flex flex-wrap items-center gap-4 p-6`}>
        <p className="min-w-0 flex-1 basis-72 text-mist">Sign in, or create an account, to list your pilot service, see booking requests and manage your membership.</p>
        <button type="button" className={btnPrimary} onClick={() => acct.openDialog("login")}>Sign in</button>
        <button type="button" className={btnGhost} onClick={() => acct.openDialog("signup")}>Create an account</button>
      </div>
    );
  }
  if (!data) return <p role="status" className="bg-ink-950 text-mist">Loading your dashboard…</p>;

  const L = data.listing;
  const request = async (tier) => {
    setBusy(true); setNote("");
    try { await pb.send("/api/haul/pilot/tier-request", { method: "POST", body: { tier }, requestKey: null }); setNote("Request sent. Your admin will confirm payment and switch your membership on."); await reload(); } catch (x) { setNote(errText(x, "We couldn’t send that.")); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (!sure) { setSure(true); setTimeout(() => setSure(false), 4000); return; }
    try { await pb.send("/api/haul/pilot/remove", { method: "POST", requestKey: null }); setData({ listing: null, requests: [] }); bump(); } catch { setNote("We couldn’t remove that. Please try again."); }
  };

  if (!L) {
    return (
      <div className="grid gap-4">
        <div className={`${panel} p-5`}><h3 className="font-display text-3xl font-bold uppercase text-bone">List your pilot service</h3><p className="mt-1 max-w-2xl text-mist">It’s free to be listed. Drivers see your services and rates, and send booking requests straight to this dashboard.</p></div>
        <ListingForm onSaved={reload} exists={false} />
      </div>
    );
  }
  return (
    <div className="grid gap-5">
      <div className={`${panel} flex flex-wrap items-center gap-3 p-4`}>
        <h3 className="font-display text-3xl font-bold uppercase leading-none text-bone">{L.name}</h3>
        <TierBadge tier={L.tier} />
        <p className="font-mono text-sm text-mist">{L.tier === "free" ? "Listed · free" : `${tierName(L.tier)} until ${when(L.tierUntil)}`} · {L.hidden ? "hidden by admin" : L.listed ? "visible in directory" : "hidden from directory"} · {L.available ? "taking jobs" : "fully booked"}</p>
      </div>
      <RequestsPanel data={data} reload={reload} />
      <div>
        <h3 className="mb-3 bg-ink-950 font-display text-2xl font-bold uppercase tracking-wide text-bone">My listing</h3>
        <ListingForm initial={{ ...L, perMile: L.perMile || "", dayRate: L.dayRate || "", minCharge: L.minCharge || "", standbyHr: L.standbyHr || "" }} onSaved={reload} exists />
      </div>
      <div>
        <h3 className="mb-3 bg-ink-950 font-display text-2xl font-bold uppercase tracking-wide text-bone">My membership</h3>
        <Tiers current={L.tier} requested={L.reqTier} onRequest={request} busy={busy} signedIn hasListing go={go} />
        <p role="status" className="bg-ink-950 mt-3 text-sm font-semibold text-ok empty:hidden">{note}</p>
        <p className="bg-ink-950 mt-2 text-sm text-mist">Memberships are switched on by your admin once payment is confirmed, so there can be a short wait after you ask.</p>
      </div>
      <div><button type="button" className={btnGhost} onClick={remove}>{sure ? "Tap again to delete my listing" : "Delete my listing"}</button></div>
    </div>
  );
}

// ───────────────────────── Admin tab ─────────────────────────
export function PilotAdmin() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => pb.send("/api/haul/pilot/admin", { requestKey: null }).then(setData).catch(() => setErr("We couldn’t load the pilot services.")), []);
  useEffect(() => { load(); }, [load]);
  const act = async (body) => {
    setErr("");
    try { await pb.send("/api/haul/pilot/admin/tier", { method: "POST", body, requestKey: null }); await load(); } catch (x) { setErr(errText(x, "That didn’t work. Please try again.")); }
  };
  if (!data) return <p role="status" className="bg-ink-950 text-mist">{err || "Loading pilot services…"}</p>;
  const pending = data.pilots.filter((p) => p.reqTier);
  return (
    <div className="grid gap-4">
      <p className="bg-ink-950 text-mist">{data.pilots.length} pilot service{data.pilots.length === 1 ? "" : "s"} · {data.requests} booking request{data.requests === 1 ? "" : "s"} sent through the site · {pending.length} waiting for a membership.</p>
      <p role="alert" className="bg-ink-950 font-semibold text-alert empty:hidden">{err}</p>
      {!data.pilots.length ? <div className={`${panel} p-5 text-mist`}>No pilot services have signed up yet.</div> : null}
      <ul className="grid gap-3">
        {data.pilots.map((p) => (
          <li key={p.id} className={`grid gap-2 border p-4 ${p.reqTier ? "border-amber bg-ink-800" : "border-ink-700 bg-ink-900"}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-display text-xl font-bold uppercase text-bone">{p.name} <TierBadge tier={p.tier} /></p>
              <p className="font-mono text-sm text-mist">{p.tier === "free" ? "Free listing" : `${tierName(p.tier)} until ${when(p.tierUntil)}`}</p>
            </div>
            <p className="font-mono text-sm text-mist">{p.owner} · {p.phone} · {p.vehicles} vehicle{p.vehicles === 1 ? "" : "s"} · {p.hidden ? "hidden by you" : p.listed ? "in directory" : "not in directory"}</p>
            {p.reqTier ? <p className="font-semibold text-amber">Asked for {tierName(p.reqTier)} on {when(p.reqAt)}. Check payment before you switch it on.</p> : null}
            <div className="flex flex-wrap gap-2">
              {p.reqTier ? <button type="button" className={btnPrimary + " min-h-11 text-sm"} onClick={() => act({ id: p.id, tier: p.reqTier, days: 30 })}>Activate {tierName(p.reqTier)} +30 days</button> : null}
              <button type="button" className={btnGhost + " min-h-11 text-sm"} onClick={() => act({ id: p.id, tier: "pro", days: 30 })}>Pro +30 days</button>
              <button type="button" className={btnGhost + " min-h-11 text-sm"} onClick={() => act({ id: p.id, tier: "fleet", days: 30 })}>Fleet +30 days</button>
              {p.tier !== "free" ? <button type="button" className={btnGhost + " min-h-11 text-sm"} onClick={() => act({ id: p.id, tier: "free", days: 0 })}>End membership</button> : null}
              {p.reqTier ? <button type="button" className={btnGhost + " min-h-11 text-sm"} onClick={() => act({ id: p.id, dismiss: true })}>Not paid</button> : null}
              <button type="button" className={btnGhost + " min-h-11 text-sm"} onClick={() => act({ id: p.id, hide: !p.hidden })}>{p.hidden ? "Show in directory" : "Hide from directory"}</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ───────────────────────── Section ─────────────────────────
export default function PilotSection() {
  const [tab, setTab] = useState("find");
  const [version, setVersion] = useState(0);
  const acct = useAccount();
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const [mine, setMine] = useState(null);
  useEffect(() => {
    if (!acct.user) return undefined;
    const c = new AbortController();
    pb.send("/api/haul/pilot/mine", { requestKey: null, signal: c.signal }).then((r) => setMine(r.listing)).catch(() => {});
    return () => c.abort();
  }, [acct.user, version]);
  const tabs = [["find", "Find a pilot"], ["dash", "Pilot dashboard"], ["tiers", "Memberships"]];
  return (
    <section id="pilots" aria-labelledby="pilots-h" className="scroll-mt-28 border-t border-ink-700 bg-ink-950 py-14 md:py-20">
      <SectionHead n="09" id="pilots-h" title="Pilot car services">
        Find an escort for your move with rates up front, or list your own pilot-car service, receive booking requests and choose a membership.
      </SectionHead>
      <div role="group" aria-label="Pilot services" className="mb-5 flex flex-wrap gap-2">
        {tabs.map(([k, t]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}
            className={`min-h-12 rounded-md border px-4 font-display text-lg font-bold uppercase tracking-wide ${tab === k ? "border-amber bg-amber text-ink-950" : "border-ink-600 bg-ink-800 text-bone hover:border-amber"}`}>{t}</button>
        ))}
      </div>
      {tab === "find" ? <Directory version={version} bump={bump} go={setTab} /> : null}
      {tab === "dash" ? <Dashboard bump={bump} go={setTab} /> : null}
      {tab === "tiers" ? (
        <div className="grid gap-4">
          <p className="max-w-3xl text-mist">Every pilot service can be listed free. Pro and Fleet memberships remove the monthly request limit and move you up the directory. Prices are per month, per company.</p>
          <Tiers current={mine?.tier} requested={mine?.reqTier} onRequest={() => setTab("dash")} busy={false} signedIn={!!acct.user} hasListing={!!mine} go={setTab} />
        </div>
      ) : null}
    </section>
  );
}

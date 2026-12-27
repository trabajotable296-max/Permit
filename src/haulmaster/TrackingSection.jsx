import { useCallback, useEffect, useRef, useState } from "react";
import MapPin from "icon:map-pin";
import Radio from "icon:radio-tower";
import Copy from "icon:copy";
import Phone from "icon:phone";
import ExternalLink from "icon:external-link";
import { pb } from "../lib/pb.js";
import { track } from "./track.js";
import { useHaul } from "./state.jsx";
import { useAccount } from "./account.jsx";
import { RADIO_CHANNELS } from "./data.js";
import { SectionHead, btnGhost, btnPrimary, inputCls, panel } from "./ui.jsx";

const STATES = {
  rolling: { label: "Rolling", cls: "text-ok" },
  stopped: { label: "Stopped", cls: "text-amber" },
  hazard: { label: "Hazard ahead", cls: "text-alert" },
  inspection: { label: "At inspection", cls: "text-sky" },
};
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const heading = (d) => COMPASS[Math.round((Number(d) || 0) / 45) % 8];
const ago = (s) => (s == null ? "no position yet" : s < 10 ? "just now" : s < 60 ? `${s} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`);
const ft = (v) => { const n = Number(v) || 0; const f = Math.floor(n); return `${f}′ ${Math.round((n - f) * 12) % 12}″`; };

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); } catch {
    const ta = document.createElement("textarea");
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch { /* ignore */ }
    ta.remove();
  }
}

function StateChip({ state }) {
  const s = STATES[state] || STATES.rolling;
  return <span className={`font-mono text-sm font-semibold ${s.cls}`}>{s.label}</span>;
}

// ───────────────────────── Driver: share my position ─────────────────────────
function ShareTrip() {
  const h = useHaul();
  const [trip, setTrip] = useState(null);
  const [ready, setReady] = useState(false);
  const [form, setForm] = useState({ label: h.summary, route: h.routeName, permitConf: h.permit?.number || "", phone: h.operator.phone || "", channel: 1 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [geoErr, setGeoErr] = useState("");
  const [sentAt, setSentAt] = useState(0);
  const [uiState, setUiState] = useState("rolling");
  const [msg, setMsg] = useState("");
  const last = useRef(null);
  const stateRef = useRef("rolling");
  const sendRef = useRef(() => {});

  // Pick up a trip that is already running (page reload).
  useEffect(() => {
    const c = new AbortController();
    pb.send("/api/haul/trip/mine", { requestKey: null, signal: c.signal })
      .then((r) => { if (r.trip) { stateRef.current = r.trip.state || "rolling"; setUiState(stateRef.current); setTrip(r.trip); } setReady(true); })
      .catch(() => { if (!c.signal.aborted) setReady(true); });
    return () => c.abort();
  }, []);

  // Keep the list of watching office staff fresh.
  useEffect(() => {
    if (!trip) return undefined;
    const c = new AbortController();
    const t = setInterval(() => {
      pb.send("/api/haul/trip/mine", { requestKey: null, signal: c.signal }).then((r) => { if (r.trip) setTrip((p) => (p ? { ...p, watchers: r.trip.watchers } : p)); else setTrip(null); }).catch(() => {});
    }, 20000);
    return () => { c.abort(); clearInterval(t); };
  }, [trip?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // While a trip is running: follow the phone's position and send it every 10 seconds.
  useEffect(() => {
    if (!trip) return undefined;
    if (!navigator.geolocation) { setGeoErr("This browser can’t share a location."); return undefined; }
    let alive = true;
    let first = true;
    const send = async () => {
      const c = last.current;
      const body = { id: trip.id, state: stateRef.current };
      if (c) {
        body.lat = c.latitude; body.lng = c.longitude;
        body.speed = Number.isFinite(c.speed) ? c.speed * 2.23694 : 0;
        body.heading = Number.isFinite(c.heading) ? c.heading : 0;
        body.accuracy = Number.isFinite(c.accuracy) ? c.accuracy : 0;
      }
      try { await pb.send("/api/haul/trip/ping", { method: "POST", body, requestKey: null }); if (alive) setSentAt(Date.now()); }
      catch (e) { if (alive && (e?.status === 409 || e?.status === 404)) setTrip(null); }
    };
    sendRef.current = send;
    const watchId = navigator.geolocation.watchPosition(
      (p) => { last.current = p.coords; setGeoErr(""); if (first) { first = false; send(); } },
      (er) => setGeoErr(er.code === 1 ? "Location is blocked, so the office can’t see you. Allow location for this site in your browser settings." : "Waiting for a GPS fix. Move to an open area if this lasts."),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 },
    );
    const timer = setInterval(send, 10000);
    let lock = null;
    const grab = async () => { try { lock = (await navigator.wakeLock?.request("screen")) || null; } catch { lock = null; } };
    const vis = () => { if (document.visibilityState === "visible") grab(); };
    grab();
    document.addEventListener("visibilitychange", vis);
    send();
    return () => {
      alive = false;
      navigator.geolocation.clearWatch(watchId);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", vis);
      try { lock?.release(); } catch { /* ignore */ }
    };
  }, [trip?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const start = (e) => {
    e.preventDefault();
    if (busy) return;
    setErr(""); setBusy(true);
    if (!navigator.geolocation) { setBusy(false); setErr("This browser can’t share a location. Try your phone’s browser."); return; }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const r = await pb.send("/api/haul/trip/start", { method: "POST", requestKey: null, body: { ...form, channel: Number(form.channel), load: h.load } });
          last.current = pos.coords;
          stateRef.current = "rolling"; setUiState("rolling");
          setTrip({ id: r.id, code: r.code, label: form.label, route: form.route, channel: Number(form.channel), watchers: [] });
          track("trip_start");
        } catch (x) { setErr(x?.response?.message || "We couldn’t start sharing. Please try again."); }
        finally { setBusy(false); }
      },
      (er) => { setBusy(false); setErr(er.code === 1 ? "Location is blocked. Allow location for this site in your browser settings, then try again." : "We couldn’t find your position. Move to an open area and try again."); },
      { enableHighAccuracy: true, timeout: 20000 },
    );
  };

  const stop = async () => {
    const t = trip;
    setTrip(null);
    try { await pb.send("/api/haul/trip/end", { method: "POST", body: { id: t.id }, requestKey: null }); } catch { /* the office will see no signal */ }
  };
  const pick = (s) => { stateRef.current = s; setUiState(s); sendRef.current(); };
  const copyCode = async () => { await copyText(trip.code); setMsg("Code copied"); setTimeout(() => setMsg(""), 2500); };

  if (!ready) return <p role="status" className="bg-ink-950 text-mist">Checking for a running trip…</p>;

  if (trip) {
    const ch = RADIO_CHANNELS[(trip.channel || 1) - 1];
    return (
      <div className={`${panel} grid gap-5 p-4 sm:p-6`}>
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 rounded border border-ok/60 bg-ok/10 px-2 py-1 font-mono text-sm text-ok"><MapPin width="16" height="16" aria-hidden="true" /> SHARING YOUR LOCATION</span>
          <p role="status" className="font-mono text-sm text-mist">{geoErr || (sentAt ? `Last sent ${new Date(sentAt).toLocaleTimeString("en-US", { timeStyle: "medium" })}` : "Getting your first position…")}</p>
        </div>
        <div className="grid gap-4 md:grid-cols-[auto_1fr] md:items-center">
          <div>
            <p className="font-mono text-xs uppercase text-mist">Give this code to your office</p>
            <p className="font-mono text-5xl font-bold tracking-widest text-amber">{trip.code}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnGhost} onClick={copyCode}><Copy width="18" height="18" aria-hidden="true" /> Copy code</button>
            <span role="status" className="text-sm font-semibold text-ok">{msg}</span>
          </div>
        </div>
        <div>
          <p className="text-sm font-semibold text-bone" id="tr-state">Tell the office what’s happening</p>
          <div role="group" aria-labelledby="tr-state" className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {Object.entries(STATES).map(([k, v]) => (
              <button key={k} type="button" aria-pressed={uiState === k} onClick={() => pick(k)}
                className={`min-h-12 rounded-md border px-2 font-semibold ${uiState === k ? "border-amber bg-amber text-ink-950" : "border-ink-600 bg-ink-800 text-bone hover:border-amber"}`}>{v.label}</button>
            ))}
          </div>
        </div>
        <p className="text-mist">Office staff who enter your code can see where you are and talk to you on <strong className="text-bone">CH {trip.channel} · {ch?.name}</strong>. {trip.watchers?.length ? <>Watching now: <strong className="text-bone">{trip.watchers.join(", ")}</strong>.</> : "Nobody is watching yet."}</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className={btnGhost} onClick={() => { h.tuneRadio(trip.channel); document.getElementById("radio")?.scrollIntoView({ behavior: "smooth" }); }}><Radio width="18" height="18" aria-hidden="true" /> Open radio on CH {trip.channel}</button>
          <button type="button" className={btnPrimary} onClick={stop}>Stop sharing</button>
        </div>
        <p className="text-sm text-mist">Keep this page open and the screen on while you drive. Phones pause location sharing when the browser is in the background, and the office then sees “No signal”. Only your latest position is kept, nothing is recorded, and sharing stops the moment you press Stop.</p>
      </div>
    );
  }

  return (
    <form onSubmit={start} className={`${panel} grid gap-4 p-4 sm:grid-cols-2 sm:p-6`} noValidate>
      <div className="grid gap-1.5 sm:col-span-2">
        <label htmlFor="tr-label" className="text-sm font-semibold">Load</label>
        <input id="tr-label" className={inputCls} value={form.label} onChange={set("label")} maxLength={120} />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="tr-route" className="text-sm font-semibold">Route</label>
        <input id="tr-route" className={inputCls} value={form.route} onChange={set("route")} maxLength={160} />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="tr-permit" className="text-sm font-semibold">TxPROS confirmation number (optional)</label>
        <input id="tr-permit" className={inputCls + " font-mono"} value={form.permitConf} onChange={set("permitConf")} maxLength={40} autoComplete="off" />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="tr-phone" className="text-sm font-semibold">Phone the office can call</label>
        <input id="tr-phone" type="tel" className={inputCls} value={form.phone} onChange={set("phone")} maxLength={24} autoComplete="tel" />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="tr-ch" className="text-sm font-semibold">Radio channel for talking to the office</label>
        <select id="tr-ch" className={inputCls} value={form.channel} onChange={set("channel")}>
          {RADIO_CHANNELS.map((c) => <option key={c.id} value={c.id}>CH {c.id} · {c.name}</option>)}
        </select>
      </div>
      <div className="sm:col-span-2">
        <button type="submit" className={btnPrimary} disabled={busy}><MapPin width="18" height="18" aria-hidden="true" /> {busy ? "Finding you…" : "Start sharing my location"}</button>
        <p role="alert" className="mt-3 text-sm font-semibold text-alert">{err}</p>
        <p className="mt-2 text-sm text-mist">Your browser will ask for permission to use your location. You get a tracking code to give your office. Only people with the code can see you, and you can stop at any time.</p>
      </div>
    </form>
  );
}

// ───────────────────────── Office: follow convoys ─────────────────────────
function TripCard({ t, selected, onSelect }) {
  const live = t.status === "active" && t.ageSec != null && t.ageSec <= 90;
  const status = t.status !== "active" ? "Trip ended" : live ? `Live · ${ago(t.ageSec)}` : t.ageSec == null ? "Waiting for first position" : `No signal · ${ago(t.ageSec)}`;
  return (
    <li>
      <button type="button" aria-pressed={selected} onClick={() => onSelect(t.id)}
        className={`grid w-full gap-1 border p-4 text-left ${selected ? "border-amber bg-ink-800" : "border-ink-700 bg-ink-900 hover:border-amber"}`}>
        <span className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-display text-2xl font-bold uppercase leading-none text-bone">{t.name}</span>
          <span className={`font-mono text-sm font-semibold ${live ? "text-ok" : t.status === "active" ? "text-alert" : "text-mist"}`}>{status}</span>
        </span>
        <span className="text-sm text-mist">{t.label}</span>
        <span className="font-mono text-sm text-mist">{t.route || "Route not given"}</span>
        <span className="flex flex-wrap gap-x-4 font-mono text-sm">
          {t.status === "active" ? <StateChip state={t.state} /> : null}
          {live ? <span className="text-bone">{t.speed} mph {heading(t.heading)}</span> : null}
          <span className="text-mist">{t.code}</span>
        </span>
      </button>
    </li>
  );
}

function TripDetail({ t, onTalk, onStop }) {
  const hasPos = t.lat != null && t.lng != null && t.ageSec != null;
  const q = hasPos ? `${t.lat.toFixed(3)},${t.lng.toFixed(3)}` : "";
  const ch = RADIO_CHANNELS[(t.channel || 1) - 1];
  const l = t.load || {};
  return (
    <div className={`${panel} grid gap-4 p-4 sm:p-5`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="font-display text-3xl font-extrabold uppercase leading-none text-bone">{t.name}</h4>
        <p className="font-mono text-sm text-mist">{t.code}</p>
      </div>
      {hasPos ? (
        <>
          <iframe title={`Map showing ${t.name}'s last position`} key={q} src={`https://maps.google.com/maps?q=${q}&z=11&output=embed`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="h-72 w-full rounded-md border border-ink-600 bg-ink-800 sm:h-96" />
          <p className="font-mono text-sm text-mist">Position {t.lat.toFixed(4)}, {t.lng.toFixed(4)} · accuracy about {t.accuracy || "?"} m · the map moves when the convoy moves.</p>
        </>
      ) : <p className="border border-ink-700 bg-ink-800 p-4 text-mist">No position yet. It appears here as soon as the driver’s phone finds a GPS fix.</p>}
      <dl className="grid grid-cols-2 gap-px bg-ink-700 sm:grid-cols-4">
        {[["Speed", t.status === "active" && hasPos ? `${t.speed} mph ${heading(t.heading)}` : "—"], ["Status", STATES[t.state]?.label || "—"], ["Load", l.width ? `${ft(l.width)} W × ${ft(l.height)} H` : "—"], ["Weight", l.gvw ? `${Number(l.gvw).toLocaleString("en-US")} lb` : "—"]].map(([k, v]) => (
          <div key={k} className="bg-ink-900 px-3 py-2"><dt className="font-mono text-xs uppercase text-mist">{k}</dt><dd className="font-mono text-bone">{v}</dd></div>
        ))}
      </dl>
      <p className="text-sm text-mist">{t.label}{t.permitConf ? <> · TxPROS confirmation <span className="font-mono text-bone">{t.permitConf}</span></> : null}</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={btnPrimary} onClick={() => onTalk(t)}><Radio width="18" height="18" aria-hidden="true" /> Talk to convoy · CH {t.channel} {ch?.name}</button>
        {t.phone ? <a className={btnGhost} href={`tel:${t.phone.replace(/[^\d+]/g, "")}`}><Phone width="18" height="18" aria-hidden="true" /> Call {t.phone}</a> : null}
        {hasPos ? <a className={btnGhost} href={`https://www.google.com/maps?q=${t.lat},${t.lng}`} target="_blank" rel="noopener noreferrer">Open in Maps <ExternalLink width="16" height="16" aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a> : null}
        {!t.mine ? <button type="button" className={btnGhost} onClick={() => onStop(t)}>Stop following</button> : null}
      </div>
    </div>
  );
}

function OfficeBoard() {
  const h = useHaul();
  const acct = useAccount();
  const [trips, setTrips] = useState(null);
  const [selId, setSelId] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async (signal) => {
    try {
      const r = await pb.send("/api/haul/trip/watch" + (all ? "?all=1" : ""), { requestKey: null, signal });
      setTrips(r.trips || []);
    } catch { if (!signal?.aborted) setTrips((p) => p || []); }
  }, [all]);

  useEffect(() => {
    const c = new AbortController();
    refresh(c.signal);
    const t = setInterval(() => { if (!document.hidden) refresh(c.signal); }, 6000);
    return () => { c.abort(); clearInterval(t); };
  }, [refresh]);

  const sel = trips?.find((t) => t.id === selId) || trips?.[0] || null;

  const follow = async (e) => {
    e.preventDefault();
    if (busy || !code.trim()) return;
    setErr(""); setBusy(true);
    try {
      await pb.send("/api/haul/trip/follow", { method: "POST", body: { code }, requestKey: null });
      setCode("");
      await refresh();
    } catch (x) { setErr(x?.response?.message || "We couldn’t add that code. Please try again."); }
    finally { setBusy(false); }
  };
  const unfollow = async (t) => {
    try { await pb.send("/api/haul/trip/unfollow", { method: "POST", body: { id: t.id }, requestKey: null }); setSelId(""); await refresh(); } catch { setErr("We couldn’t do that. Please try again."); }
  };
  const talk = (t) => {
    h.tuneRadio(t.channel);
    setNote(acct.radioReady ? `Radio tuned to CH ${t.channel}. Hold the big button to talk to ${t.name}.` : `Radio tuned to CH ${t.channel}. Unlock your radio with a PIN from your admin to talk.`);
    document.getElementById("radio")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="grid gap-5">
      <form onSubmit={follow} className={`${panel} flex flex-wrap items-end gap-3 p-4`} noValidate>
        <div className="grid min-w-0 flex-1 basis-56 gap-1.5">
          <label htmlFor="tr-code" className="text-sm font-semibold">Add a convoy with its tracking code</label>
          <input id="tr-code" className={inputCls + " font-mono uppercase tracking-widest"} placeholder="TRK-AB123" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck="false" aria-describedby="tr-err" />
        </div>
        <button type="submit" className={btnPrimary} disabled={busy || !code.trim()}>{busy ? "Adding…" : "Follow convoy"}</button>
        {acct.isAdmin ? (
          <label className="flex min-h-12 items-center gap-2 text-sm font-semibold"><input type="checkbox" className="size-5 accent-amber" checked={all} onChange={(e) => setAll(e.target.checked)} /> Admin: show every active convoy</label>
        ) : null}
        <p id="tr-err" role="alert" className="w-full text-sm font-semibold text-alert empty:hidden">{err}</p>
      </form>
      <p role="status" className="bg-ink-950 text-sm font-semibold text-ok empty:hidden">{note}</p>

      {trips === null ? <p role="status" className="bg-ink-950 text-mist">Loading convoys…</p> : trips.length === 0 ? (
        <div className={`${panel} p-6`}>
          <h3 className="font-display text-2xl font-bold uppercase text-bone">No convoys followed yet</h3>
          <p className="mt-1 max-w-2xl text-mist">Ask the driver for the tracking code (it starts with TRK-) shown on their phone once they start sharing, then enter it above. The convoy appears here and updates every few seconds.</p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <ul className="grid content-start gap-2">{trips.map((t) => <TripCard key={t.id} t={t} selected={sel?.id === t.id} onSelect={setSelId} />)}</ul>
          {sel ? <TripDetail t={sel} onTalk={talk} onStop={unfollow} /> : null}
        </div>
      )}
    </div>
  );
}

export default function TrackingSection() {
  const acct = useAccount();
  const [mode, setMode] = useState("office");
  return (
    <section id="tracking" aria-labelledby="tracking-h" className="scroll-mt-28 border-t border-ink-700 bg-ink-950 py-14 md:py-20">
      <SectionHead n="08" id="tracking-h" title="Live convoy tracking">
        Drivers share their position from their phone. Office staff follow the convoy on a map with a private code, see speed and status, and talk to the convoy over push-to-talk.
      </SectionHead>
      {!acct.user ? (
        <div className={`${panel} flex flex-wrap items-center gap-4 p-6`}>
          <p className="min-w-0 flex-1 basis-72 text-mist">Sign in to share your convoy’s location or to follow a convoy from the office.</p>
          <button type="button" className={btnPrimary} onClick={() => acct.openDialog("login")}>Sign in</button>
          <button type="button" className={btnGhost} onClick={() => acct.openDialog("signup")}>Create an account</button>
        </div>
      ) : (
        <div className="grid gap-5">
          <div role="group" aria-label="Who are you" className="flex flex-wrap gap-2">
            {[["office", "Office board"], ["driver", "I’m driving · share my location"]].map(([k, t]) => (
              <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)}
                className={`min-h-12 rounded-md border px-4 font-display text-lg font-bold uppercase tracking-wide ${mode === k ? "border-amber bg-amber text-ink-950" : "border-ink-600 bg-ink-800 text-bone hover:border-amber"}`}>{t}</button>
            ))}
          </div>
          {mode === "driver" ? <ShareTrip /> : <OfficeBoard />}
        </div>
      )}
    </section>
  );
}

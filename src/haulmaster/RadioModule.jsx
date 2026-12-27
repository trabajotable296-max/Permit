import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Lock from "icon:lock";
import Unlock from "icon:lock-open";
import Mic from "icon:mic";
import Copy from "icon:copy";
import Chevron from "icon:chevron-down";
import Truck from "icon:truck";
import Shield from "icon:shield";
import Car from "icon:car-front";
import { SectionHead, btnGhost, btnPrimary, inputCls, panel } from "./ui.jsx";
import { useHaul } from "./state.jsx";
import { useAccount } from "./account.jsx";
import { pb } from "../lib/pb.js";
import { RADIO_CHANNELS } from "./data.js";
import { createRadio } from "./audio.js";
import { createLink } from "./link.js";
import { muDecode, muEncode } from "./live.js";
import { PlanNotice } from "./PricingSection.jsx";

const CALLOUTS = [
  { key: "check", text: "Radio check — Haulmaster, comms check." },
  { key: "slow", text: "Slowing for the structure ahead — watch your spacing." },
  { key: "clear", text: "Lead, how does the road look ahead?" },
  { key: "bypass", text: "Convoy is moving to the Loop 338 bypass." },
  { key: "stop", text: "Hold position, hold position." },
];

function replyText(key, ctx) {
  const where = ctx.hazard && ctx.mode === "i20" ? "Holding short of the Odessa overpass, low-clearance report still posted." : ctx.mode === "loop338" ? "On the Loop 338 bypass, traffic is light." : "Road is clear, no traffic ahead.";
  const map = {
    check: "Loud and clear, Haulmaster. Five by five.",
    slow: "Copy, easing off. Rear is holding two hundred feet.",
    clear: where,
    bypass: ctx.mode === "loop338" ? "Copy, bypass confirmed. I have the ramp blocked for you." : "Copy. Waiting on the route update before I move.",
    stop: "Copy, holding position. Hazards on.",
  };
  return map[key];
}

function Waveform({ radio, mode }) {
  const ref = useRef(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  useEffect(() => {
    const c = ref.current;
    const ctx = c.getContext("2d");
    let raf;
    const W = c.width, H = c.height;
    const buf = new Uint8Array(1024);
    const draw = (t) => {
      raf = requestAnimationFrame(draw);
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = "rgba(255,255,255,.08)";
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, (H / 4) * i); ctx.lineTo(W, (H / 4) * i); ctx.stroke(); }
      const m = modeRef.current;
      const an = radio.getAnalyser();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = m === "rx" ? "#7dd3fc" : m === "tx" ? "#ffb81c" : "#5d655a";
      ctx.beginPath();
      if (an && m !== "idle") {
        an.getByteTimeDomainData(buf);
        const step = buf.length / W;
        for (let x = 0; x < W; x++) {
          const v = (buf[Math.floor(x * step)] - 128) / 128;
          const y = H / 2 + v * H * 0.95;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
      } else {
        for (let x = 0; x < W; x++) {
          const y = H / 2 + Math.sin(x * 0.05 + t / 700) * 1.6 + Math.sin(x * 0.31 + t / 130) * 0.8;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [radio]);
  return <canvas ref={ref} width="800" height="120" role="img" aria-label="Live radio waveform" className="h-24 w-full rounded-md bg-ink-950" />;
}

const ROLE_ICON = { truck: Truck, pilot: Car, sheriff: Shield };

export function AdminPanel() {
  const [data, setData] = useState({ codes: [], drivers: [] });
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await pb.send("/api/haul/radio/admin", { requestKey: null });
      setData({ codes: r.codes || [], drivers: r.drivers || [] });
      setErr("");
    } catch { setErr("We couldn’t load the PIN list. Please try again in a moment."); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const call = async (path, body) => {
    try { return await pb.send(path, { method: "POST", body, requestKey: null }); }
    catch (e) { setErr(e?.response?.message || "That didn’t go through. Please try again."); return null; }
  };
  const gen = async (e) => {
    e.preventDefault();
    const r = await call("/api/haul/radio/codes", { note: note.trim() });
    if (r?.ok) { setMsg(`New one-time PIN ready: ${r.code}`); setNote(""); setErr(""); load(); }
  };
  const revoke = async (code) => { if ((await call("/api/haul/radio/codes/revoke", { code }))?.ok) load(); };
  const removeDriver = async (id) => {
    if ((await call("/api/haul/radio/drivers/remove", { id }))?.ok) {
      window.dispatchEvent(new Event("txh-key-rotated"));
      setMsg("Access removed, and the convoy key was changed so they can no longer hear the channel.");
      load();
    }
  };
  const rotate = async () => {
    if ((await call("/api/haul/radio/key/rotate", {}))?.ok) {
      window.dispatchEvent(new Event("txh-key-rotated"));
      setMsg("Convoy key changed. Everyone’s radio picks up the new one automatically.");
      setErr("");
    }
  };
  const copy = async (code) => {
    try { await navigator.clipboard.writeText(code); } catch { /* ignore */ }
    setCopied(code);
    setTimeout(() => setCopied(""), 1500);
  };
  const stat = { unused: "text-ok border-ok/60", used: "text-mist border-ink-600", revoked: "text-alert border-alert/60" };
  return (
    <details className={`${panel} group mt-5`} open>
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-display text-xl font-bold uppercase tracking-wide marker:hidden">
        <span>Company admin · Radio PINs</span>
        <Chevron width="22" height="22" aria-hidden="true" className="transition group-open:rotate-180" />
      </summary>
      <div className="border-t border-ink-700 p-4">
        <p className="text-sm text-mist">Issue one PIN per driver or pilot. The person signs in, types the PIN once, and their radio unlocks on every device. The PIN is then spent.</p>
        <form onSubmit={gen} className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="grid flex-1 gap-1.5">
            <label htmlFor="code-note" className="text-sm font-semibold">Who is this PIN for?</label>
            <input id="code-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Rear pilot — D. Whitfield" className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Issue PIN</button>
        </form>
        <p role="status" className="mt-2 min-h-6 font-mono text-sm text-ok">{msg}</p>
        {err && <p role="alert" className="mt-1 text-sm font-semibold text-alert">{err}</p>}
        {data.codes.length === 0 ? <p className="mt-2 text-sm text-mist">No PINs issued yet.</p> : (
          <ul className="mt-2 divide-y divide-ink-700">
            {data.codes.map((c) => (
              <li key={c.code} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-mono text-lg font-bold tracking-wider">{c.code}</p>
                  <p className="text-sm text-mist">{c.note}{c.usedBy ? ` · used by ${c.usedBy}` : ""}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`rounded border px-2 py-1 font-mono text-xs uppercase ${stat[c.status]}`}>{c.status}</span>
                  {c.status === "unused" && <button type="button" onClick={() => copy(c.code)} className={btnGhost + " min-h-11 px-3 text-sm"}><Copy width="16" height="16" aria-hidden="true" /> {copied === c.code ? "Copied" : "Copy"}</button>}
                  {c.status === "unused" && <button type="button" onClick={() => revoke(c.code)} className={btnGhost + " min-h-11 px-3 text-sm"}>Cancel</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-5 rounded-md border border-ink-700 bg-ink-800 p-3">
          <h4 className="font-display text-lg font-bold uppercase tracking-wide">Convoy scrambling key</h4>
          <p className="mt-1 text-sm text-mist">All live voice is scrambled with a key that only unlocked drivers receive. Removing a driver changes it automatically. You can also change it yourself, for example after a job ends.</p>
          <button type="button" onClick={rotate} className={btnGhost + " mt-2 min-h-11 px-3 text-sm"}>Change convoy key now</button>
        </div>
        <h4 className="mt-5 font-display text-lg font-bold uppercase tracking-wide">Drivers with radio access</h4>
        {data.drivers.length === 0 ? <p className="mt-1 text-sm text-mist">Nobody has redeemed a PIN yet.</p> : (
          <ul className="mt-1 divide-y divide-ink-700">
            {data.drivers.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <p className="min-w-0 truncate"><span className="font-semibold">{d.name || "Unnamed driver"}</span> <span className="text-sm text-mist">{d.email}</span></p>
                <button type="button" onClick={() => removeDriver(d.id)} className={btnGhost + " min-h-11 px-3 text-sm"}>Remove access</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

function Gate() {
  const acct = useAccount();
  const [pin, setPin] = useState("");
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const r = await acct.redeemPin(pin);
    setBusy(false);
    setRes(r);
    if (r.ok) setPin("");
  };
  return (
    <div className={`${panel} grid gap-6 p-5 sm:p-8 md:grid-cols-[1fr_auto] md:items-center`}>
      <div>
        <p className="inline-flex items-center gap-2 rounded border border-amber/60 bg-amber/10 px-2 py-1 font-mono text-sm text-amber"><Lock width="16" height="16" aria-hidden="true" /> RADIO LOCKED</p>
        <h3 className="mt-3 font-display text-4xl font-extrabold uppercase leading-none">One-time PIN required</h3>
        <p className="mt-2 max-w-xl text-mist">Your company admin issues a one-time PIN to each driver and pilot. Sign in, enter it once, and the push-to-talk button unlocks for your account on any device.</p>
      </div>
      {!acct.user ? (
        <div className="grid w-full gap-3 md:w-80">
          <p className="text-sm font-semibold">Step 1 — sign in to your account</p>
          <button type="button" onClick={() => acct.openDialog("login")} className={btnPrimary}>Sign in</button>
          <button type="button" onClick={() => acct.openDialog("signup")} className={btnGhost}>Create an account</button>
        </div>
      ) : (
        <form onSubmit={submit} className="grid w-full gap-3 md:w-80" noValidate>
          <label htmlFor="admin-pin" className="text-sm font-semibold">Your one-time PIN</label>
          <input id="admin-pin" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="TXH-000000" autoComplete="one-time-code" inputMode="numeric" spellCheck="false"
            aria-invalid={res && !res.ok ? "true" : undefined} aria-describedby="admin-msg" className={inputCls + " font-mono text-lg uppercase tracking-widest"} />
          <button type="submit" disabled={busy || !pin.trim()} className={btnPrimary}><Unlock width="18" height="18" aria-hidden="true" /> {busy ? "Checking…" : "Unlock radio"}</button>
          <p id="admin-msg" role="status" className={`min-h-6 text-sm font-semibold ${res && !res.ok ? "text-alert" : "text-ok"}`}>{res ? res.message : ""}</p>
        </form>
      )}
    </div>
  );
}

function Console() {
  const h = useHaul();
  const acct = useAccount();
  const me = acct.user?.id;
  const myName = acct.user?.name || "Driver";
  const radio = useMemo(() => createRadio(), []);
  const [channel, setChannel] = useState(h.radioPrefs.channel);
  const [state, setState] = useState("idle"); // idle | tx | rx
  const [rxFrom, setRxFrom] = useState("");
  const [callout, setCallout] = useState("check");
  const [vol, setVol] = useState(h.radioPrefs.vol);
  const [latch, setLatch] = useState(false);
  const [mic, setMic] = useState("off"); // off | asking | ready | denied | none
  const [linkState, setLinkState] = useState("connecting"); // connecting | live | offline | denied
  const [peerTick, setPeerTick] = useState(0);
  const { radioPrefs, setRadioPrefs, prefsVersion } = h;
  useEffect(() => {
    if (!prefsVersion) return;
    setChannel(radioPrefs.channel);
    setVol(radioPrefs.vol);
    radio.setVolume(radioPrefs.vol / 100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefsVersion]);
  useEffect(() => { setRadioPrefs({ channel, vol }); }, [channel, vol, setRadioPrefs]);
  const txRef = useRef(false);
  const txStart = useRef(0);
  const stopCarrier = useRef(null);
  const timers = useRef([]);
  const alive = useRef(true);
  const busyRx = useRef(false);
  const latchRef = useRef(false);
  latchRef.current = latch;
  const linkRef = useRef(null);
  const linkStateRef = useRef("connecting");
  linkStateRef.current = linkState;
  const micRef = useRef("off");
  micRef.current = mic;
  const liveTx = useRef(false);
  const txCh = useRef(1);
  const seq = useRef(0);
  const rxRef = useRef(null);
  const rxTimer = useRef(null);
  const peers = useRef(new Map());
  const onLinkEvent = useRef(() => {});
  const ctxRef = useRef({});
  ctxRef.current = { channel, callout, roster: h.roster, hazard: h.hazard, mode: h.mode };

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      timers.current.forEach(clearTimeout);
      clearTimeout(rxTimer.current);
      stopCarrier.current?.();
      radio.close();
    };
  }, [radio]);

  const respond = useCallback((c) => {
    const ch = c.channel;
    let pool = [];
    if (ch === 1) pool = c.roster.filter((r) => r.type !== "truck");
    if (ch === 2) pool = c.roster.filter((r) => r.type === "pilot");
    if (ch === 3) pool = c.roster.filter((r) => r.type === "sheriff");
    let who;
    if (pool.length) who = pool[Math.floor(Math.random() * pool.length)].callsign;
    else if (ch === 3) who = "SHERIFF DISP";
    else if (ch === 4) who = "Corridor desk";
    else if (ch === 5) who = "OFFICE DISP";
    else who = null;
    if (!who) {
      h.addLog("SYSTEM", "sys", ch, `No units on ${RADIO_CHANNELS[ch - 1].name}. Add pilots by raising the load size, or request a deputy below.`);
      return;
    }
    const delay = 900 + Math.random() * 700;
    timers.current.push(setTimeout(async () => {
      if (!alive.current || txRef.current) return;
      let text = replyText(c.callout, c);
      if (ch === 3 && !pool.length) text = "Copy, Haulmaster. No deputy assigned yet — request an escort from the directory and we’ll roll one.";
      if (ch === 4) text = c.hazard ? "Copy. Low-clearance bulletin is active at MM 113. Use the Loop 338 route update." : "Copy, Haulmaster. Corridor is open, no holds posted.";
      busyRx.current = true;
      setState("rx"); setRxFrom(who);
      radio.squelch();
      h.addLog(who, "rx", ch, text);
      await radio.speak(Math.min(2.8, Math.max(1.2, text.length * 0.04)));
      if (!alive.current) return;
      radio.rogerBeep();
      busyRx.current = false;
      if (!txRef.current) setState("idle");
      setRxFrom("");
    }, delay));
  }, [h, radio]);

  const enableMic = useCallback(async () => {
    if (micRef.current === "ready" || micRef.current === "asking") return;
    if (!radio.micSupported()) { setMic("none"); return; }
    setMic("asking");
    try { await radio.enableMic(); setMic("ready"); }
    catch (e) { setMic(e?.name === "NotAllowedError" || e?.name === "SecurityError" ? "denied" : "none"); }
  }, [radio]);

  // If the browser already remembers permission, switch the microphone on quietly.
  useEffect(() => {
    let live = true;
    navigator.permissions?.query({ name: "microphone" })
      .then((p) => { if (live && p.state === "granted") enableMic(); })
      .catch(() => {});
    return () => { live = false; };
  }, [enableMic]);

  const finishRx = useCallback(() => {
    const r = rxRef.current;
    if (!r) return;
    rxRef.current = null;
    radio.endPlayback();
    radio.rogerBeep();
    busyRx.current = false;
    if (!txRef.current) setState("idle");
    setRxFrom("");
    const secs = ((performance.now() - r.start) / 1000).toFixed(1);
    h.addLog(r.name, "rx", r.ch, `Live voice (${secs}s)`);
  }, [h, radio]);
  const scheduleEnd = useCallback((wait) => {
    clearTimeout(rxTimer.current);
    rxTimer.current = setTimeout(finishRx, wait + radio.playbackLeft() * 1000 + 80);
  }, [finishRx, radio]);

  onLinkEvent.current = (ev) => {
    if (ev.kind === "ready") setLinkState("live");
    else if (ev.kind === "offline") setLinkState("offline");
    else if (ev.kind === "denied") setLinkState("denied");
    else if (ev.kind === "p") {
      peers.current.set(ev.sender, { name: ev.name || "Driver", ch: ev.ch, at: Date.now() });
      setPeerTick((t) => t + 1);
    } else if (ev.kind === "a" || ev.kind === "e") {
      if (ev.ch !== ctxRef.current.channel || txRef.current) return;
      peers.current.set(ev.sender, { name: ev.name || "Driver", ch: ev.ch, at: Date.now() });
      if (ev.kind === "a") {
        if (!rxRef.current) {
          if (busyRx.current) return;
          rxRef.current = { name: ev.name || "Driver", ch: ev.ch, start: performance.now() };
          busyRx.current = true;
          setState("rx"); setRxFrom(ev.name || "Driver");
          radio.squelch();
        }
        radio.playPcm(muDecode(ev.bytes));
        scheduleEnd(900);
      } else if (rxRef.current) scheduleEnd(0);
    }
  };

  // Join the convoy's live channel.
  useEffect(() => {
    if (!me) return undefined;
    const link = createLink({ me, name: myName, onEvent: (ev) => onLinkEvent.current(ev) });
    linkRef.current = link;
    setLinkState("connecting");
    link.start();
    return () => { link.stop(); if (linkRef.current === link) linkRef.current = null; };
  }, [me, myName]);

  // Let others see who is listening on which channel, and tidy the list as people drop off.
  useEffect(() => {
    if (linkState !== "live") return undefined;
    const ping = () => linkRef.current?.send(channel, "p", 0, new Uint8Array([1]));
    ping();
    const t1 = setInterval(ping, 8000);
    const t2 = setInterval(() => setPeerTick((t) => t + 1), 5000);
    return () => { clearInterval(t1); clearInterval(t2); };
  }, [linkState, channel]);

  const others = useMemo(() => {
    const now = Date.now();
    return [...peers.current.values()].filter((p) => p.ch === channel && now - p.at < 20000).map((p) => p.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel, peerTick]);
  const othersRef = useRef([]);
  othersRef.current = others;

  const startTx = useCallback(() => {
    if (txRef.current || busyRx.current) return;
    if (micRef.current === "off") { enableMic(); return; }
    if (micRef.current === "asking") return;
    txRef.current = true;
    txStart.current = performance.now();
    setState("tx");
    radio.ensure();
    radio.squelch();
    txCh.current = ctxRef.current.channel;
    liveTx.current = micRef.current === "ready" && linkStateRef.current === "live";
    if (liveTx.current) {
      seq.current = 0;
      radio.startCapture((f32) => linkRef.current?.send(txCh.current, "a", seq.current++, muEncode(f32)));
    } else stopCarrier.current = radio.startCarrier();
  }, [radio, enableMic]);

  const stopTx = useCallback(() => {
    if (!txRef.current) return;
    txRef.current = false;
    const wasLive = liveTx.current;
    if (wasLive) {
      radio.stopCapture();
      linkRef.current?.send(txCh.current, "e", seq.current++, new Uint8Array([1]));
    } else {
      stopCarrier.current?.();
      stopCarrier.current = null;
    }
    radio.rogerBeep();
    setState("idle");
    const secs = ((performance.now() - txStart.current) / 1000).toFixed(1);
    const c = ctxRef.current;
    const text = wasLive ? "Live voice" : CALLOUTS.find((o) => o.key === c.callout).text;
    h.addLog("HAUL-1 (you)", "tx", c.channel, `${text} (${secs}s)`);
    if (!wasLive || othersRef.current.length === 0) respond(c);
  }, [h, radio, respond]);

  useEffect(() => {
    const isTyping = (el) => el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
    const kd = (e) => {
      if (e.code !== "Space" || isTyping(e.target) || latchRef.current) return;
      const el = e.target;
      const ok = el === document.body || el.tagName === "CANVAS";
      if (!ok) return;
      e.preventDefault();
      if (!e.repeat) startTx();
    };
    const ku = (e) => { if (e.code === "Space" && txRef.current) { e.preventDefault(); stopTx(); } };
    const blur = () => stopTx();
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
    };
  }, [startTx, stopTx]);

  const ch = RADIO_CHANNELS[channel - 1];
  const pickChannel = (id) => { setChannel(id); radio.ensure(); radio.tick(); };
  const live = linkState === "live" && mic === "ready";
  const linkMsg = {
    connecting: "Connecting to the convoy channel…",
    live: "Connected. Voice is scrambled on your device before it is sent, and only unlocked convoy members can unscramble it.",
    offline: "We couldn’t reach the convoy channel. You can still practice; nobody else will hear you.",
    denied: "Your radio access was removed. Ask your company admin for a new PIN.",
  }[linkState];
  const lcd = state === "tx" ? "TRANSMITTING" : state === "rx" ? `RECEIVING · ${rxFrom}` : "STANDBY";

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <div className={`${panel} min-w-0 p-4 sm:p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="inline-flex items-center gap-2 rounded border border-ok/60 bg-ok/10 px-2 py-1 font-mono text-sm text-ok"><Unlock width="16" height="16" aria-hidden="true" /> RADIO UNLOCKED</p>
          <p className={`inline-flex items-center gap-2 rounded border px-2 py-1 font-mono text-sm ${linkState === "live" ? "border-sky/60 bg-sky/10 text-sky" : "border-ink-600 text-mist"}`}>
            <Lock width="16" height="16" aria-hidden="true" /> {linkState === "live" ? "SCRAMBLED · AES-256" : linkState === "connecting" ? "CONNECTING" : "NOT CONNECTED"}
          </p>
        </div>
        <p role="status" className="mt-2 text-sm text-mist">{linkMsg}</p>

        <div className="mt-4 rounded-lg border border-ink-600 bg-ink-950 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 font-mono">
            <span className="text-3xl font-medium text-amber">CH {channel}</span>
            <span className="text-lg text-bone">{ch.name}</span>
            <span aria-live="polite" className={`text-sm font-medium ${state === "tx" ? "text-amber" : state === "rx" ? "text-sky" : "text-mist"}`}>{lcd}</span>
          </div>
          <div className="mt-3"><Waveform radio={radio} mode={state} /></div>
          <p className="mt-3 font-mono text-sm text-mist">
            {linkState !== "live" ? "ON THIS CHANNEL · —" : others.length ? `ON THIS CHANNEL · ${others.join(", ")}` : "ON THIS CHANNEL · nobody else right now, so demo units will answer"}
          </p>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-ink-700 bg-ink-800 p-3">
          <Mic width="22" height="22" aria-hidden="true" className={mic === "ready" ? "text-ok" : "text-amber"} />
          <p className="min-w-0 flex-1 text-sm" role="status">
            {mic === "ready" && "Microphone on. Hold the button and speak; everyone on this channel hears you live."}
            {mic === "off" && "Turn on your microphone so the convoy can hear you. Until then you are in practice mode."}
            {mic === "asking" && "Waiting for you to allow the microphone in your browser…"}
            {mic === "denied" && "The microphone is blocked for this site. Allow it in your browser’s site settings, then try again. Until then you are in practice mode."}
            {mic === "none" && "This device has no usable microphone, so you can listen but only practice transmitting."}
          </p>
          {(mic === "off" || mic === "denied") && <button type="button" onClick={enableMic} className={btnPrimary + " min-h-11 px-4 text-sm"}>Turn on microphone</button>}
        </div>

        <div role="group" aria-label="Channel" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {RADIO_CHANNELS.map((c) => (
            <button key={c.id} type="button" aria-pressed={channel === c.id} onClick={() => pickChannel(c.id)}
              className={`min-h-14 rounded-md border px-2 py-2 text-left leading-tight ${channel === c.id ? "border-amber bg-amber text-ink-950" : "border-ink-600 bg-ink-800 hover:border-amber"}`}>
              <span className="block font-mono text-xs">CH {c.id}</span>
              <span className="block text-sm font-bold">{c.name}</span>
            </button>
          ))}
        </div>

        <div className="mt-5 grid items-end gap-4 sm:grid-cols-2">
          {live ? <p className="text-sm text-mist">Live voice is on: what you say goes straight to the channel.</p> : (
            <div className="grid gap-1.5">
              <label htmlFor="callout" className="text-sm font-semibold">Practice call-out</label>
              <select id="callout" value={callout} onChange={(e) => setCallout(e.target.value)} className={inputCls}>
                {CALLOUTS.map((o) => <option key={o.key} value={o.key}>{o.text}</option>)}
              </select>
            </div>
          )}
          <div className="grid gap-1.5">
            <label htmlFor="vol" className="text-sm font-semibold">Volume {vol}%</label>
            <input id="vol" type="range" min="0" max="100" value={vol} onChange={(e) => { const v = Number(e.target.value); setVol(v); radio.setVolume(v / 100); }} className="h-11 w-full accent-amber" />
          </div>
        </div>

        <div className="mt-6 grid place-items-center gap-3">
          <button
            type="button" data-ptt="1"
            aria-pressed={state === "tx"}
            aria-describedby="ptt-help"
            onPointerDown={(e) => { if (latch) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); startTx(); }}
            onPointerUp={() => { if (!latch) stopTx(); }}
            onPointerCancel={() => { if (!latch) stopTx(); }}
            onLostPointerCapture={() => { if (!latch) stopTx(); }}
            onClick={() => { if (latch) { if (txRef.current) stopTx(); else startTx(); } }}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => { if (!latch && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); if (!e.repeat) startTx(); } }}
            onKeyUp={(e) => { if (!latch && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); stopTx(); } }}
            className={`ptt grid size-44 select-none place-items-center rounded-full border-8 text-center font-display text-2xl font-black uppercase leading-none tracking-wide touch-none focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-sky ${state === "tx" ? "border-amber-hi bg-amber text-ink-950 shadow-[0_0_60px_rgba(255,184,28,.55)]" : "border-ink-600 bg-ink-800 text-bone hover:border-amber"}`}
          >
            <span className="grid justify-items-center gap-2"><Mic width="38" height="38" aria-hidden="true" />{state === "tx" ? "On air" : latch ? <>Tap<br />to talk</> : <>Hold<br />to talk</>}</span>
          </button>
          <p id="ptt-help" className="max-w-md text-center text-sm text-mist">
            {latch
              ? "Tap the button to start talking, tap again to send."
              : <>Press and hold the button, or hold <kbd className="rounded border border-ink-600 bg-ink-800 px-1.5 py-0.5 font-mono text-bone">Space</kbd> or <kbd className="rounded border border-ink-600 bg-ink-800 px-1.5 py-0.5 font-mono text-bone">Enter</kbd>. Release to send.</>}
          </p>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input type="checkbox" checked={latch} onChange={(e) => { stopTx(); setLatch(e.target.checked); }} className="size-5 accent-amber" />
            <span>Tap to talk, tap to send (no holding needed)</span>
          </label>
        </div>
      </div>

      <div className="grid min-w-0 content-start gap-5">
        <section className={`${panel} p-4`} aria-labelledby="roster-h">
          <h3 id="roster-h" className="font-display text-2xl font-bold uppercase tracking-wide">Convoy roster</h3>
          <ul className="mt-3 grid gap-2">
            {h.roster.map((r) => {
              const I = ROLE_ICON[r.type];
              return (
                <li key={r.id} className="flex items-start gap-3 rounded-md border border-ink-700 bg-ink-800 p-3">
                  <I width="22" height="22" aria-hidden="true" className={r.type === "sheriff" ? "mt-0.5 shrink-0 text-sky" : "mt-0.5 shrink-0 text-amber"} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-baseline justify-between gap-x-2"><span className="font-mono font-bold">{r.callsign}</span>
                      <span className={`font-mono text-xs ${r.status === "HOLDING" ? "text-alert" : "text-ok"}`}>{r.status}</span></p>
                    <p className="truncate text-sm text-bone">{r.name}</p>
                    <p className="text-xs text-mist">{r.role}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
        <section className={`${panel} flex max-h-80 flex-col`} aria-labelledby="log-h">
          <h3 id="log-h" className="border-b border-ink-700 px-4 py-3 font-display text-2xl font-bold uppercase tracking-wide">Transmission log</h3>
          <ol className="flex-1 space-y-2 overflow-y-auto p-3" aria-live="polite">
            {h.radioLog.map((l) => (
              <li key={l.id} className={`rounded border-l-4 bg-ink-800 p-2 text-sm ${l.kind === "tx" ? "border-l-amber" : l.kind === "rx" ? "border-l-sky" : "border-l-ink-600"}`}>
                <p className="font-mono text-xs text-mist"><time>{l.time}</time> · CH {l.channel} · <span className="text-bone">{l.who}</span></p>
                <p className="mt-0.5">{l.text}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}

export default function RadioModule() {
  const acct = useAccount();
  return (
    <section id="radio" aria-labelledby="radio-h" className="scroll-mt-28 border-t border-ink-700 bg-ink-950 py-14 md:py-20">
      <SectionHead n="03" id="radio-h" title="Convoy Escort & PTT Radio">
        Key up and talk live with the pilots and drivers in your convoy. Voice is scrambled on your device before it is sent, and access is unlocked per driver with a one-time PIN from your company admin. When nobody else is on a channel, demo units answer so you can practice.
      </SectionHead>
      {acct.user && acct.plan.state === "trial" && <PlanNotice className="mb-4" />}
      {acct.radioReady ? <Console /> : acct.radioPaid && acct.plan.state === "expired" ? <PlanNotice expired /> : <Gate />}
      {acct.isAdmin && <p className="mt-5 text-sm text-mist">Company admin: issue radio PINs and manage drivers in the <a href="#admin" className="font-semibold text-bone underline underline-offset-4 hover:text-amber">admin dashboard</a>.</p>}
    </section>
  );
}

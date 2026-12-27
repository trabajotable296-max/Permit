import { memo, useEffect, useRef, useState } from "react";
import Siren from "icon:siren";
import RouteIcon from "icon:route";
import Rotate from "icon:rotate-ccw";
import KeyIcon from "icon:key-round";
import Radio from "icon:radio-tower";
import Corridor3D from "./Corridor3D.jsx";
import CombinedMap from "./CombinedMap.jsx";
import { GoogleView, KeyDialog } from "./GoogleMap3D.jsx";
import { SectionHead, StatusBadge, btnGhost, btnPrimary, panel } from "./ui.jsx";
import { useHaul } from "./state.jsx";
import { fmtFtIn } from "./data.js";

const SOURCE_STYLE = {
  alert: "border-l-alert text-bone",
  warn: "border-l-amber text-bone",
  ok: "border-l-ok text-bone",
  info: "border-l-ink-600 text-bone",
};

const BridgeTable = memo(function BridgeTable({ bridges, load }) {
  const tons = Math.round(load.gvw / 2000);
  return (
    <div className={`${panel} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-700 px-4 py-3">
        <h3 className="font-display text-2xl font-bold uppercase tracking-wide">Bridge clearance &amp; weight status</h3>
        <p className="font-mono text-sm text-mist">Checked against {fmtFtIn(load.height)} tall · {tons} ton load</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <caption className="sr-only">Bridge clearance and weight status for each structure on the corridor</caption>
          <thead className="bg-ink-800 font-mono text-xs uppercase text-mist">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Structure</th>
              <th scope="col" className="px-3 py-3 font-medium">Posted clearance</th>
              <th scope="col" className="px-3 py-3 font-medium">Height margin</th>
              <th scope="col" className="px-3 py-3 font-medium">Weight rating</th>
              <th scope="col" className="px-3 py-3 font-medium">Load used</th>
              <th scope="col" className="px-4 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {bridges.map((b) => (
              <tr key={b.id} className={`border-t border-ink-700 ${b.status === "blocked" ? "bg-alert/10" : ""} ${!b.onRoute ? "opacity-70" : ""}`}>
                <th scope="row" className="px-4 py-3 font-semibold text-bone">
                  {b.name}
                  <span className="block font-mono text-xs font-normal text-mist">{b.corridor === "I-20" ? `I-20 · MM ${b.mm}` : "Loop 338 bypass"}</span>
                </th>
                <td className="px-3 py-3 font-mono">
                  {fmtFtIn(b.clearance)}
                  {b.hazardActive && <span className="block text-xs text-alert">was {fmtFtIn(b.clearance + 2.07)}</span>}
                </td>
                <td className={`px-3 py-3 font-mono ${b.hMargin < 0 ? "text-alert" : b.hMargin < 1 ? "text-amber" : "text-bone"}`}>
                  {b.hMargin >= 0 ? "+" : "−"}{fmtFtIn(Math.abs(b.hMargin))}
                </td>
                <td className="px-3 py-3 font-mono">{b.rating} tons</td>
                <td className={`px-3 py-3 font-mono ${b.util > 1 ? "text-alert" : b.util > 0.92 ? "text-amber" : "text-bone"}`}>{Math.round(b.util * 100)}%</td>
                <td className="px-4 py-3">
                  {b.status === "offroute" ? (
                    <StatusBadge status="offroute" label={b.bypassOnly ? "NOT ON ROUTE" : "BYPASSED"} />
                  ) : (
                    <StatusBadge status={b.status} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-ink-700 px-4 py-3 text-sm text-mist">Demonstration clearances and ratings — confirm each structure with TxDOT before moving a real load.</p>
    </div>
  );
});

export default function RouteModule() {
  const h = useHaul();
  const [hud, setHud] = useState({ speed: 0, mm: 98, state: "ROLLING", next: "—" });
  const [view, setView] = useState("live");
  const [gKey, setGKey] = useState("");
  const [dlg, setDlg] = useState(false);
  const [calc, setCalc] = useState({ running: false, msg: "", done: null });
  const timers = useRef([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const tons = Math.round(h.safeLoad.gvw / 2000);
  const loopBlocked = h.bridges.filter((b) => b.bypassOnly && b.rawStatus === "blocked");

  const reroute = () => {
    if (calc.running) return;
    const steps = [
      `Scanning ${h.bridges.length} structures on the corridor…`,
      `Checking weight ratings against ${tons} tons…`,
      `Scoring routes: I-20 · Loop 338 bypass · FM 1788…`,
    ];
    setCalc({ running: true, msg: steps[0], done: null });
    steps.slice(1).forEach((m, i) => timers.current.push(setTimeout(() => setCalc((c) => ({ ...c, msg: m })), 650 * (i + 1))));
    timers.current.push(setTimeout(() => {
      if (loopBlocked.length) {
        const w = loopBlocked[0];
        setCalc({ running: false, msg: "", done: { ok: false, text: `No safe bypass: ${w.name} only clears ${fmtFtIn(w.clearance)}. Hold the convoy and request a route survey.` } });
        h.addFeed("TxPROS", "warn", `Reroute not available — ${w.name} cannot clear this load. Convoy holding for route survey.`);
        return;
      }
      h.applyReroute();
      setCalc({ running: false, msg: "", done: { ok: true, text: "Loop 338 bypass selected — adds 8 miles, 0 conflicts. TxDPS has been updated and the convoy is moving onto the bypass." } });
    }, 650 * 3 + 250));
  };

  const reset = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setCalc({ running: false, msg: "", done: null });
    h.resetCorridor();
  };

  const pilots = { lead: h.ev.escorts.lead, rear: h.ev.escorts.rear, highPole: h.ev.escorts.highPole };
  const depUnits = h.deputies.map((d) => d.unit);
  const reroutedOk = h.mode === "loop338";

  return (
    <section id="route" aria-labelledby="route-h" className="scroll-mt-28 bg-ink-950 py-14 md:py-20">
      <SectionHead n="01" id="route-h" title="Route Map & Bridge Clearance Optimizer">
        Pecos → Midland along the I-20 Permian Basin corridor. Live Waze traffic and the TxPROS route sit on one map, or switch to the 3D simulation to orbit the scene and let the optimizer steer around trouble.
      </SectionHead>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Map view" className="inline-flex overflow-hidden rounded-md border border-ink-600">
              <button type="button" aria-pressed={view === "live"} onClick={() => setView("live")} className={`min-h-11 px-4 text-sm font-bold ${view === "live" ? "bg-amber text-ink-950" : "bg-ink-800 text-bone hover:text-amber"}`}>Live map + route</button>
              <button type="button" aria-pressed={view === "sim"} onClick={() => setView("sim")} className={`min-h-11 px-4 text-sm font-bold ${view === "sim" ? "bg-amber text-ink-950" : "bg-ink-800 text-bone hover:text-amber"}`}>3D simulation</button>
              <button type="button" aria-pressed={view === "google"} disabled={!gKey} onClick={() => setView("google")} className={`min-h-11 px-4 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50 ${view === "google" ? "bg-amber text-ink-950" : "bg-ink-800 text-bone enabled:hover:text-amber"}`}>Google 3D</button>
            </div>
            <button type="button" onClick={() => setDlg(true)} className={btnGhost + " min-h-11 text-sm"}>
              <KeyIcon width="16" height="16" aria-hidden="true" /> {gKey ? "Google Maps 3D connected · change key" : "Connect Google Maps 3D API Key"}
            </button>
          </div>

          <div className="relative h-[26rem] overflow-hidden rounded-xl border border-ink-700 sm:h-[34rem]">
            <div className={view === "sim" ? "h-full" : "invisible absolute inset-0"}>
              <Corridor3D mode={h.mode} hazard={h.hazard} bridges={h.bridges} load={h.safeLoad} pilots={pilots} deputies={depUnits} onHud={setHud} />
            </div>
            {view === "live" && (
              <div className="absolute inset-0"><CombinedMap mode={h.mode} hazard={h.hazard} bridges={h.bridges} hud={hud} /></div>
            )}
            {view === "google" && gKey && (
              <div className="h-full"><GoogleView apiKey={gKey} active mode={h.mode} /></div>
            )}
            {view === "sim" && h.hazard && !reroutedOk && (
              <div className="pointer-events-none absolute inset-x-0 top-14 mx-auto w-fit max-w-[92%] rounded-md border border-alert bg-ink-950/90 px-4 py-2 text-center font-display text-xl font-bold uppercase tracking-wide text-alert sm:top-3 sm:left-auto sm:right-3 sm:mx-0">
                Low clearance ahead — convoy holding
              </div>
            )}
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-ink-700 bg-ink-700 text-sm sm:grid-cols-4">
            {[
              ["Convoy", hud.state],
              ["Speed", `${hud.speed} mph`],
              ["Position", `I-20 MM ${hud.mm}`],
              ["Next structure", hud.next],
            ].map(([k, v]) => (
              <div key={k} className="bg-ink-900 px-3 py-2">
                <dt className="font-mono text-xs uppercase text-mist">{k}</dt>
                <dd className={`truncate font-mono text-base font-medium ${k === "Convoy" && hud.state === "HOLD" ? "text-alert" : "text-bone"}`}>{v}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={h.simulateHazard} disabled={h.hazard} className={btnGhost + " border-alert/60 text-alert hover:border-alert hover:text-alert"}>
              <Siren width="18" height="18" aria-hidden="true" /> Simulate Low Clearance Hazard
            </button>
            <button type="button" onClick={reroute} disabled={calc.running || reroutedOk} className={btnPrimary}>
              <RouteIcon width="18" height="18" aria-hidden="true" /> {calc.running ? "Calculating…" : reroutedOk ? "Rerouted via Loop 338" : "Calculate Safe Reroute & Update TxDPS"}
            </button>
            {(h.hazard || reroutedOk) && (
              <button type="button" onClick={reset} className={btnGhost}><Rotate width="18" height="18" aria-hidden="true" /> Reset corridor</button>
            )}
          </div>
          <div role="status" aria-live="polite" className="mt-3 min-h-6 text-base">
            {calc.running && <p className="font-mono text-amber">{calc.msg}</p>}
            {calc.done && <p className={calc.done.ok ? "font-semibold text-ok" : "font-semibold text-alert"}>{calc.done.text}</p>}
          </div>
        </div>

        <aside className={`${panel} flex max-h-[44rem] min-w-0 flex-col`} aria-labelledby="feed-h">
          <div className="flex items-center justify-between gap-2 border-b border-ink-700 px-4 py-3">
            <h3 id="feed-h" className="flex items-center gap-2 font-display text-2xl font-bold uppercase tracking-wide"><Radio width="20" height="20" aria-hidden="true" className="text-amber" /> TxDPS live feed</h3>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-ok"><span className="size-2 animate-pulse rounded-full bg-ok" aria-hidden="true" /> LINKED</span>
          </div>
          <ol className="flex-1 space-y-2 overflow-y-auto p-3" aria-live="polite">
            {h.feed.map((f) => (
              <li key={f.id} className={`rounded-md border-l-4 bg-ink-800 p-3 ${SOURCE_STYLE[f.level]} ${f.seed ? "" : "feed-new"}`}>
                <p className="flex items-center justify-between gap-2 font-mono text-xs text-mist">
                  <span className="font-medium text-amber">{f.source}</span>
                  <time>{f.time}</time>
                </p>
                <p className="mt-1 text-sm leading-snug">{f.text}</p>
              </li>
            ))}
          </ol>
        </aside>
      </div>

      <div className="mt-6"><BridgeTable bridges={h.bridges} load={h.safeLoad} /></div>
      <KeyDialog open={dlg} onOpenChange={setDlg} onConnect={(k) => { setGKey(k); setView("google"); h.addFeed("TxPROS", "ok", "Google Maps 3D key connected. Real terrain view available."); }} />
    </section>
  );
}

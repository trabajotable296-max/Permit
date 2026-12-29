import { useMemo, useState } from "react";
import Search from "icon:search";
import Shield from "icon:shield";
import Pin from "icon:map-pin";
import { SectionHead, StatusBadge, btnGhost, btnPrimary, inputCls, panel } from "./ui.jsx";
import { useHaul } from "./state.jsx";
import { COUNTIES, REGIONS } from "./data.js";

const LEVEL = { clear: "clear", caution: "caution", restricted: "blocked" };
const LEVEL_LABEL = { clear: "NO ADVISORY", caution: "CAUTION", restricted: "RESTRICTED" };

export default function SheriffModule() {
  const h = useHaul();
  const [q, setQ] = useState("");
  const [region, setRegion] = useState("all");
  const [level, setLevel] = useState("all");
  const [i20, setI20] = useState(false);

  // live advisory overrides from the 3D route module
  const list = useMemo(() => COUNTIES.map((c) => {
    if (c.id !== "ector") return c;
    if (h.hazard && h.mode === "i20") return { ...c, level: "restricted", live: true, advisory: "LIVE: low-clearance report at the Grandview Ave / UPRR overpass (I-20 MM 113) — posted 14′ 10″. Hold or divert to Loop 338." };
    if (h.mode === "loop338") return { ...c, level: "caution", live: true, advisory: "LIVE: convoy diverted onto Loop 338. A deputy is recommended at the US-385 signal crossing." };
    return c;
  }), [h.hazard, h.mode]);

  const shown = list.filter((c) => {
    const s = q.trim().toLowerCase();
    if (s && ![c.county, c.seat, c.advisory, c.deputy, c.unit].join(" ").toLowerCase().includes(s)) return false;
    if (region !== "all" && c.region !== region) return false;
    if (level !== "all" && c.level !== level) return false;
    if (i20 && !c.onI20) return false;
    return true;
  });

  return (
    <section id="sheriff" aria-labelledby="sheriff-h" className="scroll-mt-28 border-t border-ink-700 bg-ink-950 py-14 md:py-20">
      <SectionHead n="05" id="sheriff-h" title="County Sheriff Escort Directory">
        Ten Texas county sheriff’s offices with live bridge advisories. Request an escort and the deputy joins your convoy roster, the 3D scene and the quote.
      </SectionHead>

      <form role="search" onSubmit={(e) => e.preventDefault()} className={`${panel} grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto] lg:items-end`}>
        <div className="grid gap-1.5">
          <label htmlFor="s-q" className="text-sm font-semibold">Search county, seat or advisory</label>
          <div className="relative">
            <Search width="18" height="18" aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mist" />
            <input id="s-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ector, Odessa, bridge…" className={inputCls + " pl-10"} />
          </div>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="s-region" className="text-sm font-semibold">Region</label>
          <select id="s-region" value={region} onChange={(e) => setRegion(e.target.value)} className={inputCls}>
            <option value="all">All regions</option>
            {REGIONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="s-level" className="text-sm font-semibold">Bridge advisory</label>
          <select id="s-level" value={level} onChange={(e) => setLevel(e.target.value)} className={inputCls}>
            <option value="all">Any level</option>
            <option value="clear">No advisory</option>
            <option value="caution">Caution</option>
            <option value="restricted">Restricted</option>
          </select>
        </div>
        <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md border border-ink-600 bg-ink-800 px-3 has-[:checked]:border-amber">
          <input type="checkbox" checked={i20} onChange={(e) => setI20(e.target.checked)} className="size-5 accent-amber" /> On I-20 corridor
        </label>
      </form>

      <p role="status" className="mt-4 font-mono text-sm text-mist">{shown.length} of {list.length} offices shown · {h.deputies.length} {h.deputies.length === 1 ? "deputy" : "deputies"} on your roster</p>

      {shown.length === 0 ? (
        <div className={`${panel} mt-4 p-8 text-center`}>
          <p className="text-lg">No offices match those filters.</p>
          <button type="button" className={btnGhost + " mt-4"} onClick={() => { setQ(""); setRegion("all"); setLevel("all"); setI20(false); }}>Clear filters</button>
        </div>
      ) : (
        <ul className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((c) => {
            const d = h.dispatched[c.id];
            return (
              <li key={c.id} className={`${panel} flex min-w-0 flex-col p-4 ${d ? "border-amber" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-2xl font-extrabold uppercase leading-none tracking-wide">{c.county}</h3>
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-mist"><Pin width="14" height="14" aria-hidden="true" /> {c.seat} · {c.region}{c.onI20 ? " · I-20" : ""}</p>
                  </div>
                  <StatusBadge status={LEVEL[c.level]} label={LEVEL_LABEL[c.level]} />
                </div>
                <p className="mt-3 flex-1 text-sm leading-snug">
                  {c.live && <span className="mr-1.5 rounded bg-alert px-1.5 py-0.5 font-mono text-xs font-bold text-ink-950">LIVE</span>}
                  {c.advisory}
                </p>
                <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-ink-700 pt-3 text-sm">
                  <div><dt className="font-mono text-xs uppercase text-mist">Assigned deputy</dt><dd>{c.deputy}</dd></div>
                  <div><dt className="font-mono text-xs uppercase text-mist">Unit · ETA</dt><dd className="font-mono">{c.unit} · {c.eta} min</dd></div>
                </dl>
                {d ? (
                  <div className="mt-3 grid gap-2">
                    <p role="status" className="flex items-center gap-2 text-sm font-semibold text-ok"><Shield width="16" height="16" aria-hidden="true" /> Dispatched — {c.deputy} is on your roster</p>
                    <button type="button" className={btnGhost + " min-h-11 text-sm"} onClick={() => h.releaseSheriff(c)}>Release deputy</button>
                  </div>
                ) : (
                  <button type="button" className={btnPrimary + " mt-3"} onClick={() => h.requestSheriff(c)}>Request Escort (Sample)</button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 text-sm text-mist">Sample data. Deputies, units and ETAs are examples only. Requesting an escort here does not contact any sheriff’s office. Call the county directly to arrange a real escort.</p>
    </section>
  );
}

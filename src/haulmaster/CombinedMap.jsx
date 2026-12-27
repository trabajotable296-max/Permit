import { useEffect, useRef, useState } from "react";
import ExternalLink from "icon:external-link";
import Copy from "icon:copy";
import Check from "icon:check";
import Layers from "icon:layers";
import Navigation from "icon:navigation";
import { track } from "./track.js";
import { DIVERGE_X, REJOIN_X, ROUTE_NAMES, ROUTE_MILES, fmtFtIn } from "./data.js";

// Waze live traffic map centred on the Pecos → Midland corridor.
const WAZE_EMBED = "https://embed.waze.com/iframe?zoom=8&lat=31.75&lon=-102.8&pin=0";
const WAZE_LIVE = "https://www.waze.com/live-map?zoom=8&lat=31.75&lon=-102.8";
const WAZE_DRIVE = "https://waze.com/ul?ll=31.9973,-102.0779&navigate=yes";

const googleEmbed = (type, bypass) =>
  `https://maps.google.com/maps?saddr=Pecos,+TX&daddr=${bypass ? "Odessa,+TX+to:" : ""}Midland,+TX&t=${type}&z=8&output=embed`;
const GOOGLE_OPEN = "https://www.google.com/maps/dir/?api=1&origin=Pecos,+TX&destination=Midland,+TX&travelmode=driving";
const APPLE_OPEN = "https://maps.apple.com/?saddr=Pecos,+TX&daddr=Midland,+TX&dirflg=d";
const BASES = [
  { id: "m", label: "Default", hint: "Roads and towns" },
  { id: "k", label: "Satellite", hint: "Aerial photos" },
  { id: "p", label: "Terrain", hint: "Hills and relief" },
  { id: "waze", label: "Live traffic", hint: "Waze incidents" },
];
const chip = "inline-flex min-h-11 shrink-0 items-center gap-2 rounded px-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber";

const wazeLink = (lat, lon) => `https://waze.com/ul?ll=${lat},${lon}&navigate=yes`;
const STOPS = [
  ["Start · Pecos", 31.4229, -103.4932],
  ["Via · Monahans", 31.5943, -102.8927],
  ["Via · Odessa (Loop 338 bypass point)", 31.8457, -102.3676],
  ["Finish · Midland", 31.9973, -102.0779],
];

const X_MIN = -75;
const X_MAX = 80;
const pct = (x) => `${Math.min(100, Math.max(0, ((x - X_MIN) / (X_MAX - X_MIN)) * 100))}%`;
const xFromMm = (mm) => (mm - 88) * 1.4;

const DOT = {
  clear: "bg-ok border-ink-950",
  caution: "bg-amber border-ink-950",
  blocked: "bg-alert border-ink-950",
  offroute: "bg-ink-700 border-mist",
};

export default function CombinedMap({ mode, hazard, bridges, hud }) {
  const bypass = mode === "loop338";
  const [base, setBase] = useState("m");
  const [layers, setLayers] = useState({ route: true, bridges: true });
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    const onDown = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); };
  }, [open]);
  const [copied, setCopied] = useState(false);
  const toggle = (k) => setLayers((l) => ({ ...l, [k]: !l[k] }));
  const onRoute = bridges.filter((b) => b.onRoute);
  const blocked = onRoute.filter((b) => b.status === "blocked").length;
  const tight = onRoute.filter((b) => b.status === "caution").length;
  const summary = `Route ${bypass ? "via the Loop 338 bypass" : "along I-20"}, Pecos to Midland. Convoy at mile marker ${hud.mm}. ${blocked} blocked and ${tight} tight structures on this route.`;
  const routeText = () => {
    const key = bypass ? "loop338" : "i20";
    const lines = [
      "TEXAS HAULMASTER — ROUTE FOR WAZE",
      `Route: ${ROUTE_NAMES[key]} (${ROUTE_MILES[key]} mi)`,
      "",
      "Waze takes one destination at a time. Open these in order, one leg each:",
      ...STOPS.filter((st, i) => bypass || i !== 2).map((st, i) => `${i + 1}. ${st[0]}: ${wazeLink(st[1], st[2])}`),
      "",
      "Structures to watch on this route:",
      ...bridges.filter((b) => b.onRoute).map((b) => `- MM ${b.mm} ${b.name} — clearance ${fmtFtIn(b.hazardActive && b.hazardClearance ? b.hazardClearance : b.clearance)} (${b.status})`),
      "",
      "Stop locations are approximate; confirm against your TxPROS permit route.",
    ];
    return lines.join("\n");
  };
  const copyRoute = async () => {
    track("route_copy");
    const text = routeText();
    try { await navigator.clipboard.writeText(text); } catch {
      const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } catch { /* ignore */ }
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };
  const convoyX = Math.min(X_MAX, Math.max(X_MIN, xFromMm(hud.mm)));

  return (
    <div className="flex h-full flex-col bg-ink-900">
      <div className="flex shrink-0 items-center gap-2 overflow-x-auto bg-ink-950 p-2">
        <a href={WAZE_DRIVE} target="_blank" rel="noopener noreferrer" className={`${chip} bg-amber text-ink-950 hover:bg-bone`}>
          <Navigation width="16" height="16" aria-hidden="true" /> Drive in Waze
        </a>
        <button type="button" onClick={copyRoute} className={`${chip} border border-ink-600 text-bone hover:text-amber`}>
          {copied ? <Check width="16" height="16" aria-hidden="true" /> : <Copy width="16" height="16" aria-hidden="true" />} Copy route to Waze
        </button>
        <a href={GOOGLE_OPEN} target="_blank" rel="noopener noreferrer" className={`${chip} border border-ink-600 text-bone hover:text-amber`}>
          <ExternalLink width="16" height="16" aria-hidden="true" /> Google Maps
        </a>
        <a href={APPLE_OPEN} target="_blank" rel="noopener noreferrer" className={`${chip} border border-ink-600 text-bone hover:text-amber`}>
          <ExternalLink width="16" height="16" aria-hidden="true" /> Apple Maps
        </a>
        <a href={WAZE_LIVE} target="_blank" rel="noopener noreferrer" className={`${chip} border border-ink-600 text-bone hover:text-amber`}>
          <ExternalLink width="16" height="16" aria-hidden="true" /> Waze map
        </a>
        <span role="status" className="shrink-0 text-sm text-ok empty:hidden">{copied ? "Route copied" : ""}</span>
      </div>

      <div className="relative min-h-0 flex-1">
        <iframe
          key={base + String(bypass)}
          title={base === "waze" ? "Waze live traffic map of the I-20 corridor between Pecos and Midland" : "Road map from Pecos to Midland"}
          src={base === "waze" ? WAZE_EMBED : googleEmbed(base, bypass)}
          loading="lazy"
          allow="geolocation"
          className="absolute inset-0 block h-full w-full border-0"
        />

        <div ref={menuRef} className="absolute right-2 top-2">
          <button
            type="button"
            aria-expanded={open}
            aria-controls="map-layers-panel"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex min-h-11 items-center gap-2 rounded-md bg-paper px-3 text-sm font-bold text-paper-ink shadow-lg ring-1 ring-black/20 hover:bg-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber"
          >
            <Layers width="18" height="18" aria-hidden="true" /> Layers
          </button>
          {open && (
            <div id="map-layers-panel" className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-1rem)] rounded-lg bg-paper p-3 text-paper-ink shadow-2xl ring-1 ring-black/20">
              <fieldset>
                <legend className="mb-2 text-xs font-bold uppercase tracking-wide">Map type</legend>
                <div className="grid grid-cols-2 gap-2">
                  {BASES.map((b) => (
                    <label key={b.id} className={`flex min-h-14 cursor-pointer flex-col justify-center rounded-md border-2 px-3 py-1 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink-950 ${base === b.id ? "border-ink-950 bg-bone" : "border-transparent bg-white/60 hover:border-ink-600"}`}>
                      <input type="radio" name="map-base" value={b.id} checked={base === b.id} onChange={() => setBase(b.id)} className="sr-only" />
                      <span className="text-sm font-bold">{b.label}</span>
                      <span className="text-xs">{b.hint}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset className="mt-3">
                <legend className="mb-1 text-xs font-bold uppercase tracking-wide">Details</legend>
                {[["route", "Planned route strip"], ["bridges", "Bridges and clearances"]].map(([key, label]) => (
                  <label key={key} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" checked={layers[key]} onChange={() => toggle(key)} className="size-4 accent-ink-950" /> {label}
                  </label>
                ))}
              </fieldset>
            </div>
          )}
        </div>

        <div className="pointer-events-none absolute inset-x-2 bottom-2 flex flex-col gap-2">
          {hazard && !bypass && (
            <p className="rounded-md border border-alert bg-ink-950/95 px-3 py-2 text-center font-display text-lg font-bold uppercase tracking-wide text-alert">
              Low clearance ahead — convoy holding
            </p>
          )}
      {layers.route && (
      <div className="rounded-lg border border-ink-600 bg-ink-950/95 px-4 pb-3 pt-2 shadow-xl">
        <div className="flex items-center justify-between gap-3 font-mono text-xs text-bone">
          <span className="font-medium text-amber">Planned route</span>
          <span className="truncate">{bypass ? "I-20 → Loop 338 bypass → I-20" : "I-20 East"} · {hud.state}</span>
        </div>

        <div role="img" aria-label={summary} className="relative mx-3 mt-3 h-14">
          {/* bypass arc */}
          <div
            className={`absolute top-1 h-6 rounded-t-full border-x-4 border-t-4 ${bypass ? "border-amber" : "border-dashed border-ink-600"}`}
            style={{ left: pct(DIVERGE_X), width: `calc(${pct(REJOIN_X)} - ${pct(DIVERGE_X)})` }}
          />
          {/* main road */}
          <div className="absolute inset-x-0 top-7 h-1.5 rounded bg-ink-600" />
          <div className="absolute top-7 h-1.5 rounded bg-amber" style={{ left: 0, width: pct(convoyX) }} />
          {/* structures */}
          {layers.bridges && bridges.map((b) => (
            <span
              key={b.id}
              className={`absolute size-4 -translate-x-1/2 rounded-full border-2 ${DOT[b.status] || DOT.clear} ${b.hazardActive && b.onRoute ? "animate-pulse" : ""}`}
              style={{ left: pct(b.x), top: b.bypassOnly ? "0.25rem" : "1.625rem" }}
            />
          ))}
          {/* convoy */}
          <span className="absolute top-[1.375rem] size-6 -translate-x-1/2 rounded-sm border-2 border-ink-950 bg-bone" style={{ left: pct(convoyX) }} />
          <span className="absolute bottom-0 left-0 font-mono text-xs text-bone">Pecos</span>
          <span className="absolute bottom-0 right-0 font-mono text-xs text-bone">Midland</span>
          <span className="absolute bottom-0 -translate-x-1/2 font-mono text-xs text-amber" style={{ left: pct(Math.min(convoyX, X_MAX - 12)) }}>MM {hud.mm}</span>
        </div>

        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-bone">
          <span><span className="mr-1 inline-block size-2.5 rounded-full bg-ok" aria-hidden="true" />Clear</span>
          <span><span className="mr-1 inline-block size-2.5 rounded-full bg-amber" aria-hidden="true" />Tight</span>
          <span><span className="mr-1 inline-block size-2.5 rounded-full bg-alert" aria-hidden="true" />Blocked</span>
          <span><span className="mr-1 inline-block size-2.5 rounded-full border border-mist bg-ink-700" aria-hidden="true" />Not on route</span>
        </p>
      </div>
      )}
        </div>
      </div>
    </div>
  );
}

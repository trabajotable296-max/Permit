import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  COUNTIES, PILOT_NAMES, ROUTE_MILES, ROUTE_NAMES, bridgeStatus, BRIDGES,
  computeFees, evaluateLoad, fmtFtIn, parseLoad,
} from "./data.js";

const Ctx = createContext(null);
export const useHaul = () => useContext(Ctx);

const clock = () => new Date().toLocaleTimeString("en-GB", { hour12: false });

const SEED_FEED = [
  { id: "s3", time: "06:41:12", source: "Corridor desk", level: "info", text: "I-20 EB MM 40–140 open. Wind advisory: gusts to 28 mph — high-profile loads use caution.", seed: true },
  { id: "s2", time: "06:18:40", source: "Traffic desk", level: "info", text: "Permian Basin oversize/overweight corridor reports normal traffic. No active closures on Loop 338.", seed: true },
  { id: "s1", time: "05:55:03", source: "Haulmaster", level: "ok", text: "Haulmaster link established. Corridor monitor armed for Pecos → Midland.", seed: true },
];

const ROUTINE = [
  { source: "Corridor desk", level: "info", text: "Sample: normal flow on I-20 between MM 126 and MM 140." },
  { source: "Traffic desk", level: "info", text: "Pavement temperature 94°F near Monahans — no restrictions on heavy haul." },
  { source: "Corridor desk", level: "info", text: "Odessa weigh station open. No oversize holds posted." },
  { source: "Haulmaster", level: "ok", text: "Sample corridor data refreshed for the Permian Basin." },
];

export function HaulProvider({ children }) {
  // ----- load & compliance -----
  const [loadInput, setLoadInput] = useState({ width: "14", height: "15.5", length: "105", gvw: "262000" });
  const load = useMemo(() => parseLoad(loadInput), [loadInput]);
  const ev = useMemo(() => evaluateLoad(load), [load]);
  const fees = useMemo(() => computeFees(load, ev), [load, ev]);
  const setLoadField = useCallback((k, v) => setLoadInput((p) => ({ ...p, [k]: v })), []);

  // safe numbers for 3D / quote
  const safeLoad = useMemo(() => {
    const f = (v, d, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
    return {
      width: f(load.width, 8.5, 6, 20),
      height: f(load.height, 13.5, 8, 21),
      length: f(load.length, 60, 25, 200),
      gvw: f(load.gvw, 80000, 10000, 500000),
    };
  }, [load]);

  // ----- feed & radio log -----
  const [feed, setFeed] = useState(SEED_FEED);
  const idRef = useRef(0);
  const nextId = () => `e${++idRef.current}`;
  const addFeed = useCallback((source, level, text) => {
    setFeed((p) => [{ id: nextId(), time: clock(), source, level, text }, ...p].slice(0, 40));
  }, []);
  const [radioLog, setRadioLog] = useState([
    { id: "r0", time: clock(), who: "SYSTEM", kind: "sys", channel: 1, text: "Convoy radio ready. Sign in and enter your admin PIN to transmit." },
  ]);
  const addLog = useCallback((who, kind, channel, text) => {
    setRadioLog((p) => [{ id: nextId(), time: clock(), who, kind, channel, text }, ...p].slice(0, 60));
  }, []);

  useEffect(() => {
    let i = 0;
    const t = setInterval(() => {
      const r = ROUTINE[i++ % ROUTINE.length];
      addFeed(r.source, r.level, r.text);
    }, 45000);
    return () => clearInterval(t);
  }, [addFeed]);

  // ----- route / hazard -----
  const [mode, setMode] = useState("i20");
  const [hazard, setHazard] = useState(false);
  const [rerouteCount, setRerouteCount] = useState(0);
  const miles = ROUTE_MILES[mode];
  const routeName = ROUTE_NAMES[mode];

  const simulateHazard = useCallback(() => {
    setHazard(true);
    addFeed("Traffic desk", "alert", "LOW CLEARANCE: Grandview Ave / UPRR overpass (I-20 MM 113, Odessa) now posted 14′ 10″ — debris strike damage to the girder.");
    addLog("Corridor desk", "sys", 4, "Hazard bulletin: low clearance at MM 113. Oversize loads over 14′ 10″ hold east of Monahans.");
  }, [addFeed, addLog]);

  const applyReroute = useCallback(() => {
    setMode("loop338");
    setRerouteCount((c) => c + 1);
    const ref = `RT-${Math.floor(10000 + Math.random() * 89999)}`;
    addFeed("Haulmaster", "info", "Reroute calculated: I-20 MM 98 → Loop 338 bypass → I-20 MM 125 (+8 mi).");
    setTimeout(() => {
      addFeed("Corridor desk", "ok", `Route update logged (ref ${ref}). Loop 338 bypass selected for the convoy.`);
    }, 1400);
    addLog("Corridor desk", "sys", 4, "Route update received: convoy diverting to Loop 338 bypass. Odessa units standing by.");
  }, [addFeed, addLog]);

  const resetCorridor = useCallback(() => {
    setHazard(false);
    setMode("i20");
    addFeed("Haulmaster", "info", "Corridor reset: primary I-20 route restored, hazard cleared.");
  }, [addFeed]);

  const bridges = useMemo(() => BRIDGES.map((b) => bridgeStatus(b, safeLoad, hazard, mode)), [safeLoad, hazard, mode]);

  // ----- operator & permit -----
  const [operator, setOperator] = useState({ name: "", company: "", usdot: "", plate: "", plateState: "TX", insurance: "", phone: "" });
  const [permit, setPermit] = useState(null);
  const issuePermit = useCallback((payMethod) => {
    const num = `TXH-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 899999)}`;
    const issued = new Date();
    const valid = new Date(issued.getTime() + 5 * 24 * 3600 * 1000);
    const p = {
      number: num, issued, valid, payMethod,
      load: { ...load }, ev, fees, operator: { ...operator },
      route: routeName, miles,
    };
    setPermit(p);
    addFeed("Haulmaster", "ok", `Permit ${num} issued for ${operator.company || operator.name || "owner-operator"} — ${ev.permitClass}.`);
    return p;
  }, [load, ev, fees, operator, routeName, miles, addFeed]);

  // ----- sheriff deputies -----
  const [dispatched, setDispatched] = useState({});
  const requestSheriff = useCallback((c) => {
    setDispatched((p) => (p[c.id] ? p : { ...p, [c.id]: { eta: c.eta, at: clock() } }));
    addFeed("SHERIFF", "ok", `${c.county} Sheriff's Office dispatched ${c.deputy} (${c.unit}) to escort the convoy — ETA ${c.eta} min.`);
    addLog(`${c.unit} · ${c.county.replace(" County", "")} SO`, "sys", 3, `${c.deputy} added to the convoy roster. ETA ${c.eta} min.`);
  }, [addFeed, addLog]);
  const releaseSheriff = useCallback((c) => {
    setDispatched((p) => {
      const n = { ...p };
      delete n[c.id];
      return n;
    });
    addFeed("SHERIFF", "info", `${c.county} deputy ${c.unit} released from the convoy.`);
  }, [addFeed]);
  const deputies = useMemo(() => COUNTIES.filter((c) => dispatched[c.id]), [dispatched]);

  // ----- roster (derived) -----
  const holding = hazard && mode === "i20";
  const roster = useMemo(() => {
    const status = holding ? "HOLDING" : "ROLLING";
    const list = [
      { id: "truck", callsign: "HAUL-1", role: "Heavy haul · " + (ev.permitClass), name: operator.name || "Owner-operator", type: "truck", status },
    ];
    if (ev.escorts.lead) list.push({ id: "lead", callsign: "PILOT-1", role: "Lead pilot" + (ev.escorts.highPole ? " · height pole" : ""), name: PILOT_NAMES.lead, type: "pilot", status });
    if (ev.escorts.rear) list.push({ id: "rear", callsign: "PILOT-2", role: "Rear pilot", name: PILOT_NAMES.rear, type: "pilot", status });
    deputies.forEach((c) => list.push({ id: `dep-${c.id}`, callsign: c.unit, role: `Sheriff escort · ${c.county}`, name: c.deputy, type: "sheriff", status: `ETA ${dispatched[c.id].eta} MIN`, countyId: c.id }));
    return list;
  }, [ev, operator.name, deputies, dispatched, holding]);

  // ----- saved preferences (applied from / snapshotted for a signed-in account) -----
  const [radioPrefs, setRadioPrefs] = useState({ channel: 1, vol: 60 });
  const [prefsVersion, setPrefsVersion] = useState(0);
  const applyPrefs = useCallback((p) => {
    if (!p || typeof p !== "object") return false;
    const str = (o, keys) => Object.fromEntries(keys.filter((k) => o && o[k] != null).map((k) => [k, String(o[k]).slice(0, 80)]));
    if (p.load) setLoadInput((prev) => ({ ...prev, ...str(p.load, ["width", "height", "length", "gvw"]) }));
    if (p.operator) setOperator((prev) => ({ ...prev, ...str(p.operator, ["name", "company", "usdot", "plate", "plateState", "insurance", "phone"]) }));
    if (p.radio) {
      const channel = Number(p.radio.channel);
      const vol = Number(p.radio.vol);
      setRadioPrefs({ channel: channel >= 1 && channel <= 5 ? channel : 1, vol: vol >= 0 && vol <= 100 ? vol : 60 });
    }
    setPrefsVersion((v) => v + 1);
    return true;
  }, []);
  const tuneRadio = useCallback((channel) => {
    setRadioPrefs((p) => ({ ...p, channel: channel >= 1 && channel <= 5 ? channel : 1 }));
    setPrefsVersion((v) => v + 1);
  }, []);
  const snapshotPrefs = useCallback(() => ({ load: { ...loadInput }, operator: { ...operator }, radio: { ...radioPrefs } }), [loadInput, operator, radioPrefs]);

  const value = {
    applyPrefs, snapshotPrefs, tuneRadio, radioPrefs, setRadioPrefs, prefsVersion,
    loadInput, load, safeLoad, ev, fees, setLoadField,
    feed, addFeed, radioLog, addLog,
    mode, hazard, miles, routeName, simulateHazard, applyReroute, resetCorridor, rerouteCount, bridges, holding,
    operator, setOperator, permit, issuePermit,
    dispatched, requestSheriff, releaseSheriff, deputies,
    roster,
    summary: `${fmtFtIn(safeLoad.width)} W × ${fmtFtIn(safeLoad.height)} H × ${Math.round(safeLoad.length)}′ L · ${Math.round(safeLoad.gvw).toLocaleString("en-US")} lb`,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

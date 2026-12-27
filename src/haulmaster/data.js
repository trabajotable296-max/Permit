// Shared reference data and calculations for Texas Haulmaster.
// All figures are DEMONSTRATION values — confirm against TxDMV / TxDOT before moving a real load.

export const FT = 0.12; // world units per foot in the 3D corridor

export const LEGAL = { width: 8.5, height: 14, length: 65, gvw: 80000 };
export const SUPERHEAVY_LBS = 254300;
export const MAX_PERMIT = { width: 20, height: 21, length: 200, gvw: 500000 };

export const ROUTE_MILES = { i20: 96, loop338: 104 };
export const ROUTE_NAMES = {
  i20: "I-20 East · Pecos → Midland",
  loop338: "I-20 → Loop 338 bypass → I-20 · Pecos → Midland",
};

export const DIVERGE_X = 16;
export const REJOIN_X = 50;
export const HAZARD_BRIDGE_ID = "b4";

export const mmFromX = (x) => Math.round(88 + x / 1.4);
export const i20Z = (x) => 3 * Math.sin(x / 22);
export const bypassZ = (x) => {
  if (x <= DIVERGE_X || x >= REJOIN_X) return i20Z(x);
  const t = (x - DIVERGE_X) / (REJOIN_X - DIVERGE_X);
  return i20Z(x) + 17 * Math.pow(Math.sin(Math.PI * t), 1.5);
};

export const BRIDGES = [
  { id: "b1", name: "FM 1450 Overpass · Pecos", corridor: "I-20", mm: 41, x: -65.8, clearance: 18.2, rating: 150 },
  { id: "b2", name: "Toyah Creek Bridge · Pecos River", corridor: "I-20", mm: 52, x: -50.4, clearance: 17.8, rating: 140 },
  { id: "b3", name: "TX-18 Overpass · Monahans", corridor: "I-20", mm: 80, x: -11.2, clearance: 17.4, rating: 165 },
  { id: "b4", name: "Grandview Ave / UPRR Overpass · Odessa", corridor: "I-20", mm: 113, x: 35, clearance: 16.9, hazardClearance: 14.83, rating: 170, bypassed: true },
  { id: "b5", name: "Loop 250 Interchange · Midland West", corridor: "I-20", mm: 129, x: 57.4, clearance: 17.1, rating: 185 },
  { id: "b6", name: "Cotton Flat Rd Overpass · Midland East", corridor: "I-20", mm: 136, x: 67.2, clearance: 18.5, rating: 200 },
  { id: "l1", name: "Loop 338 @ US-385 (Andrews Hwy)", corridor: "Loop 338", mm: 0, x: 26, clearance: 17.6, rating: 175, bypassOnly: true },
  { id: "l2", name: "Loop 338 @ UPRR Spur Overpass", corridor: "Loop 338", mm: 0, x: 41, clearance: 16.7, rating: 160, bypassOnly: true },
];

export const bridgeZ = (b) => (b.corridor === "Loop 338" ? bypassZ(b.x) : i20Z(b.x));

// ---------- formatting ----------
export function fmtFtIn(ft) {
  if (!Number.isFinite(ft)) return "—";
  let f = Math.floor(ft + 1e-9);
  let inch = Math.round((ft - f) * 12);
  if (inch === 12) { f += 1; inch = 0; }
  return `${f}′ ${inch}″`;
}
export const fmtMoney = (n) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
export const fmtMoney0 = (n) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
export const fmtLbs = (n) => `${Math.round(n).toLocaleString("en-US")} lb`;

// ---------- load evaluation ----------
export function parseLoad(input) {
  const n = (v) => {
    const x = parseFloat(String(v).replace(/,/g, ""));
    return Number.isFinite(x) ? x : NaN;
  };
  return { width: n(input.width), height: n(input.height), length: n(input.length), gvw: n(input.gvw) };
}

const FIELD_DEFS = [
  { key: "width", label: "Width", unit: "ft", legal: LEGAL.width, max: MAX_PERMIT.width },
  { key: "height", label: "Height", unit: "ft", legal: LEGAL.height, max: MAX_PERMIT.height },
  { key: "length", label: "Overall length", unit: "ft", legal: LEGAL.length, max: MAX_PERMIT.length },
  { key: "gvw", label: "Gross vehicle weight", unit: "lb", legal: LEGAL.gvw, max: MAX_PERMIT.gvw },
];

export function evaluateLoad(load) {
  const checks = FIELD_DEFS.map((d) => {
    const v = load[d.key];
    const isW = d.key === "gvw";
    const show = (n) => (isW ? fmtLbs(n) : `${n.toFixed(2).replace(/\.?0+$/, "")} ft`);
    let status, message;
    if (!Number.isFinite(v) || v <= 0) {
      status = "invalid";
      message = `Enter a ${d.label.toLowerCase()} greater than zero.`;
    } else if (v > d.max) {
      status = "excess";
      message = `${show(v)} is beyond what a single-trip permit can cover (max ${show(d.max)}). Contact TxPROS for a special-review route.`;
    } else if (isW && v > SUPERHEAVY_LBS) {
      status = "super";
      message = `${show(v - SUPERHEAVY_LBS)} over the ${fmtLbs(SUPERHEAVY_LBS)} line — SUPERHEAVY permit with bridge analysis.`;
    } else if (v > d.legal) {
      status = "permit";
      message = `${show(v - d.legal)} over the legal ${show(d.legal)} — permit required.`;
    } else {
      status = "legal";
      message = `Within the legal ${show(d.legal)}.`;
    }
    return { ...d, value: v, status, message };
  });

  const by = Object.fromEntries(checks.map((c) => [c.key, c]));
  const blocking = checks.some((c) => c.status === "invalid" || c.status === "excess");
  const superheavy = Number.isFinite(load.gvw) && load.gvw > SUPERHEAVY_LBS;
  const oversize = load.width > LEGAL.width || load.height > LEGAL.height || load.length > LEGAL.length;
  const overweight = load.gvw > LEGAL.gvw;
  let permitClass = "Legal load — no permit needed";
  if (superheavy) permitClass = oversize ? "Superheavy + Oversize" : "Superheavy";
  else if (oversize && overweight) permitClass = "Oversize + Overweight";
  else if (oversize) permitClass = "Oversize";
  else if (overweight) permitClass = "Overweight";

  const lead = !blocking && (load.width > 12 || load.height > 16 || load.length > 95 || superheavy);
  const rear = !blocking && (load.width > 14 || load.length > 110 || superheavy);
  const highPole = !blocking && load.height > 16;
  return {
    checks, by, blocking, superheavy, oversize, overweight,
    needsPermit: oversize || overweight,
    permitClass,
    escorts: { lead, rear, highPole, count: (lead ? 1 : 0) + (rear ? 1 : 0) },
  };
}

// Illustrative fee schedule.
export function computeFees(load, ev) {
  const lines = [];
  if (ev.blocking || !ev.needsPermit) return { lines, subtotal: 0, service: 0, total: 0 };
  if (ev.oversize) lines.push({ label: "Oversize single-trip permit", note: "Width / height / length over legal", amount: 60 });
  if (ev.overweight) lines.push({ label: "Overweight single-trip permit", note: "GVW over 80,000 lb", amount: 90 });
  if (ev.overweight) {
    const k = Math.ceil((load.gvw - LEGAL.gvw) / 1000);
    lines.push({ label: "Overweight road-use fee", note: `${k.toLocaleString("en-US")} × 1,000 lb over 80,000 @ $1.25`, amount: k * 1.25 });
  }
  if (ev.superheavy) lines.push({ label: "Superheavy review & bridge analysis", note: "GVW above 254,300 lb", amount: 750 });
  if (load.height > 17 || load.width > 16) lines.push({ label: "Route survey", note: "Height over 17′ or width over 16′", amount: 150 });
  lines.push({ label: "Convoy notification (estimate)", note: "Not filed by Texas Haulmaster", amount: 15 });
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  const service = Math.max(5, Math.round(subtotal * 0.025 * 100) / 100);
  return { lines, subtotal, service, total: subtotal + service };
}

// ---------- bridge status ----------
export function bridgeStatus(b, load, hazardActive, mode) {
  const hazard = hazardActive && b.id === HAZARD_BRIDGE_ID && b.hazardClearance;
  const clearance = hazard ? b.hazardClearance : b.clearance;
  const hMargin = clearance - (Number.isFinite(load.height) ? load.height : 0);
  const tons = (Number.isFinite(load.gvw) ? load.gvw : 0) / 2000;
  const util = tons / b.rating;
  const h = hMargin < 0 ? "blocked" : hMargin < 1 ? "caution" : "clear";
  const w = util > 1 ? "blocked" : util > 0.92 ? "caution" : "clear";
  const rank = { clear: 0, caution: 1, blocked: 2 };
  const overall = rank[h] >= rank[w] ? h : w;
  const onRoute = b.bypassOnly ? mode === "loop338" : b.bypassed ? mode === "i20" : true;
  return { ...b, clearance, hMargin, util, tons, heightStatus: h, weightStatus: w, status: onRoute ? overall : "offroute", rawStatus: overall, onRoute, hazardActive: !!hazard };
}

// ---------- counties ----------
export const COUNTIES = [
  { id: "ector", county: "Ector County", seat: "Odessa", region: "Permian Basin", onI20: true, level: "caution", advisory: "Grandview Ave / UPRR overpass (I-20 MM 113) has tight clearance for tall loads. Loop 338 is the approved bypass.", deputy: "Dep. R. Alvarado", unit: "E-14", eta: 18 },
  { id: "midland", county: "Midland County", seat: "Midland", region: "Permian Basin", onI20: true, level: "caution", advisory: "Night lane closures at the Loop 250 interchange. Superheavy loads should schedule after 9 pm.", deputy: "Dep. S. Whitfield", unit: "M-07", eta: 22 },
  { id: "martin", county: "Martin County", seat: "Stanton", region: "Permian Basin", onI20: true, level: "clear", advisory: "I-20 and SH-176 structures open. Two bridges rated for 160 tons or more.", deputy: "Dep. J. Ybarra", unit: "MT-03", eta: 31 },
  { id: "howard", county: "Howard County", seat: "Big Spring", region: "Permian Basin", onI20: true, level: "caution", advisory: "Tight ramp radii at the US-87 interchange. Loads wider than 14′ need a deputy at the turn.", deputy: "Dep. T. Kowalski", unit: "H-21", eta: 40 },
  { id: "andrews", county: "Andrews County", seat: "Andrews", region: "Permian Basin", onI20: false, level: "clear", advisory: "US-385 corridor open. No posted structures on the oil-field connector roads.", deputy: "Dep. L. Moreno", unit: "A-09", eta: 27 },
  { id: "ward", county: "Ward County", seat: "Monahans", region: "Trans-Pecos", onI20: true, level: "caution", advisory: "Sand drift reported near the TX-18 overpass. Wind gusts may stop high-profile loads.", deputy: "Dep. B. Castillo", unit: "W-11", eta: 25 },
  { id: "reeves", county: "Reeves County", seat: "Pecos", region: "Trans-Pecos", onI20: true, level: "clear", advisory: "FM 1450 overpass and Toyah Creek bridge are open at posted ratings.", deputy: "Dep. C. Nguyen", unit: "R-05", eta: 15 },
  { id: "pecos", county: "Pecos County", seat: "Fort Stockton", region: "Trans-Pecos", onI20: false, level: "restricted", advisory: "Farm-road bridge on FM 1053 is posted at 40 tons. Superheavy loads must stay on the interstate.", deputy: "Dep. A. Delgado", unit: "P-18", eta: 48 },
  { id: "crane", county: "Crane County", seat: "Crane", region: "Permian Basin", onI20: false, level: "caution", advisory: "Narrow bridges on the US-385 approach. Wide loads need a lead escort.", deputy: "Dep. M. Fischer", unit: "C-02", eta: 29 },
  { id: "upton", county: "Upton County", seat: "Rankin", region: "Permian Basin", onI20: false, level: "clear", advisory: "No active restrictions. RM-1492 pad access roads open for permitted loads.", deputy: "Dep. D. Okafor", unit: "U-06", eta: 36 },
];

export const REGIONS = ["Permian Basin", "Trans-Pecos"];

export const PILOT_NAMES = { lead: "C. Ybarra", rear: "D. Whitfield" };

export const RADIO_CHANNELS = [
  { id: 1, name: "CONVOY", blurb: "All convoy units" },
  { id: 2, name: "PILOT NET", blurb: "Lead & rear pilots" },
  { id: 3, name: "SHERIFF LIAISON", blurb: "County deputies" },
  { id: 4, name: "BRIDGE DESK", blurb: "Sample dispatch" },
  { id: 5, name: "OFFICE DISPATCH", blurb: "Office ↔ convoy" },
];

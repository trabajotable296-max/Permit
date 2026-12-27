import { useMemo, useState } from "react";
import Printer from "icon:printer";
import BadgeCheck from "icon:badge-check";
import ExternalLink from "icon:external-link";
import Copy from "icon:copy";
import FileDown from "icon:file-down";
import { savePdf, textPdf, textPdfName } from "./pdf.js";
import { track } from "./track.js";
import { SectionHead, StatusBadge, btnGhost, btnPrimary, inputCls, panel, printSection } from "./ui.jsx";
import { useHaul } from "./state.jsx";
import { useAccount } from "./account.jsx";
import { LEGAL, SUPERHEAVY_LBS, fmtFtIn, fmtLbs, fmtMoney } from "./data.js";
import { makeQr } from "./qr.js";
import { PermitPack } from "./permits.jsx";
import { PLANNING_FEE_LABEL, PLANNING_FEE_LINK } from "./plans.js";

const STEPS = ["Load & limits", "Owner-operator", "Fees & checkout"];

const PRESETS = [
  { name: "Legal load", v: { width: "8.5", height: "13.5", length: "62", gvw: "78000" } },
  { name: "Wide & tall", v: { width: "12", height: "15", length: "95", gvw: "118000" } },
  { name: "Superheavy", v: { width: "14", height: "15.5", length: "105", gvw: "262000" } },
];

const CHECK_BADGE = { legal: ["clear", "LEGAL"], permit: ["caution", "PERMIT"], super: ["caution", "SUPERHEAVY"], excess: ["blocked", "OVER MAX"], invalid: ["blocked", "REQUIRED"] };

function Field({ id, label, hint, error, children }) {
  return (
    <div className="grid gap-1.5 bg-ink-900">
      <label htmlFor={id} className="text-sm font-semibold text-bone">{label}</label>
      {children}
      {error ? <p id={`${id}-msg`} className="text-sm font-semibold text-alert">{error}</p> : hint ? <p id={`${id}-msg`} className="text-sm text-mist">{hint}</p> : null}
    </div>
  );
}

export function QrSvg({ text, size = 132 }) {
  const qr = useMemo(() => makeQr(text), [text]);
  if (!qr) return null;
  const q = 2;
  let d = "";
  qr.modules.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x + q} ${y + q}h1v1h-1z`; }));
  const n = qr.size + q * 2;
  return (
    <svg viewBox={`0 0 ${n} ${n}`} width={size} height={size} shapeRendering="crispEdges" role="img">
      <title>{`QR code for permit verification: ${text.slice(0, 60)}`}</title>
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#111" />
    </svg>
  );
}

export function Receipt({ p }) {
  const qrText = `TXH|${p.number}|DOT${p.operator.usdot}|${p.load.width}x${p.load.height}x${p.load.length}|${p.load.gvw}lb|${p.miles}mi`;
  const fmt = (d) => d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
  return (
    <article id="permit-receipt" className="rounded-lg bg-paper p-5 text-paper-ink shadow-xl sm:p-8" aria-label="Permit receipt">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b-4 border-double border-paper-ink pb-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest">Texas Haulmaster</p>
          <h3 className="font-display text-4xl font-black uppercase leading-none sm:text-5xl">Oversize / Overweight<br />Permit Receipt</h3>
          <p className="mt-2 font-mono text-sm">Class: <strong>{p.ev.permitClass}</strong></p>
        </div>
        <div className="text-right">
          <p className="font-mono text-xs uppercase">Permit no.</p>
          <p className="font-mono text-xl font-bold">{p.number}</p>
          <p className="mt-1 font-mono text-xs">Issued {fmt(p.issued)}<br />Valid through {fmt(p.valid)}</p>
        </div>
      </header>
      <div className="mt-5 grid gap-6 md:grid-cols-[1fr_auto]">
        <div className="grid gap-5 sm:grid-cols-2">
          <section>
            <h4 className="font-mono text-xs font-bold uppercase tracking-widest">Owner-operator</h4>
            <p className="mt-1 text-base font-semibold">{p.operator.name}</p>
            <p>{p.operator.company}</p>
            <p className="font-mono text-sm">USDOT {p.operator.usdot}</p>
            <p className="font-mono text-sm">Plate {p.operator.plate} ({p.operator.plateState})</p>
            <p className="font-mono text-sm">Policy {p.operator.insurance}</p>
          </section>
          <section>
            <h4 className="font-mono text-xs font-bold uppercase tracking-widest">Load</h4>
            <p className="mt-1 font-mono text-sm">Width {fmtFtIn(p.load.width)} · Height {fmtFtIn(p.load.height)}</p>
            <p className="font-mono text-sm">Length {fmtFtIn(p.load.length)}</p>
            <p className="font-mono text-sm">GVW {fmtLbs(p.load.gvw)}</p>
            <p className="font-mono text-sm">Escorts: {p.ev.escorts.count ? `${p.ev.escorts.count} pilot car${p.ev.escorts.count > 1 ? "s" : ""}` : "none required"}</p>
          </section>
          <section className="sm:col-span-2">
            <h4 className="font-mono text-xs font-bold uppercase tracking-widest">Approved route</h4>
            <p className="mt-1">{p.route}</p>
            <p className="font-mono text-sm">{p.miles} route miles</p>
          </section>
        </div>
        <div className="grid justify-items-center gap-1 self-start">
          <QrSvg text={qrText} />
          <p className="font-mono text-xs">Scan to verify</p>
        </div>
      </div>
      <table className="mt-5 w-full text-left text-sm">
        <caption className="sr-only">Fee breakdown</caption>
        <thead>
          <tr className="border-b-2 border-paper-ink font-mono text-xs uppercase"><th scope="col" className="py-1">Fee</th><th scope="col" className="py-1 text-right">Amount</th></tr>
        </thead>
        <tbody>
          {p.fees.lines.map((l) => (
            <tr key={l.label} className="border-b border-paper-ink/30"><td className="py-1.5">{l.label}</td><td className="py-1.5 text-right font-mono">{fmtMoney(l.amount)}</td></tr>
          ))}
          <tr className="border-b border-paper-ink/30"><td className="py-1.5">Haulmaster service fee (2.5%, estimate)</td><td className="py-1.5 text-right font-mono">{fmtMoney(p.fees.service)}</td></tr>
        </tbody>
        <tfoot>
          <tr><th scope="row" className="pt-2 text-base">Total paid</th><td className="pt-2 text-right font-mono text-xl font-bold">{fmtMoney(p.fees.total)}</td></tr>
        </tfoot>
      </table>
      <p className="mt-2 font-mono text-xs">Payment: {p.payMethod}</p>
      <footer className="mt-5 border-t border-paper-ink/40 pt-3 text-xs">
        Demonstration receipt from Texas Haulmaster. No payment is taken and this is not a legally valid TxDMV permit — confirm limits and fees with TxDMV before moving a real load.
      </footer>
    </article>
  );
}

const TXPROS_URL = "https://txpros.txdmv.gov/";

function TxprosLink({ className = btnPrimary, children = "Buy your permit on TxPROS" }) {
  return (
    <a href={TXPROS_URL} onClick={() => track("txpros_click")} target="_blank" rel="noopener noreferrer" className={className}>
      {children} <ExternalLink width="18" height="18" aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function PlanningFee() {
  if (!PLANNING_FEE_LINK) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 border border-amber/40 bg-ink-800 p-4">
      <div className="min-w-0 flex-1 basis-64">
        <p className="font-display text-xl font-bold uppercase tracking-wide text-bone">Permit planning fee · {PLANNING_FEE_LABEL}</p>
        <p className="text-sm text-mist">Optional flat fee that covers the load summary, the escort and route sheet and the printable quote. One-time payment. The permit itself is bought on TxPROS.</p>
      </div>
      <a href={PLANNING_FEE_LINK} onClick={() => track("fee_click")} target="_blank" rel="noopener noreferrer" className={btnPrimary}>
        Pay {PLANNING_FEE_LABEL} planning fee <ExternalLink width="18" height="18" aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span>
      </a>
    </div>
  );
}

function loadSummary(h) {
  const { load, ev, fees, operator: op } = h;
  const lines = [
    "TEXAS HAULMASTER - LOAD SUMMARY FOR TxPROS",
    "",
    "LOAD",
    "Width: " + fmtFtIn(load.width) + " (" + load.width + " ft)",
    "Height: " + fmtFtIn(load.height) + " (" + load.height + " ft)",
    "Length: " + fmtFtIn(load.length) + " (" + load.length + " ft)",
    "Gross vehicle weight: " + fmtLbs(load.gvw),
    "Permit class: " + ev.permitClass,
    "Escorts: " + (ev.escorts.count ? ev.escorts.count + " (" + [ev.escorts.lead && "lead", ev.escorts.rear && "rear"].filter(Boolean).join(" + ") + ")" : "none required") + (ev.escorts.highPole ? ", plus high-pole" : ""),
    "Route: " + h.routeName + " (" + h.miles + " mi)",
  ];
  const opRows = [["Owner-operator", op.name], ["Company", op.company], ["USDOT", op.usdot], ["Plate", op.plate && op.plate + " (" + op.plateState + ")"], ["Insurance policy", op.insurance], ["Phone", op.phone]].filter(([, v]) => v);
  if (opRows.length) lines.push("", "OPERATOR", ...opRows.map(([k, v]) => k + ": " + v));
  if (fees.lines.length) lines.push("", "ESTIMATED FEES (practice figures, confirm on TxPROS)", ...fees.lines.map((l) => l.label + ": " + fmtMoney(l.amount)), "Estimated total: " + fmtMoney(fees.total));
  return lines.join("\n");
}

function CopySummary({ h, className = btnGhost }) {
  const pdf = () => savePdf(textPdf("Load summary for TxPROS", loadSummary(h).split("\n").slice(2).join("\n"), "Texas Haulmaster - paste or follow along on the TxPROS form"), textPdfName("load-summary"));
  const [msg, setMsg] = useState("");
  const copy = async () => {
    const text = loadSummary(h);
    track("summary_copy");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } catch { /* ignore */ }
      ta.remove();
    }
    setMsg("Load summary copied. Paste it into TxPROS.");
    setTimeout(() => setMsg(""), 3000);
  };
  return (
    <>
      <button type="button" className={className} onClick={copy} disabled={h.ev.blocking}>
        <Copy width="18" height="18" aria-hidden="true" /> Copy load summary
      </button>
      <button type="button" className={className} onClick={pdf} disabled={h.ev.blocking}>
        <FileDown width="18" height="18" aria-hidden="true" /> Download PDF
      </button>
      <span role="status" className="bg-ink-900 text-sm font-semibold text-ok">{msg}</span>
    </>
  );
}

export default function PermitModule() {
  const h = useHaul();
  const acct = useAccount();
  const { ev, fees } = h;
  const [step, setStep] = useState(0);
  const [tried, setTried] = useState({});
  const [pay, setPay] = useState("TxPROS fleet account (invoiced)");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);

  const op = h.operator;
  const setOp = (k, v) => h.setOperator((p) => ({ ...p, [k]: v }));
  const opErrors = {
    name: op.name.trim().length < 3 ? "Enter the owner-operator’s full name." : "",
    company: op.company.trim() ? "" : "Enter the carrier or company name.",
    usdot: /^\d{5,8}$/.test(op.usdot.trim()) ? "" : "USDOT numbers are 5 to 8 digits.",
    plate: op.plate.trim().length >= 2 ? "" : "Enter the tractor licence plate.",
    insurance: op.insurance.trim().length >= 4 ? "" : "Enter your insurance policy number.",
  };
  const opValid = Object.values(opErrors).every((e) => !e);

  const goto = (n) => {
    if (n > 0 && ev.blocking) { setTried((t) => ({ ...t, load: true })); return; }
    if (n > 1 && !opValid) { setTried((t) => ({ ...t, op: true })); setStep(1); return; }
    setStep(n);
  };

  const issue = () => {
    if (!agree || busy) return;
    setBusy(true);
    setTimeout(() => { h.issuePermit(pay); setBusy(false); }, 900);
  };

  const fillSample = () => h.setOperator({ name: "Wade Hollis", company: "Hollis Heavy Haul LLC", usdot: "3418207", plate: "TXH4821", plateState: "TX", insurance: "HHH-2291847", phone: "432-555-0148" });

  const stepBtn = (i) =>
    `flex min-h-12 flex-1 items-center gap-2 border-b-4 px-2 pb-2 pt-1 text-left font-display text-lg font-bold uppercase tracking-wide sm:text-xl ${step === i ? "border-amber text-amber" : "border-ink-700 text-mist hover:text-bone"}`;

  return (
    <section id="permit" aria-labelledby="permit-h" className="scroll-mt-28 border-t border-ink-700 bg-ink-950 py-14 md:py-20">
      <SectionHead n="02" id="permit-h" title="Permit Estimator">
        Enter the load and every Texas legal limit is checked as you type. Fees, escorts and the permit class update the instant a number changes.
      </SectionHead>

      <div className={`${panel} mb-6 flex flex-col gap-4 border-amber/60 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5`}>
        <div className="min-w-0">
          <h3 className="font-display text-2xl font-bold uppercase tracking-wide text-bone">Ready to buy the real permit?</h3>
          <p className="mt-1 text-mist">Work out your class, fees and escorts here, then buy your permit on TxPROS, the official TxDMV permit system. Permits are issued only by TxDMV through TxPROS. The fees shown here are estimates; you’ll pay the actual permit fees directly to the state.</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <CopySummary h={h} />
          <TxprosLink className={btnPrimary} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className={`${panel} min-w-0 p-4 sm:p-6`}>
          <ol className="mb-6 flex gap-2">
            {STEPS.map((s, i) => (
              <li key={s} className="flex-1">
                <button type="button" onClick={() => goto(i)} aria-current={step === i ? "step" : undefined} className={stepBtn(i)}>
                  <span className="font-mono text-sm">{i + 1}</span><span className="hidden sm:inline">{s}</span><span className="sm:hidden">{["Load", "Operator", "Pay"][i]}</span>
                </button>
              </li>
            ))}
          </ol>

          {step === 0 && (
            <div>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <span className="text-sm text-mist">Quick start:</span>
                {PRESETS.map((p) => (
                  <button key={p.name} type="button" className={btnGhost + " min-h-11 text-sm"} onClick={() => Object.entries(p.v).forEach(([k, v]) => h.setLoadField(k, v))}>{p.name}</button>
                ))}
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                {ev.checks.map((c) => {
                  const [bs, bl] = CHECK_BADGE[c.status];
                  const bad = c.status === "invalid" || c.status === "excess";
                  return (
                    <div key={c.key} className="grid gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor={`f-${c.key}`} className="text-sm font-semibold">{c.label} <span className="font-normal text-mist">({c.unit}{c.key !== "gvw" ? ", decimal" : ""})</span></label>
                        <StatusBadge status={bs} label={bl} />
                      </div>
                      <input
                        id={`f-${c.key}`} inputMode="decimal" value={h.loadInput[c.key]}
                        onChange={(e) => h.setLoadField(c.key, e.target.value)}
                        aria-invalid={bad ? "true" : undefined} aria-describedby={`f-${c.key}-msg`} className={inputCls + " font-mono"}
                      />
                      <p id={`f-${c.key}-msg`} className={`text-sm ${bad ? "font-semibold text-alert" : "text-mist"}`}>
                        {c.message}
                        {c.key !== "gvw" && Number.isFinite(c.value) && c.value > 0 && <span className="text-bone"> ({fmtFtIn(c.value)})</span>}
                      </p>
                    </div>
                  );
                })}
              </div>
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <p role="status" className={`text-sm font-semibold ${tried.load && ev.blocking ? "text-alert" : "text-mist"}`}>
                  {ev.blocking ? "Fix the highlighted measurements to continue." : ""}
                </p>
                <button type="button" className={btnPrimary} onClick={() => goto(1)}>Next: operator</button>
              </div>
            </div>
          )}

          {step === 1 && (
            <div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <p className="text-mist">Credentials appear on your permit pack.</p>
                <span className="flex flex-wrap gap-2">
                  {!acct.user && <button type="button" onClick={() => acct.openDialog("signup")} className={btnGhost + " min-h-11 text-sm"}>Sign in to save my details</button>}
                  <button type="button" onClick={fillSample} className={btnGhost + " min-h-11 text-sm"}>Fill sample operator</button>
                </span>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                {[
                  ["name", "Owner-operator full name", "text", "name"],
                  ["company", "Carrier / company", "text", "organization"],
                  ["usdot", "USDOT number", "text", "off"],
                  ["insurance", "Insurance policy number", "text", "off"],
                ].map(([k, label, type, ac]) => (
                  <Field key={k} id={`o-${k}`} label={label} error={tried.op ? opErrors[k] : ""}>
                    <input id={`o-${k}`} type={type} autoComplete={ac} value={op[k]} onChange={(e) => setOp(k, e.target.value)}
                      aria-invalid={tried.op && opErrors[k] ? "true" : undefined} aria-describedby={tried.op && opErrors[k] ? `o-${k}-msg` : undefined} className={inputCls} />
                  </Field>
                ))}
                <Field id="o-plate" label="Tractor licence plate" error={tried.op ? opErrors.plate : ""}>
                  <div className="flex gap-2">
                    <input id="o-plate" value={op.plate} onChange={(e) => setOp("plate", e.target.value.toUpperCase())} aria-invalid={tried.op && opErrors.plate ? "true" : undefined} aria-describedby={tried.op && opErrors.plate ? "o-plate-msg" : undefined} className={inputCls + " font-mono"} />
                    <label htmlFor="o-state" className="sr-only">Plate state</label>
                    <input id="o-state" value={op.plateState} maxLength={2} onChange={(e) => setOp("plateState", e.target.value.toUpperCase())} className={inputCls + " w-20 text-center font-mono"} />
                  </div>
                </Field>
                <Field id="o-phone" label="Mobile phone (optional)" hint="Used for route alerts from your pilot cars.">
                  <input id="o-phone" type="tel" autoComplete="tel" value={op.phone} onChange={(e) => setOp("phone", e.target.value)} className={inputCls} />
                </Field>
              </div>
              <div className="mt-6 flex flex-wrap justify-between gap-3">
                <button type="button" className={btnGhost} onClick={() => setStep(0)}>Back</button>
                <button type="button" className={btnPrimary} onClick={() => { setTried((t) => ({ ...t, op: true })); if (opValid) setStep(2); }}>Next: fees &amp; checkout</button>
              </div>
              <p role="status" className="mt-3 text-sm font-semibold text-alert">{tried.op && !opValid ? "Complete the highlighted fields to continue." : ""}</p>
            </div>
          )}

          {step === 2 && (
            <div>
              {!ev.needsPermit && !ev.blocking && (
                <p className="mb-4 rounded-md border border-ok/50 bg-ok/10 p-3 text-ok">This is a legal load, so no permit or fee is needed. Raise a dimension in step 1 to see an oversize or overweight permit.</p>
              )}
              <fieldset className="grid gap-3">
                <legend className="mb-2 text-sm font-semibold">Payment method (demo — nothing is charged)</legend>
                {["TxPROS fleet account (invoiced)", "ACH bank transfer (demo)"].map((m) => (
                  <label key={m} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md border border-ink-600 bg-ink-800 px-3 has-[:checked]:border-amber">
                    <input type="radio" name="pay" checked={pay === m} onChange={() => setPay(m)} className="size-5 accent-amber" /> {m}
                  </label>
                ))}
              </fieldset>
              <label className="mt-4 flex min-h-12 cursor-pointer items-start gap-3 text-sm">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-amber" />
                <span>I confirm the load details and operator credentials are accurate and I will follow the escort and route conditions on this permit.</span>
              </label>
              <div className="mt-6 flex flex-wrap justify-between gap-3">
                <button type="button" className={btnGhost} onClick={() => setStep(1)}>Back</button>
                <button type="button" className={btnPrimary} onClick={issue} disabled={!agree || busy || ev.blocking || !ev.needsPermit}>
                  <BadgeCheck width="18" height="18" aria-hidden="true" /> {busy ? "Issuing…" : `Pay ${fmtMoney(fees.total)} & issue permit`}
                </button>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-ink-700 pt-4">
                <CopySummary h={h} />
                <TxprosLink className={btnGhost}>Continue to TxPROS to buy this permit</TxprosLink>
                <p className="text-sm text-mist">The checkout above is a practice run. The real purchase happens on TxPROS. When you have bought it, come back and save it in your permit pack below.</p>
              </div>
              <PlanningFee />
              <p role="status" className="mt-3 text-sm text-mist">{!agree ? "Tick the confirmation to enable checkout." : ""}</p>
            </div>
          )}
        </div>

        <aside className={`${panel} min-w-0 self-start p-4 sm:p-5`} aria-labelledby="fees-h">
          <h3 id="fees-h" className="font-display text-2xl font-bold uppercase tracking-wide">Live fee breakdown</h3>
          <p className="mt-1 font-mono text-sm text-amber">{ev.blocking ? "Incomplete load details" : ev.permitClass}</p>
          {ev.superheavy && !ev.blocking && <p className="mt-2 rounded border border-amber/60 bg-amber/10 p-2 text-sm">Above {SUPERHEAVY_LBS.toLocaleString("en-US")} lb — superheavy review and bridge analysis added.</p>}
          {fees.lines.length ? (
            <table className="mt-3 w-full text-sm">
              <caption className="sr-only">Estimated permit fees</caption>
              <tbody>
                {fees.lines.map((l) => (
                  <tr key={l.label} className="border-t border-ink-700 align-top">
                    <th scope="row" className="py-2 pr-2 text-left font-medium">{l.label}<span className="block text-xs font-normal text-mist">{l.note}</span></th>
                    <td className="py-2 text-right font-mono">{fmtMoney(l.amount)}</td>
                  </tr>
                ))}
                <tr className="border-t border-ink-700"><th scope="row" className="py-2 text-left font-medium">Haulmaster service fee (estimate)<span className="block text-xs font-normal text-mist">2.5%, min $5</span></th><td className="py-2 text-right font-mono">{fmtMoney(fees.service)}</td></tr>
              </tbody>
              <tfoot><tr className="border-t-2 border-amber"><th scope="row" className="pt-3 text-left font-display text-xl uppercase">Total</th><td className="pt-3 text-right font-mono text-xl font-bold text-amber">{fmtMoney(fees.total)}</td></tr></tfoot>
            </table>
          ) : (
            <p className="mt-3 text-mist">{ev.blocking ? "Fix the measurements to see fees." : "No permit fees — this load is within legal limits."}</p>
          )}
          <dl className="mt-4 grid gap-1 border-t border-ink-700 pt-3 text-sm">
            <div className="flex justify-between gap-2"><dt className="text-mist">Legal limits</dt><dd className="text-right font-mono">{LEGAL.width}′ W · {LEGAL.height}′ H · {LEGAL.length}′ L · {LEGAL.gvw.toLocaleString("en-US")} lb</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-mist">Escorts needed</dt><dd className="font-mono">{ev.blocking ? "—" : ev.escorts.count ? `${ev.escorts.count} (${[ev.escorts.lead && "lead", ev.escorts.rear && "rear"].filter(Boolean).join(" + ")})` : "None"}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-mist">Illustrative fee schedule for demonstration. Confirm limits and fees with TxDMV.</p>
        </aside>
      </div>

      <PermitPack />

      {h.permit && (
        <div className="mt-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="flex items-center gap-2 font-display text-2xl font-bold uppercase text-ok"><BadgeCheck width="22" height="22" aria-hidden="true" /> Permit {h.permit.number} issued</p>
            <button type="button" className={btnPrimary} onClick={() => printSection("permit")}><Printer width="18" height="18" aria-hidden="true" /> Print receipt</button>
          </div>
          <Receipt p={h.permit} />
        </div>
      )}
    </section>
  );
}

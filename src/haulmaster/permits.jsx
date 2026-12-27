import { useCallback, useEffect, useState } from "react";
import Printer from "icon:printer";
import ShieldAlert from "icon:shield-alert";
import CalendarCheck from "icon:calendar-check";
import ExternalLink from "icon:external-link";
import Copy from "icon:copy";
import Trash2 from "icon:trash-2";
import FileCheck from "icon:file-check";
import FileDown from "icon:file-down";
import { pb } from "../lib/pb.js";
import { track } from "./track.js";
import { useHaul } from "./state.jsx";
import { useAccount } from "./account.jsx";
import { QrSvg } from "./PermitModule.jsx";
import { btnGhost, btnPrimary, inputCls, panel } from "./ui.jsx";
import { fmtFtIn, fmtLbs } from "./data.js";
import { permitPdf, permitPdfName, savePdf } from "./pdf.js";

const downloadPermit = (p) => savePdf(permitPdf(p, shareUrl(p.token)), permitPdfName(p));

export function shareUrl(token) {
  const u = new URL(document.baseURI);
  u.search = "";
  u.hash = "";
  u.searchParams.set("permit", token);
  return u.toString();
}

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const fmtDay = (s) => {
  const [y, m, d] = String(s || "").split("-").map(Number);
  if (!y) return "—";
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { dateStyle: "medium" });
};
const escortText = (es) =>
  !es || !es.count ? "None required" : `${es.count} (${[es.lead && "lead", es.rear && "rear"].filter(Boolean).join(" + ") || "pilot"})${es.highPole ? " + high-pole" : ""}`;

function validity(from, to) {
  const t = todayStr();
  if (t < from) return { text: "NOT YET VALID", sub: "Starts " + fmtDay(from) };
  if (t > to) return { text: "DATES EXPIRED", sub: "Ended " + fmtDay(to) };
  return { text: "WITHIN VALID DATES", sub: "Through " + fmtDay(to) };
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch { /* ignore */ }
    ta.remove();
  }
}

// The card an officer sees. Light and high-contrast so it reads in sunlight and prints cleanly.
export function OfficerCard({ p, token }) {
  const d = p.data || {};
  const load = d.load || {};
  const op = d.operator || {};
  const v = validity(p.validFrom, p.validTo);
  const url = token ? shareUrl(token) : "";
  return (
    <article className="mx-auto w-full max-w-3xl bg-paper p-5 text-paper-ink sm:p-8" aria-label="Driver permit record">
      <header className="border-b-4 border-double border-paper-ink pb-4">
        <p className="font-mono text-xs font-bold uppercase tracking-widest">Texas Haulmaster · permit record for officers</p>
        <h1 className="mt-1 font-display text-4xl font-black uppercase leading-none sm:text-5xl">TxPROS permit confirmation</h1>
      </header>

      <p className="mt-4 flex gap-3 border-2 border-paper-ink bg-paper p-3 text-sm font-semibold">
        <ShieldAlert width="22" height="22" aria-hidden="true" className="mt-0.5 shrink-0" />
        <span>This record was typed in by the driver after buying on TxPROS. It is not a permit and was not issued by TxDMV. Confirm the number below with TxDMV or TxPROS before relying on it.</span>
      </p>

      <dl className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <dt className="font-mono text-xs font-bold uppercase tracking-widest">Confirmation number</dt>
          <dd className="break-all font-mono text-3xl font-bold leading-tight sm:text-4xl">{p.confirmation}</dd>
        </div>
        <div>
          <dt className="font-mono text-xs font-bold uppercase tracking-widest">Permit number</dt>
          <dd className="break-all font-mono text-2xl font-bold leading-tight">{p.permitNo || "Not entered"}</dd>
        </div>
      </dl>

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-y-2 border-paper-ink py-3">
        <CalendarCheck width="28" height="28" aria-hidden="true" />
        <div>
          <p className="font-mono text-lg font-bold">{v.text}</p>
          <p className="font-mono text-sm">{fmtDay(p.validFrom)} to {fmtDay(p.validTo)} · {v.sub}</p>
        </div>
      </div>

      <div className="mt-5 grid gap-6 md:grid-cols-[1fr_auto]">
        <div className="grid gap-5 sm:grid-cols-2">
          <section>
            <h2 className="font-mono text-xs font-bold uppercase tracking-widest">Driver & vehicle</h2>
            <p className="mt-1 text-lg font-bold">{op.name}</p>
            <p>{op.company}</p>
            <p className="font-mono text-sm">USDOT {op.usdot}</p>
            <p className="font-mono text-sm">Plate {op.plate}{op.plateState ? ` (${op.plateState})` : ""}</p>
            {op.insurance ? <p className="font-mono text-sm">Policy {op.insurance}</p> : null}
            {op.phone ? <p className="font-mono text-sm">Phone {op.phone}</p> : null}
          </section>
          <section>
            <h2 className="font-mono text-xs font-bold uppercase tracking-widest">Load</h2>
            <p className="mt-1 font-mono text-sm">Width {fmtFtIn(load.width)}</p>
            <p className="font-mono text-sm">Height {fmtFtIn(load.height)}</p>
            <p className="font-mono text-sm">Length {fmtFtIn(load.length)}</p>
            <p className="font-mono text-sm">Gross weight {fmtLbs(load.gvw)}</p>
            {d.permitClass ? <p className="font-mono text-sm">Class: {d.permitClass}</p> : null}
            <p className="font-mono text-sm">Escorts: {escortText(d.escorts)}</p>
          </section>
          <section className="sm:col-span-2">
            <h2 className="font-mono text-xs font-bold uppercase tracking-widest">Planned route</h2>
            <p className="mt-1">{d.route || "—"}{d.miles ? ` · ${d.miles} route miles` : ""}</p>
            <p className="mt-1 text-xs">Route shown is the driver’s plan in Texas Haulmaster. The approved route is the one on the TxPROS permit.</p>
          </section>
        </div>
        {url ? (
          <div className="grid justify-items-center gap-1 self-start">
            <QrSvg text={url} />
            <p className="font-mono text-xs">Scan to reopen</p>
          </div>
        ) : null}
      </div>

      <footer className="mt-6 border-t border-paper-ink/40 pt-3 text-xs">
        Saved by the driver on {fmtDay(String(p.saved || p.created || "").slice(0, 10))}. Texas Haulmaster does not verify these details.
      </footer>
    </article>
  );
}

// Page opened from the private link (?permit=...). No sign-in needed.
export function OfficerView({ token }) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    const c = new AbortController();
    pb.send("/api/haul/permit/view/" + encodeURIComponent(token), { requestKey: null, signal: c.signal })
      .then((r) => setState({ permit: r.permit }))
      .catch((e) => { if (!c.signal.aborted) setState({ error: e?.status === 404 ? "This permit link was not found. The driver may have removed it." : "We couldn’t load this record. Check your connection and try again." }); });
    return () => c.abort();
  }, [token]);
  return (
    <main className="min-h-screen bg-paper text-paper-ink">
      {state.loading ? <p role="status" className="p-8 text-center font-mono">Loading permit record…</p> : null}
      {state.error ? <p role="alert" className="mx-auto max-w-xl p-8 text-center text-lg font-semibold">{state.error}</p> : null}
      {state.permit ? (
        <>
          <OfficerCard p={state.permit} token={token} />
          <div className="mx-auto flex max-w-3xl flex-wrap gap-3 bg-paper px-5 pb-8 sm:px-8 print:hidden">
            <button type="button" onClick={() => window.print()} className="inline-flex min-h-12 items-center gap-2 rounded-md bg-paper-ink px-5 font-bold uppercase tracking-wide text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper-ink">
              <Printer width="18" height="18" aria-hidden="true" /> Print
            </button>
            <button type="button" onClick={() => downloadPermit({ ...state.permit, token })} className="inline-flex min-h-12 items-center gap-2 rounded-md border-2 border-paper-ink px-5 font-bold uppercase tracking-wide text-paper-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper-ink">
              <FileDown width="18" height="18" aria-hidden="true" /> Download PDF
            </button>
          </div>
        </>
      ) : null}
    </main>
  );
}

function Row({ p, onChange }) {
  const [msg, setMsg] = useState("");
  const [sure, setSure] = useState(false);
  const d = p.data || {};
  const url = shareUrl(p.token);
  const v = validity(p.validFrom, p.validTo);
  const copy = async () => { await copyText(url); track("permit_link_copy"); setMsg("Link copied"); setTimeout(() => setMsg(""), 2500); };
  const remove = async () => {
    if (!sure) { setSure(true); setTimeout(() => setSure(false), 4000); return; }
    try { await pb.send("/api/haul/permit/remove", { method: "POST", body: { id: p.id }, requestKey: null }); onChange(); } catch { setMsg("Couldn’t remove that. Try again."); }
  };
  return (
    <li className="grid gap-3 border border-ink-700 bg-ink-800 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="min-w-0 break-all font-mono text-lg font-bold text-bone">{p.confirmation}</p>
        <p className="font-mono text-sm text-mist">{v.text} · {fmtDay(p.validFrom)} to {fmtDay(p.validTo)}</p>
      </div>
      <p className="text-sm text-mist">{d.permitClass ? d.permitClass + " · " : ""}{d.route || ""}</p>
      <div className="flex flex-wrap items-center gap-2">
        <a href={url} target="_blank" rel="noopener noreferrer" className={btnPrimary + " min-h-11 text-sm"} onClick={() => track("permit_card_open")}>
          Show to officer <ExternalLink width="16" height="16" aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span>
        </a>
        <button type="button" className={btnGhost + " min-h-11 text-sm"} onClick={() => downloadPermit(p)}><FileDown width="16" height="16" aria-hidden="true" /> Download PDF</button>
        <button type="button" className={btnGhost + " min-h-11 text-sm"} onClick={copy}><Copy width="16" height="16" aria-hidden="true" /> Copy link</button>
        <button type="button" className={btnGhost + " min-h-11 text-sm"} onClick={remove}><Trash2 width="16" height="16" aria-hidden="true" /> {sure ? "Tap again to remove" : "Remove"}</button>
        <span role="status" className="text-sm font-semibold text-ok">{msg}</span>
      </div>
    </li>
  );
}

export function PermitPack() {
  const h = useHaul();
  const acct = useAccount();
  const [list, setList] = useState([]);
  const [form, setForm] = useState({ confirmation: "", permitNo: "", validFrom: todayStr(), validTo: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState(null);
  const signedIn = !!acct.user;

  const load = useCallback(() => {
    pb.send("/api/haul/permit/mine", { requestKey: null }).then((r) => setList(r.permits || [])).catch(() => {});
  }, []);
  useEffect(() => { if (signedIn) load(); else setList([]); }, [signedIn, load]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const op = h.operator;
  const ready = !h.ev.blocking && op.name.trim() && op.usdot.trim() && op.plate.trim();

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setErr(""); setOk(null); setBusy(true);
    try {
      const r = await pb.send("/api/haul/permit/save", {
        method: "POST", requestKey: null,
        body: { ...form, load: h.load, operator: op, escorts: h.ev.escorts, permitClass: h.ev.permitClass, route: h.routeName, miles: h.miles },
      });
      track("permit_saved");
      setOk(r.token);
      setForm((f) => ({ ...f, confirmation: "", permitNo: "" }));
      load();
    } catch (x) {
      setErr(x?.response?.message || "We couldn’t save that. Check the details and try again.");
    } finally { setBusy(false); }
  };

  return (
    <div className={`${panel} mt-6 p-4 sm:p-6`} aria-labelledby="pack-h">
      <h3 id="pack-h" className="flex items-center gap-2 font-display text-2xl font-bold uppercase tracking-wide text-bone">
        <FileCheck width="26" height="26" aria-hidden="true" className="text-amber" /> After you buy: your permit pack
      </h3>
      <p className="mt-1 max-w-3xl text-mist">Bought your permit on TxPROS? Come back here, enter the confirmation number and dates, and get one private link and QR code to show any officer at a roadside stop or inspection. It carries your load, escorts, operator details and route.</p>

      {!signedIn ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" className={btnPrimary} onClick={() => acct.openDialog("login")}>Sign in to save my permit</button>
          <p className="text-sm text-mist">Your permits are kept on your account, so you can open them from any phone.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-2" noValidate>
          <div className="grid gap-1.5">
            <label htmlFor="pk-conf" className="text-sm font-semibold text-bone">TxPROS confirmation number</label>
            <input id="pk-conf" className={inputCls + " font-mono"} value={form.confirmation} onChange={set("confirmation")} autoComplete="off" required />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="pk-no" className="text-sm font-semibold text-bone">Permit number (if shown)</label>
            <input id="pk-no" className={inputCls + " font-mono"} value={form.permitNo} onChange={set("permitNo")} autoComplete="off" />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="pk-from" className="text-sm font-semibold text-bone">Valid from</label>
            <input id="pk-from" type="date" className={inputCls} value={form.validFrom} onChange={set("validFrom")} required />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="pk-to" className="text-sm font-semibold text-bone">Valid through</label>
            <input id="pk-to" type="date" className={inputCls} value={form.validTo} onChange={set("validTo")} required />
          </div>
          <div className="sm:col-span-2">
            <p className="text-sm text-mist">Load, escorts and operator come from the wizard above: {ready ? `${fmtFtIn(h.load.width)} wide, ${fmtFtIn(h.load.height)} tall, ${fmtLbs(h.load.gvw)}, ${op.name}.` : "finish steps 1 and 2 first."}</p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="submit" className={btnPrimary} disabled={busy || !ready}>{busy ? "Saving…" : "Save permit & get officer link"}</button>
              <p role="alert" className="text-sm font-semibold text-alert">{err}</p>
            </div>
          </div>
        </form>
      )}

      {ok ? (
        <p role="status" className="mt-4 border border-ok/60 bg-ink-800 p-3 text-sm font-semibold text-ok">
          Saved. Your officer link is ready below: tap <strong>Show to officer</strong> to open the card.
        </p>
      ) : null}

      {signedIn && list.length ? (
        <div className="mt-6">
          <h4 className="font-display text-xl font-bold uppercase tracking-wide text-bone">Your saved permits</h4>
          <ul className="mt-3 grid gap-3">{list.map((p) => <Row key={p.id} p={p} onChange={load} />)}</ul>
          <p className="mt-3 text-sm text-mist">Anyone with a permit’s link can read that one record. Download the PDF before you set out, so you can show it even without a signal. Remove a permit when the trip is done and its link stops working. These details are typed in by you and are not checked with TxDMV.</p>
        </div>
      ) : null}
    </div>
  );
}

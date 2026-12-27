import { useMemo, useState } from "react";
import Copy from "icon:copy";
import Printer from "icon:printer";
import FileDown from "icon:file-down";
import { savePdf, textPdf, textPdfName } from "./pdf.js";
import { SectionHead, btnGhost, inputCls, panel, printSection } from "./ui.jsx";
import { track } from "./track.js";
import { useHaul } from "./state.jsx";
import { fmtFtIn, fmtMoney, fmtMoney0 } from "./data.js";

const ESCORT_RATE = 2.1; // per mile per pilot
const ESCORT_DAY_MIN = 450;
const DEPUTY_FLAT = 380;

export default function QuoteModule() {
  const h = useHaul();
  const [margin, setMargin] = useState(22);
  const [cpm, setCpm] = useState("5.40");
  const [customer, setCustomer] = useState("Permian Wind Services");
  const [copied, setCopied] = useState("");

  const q = useMemo(() => {
    const rate = Math.max(0, parseFloat(cpm) || 0);
    const linehaul = rate * h.miles;
    const permits = h.fees.total;
    const pilots = h.ev.blocking ? 0 : h.ev.escorts.count;
    const escortEach = pilots ? Math.max(ESCORT_DAY_MIN, ESCORT_RATE * h.miles) : 0;
    const escorts = pilots * escortEach;
    const deputies = h.deputies.length * DEPUTY_FLAT;
    const cost = linehaul + permits + escorts + deputies;
    const price = cost / (1 - margin / 100);
    return { rate, linehaul, permits, pilots, escortEach, escorts, deputies, cost, price, profit: price - cost };
  }, [cpm, margin, h.miles, h.fees.total, h.ev, h.deputies.length]);

  const rows = [
    ["Linehaul", `${h.miles} mi × ${fmtMoney(q.rate)}/mi`, q.linehaul],
    ["TxPROS permit fees", h.ev.needsPermit ? h.ev.permitClass : "No permit needed", q.permits],
    ["Texas pilot escorts", q.pilots ? `${q.pilots} × ${fmtMoney0(q.escortEach)} (${fmtMoney(ESCORT_RATE)}/mi, ${fmtMoney0(ESCORT_DAY_MIN)} day min)` : "None required", q.escorts],
    ["Sheriff escorts", h.deputies.length ? h.deputies.map((d) => d.unit).join(", ") : "None requested", q.deputies],
  ];
  const quoteNo = "Q-" + (h.permit ? h.permit.number.slice(-6) : "DRAFT");
  const text = [
    `TEXAS HAULMASTER × TxPROS — LOAD QUOTE ${quoteNo}`,
    `Customer: ${customer || "—"}`,
    `Load: ${h.summary}`,
    `Route: ${h.routeName} (${h.miles} mi)`,
    "",
    ...rows.map(([a, b, c]) => `${a}: ${fmtMoney(c)}  [${b}]`),
    "",
    `Cost: ${fmtMoney(q.cost)}`,
    `Margin: ${margin}% (${fmtMoney(q.profit)})`,
    `QUOTED PRICE: ${fmtMoney(q.price)}`,
  ].join("\n");

  const copy = async () => {
    track("quote_copy");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = document.createElement("textarea");
      t.value = text; document.body.appendChild(t); t.select();
      try { document.execCommand("copy"); } catch { /* ignore */ }
      t.remove();
    }
    setCopied("Quote copied to your clipboard.");
    setTimeout(() => setCopied(""), 2500);
  };

  return (
    <section id="quote" aria-labelledby="quote-h" className="scroll-mt-28 border-t border-ink-700 bg-ink-950 py-14 md:py-20">
      <SectionHead n="04" id="quote-h" title="Load Quote Calculator">
        Pulls the load, route miles, permit fees and escorts straight from the other modules. Slide the margin and the price follows.
      </SectionHead>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className={`${panel} grid content-start gap-5 p-4 sm:p-5`}>
          <div className="grid gap-1.5">
            <label htmlFor="q-cust" className="text-sm font-semibold">Customer / project</label>
            <input id="q-cust" value={customer} onChange={(e) => setCustomer(e.target.value)} className={inputCls} />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="q-cpm" className="text-sm font-semibold">Your operating cost per mile ($)</label>
            <input id="q-cpm" inputMode="decimal" value={cpm} onChange={(e) => setCpm(e.target.value)} className={inputCls + " font-mono"} />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="q-margin" className="flex justify-between text-sm font-semibold"><span>Target profit margin</span><span className="font-mono text-amber">{margin}%</span></label>
            <input id="q-margin" type="range" min="5" max="50" value={margin} onChange={(e) => setMargin(Number(e.target.value))} className="h-11 w-full accent-amber" />
            <p className="text-sm text-mist">Margin is a share of the quoted price.</p>
          </div>
          <div className="rounded-md border border-ink-700 bg-ink-800 p-3 text-sm">
            <p className="font-mono text-xs uppercase text-mist">Synced from your load</p>
            <p className="mt-1 font-mono">{h.summary}</p>
            <p className="font-mono text-mist">{h.permit ? `Permit ${h.permit.number}` : "Permit not issued yet"}</p>
          </div>
        </div>

        <div className="min-w-0">
          <article id="quote-sheet" className="rounded-lg bg-paper p-5 text-paper-ink shadow-xl sm:p-8" aria-label="Quote">
            <header className="flex flex-wrap items-start justify-between gap-3 border-b-4 border-double border-paper-ink pb-3">
              <div>
                <p className="font-mono text-xs uppercase tracking-widest">Texas Haulmaster × TxPROS</p>
                <h3 className="font-display text-4xl font-black uppercase leading-none">Heavy haul quote</h3>
              </div>
              <p className="text-right font-mono text-sm">{quoteNo}<br />{new Date().toLocaleDateString("en-US", { dateStyle: "medium" })}</p>
            </header>
            <p className="mt-3 text-sm"><strong>For:</strong> {customer || "—"}</p>
            <p className="text-sm"><strong>Load:</strong> {fmtFtIn(h.safeLoad.width)} W × {fmtFtIn(h.safeLoad.height)} H × {fmtFtIn(h.safeLoad.length)} L, {Math.round(h.safeLoad.gvw).toLocaleString("en-US")} lb</p>
            <p className="text-sm"><strong>Route:</strong> {h.routeName} · {h.miles} mi</p>
            <table className="mt-4 w-full text-left text-sm">
              <caption className="sr-only">Quote line items</caption>
              <thead><tr className="border-b-2 border-paper-ink font-mono text-xs uppercase"><th scope="col" className="py-1">Item</th><th scope="col" className="py-1 text-right">Amount</th></tr></thead>
              <tbody>
                {rows.map(([a, b, c]) => (
                  <tr key={a} className="border-b border-paper-ink/30 align-top"><th scope="row" className="py-2 pr-3 font-semibold">{a}<span className="block text-xs font-normal">{b}</span></th><td className="py-2 text-right font-mono">{fmtMoney(c)}</td></tr>
                ))}
                <tr className="border-b border-paper-ink/30"><th scope="row" className="py-2 font-semibold">Total cost</th><td className="py-2 text-right font-mono">{fmtMoney(q.cost)}</td></tr>
                <tr className="border-b border-paper-ink/30"><th scope="row" className="py-2 font-semibold">Margin ({margin}%)</th><td className="py-2 text-right font-mono">{fmtMoney(q.profit)}</td></tr>
              </tbody>
              <tfoot>
                <tr><th scope="row" className="pt-3 font-display text-2xl uppercase">Quoted price</th><td className="pt-3 text-right font-mono text-2xl font-bold">{fmtMoney(q.price)}</td></tr>
                <tr><td colSpan={2} className="pt-1 text-right font-mono text-xs">{fmtMoney(q.price / h.miles)} per mile all-in</td></tr>
              </tfoot>
            </table>
            <p className="mt-4 border-t border-paper-ink/40 pt-2 text-xs">Estimate for demonstration. Permit fees and escort rates are illustrative; final pricing is subject to route survey.</p>
          </article>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" onClick={copy} className={btnGhost}><Copy width="18" height="18" aria-hidden="true" /> Copy quote</button>
            <button type="button" onClick={() => savePdf(textPdf("Load quote " + quoteNo, text.split("\n").slice(1).join("\n"), "Texas Haulmaster - prepared for " + (customer || "your customer")), textPdfName("quote"))} className={btnGhost}><FileDown width="18" height="18" aria-hidden="true" /> Download PDF</button>
            <button type="button" onClick={() => printSection("quote")} className={btnGhost}><Printer width="18" height="18" aria-hidden="true" /> Print quote</button>
            <p role="status" className="text-sm font-semibold text-ok">{copied}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

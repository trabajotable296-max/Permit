import { useCallback, useEffect, useRef, useState } from "react";
import { SectionHead, btnGhost, btnPrimary, inputCls, panel } from "./ui.jsx";
import { useAccount } from "./account.jsx";
import { pb } from "../lib/pb.js";
import { PLANS, fmtDate } from "./plans.js";
import { PlansAdmin } from "./PricingSection.jsx";
import { AdminPanel } from "./RadioModule.jsx";
import { PilotAdmin } from "./PilotSection.jsx";

const TABS = [
  ["overview", "Overview"],
  ["orders", "Orders & payments"],
  ["downloads", "Downloads & usage"],
  ["members", "Members"],
  ["pilots", "Pilot services"],
  ["pins", "Radio PINs"],
  ["maint", "Maintenance"],
];

const PLAN_DAYS = { monthly: 30, annual: 365, fleet: 30 };
const planName = (id) => PLANS.find((p) => p.id === id)?.name || (id === "time added" ? "Time added" : id || "—");
const money = (n) => "$" + Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const when = (v) => { const t = new Date(String(v || "").replace(" ", "T")).getTime(); return t ? fmtDate(t) : "—"; };

const USAGE = [
  ["visit", "Visits to the console", "Each time someone opens the page"],
  ["summary_copy", "Load summaries copied", "Copied for pasting into TxPROS"],
  ["route_copy", "Routes copied to Waze", "Route and bridge list copied"],
  ["quote_copy", "Quotes copied", "Customer quote copied"],
  ["permit_print", "Permit receipts printed or saved", "Print receipt button"],
  ["quote_print", "Quotes printed or saved", "Print quote button"],
  ["txpros_click", "Clicks through to TxPROS", "Buy your permit buttons"],
  ["permit_saved", "Permits saved to a permit pack", "After-purchase confirmation saved"],
  ["permit_card_open", "Officer cards opened by drivers", "Show to officer button"],
  ["permit_link_copy", "Officer links copied", "Copy link button"],
  ["pdf_download", "PDFs downloaded", "Permit cards, load summaries and quotes"],
  ["trip_start", "Convoy tracking trips started", "Start sharing my location"],
  ["pilot_request", "Pilot booking requests sent", "Request this pilot"],
  ["fee_click", "Clicks on the permit planning fee", "Pay-the-fee buttons (check Stripe for payments)"],
];

function Tile({ k, v, sub, tone }) {
  return (
    <div className="min-w-0 bg-ink-900 px-4 py-4">
      <dt className="font-mono text-xs uppercase text-mist">{k}</dt>
      <dd className={`truncate font-display text-4xl font-black leading-tight ${tone || "text-bone"}`}>{v}</dd>
      <dd className="font-mono text-xs text-mist">{sub}</dd>
    </div>
  );
}

function useLoad(path) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    try { setData(await pb.send(path, { requestKey: null })); setErr(""); }
    catch { setErr("We couldn’t load this just now. Please try again."); }
  }, [path]);
  useEffect(() => { load(); }, [load]);
  return { data, err, reload: load };
}

function Overview({ goTo }) {
  const { data: d, err, reload } = useLoad("/api/haul/admin/overview");
  if (err) return <p role="alert" className="bg-ink-950 text-sm font-semibold text-alert">{err} <button type="button" onClick={reload} className="underline">Try again</button></p>;
  if (!d) return <p role="status" className="bg-ink-950 text-mist">Loading your figures…</p>;
  const m = d.members, o = d.orders;
  const max = Math.max(1, ...d.series.map((s) => s.n));
  const used7 = Object.entries(d.events).filter(([k]) => k !== "visit").reduce((n, [, v]) => n + v.d7, 0);
  return (
    <div className="bg-ink-950">
      {o.requested > 0 && (
        <p role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-amber/60 bg-ink-800 px-4 py-3 font-semibold text-amber">
          {o.requested} {o.requested === 1 ? "driver says" : "drivers say"} they have paid ({money(o.requestedValue)} in total). Check Stripe, then activate.
          <button type="button" onClick={() => goTo("orders")} className={btnPrimary + " min-h-11 px-3 text-sm"}>Review payments</button>
        </p>
      )}
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-ink-700 bg-ink-700 lg:grid-cols-4">
        <Tile k="Members" v={m.total} sub={`+${m.new7} this week · +${m.new30} this month`} />
        <Tile k="Paying" v={m.paid} sub={`${m.trial} on free trial`} tone="text-ok" />
        <Tile k="Trial ended" v={m.expired} sub={`${m.noTrial} had no trial`} tone={m.expired ? "text-amber" : ""} />
        <Tile k="Radio unlocked" v={m.radio} sub={`${d.pins.unused} unused PIN${d.pins.unused === 1 ? "" : "s"}`} />
        <Tile k="Payments confirmed" v={money(o.revenue)} sub="all time" tone="text-ok" />
        <Tile k="Last 30 days" v={money(o.revenue30)} sub={`${money(o.revenue7)} in the last 7`} />
        <Tile k="Waiting for you" v={o.requested} sub={money(o.requestedValue) + " to check"} tone={o.requested ? "text-amber" : ""} />
        <Tile k="Tool uses · 7 days" v={used7} sub={`${d.events.visit?.d7 || 0} visits`} />
      </dl>
      <section aria-labelledby="chart-h" className={`${panel} mt-5 p-4 sm:p-6`}>
        <h3 id="chart-h" className="font-display text-2xl font-bold uppercase tracking-wide">Tool use, last 14 days</h3>
        <p className="mt-1 text-sm text-mist">Copies, prints and TxPROS clicks per day.</p>
        <div aria-hidden="true" className="mt-4 flex h-32 items-end gap-1 sm:gap-2">
          {d.series.map((s) => (
            <div key={s.day} className="flex h-full flex-1 flex-col justify-end">
              <div className="rounded-t bg-amber" style={{ height: `${Math.max(s.n ? 6 : 2, (s.n / max) * 100)}%`, opacity: s.n ? 1 : 0.25 }} />
            </div>
          ))}
        </div>
        <div aria-hidden="true" className="mt-1 flex justify-between font-mono text-xs text-mist"><span>{d.series[0].day.slice(5)}</span><span>{d.series[d.series.length - 1].day.slice(5)}</span></div>
        <ul className="sr-only">{d.series.map((s) => <li key={s.day}>{s.day}: {s.n}</li>)}</ul>
      </section>
      <p className="mt-4 max-w-3xl text-sm text-mist">Payments are confirmed by you: drivers pay through Stripe, then you activate them here, so these figures only count payments you have activated.</p>
    </div>
  );
}

function csvCell(v) { return `"${String(v ?? "").replace(/"/g, '""')}"`; }

function Orders() {
  const { data, err, reload } = useLoad("/api/haul/admin/orders");
  const mem = useLoad("/api/haul/plan/members");
  const [filter, setFilter] = useState("all");
  const [msg, setMsg] = useState("");
  const [fail, setFail] = useState("");
  const [who, setWho] = useState("");
  const [plan, setPlan] = useState("monthly");
  const act = async (body, ok) => {
    try { await pb.send("/api/haul/plan/set", { method: "POST", body, requestKey: null }); setMsg(ok); setFail(""); reload(); mem.reload(); }
    catch (e) { setFail(e?.response?.message || "That didn’t go through. Please try again."); }
  };
  const record = (e) => {
    e.preventDefault();
    if (!who) { setFail("Choose a member first."); return; }
    act({ id: who, days: PLAN_DAYS[plan], plan }, `Payment recorded: ${planName(plan)}, ${PLAN_DAYS[plan] === 365 ? "1 year" : "30 days"} added.`);
  };
  const exportCsv = () => {
    const rows = [["Date", "Member", "Email", "Plan", "Amount", "Status", "Source", "Note"], ...(data?.orders || []).map((o) => [o.created, o.name, o.email, planName(o.plan), o.amount, o.status, o.source, o.note])];
    const blob = new Blob([rows.map((r) => r.map(csvCell).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "haulmaster-orders.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const orders = (data?.orders || []).filter((o) => filter === "all" || o.status === filter);
  const label = { requested: "Waiting for you", activated: "Activated", dismissed: "Not paid" };
  const tone = { requested: "border-amber/70 text-amber", activated: "border-ok/60 text-ok", dismissed: "border-ink-600 text-mist" };
  const members = (mem.data?.members || []).filter((m) => m.role !== "admin");
  return (
    <div className="bg-ink-950">
      <div className="flex flex-wrap items-center gap-2">
        {[["all", "All"], ["requested", "Waiting"], ["activated", "Activated"], ["dismissed", "Not paid"]].map(([k, t]) => (
          <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`${btnGhost} min-h-11 px-3 text-sm ${filter === k ? "border-amber text-amber" : ""}`}>{t}</button>
        ))}
        <button type="button" onClick={exportCsv} disabled={!data?.orders?.length} className={btnGhost + " ml-auto min-h-11 px-3 text-sm"}>Download as spreadsheet</button>
      </div>
      <p role="status" className="mt-2 min-h-6 font-mono text-sm text-ok">{msg}</p>
      {(fail || err) && <p role="alert" className="text-sm font-semibold text-alert">{fail || err}</p>}
      {!data ? <p className="text-mist">Loading orders…</p> : orders.length === 0 ? <p className="mt-2 text-mist">Nothing here yet. When a driver presses “I’ve paid”, it shows up here.</p> : (
        <ul className={`${panel} mt-2 divide-y divide-ink-700`}>
          {orders.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4">
              <p className="min-w-0">
                <span className="block truncate font-semibold">{o.name || o.email || "Member"} <span className="font-normal text-mist">· {planName(o.plan)}</span></span>
                <span className="block truncate text-sm text-mist">{o.email} · {when(o.created)} · {o.source === "driver" ? "Driver asked" : "Added by admin"}{o.note ? ` · ${o.note}` : ""}</span>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-2xl font-bold">{o.amount ? money(o.amount) : "—"}</span>
                <span className={`rounded border px-2 py-1 font-mono text-xs ${tone[o.status]}`}>{label[o.status] || o.status}</span>
                {o.status === "requested" && (
                  <>
                    <button type="button" onClick={() => act({ id: o.memberId, days: PLAN_DAYS[o.plan] || 30 }, `Activated ${o.name || o.email}.`)} className={btnPrimary + " min-h-11 px-3 text-sm"}>Activate</button>
                    <button type="button" onClick={() => act({ id: o.memberId, dismiss: true }, "Request cleared.")} className={btnGhost + " min-h-11 px-3 text-sm"}>Not paid</button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={record} className={`${panel} mt-6 grid gap-3 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end sm:p-6`}>
        <h3 className="font-display text-2xl font-bold uppercase tracking-wide sm:col-span-3">Record a payment yourself</h3>
        <p className="-mt-1 text-sm text-mist sm:col-span-3">For a driver who paid you another way, or who paid and didn’t press the button. It adds their time and counts toward your figures.</p>
        <div className="grid gap-1.5">
          <label htmlFor="rec-who" className="text-sm font-semibold">Member</label>
          <select id="rec-who" value={who} onChange={(e) => setWho(e.target.value)} className={inputCls}>
            <option value="">Choose a member…</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name || "Unnamed"} · {m.email}</option>)}
          </select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="rec-plan" className="text-sm font-semibold">Plan paid for</label>
          <select id="rec-plan" value={plan} onChange={(e) => setPlan(e.target.value)} className={inputCls}>
            {PLANS.map((p) => <option key={p.id} value={p.id}>{p.name} — {p.price}{p.per}</option>)}
          </select>
        </div>
        <button type="submit" className={btnPrimary}>Record payment</button>
      </form>
    </div>
  );
}

function Downloads() {
  const { data: d, err, reload } = useLoad("/api/haul/admin/overview");
  if (err) return <p role="alert" className="bg-ink-950 text-sm font-semibold text-alert">{err} <button type="button" onClick={reload} className="underline">Try again</button></p>;
  if (!d) return <p role="status" className="bg-ink-950 text-mist">Loading usage…</p>;
  return (
    <div className="bg-ink-950">
      <p className="max-w-3xl text-sm text-mist">How often visitors use the tools that take something away: copies, prints and the jump to TxPROS. Counts cover the last 30 days. Nobody’s name or details are recorded with them.</p>
      <div className={`${panel} mt-4 overflow-x-auto`}>
        <table className="w-full min-w-[34rem] border-collapse text-left">
          <caption className="sr-only">Tool usage in the last day, week and month</caption>
          <thead>
            <tr className="border-b border-ink-700 font-mono text-xs uppercase text-mist">
              <th scope="col" className="p-3 font-medium">What</th>
              <th scope="col" className="p-3 text-right font-medium">Today</th>
              <th scope="col" className="p-3 text-right font-medium">7 days</th>
              <th scope="col" className="p-3 text-right font-medium">30 days</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-700">
            {USAGE.map(([k, name, sub]) => {
              const v = d.events[k] || { d1: 0, d7: 0, d30: 0 };
              return (
                <tr key={k}>
                  <th scope="row" className="p-3 font-semibold">{name}<span className="block text-sm font-normal text-mist">{sub}</span></th>
                  <td className="p-3 text-right font-display text-2xl font-bold">{v.d1}</td>
                  <td className="p-3 text-right font-display text-2xl font-bold">{v.d7}</td>
                  <td className="p-3 text-right font-display text-2xl font-bold text-amber">{v.d30}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 max-w-3xl text-sm text-mist">Counting started when this dashboard was added, so older activity isn’t included.</p>
    </div>
  );
}

function Maintenance() {
  const { data: d, err, reload } = useLoad("/api/haul/admin/overview");
  const [on, setOn] = useState(false);
  const [message, setMessage] = useState("");
  const [paused, setPaused] = useState(false);
  const [msg, setMsg] = useState("");
  const [fail, setFail] = useState("");
  const seeded = useRef(false);
  useEffect(() => {
    if (d && !seeded.current) { seeded.current = true; setOn(d.maintenance.on); setMessage(d.maintenance.message); setPaused(d.maintenance.radioPaused); }
  }, [d]);
  const post = async (path, body, ok) => {
    try { const r = await pb.send(path, { method: "POST", body, requestKey: null }); setMsg(typeof ok === "function" ? ok(r) : ok); setFail(""); reload(); return r; }
    catch (e) { setFail(e?.response?.message || "That didn’t go through. Please try again."); return null; }
  };
  const save = (e) => {
    e.preventDefault();
    post("/api/haul/admin/maintenance", { on, message, radioPaused: paused }, on ? "Notice is showing to everyone." : "Notice is switched off.");
  };
  const tidy = (what, text, ask) => { if (window.confirm(ask)) post("/api/haul/admin/cleanup", { what }, (r) => `${text}: ${r.removed} removed.`); };
  const rotate = async () => {
    if (await post("/api/haul/radio/key/rotate", {}, "Convoy key changed. Everyone’s radio picks up the new one automatically.")) window.dispatchEvent(new Event("txh-key-rotated"));
  };
  return (
    <div className="grid gap-5 bg-ink-950 lg:grid-cols-2">
      <div className="lg:col-span-2">
        <p role="status" className="min-h-6 font-mono text-sm text-ok">{msg}</p>
        {(fail || err) && <p role="alert" className="text-sm font-semibold text-alert">{fail || err}</p>}
      </div>
      <form onSubmit={save} className={`${panel} grid content-start gap-4 p-4 sm:p-6`}>
        <h3 className="font-display text-2xl font-bold uppercase tracking-wide">Maintenance notice</h3>
        <p className="text-sm text-mist">Show a banner across the top of the console, for example before you change something. You can also pause the convoy radio while you work. Admins can still use it.</p>
        <label className="flex min-h-11 items-center gap-3 font-semibold"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="size-5 accent-amber" /> Show the notice to everyone</label>
        <div className="grid gap-1.5">
          <label htmlFor="m-msg" className="text-sm font-semibold">What should it say?</label>
          <textarea id="m-msg" rows="3" maxLength="300" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="We’re doing a quick update tonight from 10 pm to 11 pm Central. The radio may drop out for a few minutes." className={inputCls + " py-2"} />
        </div>
        <label className="flex min-h-11 items-center gap-3 font-semibold"><input type="checkbox" checked={paused} onChange={(e) => setPaused(e.target.checked)} className="size-5 accent-amber" /> Pause the convoy radio too</label>
        <button type="submit" className={btnPrimary}>Save</button>
      </form>
      <div className="grid content-start gap-5">
        <section aria-labelledby="tidy-h" className={`${panel} grid gap-3 p-4 sm:p-6`}>
          <h3 id="tidy-h" className="font-display text-2xl font-bold uppercase tracking-wide">Tidy up</h3>
          <button type="button" onClick={rotate} className={btnGhost + " justify-start text-left"}>Change the convoy key now</button>
          <button type="button" onClick={() => tidy("frames", "Radio audio cleared", "Clear any leftover radio audio?")} className={btnGhost + " justify-start text-left"}>Clear leftover radio audio</button>
          <button type="button" onClick={() => tidy("pins", "Old PINs removed", "Remove all used and cancelled PINs? Unused PINs stay.")} className={btnGhost + " justify-start text-left"}>Remove used and cancelled PINs</button>
          <button type="button" onClick={() => tidy("events", "Old usage counts removed", "Remove usage counts older than 90 days?")} className={btnGhost + " justify-start text-left"}>Remove usage counts older than 90 days</button>
        </section>
        <section aria-labelledby="health-h" className={`${panel} p-4 sm:p-6`}>
          <h3 id="health-h" className="font-display text-2xl font-bold uppercase tracking-wide">Health check</h3>
          {!d ? <p className="mt-2 text-mist">Checking…</p> : (
            <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-base">
              <dt className="text-mist">Convoy key version</dt><dd className="font-mono">{d.health.keyVersion || "not issued yet"}</dd>
              <dt className="text-mist">Radio audio waiting</dt><dd className="font-mono">{d.health.frames}</dd>
              <dt className="text-mist">Free-trial records kept</dt><dd className="font-mono">{d.health.claims}</dd>
              <dt className="text-mist">PINs: unused / used / cancelled</dt><dd className="font-mono">{d.pins.unused} / {d.pins.used} / {d.pins.revoked}</dd>
              <dt className="text-mist">Notice showing</dt><dd className="font-mono">{d.maintenance.on ? "Yes" : "No"}</dd>
              <dt className="text-mist">Radio paused</dt><dd className="font-mono">{d.maintenance.radioPaused && d.maintenance.on ? "Yes" : "No"}</dd>
            </dl>
          )}
        </section>
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const a = useAccount();
  const [tab, setTab] = useState("overview");
  const refs = useRef({});
  if (!a?.isAdmin) return null;
  const onKey = (e) => {
    const i = TABS.findIndex(([k]) => k === tab);
    const next = e.key === "ArrowRight" ? (i + 1) % TABS.length : e.key === "ArrowLeft" ? (i + TABS.length - 1) % TABS.length : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    setTab(TABS[next][0]);
    refs.current[TABS[next][0]]?.focus();
  };
  return (
    <section id="admin" aria-labelledby="admin-h" className="scroll-mt-28 border-t border-ink-700 bg-ink-950 py-14 md:py-20">
      <SectionHead n="10" id="admin-h" title="Admin dashboard">
        Only company admins see this. Track payments and orders, see what visitors use, manage members and radio PINs, and run maintenance.
      </SectionHead>
      <div role="tablist" aria-label="Admin sections" onKeyDown={onKey} className="-mx-4 mb-5 flex gap-1 overflow-x-auto border-b border-ink-700 px-4 sm:mx-0 sm:px-0">
        {TABS.map(([k, t]) => (
          <button key={k} ref={(el) => { refs.current[k] = el; }} type="button" role="tab" id={`tab-${k}`} aria-selected={tab === k} aria-controls="admin-panel" tabIndex={tab === k ? 0 : -1} onClick={() => setTab(k)}
            className={`min-h-12 whitespace-nowrap border-b-4 px-3 font-display text-lg font-bold uppercase tracking-wide focus-visible:outline-2 focus-visible:outline-amber ${tab === k ? "border-amber text-amber" : "border-transparent text-mist hover:text-bone"}`}>{t}</button>
        ))}
      </div>
      <div role="tabpanel" id="admin-panel" aria-labelledby={`tab-${tab}`} tabIndex={0} className="focus-visible:outline-2 focus-visible:outline-amber">
        {tab === "overview" && <Overview goTo={setTab} />}
        {tab === "orders" && <Orders />}
        {tab === "downloads" && <Downloads />}
        {tab === "members" && <PlansAdmin />}
        {tab === "pilots" && <PilotAdmin />}
        {tab === "pins" && <AdminPanel />}
        {tab === "maint" && <Maintenance />}
      </div>
    </section>
  );
}

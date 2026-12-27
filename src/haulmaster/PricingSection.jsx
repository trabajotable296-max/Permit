import { useCallback, useEffect, useState } from "react";
import Check from "icon:circle-check";
import Clock from "icon:clock";
import { SectionHead, btnGhost, btnPrimary, panel } from "./ui.jsx";
import { useAccount } from "./account.jsx";
import { pb } from "../lib/pb.js";
import { PAYMENT_LINKS, PLANS, TRIAL_DAYS, fmtDate, planState } from "./plans.js";

const anyLink = Object.values(PAYMENT_LINKS).some(Boolean);
const PLAN_DAYS = { monthly: 30, annual: 365, fleet: 30 };
const planName = (id) => PLANS.find((p) => p.id === id)?.name || "a plan";

function Subscribe({ plan, light }) {
  const link = PAYMENT_LINKS[plan.id];
  const cls = light ? btnPrimary : btnGhost;
  if (!link) return null;
  return (
    <a href={link} target="_blank" rel="noopener noreferrer" className={`${cls} w-full`}>
      Subscribe — {plan.price}{plan.per}<span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function PaidButton({ plan }) {
  const a = useAccount();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const sent = a.user?.paidPlan === plan.id;
  if (!PAYMENT_LINKS[plan.id]) return null;
  const send = async () => {
    setBusy(true); setErr("");
    const r = await a.requestActivation(plan.id);
    setBusy(false);
    if (!r.ok) setErr(r.message);
  };
  return (
    <div>
      {sent ? (
        <p role="status" className="rounded-md border border-ok/60 bg-ink-900 px-3 py-2 text-sm text-ok">Sent — your company admin will switch your radio on.</p>
      ) : (
        <button type="button" onClick={send} disabled={busy} className={btnGhost + " min-h-11 w-full text-sm"}>{busy ? "Sending…" : "I’ve paid — tell my admin"}</button>
      )}
      {err && <p role="alert" className="mt-1 rounded bg-ink-900 px-2 py-1 text-sm font-semibold text-alert">{err}</p>}
    </div>
  );
}

export function PlanNotice({ expired = false, className = "" }) {
  const a = useAccount();
  const p = a.plan;
  if (!a.user) return null;
  if (expired) {
    return (
      <div role="region" aria-label={p.noTrial ? "No free trial on this account" : "Free trial ended"} className={`${panel} grid gap-4 border-amber/60 p-5 sm:p-8 md:grid-cols-[1fr_auto] md:items-center ${className}`}>
        <div>
          <p className="inline-flex items-center gap-2 rounded border border-amber/60 bg-amber/10 px-2 py-1 font-mono text-sm text-amber"><Clock width="16" height="16" aria-hidden="true" /> {p.noTrial ? "NO FREE TRIAL" : "FREE TRIAL ENDED"}</p>
          <h3 className="mt-3 font-display text-4xl font-extrabold uppercase leading-none">Subscribe to keep your radio</h3>
          <p className="mt-2 max-w-xl text-mist">{p.noTrial ? "A free trial was already used from this phone number or network, so this account starts without one." : <>Your {TRIAL_DAYS}-day trial finished on {fmtDate(p.until)}.</>} Your PIN is still saved, so the radio switches back on as soon as your plan starts. Everything else on this page stays free to use.</p>
        </div>
        <a href="#pricing" className={btnPrimary}>See plans</a>
      </div>
    );
  }
  return (
    <p role="status" className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-amber/50 bg-ink-900 px-4 py-3 text-sm ${className}`}>
      <Clock width="18" height="18" aria-hidden="true" className="text-amber" />
      <span><strong className="text-amber">Free trial:</strong> {p.daysLeft} {p.daysLeft === 1 ? "day" : "days"} left, until {fmtDate(p.until)}.</span>
      <a href="#pricing" className="font-semibold text-bone underline underline-offset-4 hover:text-amber">See plans</a>
    </p>
  );
}

function YourPlan() {
  const a = useAccount();
  const p = a.plan;
  if (!a.user) return null;
  const text = {
    admin: "You are a company admin, so everything is included.",
    active: `Your plan is active until ${p.until ? fmtDate(p.until) : ""} (${p.daysLeft} days).`,
    trial: `Your free trial runs until ${p.until ? fmtDate(p.until) : ""} — ${p.daysLeft} ${p.daysLeft === 1 ? "day" : "days"} left.`,
    expired: p.noTrial ? "A free trial was already used from this phone number or network, so this account starts without one. Pick a plan below to switch the radio on." : `Your free trial ended on ${p.until ? fmtDate(p.until) : ""}. Pick a plan below to switch the radio back on.`,
  }[p.state];
  return <p role="status" className="mb-6 rounded-md border border-ink-600 bg-ink-900 px-4 py-3 text-base"><strong className="text-amber">Your plan:</strong> {text}</p>;
}

export function PlansAdmin() {
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    try { const r = await pb.send("/api/haul/plan/members", { requestKey: null }); setRows(r.members || []); setErr(""); }
    catch { setErr("We couldn’t load your members. Please try again in a moment."); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const setPlan = async (m, days) => {
    try {
      await pb.send("/api/haul/plan/set", { method: "POST", body: { id: m.id, days }, requestKey: null });
      setMsg(days ? `${m.name || m.email} now has ${days >= 365 ? "a year" : days + " days"} added.` : `${m.name || m.email}’s plan was ended.`);
      setErr(""); load();
    } catch (e) { setErr(e?.response?.message || "That didn’t go through. Please try again."); }
  };
  const dismiss = async (m) => {
    try {
      await pb.send("/api/haul/plan/set", { method: "POST", body: { id: m.id, dismiss: true }, requestKey: null });
      setMsg(`Cleared the payment request from ${m.name || m.email}.`); setErr(""); load();
    } catch (e) { setErr(e?.response?.message || "That didn’t go through. Please try again."); }
  };
  const waiting = rows.filter((m) => m.paidPlan).length;
  const exportMembers = () => {
    const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = ["Name", "Email", "Phone", "Role", "Signed up", "Plan status", "Paid until", "Says they paid for", "Radio unlocked", "No trial"];
    const body = rows.map((m) => {
      const st = planState({ role: m.role, created: m.created, planUntil: m.planUntil, noTrial: m.noTrial });
      return [m.name, m.email, m.phone, m.role || "member", m.created, st.state, m.planUntil, m.paidPlan ? planName(m.paidPlan) : "", m.radio ? "yes" : "no", m.noTrial ? "yes" : "no"];
    });
    const blob = new Blob([[head, ...body].map((r) => r.map(cell).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "haulmaster-members.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <section aria-labelledby="plans-admin-h" className={`${panel} mt-10 p-4 sm:p-6`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="plans-admin-h" className="font-display text-2xl font-bold uppercase tracking-wide">Company admin · Members &amp; plans</h3>
        <button type="button" onClick={exportMembers} disabled={rows.length === 0} className={btnGhost + " min-h-11 px-3 text-sm"}>Download members as spreadsheet</button>
      </div>
      <p className="mt-1 max-w-2xl text-sm text-mist">When a driver pays, add their time here. Drivers can press “I’ve paid” after checkout, and they move to the top with an Activate button. Their radio switches on straight away. Each driver gets {TRIAL_DAYS} free days from sign-up, once per phone number. If a driver is refused a trial because a teammate signed up from the same network, add their time here.</p>
      {waiting > 0 && <p role="status" className="mt-3 rounded-md border border-amber/60 bg-ink-900 px-3 py-2 font-semibold text-amber">{waiting} {waiting === 1 ? "driver says" : "drivers say"} they have paid — check Stripe, then press Activate.</p>}
      <p role="status" className="mt-2 min-h-6 font-mono text-sm text-ok">{msg}</p>
      {err && <p role="alert" className="text-sm font-semibold text-alert">{err}</p>}
      {rows.length === 0 ? <p className="mt-2 text-sm text-mist">No members yet.</p> : (
        <ul className="mt-2 divide-y divide-ink-700">
          {[...rows].sort((x, y) => Number(Boolean(y.paidPlan)) - Number(Boolean(x.paidPlan))).map((m) => {
            const st = planState({ role: m.role, created: m.created, planUntil: m.planUntil, noTrial: m.noTrial });
            const asked = Boolean(m.paidPlan);
            const label = { admin: "Admin", active: `Paid until ${st.until ? fmtDate(st.until) : ""}`, trial: `Trial · ${st.daysLeft}d left`, expired: st.noTrial ? "No trial (repeat sign-up)" : "Trial ended" }[st.state];
            return (
              <li key={m.id} className={`flex flex-wrap items-center justify-between gap-2 py-3 ${asked ? "-mx-2 rounded-md bg-ink-900 px-2" : ""}`}>
                <p className="min-w-0"><span className="block truncate font-semibold">{m.name || "Unnamed"}</span><span className="block truncate text-sm text-mist">{m.email}{m.phone ? ` · ${m.phone}` : ""}</span>{asked && <span className="mt-1 block font-mono text-sm text-amber">Says they paid for {planName(m.paidPlan)}{m.paidAt ? ` on ${fmtDate(new Date(String(m.paidAt).replace(" ", "T")).getTime())}` : ""}</span>}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded border px-2 py-1 font-mono text-xs ${st.state === "expired" ? "border-alert/60 text-alert" : "border-ok/60 text-ok"}`}>{label}</span>
                  {asked && (
                    <>
                      <button type="button" onClick={() => setPlan(m, PLAN_DAYS[m.paidPlan] || 30)} className={btnPrimary + " min-h-11 px-3 text-sm"}>Activate {planName(m.paidPlan)} (+{PLAN_DAYS[m.paidPlan] === 365 ? "1 year" : "30 days"})</button>
                      <button type="button" onClick={() => dismiss(m)} className={btnGhost + " min-h-11 px-3 text-sm"}>Not paid</button>
                    </>
                  )}
                  {st.state !== "admin" && !asked && (
                    <>
                      <button type="button" onClick={() => setPlan(m, 30)} className={btnGhost + " min-h-11 px-3 text-sm"}>+30 days</button>
                      <button type="button" onClick={() => setPlan(m, 365)} className={btnGhost + " min-h-11 px-3 text-sm"}>+1 year</button>
                      {m.planUntil && <button type="button" onClick={() => setPlan(m, 0)} className={btnGhost + " min-h-11 px-3 text-sm"}>End plan</button>}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function PricingSection() {
  const a = useAccount();
  return (
    <section id="pricing" aria-labelledby="pricing-h" className="scroll-mt-28 border-t border-ink-700 bg-ink-950 py-14 md:py-20">
      <SectionHead n="07" id="pricing-h" title="Pricing">
        Try everything free for {TRIAL_DAYS} days — no card needed. Then pick the plan that fits. The route, permit, quote and sheriff tools stay free; plans cover the live convoy radio and your saved settings across devices.
      </SectionHead>
      <YourPlan />
      <div className="grid gap-4 md:grid-cols-3">
        {PLANS.map((pl) => (
          <article key={pl.id} aria-labelledby={`plan-${pl.id}`} className={`${panel} relative flex flex-col p-5 sm:p-6 ${pl.best ? "border-amber" : ""}`}>
            {pl.best && <p className="absolute -top-3 left-5 rounded bg-amber px-2 py-0.5 font-mono text-xs font-bold uppercase text-ink-950">Best value</p>}
            <h3 id={`plan-${pl.id}`} className="font-display text-2xl font-bold uppercase tracking-wide">{pl.name}</h3>
            <p className="mt-2 font-display text-6xl font-black leading-none">{pl.price}<span className="ml-1 font-sans text-base font-semibold text-mist">{pl.per}</span></p>
            <p className="mt-2 text-sm text-mist">{pl.note}</p>
            <ul className="mt-4 grid flex-1 content-start gap-2">
              {pl.features.map((f) => (
                <li key={f} className="flex items-start gap-2 text-base"><Check width="18" height="18" aria-hidden="true" className="mt-0.5 shrink-0 text-ok" /> {f}</li>
              ))}
            </ul>
            <div className="mt-5 grid gap-2">
              {!a.user && <button type="button" onClick={() => a.openDialog("signup")} className={pl.best ? btnPrimary : btnGhost}>Start {TRIAL_DAYS}-day free trial</button>}
              {a.user && a.plan.state !== "admin" && <Subscribe plan={pl} light={pl.best} />}
              {a.user && a.plan.state !== "admin" && <PaidButton plan={pl} />}
            </div>
          </article>
        ))}
      </div>
      <p className="mt-4 max-w-3xl text-sm text-mist">
        {a.user && !anyLink
          ? "Online payment opens soon. In the meantime, ask your company admin to add your plan — it switches on straight away."
          : "Prices are in US dollars. After you pay, your company admin adds your time and your radio switches on straight away."}
      </p>
      {a.isAdmin && <p className="mt-8 text-sm text-mist">Company admin: manage members, payments and plans in the <a href="#admin" className="font-semibold text-bone underline underline-offset-4 hover:text-amber">admin dashboard</a>.</p>}
    </section>
  );
}

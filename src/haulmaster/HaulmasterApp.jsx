import { useEffect, useState } from "react";
import { HaulProvider, useHaul } from "./state.jsx";
import { pb } from "../lib/pb.js";
import { track } from "./track.js";
import AdminDashboard from "./AdminDashboard.jsx";
import RouteModule from "./RouteModule.jsx";
import PermitModule from "./PermitModule.jsx";
import RadioModule from "./RadioModule.jsx";
import QuoteModule from "./QuoteModule.jsx";
import SheriffModule from "./SheriffModule.jsx";
import ReelSection from "./ReelSection.jsx";
import PricingSection from "./PricingSection.jsx";
import TrackingSection from "./TrackingSection.jsx";
import PilotSection from "./PilotSection.jsx";
import GuideSection from "./GuideSection.jsx";
import { AccountProvider, useAccount } from "./account.jsx";
import AccountDialog, { AccountButton } from "./AccountDialog.jsx";

const NAV = [
  ["guide", "Guide"],
  ["route", "01 Route"],
  ["permit", "02 Permit"],
  ["radio", "03 Radio"],
  ["quote", "04 Quote"],
  ["sheriff", "05 Sheriffs"],
  ["reel", "06 Reel"],
  ["pricing", "07 Pricing"],
  ["tracking", "08 Tracking"],
  ["pilots", "09 Pilots"],
];

function Tile({ k, v, sub, tone }) {
  return (
    <div className="min-w-0 bg-ink-900 px-4 py-3">
      <dt className="font-mono text-xs uppercase text-mist">{k}</dt>
      <dd className={`truncate font-display text-2xl font-bold uppercase leading-tight ${tone || "text-bone"}`}>{v}</dd>
      <dd className="truncate font-mono text-xs text-mist">{sub}</dd>
    </div>
  );
}

let counted = false;

function Notice() {
  const [s, setS] = useState(null);
  useEffect(() => {
    const c = new AbortController();
    pb.send("/api/haul/status", { requestKey: null, signal: c.signal }).then(setS).catch(() => {});
    return () => c.abort();
  }, []);
  if (!s?.maintenance) return null;
  return (
    <p role="status" className="bg-amber px-4 py-3 text-center font-semibold text-ink-950">
      Maintenance: {s.message || "We’re making a quick update. Some things may be unavailable for a few minutes."}
    </p>
  );
}

function Shell() {
  const h = useHaul();
  const acct = useAccount();
  useEffect(() => { if (!counted) { counted = true; track("visit"); } }, []);
  const nav = acct.isAdmin ? [...NAV, ["admin", "10 Admin"]] : NAV;
  const rerouted = h.mode === "loop338";
  return (
    <div className="min-h-screen bg-ink-950 font-sans text-bone">
      <a href="#route" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-amber focus:px-4 focus:py-3 focus:font-bold focus:text-ink-950">Skip to the command console</a>

      <IndependenceBanner />
      <Notice />
      <header className="sticky top-0 z-30 border-b border-ink-700 bg-ink-950/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 sm:px-6 lg:flex-nowrap">
          <a href="#top" className="mr-auto flex shrink-0 items-center gap-2 py-1 lg:mr-0">
            <img src="logo-mark.png" alt="" width="40" height="40" className="size-10 rounded-lg" />
            <span className="leading-none">
              <span className="block font-display text-2xl font-black uppercase tracking-wider">Texas Haulmaster</span>
              <span className="hidden font-mono text-xs text-mist sm:block">Oversize &amp; Overweight Planning for Texas</span>
            </span>
          </a>
          <div className="order-2 lg:order-3"><AccountButton /></div>
          <nav aria-label="Modules" className="order-3 -mx-4 w-full min-w-0 overflow-x-auto px-4 sm:mx-0 sm:px-0 lg:order-2 lg:ml-auto lg:w-auto">
            <ul className="flex gap-1">
              {nav.map(([id, label]) => (
                <li key={id}><a href={`#${id}`} className="flex min-h-11 items-center whitespace-nowrap rounded px-3 font-mono text-sm text-bone hover:bg-ink-800 hover:text-amber focus-visible:outline-2 focus-visible:outline-amber">{label}</a></li>
              ))}
            </ul>
          </nav>
        </div>
      </header>

      <main id="top">
        <div className="relative overflow-hidden border-b border-ink-700">
          <div aria-hidden="true" className="hero-glow absolute inset-0" />
          <div className="relative mx-auto max-w-7xl px-4 pb-10 pt-12 sm:px-6 md:pb-14 md:pt-20">
            <p className="font-mono text-sm uppercase tracking-[0.25em] text-amber">Permian Basin · I-20 corridor · Live demo</p>
            <h1 className="mt-3 max-w-4xl font-display text-6xl font-black uppercase leading-[0.88] sm:text-8xl md:text-9xl">
              Big loads.<br /><span className="text-amber">Zero surprises.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-lg text-mist">
              One console for oversize and overweight moves in Texas: route around low bridges, permit the load, talk to the convoy, price the job and call in the sheriff — all wired together.
            </p>
            <p className="mt-6"><a href="#guide" className="inline-flex min-h-12 items-center rounded-md bg-amber px-5 font-bold uppercase tracking-wide text-ink-950 hover:bg-amber-hi focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber">New here? Start the guide</a></p>
            <div aria-hidden="true" className="hazard-bar mt-8 h-3 max-w-xl rounded-sm" />
          </div>
        </div>

        <div className="border-b border-ink-700 bg-ink-700">
          <dl className="mx-auto grid max-w-7xl grid-cols-2 gap-px lg:grid-cols-4">
            <Tile k="Load" v={h.ev.permitClass.replace("Legal load — no permit needed", "Legal load")} sub={h.summary} tone={h.ev.superheavy ? "text-amber" : ""} />
            <Tile k="Route" v={rerouted ? "Loop 338 bypass" : "I-20 East"} sub={`${h.miles} mi · ${h.hazard && !rerouted ? "hazard on route" : "clear"}`} tone={h.hazard && !rerouted ? "text-alert" : rerouted ? "text-ok" : ""} />
            <Tile k="Permit" v={h.permit ? "Issued" : "Not issued"} sub={h.permit ? h.permit.number : `Fees ${h.fees.total ? "$" + h.fees.total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—"}`} tone={h.permit ? "text-ok" : ""} />
            <Tile k="Convoy" v={`${h.roster.length} units`} sub={`${h.ev.escorts.count} pilot${h.ev.escorts.count === 1 ? "" : "s"} · ${h.deputies.length} ${h.deputies.length === 1 ? "deputy" : "deputies"}`} />
          </dl>
        </div>

        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <GuideSection isAdmin={acct.isAdmin} />
          <RouteModule />
          <PermitModule />
          <RadioModule />
          <QuoteModule />
          <SheriffModule />
          <ReelSection />
          <PricingSection />
          <TrackingSection />
          <PilotSection />
          <AdminDashboard />
        </div>
      </main>

      <footer className="border-t border-ink-700 bg-ink-900">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-8 text-sm text-mist sm:px-6 md:flex-row md:justify-between">
          <p><strong className="font-display text-xl uppercase text-bone">Texas Haulmaster</strong> · Oversize &amp; Overweight Planning for Texas</p>
          <p className="max-w-xl">Texas Haulmaster is an independent, privately operated service. It is not affiliated with, endorsed by, or connected to the Texas Department of Motor Vehicles (TxDMV), the Texas Department of Transportation (TxDOT), the Texas Department of Public Safety (TxDPS), or any county sheriff’s office. TxPROS is the official permit system of TxDMV. Texas Haulmaster does not issue permits, and nothing here is filed with or sent to any government agency. Limits, fees, bridge data, advisories and escort details shown are estimates or sample data. Always confirm with TxDMV, TxDOT and TxDPS before moving a load.</p>
        </div>
      </footer>
    </div>
  );
}


function IndependenceBanner() {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem("th-indep") === "1"; } catch { return false; } });
  if (hidden) return null;
  const close = () => { try { localStorage.setItem("th-indep", "1"); } catch {} setHidden(true); };
  return (
    <div role="note" className="relative border-b border-ink-700 bg-ink-900 px-10 py-2 text-center text-sm text-bone">
      Texas Haulmaster is an independent planning tool. It is not affiliated with, endorsed by, or operated by TxDMV, TxDOT, TxDPS or any county sheriff’s office.
      <button type="button" onClick={close} aria-label="Dismiss notice" className="absolute right-2 top-1/2 -translate-y-1/2 px-2 text-xl leading-none text-mist hover:text-bone">×</button>
    </div>
  );
}

export default function HaulmasterApp() {
  return (
    <HaulProvider>
      <AccountProvider>
        <Shell />
        <AccountDialog />
      </AccountProvider>
    </HaulProvider>
  );
}

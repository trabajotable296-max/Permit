import Check from "icon:circle-check";
import Warn from "icon:triangle-alert";
import Stop from "icon:octagon-alert";
import Minus from "icon:minus";
import { track } from "./track.js";

export function SectionHead({ n, title, children, id }) {
  return (
    <header className="mb-6 flex bg-ink-950 flex-col gap-3 md:mb-8 md:flex-row md:items-end md:justify-between">
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className="font-display text-6xl font-black leading-[0.8] text-amber md:text-7xl">{n}</span>
        <div>
          <h2 id={id} className="font-display text-3xl font-extrabold uppercase leading-none tracking-wide text-bone sm:text-4xl md:text-5xl">{title}</h2>
          {children && <p className="mt-2 max-w-2xl text-base text-mist">{children}</p>}
        </div>
      </div>
    </header>
  );
}

const BADGES = {
  clear: { cls: "border-ok/60 bg-ok/10 text-ok", Icon: Check, text: "CLEAR" },
  caution: { cls: "border-amber/70 bg-amber/10 text-amber", Icon: Warn, text: "CAUTION" },
  blocked: { cls: "border-alert/70 bg-alert/15 text-alert", Icon: Stop, text: "BLOCKED" },
  offroute: { cls: "border-ink-600 bg-ink-800 text-mist", Icon: Minus, text: "OFF ROUTE" },
};

export function StatusBadge({ status, label }) {
  const b = BADGES[status] || BADGES.clear;
  const { Icon } = b;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded border px-2 py-1 font-mono text-xs font-medium ${b.cls}`}>
      <Icon width="14" height="14" aria-hidden="true" />
      {label || b.text}
    </span>
  );
}

export const panel = "rounded-xl border border-ink-700 bg-ink-900";
export const btnPrimary =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-amber px-5 font-bold uppercase tracking-wide text-ink-950 transition hover:bg-amber-hi focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber disabled:cursor-not-allowed disabled:opacity-50";
export const btnGhost =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-ink-600 bg-ink-800 px-4 font-semibold text-bone transition hover:border-amber hover:text-amber focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber disabled:cursor-not-allowed disabled:opacity-50";
export const inputCls =
  "min-h-12 w-full rounded-md border border-ink-600 bg-ink-950 px-3 text-bone placeholder:text-mist focus:border-amber focus:outline-2 focus:outline-amber aria-[invalid=true]:border-alert";

export function printSection(name) {
  track(name + "_print");
  document.body.dataset.print = name;
  const done = () => { delete document.body.dataset.print; window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  window.print();
}

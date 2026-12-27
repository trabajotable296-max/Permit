import { useState } from "react";
import ArrowRight from "icon:arrow-right";
import Truck from "icon:truck";
import Headset from "icon:headset";
import Car from "icon:car";
import Shield from "icon:shield-check";
import Plus from "icon:plus";
import { SectionHead, panel } from "./ui.jsx";

// Plain-language walkthroughs, one per kind of visitor. Each step links to the section it talks about.
const ROLES = [
  {
    id: "driver",
    name: "Driver",
    Icon: Truck,
    blurb: "You’re moving the load. Plan it, permit it, and stay in touch with the convoy.",
    steps: [
      ["Enter your load", "permit", "Open the Permit section and type in your height, width, length and weight. Each figure gets a clear / caution / blocked badge, and the fees update as you type."],
      ["Check the route", "route", "The map shows I-20 with every bridge on the way. If one is too low or too weak for your load, press “Calculate Safe Reroute” and the route swings onto the Loop 338 bypass."],
      ["Finish the permit steps", "permit", "Add your operator details, then buy the real permit on TxPROS from the last step. When you’re back, save the purchase as a permit pack."],
      ["Keep the officer card handy", "permit", "Your saved permit pack makes a card with a QR code. Show it on your phone, or download the PDF so it works with no signal."],
      ["Share your trip", "tracking", "Sign in, choose “I’m driving” and start sharing. You get a private code (TRK-…) to give your office. Stop sharing whenever you like."],
      ["Talk to your convoy", "radio", "Hold the big button to talk. Voice is scrambled between your convoy’s phones. You’ll need a one-time PIN from your company admin."],
    ],
  },
  {
    id: "office",
    name: "Dispatcher",
    Icon: Headset,
    blurb: "You’re in the office. Price the job, watch the convoy and call for help.",
    steps: [
      ["Price the job", "quote", "Type your cost per mile and the profit you want. You get a clean quote you can copy, print or download as a PDF for your customer."],
      ["Follow a convoy", "tracking", "Choose “Office board”, paste the driver’s TRK code and watch speed, status and position on the map. “No signal” means nothing arrived in the last minute and a half."],
      ["Talk to the driver", "radio", "From the board, “Talk to convoy” switches the radio to the right channel. Channel 5 is Office Dispatch."],
      ["Find the right sheriff", "sheriff", "Search by county, seat or bridge advisory to see who to call for an escort and what to expect in each county."],
      ["Book a pilot car", "pilots", "Filter the pilot directory by area and service, then send a request. The pilot gets an email and answers from their dashboard."],
    ],
  },
  {
    id: "pilot",
    name: "Pilot car company",
    Icon: Car,
    blurb: "You supply escorts. Get listed, get requests, get paid for the miles.",
    steps: [
      ["Create your listing", "pilots", "Open Pilots, then “Pilot dashboard”. Sign in, add your company, areas you cover, services and rates, then save."],
      ["Wait for requests", "pilots", "When a driver books you, you get an email and the request appears in your dashboard with the day, route and load."],
      ["Accept or decline", "pilots", "Press Accept or Decline, or just call the driver. Their phone number is in the request."],
      ["Grow your listing", "pilots", "The free listing takes 2 vehicles and 3 requests a month. Pro and Fleet lift those limits and push you up the list. Subscribe, then press “Request” so your admin can switch it on."],
    ],
  },
  {
    id: "admin",
    name: "Company admin",
    Icon: Shield,
    blurb: "You look after the team: radio PINs, plans, payments and the service itself.",
    steps: [
      ["Open the Admin section", "admin", "It appears in the top menu only when you’re signed in as an admin. Start on Overview for visitors, downloads and orders."],
      ["Hand out radio PINs", "admin", "In Radio PINs, issue a one-time PIN for each driver. Remove a driver and the convoy’s voice key changes automatically."],
      ["Activate paid plans", "admin", "Stripe can’t tell the site about a payment, so check it in Stripe first. Then press Activate on the member in Members, or on the pilot request in Pilot services."],
      ["Pause things if you must", "admin", "Maintenance shows a banner to everyone and can pause the radio. Switch it off again when you’re done."],
    ],
  },
];

const FAQ = [
  ["Is it free?", "Route, permit planning, quotes and the sheriff directory are free. Every new account gets a 3-day free trial of the convoy radio and saved settings. After that, a plan keeps them going. See Pricing."],
  ["Do I need an account?", "Not to plan a load, check the route, make a quote or search sheriffs. You need one for the radio, saved settings, trip sharing, permit packs and pilot requests."],
  ["Why won’t my radio unlock?", "The radio needs two things: a one-time PIN from your company admin, and an active trial or plan. Sign in, enter the PIN, and allow the microphone when your phone asks."],
  ["Is this the official permit?", "No. This console helps you plan and keeps your paperwork together. You buy the real permit on TxPROS, and fees, limits and bridge data here are illustrative, so always confirm with TxDMV, TxDOT and TxDPS."],
  ["Does trip sharing drain my battery?", "It uses your phone’s location and keeps the screen awake while you share. Plug in, or stop sharing when you park. Only your latest position is kept, never a trail."],
  ["Who sees my details?", "Pilot companies see your phone number only on a request you send them, never your email. The officer card only shows what you typed in, and says so clearly."],
  ["I paid but nothing changed.", "Press “I’ve paid — tell my admin” on your plan card. Your admin checks the payment and switches it on, usually the same day."],
];

function Step({ i, title, text, to, last }) {
  return (
    <li className="relative grid bg-ink-900 grid-cols-[3rem_1fr] gap-x-4 pb-6 last:pb-0 sm:grid-cols-[4rem_1fr] sm:gap-x-6">
      {!last && <span aria-hidden="true" className="absolute bottom-0 left-6 top-12 w-px bg-ink-600 sm:left-8" />}
      <span aria-hidden="true" className="relative z-10 flex size-12 items-center justify-center rounded-full border-2 border-amber bg-ink-950 font-display text-2xl font-black text-amber sm:size-16 sm:text-4xl">{i}</span>
      <div className="min-w-0 pt-1 sm:pt-3">
        <h4 className="font-display text-2xl font-extrabold uppercase leading-none tracking-wide text-bone sm:text-3xl"><span className="sr-only">Step {i}: </span>{title}</h4>
        <p className="mt-2 max-w-2xl text-base text-mist">{text}</p>
        <a href={`#${to}`} className="mt-2 inline-flex min-h-11 items-center gap-1.5 font-mono text-sm font-semibold text-amber underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-amber">
          Take me there <ArrowRight width="16" height="16" aria-hidden="true" />
        </a>
      </div>
    </li>
  );
}

export default function GuideSection({ isAdmin }) {
  const [role, setRole] = useState("driver");
  const roles = ROLES;
  const cur = roles.find((r) => r.id === role) || roles[0];
  return (
    <section id="guide" aria-labelledby="guide-h" className="scroll-mt-28 bg-ink-950 py-14 md:py-20">
      <SectionHead n="00" id="guide-h" title="How to use it — a quick guide">
        Pick the job that sounds most like yours and follow the steps. Each one jumps to the right part of the page. It takes about five minutes.
      </SectionHead>

      <div role="group" aria-label="Who is this guide for?" className="grid bg-ink-950 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {roles.map((r) => {
          const on = r.id === role;
          const { Icon } = r;
          return (
            <button
              key={r.id}
              type="button"
              aria-pressed={on}
              onClick={() => setRole(r.id)}
              className={`flex min-h-20 items-center gap-3 rounded-xl border-2 px-4 py-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber ${on ? "border-amber bg-amber text-ink-950" : "border-ink-600 bg-ink-900 text-bone hover:border-amber"}`}
            >
              <Icon width="28" height="28" aria-hidden="true" className="shrink-0" />
              <span className="font-display text-2xl font-extrabold uppercase leading-none tracking-wide">
                {r.name}
                {r.id === "admin" && !isAdmin ? <span className="mt-1 block font-mono text-xs font-medium normal-case tracking-normal">Admins only</span> : null}
              </span>
            </button>
          );
        })}
      </div>

      <div className={`${panel} mt-5 bg-ink-900 p-5 sm:p-8`} aria-live="polite">
        <h3 className="font-display text-3xl font-black uppercase leading-none text-bone sm:text-4xl">{cur.name}: your steps</h3>
        <p className="mt-2 max-w-2xl text-base text-mist">{cur.blurb}</p>
        <ol className="mt-6 grid">
          {cur.steps.map(([title, to, text], i) => <Step key={cur.id + title} i={i + 1} title={title} text={text} to={to} last={i === cur.steps.length - 1} />)}
        </ol>
      </div>

      <div className="mt-10">
        <h3 className="font-display text-3xl font-extrabold uppercase leading-none tracking-wide text-bone">Quick answers</h3>
        <div className="mt-4 grid gap-2 lg:grid-cols-2 lg:items-start">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group rounded-lg border border-ink-700 bg-ink-900 open:border-amber">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold text-bone marker:hidden focus-visible:outline-2 focus-visible:outline-amber [&::-webkit-details-marker]:hidden">
                {q}
                <Plus width="20" height="20" aria-hidden="true" className="shrink-0 text-amber transition group-open:rotate-45" />
              </summary>
              <p className="px-4 pb-4 text-base text-mist">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

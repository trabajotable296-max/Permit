// Haulmaster Pro: 3-day free trial from sign-up, then a paid plan.
// Paste each hosted payment page link (public URL) between the quotes to switch the Subscribe buttons on.
export const PAYMENT_LINKS = {
  monthly: "https://buy.stripe.com/00w8wI3gVdde5Gf1oucwg00",
  annual: "https://buy.stripe.com/14A4gs2cR3CEd8H1oucwg01",
  fleet: "https://buy.stripe.com/3cIfZa18Ngpq6Kjc38cwg02",
};

// One-time optional "Permit planning fee" payment page (the amount is set on the Stripe page).
export const PLANNING_FEE_LINK = "https://buy.stripe.com/bJefZaeZDehic4Dgjocwg03";

export const PLANNING_FEE_LABEL = "$5.00";

export const TRIAL_DAYS = 3;

export const PLANS = [
  { id: "monthly", name: "Driver", price: "$29", per: "/ month", note: "One driver or pilot. Cancel any time.", features: ["Convoy PTT radio, scrambled", "Saved load, operator and radio settings", "Live route map and bridge warnings", "Copy load summary to TxPROS"] },
  { id: "annual", name: "Driver · Annual", price: "$249", per: "/ year", note: "About $20.75 a month. Two months free.", best: true, features: ["Everything in Driver", "Two months free", "Price held for the year"] },
  { id: "fleet", name: "Fleet", price: "$99", per: "/ month", note: "Up to 5 drivers or pilots under one company admin.", features: ["Everything in Driver, for 5 people", "Company admin: radio PINs and members", "Change the convoy key on demand"] },
];

const DAY = 86400000;
const at = (v) => { const t = new Date(String(v || "").replace(" ", "T")).getTime(); return Number.isNaN(t) ? 0 : t; };

// state: "guest" | "trial" | "active" | "expired" | "admin"
export function planState(user, now = Date.now()) {
  if (!user) return { state: "guest", access: false };
  if (user.role === "admin") return { state: "admin", access: true };
  const paidUntil = at(user.planUntil);
  if (paidUntil > now) return { state: "active", access: true, until: paidUntil, daysLeft: Math.ceil((paidUntil - now) / DAY) };
  if (user.noTrial) return { state: "expired", access: false, until: at(user.created), noTrial: true };
  const trialEnds = at(user.created) + TRIAL_DAYS * DAY;
  if (trialEnds > now) return { state: "trial", access: true, until: trialEnds, daysLeft: Math.max(1, Math.ceil((trialEnds - now) / DAY)) };
  return { state: "expired", access: false, until: trialEnds };
}

export const fmtDate = (ms) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

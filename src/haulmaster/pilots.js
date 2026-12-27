// Pilot-car services: what they offer, and the membership tiers for pilot-service companies.
// Prices are the owner's to change. Paste a hosted payment page link under PILOT_PAYMENT_LINKS to show a Subscribe button.
export const PILOT_SERVICES = [
  { id: "lead", name: "Lead escort", blurb: "Front pilot car" },
  { id: "chase", name: "Chase escort", blurb: "Rear pilot car" },
  { id: "pole", name: "Height pole", blurb: "Clearance checks ahead of the load" },
  { id: "survey", name: "Route survey", blurb: "Drive the route before the move" },
  { id: "steer", name: "Steer / rear steer", blurb: "Steerable trailers and tight turns" },
  { id: "night", name: "Night & weekend", blurb: "Moves outside normal hours" },
];

export const serviceName = (id) => PILOT_SERVICES.find((s) => s.id === id)?.name || id;

export const PILOT_PAYMENT_LINKS = { pro: "https://buy.stripe.com/8x2cMY18N0qs9Wvc38cwg04", fleet: "https://buy.stripe.com/8x2cMY18N0qs9Wvc38cwg04" };

export const PILOT_TIERS = [
  { id: "free", name: "Listed", price: "Free", per: "", vehicles: 2, note: "Get found by drivers and dispatchers.", features: ["Your listing in the pilot directory", "Rates, services and service area shown", "Up to 2 vehicles", "3 booking requests a month"] },
  { id: "pro", name: "Pro", price: "$39", per: "/ month", vehicles: 6, note: "For owner-operators who want steady work.", best: true, features: ["Unlimited booking requests", "Pro badge, listed above free listings", "Up to 6 vehicles", "Phone and request alerts in your dashboard"] },
  { id: "fleet", name: "Fleet", price: "$99", per: "/ month", vehicles: 30, note: "For pilot-car companies with several crews.", features: ["Everything in Pro", "Fleet badge, listed first", "Up to 30 vehicles", "One listing for the whole company"] },
];

export const tierName = (id) => PILOT_TIERS.find((t) => t.id === id)?.name || "Listed";
export const money = (n, d = 2) => "$" + Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: n % 1 ? d : 0, maximumFractionDigits: d });

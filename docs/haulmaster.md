# Texas Haulmaster — how the site is put together

One page, five interlinked modules, all in `src/haulmaster/`. `src/App.jsx` just renders `HaulmasterApp`.
`public/texas-haulmaster.html` is a tiny redirect to the home page (the platform build only supports one entry page).

- `state.jsx` — single provider (`useHaul()`): load inputs (strings) → parsed `load`, `ev` (limits check), `fees`, route `mode` (`i20`|`loop338`), `hazard`, `bridges` (status per structure), feed, radio log, operator, issued permit, sheriff `dispatched`, derived `roster`, admin `codes`/`unlocked`. Everything is in-memory demo state (nothing persisted).
- `data.js` — Texas legal limits, illustrative fee schedule, bridges, counties, radio channels, formatting helpers, `evaluateLoad`, `computeFees`, `bridgeStatus`.
- `Corridor3D.jsx` — three.js scene (own orbit/zoom/pitch controls, convoy, bridges, Loop 338 bypass). Props drive it through an internal `api` object. World scale `FT` = 0.12 units/ft. Hazard bridge id `b4` at x=35; bypass runs x=16..50.
- `GoogleMap3D.jsx` — key dialog (Radix) + optional Google Maps 3D view; key held in memory only.
- `CombinedMap.jsx` — default "Live map + route" view: a Google-style road map (maps.google.com keyless embed, Pecos→Midland, via Odessa in bypass mode) with a Layers button (map type Default/Satellite/Terrain/Live traffic; Live traffic swaps to the Waze embed because Waze cannot be overlaid) and detail toggles (TxPROS route strip, bridges). Toolbar above the map: Drive in Waze, Copy route to Waze (per-leg waze.com/ul links, approximate stops, on-route structure list), Google Maps, Apple Maps, Waze map links. Route strip is schematic, not geo-registered. The 3D sim stays mounted (invisible) behind it so the HUD keeps updating.
- `RouteModule.jsx` (01), `PermitModule.jsx` (02, includes `Receipt` + QR), `RadioModule.jsx` (03), `QuoteModule.jsx` (04), `SheriffModule.jsx` (05).
- `qr.js` — small QR encoder (byte mode, level L, v1–6; payloads ≤ ~130 bytes). `audio.js` — Web Audio radio engine.
- Print: `printSection('permit'|'quote')` sets `body[data-print]`; print CSS in `index.css` shows only `#permit-receipt` / `#quote-sheet`.
- Only dependency of its own: `three`.

## Reel section
`ReelSection.jsx` (nav item 06) embeds the Facebook reel (share link in `REEL_URL`) in a 9:16 frame with a "Watch on Facebook" fallback link. To change the video, edit `REEL_URL`.

## Accounts & saved preferences
- Auth collection `members` (open signup; each member can only see/edit their own record). Fields: `name`, `prefs` (json: `{ load, operator, radio:{channel,vol} }`). Shared client in `src/lib/pb.js`.
- `account.jsx` — `AccountProvider`/`useAccount()` (sits inside `HaulProvider`): `user`, `openDialog(mode)`, `signUp`, `logIn`, `logOut`, `savePrefs`. Refreshes the session on startup and applies stored prefs via `applyPrefs`; signup stores the current state as the first prefs. No email verification, no password reset yet.
- `AccountDialog.jsx` — header `AccountButton` + Radix dialog (sign in / create account tabs, or profile with "Save my settings").
- `state.jsx` exposes `applyPrefs`, `snapshotPrefs`, `radioPrefs`/`setRadioPrefs`, `prefsVersion`; `RadioModule` seeds channel/volume from `radioPrefs` and reports changes back.
- Permit step 2 shows a "Sign in to save my details" button for signed-out visitors.
- Permit module links out to the official TxPROS site (https://txpros.txdmv.gov/, new tab) via `TxprosLink`: a banner above the wizard and a button on the checkout step.
- `CopySummary` (permit module) copies a plain-text load/operator/fee summary to the clipboard, next to each TxPROS link.

## Radio access (one-time PINs)
- Convoy radio is unlocked per member account, not per browser. `members` has `role` (member|admin) and `radio` (bool); neither can be set through signup or self-edit (rules block both) — an admin is promoted by the agent/owner only.
- `pb_hooks/radio.pb.js`: `POST /api/haul/radio/redeem` (signed-in member spends a `TXH-######` PIN, sets `radio=true`), and admin-only `GET /api/haul/radio/admin`, `POST .../codes` (issue), `.../codes/revoke`, `.../drivers/remove`. PINs live in the private `radio_codes` store (agent/hook only).
- `account.jsx` exposes `isAdmin`, `radioReady` (radio or admin) and `redeemPin`. `RadioModule`: `Gate` (sign in → enter PIN), `Console`, `AdminPanel` (admins only).
- PTT button: hold with pointer, Space or Enter; optional "tap to talk, tap to send" latch mode for users who cannot hold.

### Live scrambled voice
- Files: `live.js` (pure: AES-256-GCM seal/open, HKDF per-channel key, 8 kHz µ-law, downsampler), `link.js` (key fetch, send queue, receive via realtime subscribe + 1.2 s poll fallback, dedupe by record id), `audio.js` (mic capture via ScriptProcessor in 0.2 s chunks, `playPcm` jitter-buffered playback, radio band-pass), `RadioModule.jsx` Console (mic button, link status, presence, TX/RX).
- Store `radio_frames` (ch, kind a|p|e, sender, name, seq, kv, blob): list/view/create only for members with radio=true or role=admin, create requires sender = auth id; no update/delete for members. `pb_hooks/radio_live.pb.js` validates each frame and deletes frames older than 20 s after every create (no cron). Voice is only relayed.
- Key: `radio_secrets` (private) holds one convoy secret + version. `GET /api/haul/radio/key` returns it to unlocked members only; admin `POST /api/haul/radio/key/rotate`; removing a driver rotates it automatically. Frames carry `kv`; clients refetch when a higher version appears. Window event `txh-key-rotated` makes the local link refetch.
- Presence: each client sends a tiny "p" frame every 8 s on its channel; entries older than 20 s are dropped. If nobody else is on the channel after a live transmission, the demo roster answers (practice mode when mic is off or the link is down).
- Mic permission is requested from a button or the first PTT press (that press does not transmit).

## Plans & pricing
- 3-day free trial counted from `members.created`; paid time is `members.planUntil` (date, admin-only: rules block it on signup/self-edit). Logic in `src/haulmaster/plans.js` (planState, PLANS prices: Driver $29/mo, Annual $249/yr, Fleet $99/mo for 5). Admins always have access.
- Only the convoy radio (and saved settings) sit behind the plan; route/permit/quote/sheriff stay free. Server-side: `GET /api/haul/radio/key` returns 402 and frame creation is refused once trial and plan have both ended (pb_hooks/radio_live.pb.js).
- `pb_hooks/plan.pb.js`: admin-only `GET /api/haul/plan/members`, `POST /api/haul/plan/set {id, days}` (days 0 ends the plan; extends from the later of now / current end).
- `PricingSection.jsx` (#pricing, nav 07): plan cards, "Your plan" line, admin Members & plans panel, `PlanNotice` (trial banner / trial-ended panel shown in the radio section). Subscribe buttons use `PAYMENT_LINKS` in plans.js (hosted payment page URLs; empty until the owner supplies them). Subscribe links are connected (monthly, annual, fleet). No payment webhook: after payment the driver presses "I’ve paid — tell my admin" on the plan card (POST /api/haul/plan/paid sets members.paidPlan + paidAt; both are blocked from self-edit by rules and cleared by plan/set). Admin Members panel lists these first with Activate (+30 days / +1 year) and Not paid (plan/set {dismiss:true}).


### Fair trials (one per person)
- `pb_hooks/trial_guard.pb.js` runs on member sign-up (skipped for superuser-created accounts). Requires `phone` (10-15 digits, stored as digits); refuses a phone or a canonical email already claimed (Gmail dots/+tags, googlemail, iCloud +tags, me.com/mac.com); sets `members.noTrial` when 3 trial accounts already came from the same network in 30 days.
- Network = last public address in X-Forwarded-For / X-Real-IP (via requestInfo().headers), hashed; no public address means the network check is skipped. Claims live in private `trial_claims` (key unique: email:..., phone:..., ip:hash:memberId) and survive account deletion.
- `planState` treats `noTrial` as expired (no trial); radio_live.pb.js checks it server-side. `phone`/`noTrial` cannot be set or edited by members (rules). Admin Members panel shows phone and No trial, and can add time. Sign-in with Google/Apple is not available on the platform; the phone number is not SMS-verified.

## Admin dashboard (section 10, admins only)
- `src/haulmaster/AdminDashboard.jsx` (#admin, nav "10 Admin" shown only when `members.role = admin`). Tabs: Overview, Orders & payments, Downloads & usage, Members (reuses exported `PlansAdmin`), Pilot services (`PilotAdmin`), Radio PINs (reuses exported `AdminPanel` from RadioModule), Maintenance. The radio and pricing sections only link to it for admins.
- Private stores (agent-only rules, written by hooks): `orders` (memberId/email/name, plan, amount, days, status requested|activated|dismissed, source driver|admin, note), `site_events` (type), `app_settings` (key unique `maintenance`, value JSON {on, message, radioPaused}).
- `pb_hooks/plan.pb.js`: `plan/paid` writes a `requested` order; `plan/set` marks it `activated` (amount from plan price 29/249/99) or writes an admin order (amount counted only when body.plan is given); `dismiss:true` marks it `dismissed`. Revenue = sum of activated orders (confirmed by the admin; no payment webhook).
- `pb_hooks/admin.pb.js`: public `GET /api/haul/status` (maintenance banner, shown by `Notice` in HaulmasterApp) and `POST /api/haul/track {type}` (whitelisted types); admin-only `GET /api/haul/admin/overview`, `GET /api/haul/admin/orders`, `POST /api/haul/admin/maintenance`, `POST /api/haul/admin/cleanup {what: frames|pins|events}`.
- `radio_live.pb.js` refuses non-admins (key route 503, frame create forbidden) while maintenance is on with `radioPaused`.
- Usage counting: `src/haulmaster/track.js` (`track(type)`) called for visit, summary_copy, route_copy, quote_copy, permit_print/quote_print (via printSection), txpros_click.

- Payment alert: `plan/paid` emails every company admin once (one message, Reply-To the driver; skipped if the same driver+plan asked in the last 10 minutes). The saved order is the source of truth; mail failure is logged only. Members tab has a members spreadsheet export (client-side CSV).

- Permit planning fee: optional one-time Stripe link (`PLANNING_FEE_LINK` in plans.js) shown on the last permit step; not enforced (Stripe does not notify the site, so copy/print stay free). Clicks counted as `fee_click` (allowed in admin.pb.js, listed in AdminDashboard). Amount shown from `PLANNING_FEE_LABEL` ($5.00) in plans.js; keep it in step with the Stripe page.

## Permit pack (after buying on TxPROS)
- TxPROS cannot redirect back to the site, so the driver returns on their own and saves the purchase in "After you buy: your permit pack" (`permits.jsx` `PermitPack`, rendered under the wizard in PermitModule). Form: confirmation number (required), permit number, valid from/through; load, escorts, operator and route come from the wizard state.
- Private store `permits` (agent/hook only; token unique). `pb_hooks/permits.pb.js`: members `POST /api/haul/permit/save`, `GET .../mine`, `POST .../remove`; public `GET /api/haul/permit/view/{token}` returns one record by its 20-char private token. Deleting a member removes their permits.
- Officer page: App.jsx renders `OfficerView` (light, printable, no sign-in) when the URL has `?permit=<token>`; `shareUrl(token)` builds the link from `document.baseURI`. Card includes a QR of the link and a clear notice that the record is driver-entered and NOT verified with TxDMV (do not remove that notice).
- Events tracked: permit_saved, permit_card_open, permit_link_copy (admin dashboard Downloads & usage). No tracking on the officer page.

## PDF downloads
- `pdf.js` is a dependency-free PDF writer (Letter pages, Helvetica/Courier, boxes, QR from `qr.js`; text is mapped to Latin-1). `permitPdf(p, url)` = officer card with QR; `textPdf(title, text, sub)` = load summary / quote (ALL-CAPS lines become headings). `savePdf(blob, name)` downloads and counts `pdf_download`.
- Buttons: Download PDF on each saved permit and on the public officer page (works offline once saved), next to Copy load summary, and in the quote tool.

## Live convoy tracking (section 08)
- `TrackingSection.jsx`: signed-in members pick "Office board" or "I'm driving". Driver: `ShareTrip` takes a GPS fix, POST `/api/haul/trip/start` (returns a private code TRK-XXXXX), then watchPosition + a ping every 10 s (`trip/ping`, also carries state rolling|stopped|hazard|inspection), screen wake lock, `trip/end`. Office: `OfficeBoard` follows a trip by code (`trip/follow`, `trip/unfollow`), polls `GET trip/watch` every 6 s (admins can add `?all=1`), shows a keyless Google map embed of the last position, speed, status, load, permit confirmation, and "Talk to convoy" (`tuneRadio(channel)` in state.jsx switches the radio to the trip's channel and scrolls to #radio). Live = ping within 90 s, otherwise "No signal".
- Private store `trips` (agent/hook only; code unique). Only the latest position is kept (no history); ended trips are deleted after 2 days on the next start; watchers is a comma list of member ids. `pb_hooks/trips.pb.js`. Deleting an account removes its trips (hook in pilot.pb.js).
- Radio channel 5 "OFFICE DISPATCH" added (radio_live.pb.js allows ch 1-5; state.jsx clamps 1-5). Office staff still need the radio unlocked (PIN + plan) to talk.

## Pilot car services (section 09)
- `PilotSection.jsx` tabs: Find a pilot (public directory with filters, average rates, request form, "Your requests"), Pilot dashboard (create/edit listing, booking requests with Accept/Decline, membership), Memberships (tier cards). `pilots.js` holds services, tiers (Listed free: 2 vehicles, 3 requests/month; Pro $39: 6 vehicles, unlimited; Fleet $99: 30 vehicles, unlimited, listed first) and `PILOT_PAYMENT_LINKS` (one Stripe link that offers both Pro and Fleet is set for both tiers; members still press "Request Pro/Fleet" after paying and the admin activates).
- Private stores `pilot_services` (one per member; tier, tierUntil, reqTier, hidden) and `pilot_requests` (locked = beyond the 3 free requests in a month; hidden from a free pilot until upgraded). `pb_hooks/pilot.pb.js`: public `GET pilot/list` (no email/member id); member `mine`, `save`, `remove`, `tier-request`, `request` (5/day per driver, one per pilot per day), `respond`, `sent`; admin `pilot/admin`, `pilot/admin/tier {id, tier, days}|{hide}|{dismiss}`. Each new booking request emails the pilot (listing email, else account email); a request beyond the 3 free only says one is waiting, with no details, and the driver’s email is never included. The request is saved first and a failed send never fails it. Vehicle caps are enforced on save. No real sample listings are seeded; an empty directory shows a labelled "Sample listing" card.
- Admin Pilot services tab shows pending membership requests first. Events: pilot_request. Listings are self-described; the page says certifications/insurance/rates are not verified.

## Guide (section 00)
- `GuideSection.jsx` (#guide, nav "Guide", first in NAV; hero has a "New here? Start the guide" button). Role buttons (Driver, Dispatcher, Pilot car company, Company admin; `aria-pressed`) swap an ordered list of steps, each linking to the section it describes; below it a native `<details>` Quick answers list. Content is the `ROLES` and `FAQ` arrays at the top of the file: update them when a feature, price or limit changes (trial length, PIN rule, pilot tier limits).

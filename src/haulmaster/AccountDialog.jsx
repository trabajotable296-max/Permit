import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import XIcon from "icon:x";
import UserIcon from "icon:user-round";
import SaveIcon from "icon:save";
import OutIcon from "icon:log-out";
import { useAccount } from "./account.jsx";
import { useHaul } from "./state.jsx";
import { btnGhost, btnPrimary, inputCls } from "./ui.jsx";

export function AccountButton() {
  const a = useAccount();
  const first = (a.user?.name || a.user?.email || "").split(/[\s@]/)[0];
  return a.user ? (
    <button type="button" onClick={() => a.openDialog()} className="flex min-h-11 shrink-0 items-center gap-2 rounded-md border border-amber/60 bg-ink-800 px-3 font-mono text-sm text-bone hover:border-amber hover:text-amber focus-visible:outline-2 focus-visible:outline-amber">
      <UserIcon width="18" height="18" aria-hidden="true" />
      <span className="max-w-[9ch] truncate sm:max-w-[16ch]">{first}</span>
      <span className="sr-only">— my account</span>
    </button>
  ) : (
    <button type="button" onClick={() => a.openDialog("login")} className="flex min-h-11 shrink-0 items-center gap-2 rounded-md bg-amber px-3 font-bold uppercase tracking-wide text-ink-950 hover:bg-amber-hi focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber">
      <UserIcon width="18" height="18" aria-hidden="true" />
      Sign in
    </button>
  );
}

function Field({ id, label, error, help, ...rest }) {
  const describe = [error && `${id}-err`, help && `${id}-help`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="grid gap-1.5 bg-ink-900">
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      <input id={id} className={inputCls} aria-invalid={error ? "true" : undefined} aria-describedby={describe} {...rest} />
      {help && <p id={`${id}-help`} className="text-sm text-mist">{help}</p>}
      {error && <p id={`${id}-err`} className="text-sm font-semibold text-alert">{error}</p>}
    </div>
  );
}

function AuthForm() {
  const a = useAccount();
  const [mode, setMode] = useState(a.dialogMode);
  const [f, setF] = useState({ name: "", email: "", phone: "", password: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const signup = mode === "signup";

  const submit = async (e) => {
    e.preventDefault();
    const local = {};
    if (signup && f.name.trim().length < 2) local.name = "Tell us your name.";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) local.email = "Enter a valid email address.";
    if (signup && f.phone.replace(/\D/g, "").length < 10) local.phone = "Enter your mobile number with area code.";
    if (!f.password) local.password = signup ? "Choose a password of at least 8 characters." : "Enter your password.";
    else if (signup && f.password.length < 8) local.password = "Use a password of at least 8 characters.";
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    const r = signup
      ? await a.signUp({ name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim(), password: f.password })
      : await a.logIn({ email: f.email.trim(), password: f.password });
    setBusy(false);
    if (!r.ok) setErrors(r.errors);
  };

  const tab = (m, label) => (
    <button type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setErrors({}); }}
      className={`min-h-11 flex-1 rounded px-3 font-bold uppercase tracking-wide focus-visible:outline-2 focus-visible:outline-amber ${mode === m ? "bg-amber text-ink-950"   : "bg-ink-950 text-bone hover:text-amber"}`}>{label}</button>
  );

  return (
    <form onSubmit={submit} noValidate className="mt-5 grid gap-4 bg-ink-900">
      <div className="flex gap-1 rounded-md border border-ink-600 bg-ink-950 p-1">{tab("login", "Sign in")}{tab("signup", "Create account")}</div>
      {signup && <Field id="acc-name" label="Your name" autoComplete="name" value={f.name} onChange={set("name")} error={errors.name} />}
      <Field id="acc-email" label="Email" type="email" autoComplete="email" value={f.email} onChange={set("email")} error={errors.email} />
      {signup && <Field id="acc-phone" label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onChange={set("phone")} error={errors.phone} help="One free trial per driver. We use this only to keep trials fair. We won’t text you." />}
      <Field id="acc-pass" label="Password" type="password" autoComplete={signup ? "new-password" : "current-password"} value={f.password} onChange={set("password")} error={errors.password}
        help={signup ? "At least 8 characters." : undefined} />
      {errors.form && <p role="alert" className="rounded-md border border-alert/70 bg-alert/15 p-3 text-sm font-semibold text-bone">{errors.form}</p>}
      <button type="submit" disabled={busy} className={btnPrimary}>{busy ? "One moment…" : signup ? "Create my account" : "Sign in"}</button>
      {signup && <p className="text-sm text-mist">Your current load, operator details and radio settings are saved to your new account straight away.</p>}
    </form>
  );
}

function Profile() {
  const a = useAccount();
  const h = useHaul();
  const [name, setName] = useState(a.user?.name || "");
  const [status, setStatus] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const op = h.operator;
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setStatus(""); setErr("");
    const r = await a.savePrefs(name.trim());
    setBusy(false);
    if (r.ok) setStatus(`Saved at ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}. These settings will be waiting next time you sign in.`);
    else setErr(r.errors.form || "We couldn’t save that. Please try again.");
  };
  const rows = [
    ["Load", h.summary],
    ["Operator", [op.name, op.company].filter(Boolean).join(" · ") || "Not filled in yet"],
    ["Radio", `Channel ${h.radioPrefs.channel} · volume ${h.radioPrefs.vol}%`],
  ];
  return (
    <form onSubmit={save} className="mt-5 grid gap-4 bg-ink-900">
      <p className="font-mono text-sm text-mist">Signed in as <span className="text-bone">{a.user.email}</span></p>
      <Field id="acc-pname" label="Your name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      <div>
        <h3 className="font-mono text-xs font-bold uppercase tracking-widest text-amber">What will be saved</h3>
        <dl className="mt-2 divide-y divide-ink-700 rounded-md border border-ink-700 bg-ink-950">
          {rows.map(([k, v]) => (
            <div key={k} className="grid gap-0.5 px-3 py-2 sm:grid-cols-[6rem_1fr] sm:gap-3">
              <dt className="font-mono text-sm text-mist">{k}</dt>
              <dd className="break-words text-sm">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div role="status" className="min-h-6 text-sm font-semibold text-ok">{status}</div>
      {err && <p role="alert" className="text-sm font-semibold text-alert">{err}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className={btnPrimary}><SaveIcon width="18" height="18" aria-hidden="true" />{busy ? "Saving…" : "Save my settings"}</button>
        <button type="button" onClick={() => { a.logOut(); a.setDialogOpen(false); }} className={btnGhost}><OutIcon width="18" height="18" aria-hidden="true" />Sign out</button>
      </div>
    </form>
  );
}

export default function AccountDialog() {
  const a = useAccount();
  const wasOut = useRef(!a.user);
  // Close the sheet once a sign-in or sign-up goes through.
  useEffect(() => {
    if (a.user && wasOut.current && a.dialogOpen) a.setDialogOpen(false);
    wasOut.current = !a.user;
  }, [a]);
  return (
    <Dialog.Root open={a.dialogOpen} onOpenChange={a.setDialogOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/70" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[min(94vw,30rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-ink-600 bg-ink-900 p-5 text-bone shadow-2xl sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <Dialog.Title className="font-display text-3xl font-extrabold uppercase leading-none tracking-wide">{a.user ? "My account" : "Driver login"}</Dialog.Title>
            <Dialog.Close className="grid size-11 shrink-0 place-items-center rounded-md border border-ink-600 hover:border-amber" aria-label="Close"><XIcon width="18" height="18" /></Dialog.Close>
          </div>
          <Dialog.Description className="mt-3 text-mist">
            {a.user ? "Keep your usual load, operator details and radio settings ready on every visit." : "Sign in to bring your saved load, operator details and radio settings back automatically."}
          </Dialog.Description>
          {a.user ? <Profile key={a.user.id} /> : <AuthForm key={a.dialogMode + String(a.dialogOpen)} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

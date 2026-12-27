import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { pb } from "../lib/pb.js";
import { useHaul } from "./state.jsx";
import { planState } from "./plans.js";

const Ctx = createContext(null);
export const useAccount = () => useContext(Ctx);

function explain(err, mode) {
  const data = err?.response?.data || {};
  if (err?.isAbort) return { form: "That took too long. Please try again." };
  if (err?.status === 0) return { form: "We couldn’t reach the server. Check your connection and try again." };
  if (mode === "login") return { form: "That email and password don’t match. Check them and try again." };
  const out = {};
  if (data.email) out.email = data.email.code === "email_alias" ? data.email.message : /unique|use/i.test(data.email.message || "") ? "There’s already an account with this email. Try signing in instead." : "Enter a valid email address.";
  if (data.phone) out.phone = data.phone.message || "Enter a real mobile number with area code.";
  if (data.password) out.password = "Use a password of at least 8 characters.";
  if (!out.email && !out.password && !out.phone) out.form = "We couldn’t save that. Please try again.";
  return out;
}

export function AccountProvider({ children }) {
  const h = useHaul();
  const { applyPrefs, snapshotPrefs } = h;
  const [user, setUser] = useState(() => (pb.authStore.isValid ? pb.authStore.record : null));
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState("login");

  useEffect(() => pb.authStore.onChange(() => setUser(pb.authStore.isValid ? pb.authStore.record : null)), []);

  // Welcome a returning member back: refresh the session and bring their saved settings in.
  useEffect(() => {
    if (!pb.authStore.isValid) return undefined;
    let live = true;
    pb.collection("members").authRefresh({ requestKey: null })
      .then((r) => { if (live) applyPrefs(r.record.prefs); })
      .catch(() => { if (live) pb.authStore.clear(); });
    return () => { live = false; };
  }, [applyPrefs]);

  const openDialog = useCallback((mode = "login") => { setDialogMode(mode); setDialogOpen(true); }, []);

  const signUp = useCallback(async ({ name, email, password, phone }) => {
    try {
      await pb.collection("members").create({ name, email, password, phone, passwordConfirm: password, prefs: snapshotPrefs() }, { requestKey: null });
      await pb.collection("members").authWithPassword(email, password, { requestKey: null });
      return { ok: true };
    } catch (e) { return { ok: false, errors: explain(e, "signup") }; }
  }, [snapshotPrefs]);

  const logIn = useCallback(async ({ email, password }) => {
    try {
      const r = await pb.collection("members").authWithPassword(email, password, { requestKey: null });
      const had = applyPrefs(r.record.prefs && Object.keys(r.record.prefs).length ? r.record.prefs : null);
      return { ok: true, restored: had };
    } catch (e) { return { ok: false, errors: explain(e, "login") }; }
  }, [applyPrefs]);

  const logOut = useCallback(() => pb.authStore.clear(), []);

  const savePrefs = useCallback(async (name) => {
    if (!pb.authStore.record) return { ok: false, errors: { form: "Please sign in again to save." } };
    try {
      const rec = await pb.collection("members").update(pb.authStore.record.id, { name, prefs: snapshotPrefs() }, { requestKey: null });
      pb.authStore.save(pb.authStore.token, rec);
      return { ok: true };
    } catch (e) { return { ok: false, errors: explain(e, "save") }; }
  }, [snapshotPrefs]);

  const redeemPin = useCallback(async (code) => {
    try {
      const r = await pb.send("/api/haul/radio/redeem", { method: "POST", body: { code }, requestKey: null });
      const fresh = await pb.collection("members").authRefresh({ requestKey: null });
      setUser(fresh.record);
      return { ok: true, message: r.message };
    } catch (e) {
      return { ok: false, message: e?.response?.message || "We couldn’t check that PIN right now. Please try again." };
    }
  }, []);

  const requestActivation = useCallback(async (planId) => {
    try {
      await pb.send("/api/haul/plan/paid", { method: "POST", body: { plan: planId }, requestKey: null });
      const fresh = await pb.collection("members").authRefresh({ requestKey: null });
      setUser(fresh.record);
      return { ok: true };
    } catch (e) {
      return { ok: false, message: e?.response?.message || "We couldn’t send that right now. Please try again." };
    }
  }, []);

  const isAdmin = user?.role === "admin";
  const plan = useMemo(() => planState(user), [user]);
  const radioPaid = Boolean(user && (user.radio || isAdmin));
  const radioReady = Boolean(radioPaid && plan.access);

  const value = useMemo(() => ({ user, isAdmin, plan, radioPaid, radioReady, redeemPin, requestActivation, dialogOpen, setDialogOpen, dialogMode, openDialog, signUp, logIn, logOut, savePrefs }), [user, isAdmin, plan, radioPaid, radioReady, redeemPin, requestActivation, dialogOpen, dialogMode, openDialog, signUp, logIn, logOut, savePrefs]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

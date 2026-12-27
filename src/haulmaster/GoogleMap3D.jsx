import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import KeyIcon from "icon:key-round";
import XIcon from "icon:x";

let loader = null;
function loadGoogle(key) {
  if (loader) return loader;
  loader = new Promise((resolve, reject) => {
    window.gm_authFailure = () => { loader = null; reject(new Error("auth")); };
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=alpha&loading=async&libraries=maps3d`;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { loader = null; reject(new Error("load")); };
    document.head.appendChild(s);
  });
  return loader;
}

const PRIMARY = [
  [31.4229, -103.4932], [31.5650, -103.1400], [31.6900, -102.8800], [31.8350, -102.4400], [31.8600, -102.3500], [31.9500, -102.1800], [31.9973, -102.0779],
];
const BYPASS = [
  [31.8350, -102.4400], [31.8050, -102.4000], [31.7900, -102.3400], [31.8200, -102.2900], [31.9500, -102.1800],
];

export function KeyDialog({ open, onOpenChange, onConnect }) {
  const [val, setVal] = useState("");
  const [err, setErr] = useState("");
  const submit = (e) => {
    e.preventDefault();
    const v = val.trim();
    if (!/^AIza[0-9A-Za-z_-]{35}$/.test(v)) {
      setErr("That doesn't look like a Maps key. Keys start with “AIza” and are 39 characters long.");
      return;
    }
    setErr("");
    onConnect(v);
    setVal("");
    onOpenChange(false);
  };
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/70" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[min(94vw,32rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-ink-600 bg-ink-900 p-5 text-bone shadow-2xl sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <Dialog.Title className="font-display text-3xl font-extrabold uppercase leading-none tracking-wide">Connect Google Maps 3D</Dialog.Title>
            <Dialog.Close className="grid size-11 shrink-0 place-items-center rounded-md border border-ink-600 hover:border-amber" aria-label="Close"><XIcon width="18" height="18" /></Dialog.Close>
          </div>
          <Dialog.Description className="mt-3 text-mist">
            Add your Google Maps browser key to show the real Permian Basin terrain in 3D beside the simulation. Use a key that is restricted to this website’s address in your Google Cloud console.
          </Dialog.Description>
          <form onSubmit={submit} className="mt-5 grid gap-3" noValidate>
            <label htmlFor="gkey" className="text-sm font-semibold">Google Maps API key</label>
            <input
              id="gkey" type="text" autoComplete="off" spellCheck="false" value={val}
              onChange={(e) => setVal(e.target.value)} placeholder="AIza…"
              aria-invalid={err ? "true" : undefined} aria-describedby={err ? "gkey-err gkey-help" : "gkey-help"}
              className="min-h-12 rounded-md border border-ink-600 bg-ink-950 px-3 font-mono text-bone placeholder:text-mist focus:border-amber focus:outline-2 focus:outline-amber"
            />
            <p id="gkey-help" className="text-sm text-mist">The key is held only while this page is open and is never saved. You’ll need to enter it again after a refresh.</p>
            {err && <p id="gkey-err" role="alert" className="text-sm font-semibold text-alert">{err}</p>}
            <div className="mt-2 flex flex-wrap gap-3">
              <button type="submit" className="min-h-12 rounded-md bg-amber px-5 font-bold text-ink-950 hover:bg-amber-hi focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber">
                <span className="inline-flex items-center gap-2"><KeyIcon width="18" height="18" /> Connect key</span>
              </button>
              <Dialog.Close className="min-h-12 rounded-md border border-ink-600 px-5 font-semibold hover:border-amber">Cancel</Dialog.Close>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function GoogleView({ apiKey, active, mode, onStatus }) {
  const hostRef = useRef(null);
  const mapRef = useRef(null);
  const polyRef = useRef([]);
  const [state, setState] = useState("idle");

  useEffect(() => {
    if (!apiKey || !active || mapRef.current) return undefined;
    let cancelled = false;
    setState("loading");
    (async () => {
      try {
        await loadGoogle(apiKey);
        const lib = await window.google.maps.importLibrary("maps3d");
        if (cancelled) return;
        const map = new lib.Map3DElement({
          center: { lat: 31.84, lng: -102.55, altitude: 400 },
          range: 120000, tilt: 62, heading: 75, mode: "HYBRID",
        });
        map.style.cssText = "width:100%;height:100%;display:block";
        hostRef.current.appendChild(map);
        mapRef.current = { map, lib };
        setState("ready");
        onStatus?.("ready");
      } catch (e) {
        setState(e && e.message === "auth" ? "auth" : "error");
        onStatus?.("error");
      }
    })();
    return () => { cancelled = true; };
  }, [apiKey, active, onStatus]);

  useEffect(() => {
    const m = mapRef.current;
    if (!m || state !== "ready") return;
    try {
      polyRef.current.forEach((p) => p.remove());
      polyRef.current = [];
      const mk = (pts, color, width) => {
        const p = new m.lib.Polyline3DElement({
          path: pts.map(([lat, lng]) => ({ lat, lng, altitude: 20 })),
          strokeColor: color, strokeWidth: width, altitudeMode: "RELATIVE_TO_GROUND", drawsOccludedSegments: true,
        });
        m.map.appendChild(p);
        polyRef.current.push(p);
      };
      if (mode === "loop338") { mk(PRIMARY.slice(0, 4), "#ffb81c", 10); mk(BYPASS, "#5ee39a", 12); mk(PRIMARY.slice(4), "#ffb81c", 10); }
      else mk(PRIMARY, "#ffb81c", 10);
    } catch { /* route line is optional */ }
  }, [mode, state]);

  return (
    <div className="relative h-full w-full bg-ink-950">
      <div ref={hostRef} className="absolute inset-0" />
      {state !== "ready" && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center">
          <p className="max-w-sm text-bone" role="status">
            {state === "loading" && "Loading Google 3D terrain…"}
            {state === "auth" && "Google didn’t accept that key. Check that Maps 3D is enabled and the key allows this website’s address, then connect it again."}
            {state === "error" && "Google 3D couldn’t load right now. The simulation view still works — try the key again in a moment."}
            {state === "idle" && "Connect a Google Maps key to see real 3D terrain here."}
          </p>
        </div>
      )}
    </div>
  );
}

// The convoy's live channel: scrambles each short burst of voice, relays it, and unscrambles what others send.
import { pb } from "../lib/pb.js";
import { deriveKey, seal, open } from "./live.js";

const COLL = "radio_frames";
const stamp = (d) => d.toISOString().replace("T", " ");

export function createLink({ me, name, onEvent }) {
  let secret = "";
  let version = 0;
  const keys = new Map();
  const seen = new Set();
  let stopped = false;
  let cursor = "";
  let timers = [];
  let unsub = null;
  let queue = Promise.resolve();
  let pending = 0;
  let denied = false;

  const loadKey = async () => {
    const r = await pb.send("/api/haul/radio/key", { requestKey: null });
    if (r.version !== version) { secret = r.key; version = r.version; keys.clear(); }
  };
  const chKey = async (ch) => {
    let k = keys.get(ch);
    if (!k) { k = await deriveKey(secret, ch); keys.set(ch, k); }
    return k;
  };
  const deny = () => { if (!denied) { denied = true; onEvent({ kind: "denied" }); } };

  const handle = async (rec) => {
    if (stopped || rec.sender === me || seen.has(rec.id)) return;
    seen.add(rec.id);
    if (seen.size > 600) seen.delete(seen.values().next().value);
    if (rec.kv > version) { try { await loadKey(); } catch { return; } }
    if (rec.kv !== version) return;
    try {
      const bytes = await open(await chKey(rec.ch), rec.blob);
      onEvent({ kind: rec.kind, ch: rec.ch, sender: rec.sender, name: rec.name, seq: rec.seq, bytes });
    } catch { /* not for us: wrong key or damaged — ignore */ }
  };

  const poll = async () => {
    if (stopped) return;
    try {
      const filter = cursor ? `created >= "${cursor}"` : "";
      const r = await pb.collection(COLL).getList(1, 100, { filter, sort: "created", requestKey: null });
      for (const rec of r.items) { if (cursor) await handle(rec); }
      if (r.items.length) cursor = r.items[r.items.length - 1].created;
      else if (!cursor) cursor = stamp(new Date(Date.now() - 1000));
    } catch (e) { if (e?.status === 403 || e?.status === 401) deny(); }
  };

  const send = (ch, kind, seq, bytes) => {
    if (stopped || denied) return;
    if (kind === "a" && pending > 6) return; // a slow connection: drop rather than lag behind
    pending++;
    queue = queue.then(async () => {
      try {
        const blob = await seal(await chKey(ch), bytes);
        await pb.collection(COLL).create({ ch, kind, sender: me, name, seq, kv: version, blob }, { requestKey: null });
      } catch (e) {
        if (e?.status === 403 || e?.status === 401) deny();
        else onEvent({ kind: "senderr" });
      } finally { pending--; }
    });
  };

  const rotated = () => { loadKey().catch(() => {}); };

  const start = async () => {
    try { await loadKey(); } catch (e) {
      if (e?.status === 403 || e?.status === 401) deny(); else onEvent({ kind: "offline" });
      return false;
    }
    if (stopped) return false;
    await poll();
    pb.collection(COLL).subscribe("*", (ev) => { if (ev.action === "create") handle(ev.record); }, { requestKey: null })
      .then((u) => { if (stopped) u(); else unsub = u; })
      .catch(() => {});
    timers = [setInterval(poll, 1200), setInterval(() => loadKey().catch(() => {}), 45000)];
    window.addEventListener("txh-key-rotated", rotated);
    onEvent({ kind: "ready" });
    return true;
  };

  const stop = () => {
    stopped = true;
    timers.forEach(clearInterval);
    window.removeEventListener("txh-key-rotated", rotated);
    if (unsub) unsub();
  };

  return { start, stop, send };
}

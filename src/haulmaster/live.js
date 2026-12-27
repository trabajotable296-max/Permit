// Live convoy voice: scrambling (AES-256-GCM), radio-grade voice packing (8 kHz µ-law) and helpers.
// Pure functions only, so they run the same in a browser and in a test.

const enc = new TextEncoder();

export const RATE = 8000;
export const CHUNK = 1600; // 0.2 s of voice per frame

export async function deriveKey(secret, channel) {
  const ikm = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("txh-convoy-v1"), info: enc.encode(`ch-${channel}`) },
    ikm, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
  );
}

export function toB64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x2000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x2000));
  return btoa(s);
}
export function fromB64(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

// Scramble: a fresh random start value every time, then the voice. Output is text, ready to send.
export async function seal(key, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv, 0); out.set(ct, 12);
  return toB64(out);
}
export async function open(key, text) {
  const all = fromB64(text);
  if (all.length < 29) throw new Error("short");
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.subarray(0, 12) }, key, all.subarray(12)));
}

export function muEncode(f32) {
  const out = new Uint8Array(f32.length);
  for (let i = 0; i < f32.length; i++) {
    const s = Math.max(-1, Math.min(1, f32[i]));
    const sign = s < 0 ? 0x80 : 0;
    const v = Math.min(32635, Math.round(Math.abs(s) * 32767)) + 132;
    let exp = 7;
    for (let m = 0x4000; (v & m) === 0 && exp > 0; m >>= 1) exp--;
    const mant = (v >> (exp + 3)) & 0x0f;
    out[i] = ~(sign | (exp << 4) | mant) & 0xff;
  }
  return out;
}
export function muDecode(u8) {
  const out = new Float32Array(u8.length);
  for (let i = 0; i < u8.length; i++) {
    const b = ~u8[i] & 0xff;
    const exp = (b >> 4) & 7;
    const v = (((b & 0x0f) << 3) + 132) << exp;
    out[i] = ((b & 0x80 ? 132 - v : v - 132)) / 32768;
  }
  return out;
}

// Turns microphone samples (any rate) into 8 kHz samples, handed to push() one at a time.
export function createDownsampler(inRate, outRate = RATE) {
  const ratio = inRate / outRate;
  let acc = 0, n = 0, pos = 0;
  return (input, push) => {
    for (let i = 0; i < input.length; i++) {
      acc += input[i]; n++; pos++;
      if (pos >= ratio) { push(acc / n); acc = 0; n = 0; pos -= ratio; }
    }
  };
}

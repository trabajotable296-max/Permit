// Small PDF writer: Letter pages, plain text, boxes and a QR code. No libraries.
// Text is limited to the standard Latin set; anything else is swapped for a close plain character.
import { makeQr } from "./qr.js";
import { track } from "./track.js";

const REG = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const PAGE_W = 612, PAGE_H = 792, M = 46;

const clean = (s) => String(s == null ? "" : s)
  .replace(/[\u2018\u2019\u201B]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014\u2212]/g, "-")
  .replace(/\u2026/g, "...").replace(/\u00D7/g, "x").replace(/[\u2022\u25CF]/g, "-").replace(/\u2194/g, "<->").replace(/\u2192/g, "->")
  .replace(/[^\u0009\u000A\u0020-\u007E\u00A0-\u00FF]/g, "?");

function width(s, size, font) {
  if (font === 3) return s.length * 0.6 * size;
  let w = 0;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); w += c >= 32 && c <= 126 ? REG[c - 32] : 556; }
  return (w / 1000) * size * (font === 2 ? 1.07 : 1);
}

function wrap(text, maxW, size, font) {
  const out = [];
  String(text).split("\n").forEach((para) => {
    if (!para.trim()) { out.push(""); return; }
    let line = "";
    para.split(" ").forEach((word) => {
      let w = word;
      while (width(w, size, font) > maxW) {
        let cut = w.length - 1;
        while (cut > 1 && width(w.slice(0, cut), size, font) > maxW) cut--;
        if (line) { out.push(line); line = ""; }
        out.push(w.slice(0, cut));
        w = w.slice(cut);
      }
      const t = line ? line + " " + w : w;
      if (line && width(t, size, font) > maxW) { out.push(line); line = w; } else line = t;
    });
    out.push(line);
  });
  return out;
}

const esc = (s) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
const num = (n) => (Math.round(n * 100) / 100).toString();

// A tiny page layout. y counts down from the top of the page.
class Layout {
  constructor() { this.pages = []; this.newPage(); }
  newPage() { this.ops = []; this.pages.push(this.ops); this.y = M; }
  need(h) { if (this.y + h > PAGE_H - M) this.newPage(); }
  text(s, x, size, font = 1, gray = 0) {
    this.ops.push(`BT /F${font} ${size} Tf ${gray} g ${num(x)} ${num(PAGE_H - this.y)} Td (${esc(clean(s))}) Tj ET`);
  }
  rect(x, yTop, w, h, fill) {
    this.ops.push(fill ? `${fill} rg ${num(x)} ${num(PAGE_H - yTop - h)} ${num(w)} ${num(h)} re f 0 g` : `1.2 w 0 G ${num(x)} ${num(PAGE_H - yTop - h)} ${num(w)} ${num(h)} re S`);
  }
  para(s, { size = 11, font = 1, indent = 0, gap = 3, maxW = PAGE_W - 2 * M - indent, gray = 0 } = {}) {
    const lead = size * 1.3;
    wrap(clean(s), maxW, size, font).forEach((ln) => { this.need(lead); this.y += lead; if (ln) this.text(ln, M + indent, size, font, gray); });
    this.y += gap;
  }
  gap(n) { this.y += n; }
  rule() { this.need(8); this.ops.push(`0.8 w 0 G ${M} ${num(PAGE_H - this.y - 4)} m ${PAGE_W - M} ${num(PAGE_H - this.y - 4)} l S`); this.y += 8; }
  heading(s) { this.gap(6); this.para(String(s).toUpperCase(), { size: 10, font: 2, gap: 1 }); this.rule(); }
  box(s, size = 10.5) {
    const lines = wrap(clean(s), PAGE_W - 2 * M - 20, size, 2);
    const h = lines.length * size * 1.3 + 16;
    this.need(h + 6);
    this.rect(M, this.y, PAGE_W - 2 * M, h);
    let yy = this.y + 8;
    lines.forEach((ln) => { yy += size * 1.3; const keep = this.y; this.y = yy; this.text(ln, M + 10, size, 2); this.y = keep; });
    this.y += h + 8;
  }
  qr(url, caption) {
    const qr = makeQr(url);
    if (!qr) return;
    const cell = 3.4, q = 2, n = qr.size + q * 2, side = n * cell;
    this.need(side + 28);
    const x0 = PAGE_W - M - side, y0 = this.y;
    this.ops.push(`1 g ${num(x0)} ${num(PAGE_H - y0 - side)} ${num(side)} ${num(side)} re f 0 g`);
    qr.modules.forEach((row, yy) => row.forEach((on, xx) => {
      if (on) this.ops.push(`${num(x0 + (xx + q) * cell)} ${num(PAGE_H - y0 - (yy + q + 1) * cell)} ${num(cell)} ${num(cell)} re f`);
    }));
    const keep = this.y;
    this.y = y0 + side + 12;
    this.text(caption, x0, 8, 1);
    this.y = keep;
    return { x: x0, y: y0, side };
  }
  banner(title, sub) {
    this.ops.push(`0 g 0 ${num(PAGE_H - 70)} ${PAGE_W} 70 re f`);
    this.ops.push(`BT /F2 20 Tf 1 g ${M} ${num(PAGE_H - 36)} Td (${esc(clean(title))}) Tj ET`);
    this.ops.push(`BT /F1 9.5 Tf 1 g ${M} ${num(PAGE_H - 54)} Td (${esc(clean(sub))}) Tj ET 0 g`);
    this.y = 92;
  }
  footerAll(s) {
    this.pages.forEach((ops, i) => {
      ops.push(`BT /F1 8 Tf 0.3 g ${M} 26 Td (${esc(clean(s))}  -  page ${i + 1} of ${this.pages.length}) Tj ET`);
    });
  }
  blob() {
    const parts = [];
    const offs = [];
    let len = 0;
    const add = (s) => { parts.push(s); len += s.length; };
    add("%PDF-1.4\n");
    const obj = (id, body) => { offs[id] = len; add(`${id} 0 obj\n${body}\nendobj\n`); };
    const n = this.pages.length;
    const kids = this.pages.map((_, i) => `${6 + i * 2} 0 R`).join(" ");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`);
    obj(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    obj(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    obj(5, "<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>");
    this.pages.forEach((ops, i) => {
      const content = ops.join("\n");
      obj(6 + i * 2, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
      obj(7 + i * 2, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    });
    const total = 6 + n * 2;
    const xref = len;
    let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
    for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, "0") + " 00000 n \n";
    add(x + `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    const all = parts.join("");
    const bytes = new Uint8Array(all.length);
    for (let i = 0; i < all.length; i++) bytes[i] = all.charCodeAt(i) & 255;
    return new Blob([bytes], { type: "application/pdf" });
  }
}

export function savePdf(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  track("pdf_download");
}

const fmtDay = (s) => {
  const [y, m, d] = String(s || "").split("-").map(Number);
  return y ? new Date(y, m - 1, d).toLocaleDateString("en-US", { dateStyle: "medium" }) : "-";
};
const ft = (v) => { const n = Number(v) || 0; const f = Math.floor(n); const i = Math.round((n - f) * 12); return i === 12 ? `${f + 1}' 0"` : `${f}' ${i}"`; };
const lbs = (v) => (Number(v) || 0).toLocaleString("en-US") + " lb";
const safeName = (s) => String(s || "file").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "file";

// The officer's permit record as a one-page PDF (works offline once saved to the phone).
export function permitPdf(p, url) {
  const d = p.data || {}, load = d.load || {}, op = d.operator || {}, es = d.escorts || {};
  const L = new Layout();
  L.banner("TxPROS permit confirmation", "Texas Haulmaster - permit record for officers");
  L.box("This record was typed in by the driver after buying on TxPROS. It is not a permit and was not issued by TxDMV. Confirm the number below with TxDMV or TxPROS before relying on it.");
  L.gap(4);
  const qrPos = url ? L.qr(url, "Scan to reopen this record") : null;
  L.para("CONFIRMATION NUMBER", { size: 9, font: 2, gap: 0 });
  L.para(p.confirmation || "-", { size: 22, font: 3, gap: 4, maxW: 360 });
  L.para("PERMIT NUMBER: " + (p.permitNo || "not entered"), { size: 11, font: 3, gap: 2 });
  L.para("VALID: " + fmtDay(p.validFrom) + "  to  " + fmtDay(p.validTo), { size: 12, font: 2, gap: 2 });
  if (qrPos) L.y = Math.max(L.y, qrPos.y + qrPos.side + 18);
  L.heading("Driver and vehicle");
  [["Driver", op.name], ["Company", op.company], ["USDOT", op.usdot], ["Plate", op.plate && op.plate + (op.plateState ? " (" + op.plateState + ")" : "")], ["Insurance policy", op.insurance], ["Phone", op.phone]]
    .filter(([, v]) => v).forEach(([k, v]) => L.para(k + ": " + v, { size: 11.5, gap: 1 }));
  L.heading("Load");
  [["Width", ft(load.width)], ["Height", ft(load.height)], ["Length", ft(load.length)], ["Gross weight", lbs(load.gvw)], ["Permit class", d.permitClass],
    ["Escorts", !es.count ? "None required" : `${es.count} (${[es.lead && "lead", es.rear && "rear"].filter(Boolean).join(" + ") || "pilot"})${es.highPole ? " + high-pole" : ""}`]]
    .filter(([, v]) => v).forEach(([k, v]) => L.para(k + ": " + v, { size: 11.5, gap: 1 }));
  L.heading("Planned route");
  L.para((d.route || "-") + (d.miles ? " - " + d.miles + " route miles" : ""), { size: 11.5 });
  L.para("The route is the driver's plan in Texas Haulmaster. The approved route is the one on the TxPROS permit.", { size: 9.5, gray: 0.25 });
  if (url) { L.heading("Private link"); L.para(url, { size: 9, font: 3, gap: 2 }); }
  L.footerAll("Texas Haulmaster does not verify these details. Saved " + fmtDay(String(p.saved || p.created || "").slice(0, 10)));
  return L.blob();
}

export function permitPdfName(p) { return `TX-Haulmaster-permit-${safeName(p.confirmation)}.pdf`; }

// Plain text (load summary, quote) as a tidy PDF. Lines in capitals become headings.
export function textPdf(title, text, sub = "Texas Haulmaster") {
  const L = new Layout();
  L.banner(title, sub);
  String(text).split("\n").forEach((ln) => {
    const t = ln.trim();
    if (!t) { L.gap(5); return; }
    if (/^[A-Z0-9 &/()'.,:#-]{4,}$/.test(t) && !/:\s/.test(t)) { L.heading(t); return; }
    L.para(t, { size: 11.5, gap: 1.5 });
  });
  L.footerAll("Practice figures from Texas Haulmaster - confirm with TxDMV / TxPROS");
  return L.blob();
}

export const textPdfName = (prefix) => `TX-Haulmaster-${safeName(prefix)}-${new Date().toISOString().slice(0, 10)}.pdf`;

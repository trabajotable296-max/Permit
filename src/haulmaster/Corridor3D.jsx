import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import ZoomIn from "icon:plus";
import ZoomOut from "icon:minus";
import { FT, DIVERGE_X, REJOIN_X, HAZARD_BRIDGE_ID, bridgeZ, bypassZ, i20Z, mmFromX, fmtFtIn } from "./data.js";

const STATUS_COLOR = { clear: "#9aa4ab", caution: "#ffb81c", blocked: "#ff4d3d", offroute: "#555a5e" };
const STATUS_LABEL_BG = { clear: "rgba(14,18,16,.82)", caution: "rgba(80,56,0,.9)", blocked: "rgba(110,16,10,.92)", offroute: "rgba(30,32,30,.7)" };

function labelSprite(text, { color = "#f1eee3", bg = "rgba(12,13,11,.8)", size = 30, scale = 0.04, border = null } = {}) {
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d");
  const font = `600 ${size}px "IBM Plex Mono", ui-monospace, monospace`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 28;
  const h = size + 18;
  c.width = w; c.height = h;
  ctx.font = font;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(1, 1, w - 2, h - 2, 8);
  ctx.fill();
  if (border) { ctx.strokeStyle = border; ctx.lineWidth = 3; ctx.stroke(); }
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  ctx.fillText(text, 14, h / 2 + 1);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(w * scale, h * scale, 1);
  sp.renderOrder = 20;
  return sp;
}

function bannerTexture() {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 64;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#ffb81c"; ctx.fillRect(0, 0, 512, 64);
  ctx.strokeStyle = "#111"; ctx.lineWidth = 6; ctx.strokeRect(3, 3, 506, 58);
  ctx.fillStyle = "#111";
  ctx.font = '800 42px "Big Shoulders Display", Impact, sans-serif';
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("OVERSIZE LOAD", 256, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function ribbonGeometry(strips, width, y) {
  const pos = [];
  const idx = [];
  let base = 0;
  for (const pts of strips) {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const tx = b.x - a.x, tz = b.z - a.z;
      const l = Math.hypot(tx, tz) || 1;
      const nx = (-tz / l) * (width / 2), nz = (tx / l) * (width / 2);
      pos.push(pts[i].x + nx, y, pts[i].z + nz, pts[i].x - nx, y, pts[i].z - nz);
      if (i < pts.length - 1) {
        const k = base + i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    base += pts.length * 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildPath(mode) {
  const pts = [];
  for (let x = -72; x <= 72.001; x += 0.5) pts.push(new THREE.Vector3(x, 0, mode === "loop338" ? bypassZ(x) : i20Z(x)));
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  return { pts, cum, len: cum[cum.length - 1] };
}
function sampleAt(path, d, outPos, outTan) {
  const dd = Math.min(path.len - 0.001, Math.max(0, d));
  let lo = 0, hi = path.cum.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (path.cum[m] <= dd) lo = m; else hi = m;
  }
  const seg = path.cum[hi] - path.cum[lo] || 1;
  const t = (dd - path.cum[lo]) / seg;
  outPos.lerpVectors(path.pts[lo], path.pts[hi], t);
  outTan.subVectors(path.pts[hi], path.pts[lo]).normalize();
}
function distAtX(path, x) {
  const f = Math.min(path.pts.length - 1.001, Math.max(0, (x + 72) / 0.5));
  const i = Math.floor(f);
  return path.cum[i] + (path.cum[i + 1] - path.cum[i]) * (f - i);
}

const rand = (seed) => {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
};

export default function Corridor3D({ mode, hazard, bridges, load, pilots, deputies, onHud }) {
  const mountRef = useRef(null);
  const apiRef = useRef(null);
  const hudRef = useRef(onHud);
  hudRef.current = onHud;
  const [webglOk, setWebglOk] = useState(true);
  const [pitch, setPitch] = useState(38);
  const [follow, setFollow] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setWebglOk(false);
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const canvas = renderer.domElement;
    canvas.style.cssText = "width:100%;height:100%;display:block;touch-action:none;outline:none";
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Interactive 3D view of the I-20 Permian Basin corridor. Drag to orbit, scroll or pinch to zoom, arrow keys to rotate.");
    mount.appendChild(canvas);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog("#2a2218", 130, 330);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 900);

    // sky
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(520, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} ",
        fragmentShader: "varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 hor = vec3(0.86,0.45,0.17); vec3 mid = vec3(0.32,0.22,0.27); vec3 top = vec3(0.06,0.09,0.17); vec3 c = mix(hor, mid, smoothstep(0.0,0.18,h)); c = mix(c, top, smoothstep(0.12,0.7,h)); if (h<0.0) c = hor*0.35; gl_FragColor = vec4(c,1.0);} ",
      }),
    );
    scene.add(sky);

    scene.add(new THREE.HemisphereLight("#9fb4d6", "#3a2a14", 1.15));
    const sun = new THREE.DirectionalLight("#ffc98a", 2.4);
    sun.position.set(-90, 40, -60);
    scene.add(sun);

    // ground
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 260), new THREE.MeshStandardMaterial({ color: "#3b3220", roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02;
    scene.add(ground);
    const grid = new THREE.GridHelper(300, 60, "#5a4a28", "#463a20");
    grid.position.y = 0.0; grid.material.opacity = 0.5; grid.material.transparent = true;
    scene.add(grid);

    // roads
    const i20 = buildPath("i20");
    const bypassPts = [];
    for (let x = DIVERGE_X - 2; x <= REJOIN_X + 2.001; x += 0.5) bypassPts.push(new THREE.Vector3(x, 0, bypassZ(x)));
    const roadMat = new THREE.MeshStandardMaterial({ color: "#2f3134", roughness: 0.9, side: THREE.DoubleSide });
    const shoulderMat = new THREE.MeshStandardMaterial({ color: "#4b4a44", roughness: 1, side: THREE.DoubleSide });
    const addRoad = (pts, w, y) => {
      const sh = new THREE.Mesh(ribbonGeometry([pts], w + 0.7, y - 0.005), shoulderMat);
      const r = new THREE.Mesh(ribbonGeometry([pts], w, y), roadMat);
      scene.add(sh, r);
      const dashes = [];
      for (let k = 0; k + 2 < pts.length; k += 6) dashes.push(pts.slice(k, k + 3));
      const d = new THREE.Mesh(ribbonGeometry(dashes, 0.1, y + 0.01), new THREE.MeshBasicMaterial({ color: "#e8dfb0", side: THREE.DoubleSide }));
      scene.add(d);
    };
    addRoad(i20.pts, 3.6, 0.02);
    addRoad(bypassPts, 2.8, 0.035);

    // towns
    const towns = [
      { name: "PECOS", x: -68, z: -9, w: 8, d: 5, seed: 3 },
      { name: "MONAHANS", x: -11, z: 9.5, w: 9, d: 4, seed: 7 },
      { name: "ODESSA", x: 33, z: 9, w: 12, d: 4.2, seed: 11 },
      { name: "MIDLAND", x: 65, z: -11, w: 12, d: 6, seed: 19 },
    ];
    const bMat = new THREE.MeshStandardMaterial({ color: "#6d6a60", roughness: 0.9 });
    const bMat2 = new THREE.MeshStandardMaterial({ color: "#8a7f68", roughness: 0.9 });
    for (const t of towns) {
      const r = rand(t.seed * 977);
      const n = Math.round(t.w * t.d * 0.55);
      for (let i = 0; i < n; i++) {
        const w = 0.7 + r() * 1.1, d = 0.7 + r() * 1.1, h = 0.5 + r() * (t.name === "MIDLAND" ? 5.5 : t.name === "ODESSA" ? 2.6 : 1.4);
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), i % 3 ? bMat : bMat2);
        m.position.set(t.x + (r() - 0.5) * t.w, h / 2, t.z + (r() - 0.5) * t.d);
        scene.add(m);
      }
      const l = labelSprite(t.name, { size: 28, scale: 0.034, color: "#ffb81c" });
      l.position.set(t.x, (t.name === "MIDLAND" ? 8.2 : 4.6), t.z);
      scene.add(l);
    }

    // pumpjacks
    const jacks = [];
    const jr = rand(4242);
    const jackMat = new THREE.MeshStandardMaterial({ color: "#c43d22", roughness: 0.7 });
    const steel = new THREE.MeshStandardMaterial({ color: "#2b2e31", roughness: 0.6, metalness: 0.4 });
    for (let i = 0; i < 26; i++) {
      const x = -70 + jr() * 140;
      const side = jr() < 0.5 ? -1 : 1;
      const z = i20Z(x) + side * (7 + jr() * 22);
      if (x > 14 && x < 52 && z > 3) continue;
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.16, 0.5), steel);
      base.position.y = 0.08;
      const post = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.2, 4), steel);
      post.position.y = 0.75; post.rotation.y = Math.PI / 4;
      const beam = new THREE.Group();
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.14), jackMat);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.34, 0.16), jackMat);
      head.position.set(0.88, -0.1, 0);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.2), steel);
      tail.position.set(-0.8, -0.05, 0);
      beam.add(bar, head, tail);
      beam.position.y = 1.3;
      g.add(base, post, beam);
      g.position.set(x, 0, z);
      g.rotation.y = jr() * Math.PI;
      g.userData = { beam, phase: jr() * 6 };
      scene.add(g);
      jacks.push(g);
    }

    // mile markers
    for (let mm = 50; mm <= 130; mm += 10) {
      const x = (mm - 88) * 1.4;
      const l = labelSprite(`MM ${mm}`, { size: 22, scale: 0.028, color: "#d9d4c4", bg: "rgba(12,13,11,.55)" });
      l.position.set(x, 0.9, i20Z(x) - 3.6);
      scene.add(l);
    }

    // ----- bridges -----
    const bridgeGroup = new THREE.Group();
    scene.add(bridgeGroup);
    const bridgeObjs = new Map();
    const concrete = new THREE.MeshStandardMaterial({ color: "#6e6c66", roughness: 1 });
    let loadH = 15.5;

    function setBridges(list, h) {
      loadH = h;
      for (const b of list) {
        let o = bridgeObjs.get(b.id);
        if (!o) {
          const g = new THREE.Group();
          g.position.set(b.x, 0, bridgeZ(b));
          const deckMat = new THREE.MeshStandardMaterial({ color: STATUS_COLOR.clear, roughness: 0.6, emissive: "#000", emissiveIntensity: 0.4 });
          const deck = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 10), deckMat);
          g.add(deck);
          for (const s of [-1, 1]) {
            const p = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1, 0.9), concrete);
            p.position.z = s * 3.7;
            g.add(p);
          }
          const beacons = [];
          for (const s of [-1, 1]) {
            const m = new THREE.MeshStandardMaterial({ color: "#ff4d3d", emissive: "#ff2a1a", emissiveIntensity: 0 });
            const bm = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), m);
            bm.position.set(0, 0.35, s * 4.4);
            bm.visible = false;
            g.add(bm); beacons.push(bm);
          }
          const zone = new THREE.Mesh(
            new THREE.BoxGeometry(0.9, 1, 4.2),
            new THREE.MeshBasicMaterial({ color: "#ff3b2a", transparent: true, opacity: 0.32, depthWrite: false }),
          );
          zone.visible = false;
          g.add(zone);
          bridgeGroup.add(g);
          o = { g, deck, deckMat, pillars: g.children.slice(1, 3), beacons, zone, label: null, key: "" };
          bridgeObjs.set(b.id, o);
        }
        const y = b.clearance * FT;
        o.deck.position.y = y + 0.15;
        o.pillars.forEach((p) => { p.scale.y = y + 0.3; p.position.y = (y + 0.3) / 2; });
        const col = STATUS_COLOR[b.status] || STATUS_COLOR.clear;
        o.deckMat.color.set(col);
        o.deckMat.emissive.set(b.status === "blocked" ? "#ff2a1a" : b.status === "caution" ? "#6a4a00" : "#000");
        o.g.visible = true;
        o.blocked = b.status === "blocked" && b.hMargin < 0;
        o.beacons.forEach((bm) => { bm.visible = b.status === "blocked"; bm.position.y = y + 0.5; });
        const showZone = b.onRoute && b.hMargin < 0;
        o.zone.visible = showZone;
        if (showZone) {
          const top = Math.max(loadH * FT, y + 0.2);
          o.zone.scale.y = top - y;
          o.zone.position.y = y + (top - y) / 2;
        }
        const key = `${b.status}|${b.clearance}`;
        if (o.key !== key) {
          o.key = key;
          if (o.label) { o.g.remove(o.label); o.label.material.map.dispose(); o.label.material.dispose(); }
          const ico = b.status === "blocked" ? "LOW " : b.status === "caution" ? "TIGHT " : b.status === "offroute" ? "OFF " : "";
          o.label = labelSprite(`${ico}${fmtFtIn(b.clearance)}`, { size: 26, scale: 0.034, color: b.status === "blocked" ? "#ffd3cd" : "#f1eee3", bg: STATUS_LABEL_BG[b.status], border: STATUS_COLOR[b.status] });
          o.label.position.set(0, y + 1.5, 0);
          o.g.add(o.label);
        }
        o.x = b.x; o.onRoute = b.onRoute; o.name = b.name;
      }
    }

    // ----- route overlay -----
    let routeMesh = null;
    let candidateMesh = null;
    const tube = (pts, color, opacity, y = 0.4) => {
      const curve = new THREE.CatmullRomCurve3(pts.filter((_, i) => i % 3 === 0).map((p) => new THREE.Vector3(p.x, y, p.z)));
      const m = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 260, 0.1, 6, false),
        new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity }),
      );
      return m;
    };
    const disposeMesh = (m) => { if (m) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); } };

    // ----- convoy -----
    const convoy = new THREE.Group();
    scene.add(convoy);
    let vehicles = [];
    let beaconMats = [];
    const bannerTex = bannerTexture();
    const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.15, ...o });
    const wheelMat = M("#111");
    const box = (w, h, d, x, y, z, mat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      return m;
    };
    const wheel = (x, z, r = 0.27, wd = 0.22) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, wd, 14), wheelMat);
      m.rotation.x = Math.PI / 2;
      m.position.set(x, r, z);
      return m;
    };
    const beacon = (x, y, z, color, phase = 0) => {
      const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.2 });
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), mat);
      m.position.set(x, y, z);
      beaconMats.push({ mat, phase });
      return m;
    };

    function buildTruck(L, W, H) {
      const g = new THREE.Group();
      const deckY = 0.5, deckT = 0.14, tractorLen = 2.4;
      const trailerLen = Math.max(3, L - tractorLen - 0.2);
      const tcx = -L / 2 + trailerLen / 2;
      g.add(box(trailerLen, deckT, 1.0, tcx, deckY, 0, M("#25282b")));
      const loadH2 = Math.max(0.3, H - deckY - deckT / 2);
      const loadLen = trailerLen * 0.92;
      g.add(box(loadLen, loadH2, W, tcx, deckY + deckT / 2 + loadH2 / 2, 0, M("#aab6bf", { metalness: 0.3 })));
      for (let i = 1; i < 6; i++) {
        g.add(box(0.07, loadH2 + 0.04, W + 0.04, tcx - loadLen / 2 + (loadLen * i) / 6, deckY + deckT / 2 + loadH2 / 2, 0, M("#ffb81c")));
      }
      const bw = Math.min(loadLen * 0.6, 4.2);
      for (const s of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(bw, bw * 0.125), new THREE.MeshBasicMaterial({ map: bannerTex }));
        p.position.set(tcx, deckY + deckT / 2 + Math.min(loadH2 * 0.5, 0.6), s * (W / 2 + 0.012));
        if (s < 0) p.rotation.y = Math.PI;
        g.add(p);
      }
      const fx = L / 2;
      g.add(box(tractorLen * 0.92, 0.28, 0.9, fx - tractorLen / 2, 0.5, 0, M("#1b1d1f")));
      g.add(box(1.15, 1.0, 0.95, fx - 1.7, 1.15, 0, M("#b83a1e")));
      g.add(box(0.95, 0.55, 0.85, fx - 0.5, 0.85, 0, M("#b83a1e")));
      g.add(box(0.02, 0.3, 0.8, fx - 1.1, 1.3, 0, M("#cfe3ee", { emissive: "#223344" })));
      for (const s of [-1, 1]) {
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8), M("#c9ccd0", { metalness: 0.8 }));
        st.position.set(fx - 2.25, 1.5, s * 0.5);
        g.add(st);
      }
      [fx - 0.5].forEach((x) => [-0.5, 0.5].forEach((z) => g.add(wheel(x, z))));
      [fx - 1.7, fx - 2.1].forEach((x) => [-0.52, 0.52].forEach((z) => g.add(wheel(x, z))));
      [-L / 2 + 0.7, -L / 2 + 1.1, -L / 2 + 1.5, tcx].forEach((x) => [-0.5, 0.5].forEach((z) => g.add(wheel(x, z))));
      g.add(beacon(fx - 1.7, 1.72, 0.3, "#ffb81c", 0), beacon(fx - 1.7, 1.72, -0.3, "#ffb81c", 3.14));
      g.add(beacon(-L / 2 - 0.02, 0.85, 0.4, "#ff3b2a", 0), beacon(-L / 2 - 0.02, 0.85, -0.4, "#ff3b2a", 3.14));
      const lab = labelSprite("HAUL-1", { size: 24, scale: 0.03, color: "#ffb81c" });
      lab.position.set(0, H + 1.1, 0);
      g.add(lab);
      return g;
    }
    function buildPilot(label, pole, rear, height) {
      const g = new THREE.Group();
      g.add(box(2.0, 0.5, 0.85, 0, 0.5, 0, M("#e9e6dc")));
      g.add(box(0.95, 0.42, 0.8, rear ? 0.15 : -0.15, 0.95, 0, M("#e9e6dc")));
      g.add(box(0.02, 0.28, 0.7, rear ? -0.33 : 0.33, 0.97, 0, M("#cfe3ee", { emissive: "#223344" })));
      [-0.62, 0.62].forEach((x) => [-0.4, 0.4].forEach((z) => g.add(wheel(x, z, 0.22, 0.18))));
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.12), new THREE.MeshBasicMaterial({ map: bannerTex }));
      sign.position.set(0, 1.28, 0.0);
      g.add(box(0.9, 0.12, 0.05, 0, 1.28, 0, M("#ffb81c")));
      const s1 = sign.clone(); s1.position.set(0, 1.28, 0.03);
      const s2 = sign.clone(); s2.position.set(0, 1.28, -0.03); s2.rotation.y = Math.PI;
      g.add(s1, s2);
      g.add(beacon(0, 1.42, 0.3, "#ffb81c", 0), beacon(0, 1.42, -0.3, "#ffb81c", 3.14));
      if (pole) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, height * FT + 0.2, 6), M("#ffb81c"));
        p.position.set(0.9, (height * FT + 0.2) / 2, 0);
        g.add(p);
      }
      const lab = labelSprite(label, { size: 22, scale: 0.028, color: "#f1eee3" });
      lab.position.set(0, 2.1, 0);
      g.add(lab);
      return g;
    }
    function buildSheriff(label) {
      const g = new THREE.Group();
      g.add(box(2.1, 0.55, 0.9, 0, 0.52, 0, M("#f2f2ee")));
      g.add(box(1.2, 0.45, 0.85, -0.1, 1.0, 0, M("#f2f2ee")));
      g.add(box(2.12, 0.18, 0.92, 0, 0.45, 0, M("#14233f")));
      [-0.65, 0.65].forEach((x) => [-0.42, 0.42].forEach((z) => g.add(wheel(x, z, 0.22, 0.18))));
      g.add(box(0.2, 0.1, 0.7, -0.1, 1.28, 0, M("#222")));
      g.add(beacon(-0.1, 1.32, 0.25, "#3b82ff", 0), beacon(-0.1, 1.32, -0.25, "#ff3b2a", 3.14));
      const lab = labelSprite(label, { size: 22, scale: 0.028, color: "#9fd0ff" });
      lab.position.set(0, 2.1, 0);
      g.add(lab);
      return g;
    }

    function disposeGroup(grp) {
      grp.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (o.material.map && o.material.map !== bannerTex) o.material.map.dispose();
          o.material.dispose();
        }
      });
    }

    let truckL = 12;
    let frontCount = 1;
    function setConvoy(cfg) {
      while (convoy.children.length) { const c = convoy.children[0]; convoy.remove(c); disposeGroup(c); }
      vehicles = []; beaconMats = [];
      const L = cfg.length * FT;
      truckL = L;
      const truck = buildTruck(L, cfg.width * FT, cfg.height * FT);
      convoy.add(truck);
      vehicles.push({ obj: truck, offset: 0, kind: "truck" });
      let front = 0;
      if (cfg.lead) {
        const p = buildPilot("PILOT-1", cfg.highPole, false, cfg.height);
        convoy.add(p); vehicles.push({ obj: p, offset: L / 2 + 5 + front * 5, kind: "lead" }); front++;
      }
      cfg.deputies.forEach((u) => {
        const s = buildSheriff(u);
        convoy.add(s); vehicles.push({ obj: s, offset: L / 2 + 5 + front * 5, kind: "sheriff" }); front++;
      });
      if (cfg.rear) {
        const p = buildPilot("PILOT-2", false, true, cfg.height);
        p.rotation.set(0, 0, 0);
        convoy.add(p); vehicles.push({ obj: p, offset: -(L / 2 + 5), kind: "rear" });
      }
      frontCount = front;
      computeHold();
    }

    // ----- movement state -----
    let curMode = "i20";
    let curHazard = false;
    let path = i20;
    let oldPath = null;
    let blend = 1;
    let D = 18;
    let speed = 0;
    let holdD = Infinity;
    function computeHold() {
      if (!(curHazard && curMode === "i20")) { holdD = Infinity; return; }
      const frontLen = truckL / 2 + 5 + frontCount * 5;
      const bridgeD = distAtX(path, 35);
      const early = distAtX(path, DIVERGE_X) - frontLen - 0.5;
      const stopD = bridgeD - frontLen - 4;
      if (D > bridgeD + truckL / 2 + 3) holdD = Infinity;
      else if (D <= early) holdD = early;
      else holdD = Math.min(stopD, D + 4);
    }
    const tmpP = new THREE.Vector3(), tmpT = new THREE.Vector3(), tmpP2 = new THREE.Vector3(), tmpT2 = new THREE.Vector3();

    function refreshRoute() {
      disposeMesh(routeMesh); disposeMesh(candidateMesh);
      candidateMesh = null;
      const p = curMode === "loop338" ? buildPath("loop338").pts : i20.pts;
      const hazardOnRoute = curHazard && curMode === "i20";
      routeMesh = tube(p, curMode === "loop338" ? "#5ee39a" : hazardOnRoute ? "#ff5a4a" : "#ffb81c", 0.95);
      scene.add(routeMesh);
      if (hazardOnRoute) {
        candidateMesh = tube(bypassPts, "#5ee39a", 0.45, 0.32);
        scene.add(candidateMesh);
      }
    }
    function setMode(mode, hazardOn) {
      const changed = mode !== curMode;
      curHazard = hazardOn;
      if (changed) {
        curMode = mode;
        sampleAt(path, D, tmpP, tmpT);
        const xc = tmpP.x;
        oldPath = path;
        path = mode === "loop338" ? buildPath("loop338") : i20;
        D = distAtX(path, xc);
        blend = 0;
      }
      computeHold();
      refreshRoute();
    }
    refreshRoute();

    // ----- camera orbit -----
    const target = new THREE.Vector3(0, 0, 6);
    const goal = { target: new THREE.Vector3(0, 0, 6), az: 0.35, pol: (90 - 38) * (Math.PI / 180), dist: 105 };
    const cur = { az: goal.az, pol: goal.pol, dist: goal.dist };
    let followOn = false;
    const emitPitch = () => { apiRef.current?.onPitch?.(Math.round(90 - (goal.pol * 180) / Math.PI)); };
    const clampPol = () => { goal.pol = Math.min(1.5, Math.max(0.12, goal.pol)); };
    const clampDist = () => { goal.dist = Math.min(190, Math.max(14, goal.dist)); };

    const pointers = new Map();
    let pinch0 = 0;
    const onDown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, btn: e.button, shift: e.shiftKey });
      if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); }
    };
    const onMove = (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch0) { goal.dist *= pinch0 / d; clampDist(); }
        pinch0 = d;
        return;
      }
      if (p.btn === 2 || p.shift) {
        const k = goal.dist * 0.0016;
        goal.target.x -= (Math.cos(cur.az) * dx - Math.sin(cur.az) * dy) * k;
        goal.target.z -= (-Math.sin(cur.az) * dx - Math.cos(cur.az) * dy) * k;
        apiRef.current?.stopFollow?.();
      } else {
        goal.az -= dx * 0.006;
        goal.pol -= dy * 0.005;
        clampPol(); emitPitch();
      }
    };
    const onUp = (e) => { pointers.delete(e.pointerId); pinch0 = 0; };
    const onWheel = (e) => {
      e.preventDefault();
      goal.dist *= Math.exp(e.deltaY * 0.0012);
      clampDist();
    };
    const onKey = (e) => {
      const k = e.key;
      if (k === "ArrowLeft") goal.az += 0.12;
      else if (k === "ArrowRight") goal.az -= 0.12;
      else if (k === "ArrowUp") { goal.pol -= 0.08; clampPol(); emitPitch(); }
      else if (k === "ArrowDown") { goal.pol += 0.08; clampPol(); emitPitch(); }
      else if (k === "+" || k === "=") { goal.dist *= 0.88; clampDist(); }
      else if (k === "-" || k === "_") { goal.dist *= 1.14; clampDist(); }
      else return;
      e.preventDefault();
    };
    const noMenu = (e) => e.preventDefault();
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("keydown", onKey);
    canvas.addEventListener("contextmenu", noMenu);

    // ----- resize / visibility -----
    const resize = () => {
      const w = mount.clientWidth || 1, h = mount.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    resize();
    let visible = true;
    const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; });
    io.observe(mount);

    // ----- loop -----
    let raf = 0;
    let last = performance.now();
    let hudAcc = 0;
    let holdState = false;
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!visible) return;
      const t = now / 1000;

      jacks.forEach((j) => { j.userData.beam.rotation.z = Math.sin(t * 1.6 + j.userData.phase) * 0.22; });
      beaconMats.forEach((b) => { b.mat.emissiveIntensity = 0.2 + Math.max(0, Math.sin(t * 8 + b.phase)) * 2.2; });
      bridgeObjs.forEach((o) => {
        if (o.blocked) o.beacons.forEach((bm, i) => { bm.material.emissiveIntensity = 0.2 + Math.max(0, Math.sin(t * 7 + i * 3.14)) * 2.5; });
        if (o.zone.visible) o.zone.material.opacity = 0.22 + Math.abs(Math.sin(t * 3)) * 0.22;
      });

      // convoy speed & hold
      let targetSpeed = 6.2;
      if (D > holdD - 12) targetSpeed = Math.max(0, Math.min(targetSpeed, (holdD - D) * 0.55));
      if (D >= holdD - 0.05) { targetSpeed = 0; D = Math.min(D, holdD); }
      speed += (targetSpeed - speed) * Math.min(1, dt * 2.2);
      if (speed < 0.02 && targetSpeed === 0) speed = 0;
      D += speed * dt;
      holdState = curHazard && curMode === "i20" && D >= holdD - 0.5;
      if (D > path.len - 6) { D = 18; oldPath = null; blend = 1; }

      if (blend < 1) { blend = Math.min(1, blend + dt / 1.6); if (blend >= 1) oldPath = null; }
      const e = blend * blend * (3 - 2 * blend);
      for (const v of vehicles) {
        const d = Math.max(0, D + v.offset);
        sampleAt(path, d, tmpP, tmpT);
        if (oldPath && blend < 1) {
          sampleAt(oldPath, d, tmpP2, tmpT2);
          tmpP.lerp(tmpP2, 1 - e);
          tmpT.lerp(tmpT2, 1 - e).normalize();
        }
        v.obj.position.set(tmpP.x, 0, tmpP.z);
        v.obj.rotation.y = Math.atan2(-tmpT.z, tmpT.x);
      }
      sampleAt(path, D, tmpP, tmpT);
      const truckX = tmpP.x;

      hudAcc += dt;
      if (hudAcc > 0.25) {
        hudAcc = 0;
        let next = null;
        bridgeObjs.forEach((o) => { if (o.onRoute && o.x > truckX - 1 && (!next || o.x < next.x)) next = o; });
        hudRef.current?.({
          speed: Math.round((speed / 6.2) * 45),
          mm: mmFromX(truckX),
          state: holdState ? "HOLD" : speed < 0.3 ? "STOPPED" : "ROLLING",
          next: next ? next.name : "—",
        });
      }

      // camera
      if (followOn) goal.target.lerp(tmpP, Math.min(1, dt * 3));
      target.lerp(goal.target, Math.min(1, dt * 6));
      cur.az += (goal.az - cur.az) * Math.min(1, dt * 8);
      cur.pol += (goal.pol - cur.pol) * Math.min(1, dt * 8);
      cur.dist += (goal.dist - cur.dist) * Math.min(1, dt * 8);
      camera.position.set(
        target.x + cur.dist * Math.sin(cur.pol) * Math.sin(cur.az),
        target.y + cur.dist * Math.cos(cur.pol),
        target.z + cur.dist * Math.sin(cur.pol) * Math.cos(cur.az),
      );
      camera.lookAt(target);
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);

    apiRef.current = {
      setBridges, setConvoy, setMode,
      onPitch: (deg) => setPitch(deg),
      stopFollow: () => { followOn = false; setFollow(false); },
      setPitchDeg: (deg) => { goal.pol = ((90 - deg) * Math.PI) / 180; clampPol(); },
      zoom: (f) => { goal.dist *= f; clampDist(); },
      setFollow: (on) => { followOn = on; if (on) { goal.dist = Math.min(goal.dist, 48); } },
      preset: (name) => {
        followOn = false; setFollow(false);
        if (name === "overview") { goal.target.set(0, 0, 6); goal.az = 0.35; goal.pol = ((90 - 38) * Math.PI) / 180; goal.dist = 105; }
        if (name === "bridge") {
          const o = bridgeObjs.get(HAZARD_BRIDGE_ID);
          goal.target.set(o ? o.g.position.x : 35, 1, o ? o.g.position.z : 3); goal.az = -0.9; goal.pol = ((90 - 24) * Math.PI) / 180; goal.dist = 26;
        }
        if (name === "bypass") { goal.target.set(33, 0, 12); goal.az = 0.15; goal.pol = ((90 - 55) * Math.PI) / 180; goal.dist = 62; }
        emitPitch();
      },
    };

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("keydown", onKey);
      canvas.removeEventListener("contextmenu", noMenu);
      apiRef.current = null;
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          ms.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
        }
      });
      renderer.dispose();
      if (canvas.parentNode === mount) mount.removeChild(canvas);
    };
  }, []);

  useEffect(() => { apiRef.current?.setMode(mode, hazard); }, [mode, hazard]);
  useEffect(() => { apiRef.current?.setBridges(bridges, load.height); }, [bridges, load.height]);
  const depKey = deputies.join("|");
  useEffect(() => {
    apiRef.current?.setConvoy({ length: load.length, width: load.width, height: load.height, lead: pilots.lead, rear: pilots.rear, highPole: pilots.highPole, deputies });
    apiRef.current?.setBridges(bridges, load.height);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load.length, load.width, load.height, pilots.lead, pilots.rear, pilots.highPole, depKey]);

  const onPitch = useCallback((e) => {
    const v = Number(e.target.value);
    setPitch(v);
    apiRef.current?.setPitchDeg(v);
  }, []);
  const toggleFollow = () => {
    const n = !follow;
    setFollow(n);
    apiRef.current?.setFollow(n);
  };

  const btn = "min-h-11 px-3 rounded-md border border-ink-600 bg-ink-900/85 text-sm font-semibold text-bone hover:border-amber hover:text-amber focus-visible:outline-2 focus-visible:outline-amber backdrop-blur";

  return (
    <div className="relative h-full w-full overflow-hidden rounded-lg bg-ink-950">
      <div ref={mountRef} className="absolute inset-0" />
      {!webglOk && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-bone">
          <p className="max-w-sm">The 3D corridor needs a browser with graphics acceleration turned on. The bridge table below still shows live clearance and weight status.</p>
        </div>
      )}
      {webglOk && (
        <>
          <div className="absolute left-2 top-2 flex flex-wrap gap-2 sm:left-3 sm:top-3">
            <button type="button" className={btn} onClick={() => apiRef.current?.preset("overview")}>Overview</button>
            <button type="button" className={btn} onClick={() => apiRef.current?.preset("bridge")}>Odessa bridge</button>
            <button type="button" className={btn} onClick={() => apiRef.current?.preset("bypass")}>Loop 338</button>
            <button type="button" className={btn} aria-pressed={follow} onClick={toggleFollow}>
              {follow ? "Following convoy" : "Follow convoy"}
            </button>
          </div>
          <div className="absolute bottom-2 right-2 flex items-end gap-2 sm:bottom-3 sm:right-3">
            <div className="flex flex-col rounded-md border border-ink-600 bg-ink-900/85 px-3 py-2 backdrop-blur">
              <label htmlFor="pitch" className="font-mono text-xs text-mist">Pitch {pitch}°</label>
              <input id="pitch" type="range" min="10" max="85" value={pitch} onChange={onPitch} className="w-28 accent-amber sm:w-36" />
            </div>
            <div className="flex flex-col gap-2">
              <button type="button" className={btn + " grid w-11 place-items-center px-0"} onClick={() => apiRef.current?.zoom(0.8)} aria-label="Zoom in"><ZoomIn width="18" height="18" /></button>
              <button type="button" className={btn + " grid w-11 place-items-center px-0"} onClick={() => apiRef.current?.zoom(1.25)} aria-label="Zoom out"><ZoomOut width="18" height="18" /></button>
            </div>
          </div>
          <p className="pointer-events-none absolute bottom-2 left-2 hidden rounded bg-ink-950/80 px-2 py-1 font-mono text-xs text-mist sm:block sm:bottom-3 sm:left-3">
            Drag to orbit · scroll to zoom · right-drag to pan
          </p>
        </>
      )}
    </div>
  );
}

/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// Yard furniture: everything that stands about a working terminal on a storm
// night. Precast barriers along the quay, traffic cones, signs on posts with
// concrete feet, lashing gear by the crane, fire points, lifebuoy stations, a
// distribution kiosk behind sandbags, drums, bins, pallets and dunnage. All of
// it strapped, weighted or already blown over: the wind comes off the sea,
// toward +z. Built in code into the kit's buckets; world frame.
import * as THREE from "three";
import { Parts, box, rbox, cyl, rod, tube, lathe, extrude, at, decal, hazard, solidLocal } from "./kit.js";
import { QUAY_Z, QUAY_LADDERS } from "./structures.js";

export const MATERIALS = {
  "fn-red": { color: 0xa81d15, rough: 0.45, metal: 0.1 }, // fire-equipment red paint
  "fn-galv": { color: 0x8e9497, rough: 0.5, metal: 0.65 }, // hot-dip galvanised steel
  "fn-grey": { color: 0x9b9f9c, rough: 0.6, metal: 0.1 }, // kiosk light grey
  "fn-green": { color: 0x2c6e45, rough: 0.6, metal: 0, kind: "plain" }, // moulded bin plastic
  "fn-wood": { color: 0x8a6a45, rough: 0.9, metal: 0, kind: "plain" }, // sawn softwood
  "fn-sack": { color: 0xa69d83, rough: 0.95, metal: 0, kind: "plain" }, // woven sandbag
  "fn-strap": { color: 0xd4ae12, rough: 0.8, metal: 0, kind: "plain" }, // polyester lashing webbing
};

// ---------------------------------------------------------------- helpers
const PI = Math.PI;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const mulberry = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/** Hard edges for cast, sawn and folded parts. */
const flat = (g) => {
  const f = g.index ? g.toNonIndexed() : g;
  f.computeVertexNormals();
  return f;
};
/** A lying cylinder centred on (x, y, z), axis along "x" or "z"; r1 is the radius at the + end. */
const hcyl = (r, len, x, y, z, axis = "x", seg = 12, r1 = r) => {
  const g = new THREE.CylinderGeometry(r1, r, len, seg);
  axis === "x" ? g.rotateZ(-PI / 2) : g.rotateX(PI / 2);
  return g.translate(x, y, z);
};
const rb = (w, h, d, r, x, y, z, seg = 1) => rbox(w, h, d, r, x, y, z, 0, 0, 0, seg);
const put = (list, ...a) => list.map((g) => at(g, ...a));

/** Skin through rings of points [[x, y, z], ...] (counter-clockwise seen from the far end), ends capped. */
function loft(rings, caps = true) {
  const pos = [];
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  for (let i = 0; i + 1 < rings.length; i++) {
    const A = rings[i], B = rings[i + 1], n = A.length;
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n;
      tri(A[k], A[j], B[j]);
      tri(A[k], B[j], B[k]);
    }
  }
  if (caps)
    for (const [R, flip] of [[rings[0], true], [rings[rings.length - 1], false]]) {
      const c = [0, 1, 2].map((i) => R.reduce((s, p) => s + p[i], 0) / R.length);
      for (let k = 0; k < R.length; k++) {
        const j = (k + 1) % R.length;
        flip ? tri(c, R[j], R[k]) : tri(c, R[k], R[j]);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
/** A flat bar from a to b: w wide along `ref` (roughly), t thick. */
function obox(a, b, w, t, ref = V(0, 1, 0)) {
  const dir = b.clone().sub(a), len = dir.length();
  dir.normalize();
  const th = dir.clone().cross(ref).normalize(), wd = th.clone().cross(dir);
  const g = new THREE.BoxGeometry(t, len, w).translate(0, len / 2, 0);
  return g.applyMatrix4(new THREE.Matrix4().makeBasis(th, dir, wd).setPosition(a));
}
/** Webbing or steel strapping through points, w wide, t thick. */
function band(pts, w, t = 0.006, closed = false, ref) {
  const out = [], n = pts.length;
  for (let k = 0; k < (closed ? n : n - 1); k++) {
    const a = V(...pts[k]), b = V(...pts[(k + 1) % n]), d = b.clone().sub(a).setLength(t / 2);
    out.push(obox(a.sub(d), b.add(d), w, t, ref));
  }
  return out;
}
/** Ratchet buckle on a strap: body and the raised handle. */
const ratchet = (x, y, z, ry = 0, rx = 0) => [at(box(0.13, 0.06, 0.03, 0, 0, 0), x, y, z, ry, rx), at(box(0.15, 0.045, 0.014, 0.02, 0.012, 0.03, 0, 0, 0.25), x, y, z, ry, rx)];
/** Build a part once in its own frame; returns stamp(p, x, y, z, ry, rx, rz) that adds a copy. */
function template(fn) {
  const t = new Parts();
  fn(t);
  return (p, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) => {
    for (const [name, list] of t.buckets) p.add(name, list.map((g) => at(g.clone(), x, y, z, ry, rx, rz)));
  };
}
/** Like Parts.group but with a full pose, for things that have gone over. */
function posed(P, x, y, z, ry, rx, rz, fn) {
  const s = new Parts();
  fn(s);
  for (const [name, list] of s.buckets) P.add(name, put(list, x, y, z, ry, rx, rz));
}

// outlines (metres, counter-clockwise) shared by sign blanks and their faces
const rect = (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
const ngon = (n, rot, r) => Array.from({ length: n }, (_, k) => [Math.cos(rot + (k / n) * 2 * PI) * r, Math.sin(rot + (k / n) * 2 * PI) * r]);
const chamfer = (pts, d) =>
  pts.flatMap((p, k) => {
    const cut = (q) => {
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return [p[0] + ((q[0] - p[0]) / l) * d, p[1] + ((q[1] - p[1]) / l) * d];
    };
    return [cut(pts[(k + pts.length - 1) % pts.length]), cut(pts[(k + 1) % pts.length])];
  });
const rrect = (w, h, r, n = 3) => {
  const o = [];
  for (let q = 0; q < 4; q++) {
    const cx = (q === 0 || q === 3 ? 1 : -1) * (w / 2 - r), cy = (q < 2 ? 1 : -1) * (h / 2 - r);
    for (let k = 0; k <= n; k++) o.push([cx + Math.cos(((q + k / n) * PI) / 2) * r, cy + Math.sin(((q + k / n) * PI) / 2) * r]);
  }
  return o;
};
/** Where an outline crosses height y: [left, right]. */
const span = (pts, y) => {
  let a = 9, b = -9;
  pts.forEach(([x0, y0], k) => {
    const [x1, y1] = pts[(k + 1) % pts.length];
    if ((y0 - y) * (y1 - y) <= 0 && y0 !== y1) {
      const x = x0 + ((y - y0) / (y1 - y0)) * (x1 - x0);
      a = Math.min(a, x);
      b = Math.max(b, x);
    }
  });
  return [a, b];
};
/** A sheet cut to an outline, t thick: back on z = 0, front on z = t. */
const blank = (pts, t) => loft([pts.map(([x, y]) => [x, y, 0]), pts.map(([x, y]) => [x, y, t])]);
const OCT = ngon(8, PI / 8, 0.375 / Math.cos(PI / 8)); // 750 mm stop sign
const DISC = ngon(24, 0, 0.3); // 600 mm roundel
const TRI = chamfer([[-0.39, 0.34], [0, -0.34], [0.39, 0.34]], 0.035); // 780 mm give-way triangle
const PLATE = chamfer(rect(0.62, 0.22), 0.02), PLATE2 = chamfer(rect(0.62, 0.3), 0.02);
const BOARD = chamfer(rect(0.8, 0.8), 0.04);

// ---------------------------------------------------------------- labels
const INK = "#16181a", WHT = "#ebe9e1", RED = "#b3221b", YEL = "#e2ae14", GRN = "#1c7a46", BLU = "#1b4c96";
function T(c, s, x, y, px, col = INK, maxW, align = "center") {
  c.font = `800 ${px}px "Archivo Variable"`;
  c.fillStyle = col;
  c.textAlign = align;
  c.textBaseline = "middle";
  c.fillText(s, x, y + px * 0.05, maxW);
}
const R = (c, col, x, y, w, h) => ((c.fillStyle = col), c.fillRect(x, y, w, h));
const G = (c, col, pts) => {
  c.fillStyle = col;
  c.beginPath();
  pts.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.fill();
};
const O = (c, col, x, y, r) => {
  c.fillStyle = col;
  c.beginPath();
  c.arc(x, y, r, 0, 2 * PI);
  c.fill();
};
/** A bordered plate of stacked lines: [text, size as a fraction of the height, colour]. */
const plate = (bg, edge, lines) => (c, w, h) => {
  R(c, edge, 0, 0, w, h);
  R(c, bg, h * 0.045, h * 0.045, w - h * 0.09, h * 0.91);
  let y = h * (0.5 - (lines.reduce((s, l) => s + l[1], 0) * 1.14) / 2);
  for (const [s, f, col] of lines) {
    T(c, s, w / 2, y + h * f * 0.57, h * f, col || edge, w * 0.9);
    y += h * f * 1.14;
  }
};
const blockBoard = (ch) => (c, w, h) => {
  R(c, INK, 0, 0, w, h);
  R(c, YEL, w * 0.035, h * 0.035, w * 0.93, h * 0.93);
  T(c, "BLOCK", w / 2, h * 0.17, h * 0.13, INK);
  T(c, ch, w / 2, h * 0.6, h * 0.7, INK);
};
const CH = "0123456789Q-ABKRCT."; // the stencil set
// key: [width m, height m, width px, paint]
const PAINT = {
  typhoon: [1.5, 1.05, 464, (c, w, h) => {
    R(c, WHT, 0, 0, w, h);
    R(c, RED, 0, 0, w, h * 0.2);
    T(c, "TYPHOON WARNING", w / 2, h * 0.1, h * 0.125, WHT, w * 0.9);
    // the hoisted signal: two cones point to point on a black panel, and its number
    R(c, INK, w * 0.04, h * 0.25, w * 0.25, h * 0.54);
    G(c, YEL, [[w * 0.09, h * 0.29], [w * 0.24, h * 0.29], [w * 0.165, h * 0.41]]);
    G(c, YEL, [[w * 0.09, h * 0.53], [w * 0.24, h * 0.53], [w * 0.165, h * 0.41]]);
    T(c, "9", w * 0.165, h * 0.67, h * 0.2, YEL);
    T(c, "SIGNAL 9", w * 0.33, h * 0.33, h * 0.16, RED, w * 0.63, "left");
    T(c, "TERMINAL CLOSED", w * 0.33, h * 0.475, h * 0.105, INK, w * 0.63, "left");
    ["TYPHOON ONDINE · ISSUED 21:40", "ALL CARGO WORK STOPPED", "CRANES PINNED · STACKS LOWERED", "KEEP OFF THE QUAY EDGE"].forEach((s, k) => T(c, s, w * 0.33, h * (0.585 + k * 0.064), h * 0.052, INK, w * 0.63, "left"));
    R(c, INK, 0, h * 0.84, w, h * 0.16);
    T(c, "KRCT HARBOUR CONTROL · VHF CH 14", w / 2, h * 0.92, h * 0.07, YEL, w * 0.92);
  }],
  stop: [0.75, 0.75, 224, (c, w, h) => {
    R(c, WHT, 0, 0, w, h);
    G(c, RED, ngon(8, PI / 8, 0.505).map(([x, y]) => [w * (0.5 + x), h * (0.5 + y)]));
    T(c, "STOP", w / 2, h / 2, h * 0.3, WHT, w * 0.76);
  }],
  speed: [0.6, 0.6, 200, (c, w, h) => {
    R(c, RED, 0, 0, w, h);
    O(c, WHT, w / 2, h / 2, w * 0.385);
    T(c, "15", w / 2, h / 2, h * 0.47, INK);
  }],
  yield: [0.78, 0.68, 208, (c, w, h) => {
    R(c, RED, 0, 0, w, h);
    G(c, WHT, [[w * 0.21, h * 0.14], [w * 0.79, h * 0.14], [w / 2, h * 0.72]]);
  }],
  gantry: [0.62, 0.3, 208, plate(YEL, INK, [["GIVE WAY", 0.36], ["TO GANTRY", 0.36]])],
  kmh: [0.62, 0.22, 200, plate(WHT, INK, [["km/h · ALL YARD LANES", 0.44]])],
  cross: [0.62, 0.22, 200, plate(WHT, INK, [["AISLE CROSSING", 0.5]])],
  blkA: [0.8, 0.8, 160, blockBoard("A")],
  blkB: [0.8, 0.8, 160, blockBoard("B")],
  blkC: [0.8, 0.8, 160, blockBoard("C")],
  hardhat: [0.45, 0.62, 168, (c, w, h) => {
    R(c, WHT, 0, 0, w, h);
    O(c, BLU, w / 2, h * 0.36, w * 0.43);
    // the helmet: shell, ridge and peak
    c.fillStyle = WHT;
    c.beginPath();
    c.arc(w / 2, h * 0.41, w * 0.23, PI, 0);
    c.fill();
    R(c, WHT, w * 0.2, h * 0.41, w * 0.68, h * 0.04);
    R(c, BLU, w * 0.48, h * 0.25, w * 0.04, h * 0.1);
    R(c, BLU, 0, h * 0.72, w, h * 0.28);
    T(c, "HARD HAT", w / 2, h * 0.795, h * 0.105, WHT, w * 0.88);
    T(c, "AREA", w / 2, h * 0.915, h * 0.105, WHT);
  }],
  muster: [0.6, 0.78, 184, (c, w, h) => {
    R(c, WHT, 0, 0, w, h);
    R(c, GRN, w * 0.03, w * 0.03, w * 0.94, h - w * 0.06);
    // four arrows in at the corners, three figures in the middle
    for (let k = 0; k < 4; k++) {
      c.save();
      c.translate(w / 2, w * 0.5);
      c.rotate(PI / 4 + (k * PI) / 2);
      G(c, WHT, [[w * 0.2, 0], [w * 0.31, -w * 0.1], [w * 0.31, -w * 0.035], [w * 0.44, -w * 0.035], [w * 0.44, w * 0.035], [w * 0.31, w * 0.035], [w * 0.31, w * 0.1]]);
      c.restore();
    }
    for (const [dx, s] of [[-0.1, 0.8], [0.1, 0.8], [0, 1.05]]) {
      O(c, WHT, w * (0.5 + dx), w * (0.5 - 0.085 * s), w * 0.04 * s);
      R(c, WHT, w * (0.5 + dx - 0.05 * s), w * (0.5 - 0.035 * s), w * 0.1 * s, w * 0.15 * s);
    }
    T(c, "MUSTER POINT", w / 2, h * 0.855, h * 0.085, WHT, w * 0.84);
    T(c, "B", w / 2, h * 0.94, h * 0.075, WHT);
  }],
  firept1: [1.5, 0.24, 304, plate(RED, WHT, [["FIRE POINT 1", 0.6]])],
  firept2: [1.5, 0.24, 304, plate(RED, WHT, [["FIRE POINT 2", 0.6]])],
  firecab: [0.6, 0.14, 176, plate(WHT, RED, [["HOSE · BRANCH PIPE · HYDRANT KEY", 0.42]])],
  reel: [0.3, 0.3, 108, (c, w, h) => {
    R(c, RED, 0, 0, w, h);
    O(c, WHT, w / 2, h / 2, w * 0.43);
    T(c, "FIRE", w / 2, h * 0.37, h * 0.2, RED);
    T(c, "HOSE REEL", w / 2, h * 0.59, h * 0.13, RED, w * 0.72);
  }],
  ext: [0.24, 0.32, 92, (c, w, h) => {
    R(c, WHT, 0, 0, w, h);
    R(c, RED, 2, 2, w - 4, h - 4);
    // extinguisher: body, shoulder, valve, lever and hose
    R(c, WHT, w * 0.34, h * 0.3, w * 0.3, h * 0.42);
    O(c, WHT, w * 0.49, h * 0.3, w * 0.15);
    R(c, WHT, w * 0.44, h * 0.12, w * 0.1, h * 0.1);
    R(c, WHT, w * 0.28, h * 0.13, w * 0.3, h * 0.045);
    R(c, WHT, w * 0.7, h * 0.2, w * 0.05, h * 0.3);
    T(c, "EXTINGUISHER", w / 2, h * 0.86, h * 0.1, WHT, w * 0.84);
  }],
  buoy: [0.5, 0.16, 176, plate(GRN, WHT, [["LIFEBUOY", 0.62]])],
  line: [0.2, 0.12, 88, plate(WHT, RED, [["THROW LINE", 0.36], ["30 m", 0.36]])],
  danger: [0.3, 0.4, 124, (c, w, h) => {
    R(c, INK, 0, 0, w, h);
    R(c, YEL, 3, 3, w - 6, h - 6);
    G(c, INK, [[w * 0.5, h * 0.06], [w * 0.9, h * 0.58], [w * 0.1, h * 0.58]]);
    G(c, YEL, [[w * 0.5, h * 0.16], [w * 0.8, h * 0.54], [w * 0.2, h * 0.54]]);
    G(c, INK, [[w * 0.54, h * 0.22], [w * 0.42, h * 0.4], [w * 0.5, h * 0.4], [w * 0.44, h * 0.52], [w * 0.6, h * 0.35], [w * 0.52, h * 0.35]]);
    T(c, "DANGER", w / 2, h * 0.7, h * 0.13, INK, w * 0.84);
    T(c, "415 VOLTS", w / 2, h * 0.86, h * 0.1, INK, w * 0.84);
  }],
  dbid: [0.34, 0.12, 128, plate(INK, WHT, [["KRCT DB-07", 0.4], ["QUAY LIGHTING · REEFER FEED", 0.24]])],
  drum: [0.34, 0.24, 140, (c, w, h) => {
    R(c, WHT, 0, 0, w, h);
    R(c, BLU, 0, 0, w, h * 0.3);
    T(c, "HYDRAULIC OIL", w / 2, h * 0.15, h * 0.19, WHT, w * 0.9);
    T(c, "ISO VG 46", w / 2, h * 0.5, h * 0.24, INK, w * 0.9);
    T(c, "200 L · KRCT STORES", w / 2, h * 0.82, h * 0.13, INK, w * 0.9);
  }],
  waste: [0.3, 0.13, 120, plate(WHT, INK, [["GENERAL WASTE", 0.5]])],
  rags: [0.3, 0.13, 120, plate(YEL, INK, [["OILY RAGS ONLY", 0.5]])],
  tl: [0.52, 0.16, 176, plate(YEL, INK, [["TWIST LOCKS", 0.46], ["SEMI-AUTO · LEFT HAND", 0.24]])],
  tb: [0.52, 0.16, 176, plate(YEL, INK, [["TURNBUCKLES", 0.46], ["CHECK THREAD · GREASE", 0.24]])],
  rods: [0.52, 0.16, 176, plate(YEL, INK, [["LASHING RODS", 0.46], ["SHORT 2.4 m · HOOK END", 0.24]])],
  swl: [0.22, 0.1, 80, plate(WHT, INK, [["SWL 1.5 t", 0.42], ["TARE 92 kg", 0.3]])],
  chock: [0.5, 0.12, 152, plate(WHT, INK, [["WHEEL CHOCKS · RETURN HERE", 0.46]])],
  stencil: [CH.length * 0.08, 0.13, CH.length * 26, (c, w, h) => {
    R(c, WHT, 0, 0, w, h);
    [...CH].forEach((ch, k) => T(c, ch, ((k + 0.5) * w) / CH.length, h / 2, h * 0.8, INK, (w / CH.length) * 0.84));
  }],
  haz: [0.6, 0.16, 152, (c, w, h) => hazard(c, w, h)],
  refl: [0.1, 0.075, 40, (c, w, h) => {
    R(c, "#3a3a38", 0, 0, w, h);
    R(c, "#f0a01c", 3, 3, w - 6, h - 6);
    c.strokeStyle = "#b86c10";
    for (let x = 6; x < w; x += 5) (c.beginPath(), c.moveTo(x, 3), c.lineTo(x, h - 3), c.stroke());
  }],
};
let LAB = null;
/** Paint every label once, tallest first so the sheet's shelves pack tight. */
function labels() {
  if (LAB) return LAB;
  LAB = {};
  const rows = (e) => (e[1][2] * e[1][1]) / e[1][0];
  let last = { u0: 0, v0: 0, u1: 0, v1: 0 };
  for (const [key, [w, h, px, paint]] of Object.entries(PAINT).sort((a, b) => rows(b) - rows(a))) {
    try {
      const uv = decal(w, h, px, paint).attributes.uv;
      last = { u0: uv.getX(0), v1: uv.getY(0), u1: uv.getX(1), v0: uv.getY(2) };
    } catch (e) {
      console.warn("furniture: " + e.message + ", label " + key + " reuses another"); // the shared sheet ran out
    }
    LAB[key] = { w, h, ...last };
  }
  return LAB;
}
/** A label as a face (cut to an outline, default its rectangle), in the xy plane facing +z. */
function stick(d, pts = rect(d.w, d.h)) {
  const pos = [], uv = [], nor = [];
  const v = ([x, y]) => (pos.push(x, y, 0), nor.push(0, 0, 1), uv.push(d.u0 + (x / d.w + 0.5) * (d.u1 - d.u0), d.v0 + (y / d.h + 0.5) * (d.v1 - d.v0)));
  for (let k = 1; k + 1 < pts.length; k++) (v(pts[0]), v(pts[k]), v(pts[k + 1]));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
/** A label bent round an upright cylinder of radius r, centred on the +z side. */
function wrap(d, r, n = 6) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const x0 = (i / n - 0.5) * d.w, x1 = ((i + 1) / n - 0.5) * d.w;
    const g = stick(d, [[x0, -d.h / 2], [x1, -d.h / 2], [x1, d.h / 2], [x0, d.h / 2]]), q = g.attributes.position, nm = g.attributes.normal;
    for (let k = 0; k < q.count; k++) {
      const a = q.getX(k) / r;
      q.setXYZ(k, Math.sin(a) * r, q.getY(k), Math.cos(a) * r);
      nm.setXYZ(k, Math.sin(a), 0, Math.cos(a));
    }
    pts.push(g);
  }
  return pts;
}
/** Stencilled characters in a row centred on the origin, cap height `hgt`. */
function stencil(d, s, hgt = 0.11) {
  const cw = d.w / CH.length, k = hgt / d.h, out = [];
  [...s].forEach((ch, i) => {
    const ix = CH.indexOf(ch), x0 = -d.w / 2 + ix * cw;
    if (ix < 0) return;
    const g = stick(d, [[x0, -d.h / 2], [x0 + cw, -d.h / 2], [x0 + cw, d.h / 2], [x0, d.h / 2]]);
    out.push(g.translate((i - (s.length - 1) / 2) * cw - x0 - cw / 2, 0, 0).scale(k, k, 1));
  });
  return out;
}

// ---------------------------------------------------------------- parts stamped many times
// Precast Jersey barrier, 4.0 m unit: 610 mm base, 810 mm high, 150 mm top; 75 mm reveal, lower slope
// to 330 mm, upper slope 84 degrees. Fork slots through the base, lifting holes through the stem.
const JERSEY = [[-0.305, 0], [-0.305, 0.075], [-0.127, 0.33], [-0.09, 0.795], [-0.075, 0.81], [0.075, 0.81], [0.09, 0.795], [0.127, 0.33], [0.305, 0.075], [0.305, 0]]; // [z, y]
const stampBarrier = template((p) => {
  const h = 2.0, c = 0.03; // half length, arris on the ends
  const ring = (x, i) => JERSEY.map(([z, y]) => [x, y > 0.7 ? y - i : y, z - Math.sign(z) * i]);
  p.add("concrete", loft([ring(-h, c), ring(-h + c, 0), ring(h - c, 0), ring(h, c)]));
  for (const x of [-1.1, 1.1]) p.add("dark", box(0.5, 0.07, 0.616, x, 0.035, 0), hcyl(0.038, 0.238, x, 0.5, 0, "z", 10));
  // steel coupling loops cast into both ends; a pin drops through where two units meet
  for (const [sx, dy] of [[-1, 0.03], [1, 0]]) for (const y of [0.28, 0.6]) p.add("fn-galv", box(0.12, 0.014, 0.05, sx * (h + 0.03), y + dy, 0));
});

// 750 mm traffic cone: 400 mm square recycled-rubber base with rounded corners, hollow cone 280 mm
// at the foot and 60 mm at the top, reflective collars 150 mm and 100 mm wide.
const coneR = (y) => 0.14 - (y - 0.035) * (0.11 / 0.715);
const stampCone = template((p) => {
  const part = (y0, y1, d = 0) => lathe([[coneR(y0) + d, y0], [coneR(y1) + d, y1]], 16);
  p.add("rubber", at(blank(rrect(0.4, 0.4, 0.055), 0.035), 0, 0, 0, 0, -PI / 2));
  p.add("dark", cyl(0.125, 0.125, 0.003, 0, -0.003, 0, 12)); // the hollow, seen when it lies on its side
  p.add("orange", lathe([[0.168, 0.035], [0.168, 0.046], [0.143, 0.058], [coneR(0.27), 0.27]], 16), part(0.37, 0.47), lathe([[coneR(0.62), 0.62], [coneR(0.735), 0.735], [0.022, 0.75]], 16));
  p.add("white", part(0.27, 0.37, 0.003), part(0.47, 0.62, 0.003));
  p.add("dark", cyl(0.022, 0.022, 0.002, 0, 0.749, 0, 8));
});

// EUR pallet 1200 x 800 x 144: five deck boards on three stringer boards, nine blocks, three bottom boards.
const mkPallet = (zs = 1) =>
  template((p) => {
    const W = "fn-wood";
    for (const [z, w] of [[-0.3275, 0.145], [-0.164, 0.1], [0, 0.145], [0.164, 0.1], [0.3275, 0.145]]) p.add(W, box(1.2, 0.022, w * zs, 0, 0.133, z * zs));
    for (const x of [-0.5275, 0, 0.5275]) {
      p.add(W, box(0.145, 0.022, 0.8 * zs, x, 0.111, 0));
      for (const z of [-0.3275, 0, 0.3275]) p.add(W, box(0.145, 0.078, (z ? 0.1 : 0.145) * zs, x, 0.061, z * zs));
    }
    for (const z of [-0.35, 0, 0.35]) p.add(W, box(1.2, 0.022, (z ? 0.1 : 0.145) * zs, 0, 0.011, z * zs));
  });
const stampPallet = mkPallet(), stampPalletSq = mkPallet(1.5);

// 200 litre steel drum: 585 mm over the rolling hoops, 880 mm high, lid recessed inside the chime.
const DRUM = [[0, 0.016], [0.272, 0.016], [0.276, 0], [0.292, 0], [0.292, 0.02], [0.286, 0.03], [0.286, 0.275], [0.2935, 0.29], [0.2935, 0.3], [0.286, 0.315], [0.286, 0.565], [0.2935, 0.58], [0.2935, 0.59], [0.286, 0.605], [0.286, 0.85], [0.292, 0.86], [0.292, 0.88], [0.276, 0.88], [0.272, 0.862], [0, 0.862]];
const mkDrum = (mat) =>
  template((p) => {
    p.add(mat, lathe(DRUM, 20));
    p.add("fn-galv", cyl(0.036, 0.036, 0.014, 0.17, 0.862, 0, 8), cyl(0.02, 0.02, 0.012, -0.15, 0.862, 0.09, 8)); // 2 inch and 3/4 inch bungs
  });
const stampDrum = { blue: mkDrum("blue"), red: mkDrum("fn-red") };

// Semi-automatic twist lock: a flange plate between two cone heads, yellow release toggle on its wire.
const stampLock = template((p) => {
  const head = () => cyl(0.058, 0.026, 0.09, 0, 0, 0, 6).scale(1.5, 1, 1);
  p.add("fn-galv", box(0.17, 0.03, 0.15, 0, 0, 0), at(head(), 0, 0.014, 0, 0.5), at(head(), 0, -0.014, 0, 1.2, 0, PI));
  p.add("fn-galv", box(0.014, 0.014, 0.1, 0.05, 0, 0.12));
  p.add("yellow", box(0.036, 0.03, 0.036, 0.05, 0, 0.18));
});
// Lashing rod, short pattern: 28 mm bar 2.4 m long, hook head for the corner casting, knobs for the turnbuckle jaw.
const mkRod = (mat) =>
  template((p) => {
    p.add(mat, hcyl(0.014, 2.3, 0, 0, 0, "x", 6), hcyl(0.024, 0.035, -1.16, 0, 0, "x", 6), hcyl(0.024, 0.035, -0.95, 0, 0, "x", 6));
    p.add(mat, box(0.11, 0.024, 0.05, 1.19, -0.014, 0, 0, 0, -0.35));
  });
const stampRod = [mkRod("dark"), mkRod("fn-galv")];
// Turnbuckle (bottle screw): barrel with a screw out of each end, jaw one side, eye the other, lock wheel.
const stampTurnbuckle = template((p) => {
  p.add("fn-galv", hcyl(0.032, 0.5, 0, 0, 0, "x", 8), hcyl(0.055, 0.03, -0.3, 0, 0, "x", 6));
  p.add("dark", hcyl(0.015, 1.1, 0, 0, 0, "x", 6), box(0.11, 0.07, 0.05, 0.6, 0, 0), box(0.1, 0.03, 0.1, -0.6, 0, 0));
});
// Wheel chock for the tractors: 420 x 200 x 240 mm moulded wedge, curved tyre face, grab hole.
const stampChock = template((p) => {
  p.add("yellow", flat(extrude([[0, 0], [0.42, 0], [0.42, 0.05], [0.37, 0.24], [0.31, 0.24], [0.2, 0.13], [0.1, 0.06], [0, 0.03]], 0.2)));
  p.add("dark", hcyl(0.03, 0.206, 0.33, 0.1, 0, "z", 8));
});

/** A woven sandbag slumped where it was dropped, with its tied neck. */
function bag(x, y, z, ry = 0, rz = 0, l = 0.56, w = 0.32, h = 0.15) {
  const g = new THREE.SphereGeometry(1, 10, 6), q = g.attributes.position, e = (v, k) => Math.sign(v) * Math.abs(v) ** k;
  for (let i = 0; i < q.count; i++) q.setXYZ(i, (e(q.getX(i), 0.5) * l) / 2, (e(q.getY(i), 0.8) * h) / 2, (e(q.getZ(i), 0.5) * w) / 2);
  g.computeVertexNormals();
  return [at(g, x, y, z, ry, 0, rz), at(hcyl(0.028, 0.05, l / 2 + 0.008, 0, 0, "x", 6, 0.04), x, y, z, ry, 0, rz)];
}

// ---------------------------------------------------------------- signs
/** Sign post: precast concrete foot (480 mm square, fork slot), socket collar, galvanised tube, cap. */
function post(p, h, L, r = 0.045) {
  // a turn of hazard tape at hand height
  if (L) p.add("decal", put(wrap({ ...L.haz, w: 2 * PI * (r + 0.003), u1: L.haz.u0 + ((L.haz.u1 - L.haz.u0) * 2 * PI * (r + 0.003)) / L.haz.w }, r + 0.003, 8), 0, 1.0, 0));
  p.add("concrete", flat(at(cyl(0.34, 0.25, 0.26, 0, 0, 0, 4), 0, 0, 0, PI / 4)));
  p.add("dark", box(0.12, 0.05, 0.476, 0, 0.04, 0));
  p.add("fn-galv", cyl(r + 0.016, r + 0.016, 0.1, 0, 0.26, 0, 8), cyl(r, r, h - 0.26, 0, 0.26, 0, 8));
  p.add("rubber", cyl(r + 0.005, r + 0.005, 0.03, 0, h, 0, 8));
}
/** A blank hung on the post(s) at height y facing angle a (0 = +z): the sheet, its face, two channel
 *  rails across the back and a saddle clip round each tube. Returns the placer for its frame. */
function board(p, pts, y, a = 0, { face = null, r = 0.045, posts = [0], mat = "fn-galv", t = 0.012 } = {}) {
  const ys = pts.map((q) => q[1]), top = Math.max(...ys), bot = Math.min(...ys), off = r + 0.02;
  const m = (g) => at(g, Math.sin(a) * off, y, Math.cos(a) * off, a);
  p.add(mat, m(blank(pts, t)));
  if (face) p.add("decal", m(stick(face, pts).translate(0, 0, t + 0.003)));
  for (const dy of [bot + (top - bot) * 0.23, top - (top - bot) * 0.23]) {
    const [x0, x1] = span(pts, dy);
    p.add("fn-galv", m(box(x1 - x0 - 0.06, 0.04, 0.022, (x0 + x1) / 2, dy, -0.009)));
    for (const px of posts) p.add("fn-galv", m(box(0.11, 0.05, 2 * r + 0.014, px, dy, -off)));
  }
  return m;
}

// ---------------------------------------------------------------- lashing gear
/** Steel stillage w x d x h: box-section posts with stacking cups, sheet sides with pressed ribs,
 *  a drop gate in the front (+z), fork clearance under the floor. */
function stillage(p, w, d, h, mat, y0, L, face, id) {
  const hx = w / 2 - 0.03, hz = d / 2 - 0.03;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      p.add(mat, box(0.06, h, 0.06, sx * hx, y0 + h / 2, sz * hz));
      p.add("dark", box(0.1, 0.016, 0.1, sx * hx, y0 + 0.008, sz * hz));
      p.add(mat, flat(at(cyl(0.05, 0.068, 0.04, 0, 0, 0, 4), sx * hx, y0 + h, sz * hz, PI / 4)));
    }
  p.add(mat, box(w - 0.1, 0.014, d - 0.1, 0, y0 + 0.125, 0)); // floor
  for (const sz of [-1, 1]) {
    p.add(mat, box(w - 0.12, 0.06, 0.05, 0, y0 + 0.09, sz * hz), box(w - 0.12, 0.04, 0.04, 0, y0 + h - 0.02, sz * hz)); // base and top rails
    p.add(mat, box(0.05, 0.06, d - 0.12, sz * hx, y0 + 0.09, 0), box(0.04, 0.04, d - 0.12, sz * hx, y0 + h - 0.02, 0));
    p.add(mat, box(0.012, h - 0.16, d - 0.12, sz * (hx + 0.012), y0 + h / 2 + 0.04, 0)); // end sheets
    for (const ry of [0.32, 0.56]) p.add(mat, box(0.02, 0.036, d - 0.2, sz * (hx + 0.026), y0 + h * ry, 0));
  }
  p.add(mat, box(w - 0.12, h - 0.16, 0.012, 0, y0 + h / 2 + 0.04, -hz - 0.012)); // back sheet
  for (const ry of [0.32, 0.56]) p.add(mat, box(w - 0.2, 0.036, 0.02, 0, y0 + h * ry, -hz - 0.026));
  // front: fixed lower sheet, drop gate above it on two hinges with slide bolts
  const gy = y0 + h * 0.5;
  p.add(mat, box(w - 0.12, gy - y0 - 0.12, 0.012, 0, (gy + y0 + 0.12) / 2, hz + 0.012));
  p.add(mat, box(w - 0.14, h - 0.06 - (gy - y0), 0.012, 0, (gy + y0 + h - 0.04) / 2, hz + 0.03));
  for (const gyy of [gy + 0.03, y0 + h - 0.06]) p.add(mat, box(w - 0.14, 0.04, 0.03, 0, gyy, hz + 0.024));
  for (const sx of [-1, 1]) {
    p.add("fn-galv", hcyl(0.016, 0.12, sx * (hx - 0.25), gy, hz + 0.04, "x", 6)); // hinge barrel
    p.add("fn-galv", box(0.1, 0.03, 0.02, sx * (hx - 0.03), y0 + h - 0.1, hz + 0.046)); // slide bolt
  }
  p.add("decal", at(stick(L[face]), 0, gy + (h - gy + y0) * 0.5 - 0.03, hz + 0.042));
  p.add("decal", put(stencil(L.stencil, id, 0.09), -w * 0.2, (gy + y0 + 0.12) / 2, hz + 0.021), at(stick(L.swl), w * 0.25, (gy + y0 + 0.12) / 2, hz + 0.021));
}
/** A loose heap of small parts in a bin: a shadowed fill and the pieces you can see on top. */
function heap(p, w, d, y, rnd, stamp, n, gap) {
  p.add("dark", box(w, 0.02, d, 0, y - 0.06, 0));
  for (let k = 0; k < n; k++) {
    const i = k % 5, j = Math.floor(k / 5) % 4, top = k >= 20;
    stamp(p, (i - 2 + (rnd() - 0.5) * 0.7) * gap * (w / 5 / gap) * 0.92, y + (top ? 0.09 : 0) + rnd() * 0.05, (j - 1.5 + (rnd() - 0.5) * 0.7) * (d / 4) * 0.9, rnd() * 6.3, (rnd() - 0.5) * (top ? 1 : 2.4), (rnd() - 0.5) * (top ? 1 : 2.4));
  }
}
/** Cradle rack of short lashing rods, strapped down. Rods lie along x; the label faces +x. */
function rodRack(p, L, rnd) {
  const Y = "yellow";
  for (const sx of [-0.8, 0.8]) {
    p.add(Y, box(0.08, 0.08, 1.0, sx, 0.04, 0), box(0.06, 0.06, 0.74, sx, 0.2, 0)); // skid, bearer the rods lie on
    for (const sz of [-0.4, 0.4]) p.add(Y, box(0.06, 0.94, 0.06, sx, 0.55, sz), flat(at(cyl(0.05, 0.03, 0.05, 0, 0, 0, 4), sx, 1.02, sz, PI / 4)));
  }
  for (const sz of [-0.4, 0.4]) p.add(Y, box(1.66, 0.05, 0.05, 0, 0.105, sz));
  let top = 0;
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 9; i++) {
      if (j === 3 && (i < 2 || i === 5 || i > 6)) continue;
      top = 0.256 + j * 0.052;
      stampRod[(i * 7 + j * 3) % 3 ? 0 : 1](p, (rnd() - 0.5) * 0.14, top, -0.3 + i * 0.075 + (rnd() - 0.5) * 0.012, (i + j) % 2 ? 0 : PI, rnd() * 6);
    }
  for (const x of [-0.5, 0.5]) {
    p.add("fn-strap", band([[x, 0.14, -0.375], [x, top + 0.035, -0.33], [x, top + 0.035, 0.33], [x, 0.14, 0.375]], 0.05, 0.006, false, V(1, 0, 0)));
    p.add("fn-galv", ratchet(x, top + 0.05, 0.1, PI / 2, -PI / 2));
  }
  p.add("fn-galv", box(0.012, 0.22, 0.86, 0.836, 0.86, 0));
  p.add("decal", at(stick(L.rods), 0.846, 0.86, 0, PI / 2));
}
/** Chock station: a tray on skids with a back board, six places. */
function chockRack(p, L) {
  p.add("fn-galv", box(1.5, 0.012, 0.5, 0, 0.066, 0), box(1.5, 0.06, 0.02, 0, 0.09, 0.24));
  for (const sx of [-0.6, 0.6]) p.add("fn-galv", box(0.05, 0.06, 0.5, sx, 0.03, 0), box(0.04, 0.96, 0.04, sx * 1.2, 0.54, -0.23));
  p.add("fn-galv", box(1.5, 0.26, 0.012, 0, 0.88, -0.204));
  p.add("decal", at(stick(L.chock), 0, 0.88, -0.195));
  for (let i = 0; i < 6; i++) if (i !== 4) stampChock(p, -0.68 + (i % 3) * 0.46, 0.072, i < 3 ? 0.12 : -0.11);
}

// ---------------------------------------------------------------- safety and services
const COIL = [-0.078, -0.058, -0.039, -0.019, 0, 0.019, 0.039, 0.058, 0.078].map((y, k) => [k % 2 ? 0.264 : 0.24, y]);
/** Fire point on its plinth: equipment cabinet, hose reel on its feed pipe, extinguisher box, header. Front +z. */
function firePoint(p, L, n) {
  const Rd = "fn-red", Gv = "fn-galv";
  p.add("concrete", box(2.8, 0.1, 0.95, 0, 0.05, 0));
  for (const sx of [-1.3, 1.3]) {
    p.add(Gv, box(0.06, 2.3, 0.06, sx, 1.25, -0.32), box(0.18, 0.012, 0.18, sx, 0.106, -0.32)); // post on its base plate
    for (const bx of [-1, 1]) for (const bz of [-1, 1]) p.add("dark", cyl(0.012, 0.012, 0.03, sx + bx * 0.065, 0.11, -0.32 + bz * 0.065, 6));
  }
  for (const y of [0.55, 1.25, 1.95]) p.add(Gv, box(2.54, 0.05, 0.04, 0, y, -0.32));
  p.add(Rd, box(2.66, 0.3, 0.016, 0, 2.24, -0.284));
  p.add("decal", at(stick(L["firept" + n]), 0, 2.24, -0.273));
  // equipment cabinet on legs, two doors, rain top
  const cx = -0.72;
  p.add(Rd, box(0.84, 1.25, 0.4, cx, 0.9, -0.06), box(0.9, 0.035, 0.46, cx, 1.55, -0.05, 0, 0.07));
  for (const sx of [-1, 1]) {
    p.add(Rd, box(0.4, 1.02, 0.014, cx + sx * 0.205, 0.81, 0.145));
    p.add(Gv, box(0.022, 0.13, 0.03, cx + sx * 0.04, 0.85, 0.165));
    for (const y of [0.42, 0.81, 1.2]) p.add(Gv, cyl(0.012, 0.012, 0.09, cx + sx * 0.412, y - 0.045, 0.15, 6));
    for (const sz of [-0.2, 0.08]) p.add("dark", box(0.05, 0.18, 0.05, cx + sx * 0.36, 0.188, sz));
  }
  p.add("decal", at(stick(L.firecab), cx, 1.42, 0.143));
  p.add("fn-strap", band([[cx - 0.426, 1.24, -0.346], [cx - 0.426, 1.24, 0.166], [cx + 0.426, 1.24, 0.166], [cx + 0.426, 1.24, -0.346]], 0.05, 0.006, true)); // strapped shut, round the rail behind
  p.add(Gv, ratchet(cx + 0.2, 1.24, 0.18));
  // hose reel: wall plate on the rails, spindle, two discs with the hose wound between them
  const rx = 0.38, ry = 1.3;
  p.add(Rd, box(0.5, 0.78, 0.02, rx, ry - 0.1, -0.292), hcyl(0.05, 0.14, rx, ry, -0.215, "z", 8), hcyl(0.1, 0.17, rx, ry, -0.065, "z", 12));
  p.add(Rd, hcyl(0.3, 0.014, rx, ry, -0.15, "z", 24), hcyl(0.3, 0.014, rx, ry, 0.02, "z", 24));
  p.add(Rd, new THREE.TorusGeometry(0.3, 0.013, 6, 24).translate(rx, ry, 0.024));
  for (let k = 0; k < 8; k++) p.add(Rd, at(box(0.022, 0.12, 0.012, 0, 0.225, 0), rx, ry, 0.03, 0, 0, (k * PI) / 4));
  p.add("rubber", at(lathe(COIL, 20).rotateX(PI / 2), rx, ry, -0.065));
  p.add("decal", at(stick(L.reel, ngon(20, 0, 0.15)), rx, ry, 0.031));
  // hose tail down to the nozzle clipped on the plate; feed pipe and its valve
  p.add("rubber", tube([[rx - 0.2, ry - 0.17, -0.065], [rx - 0.3, ry - 0.42, -0.1], [rx - 0.24, ry - 0.6, -0.2], [rx - 0.16, ry - 0.42, -0.262]], 0.018, 6, 14));
  p.add(Gv, cyl(0.022, 0.012, 0.17, rx - 0.16, ry - 0.42, -0.262, 8), box(0.07, 0.03, 0.04, rx - 0.16, ry - 0.38, -0.272));
  p.add(Rd, cyl(0.024, 0.024, ry - 0.1, rx + 0.2, 0.1, -0.25, 8), hcyl(0.024, 0.2, rx + 0.1, ry, -0.25, "x", 8), hcyl(0.065, 0.016, rx + 0.2, 0.72, -0.2, "z", 8), hcyl(0.014, 0.05, rx + 0.2, 0.72, -0.225, "z", 6));
  // extinguisher box hung on the rails, window in its door, sign above
  p.add(Rd, rb(0.36, 0.82, 0.28, 0.03, 1.0, 1.15, -0.16));
  p.add("glass", box(0.22, 0.4, 0.008, 1.0, 1.27, -0.018));
  p.add(Gv, box(0.03, 0.07, 0.02, 1.15, 1.1, -0.014), box(0.26, 0.34, 0.012, 1.0, 1.78, -0.292));
  p.add("decal", at(stick(L.ext), 1.0, 1.78, -0.283));
  // break-glass call point on the post
  p.add(Rd, box(0.1, 0.1, 0.05, 1.3, 1.4, -0.266));
  p.add("dark", box(0.045, 0.045, 0.004, 1.3, 1.4, -0.239));
}
/** Lifebuoy station on a post: backboard, 760 mm ring strapped on, throw-line box, header. Front +z. */
function lifeStation(p, L) {
  post(p, 2.05);
  board(p, chamfer(rect(0.5, 0.16), 0.015), 1.9, 0, { face: L.buoy });
  const m = board(p, rrect(0.9, 0.9, 0.07), 1.27, 0, { mat: "white", t: 0.018 });
  const zr = 0.09, flatten = (g) => g.scale(1, 1, 0.72).translate(0, 0, zr); // ring centre plane, oval section
  p.add("orange", m(flatten(new THREE.TorusGeometry(0.3, 0.078, 10, 28))));
  for (let k = 0; k < 4; k++) p.add("white", m(flatten(new THREE.TorusGeometry(0.3, 0.082, 8, 2, 0.26).rotateZ(PI / 4 + (k * PI) / 2 - 0.13))));
  // grab line looped between the four bands
  p.add("white", m(tube(Array.from({ length: 8 }, (_, k) => [Math.cos((k * PI) / 4 + PI / 4) * (k % 2 ? 0.44 : 0.39), Math.sin((k * PI) / 4 + PI / 4) * (k % 2 ? 0.44 : 0.39), zr]), 0.011, 6, 32, true)));
  // top peg the ring hangs on and two rests under it; a strap across for the storm
  p.add("fn-galv", m(hcyl(0.016, 0.16, 0, 0.206, 0.09, "z", 6)), m(hcyl(0.016, 0.16, -0.2, -0.345, 0.09, "z", 6)), m(hcyl(0.016, 0.16, 0.2, -0.345, 0.09, "z", 6)));
  p.add("fn-strap", m(band([[-0.462, 0, -0.01], [-0.462, 0, 0.152], [0.462, 0, 0.152], [0.462, 0, -0.01]], 0.05)[1]), m(band([[-0.462, 0, -0.01], [-0.462, 0, 0.152]], 0.05)[0]), m(band([[0.462, 0, 0.152], [0.462, 0, -0.01]], 0.05)[0]));
  p.add("fn-galv", put(ratchet(0.25, 0, 0.17), 0, 1.27, 0.065));
  // throw-line box on its bracket
  p.add("fn-galv", box(0.12, 0.22, 0.03, 0, 0.62, 0.06));
  p.add("yellow", rb(0.28, 0.36, 0.2, 0.03, 0, 0.62, 0.175));
  p.add("dark", box(0.284, 0.012, 0.204, 0, 0.72, 0.175));
  p.add("fn-galv", box(0.04, 0.07, 0.014, 0, 0.71, 0.28));
  p.add("decal", at(stick(L.line), 0, 0.6, 0.278));
}
/** A louvred vent on a face looking +z: dark opening, slanted slats, a pressed frame. */
function louvre(p, mat, w, h, x, y, z, ry = 0) {
  const n = Math.round(h / 0.042), q = (g) => at(g, x, y, z, ry);
  p.add("dark", q(box(w, h, 0.004, 0, 0, 0.001)));
  for (let i = 0; i < n; i++) p.add(mat, q(box(w, 0.012, 0.046, 0, ((i + 0.5) / n - 0.5) * h, 0.014, 0, 0.7)));
  for (const s of [-1, 1]) p.add(mat, q(box(w + 0.05, 0.025, 0.034, 0, s * (h / 2 + 0.012), 0.014)), q(box(0.025, h, 0.034, s * (w / 2 + 0.012), 0, 0.014)));
}
/** Distribution kiosk on a plinth: double doors with louvres, canopy roof, cable ducts, sandbags
 *  banked against the doors. Front +z. */
function kiosk(p, L, rnd) {
  const Gy = "fn-grey";
  p.add("concrete", box(1.9, 0.15, 0.9, 0, 0.075, 0));
  p.add(Gy, box(1.6, 1.55, 0.6, 0, 0.925, 0), box(1.76, 0.04, 0.78, 0, 1.735, 0.02, 0, -0.06), box(1.76, 0.06, 0.02, 0, 1.73, 0.407));
  for (const sx of [-1, 1]) {
    const dx = sx * 0.39;
    p.add(Gy, box(0.75, 1.4, 0.014, dx, 0.95, 0.305));
    for (const y of [0.45, 0.95, 1.45]) p.add("fn-galv", cyl(0.013, 0.013, 0.1, sx * 0.772, y - 0.05, 0.31, 6));
    louvre(p, Gy, 0.5, 0.21, dx, 1.42, 0.312);
    louvre(p, Gy, 0.5, 0.21, dx, 0.45, 0.312);
    louvre(p, Gy, 0.36, 0.25, sx * 0.8, 1.35, 0, (sx * PI) / 2);
    p.add("fn-galv", box(0.05, 0.03, 0.05, sx * 0.7, 1.751, -0.25), box(0.05, 0.03, 0.05, sx * 0.7, 1.781, 0.25)); // lifting lugs
  }
  p.add("rubber", box(0.014, 1.4, 0.006, 0, 0.95, 0.303)); // meeting stile seal
  p.add("dark", box(0.07, 0.2, 0.008, 0.07, 0.98, 0.316));
  p.add("fn-galv", box(0.03, 0.15, 0.035, 0.07, 0.98, 0.335));
  p.add("amber", box(0.045, 0.05, 0.022, 0.07, 0.86, 0.33)); // brass padlock
  p.add("decal", at(stick(L.danger), -0.39, 0.95, 0.315), at(stick(L.dbid), 0.42, 1.2, 0.315));
  // cable ducts out of the end, down into the slab
  for (const dz of [-0.12, 0.1]) p.add("dark", tube([[0.78, 0.55, dz], [0.9, 0.52, dz], [0.93, 0.4, dz], [0.93, 0.0, dz]], 0.04, 8, 10), hcyl(0.052, 0.03, 0.815, 0.55, dz, "x", 8));
  // sandbags: two courses on the slab against the plinth, two more leaning on the doors
  const rows = [[0.065, 0.63, 5, 0], [0.19, 0.6, 4, 0.5], [0.3, 0.5, 4, 0], [0.42, 0.46, 3, 0.5]];
  for (const [y, z, n, sh] of rows) for (let i = 0; i < n; i++) p.add("fn-sack", bag((i - (n - 1) / 2 + sh * 0.2) * 0.5 + (rnd() - 0.5) * 0.06, y, z + (rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.25 + (i % 2 ? PI : 0), (rnd() - 0.5) * 0.12));
}
/** 240 litre wheelie bin, 580 x 730 x 1070: tapered body, rim, lid on its rear hinge, two wheels. Front +z. */
function wheelie(p, L, mat, lid, face, open = 0) {
  const oct = (w, d, y) => chamfer(rect(w, d), 0.06).map(([x, z]) => [x, y, -z]);
  p.add(mat, loft([oct(0.44, 0.5, 0), oct(0.56, 0.66, 0.93), oct(0.6, 0.7, 0.94), oct(0.6, 0.7, 0.985)]));
  p.add("dark", box(0.5, 0.004, 0.6, 0, 0.986, 0));
  p.add(mat, box(0.5, 0.04, 0.03, 0, 0.9, 0.34), hcyl(0.016, 0.5, 0, 1.0, -0.4, "x", 6), box(0.03, 0.05, 0.09, -0.24, 0.985, -0.365), box(0.03, 0.05, 0.09, 0.24, 0.985, -0.365));
  const lidG = loft([oct(0.63, 0.75, 0), oct(0.63, 0.75, 0.03), oct(0.5, 0.6, 0.065)]).translate(0, 0, 0.37);
  p.add(lid, at(lidG, 0, 0.992, -0.37, 0, -open));
  for (const sx of [-1, 1]) p.add("rubber", hcyl(0.1, 0.05, sx * 0.25, 0.1, -0.27, "x", 12)), p.add("fn-galv", hcyl(0.045, 0.056, sx * 0.25, 0.1, -0.27, "x", 8));
  p.add("fn-galv", hcyl(0.012, 0.5, 0, 0.1, -0.27, "x", 6));
  p.add("decal", at(stick(L[face]), 0, 0.62, 0.3035 + 0.004, 0, 0.086));
}

// ---------------------------------------------------------------- placement audit (development aid)
function check(sites) {
  const Z = [["lane 1", -200, 200, -10.9, -1.45], ["lane 2", -200, 200, 16.6, 26.05], ["aisle", -6, 6, -36, 60], ["rail W", -200, 200, -67.9, -66.1], ["rail L", -200, 200, -38, -35], ["runway A", -83, 83, -30.6, -28.8]];
  for (const s of [-1, 1]) for (const [n, a, b] of [["A", -28, -11.86], ["B", -0.5, 15.64], ["C", 27, 43.1]]) Z.push(["block " + n, s > 0 ? 6.2 : -83, s > 0 ? 83 : -6.2, a, b]);
  for (const [n, a, b, c, d] of [["T-07", 7.5, 24.9, -10.9, -8.3], ["T-12", -38.4, -21, 16.6, 20.2], ["T-21", 29.4, 45.9, -50.6, -40], ["RTG04a", -55.2, -45.8, -2.8, -1.6], ["RTG04b", -55.2, -45.8, 16.7, 17.9], ["RTG06a", -29.2, -19.8, -30.3, -29.1], ["RTG06b", -29.2, -19.8, -10.8, -9.6], ["stairs", 13, 17.5, -34.4, -33.2]]) Z.push([n, a - 3, b + 3, c - 3, d + 3]);
  for (const lx of [1, 19]) for (const lz of [-67, -36.5]) Z.push(["crane leg", lx - 6, lx + 6, lz - 6.5, lz + 6.5]);
  for (const [mx, mz] of [[0, -6.2], [0, 21.3], [-88, -6.2], [88, -6.2], [-88, 21.3], [88, 21.3], [-34, -48], [52, -48]]) Z.push(["mast", mx - 2, mx + 2, mz - 2, mz + 2]);
  for (const [cx, cz] of [[34, -5.2], [3.4, -16.6], [-110, -56], [3.5, -30], [-20, 22.2], [-62, -56]]) Z.push(["camera", cx - 5, cx + 5, cz - 5, cz + 5]);
  const bb = (s) => {
    const ax = Math.abs(s.hx * Math.cos(s.ry)) + Math.abs(s.hz * Math.sin(s.ry)), az = Math.abs(s.hx * Math.sin(s.ry)) + Math.abs(s.hz * Math.cos(s.ry));
    return [s.cx - ax, s.cx + ax, s.cz - az, s.cz + az];
  };
  const hit = (a, b) => a[0] < b[1] && a[1] > b[0] && a[2] < b[3] && a[3] > b[2];
  sites.forEach((s, i) => {
    const B = bb(s);
    for (const [n, ...z] of Z) if (hit(B, z)) console.warn(`furniture: ${s.name} at ${s.cx.toFixed(1)},${s.cz.toFixed(1)} is in ${n}`);
    for (let j = i + 1; j < sites.length; j++) if (hit(B, bb(sites[j]))) console.warn(`furniture: ${s.name} overlaps ${sites[j].name} at ${s.cx.toFixed(1)},${s.cz.toFixed(1)}`);
  });
}

// ---------------------------------------------------------------- the yard
/** Anything lower than this a walker steps over: a pallet flat on the ground, a dropped sandbag. */
const STEP_OVER = 0.3;

/** Barriers, cones, signs, bins and gear. `rand` is a seeded random function. Returns collision boxes
 *  ({ cx, cz, hx, hz, ry } plus the name and the height h) for everything too tall to step over. */
export function buildFurniture(P, { rand = mulberry(0x5eed7), audit = false } = {}) {
  const L = labels(), sites = [];
  /** Note a footprint: local box of something placed at (x, z) turned ry, h tall. */
  const site = (name, x, z, ry, x0, x1, z0, z1, h) => sites.push({ name, h, ...solidLocal(x, z, ry, x0, x1, z0, z1) });
  /** Something lying where it fell: built by fn, its footprint read off the result. */
  const fallen = (name, fn) => {
    const sub = new Parts(), bb = new THREE.Box3();
    fn(sub);
    for (const [bucket, list] of sub.buckets) {
      for (const g of list) {
        g.computeBoundingBox();
        bb.union(g.boundingBox);
      }
      P.add(bucket, list);
    }
    sites.push({ name, h: bb.max.y, ...solidLocal((bb.min.x + bb.max.x) / 2, (bb.min.z + bb.max.z) / 2, 0, (bb.min.x - bb.max.x) / 2, (bb.max.x - bb.min.x) / 2, (bb.min.z - bb.max.z) / 2, (bb.max.z - bb.min.z) / 2) });
  };

  // ---- quay barriers: one line between the bollards and the crane rail, open
  // under the crane and at every ladder, a few shunted out of line
  const BZ = QUAY_Z + 1.55, FZ = (y) => 0.127 - (y - 0.33) * 0.0796 + 0.003, TILT = -0.0794; // stem face and its lean
  let run = null, last = null;
  const flush = () => {
    if (run) site("barrier run", (run[0] + run[1]) / 2, BZ, 0, -(run[1] - run[0]) / 2 - 2, (run[1] - run[0]) / 2 + 2, -0.305, 0.305, 0.81);
    run = null;
  };
  for (let k = 0; k < 59; k++) {
    const x = -120 + k * 4.1, open = (v) => Math.abs(v - 10) < 14;
    if (open(x)) {
      flush();
      last = null;
      continue;
    }
    const hit = rand() < 0.13, dz = hit ? 0.04 + rand() * 0.1 : 0, yaw = hit ? (rand() - 0.5) * 0.09 : 0;
    if (QUAY_LADDERS.some((l) => Math.abs(l - x) < 2.05)) {
      flush(); // nothing stands in front of a ladder
      last = null;
      continue;
    }
    const flank = open(x - 4.1) || open(x + 4.1);
    P.group(x, BZ + dz, yaw, (p) => {
      stampBarrier(p);
      if (k % 3 === 1 && !flank) p.add("decal", put(stencil(L.stencil, "Q7-" + String(100 + k).slice(1)), -0.3, 0.6, FZ(0.6), 0, TILT));
      if (k % 2 === 0) {
        // delineator on a bracket on the top
        p.add("fn-galv", box(0.11, 0.1, 0.02, 0, 0.855, 0));
        p.add("decal", at(stick(L.refl), 0, 0.86, 0.013), at(stick(L.refl), 0, 0.86, -0.013, PI));
      }
      if (flank) for (const s of [0, PI]) for (let i = 0; i < 6; i++) p.add("decal", at(stick(L.haz), (i - 2.5) * 0.6 * (s ? -1 : 1), 0.62, (s ? -1 : 1) * FZ(0.62), s, TILT));
    });
    if (hit) {
      flush();
      last = null;
      site("barrier", x, BZ + dz, yaw, -2, 2, -0.305, 0.305, 0.81);
    } else {
      if (last !== null) P.add("fn-galv", rod(V(x - 2.05, 0.2, BZ), V(x - 2.05, 0.72, BZ), 0.0125, 6));
      run = run ? [run[0], x] : [x, x];
      last = x;
    }
  }
  flush();

  // ---- cones: a line along the landside crane rail, a few knocked over and rolled away
  const cone = (x, z, down, ry) => {
    if (down) fallen("fallen cone", (p) => stampCone(p, x, 0.203, z, PI / 2 + (ry - PI) * 0.3, 0, PI / 2 + 0.232)); // tip downwind, more or less
    else (stampCone(P, x, 0, z, ry), site("cone", x, z, ry, -0.2, 0.2, -0.2, 0.2, 0.75));
  };
  for (let k = 0; k < 9; k++) {
    const blown = rand() < 0.45;
    cone(-7.2 - k * 4.2 + (blown ? (rand() - 0.2) * 2.5 : 0), -38.2 + (blown ? 0.5 + rand() * 3.0 : 0), blown, rand() * 6.28);
  }
  const laid = [];
  for (let k = 0; k < 7; k++) {
    let x = 8 + rand() * 28; // clear of the signs at the aisle corners
    const z = -11 + rand() * 1.2 + (k % 2) * 8.7; // against one kerb or the other
    if (z < -5 && x < 28.5) x = 28.5 + ((x - 8) / 20.5) * 7.5; // not under the parked tractor
    while (laid.some(([lx, lz]) => Math.hypot(lx - x, lz - z) < 1)) x += 1.1; // nor on top of another
    laid.push([x, z]);
    cone(x, z, rand() < 0.9, rand() * 6.28);
  }
  for (let k = 0; k < 5; k++) cone(-2 + rand() * 4, 2 + rand() * 12, rand() < 0.92, rand() * 6.28);

  // ---- signs at the aisle crossing: block letter on top, stop or speed limit for the lane below
  const E = PI / 2, W = -PI / 2, N = 0, S = PI; // facing +x, -x, +z, -z
  const corner = (x, z, letter, face, lane, laneFace) =>
    P.group(x, z, 0, (p) => {
      post(p, 3.85, L);
      board(p, BOARD, 3.4, face, { face: L["blk" + letter] });
      if (lane) {
        board(p, lane === "stop" ? OCT : DISC, 2.35, laneFace, { face: L[lane] });
        board(p, PLATE, 1.82, laneFace, { face: L[lane === "stop" ? "cross" : "kmh"] });
      }
      site("sign " + letter, x, z, 0, -0.25, 0.25, -0.25, 0.25, 3.85);
    });
  corner(6.6, -0.95, "B", S, "stop", E);
  corner(-6.6, -0.95, "B", S, "speed", E);
  corner(-6.6, -11.41, "A", N, "stop", W);
  corner(-6.6, -28.45, "A", S);
  corner(6.6, 16.09, "B", N, "stop", E);
  corner(-6.6, 16.09, "B", N, "speed", E);
  corner(6.6, 26.55, "C", S, "speed", W);
  corner(-6.6, 26.55, "C", S, "stop", W);
  // give way to the gantry where the aisle meets a runway from outside the blocks
  for (const [x, z, f] of [[-7.2, -31.2, S], [7.2, 46.4, N]])
    P.group(x, z, 0, (p) => {
      post(p, 3.0, L);
      board(p, TRI, 2.52, f, { face: L.yield });
      board(p, PLATE2, 1.95, f, { face: L.gantry });
      site("give way", x, z, 0, -0.25, 0.25, -0.25, 0.25, 3);
    });
  // speed limit where the lanes leave the yard ends; the typhoon has had the east one over
  for (const [x, z, f] of [[84.2, 15.3, E], [-84.2, -0.2, W], [-84.2, 15.3, W]])
    P.group(x, z, 0, (p) => {
      post(p, 2.9, L);
      board(p, DISC, 2.45, f, { face: L.speed });
      board(p, PLATE, 2.0, f, { face: L.kmh });
      site("speed sign", x, z, 0, -0.25, 0.25, -0.25, 0.25, 2.9);
    });
  site("fallen sign", 84.2, 1.3, 0, -0.32, 0.32, -1.75, 1.75, 0.5);
  posed(P, 84.2, 0.24, -0.2, 0, PI / 2 - 0.026, 0, (p) => {
    post(p, 2.9, L);
    board(p, DISC, 2.45, E, { face: L.speed });
    board(p, PLATE, 2.0, E, { face: L.kmh });
  });

  // ---- typhoon notice board by the aisle mouth, stayed and sandbagged; muster point; hard hats
  P.group(-10.6, -32.9, 1.14, (p) => {
    for (const sx of [-0.62, 0.62]) {
      p.group(sx, 0, 0, (q) => post(q, 2.5));
      p.add("fn-galv", rod(V(sx, 2.0, -0.04), V(sx, 0.03, -1.2), 0.02, 6), box(0.26, 0.014, 0.26, sx, 0.007, -1.2));
      p.add("fn-sack", bag(sx, 0.09, -1.14, 0.3 * sx), bag(sx + 0.05, 0.22, -1.2, 1.4));
    }
    board(p, chamfer(rect(1.5, 1.05), 0.03), 1.88, 0, { face: L.typhoon, posts: [-0.62, 0.62], mat: "white", t: 0.02 });
    // battery road lamp on the corner, switched off
    p.add("yellow", box(0.13, 0.17, 0.09, -0.62, 2.6, 0));
    p.add("amber", hcyl(0.075, 0.11, -0.62, 2.76, 0, "z", 12));
    site("notice board", -10.6, -32.9, 1.14, -0.9, 0.9, -0.75, 0.3, 2.5);
    site("board stays", -10.6, -32.9, 1.14, -0.9, 0.9, -1.45, -0.75, 0.6);
  });
  P.group(-13.5, -32.1, 0.2, (p) => {
    // what is left of a pallet of sandbags, two dropped beside it
    const r = mulberry(21);
    stampPallet(p);
    for (let k = 0; k < 14; k++) p.add("fn-sack", bag((k % 2 ? 0.29 : -0.29) + (r() - 0.5) * 0.05, 0.215 + Math.floor(k / 4) * 0.13, (k % 4 < 2 ? -0.18 : 0.18) + (r() - 0.5) * 0.04, (r() - 0.5) * 0.2 + (k % 3 ? 0 : PI), (r() - 0.5) * 0.1));
    p.add("fn-sack", bag(0.95, 0.07, 0.25, 0.9), bag(1.0, 0.07, -0.2, -0.4));
    site("sandbag pallet", -13.5, -32.1, 0.2, -0.6, 0.6, -0.4, 0.4, 0.7);
  });
  P.group(-13.9, -34.3, 0, (p) => {
    post(p, 3.3, L);
    for (const f of [N, S]) board(p, chamfer(rect(0.6, 0.78), 0.03), 2.84, f, { face: L.muster });
    site("muster point", -13.9, -34.3, 0, -0.3, 0.3, -0.25, 0.25, 3.3);
  });
  P.group(25.9, -34.4, 0, (p) => {
    post(p, 2.45, L);
    board(p, chamfer(rect(0.45, 0.62), 0.025), 2.06, W, { face: L.hardhat });
    site("hard hat sign", 25.9, -34.4, 0, -0.25, 0.25, -0.25, 0.25, 2.45);
  });

  // ---- lashing gear on the apron east of the crane: rod rack, stillages of twist locks and turnbuckles
  const LZ = -33.5;
  P.group(28.4, LZ, 0, (p) => rodRack(p, L, mulberry(11)));
  site("rod rack", 28.4, LZ, 0, -1.3, 1.3, -0.5, 0.5, 1.05);
  [[31.3, 0.02, 0], [32.75, -0.03, 0], [32.74, 0.01, 0.815]].forEach(([x, yaw, y0], i) =>
    P.group(x, LZ, PI + yaw, (p) => {
      stillage(p, 1.2, 1.0, 0.78, "orange", y0, L, "tl", ["B-07", "B-12", "B-03"][i]);
      if (!y0) p.group(0, 0, 0, (q) => heap(q, 1.06, 0.86, 0.47, mulberry(31 + i), stampLock, i ? 26 : 30, 0.2));
      if (!y0) site("stillage", x, LZ, PI + yaw, -0.6, 0.6, -0.5, 0.5, i ? 1.6 : 0.8);
      if (i === 1) {
        // the stacked pair is strapped down to two anchor plates
        p.add("fn-strap", band([[0.5, 0.02, -0.58], [0.5, 1.64, -0.53], [0.5, 1.64, 0.53], [0.5, 0.02, 0.58]], 0.05, 0.006, false, V(1, 0, 0)));
        p.add("dark", box(0.14, 0.014, 0.14, 0.5, 0.007, -0.6), box(0.14, 0.014, 0.14, 0.5, 0.007, 0.6));
        p.add("fn-galv", ratchet(0.5, 1.1, -0.566, PI / 2, PI / 2));
      }
    }),
  );
  P.group(34.55, LZ, PI + 0.015, (p) => {
    stillage(p, 1.6, 0.8, 0.6, "yellow", 0, L, "tb", "B-21");
    const r = mulberry(5);
    p.add("dark", box(1.46, 0.02, 0.66, 0, 0.33, 0));
    for (let k = 0; k < 14; k++) stampTurnbuckle(p, (r() - 0.5) * 0.12, 0.385 + (k > 7 ? 0.075 : 0) + r() * 0.01, -0.26 + (k % 8) * 0.075 + (k > 7 ? 0.04 : 0), k % 2 ? 0 : PI, r() * 6);
    site("turnbuckle bin", 34.55, LZ, PI + 0.015, -0.8, 0.8, -0.4, 0.4, 0.65);
  });
  P.group(36.7, LZ - 0.25, PI, (p) => chockRack(p, L));
  site("chock rack", 36.7, LZ - 0.25, PI, -0.85, 0.85, -0.25, 0.25, 1.0);
  stampChock(P, 37.9, 0.1, -34.35, 2.3, PI / 2); // one left lying on its side
  for (let k = 0; k < 5; k++) stampCone(P, 38.3, k * 0.075, LZ + 0.35, k * 0.4); // a stack of spare cones
  site("cone stack", 38.3, LZ + 0.35, 0, -0.2, 0.2, -0.2, 0.2, 1.05);
  stampPallet(P, 32.9, 0.384, -34.115, 0.04, -1.29); // a pallet the wind has stood up against the bins
  site("leaning pallet", 32.9, -34.2, 0, -0.6, 0.6, -0.2, 0.12, 0.77);

  // ---- fire points: one each side of the crane
  for (const [n, x] of [[1, -37.6], [2, 41.5]]) {
    P.group(x, -34.3, PI, (p) => firePoint(p, L, n));
    site("fire point", x, -34.3, PI, -1.36, 1.36, -0.36, 0.2, 2.4);
  }

  // ---- lifebuoy stations behind the barriers, about every 45 m
  for (const x of [-92, -44, -9, 36, 84]) {
    P.group(x, -65.2, 0, (p) => lifeStation(p, L));
    site("lifebuoy", x, -65.2, 0, -0.46, 0.46, -0.25, 0.3, 2.05);
  }

  // ---- services on the apron west of the gantry: bins, kiosk, drums, pallets, dunnage
  P.group(-41.7, -33.9, PI, (p) => {
    // hoop rail bolted to the slab; three bins strapped to it, one lid thrown open by the wind
    for (const sx of [-1.02, 1.02]) p.add("fn-galv", cyl(0.03, 0.03, 0.95, sx, 0, -0.5, 8), box(0.16, 0.012, 0.16, sx, 0.006, -0.5));
    for (const y of [0.5, 0.92]) p.add("fn-galv", hcyl(0.03, 2.1, 0, y, -0.5, "x", 8));
    [["fn-green", "fn-green", "waste", 0], ["fn-green", "fn-green", "waste", 1.95], ["dark", "yellow", "rags", 0]].forEach(([m, lid, face, open], i) => p.group((i - 1) * 0.63, -0.02, (i - 1) * 0.03, (q) => wheelie(q, L, m, lid, face, open)));
    p.add("fn-strap", band([[-0.95, 0.76, -0.54], [-0.95, 0.76, 0.33], [0.95, 0.76, 0.33], [0.95, 0.76, -0.54]], 0.05, 0.006, true));
    p.add("fn-galv", put(ratchet(0.35, 0.76, 0.345), 0, 0, 0));
  });
  site("wheelie bins", -41.7, -33.9, PI, -1.08, 1.08, -0.56, 0.4, 1.07);
  P.group(-45.5, -33.7, PI, (p) => kiosk(p, L, mulberry(3)));
  site("kiosk", -45.5, -33.7, PI, -0.95, 0.95, -0.45, 0.45, 1.75);
  site("sandbags", -45.5, -33.7, PI, -1.5, 1.5, 0.45, 0.82, 0.5);
  P.group(-48.7, -33.8, PI + 0.06, (p) => {
    stampPalletSq(p);
    const kinds = ["red", "blue", "red", "red"];
    [[-0.297, -0.297], [0.297, -0.297], [0.297, 0.297], [-0.297, 0.297]].forEach(([x, z], i) => {
      stampDrum[kinds[i]](p, x, 0.144, z, i * 1.9 + 0.4);
      p.add("decal", put(wrap(L.drum, 0.289), x, 0.144 + 0.44, z, [2.7, -2.5, 0.3, -0.4][i]));
    });
    // two bands of webbing round all four, one over the top
    const loop = [];
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => {
      for (let k = 0; k <= 3; k++) {
        const a = Math.atan2(sz, sx) + ((k - 1.5) / 3) * (PI / 2);
        loop.push([sx * 0.297 + Math.cos(a) * 0.298, 0, sz * 0.297 + Math.sin(a) * 0.298]);
      }
    });
    for (const y of [0.58, 0.9]) p.add("fn-strap", band(loop.map(([x, , z]) => [x, y, z]), 0.05, 0.006, true));
    p.add("fn-strap", band([[0.3, 0.13, -0.612], [0.3, 1.03, -0.6], [0.3, 1.03, 0.6], [0.3, 0.13, 0.612]], 0.05, 0.006, false, V(1, 0, 0)));
    p.add("fn-galv", put(ratchet(0, 0.58, 0.61), 0, 0, 0));
  });
  site("drums", -48.7, -33.8, PI + 0.06, -0.6, 0.6, -0.6, 0.6, 1.03);
  fallen("loose drum", (p) => stampDrum.red(p, -48.5, 0.2935, -34.68, 0.1, 0, PI / 2)); // an empty one blown over against the pallet
  // pallet stack, strapped; the top one has gone and lies downwind
  for (let k = 0; k < 7; k++) stampPallet(P, -51.2 + Math.sin(k * 2.1) * 0.02, k * 0.146, -33.7 + Math.cos(k * 1.7) * 0.02, Math.sin(k * 3.3) * 0.03);
  P.add("fn-strap", band([[-51.2, 0.03, -34.125], [-51.2, 1.04, -34.11], [-51.2, 1.04, -33.29], [-51.2, 0.03, -33.275]], 0.05, 0.006, false, V(1, 0, 0)));
  site("pallets", -51.2, -33.7, 0, -0.62, 0.62, -0.42, 0.42, 1.03);
  stampPallet(P, -51.6, 0, -32.2, 0.5);
  // dunnage: four layers of 100 mm timber on bearers with stickers between, two steel bands
  P.group(-54.7, -33.6, 0.02, (p) => {
    const r = mulberry(8);
    for (const x of [-0.8, 0.8]) p.add("fn-wood", box(0.1, 0.1, 0.9, x, 0.05, 0));
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 7; i++) if (j < 3 || (i > 0 && i < 5)) p.add("fn-wood", box(2.4 - (r() < 0.3 ? 0.2 : 0), 0.1, 0.1, (r() - 0.5) * 0.08, 0.15 + j * 0.125, (i - 3) * 0.104));
      if (j < 3) for (const x of [-0.8, 0.8]) p.add("fn-wood", box(0.05, 0.025, 0.76, x, 0.2125 + j * 0.125, 0));
    }
    for (const x of [-0.5, 0.5]) p.add("dark", band([[x, 0.1, -0.368], [x, 0.578, -0.368], [x, 0.578, 0.368], [x, 0.1, 0.368]], 0.03, 0.006, true, V(1, 0, 0)));
    p.add("fn-wood", box(1.1, 0.1, 0.1, 0.3, 0.525 + 0.1, 0.05, 0.5)); // an offcut thrown on top
  });
  site("dunnage", -54.7, -33.6, 0.02, -1.25, 1.25, -0.46, 0.46, 0.6);

  if (audit) check(sites);
  return sites.filter((s) => s.h >= STEP_OVER);
}

/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// A HALVERN terminal tractor (yard truck) coupled to an empty 40 ft skeletal
// chassis, parked and chocked for the storm. Everything is drawn in code with
// the modelling kit. The unit is built in its own frame: it faces +x, the
// driver's side (left) is -z, the ground is y = 0 and the fifth wheel /
// kingpin sits at x = 1.4. All makers, plates and numbers are invented.
import * as THREE from "three";
import { box, rbox, cyl, rod, beam, tube, lathe, extrude, at, twoSided, decal, hazard, solidLocal } from "./kit.js";

export const MATERIALS = {
  "trk-rim": { color: 0xa3a6a2, rough: 0.5, metal: 0.35 }, // painted steel disc wheels
  "trk-galv": { color: 0x8b9195, rough: 0.42, metal: 0.7 }, // galvanised steel and aluminium: deck, steps, tanks
  "trk-oxide": { color: 0x6b2c22, rough: 0.6, metal: 0.2 }, // the chassis' red oxide paint
  "trk-chrome": { color: 0xc9ced2, rough: 0.2, metal: 0.85, kind: "plain" }, // ram rods, mirror glass, handles
  "trk-lens": { color: 0xaeb6ba, rough: 0.12, metal: 0.3, kind: "plain" }, // unlit clear lamp glass
  "trk-lens-red": { color: 0x5e0b09, rough: 0.16, metal: 0, kind: "plain" }, // unlit red lens, red air line
};

const HALF = Math.PI / 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const R = 0.525; // 11R22.5 tyre: 1.05 m diameter, 0.28 m section
const TW = 0.28;
const FA = 4.5, RA = 1.4; // tractor axles: 3.1 m wheelbase, drive axle under the fifth wheel

// ---- small shape helpers (all return geometry) ----
/** A side profile [[x, y], ...] of thickness t across z, centred on z = zc. */
const side = (pts, t, zc) => at(extrude(pts, t), 0, 0, zc);
/** A plan outline [[x, z], ...] of height h standing on y = y0. */
const plan = (pts, h, y0) => at(extrude(pts.map(([x, z]) => [x, -z]), h), 0, y0 + h / 2, 0, 0, -HALF);
/** A cross-section [[z, y], ...] of length len along x, centred on x = xc. */
const cross = (pts, len, xc) => at(extrude(pts.map(([z, y]) => [-z, y]), len), xc, 0, 0, HALF);
/** A cylinder lying along x (r0 at the -x end). */
const cylX = (r0, r1, len, x, y, z, seg = 12) => at(cyl(r0, r1, len, 0, -len / 2, 0, seg), x, y, z, 0, 0, -HALF);
/** Lay a lathe's axis along +x or +z, its foot at (x, y, z). */
const alongX = (g, x, y, z) => at(g, x, y, z, 0, 0, -HALF);
const alongZ = (g, x, y, z) => at(g, x, y, z, 0, HALF, 0);
/** A pressure vessel with dished ends, standing on its foot. */
const vessel = (r, len, seg = 12) => lathe([[0, 0], [r * 0.78, 0.012], [r, 0.05], [r, len - 0.05], [r * 0.78, len - 0.012], [0, len]], seg);
/** A band around a round part: an open ring of radius r and height h standing on y = 0. */
const band = (r, h, seg = 12) => new THREE.CylinderGeometry(r, r, h, seg, 1, true).translate(0, h / 2, 0);
/** The outline of a bent plate: the polyline pts thickened by t on its right-hand side. */
function ribbon(pts, t) {
  const low = pts.map((q, i) => {
    const a = pts[i - 1] || q, c = pts[i + 1] || q;
    const dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy);
    return [q[0] + (dy / l) * t, q[1] - (dx / l) * t];
  });
  return [...pts, ...low.reverse()];
}
/** A convex outline moved inward by d (outward when d is negative). */
function inset(pts, d) {
  const n = pts.length;
  let a2 = 0;
  for (let i = 0; i < n; i++) a2 += pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1];
  const sg = a2 > 0 ? 1 : -1;
  const nrm = (a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    return [(-dy / l) * sg, (dx / l) * sg];
  };
  return pts.map((b, i) => {
    const n1 = nrm(pts[(i + n - 1) % n], b), n2 = nrm(b, pts[(i + 1) % n]);
    const k = d / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [b[0] + (n1[0] + n2[0]) * k, b[1] + (n1[1] + n2[1]) * k];
  });
}
/** Glass in a rubber seal, set 12 mm back in a wall whose outer face is z = zf (s: which way it faces). */
function pane(p, open, zf, s) {
  p.add("rubber", side(inset(open, -0.012), 0.012, zf - s * 0.018));
  p.add("glass", side(inset(open, 0.022), 0.012, zf - s * 0.013));
}
/** The same in a wall facing along x whose outer face is x = xf. */
function paneX(p, y0, y1, z0, z1, xf, s) {
  const h = y1 - y0, w = z1 - z0, y = (y0 + y1) / 2, z = (z0 + z1) / 2;
  p.add("rubber", box(0.012, h + 0.024, w + 0.024, xf - s * 0.018, y, z));
  p.add("glass", box(0.012, h - 0.044, w - 0.044, xf - s * 0.013, y, z));
}

// ---- decals: painted once on the shared sheet, reused by every tractor ----
const INK = "#15171a", PLATE = "#e6e4dc";
const FONT = '"Archivo Variable", "Inter Variable", sans-serif';
const DQ = new Map();
function dq(key, w, h, px, paint, k = 1) {
  if (!DQ.has(key)) DQ.set(key, decal(w, h, px, paint));
  const g = DQ.get(key).clone();
  return k === 1 ? g : g.scale(k, k, 1);
}
const TURN = { px: HALF, nx: -HALF, pz: 0, nz: Math.PI };
/** Put a decal quad on a surface facing dir ("px" = +x ...), centred on (x, y, z). */
const stick = (p, g, dir, x, y, z) => p.add("decal", at(g, x, y, z, TURN[dir]));
function txt(c, s, x, y, px, color = INK, maxW = 0, weight = 800) {
  c.font = `${weight} ${px}px ${FONT}`;
  if (maxW) {
    const w = c.measureText(s).width;
    if (w > maxW) c.font = `${weight} ${(px * maxW) / w}px ${FONT}`;
  }
  c.fillStyle = color;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(s, x, y);
}
function panel(c, w, h, bg, edge) {
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  if (!edge) return;
  const t = Math.max(2, Math.round(h * 0.055));
  c.strokeStyle = edge;
  c.lineWidth = t;
  c.strokeRect(t, t, w - 2 * t, h - 2 * t);
}
const D = {
  // fleet number board: black on white, 0.38 x 0.16 m
  fleet: (f, k = 1) => dq("fleet" + f, 0.38, 0.16, 240, (c, w, h) => (panel(c, w, h, PLATE, INK), txt(c, f, w / 2, h * 0.55, h * 0.74, INK, w * 0.8)), k),
  // yard plate of the chassis
  yard: (s) => dq("yard" + s, 0.46, 0.12, 256, (c, w, h) => (panel(c, w, h, "#e3c21c", INK), txt(c, s, w / 2, h * 0.56, h * 0.66, INK, w * 0.86))),
  // the same number stencilled on a black board for the gooseneck
  yardSide: (s) => dq("yardS" + s, 0.5, 0.1, 224, (c, w, h) => (panel(c, w, h, "#17191b"), txt(c, s, w / 2, h * 0.56, h * 0.72, "#e9e7df", w * 0.9, 700))),
  maker: () => dq("maker", 0.44, 0.075, 232, (c, w, h) => (panel(c, w, h, "#1a1c1e", "#9aa0a4"), txt(c, "HALVERN", w / 2, h * 0.56, h * 0.62, "#e4e6e6", w * 0.8))),
  krct: () =>
    dq("krct", 0.5, 0.2, 240, (c, w, h) => {
      panel(c, w, h, PLATE);
      c.fillStyle = "#16365c";
      c.fillRect(0, 0, w, h * 0.68);
      txt(c, "KRCT", w / 2, h * 0.37, h * 0.6, "#f1efe6", w * 0.84);
      txt(c, "KESTREL REACH CONTAINER TERMINAL", w / 2, h * 0.85, h * 0.15, INK, w * 0.92, 700);
    }),
  hazard: () => dq("haz", 0.92, 0.2, 256, (c, w, h) => hazard(c, w, h, "#d9a514", "#161616", h * 0.9)),
  chevron: () => dq("chev", 0.85, 0.09, 256, (c, w, h) => hazard(c, w, h, "#e6e4dc", "#a8161a", h * 1.1)),
  // red and white conspicuity tape, 0.92 m of it
  tape: () =>
    dq("tape", 0.92, 0.05, 128, (c, w, h) => {
      c.fillStyle = "#b0161a";
      c.fillRect(0, 0, w, h);
      c.fillStyle = "#e9e7e0";
      c.fillRect(w * 0.3, 0, w * 0.2, h);
      c.fillRect(w * 0.8, 0, w * 0.2, h);
    }),
  label: (key, lines, bg, ink, w = 0.2, h = 0.09) =>
    dq("lab" + key, w, h, 120, (c, pw, ph) => {
      panel(c, pw, ph, bg, ink);
      lines.forEach((s, i) => txt(c, s, pw / 2, ph * ((i + 0.5) / lines.length) * 0.84 + ph * 0.11, (ph * 0.62) / lines.length + ph * 0.08, ink, pw * 0.84, i ? 700 : 800));
    }),
  speed: () =>
    dq("speed", 0.14, 0.14, 96, (c, w, h) => {
      panel(c, w, h, PLATE);
      c.strokeStyle = "#b0161a";
      c.lineWidth = w * 0.1;
      c.beginPath();
      c.arc(w / 2, h / 2, w * 0.4, 0, 7);
      c.stroke();
      txt(c, "25", w / 2, h * 0.54, h * 0.44);
    }),
  // perforated grip tread of a step
  tread: () =>
    dq("tread", 0.44, 0.24, 128, (c, w, h) => {
      c.fillStyle = "#80868a";
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 11; i++)
        for (let j = 0; j < 6; j++) {
          const x = ((i + 0.5 + (j % 2) * 0.5) * w) / 11.5, y = ((j + 0.5) * h) / 6;
          c.fillStyle = "#b3b8bb";
          c.beginPath(), c.arc(x, y, h * 0.062, 0, 7), c.fill();
          c.fillStyle = "#23262a";
          c.beginPath(), c.arc(x, y, h * 0.036, 0, 7), c.fill();
        }
    }),
  // chequer plate for the deck: raised lugs in a herringbone
  chequer: () =>
    dq("cheq", 0.57, 0.59, 256, (c, w, h) => {
      c.fillStyle = "#7c8286";
      c.fillRect(0, 0, w, h);
      const n = 14, s = w / n;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          c.save();
          c.translate((i + 0.5) * s, ((j + 0.5) * h) / n);
          c.rotate(((i + j) % 2 ? 1 : -1) * 0.785);
          c.fillStyle = "#565b5f";
          c.fillRect(-s * 0.36, -s * 0.06, s * 0.72, s * 0.2);
          c.fillStyle = "#a6acb0";
          c.fillRect(-s * 0.36, -s * 0.12, s * 0.72, s * 0.13);
          c.restore();
        }
    }),
};

// ---- wheels: axle along z, outer face toward +z, centred on the origin ----
/** Radial tyre with rounded shoulders, a bulged sidewall and grooves in the tread. */
function tyre(grooves, wallIn, wallOut, lugs = 0, seg = 24) {
  const h = TW / 2, rb = 0.295, pr = [];
  const wall = (s) => [[rb, s * h * 0.72], [rb + 0.05, s * h * 0.93], [R - 0.11, s * h]];
  if (wallIn) pr.push(...wall(-1));
  pr.push([R - 0.035, -h * 0.93], [R, -h * 0.76]);
  for (let k = 0; k < grooves; k++) {
    const c = (((k + 1) / (grooves + 1)) * 2 - 1) * h * 0.76;
    pr.push([R, c - 0.009], [R - 0.014, c], [R, c + 0.009]);
  }
  pr.push([R, h * 0.76], [R - 0.035, h * 0.93]);
  if (wallOut) pr.push(...wall(1).reverse());
  const out = [lathe(pr, seg).rotateX(HALF)];
  // shoulder blocks, one to a facet: on the outer shoulder (lugs = 1) or both (2)
  for (let k = 0; k < seg * lugs; k++) {
    const g = new THREE.BoxGeometry(0.034, 0.074, 0.04), ix = Array.from(g.index.array), s = k < seg ? 1 : -1;
    g.setIndex([...ix.slice(0, 6), ...ix.slice(12, s > 0 ? 30 : 24), ...(s > 0 ? [] : ix.slice(30))]); // faces buried in the tyre are left out
    out.push(g.translate(R - 0.02, 0, s * h * 0.84).rotateZ(((k + 0.5) / seg) * Math.PI * 2));
  }
  return out;
}
// 22.5 x 8.25 steel disc wheel, ten studs on a 335 mm circle: the rim flange, then the face of the disc inward to the hub
const LIP = [[0.309, 0.085], [0.305, 0.11], [0.283, 0.103]];
/** A hexagonal nut or bolt head on z = 0, axis along z. */
const hex = (r, h) => [new THREE.CylinderGeometry(r * 0.82, r, h, 6, 1, true).rotateX(HALF).translate(0, 0, h / 2), new THREE.CircleGeometry(r * 0.82, 6).rotateZ(Math.PI / 6).translate(0, 0, h)];
const RIMS = {
  // steer axle: the disc bulges outward, oil-bath hub cap
  steer: { pr: [[0.27, 0.055], [0.264, 0.02], [0.205, 0.075], [0.196, 0.092], [0.128, 0.096], [0.108, 0.15], [0.09, 0.168], [0, 0.172]], nutZ: 0.09, hole: [0.2345, 0.0475, 0.75] },
  // outer wheel of a dual on the drive axle: deep dish, the axle shaft flange in the middle
  drive: { pr: [[0.268, 0.03], [0.262, -0.05], [0.205, -0.075], [0.125, -0.082], [0.115, -0.07], [0.11, 0.035], [0.095, 0.05], [0, 0.05]], nutZ: -0.082, hole: [0.2335, -0.0625, -0.41] },
  // outer wheel of a dual on the chassis: deep dish, domed hub cap
  trail: { pr: [[0.268, 0.03], [0.262, -0.05], [0.205, -0.075], [0.125, -0.082], [0.115, -0.07], [0.112, 0.0], [0.08, 0.06], [0.05, 0.076], [0, 0.08]], nutZ: -0.082, hole: [0.2335, -0.0625, -0.41] },
};
function wheel(kind) {
  const out = { rubber: [], rim: [], dark: [] };
  const zAxis = (g) => g.rotateX(HALF);
  const back = () => zAxis(lathe([[0, -0.06], [0.27, -0.06], [0.297, -0.1]], 16)); // brake drum side, seen from under the truck
  if (kind === "inner") {
    out.rubber.push(...tyre(0, true, false, 0, 16));
    out.dark.push(zAxis(lathe([[0, -0.08], [0.297, -0.1]], 16)));
    return out;
  }
  const spec = RIMS[kind];
  out.rubber.push(...tyre(kind === "steer" ? 3 : 2, kind === "steer", true, kind === "steer" ? 2 : 1));
  out.rim.push(zAxis(lathe([...LIP, ...spec.pr], 24)));
  if (kind === "steer") out.dark.push(back());
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2; // wheel nuts
    out.rim.push(hex(0.018, 0.034).map((g) => g.translate(Math.cos(a) * 0.1675, Math.sin(a) * 0.1675, spec.nutZ)));
  }
  if (kind === "drive")
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2; // axle shaft flange bolts
      out.rim.push(hex(0.013, 0.016).map((g) => g.translate(Math.cos(a) * 0.068, Math.sin(a) * 0.068, 0.048)));
    }
  const [hr, hz, tilt] = spec.hole;
  for (let k = 0; k < 5; k++) {
    // hand holes read as dark ovals lying on the cone of the disc
    const g = new THREE.CircleGeometry(1, 10).scale(0.026, 0.05, 1).rotateY(tilt);
    out.dark.push(g.translate(hr + Math.sin(tilt) * 0.004, 0, hz + Math.cos(tilt) * 0.004).rotateZ(((k + 0.5) / 5) * Math.PI * 2));
  }
  return out;
}
/** A hexagonal bolt head on a surface facing dir, at (x, y, z). */
const bolt = (dir, x, y, z, r = 0.016) => hex(r, 0.012).map((g) => at(g, x, y, z, TURN[dir]));
/** Stand a wheel at (x, z); s is the side it is on (its outer face looks that way), turn steers it. */
function putWheel(p, kind, x, z, s, turn = 0) {
  const w = wheel(kind), ry = (s > 0 ? 0 : Math.PI) + turn;
  const mv = (g) => at(g, x, R, z, ry);
  p.add("rubber", w.rubber.map(mv));
  p.add("trk-rim", w.rim.flat().map(mv));
  p.add("dark", w.dark.map(mv));
}
/** A wheel chock wedged under a tyre standing at x: dir +1 ahead of it, -1 behind. */
function chock(p, x, z, dir) {
  const pts = [[0.15, 0], [0.25, 0.045], [0.33, 0.105], [0.4, 0.18], [0.45, 0.18], [0.45, 0]];
  p.add("orange", side(pts.map(([d, y]) => [x + dir * d, y]), 0.2, z));
}
/** Points of a coiled air line hanging between a and b. */
function coil(a, b, sag, turns, rc) {
  const A = V(...a), E = V(...b), T = E.clone().sub(A).normalize();
  const N = V(0, 1, 0).cross(T).normalize(), U = T.clone().cross(N);
  const pts = [], n = turns * 8;
  for (let i = 0; i <= n; i++) {
    const t = i / n, ang = t * turns * Math.PI * 2, k = rc * Math.min(1, t * 8, (1 - t) * 8);
    const c = A.clone().lerp(E, t);
    c.y -= sag * 4 * t * (1 - t);
    c.addScaledVector(N, Math.cos(ang) * k).addScaledVector(U, Math.sin(ang) * k);
    pts.push([c.x, c.y, c.z]);
  }
  return pts;
}

// ---- the tractor: 5.1 m long, 2.5 m wide, cab roof at 3.0 m ----
function unit(p, B, fleet, steer) {
  const zl = -1.14, zr = 0.06, zc = -0.54; // the one-person cab: 1.2 m wide, on the left
  const rake = Math.atan2(0.16, 0.98); // windscreen leans back 0.16 m over its 0.98 m height

  // frame: two channel rails 0.86 m apart, top of frame at 0.98 m
  for (const s of [-1, 1]) p.add("dark", box(4.85, 0.27, 0.08, 2.995, 0.845, s * 0.39));
  for (const cx of [0.62, 2.52, 3.45, 5.28]) p.add("dark", box(0.09, 0.2, 0.7, cx, 0.86, 0));
  p.add("dark", box(1.75, 0.6, 0.6, 4.4, 0.86, 0.02)); // engine and gearbox between the rails
  p.add("dark", rod(V(3.6, 0.62, 0), V(1.5, 0.54, 0), 0.045, 8)); // propeller shaft
  // axles and springs
  p.add("dark", box(0.1, 0.11, 1.84, FA, 0.5, 0)); // front beam axle
  p.add("dark", rod(V(RA, R, -0.98), V(RA, R, 0.98), 0.075, 10)); // drive axle casing
  p.add("dark", alongX(lathe([[0, -0.2], [0.14, -0.17], [0.21, -0.06], [0.21, 0.06], [0.14, 0.17], [0, 0.2]], 12), RA, R, 0)); // differential
  for (const s of [-1, 1]) {
    p.add("dark", box(1.25, 0.1, 0.08, FA, 0.6, s * 0.39), box(1.15, 0.09, 0.09, RA, 0.64, s * 0.5)); // leaf springs
    for (const dx of [-0.58, 0.58]) p.add("dark", box(0.06, 0.1, 0.08, FA + dx, 0.68, s * 0.39), box(0.07, 0.16, 0.14, RA + dx * 0.95, 0.74, s * 0.48)); // spring hangers
    putWheel(p, "steer", FA, s * 1.01, s, steer);
    putWheel(p, "drive", RA, s * 1.1, s);
    putWheel(p, "inner", RA, s * 0.77, s);
    // front mudguard over the steer wheel, on an inner splash panel
    const arc = [];
    for (let i = 0; i <= 16; i++) arc.push([FA + 0.61 * Math.cos(0.26 + i * 0.171), R + 0.61 * Math.sin(0.26 + i * 0.171)]);
    p.add(B, side(ribbon(arc, -0.016), 0.46, s * 0.93));
    p.add("rubber", side(ribbon(arc.map(([ax, ay]) => [FA + (ax - FA) * 1.006, R + (ay - R) * 1.006]), -0.034), 0.02, s * 1.17)); // rubber lip on its edge
    p.add("dark", box(1.25, 0.48, 0.02, FA, 0.96, s * 0.7));
    for (const dx of [-0.4, 0.4]) p.add("dark", box(0.05, 0.05, 0.3, FA + dx, 0.95, s * 0.57));
  }

  // front bumper: heavy plate with a tow pin, hazard stripes either side of it
  p.add("dark", plan([[5.4, -1.2], [5.5, -1.2], [5.56, -1.1], [5.56, 1.1], [5.5, 1.2], [5.4, 1.2]], 0.36, 0.54));
  p.add(B, box(0.06, 0.32, 2.3, 5.29, 1.05, 0)); // apron under the cab and cowl
  p.add("dark", box(0.15, 0.03, 0.16, 5.62, 0.8, 0), box(0.15, 0.03, 0.16, 5.62, 0.64, 0)); // tow jaw
  p.add("trk-chrome", cyl(0.022, 0.022, 0.3, 5.645, 0.58, 0, 8)); // tow pin
  p.add("dark", box(0.03, 0.025, 0.11, 5.645, 0.89, 0));
  for (const s of [-1, 1]) {
    stick(p, D.hazard(), "px", 5.563, 0.72, s * 0.6);
    for (const by of [0.575, 0.865]) for (const bz of [0.24, 1.0]) p.add("dark", bolt("px", 5.558, by, s * bz, 0.02));
    // lamp pod on the bumper end: round headlamp, indicator, flat-bar guard
    p.add("rubber", rbox(0.2, 0.17, 0.44, 0.03, 5.44, 0.983, s * 0.9, 0, 0, 0, 1));
    p.add("trk-chrome", alongX(lathe([[0.085, 0], [0.085, 0.012], [0.07, 0.016]], 14), 5.536, 0.983, s * 0.81));
    p.add("trk-lens", alongX(lathe([[0.072, 0.008], [0.05, 0.022], [0, 0.028]], 14), 5.536, 0.983, s * 0.81));
    p.add("amber", box(0.02, 0.09, 0.12, 5.538, 0.983, s * 1.02));
    for (const gy of [0.935, 1.03]) p.add("dark", box(0.014, 0.022, 0.46, 5.6, gy, s * 0.9));
    for (const gz of [0.675, 1.125]) p.add("dark", box(0.075, 0.117, 0.014, 5.57, 0.9825, s * gz));
  }

  // cab: tub below the belt line, pillars, roof with a visor
  p.add(B, side([[3.55, 1.2], [5.28, 1.2], [5.35, 1.3], [5.35, 1.86], [3.55, 1.86]], 1.2, zc));
  for (const s of [-1, 1]) {
    const zo = s < 0 ? zl : zr; // outer face of this side wall
    p.add(B, side([[5.35, 1.86], [5.19, 2.84], [5.1, 2.84], [5.26, 1.86]], 0.07, zo - s * 0.035)); // A-pillar
    p.add(B, box(0.08, 0.98, 0.07, 3.59, 2.35, zo - s * 0.035)); // rear corner post
    p.add(B, box(0.07, 0.98, 0.06, 4.26, 2.35, zo - s * 0.03)); // B-post
    pane(p, [[3.63, 1.86], [4.225, 1.86], [4.225, 2.84], [3.63, 2.84]], zo, s);
    p.add("rubber", box(0.022, 0.94, 0.012, 3.93, 2.35, zo - s * 0.008)); // meeting bar of the sliding window
    pane(p, [[4.295, 1.86], [5.26, 1.86], [5.1, 2.84], [4.295, 2.84]], zo, s);
  }
  p.add(B, side([[3.5, 2.84], [5.21, 2.84], [5.27, 2.86], [5.27, 2.985], [5.25, 3.0], [3.53, 3.0], [3.5, 2.97]], 1.26, zc)); // roof
  // windscreen, raked, in its seal
  const nx = Math.cos(rake), ny = Math.sin(rake);
  p.add("rubber", box(0.012, 1.013, 1.08, 5.27 - nx * 0.018, 2.35 - ny * 0.018, zc, 0, 0, rake));
  p.add("glass", box(0.012, 0.948, 1.015, 5.27 - nx * 0.013, 2.35 - ny * 0.013, zc, 0, 0, rake));
  p.add("decal", at(D.label("insp", ["TESTED", "11 - 26"], "#2f7d4f", "#f0efe8", 0.1, 0.07), 5.346 - 0.1633 * 0.24, 2.1, zc - 0.4, HALF, -rake));
  // wiper parked along the foot of the screen
  p.add("rubber", box(0.05, 0.05, 0.08, 5.365, 1.875, zc + 0.3));
  p.add("dark", beam(V(5.372, 1.895, zc + 0.3), V(5.35, 1.945, zc - 0.12), 0.014, 0.02));
  p.add("rubber", box(0.014, 0.03, 0.6, 5.343, 1.93, zc - 0.1));
  // front panel: maker's badge, grab bar, fresh-air intake
  stick(p, D.maker(), "px", 5.353, 1.74, zc);
  p.add("trk-chrome", tube([[5.34, 1.57, zc - 0.27], [5.395, 1.57, zc - 0.24], [5.395, 1.57, zc + 0.24], [5.34, 1.57, zc + 0.27]], 0.012, 6, 10));
  p.add("rubber", box(0.012, 0.1, 0.36, 5.352, 1.42, zc));
  for (const dy of [-0.025, 0.025]) p.add(B, box(0.014, 0.018, 0.34, 5.36, 1.42 + dy, zc));
  stick(p, D.fleet(fleet, 0.656), "px", 5.273, 2.9225, zc); // fleet number on the roof edge

  // left side: hinged door with its steps, handle and grab rail
  p.add(B, box(0.57, 0.6, 0.02, 3.925, 1.545, zl)); // door skin, 10 mm proud
  p.add("rubber", box(0.594, 0.624, 0.012, 3.925, 1.545, zl)); // the seal shows as a dark line round it
  p.add("rubber", box(0.17, 0.06, 0.012, 3.75, 1.78, zl - 0.012));
  p.add("trk-chrome", box(0.13, 0.024, 0.022, 3.75, 1.78, zl - 0.028));
  for (const hy of [1.35, 1.75, 2.6]) p.add("dark", cyl(0.014, 0.014, 0.09, 4.218, hy, zl - 0.012, 6)); // hinges
  stick(p, D.fleet(fleet), "nz", 3.925, 1.5, zl - 0.0135);
  stick(p, D.krct(), "nz", 4.8, 1.58, zl - 0.003);
  p.add("yellow", rod(V(3.59, 1.5, zl - 0.055), V(3.59, 2.42, zl - 0.055), 0.014, 6)); // grab rail
  for (const gy of [1.52, 2.4]) p.add("yellow", rod(V(3.59, gy, zl + 0.01), V(3.59, gy, zl - 0.055), 0.012, 6));
  p.add("yellow", rod(V(4.26, 1.98, zl - 0.055), V(4.26, 2.6, zl - 0.055), 0.014, 6));
  for (const gy of [2.0, 2.58]) p.add("yellow", rod(V(4.26, gy, zl + 0.01), V(4.26, gy, zl - 0.055), 0.012, 6));
  for (const sx of [3.41, 3.89]) p.add("dark", box(0.02, sx < 3.5 ? 0.72 : 0.82, 0.26, sx, sx < 3.5 ? 0.74 : 0.79, -1.12)); // step hangers
  for (const sy of [0.42, 0.8]) {
    p.add("trk-galv", box(0.46, 0.035, 0.26, 3.65, sy, -1.12));
    p.add("yellow", box(0.48, 0.04, 0.02, 3.65, sy, -1.26));
    p.add("decal", at(D.tread(), 3.65, sy + 0.0205, -1.12, 0, -HALF));
  }
  // left mirror on a hoop that follows the pillar
  const zm = zl - 0.08;
  p.add("dark", rod(V(5.17, 2.66, zl + 0.01), V(5.17, 2.66, zm), 0.011, 6), rod(V(5.17, 2.66, zm), V(5.28, 2.0, zm), 0.011, 6), rod(V(5.28, 2.0, zm), V(5.28, 2.0, zl + 0.01), 0.011, 6));
  p.add("rubber", rbox(0.045, 0.36, 0.15, 0.018, 5.215, 2.33, zm, 0, 0, rake, 1));
  p.add("trk-chrome", box(0.012, 0.32, 0.115, 5.215 - nx * 0.021, 2.33 - ny * 0.021, zm, 0, 0, rake));

  // rear wall: sliding door on the left, fixed pane on the right, extinguisher below it
  p.add(B, box(0.07, 0.98, 0.07, 3.585, 2.35, -0.47)); // centre post
  paneX(p, 1.86, 2.84, -0.435, -0.01, 3.55, -1);
  p.add("rubber", box(0.012, 1.0, 0.58, 3.568, 2.35, -0.7875));
  p.add(B, box(0.035, 0.64, 0.62, 3.5275, 1.54, -0.79)); // door leaf: lower panel, stiles and top rail
  for (const dz of [-1.07, -0.51]) p.add(B, box(0.035, 0.96, 0.06, 3.5275, 2.34, dz));
  p.add(B, box(0.035, 0.06, 0.62, 3.5275, 2.79, -0.79));
  paneX(p, 1.86, 2.76, -1.04, -0.54, 3.51, -1);
  p.add("dark", box(0.055, 0.05, 1.18, 3.5225, 2.845, -0.54), box(0.05, 0.03, 1.18, 3.525, 1.215, -0.54)); // door tracks
  p.add("trk-chrome", tube([[3.51, 1.95, -0.56], [3.475, 1.98, -0.56], [3.475, 2.3, -0.56], [3.51, 2.33, -0.56]], 0.012, 6, 10));
  stick(p, D.fleet(fleet), "nx", 3.507, 1.56, -0.79);
  p.add("trk-lens-red", cyl(0.06, 0.06, 0.36, 3.48, 1.3, -0.2, 10));
  p.add("dark", cyl(0.025, 0.02, 0.07, 3.48, 1.66, -0.2, 8), box(0.135, 0.03, 0.135, 3.482, 1.5, -0.2), box(0.03, 0.44, 0.08, 3.54, 1.5, -0.2));

  // roof: beacon (off), air conditioner, GPS puck, work lamps
  p.add("dark", cyl(0.065, 0.065, 0.03, 4.95, 3.0, zc - 0.33, 12));
  p.add("amber", at(lathe([[0.055, 0], [0.055, 0.07], [0.045, 0.1], [0.02, 0.116], [0, 0.118]], 12), 4.95, 3.03, zc - 0.33));
  p.add("white", rbox(0.72, 0.14, 0.66, 0.045, 3.98, 3.065, zc, 0, 0, 0, 1));
  p.add("rubber", box(0.012, 0.07, 0.5, 3.618, 3.07, zc));
  p.add("white", at(lathe([[0.065, 0], [0.065, 0.03], [0.04, 0.05], [0, 0.055]], 12), 4.62, 3.0, zr - 0.25));
  for (const lz of [zl + 0.2, zr - 0.2]) {
    p.add("dark", box(0.04, 0.03, 0.06, 5.2, 3.01, lz));
    p.add("rubber", box(0.07, 0.09, 0.16, 5.2, 3.065, lz));
    p.add("trk-lens", box(0.012, 0.07, 0.14, 5.236, 3.065, lz));
  }
  p.add("dark", box(0.04, 0.03, 0.06, 3.56, 3.01, -0.25));
  p.add("rubber", box(0.07, 0.09, 0.16, 3.56, 3.065, -0.25));
  p.add("trk-lens", box(0.012, 0.07, 0.14, 3.524, 3.065, -0.25));
  p.add("trk-chrome", alongX(lathe([[0.016, 0], [0.02, 0.2], [0.032, 0.3], [0.06, 0.36], [0.05, 0.36], [0, 0.3]], 10), 4.75, 3.05, zr - 0.5)); // air horn
  p.add("dark", box(0.05, 0.06, 0.04, 4.82, 3.025, zr - 0.5), box(0.04, 0.05, 0.04, 4.76, 3.04, zr - 0.5));
  p.add("rubber", cyl(0.011, 0.008, 0.3, 3.62, 3.0, zl + 0.1, 6)); // radio aerial
  for (const cx of [3.75, 5.1]) p.add("dark", box(0.12, 0.24, 0.1, cx, 1.09, -0.39)); // cab mounts

  // engine cowl on the right: pressed cover with a radiator grille, side door, louvres
  p.add(B, rbox(1.78, 0.7, 1.15, 0.06, 4.49, 1.49, 0.625, 0, 0, 0, 2));
  p.add("rubber", box(0.012, 0.46, 0.74, 5.38, 1.47, 0.63));
  for (let k = 0; k < 7; k++) p.add("dark", box(0.02, 0.022, 0.7, 5.392, 1.29 + k * 0.06, 0.63));
  for (const gy of [1.225, 1.715]) p.add("dark", box(0.034, 0.035, 0.8, 5.392, gy, 0.63));
  for (const gz of [0.245, 1.015]) p.add("dark", box(0.034, 0.525, 0.035, 5.392, 1.47, gz));
  p.add(B, box(1.1, 0.52, 0.016, 4.15, 1.5, 1.2)); // side door, 8 mm proud
  for (let k = 0; k < 5; k++) p.add("dark", box(0.34, 0.02, 0.012, 3.85, 1.36 + k * 0.06, 1.212));
  for (const lx of [3.75, 4.55]) p.add("rubber", box(0.035, 0.07, 0.02, lx, 1.27, 1.214));
  for (const lx of [3.8, 4.5]) p.add("dark", box(0.08, 0.025, 0.02, lx, 1.765, 1.21));
  stick(p, D.maker(), "pz", 4.42, 1.62, 1.2115);
  stick(p, D.krct(0.9), "pz", 5.02, 1.5, 1.203);
  p.add(B, box(0.9, 0.012, 0.7, 4.4, 1.84, 0.63)); // top hatch
  // right mirror on a post with a stay, standing on the cowl
  p.add("dark", rod(V(5.05, 1.82, 1.16), V(5.05, 2.5, 1.16), 0.014, 6), rod(V(4.72, 1.82, 1.16), V(5.05, 2.42, 1.16), 0.011, 6));
  p.add("rubber", rbox(0.045, 0.36, 0.16, 0.018, 5.025, 2.3, 1.16, 0, 0, 0, 1));
  p.add("trk-chrome", box(0.012, 0.32, 0.125, 5.004, 2.3, 1.16));

  // rear deck behind the cab: chequer plate on two bearers, yellow nosing, handrail
  p.add("trk-galv", box(1.18, 0.04, 2.4, 3.01, 1.11, 0));
  for (const cx of [2.52, 3.3]) p.add("dark", box(0.08, 0.11, 2.36, cx, 1.035, 0));
  p.add("yellow", box(0.04, 0.05, 2.44, 2.42, 1.108, 0));
  for (const s of [-1, 1]) p.add("yellow", box(1.14, 0.05, 0.04, 3.0, 1.108, s * 1.2));
  for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) p.add("decal", at(D.chequer(), 2.725 + i * 0.57, 1.133, -0.885 + j * 0.59, 0, -HALF));
  p.add("yellow", tube([[2.5, 1.13, -1.17], [2.5, 2.02, -1.17], [2.52, 2.1, -1.17], [2.6, 2.13, -1.17], [3.58, 2.13, -1.17]], 0.02, 8, 16));
  p.add("yellow", rod(V(2.5, 1.63, -1.17), V(3.58, 1.63, -1.17), 0.018, 8));
  for (const hy of [1.63, 2.13]) p.add("yellow", rod(V(3.58, hy, -1.185), V(3.58, hy, zl + 0.02), 0.016, 6));
  p.add("dark", box(0.1, 0.015, 0.1, 2.5, 1.138, -1.17));

  // tanks under the deck. Left: aluminium fuel tank in two straps, two air reservoirs
  p.add("trk-galv", alongX(lathe([[0, 0], [0.2, 0.012], [0.25, 0.04], [0.26, 0.07], [0.26, 0.55], [0.25, 0.58], [0.2, 0.608], [0, 0.62]], 16), 2.78, 0.68, -0.95));
  for (const sx of [2.9, 3.24]) {
    p.add("dark", alongX(band(0.266, 0.04, 16), sx, 0.68, -0.95));
    p.add("dark", box(0.06, 0.3, 0.3, sx + 0.02, 0.76, -0.57));
  }
  p.add("trk-chrome", rod(V(3.3, 0.855, -1.125), V(3.3, 0.9, -1.17), 0.045, 10));
  stick(p, D.label("diesel", ["DIESEL"], "#d9a514", INK, 0.2, 0.07), "nz", 3.07, 0.68, -1.213);
  for (const ty of [0.55, 0.82]) {
    p.add("dark", alongX(vessel(0.115, 0.62), 2.09, ty, -1.0));
    for (const sx of [2.22, 2.54]) p.add("trk-galv", alongX(band(0.119, 0.03), sx, ty, -1.0));
  }
  for (const sx of [2.235, 2.555]) p.add("dark", box(0.05, 0.6, 0.04, sx, 0.69, -0.87), box(0.05, 0.06, 0.44, sx, 0.8, -0.65));
  // right: battery box with a lid, hydraulic tank with a sight glass
  p.add("dark", rbox(0.48, 0.4, 0.5, 0.02, 2.68, 0.7, 0.97, 0, 0, 0, 1), box(0.2, 0.08, 0.3, 2.68, 0.75, 0.58));
  p.add("rubber", box(0.5, 0.03, 0.52, 2.68, 0.905, 0.97));
  for (const lx of [2.55, 2.81]) p.add("trk-chrome", box(0.03, 0.07, 0.014, lx, 0.87, 1.228));
  stick(p, D.label("batt", ["24 V", "ISOLATE BEFORE WORK"], "#d9a514", INK, 0.22, 0.1), "pz", 2.68, 0.7, 1.223);
  p.add(B, rbox(0.52, 0.58, 0.52, 0.03, 3.26, 0.71, 0.96, 0, 0, 0, 1));
  p.add("dark", box(0.2, 0.1, 0.3, 3.26, 0.75, 0.56), cyl(0.05, 0.05, 0.06, 3.1, 0.99, 1.1, 10));
  p.add("dark", box(0.05, 0.26, 0.012, 3.42, 0.72, 1.222));
  p.add("trk-lens", box(0.024, 0.22, 0.012, 3.42, 0.72, 1.226));
  stick(p, D.label("hyd", ["HYD OIL", "ISO VG 46"], PLATE, "#16365c", 0.2, 0.1), "pz", 3.2, 0.74, 1.223);

  // exhaust: vertical silencer and stack behind the cowl, heat shield, rain flap shut
  p.add("dark", tube([[3.66, 1.24, 0.3], [3.52, 1.22, 0.3], [3.43, 1.25, 0.3], [3.42, 1.33, 0.3]], 0.05, 8, 8));
  p.add("dark", at(lathe([[0.05, 0], [0.105, 0.05], [0.105, 0.78], [0.055, 0.84], [0.055, 1.78], [0.04, 1.78]], 14), 3.42, 1.3, 0.3));
  p.add("trk-galv", at(twoSided(new THREE.CylinderGeometry(0.128, 0.128, 0.68, 10, 1, true, 2.97, 3.49)), 3.42, 1.7, 0.3));
  for (const by of [1.4, 1.98]) p.add("dark", at(band(0.137, 0.03), 3.42, by, 0.3)); // clamps
  for (let k = 0; k < 10; k++) for (const sy of [1.56, 1.8]) p.add("dark", at(box(0.022, 0.15, 0.01, 0, 0, 0.127), 3.42, sy, 0.3, 2.97 + (k + 0.5) * 0.349)); // cooling slots
  p.add("dark", cyl(0.064, 0.064, 0.012, 3.42, 3.08, 0.3, 12), box(0.05, 0.02, 0.03, 3.5, 3.075, 0.3));
  p.add("dark", at(band(0.06, 0.04, 14), 3.42, 2.53, 0.3), beam(V(3.44, 2.55, 0.25), V(3.57, 2.55, 0.04), 0.02, 0.03));
  // air cleaner with a pre-cleaner on a snorkel, hose into the cowl
  p.add("dark", at(lathe([[0, 0], [0.12, 0], [0.13, 0.02], [0.13, 0.46], [0.12, 0.5], [0.05, 0.52], [0.05, 0.8], [0.11, 0.81], [0.12, 0.86], [0.09, 0.93], [0, 0.95]], 14), 3.44, 1.13, 0.66));
  p.add("trk-galv", at(band(0.134, 0.04, 14), 3.44, 1.5, 0.66));
  p.add("rubber", rod(V(3.5, 1.3, 0.66), V(3.64, 1.3, 0.66), 0.05, 8));
  p.add("dark", box(0.1, 0.04, 0.06, 3.58, 1.52, 0.66));
  // air and electric couplings on the back of the cowl, coiled lines to the chassis
  p.add("dark", box(0.02, 0.16, 0.34, 3.59, 1.64, 1.0));
  [0.89, 1.0, 1.11].forEach((cz, i) => {
    const ez = 0.64 + i * 0.12;
    p.add("trk-chrome", rod(V(3.58, 1.64, cz), V(3.52, 1.64, cz), 0.022, 8));
    if (i === 1) {
      p.add("rubber", tube([[3.53, 1.64, cz], [3.3, 1.5, cz - 0.05], [2.9, 1.3, ez + 0.1], [2.5, 1.22, ez], [2.27, 1.2, ez]], 0.012, 6, 12));
      return;
    }
    const pts = [[3.53, 1.64, cz], [3.44, 1.63, cz], ...coil([3.36, 1.6, cz], [2.42, 1.27, ez], 0.1, 8, 0.042), [2.36, 1.22, ez], [2.27, 1.2, ez]];
    p.add(i ? "blue" : "trk-lens-red", tube(pts, 0.012, 6, pts.length));
  });

  // lifting fifth wheel: boom pivoted behind the cab, two rams, the plate with its throat to the rear
  for (const s of [-1, 1]) {
    p.add("dark", side([[2.6, 0.82], [2.6, 0.98], [1.75, 1.14], [0.98, 1.14], [0.98, 1.04], [1.7, 1.0], [2.4, 0.82]], 0.05, s * 0.24));
    p.add("dark", rod(V(2.32, 0.67, s * 0.14), V(1.82, 0.9, s * 0.14), 0.045, 10)); // ram barrel
    p.add("trk-chrome", rod(V(1.82, 0.9, s * 0.14), V(1.62, 1.01, s * 0.14), 0.022, 8)); // ram rod
    p.add("dark", box(0.2, 0.07, 0.08, 1.4, 1.155, s * 0.38));
  }
  p.add("dark", rod(V(2.52, 0.9, -0.36), V(2.52, 0.9, 0.36), 0.045, 8), box(0.1, 0.12, 0.7, 2.34, 0.69, 0));
  p.add("dark", box(0.14, 0.14, 0.4, 1.62, 1.04, 0), box(0.8, 0.03, 0.86, 1.4, 1.145, 0));
  p.add("dark", plan([[1.9, -0.15], [1.9, 0.15], [1.86, 0.3], [1.7, 0.45], [1.2, 0.45], [0.97, 0.4], [0.92, 0.14], [1.36, 0.04], [1.36, -0.04], [0.92, -0.14], [0.97, -0.4], [1.2, -0.45], [1.7, -0.45], [1.86, -0.3]], 0.05, 1.174));
  p.add("dark", rod(V(1.55, 1.195, 0.44), V(1.62, 1.195, 0.6), 0.012, 6), box(0.03, 0.03, 0.08, 1.63, 1.195, 0.62)); // release handle

  // rear mudguards over the duals, flaps, tail lamps on the end of the frame
  for (const s of [-1, 1]) {
    const fen = [[0.74, 0.84], [0.9, 1.115], [1.9, 1.115], [2.05, 0.88]];
    p.add(B, side(ribbon(fen, 0.016), 0.62, s * 0.93), side(ribbon(fen, 0.05), 0.02, s * 1.23)); // with a turned-down lip
    stick(p, D.maker(), "nx", 0.7235, 0.6, s * 0.93);
    for (const tx of [0.98, 1.82]) p.add("dark", box(0.04, 0.04, 0.8, tx, 1.078, s * 0.83));
    p.add("rubber", box(0.016, 0.6, 0.58, 0.735, 0.54, s * 0.93));
    p.add("dark", box(0.03, 0.04, 0.6, 0.735, 0.85, s * 0.93));
    p.add("rubber", box(0.05, 0.1, 0.24, 0.565, 0.86, s * 0.3));
    p.add("trk-lens-red", box(0.012, 0.07, 0.1, 0.536, 0.86, s * 0.25));
    p.add("amber", box(0.012, 0.07, 0.08, 0.536, 0.86, s * 0.35));
    stick(p, D.label("bar", ["8.5 bar"], PLATE, INK, 0.13, 0.045), s > 0 ? "pz" : "nz", 1.4, 1.089, s * 1.243);
  }
  // chocks fore and aft of the left drive wheel
  chock(p, RA, -1.1, 1);
  chock(p, RA, -1.1, -1);
}

// ---- the chassis: 40 ft gooseneck skeletal, 12.2 m, tandem bogie ----
function chassis(p, fleet) {
  const OX = "trk-oxide";
  const yard = "KRCT 3-" + (111 + (parseInt(fleet.replace(/\D/g, ""), 10) || 7));
  for (const s of [-1, 1]) {
    // gooseneck rail (0.14 m deep, fits the tunnel of the box) and its drop into the main rail
    p.add(OX, side([[2.2, 1.24], [2.2, 1.38], [-1.1, 1.38], [-1.45, 1.24], [-1.5, 1.24], [-1.5, 0.84], [-1.4, 0.84], [-0.95, 1.24]], 0.14, s * 0.44));
    // main rail: I-beam 0.40 m deep
    p.add(OX, box(8.465, 0.02, 0.14, -5.7325, 1.23, s * 0.47), box(8.465, 0.36, 0.02, -5.7325, 1.04, s * 0.47), box(8.465, 0.02, 0.14, -5.7325, 0.85, s * 0.47));
    for (const tx of [1.6, -0.2]) stick(p, D.tape(), s > 0 ? "pz" : "nz", tx, 1.345, s * 0.513);
    for (const tx of [-2.6, -5.0, -6.25]) stick(p, D.tape(), s > 0 ? "pz" : "nz", tx, 1.04, s * 0.483);
    stick(p, D.yardSide(yard), s > 0 ? "pz" : "nz", 0.7, 1.31, s * 0.513);
    for (const mx of [-3.3, -5.65]) p.add("amber", box(0.09, 0.045, 0.014, mx, 1.04, s * 0.485)); // side marker lamps
    stick(p, D.label("data", ["40FT / 2 x 20FT", "GROSS 36 000 KG", "TARE 3 650 KG"], PLATE, INK, 0.26, 0.15), s > 0 ? "pz" : "nz", -1.25, 1.1, s * 0.513);
  }
  p.add(OX, box(1.5, 0.014, 0.76, 1.45, 1.235, 0)); // upper coupler plate over the fifth wheel
  for (const cx of [1.2, 0.2, -0.8]) p.add(OX, box(0.1, 0.1, 0.76, cx, 1.31, 0));
  for (const cx of [-2.7, -5.2, -6.45, -7.3, -8.5]) p.add(OX, box(0.07, 0.26, 0.92, cx, 1.04, 0));
  // bolsters at the 40 ft ends and the two 20 ft positions in the middle, a twist lock on every end
  p.add(OX, box(0.2, 0.12, 2.3, 2.1, 1.2, 0), box(0.46, 0.14, 2.3, -3.8925, 1.19, 0), box(0.16, 0.16, 2.3, -9.885, 1.18, 0));
  for (const s of [-1, 1]) {
    const gus = [[0.54, 1.12], [0.98, 1.12], [0.54, 0.9]].map(([z, y]) => [s * z, y]);
    for (const gx of [-3.75, -4.035, -9.885]) p.add(OX, cross(gus, 0.016, gx));
    for (const [lx, dir] of [[2.1, -1], [-3.753, 1], [-4.032, -1], [-9.885, 1]]) {
      const lz = s * 1.13;
      p.add(OX, box(0.2, 0.18, 0.2, lx, 1.174, lz)); // lock housing, its top is the bearing pad
      p.add("dark", box(0.13, 0.02, 0.08, lx, 1.272, lz)); // collar
      p.add("dark", at(cyl(0.0735, 0.03, 0.085, 0, 0, 0, 4).rotateY(HALF / 2).scale(1, 1, 0.54), lx, 1.28, lz)); // tapered head, unlocked
      p.add("dark", rod(V(lx + dir * 0.06, 1.13, lz + s * 0.08), V(lx + dir * 0.22, 1.1, lz + s * 0.1), 0.012, 6), box(0.04, 0.04, 0.04, lx + dir * 0.23, 1.1, lz + s * 0.1));
    }
    // landing leg, wound up and pinned
    const lz = s * 0.63;
    p.add(OX, box(0.3, 0.36, 0.05, -1.9, 1.05, s * 0.555), box(0.11, 0.66, 0.11, -1.9, 0.91, lz));
    p.add("trk-galv", box(0.085, 0.26, 0.085, -1.9, 0.47, lz));
    for (const bx of [-2.01, -1.79]) for (const by of [0.95, 1.15]) p.add("dark", bolt(s > 0 ? "pz" : "nz", bx, by, s * 0.578));
    p.add(OX, box(0.26, 0.025, 0.22, -1.9, 0.33, lz), box(0.06, 0.06, 0.12, -1.9, 0.365, lz));
    p.add(OX, beam(V(-1.9, 0.62, lz), V(-2.75, 0.86, s * 0.5), 0.05, 0.05));
    p.add("trk-chrome", rod(V(-1.9, 0.74, lz - 0.09), V(-1.9, 0.74, lz + 0.09), 0.012, 6));
  }
  p.add("dark", rod(V(-1.9, 1.0, -0.63), V(-1.9, 1.0, 0.63), 0.018, 6)); // cross shaft of the landing gear
  p.add(OX, beam(V(-1.9, 0.64, -0.6), V(-1.9, 1.12, 0.5), 0.04, 0.04), beam(V(-1.9, 0.64, 0.6), V(-1.9, 1.12, -0.5), 0.04, 0.04));
  // gearbox and crank handle, folded down, on the driver's side
  p.add("dark", box(0.13, 0.16, 0.09, -1.9, 1.02, -0.73));
  p.add("dark", rod(V(-1.9, 1.02, -0.77), V(-1.9, 1.02, -0.83), 0.014, 6), rod(V(-1.9, 1.03, -0.83), V(-1.9, 0.74, -0.83), 0.014, 6), rod(V(-1.9, 0.74, -0.83), V(-1.9, 0.74, -0.95), 0.017, 6));
  // air pipe and cable clipped under the top flange of the right rail, up the neck to the sockets
  for (const dy of [0, 0.035]) p.add("dark", rod(V(-9.3, 1.17 + dy, 0.495), V(-1.52, 1.17 + dy, 0.495), 0.012, 6));
  for (const cx of [-2.2, -4.6, -6.0, -8.9]) p.add(OX, box(0.04, 0.09, 0.03, cx, 1.185, 0.495));
  // air and electric sockets on the front bolster
  p.add("dark", box(0.02, 0.11, 0.4, 2.21, 1.2, 0.76));
  for (const gz of [0.64, 0.76, 0.88]) p.add("trk-chrome", rod(V(2.22, 1.2, gz), V(2.28, 1.2, gz), 0.024, 8));

  // tandem bogie: two axles on leaf springs with an equaliser between them
  for (const ax of [-7.85, -9.15]) {
    p.add("dark", rod(V(ax, R, -0.98), V(ax, R, 0.98), 0.065, 10));
    for (const s of [-1, 1]) {
      p.add("dark", side(ribbon([[ax - 0.47, 0.8], [ax - 0.24, 0.725], [ax, 0.7], [ax + 0.24, 0.725], [ax + 0.47, 0.8]], 0.05), 0.08, s * 0.47));
      p.add("dark", box(0.14, 0.2, 0.11, ax, 0.62, s * 0.47)); // spring seat and U-bolts
      p.add("dark", cylX(0.085, 0.085, 0.17, ax - 0.2, 0.6, s * 0.28, 10), box(0.1, 0.05, 0.06, ax - 0.1, 0.57, s * 0.28)); // brake chamber
      p.add("dark", rod(V(ax + (ax > -8 ? 0.45 : 0.6), 0.72, s * 0.47), V(ax + 0.02, 0.56, s * 0.47), 0.02, 6)); // radius rod
      putWheel(p, "trail", ax, s * 1.1, s);
      putWheel(p, "inner", ax, s * 0.77, s);
    }
  }
  for (const s of [-1, 1]) {
    for (const hx of [-7.38, -9.62]) p.add(OX, box(0.1, 0.16, 0.1, hx, 0.78, s * 0.47)); // spring hangers
    p.add(OX, side([[-8.63, 0.86], [-8.37, 0.86], [-8.43, 0.64], [-8.57, 0.64]], 0.1, s * 0.47));
    p.add("dark", box(0.44, 0.05, 0.07, -8.5, 0.77, s * 0.47)); // equaliser
    // mudguard over both wheels, on three stays, with a flap
    const fen = [[-9.8, 0.8], [-9.62, 1.1], [-7.38, 1.1], [-7.2, 0.8]];
    p.add(OX, side(ribbon(fen, 0.016), 0.6, s * 0.94), side(ribbon(fen, 0.05), 0.02, s * 1.23));
    stick(p, D.label("flap", ["KRCT"], "#111213", "#d8d6cf", 0.36, 0.12), "nx", -9.8215, 0.6, s * 0.94);
    // storm lashing: ratchet strap from the rail to a ground anchor
    const a = V(-5.2, 0.05, s * 1.06), b = V(-5.2, 0.855, s * 0.53);
    p.add("dark", box(0.3, 0.02, 0.3, -5.2, 0.01, s * 1.06), box(0.08, 0.07, 0.09, -5.2, 0.05, s * 1.06));
    p.add("orange", beam(a, b, 0.05, 0.012));
    p.add("trk-chrome", beam(a.clone().lerp(b, 0.26), a.clone().lerp(b, 0.42), 0.085, 0.045));
    for (const tx of [-9.55, -8.5, -7.45]) p.add("dark", box(0.04, 0.04, 0.75, tx, 1.064, s * 0.845));
    p.add("rubber", box(0.016, 0.6, 0.58, -9.81, 0.5, s * 0.94));
    // rear lamp cluster: indicator, stop/tail, reversing, behind a guard bar
    p.add("rubber", box(0.05, 0.13, 0.36, -9.985, 1.18, s * 0.8));
    p.add("amber", box(0.014, 0.1, 0.1, -10.012, 1.18, s * 0.92));
    p.add("trk-lens-red", box(0.014, 0.1, 0.1, -10.012, 1.18, s * 0.8));
    p.add("trk-lens", box(0.014, 0.1, 0.1, -10.012, 1.18, s * 0.68));
    p.add("dark", box(0.014, 0.02, 0.42, -10.05, 1.18, s * 0.8));
    for (const gz of [0.6, 1.0]) p.add("dark", box(0.09, 0.02, 0.014, -10.01, 1.18, s * gz));
    // drop arm and brace of the underrun bar
    p.add(OX, box(0.1, 0.42, 0.1, -9.99, 0.66, s * 0.47), beam(V(-9.98, 0.5, s * 0.47), V(-9.5, 0.84, s * 0.47), 0.05, 0.06));
    stick(p, D.chevron(), "nx", -10.073, 0.52, s * 0.725);
    chock(p, -7.85, 1.1, s);
  }
  p.add("trk-galv", alongZ(vessel(0.12, 0.7), -6.45, 0.66, -0.35)); // brake air reservoir
  for (const s of [-1, 1]) p.add(OX, box(0.04, 0.2, 0.04, -6.45, 0.83, s * 0.22));
  p.add(OX, box(0.1, 0.1, 2.4, -10.02, 0.52, 0)); // underrun bar
  // yard plate on a bracket, fleet number and speed disc on the rear bolster
  p.add(OX, box(0.015, 0.17, 0.52, -10.062, 0.65, 0));
  stick(p, D.yard(yard), "nx", -10.0725, 0.655, 0);
  p.add("rubber", box(0.03, 0.025, 0.14, -10.07, 0.745, 0));
  stick(p, D.fleet(fleet, 0.8), "nx", -9.968, 1.18, 0);
  stick(p, D.speed(), "nx", -9.968, 1.18, 0.38);
}

/** A HALVERN terminal tractor coupled to an empty 40 ft skeletal chassis, parked for the storm.
 *  Placed at (x, z), turned ry (THREE makeRotationY). Returns its collision boxes. */
export function buildTractor(P, x, z, ry, { paint = "blue", fleet = "T-07", steer = 0 } = {}) {
  const B = paint === "yellow" ? "yellow" : "blue";
  P.group(x, z, ry, (p) => {
    unit(p, B, fleet, steer);
    chassis(p, fleet);
  });
  return [solidLocal(x, z, ry, 0.56, 5.66, -1.25, 1.25), solidLocal(x, z, ry, -10.08, 2.22, -1.23, 1.23)];
}

/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// A rubber-tyred gantry crane (RTG) by the invented maker ODEMARK: six boxes
// wide, one over five high, on eight 18.00-25 tyres. It stands over a yard
// block shut down for the typhoon: trolley parked, spreader hoisted and locked
// up, wheels chocked, storm pins down and the corners tied to anchor plates.
// The gantry travels along x and spans along z. Everything is built in code.
import * as THREE from "three";
import { box, rbox, cyl, rod, beam, tube, lathe, extrude, at, twoSided, decal, hazard, solid } from "./kit.js";
import { BLOCKS } from "./yard.js";

export const MATERIALS = {
  "rtg-rim": { color: 0xc9c7bd, rough: 0.5, metal: 0.2 }, // wheel rims in white enamel
  "rtg-galv": { color: 0x8f9598, rough: 0.5, metal: 0.65 }, // galvanised handrail, ladders, grating, cable tray; bright pins and rods
};
const GALV = "rtg-galv", RIM = "rtg-rim";
const PI = Math.PI, Q = PI / 2;

// ---- principal dimensions, metres ----
const WB = 3.3; // half the wheelbase: 6.6 m between the bogie pivots
const R = 0.8075, AX = 0.78; // 18.00-25 tyre, 1615 mm across and 500 mm wide; axle height with 27 mm of squat
const XT = 0.98; // the two tyres of a bogie sit 0.98 m either side of its pivot
const S0 = 2.85, S1 = 3.95; // sill beam, underside and top: a 0.9 x 1.1 m box
const DECK = 3.98; // platform level on the sill beams
const HG = 19.5, GD = 1.8; // girder underside (clears five high-cubes) and girder depth
const WALK = DECK + 16.5; // girder walkway, 0.8 m under the trolley rail
const ZC = 6.4; // the trolley is parked 6.4 m in from the stair-side wheel line

// ---- small geometry helpers ----
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const UP = new THREE.Vector3(0, 1, 0);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
/** Lay geometry modelled along +y so that it runs from point a toward point b. */
function lay(g, a, b) {
  const q = new THREE.Quaternion().setFromUnitVectors(UP, V(b).sub(V(a)).normalize());
  return g.applyMatrix4(new THREE.Matrix4().compose(V(a), q, new THREE.Vector3(1, 1, 1)));
}
/** Round bar with open ends (rails, rungs, ropes: the ends are buried in what they join). */
function bar(a, b, r = 0.02, n = 6) {
  const L = dist(a, b);
  return lay(new THREE.CylinderGeometry(r, r, L, n, 1, true).translate(0, L / 2, 0), a, b);
}
/** Round bar with closed ends. */
const pin = (a, b, r, n = 8) => rod(V(a), V(b), r, n);
/** Bolt head or nut standing on point a and pointing along dir. */
function nut(a, dir, r = 0.02, h = 0.03, n = 6) {
  const b = [a[0] + dir[0], a[1] + dir[1], a[2] + dir[2]];
  const side = new THREE.CylinderGeometry(r, r, h, n, 1, true).translate(0, h / 2, 0);
  const cap = new THREE.CircleGeometry(r, n).rotateX(-Q).rotateY(Q).translate(0, h, 0);
  return [lay(side, a, b), lay(cap, a, b)];
}
/** Points of an arc in a plane, from angle a0 to a1. */
const arc = (cx, cy, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => {
  const a = a0 + ((a1 - a0) * i) / n;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
});
/** A plate cut to outline [[z, y], ...], `t` thick, standing across x. */
const yz = (outline, t, x) => at(extrude(outline, t), x, 0, 0, -Q);
/** A plate cut to outline [[x, z], ...], `t` thick, lying at height y. */
const xz = (outline, t, y) => at(extrude(outline, t), 0, y, 0, 0, Q);
/** Handrail on floor points: top rail 1.1 m up, knee rail, a post about every `pitch`. */
function rails(p, pts, pitch = 1.5, h = 1.1) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.round(dist(a, b) / pitch));
    for (const f of [1, 0.5]) p.add(GALV, bar([a[0], a[1] + h * f, a[2]], [b[0], b[1] + h * f, b[2]], f === 1 ? 0.021 : 0.016));
    for (let k = i > 1 ? 1 : 0; k <= n; k++) {
      const q = mix(a, b, k / n);
      p.add(GALV, bar(q, [q[0], q[1] + h, q[2]], 0.02));
    }
  }
}
/** Vertical ladder facing +z: tube stiles at x0 and x1, rungs every 0.3 m up to yTop,
 *  stiles carried on 1.1 m as handholds. With `cage`, safety hoops from 2.5 m up. */
function ladder(p, x0, x1, z, y0, yTop, cage = false, hand = 1.1) {
  for (const x of [x0, x1]) p.add(GALV, pin([x, y0, z], [x, yTop + hand, z], 0.022, 6));
  for (let y = y0 + 0.15; y < yTop - 0.05; y += 0.3) p.add(GALV, bar([x0, y, z], [x1, y, z], 0.014));
  const cx = (x0 + x1) / 2, hw = Math.abs(x1 - x0) / 2 + 0.02;
  if (y0 < 1) {
    // a ladder from the lane: stays back to the sill, and an anti-climb guard hinged over the lower rungs and padlocked
    for (const x of [x0, x1]) p.add(GALV, bar([x, 1.9, z], [x, S0 + 0.02, 0.47], 0.02));
    p.add(GALV, box(hw * 2 + 0.02, 1.4, 0.012, cx, 1.7, z + 0.03), box(hw * 2 + 0.02, 0.035, 0.03, cx, 1.02, z + 0.045), box(hw * 2 + 0.02, 0.035, 0.03, cx, 2.38, z + 0.045));
    for (const y of [1.25, 2.15]) p.add(GALV, pin([x0 - 0.03, y - 0.06, z + 0.025], [x0 - 0.03, y + 0.06, z + 0.025], 0.02, 6));
    p.add("dark", box(0.09, 0.05, 0.02, x1 + 0.02, 1.55, z + 0.04), box(0.045, 0.06, 0.03, x1 + 0.04, 1.5, z + 0.055));
    stick(p, D.staff, 0.46, 0.3, cx, 1.9, z + 0.039);
  }
  if (!cage) return;
  const hoop = (r) => arc(0, 0, 1, 0, PI, 8).map(([c, s]) => [cx + c * (hw + r), z + s * (0.68 + r)]);
  for (let y = 2.5; y < yTop + hand + 0.01; y += 0.64) p.add(GALV, xz([...hoop(0.012), ...hoop(0).reverse()], 0.05, y));
  for (const a of [0.5, 1.05, Q, PI - 1.05, PI - 0.5]) {
    const q = [cx + Math.cos(a) * hw, 0, z + Math.sin(a) * 0.68];
    p.add(GALV, bar([q[0], 2.5, q[2]], [q[0], yTop + hand, q[2]], 0.012, 4));
  }
}
/** Glass in a rubber seal: a pane w x h facing +z before it is turned. */
function pane(p, x, y, z, w, h, ry = 0, rx = 0) {
  p.add("rubber", at(box(w + 0.09, h + 0.09, 0.014, 0, 0, 0), x, y, z, ry, rx));
  p.add("glass", at(box(w, h, 0.02, 0, 0, 0.008), x, y, z, ry, rx));
}
/** Louvre: a dark recess with tilted slats, w x h, facing +z before it is turned. */
function louvre(p, bucket, x, y, z, w, h, n, ry = 0) {
  p.add("dark", at(box(w, h, 0.014, 0, 0, 0), x, y, z, ry));
  for (let k = 0; k < n; k++) p.add(bucket, at(box(w - 0.03, 0.012, 0.075, 0, ((k + 0.5) / n - 0.5) * h, 0.03, 0, 0.6), x, y, z, ry));
}

// ---- decals: painted once, copied at any size ----
let D = null;
const fleets = new Map();
function mk(w, h, px, paint) {
  // the quad's uvs are pulled in by a texel so the sheet's empty gutter never bleeds into an edge
  const g = decal(w, h, px, paint), uv = g.attributes.uv, e = 1 / 2048;
  const us = [...uv.array].filter((_, i) => i % 2 === 0), vs = [...uv.array].filter((_, i) => i % 2 === 1);
  const u0 = Math.min(...us), v0 = Math.min(...vs);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + (uv.getX(i) === u0 ? e : -e), uv.getY(i) + (uv.getY(i) === v0 ? e : -e));
  return { g, w, h };
}
/** Paint lines of lettering centred on a plain ground, with an optional border. */
const lettering = (lines, bg, ink, { frame = 0, weight = 800, space = 0 } = {}) => (c, w, h) => {
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  if (frame) {
    c.strokeStyle = ink;
    c.lineWidth = frame * h;
    c.strokeRect(frame * h, frame * h, w - 2 * frame * h, h - 2 * frame * h);
  }
  c.fillStyle = ink;
  c.textAlign = "center";
  c.textBaseline = "middle";
  if (space) c.letterSpacing = `${space * h}px`;
  const lh = (h * (frame ? 0.8 : 0.9)) / lines.length;
  lines.forEach((t, i) => {
    let size = lh * 0.86;
    c.font = `${weight} ${size}px "Archivo Variable", "Inter Variable", sans-serif`;
    const m = c.measureText(t).width;
    if (m > w * 0.86) c.font = `${weight} ${(size *= (w * 0.86) / m)}px "Archivo Variable", "Inter Variable", sans-serif`;
    c.fillText(t, w / 2 + (space * h) / 2, h / 2 + (i - (lines.length - 1) / 2) * lh + size * 0.06);
  });
};
function decals() {
  if (D) return D;
  const Y = "#c79a23", K = "#15130f", W = "#dedcd3";
  D = {
    // tall ones first so the rows of the shared sheet pack tightly
    haz: mk(1.2, 1.2, 256, (c, w, h) => hazard(c, w, h, "#d9a514", "#161616", 64)),
    storm: mk(0.15, 0.26, 72, lettering(["STORM", "PIN"], Y, K, { frame: 0.03 })),
    plate: mk(0.36, 0.24, 176, lettering(["ODEMARK", "RTG 6+1  1 OVER 5", "SWL 41 t   No. 0417"], "#aeb3b6", K, { frame: 0.03, weight: 700 })),
    staff: mk(0.46, 0.3, 144, lettering(["NO ACCESS", "AUTHORISED", "STAFF ONLY"], W, "#a3231a", { frame: 0.04 })),
    volt: mk(0.4, 0.28, 128, lettering(["DANGER", "440 V"], Y, K, { frame: 0.05 })),
    swl: mk(1.6, 0.5, 256, lettering(["SWL 41 t", "UNDER SPREADER"], W, K, { frame: 0.05 })),
    maker: mk(6.4, 0.8, 512, lettering(["ODEMARK"], "#22446c", "#e6e4da", { space: 0.22 })),
    keep: mk(1.5, 0.34, 256, lettering(["KEEP CLEAR"], Y, K, { frame: 0.07 })),
    estop: mk(0.2, 0.07, 112, lettering(["EMERGENCY STOP"], Y, K)),
    diesel: mk(0.54, 0.16, 128, lettering(["DIESEL"], W, "#a3231a")),
    tyre: mk(0.32, 0.09, 128, lettering(["18.00-25   10 bar"], W, K)),
    wall: mk(1.79, 0.13, 448, lettering(["HARBOUR GRIP    18.00-25    40PR    IND-4"], "#0e0e0e", "#444441", { weight: 700 })),
    eroom: mk(0.9, 0.12, 192, lettering(["ELECTRICAL ROOM"], W, K)),
    engine: mk(0.9, 0.12, 192, lettering(["ENGINE ROOM"], W, K)),
  };
  return D;
}
const fleetDecal = (fleet) => fleets.get(fleet) || (fleets.set(fleet, mk(2.2, 0.6, 352, lettering([fleet], "#dedcd3", "#15130f", { frame: 0.06 }))), fleets.get(fleet));
/** Stick a decal W x H at a point, facing +z turned by ry, rx. */
function stick(p, d, W, H, x, y, z, ry = 0, rx = 0) {
  p.add("decal", at(d.g.clone().scale(W / d.w, H / d.h, 1), x, y, z, ry, rx));
}
/** Hazard stripes W x H (up to 1.2 m each way), cut out of the one striped sheet so the pitch stays 0.3 m. */
function stripes(p, W, H, x, y, z, ry = 0) {
  const g = D.haz.g.clone().scale(W / 1.2, H / 1.2, 1), uv = g.attributes.uv;
  const u0 = Math.min(uv.getX(0), uv.getX(1)), v0 = Math.min(uv.getY(0), uv.getY(2));
  for (let i = 0; i < 4; i++) uv.setXY(i, u0 + ((uv.getX(i) - u0) * W) / 1.2, v0 + ((uv.getY(i) - v0) * H) / 1.2);
  p.add("decal", at(g, x, y, z, ry));
}

// ---- the running gear ----
/** One 18.00-25 tyre on its rim, axle along z, centred on the origin. */
function wheelParts() {
  // carcass: bead, bulging sidewall, shoulder, tread with a centre groove
  const pr = [[0.352, -0.172], [0.42, -0.23], [0.58, -0.25], [0.72, -0.233], [0.785, -0.185], [R, -0.115], [R, -0.024], [R - 0.02, -0.013], [R - 0.02, 0.013], [R, 0.024], [R, 0.115], [0.785, 0.185], [0.72, 0.233], [0.645, 0.25], [0.495, 0.25], [0.42, 0.23], [0.352, 0.172]];
  const rubber = [lathe(pr, 32).rotateX(Q)];
  // staggered shoulder lugs, 22 a side: blocks 15 mm proud of the tread that run down the shoulder as buttresses
  for (const s of [-1, 1]) for (let k = 0; k < 22; k++) {
    const g = box(0.105, 0.165, 0.15, 0, 0, 0, s * 0.3).translate(0, R - 0.0675, s * 0.15);
    g.setIndex([...g.index.array].filter((_, i) => i < 18 || i > 23)); // the face buried in the carcass is left out
    rubber.push(g.rotateZ(((k + (s > 0 ? 0.5 : 0)) / 22) * PI * 2));
  }
  // rim each side: flange lip, dish, wheel disc; nuts on the lane side
  const face = (n) => lathe([[0.385, 0.165], [0.385, 0.196], [0.362, 0.208], [0.338, 0.19], [0.315, 0.1], [0.275, 0.065], [0.13, 0.065]], n).rotateX(Q);
  const rim = [face(32), face(16).rotateY(PI)];
  for (let k = 0; k < 10; k++) rim.push(...nut([Math.cos(k * 0.6283) * 0.215, Math.sin(k * 0.6283) * 0.215, 0.065], [0, 0, 1], 0.022, 0.035));
  // axle stubs out to the fork cheeks
  const dark = [bar([0, 0, 0.06], [0, 0, 0.336], 0.13, 12), bar([0, 0, -0.06], [0, 0, -0.336], 0.13, 12)];
  return { rubber, rim, dark, mark: sidewallMark() };
}
/** The moulded lettering band on the lane-side sidewall: a flat ring carrying the strip decal twice round. */
function sidewallMark() {
  const src = D.wall.g.attributes.uv, u0 = src.getX(0), u1 = src.getX(1), v1 = src.getY(0), v0 = src.getY(2);
  const pos = [], uv = [], N = 24, ri = 0.505, ro = 0.635, z = 0.2525;
  for (let i = 0; i < N; i++) {
    const a0 = Q - (i / N) * PI * 2, a1 = Q - ((i + 1) / N) * PI * 2, ua = u0 + (u1 - u0) * (((i * 2) / N) % 1), ub = ua + ((u1 - u0) * 2) / N;
    const A = [Math.cos(a0), Math.sin(a0)], B = [Math.cos(a1), Math.sin(a1)];
    pos.push(A[0] * ri, A[1] * ri, z, B[0] * ri, B[1] * ri, z, A[0] * ro, A[1] * ro, z, A[0] * ro, A[1] * ro, z, B[0] * ri, B[1] * ri, z, B[0] * ro, B[1] * ro, z);
    uv.push(ua, v0, ub, v0, ua, v1, ua, v1, ub, v0, ub, v1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

const SLEW = [[0.44, 1.8], [0.44, 1.86], [0.49, 1.86], [0.49, 1.905], [0.41, 1.905], [0.41, 1.95]];
const CAP = [[0.12, 0], [0.12, 0.035], [0.07, 0.055], [0, 0.055]];
const COVER = [[0.155, 0], [0.155, 0.03], [0.105, 0.03], [0.105, 0.065], [0.06, 0.08], [0, 0.08]];
const HUB = [[0.2, 0], [0.2, 0.03], [0.165, 0.03], [0.165, 0.2], [0.12, 0.25], [0, 0.25]];
const BUFFER = [[0.1, 0], [0.13, 0.04], [0.135, 0.14], [0.125, 0.22], [0.095, 0.255], [0.05, 0.27], [0, 0.27]];

/** One corner: a two-wheel bogie under the sill beam. Origin on the ground under the
 *  pivot, x along the travel with `e` (+1 or -1) the end of the gantry, +z the lane side. */
function corner(p, e) {
  const d = decals();
  for (const s of [-1, 1]) {
    const x = s * XT, w = wheelParts(), put = (g) => g.translate(x, AX, 0);
    p.add("rubber", w.rubber.map(put)).add(RIM, w.rim.map(put)).add("dark", w.dark.map(put)).add("decal", put(w.mark));
    // wheel fork: a crosshead over the tyre and a cheek plate down each side to the axle
    const cheek = [[-0.4, 1.66], [-0.4, 1.45], ...arc(0, AX, 0.19, 3.4, 6.02, 6), [0.4, 1.45], [0.4, 1.66]];
    for (const sz of [-1, 1]) {
      p.add("yellow", at(extrude(cheek, 0.05), x, 0, sz * 0.36));
      if (sz < 0) {
        p.add("dark", at(lathe(CAP, 12), x, AX, -0.385, 0, -Q)); // plain axle cap on the block side
        continue;
      }
      // lane side: stiffening bars down the cheek edges and a doubler under the crosshead
      for (const g of [-1, 1]) p.add("yellow", beam(V([x + g * 0.385, 1.46, 0.41]), V([x + g * 0.18, 0.87, 0.41]), 0.03, 0.05));
      p.add("yellow", box(0.8, 0.1, 0.025, x, 1.6, 0.397));
      if (s === e) {
        // travel drive: planetary hub reducer on the axle end, bevel stage and a flange motor lying along the bogie
        const xm = x - s * 0.48;
        p.add("blue", at(lathe(HUB, 16), x, AX, 0.385, 0, Q), pin([x - s * 0.08, AX, 0.51], [x - s * 0.28, AX, 0.51], 0.09, 10));
        p.add("blue", pin([x - s * 0.3, AX, 0.51], [x - s * 0.66, AX, 0.51], 0.115, 12), box(0.13, 0.08, 0.13, xm, AX + 0.14, 0.51));
        p.add("dark", pin([x - s * 0.27, AX, 0.51], [x - s * 0.3, AX, 0.51], 0.14, 12), pin([x - s * 0.66, AX, 0.51], [x - s * 0.76, AX, 0.51], 0.127, 12));
        for (let k = 0; k < 6; k++) {
          const a = -0.6 + k * 0.52;
          p.add("blue", box(0.34, 0.03, 0.012, xm, AX + Math.cos(a) * 0.122, 0.51 + Math.sin(a) * 0.122, 0, a));
        }
        for (let k = 0; k < 8; k++) p.add(GALV, nut([x + Math.cos(k * 0.785) * 0.183, AX + Math.sin(k * 0.785) * 0.183, 0.415], [0, 0, 1], 0.014, 0.018));
        p.add(GALV, nut([x, AX, 0.635], [0, 0, 1], 0.03, 0.02)); // oil filler plug
        // torque arm from the reducer up to a block on the cheek
        p.add("blue", box(0.07, 0.4, 0.022, x, AX + 0.36, 0.426));
        p.add("yellow", box(0.13, 0.09, 0.05, x, 1.33, 0.41));
        p.add("rubber", tube([[xm, AX + 0.18, 0.51], [x - s * 0.5, 1.3, 0.48], [x - s * 0.53, 1.9, 0.36], [x - s * 0.55, 2.14, 0.3]], 0.014, 5, 8));
      } else {
        // bearing cover bolted on the axle end, tyre data label above it
        p.add("dark", at(lathe(COVER, 16), x, AX, 0.385, 0, Q));
        for (let k = 0; k < 6; k++) p.add(GALV, nut([x + Math.cos(k * 1.047) * 0.13, AX + Math.sin(k * 1.047) * 0.13, 0.415], [0, 0, 1], 0.014, 0.018));
        stick(p, d.tyre, 0.32, 0.09, x, 1.5, 0.388);
      }
    }
    p.add("yellow", box(0.84, 0.14, 0.82, x, 1.73, 0));
    // mudguard rolled over the top of the tyre between the cheeks
    p.add("yellow", at(extrude([...arc(0, AX, 0.882, 0.5, 2.64, 10), ...arc(0, AX, 0.868, 2.64, 0.5, 10)], 0.67), x, 0, 0));
    // slewing ring for the 90 degree wheel turn, its bolt circle, and the pad under the beam
    p.add("dark", lathe(SLEW, 24).translate(x, 0, 0));
    for (let k = 0; k < 14; k++) {
      const a = ((k + 0.5) / 14) * PI * 2;
      p.add(GALV, nut([x + Math.cos(a) * 0.465, 1.86, Math.sin(a) * 0.465], [0, -1, 0], 0.017, 0.028));
    }
    p.add("yellow", box(0.98, 0.05, 0.98, x, 1.975, 0));
    // wheel-turn cylinder from the hanger between the wheels out to a lug on the fork
    p.add("yellow", box(0.1, 0.07, 0.14, s * 0.68, 1.72, 0.47));
    p.add("dark", pin([s * 0.07, 1.72, 0.31], [s * 0.07, 1.72, 0.53], 0.028), pin([s * 0.04, 1.72, 0.47], [s * 0.11, 1.72, 0.47], 0.042), pin([s * 0.1, 1.72, 0.47], [s * 0.45, 1.72, 0.47], 0.052, 10), pin([s * 0.68, 1.66, 0.47], [s * 0.68, 1.78, 0.47], 0.02, 6));
    p.add(GALV, bar([s * 0.45, 1.72, 0.47], [s * 0.66, 1.72, 0.47], 0.024, 8)); // piston rod
    p.add("rubber", tube([[s * 0.16, 1.76, 0.47], [s * 0.2, 1.9, 0.44], [s * 0.26, 2.05, 0.35], [s * 0.27, 2.16, 0.3]], 0.013, 5, 6));
    p.add("dark", box(0.12, 0.08, 0.05, s * 0.27, 2.18, 0.305)); // hose manifold on the beam
    // wheel chocks either side of the tyre, joined by their rope
    for (const c of [-1, 1]) {
      const o = [[c * 0.3, 0], ...[22, 32, 42, 52].map((a) => [c * R * Math.sin((a * PI) / 180), AX - R * Math.cos((a * PI) / 180)]), [c * 0.72, 0.283], [c * 0.86, 0]];
      p.add("orange", at(extrude(o, 0.36), x, 0, 0));
    }
    p.add("concrete", tube([[x - 0.78, 0.17, 0.15], [x - 0.8, 0.02, 0.3], [x - 0.5, 0.015, 0.5], [x + 0.1, 0.015, 0.47], [x + 0.6, 0.015, 0.56], [x + 0.82, 0.02, 0.32], [x + 0.78, 0.17, 0.15]], 0.011, 4, 16));
    // guard arm off the end of the balance beam with a toe plate in front of the tyre
    p.add("yellow", box(0.7, 0.2, 0.2, s * 1.75, 2.14, 0), box(0.2, 1.5, 0.2, s * 2.0, 1.49, 0), box(0.03, 0.78, 0.66, s * 2.115, 0.57, 0));
    stripes(p, 0.66, 0.78, s * 2.134, 0.57, 0, s * Q);
  }
  // balance beam rocking on a pin between two lugs under the sill beam
  p.add("yellow", extrude([[-1.42, 2], [1.42, 2], [1.42, 2.3], [0.5, 2.72], [-0.5, 2.72], [-1.42, 2.3]], 0.56));
  const lug = [[-0.3, S0], [-0.3, 2.62], ...arc(0, 2.42, 0.21, 3.5, 5.92, 6), [0.3, 2.62], [0.3, S0]];
  for (const sz of [-1, 1]) p.add("yellow", at(extrude(lug, 0.06), 0, 0, sz * 0.32));
  p.add(GALV, pin([0, 2.42, -0.4], [0, 2.42, 0.4], 0.075, 12));
  p.add("dark", pin([0, 2.42, 0.35], [0, 2.42, 0.375], 0.11, 12), box(0.05, 0.3, 0.018, 0.13, 2.42, 0.359), nut([0.13, 2.53, 0.368], [0, 0, 1], 0.016, 0.02), nut([0.13, 2.31, 0.368], [0, 0, 1], 0.016, 0.02));
  p.add("yellow", box(0.3, 0.64, 0.03, 0, 1.93, 0.295)); // hanger for the wheel-turn cylinders
  // anti-collision buffer and emergency stop at the gantry end
  p.add("dark", box(0.03, 0.3, 0.3, e * 2.115, 1.25, 0));
  p.add("rubber", at(lathe(BUFFER, 20), e * 2.13, 1.25, 0, 0, 0, -e * Q)); // 270 mm rubber buffer
  p.add("dark", rbox(0.13, 0.15, 0.13, 0.02, e * 2.165, 1.66, 0, 0, 0, 0, 1)); // anti-collision scanner looking along the lane
  p.add("glass", box(0.012, 0.05, 0.1, e * 2.232, 1.67, 0));
  p.add("white", box(0.13, 0.17, 0.07, e * 2.0, 1.45, 0.135));
  p.add("yellow", box(0.24, 0.2, 0.09, e * 0.46, 2.2, 0.325)); // junction box for the drive cable
  p.add("orange", pin([e * 2.0, 1.46, 0.17], [e * 2.0, 1.46, 0.205], 0.034, 10));
  stick(p, d.estop, 0.18, 0.063, e * 2.0, 1.3, 0.103);
  stick(p, d.plate, 0.18, 0.12, e * 2.0, 1.78, 0.103);
  // storm tie-down: lug on the sill, shackle, rod with turnbuckle, chain, anchor plate in the lane
  const T = [0, 2.98, 0.56], G = [0, 0.17, 1.05], on = (t) => mix(T, G, t);
  p.add("yellow", box(0.04, 0.32, 0.2, 0, 3.08, 0.55), at(extrude([[-0.13, 0], [0.13, 0], [0.13, 0.08], [0.06, 0.22], [-0.06, 0.22], [-0.13, 0.08]], 0.035), 0, 0.03, 1.05, -Q));
  p.add("dark", box(0.5, 0.03, 0.5, 0, 0.015, 1.05), bar(T, on(0.36), 0.02), bar(on(0.5), on(0.76), 0.02));
  p.add("orange", lay(lathe([[0.02, 0], [0.042, 0.04], [0.042, 0.36], [0.02, 0.4]], 6), on(0.36), G)); // turnbuckle body
  for (const t of [0.345, 0.502]) p.add(GALV, lay(new THREE.CylinderGeometry(0.033, 0.033, 0.03, 6), on(t), G)); // lock nuts
  p.add("dark", pin([-0.13, on(0.43)[1], on(0.43)[2]], [0.13, on(0.43)[1], on(0.43)[2]], 0.012, 6)); // tommy bar
  for (const q of [T, G]) p.add("dark", new THREE.TorusGeometry(0.055, 0.014, 4, 8).rotateY(Q).translate(q[0], q[1], q[2]));
  for (let k = 0; k < 6; k++) p.add("dark", lay(new THREE.TorusGeometry(0.042, 0.013, 3, 8).scale(1, 1.55, 1).rotateY(k % 2 ? Q : 0), on(0.79 + k * 0.036), G));
  for (const [bx, bz] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) p.add(GALV, nut([bx, 0.03, 1.05 + bz], [0, 1, 0], 0.024, 0.022));
}

/** Storm pin: a post under the middle of the sill, its pin dropped through two guides into a socket in the lane. */
function stormPin(p) {
  p.add("yellow", box(0.16, S0 - 0.6, 0.16, 0, (S0 + 0.6) / 2, 0), box(0.16, 0.1, 0.16, 0, 0.7, 0.16), box(0.16, 0.1, 0.16, 0, 1.15, 0.16));
  for (const s of [-1, 1]) p.add("yellow", at(extrude([[0, 0], [s * 0.36, 0], [0, -0.36]], 0.025), s * 0.08, S0, 0));
  p.add(GALV, pin([0, 0.01, 0.16], [0, 1.44, 0.16], 0.04, 10));
  p.add("orange", pin([-0.15, 1.4, 0.16], [0.15, 1.4, 0.16], 0.018));
  p.add("dark", box(0.36, 0.03, 0.36, 0, 0.015, 0.16), cyl(0.085, 0.075, 0.06, 0, 0.03, 0.16, 12));
  stick(p, D.storm, 0.15, 0.26, 0, 1.8, 0.083);
  stripes(p, 0.16, 0.3, 0, 0.95, -0.083, PI);
}

/** One side of the gantry: sill beam on two bogies, two legs, and what hangs on them.
 *  Origin on the wheel line, +z out into the lane. */
function sideFrame(p, fleet, house) {
  const d = decals(), f = fleetDecal(fleet);
  for (const e of [-1, 1]) p.group(e * WB, 0, 0, (q) => corner(q, e));
  // sill beam: welded box with flange lips
  p.add("yellow", box(8.1, S1 - S0 - 0.06, 0.9, 0, (S0 + S1) / 2, 0), box(8.16, 0.03, 0.98, 0, S0 + 0.015, 0), box(8.16, 0.03, 0.98, 0, S1 - 0.015, 0));
  // hydraulic lines for the wheel turn clipped under the sill, a hose down to each bogie
  for (const z of [0.33, 0.39]) p.add(GALV, bar([-2.9, 2.832, z], [2.9, 2.832, z], 0.014));
  for (let x = -2.5; x < 2.6; x += 1.25) p.add("dark", box(0.05, 0.04, 0.14, x, 2.832, 0.36));
  for (const s of [-1, 1]) p.add("rubber", tube([[s * 2.88, 2.832, 0.36], [s * 3.0, 2.72, 0.41], [s * 3.03, 2.42, 0.38], [s * 3.03, 2.2, 0.32]], 0.016, 5, 6));
  if (house) {
    // bolted inspection cover in the sill web
    p.add("yellow", rbox(0.62, 0.46, 0.03, 0.02, -2.9, 3.4, 0.455, 0, 0, 0, 1));
    for (let k = 0; k < 10; k++) p.add(GALV, nut([-2.9 + (k % 5 - 2) * 0.135, 3.4 + (k < 5 ? 0.19 : -0.19), 0.47], [0, 0, 1], 0.014, 0.016));
  }
  for (const s of [-1, 1]) {
    const x = s * WB;
    flood(p, (g) => at(g, x + s * 0.27, 7.9, 0.72, 0, -0.7)); // lane floodlight on an arm off the leg, switched off
    p.add("dark", box(0.07, 0.07, 0.34, x + s * 0.27, 7.92, 0.56));
    // box leg 0.9 x 0.8 m with gussets at the foot and bolted flange splices
    p.add("yellow", box(0.9, HG - S1, 0.8, x, (HG + S1) / 2, 0), box(1.08, 0.06, 0.98, x, HG - 0.03, 0));
    for (const g of [-1, 1]) for (const z of [-0.3, 0.3]) p.add("yellow", at(extrude([[0, 0], [g * 0.3, 0], [0, 0.45]], 0.025), x + g * 0.45, S1, z));
    for (const [y, n] of [[4.75, 5], [11.6, 3]]) {
      p.add("yellow", box(1.08, 0.09, 0.98, x, y, 0));
      const stud = (bx, bz) => p.add(GALV, new THREE.CylinderGeometry(0.022, 0.022, 0.17, n).translate(x + bx, y, bz));
      for (let k = 0; k < 7; k++) for (const z of [-0.445, 0.445]) stud(-0.465 + k * 0.155, z);
      for (let k = 0; k < 4; k++) for (const g of [-0.495, 0.495]) stud(g, -0.21 + k * 0.14);
    }
    // hazard stripes round the leg foot and on the sill end
    stripes(p, 0.9, 0.45, x, 4.25, 0.403);
    stripes(p, 0.9, 0.45, x, 4.25, -0.403, PI);
    for (const g of [-1, 1]) stripes(p, 0.8, 0.45, x + g * 0.453, 4.25, 0, g * Q);
    stripes(p, 0.6, 1.0, s * 3.74, 3.4, 0.453);
    stripes(p, 0.9, 1.0, s * 4.053, 3.4, 0, s * Q);
    // travel warning beacon (off) and horn on the sill end
    p.add("dark", box(0.22, 0.03, 0.18, s * 4.16, 3.25, 0.2), cyl(0.06, 0.06, 0.04, s * 4.18, 3.265, 0.2, 10), at(cyl(0.035, 0.085, 0.14, 0, 0, 0, 10), s * 4.07, 3.14, 0.2, 0, 0, -s * 1.9));
    p.add("amber", lathe([[0.052, 0], [0.052, 0.07], [0.035, 0.1], [0, 0.11]], 10).translate(s * 4.18, 3.305, 0.2));
  }
  stormPin(p);
  stick(p, f, 1.7, 0.46, house ? 1.0 : 1.6, 3.4, 0.453);
  stick(p, d.keep, 1.5, 0.34, house ? -1.0 : -2.3, 3.4, 0.453);
  stick(p, d.swl, 0.8, 0.25, house ? 2.72 : 2.95, 3.42, 0.453);
  house ? houses(p) : stairs(p);
}

/** Floodlight fitting, lens down, hung in a yoke from its pivot at the origin; `put` places it. */
function flood(p, put) {
  p.add("dark", put(box(0.52, 0.04, 0.06, 0, 0, 0)), put(box(0.03, 0.2, 0.06, -0.25, -0.1, 0)), put(box(0.03, 0.2, 0.06, 0.25, -0.1, 0)), put(rbox(0.44, 0.14, 0.36, 0.03, 0, -0.2, 0, 0, 0, 0, 1)));
  for (let k = -1; k <= 1; k++) p.add("dark", put(box(0.03, 0.05, 0.3, k * 0.13, -0.115, 0)));
  p.add("glass", put(box(0.38, 0.012, 0.3, 0, -0.274, 0)));
}

/** Bulkhead walkway lamp, lit: base, lens (0.04 m2 in all) and a wire guard. Faces +z. */
function bulkhead(p, x, y, z) {
  p.add("dark", box(0.26, 0.14, 0.05, x, y, z + 0.025));
  p.add("lights", box(0.18, 0.07, 0.03, x, y, z + 0.065));
  for (const g of [-0.045, 0.045]) p.add(GALV, box(0.012, 0.11, 0.012, x + g, y, z + 0.086));
}

/** Access on the stair side: a caged ladder from the lane to a platform on the sill,
 *  then switchback stairs between the legs up to the girder walkway. */
function stairs(p) {
  const X0 = 0.65, XL = 2.6, hf = 16.5 / (4 + (XL - X0) / (2 * XL)); // rise of one full flight, 3.77 m at 36 degrees
  const lanes = [[0.49, 1.12], [1.18, 1.81]];
  p.add(GALV, box(1.3, 0.04, 0.82, 0, DECK - 0.02, 0.86));
  for (const x of [-0.6, 0.6]) p.add("yellow", yz([[0.45, DECK - 0.04], [1.27, DECK - 0.04], [1.27, DECK - 0.12], [0.45, 3.05]], 0.03, x));
  rails(p, [[-0.63, DECK, 0.49], [-0.63, DECK, 1.25]], 0.8);
  rails(p, [[-0.06, DECK, 1.25], [0.63, DECK, 1.25]], 0.8);
  ladder(p, -0.6, -0.1, 1.29, 0.4, DECK, true);
  let y = DECK, xa = X0;
  for (let f = 0; f < 5; f++) {
    const xb = f % 2 ? -XL : XL, yb = y + (hf * Math.abs(xb - xa)) / (2 * XL), [zi, zo] = lanes[f % 2];
    // flight: two stringers, grating treads at 0.2 m rise, a handrail each side
    const n = Math.round((yb - y) / 0.2), dx = (xb - xa) / n, dy = (yb - y) / n;
    for (const z of [zi, zo]) {
      p.add(GALV, beam(V([xa, y, z]), V([xb, yb, z]), 0.24, 0.03));
      rails(p, [[xa, y, z], [xb, yb, z]], 1.6);
    }
    for (let k = 1; k < n; k++) p.add(GALV, box(Math.abs(dx), 0.03, zo - zi, xa + (k - 0.5) * dx, y + k * dy - 0.015, (zi + zo) / 2));
    // landing bracketed off the leg; the top one runs on to the girder walkway
    const sx = Math.sign(xb), top = f === 4, x1 = sx * (top ? 4.6 : 3.75), zl = top ? 1.27 : 1.85;
    p.add(GALV, box(Math.abs(x1 - xb), 0.04, zl - 0.45, (xb + x1) / 2, yb - 0.02, (zl + 0.45) / 2), box(Math.abs(x1 - xb), 0.1, 0.012, (xb + x1) / 2, yb + 0.05, zl - 0.006));
    for (const bx of [2.95, 3.65]) p.add("yellow", yz([[0.4, yb - 0.04], [zl, yb - 0.04], [zl, yb - 0.13], [0.4, yb - 0.9]], 0.03, sx * bx));
    rails(p, [[xb, yb, zl - 0.02], [x1 - sx * 0.02, yb, zl - 0.02], [x1 - sx * 0.02, yb, 0.47]], 1.2);
    xa = xb;
    y = yb;
  }
  bulkhead(p, 3.2, 6.9, 0.4);
}

/** The power side: a deck bracketed off the sill carrying the electrical house, the
 *  diesel day tank and the generator set, with a ladder up from the lane. */
function houses(p) {
  const d = D, F = 1.95; // front wall of both houses
  p.add(GALV, box(9, 0.03, 2.3, 0, DECK - 0.015, 1.6), box(8.3, 0.1, 0.012, 0.35, DECK + 0.05, 2.744));
  p.add("yellow", box(9, 0.16, 0.05, 0, DECK - 0.11, 2.725), box(0.05, 0.16, 2.3, -4.475, DECK - 0.11, 1.6), box(0.05, 0.16, 2.3, 4.475, DECK - 0.11, 1.6));
  for (const x of [-3.85, -2, 0, 2, 3.85]) {
    p.add("yellow", yz([[0.45, DECK - 0.03], [2.7, DECK - 0.03], [2.7, DECK - 0.19], [0.45, 2.96]], 0.03, x), beam(V([x, 2.95, 0.45]), V([x, DECK - 0.2, 2.7]), 0.14, 0.03));
  }
  rails(p, [[-3.84, DECK, 2.73], [4.48, DECK, 2.73], [4.48, DECK, 0.47], [3.72, DECK, 0.47]], 1.4);
  ladder(p, -4.4, -3.9, 2.772, 0.4, DECK);
  // under the deck: power cables from the house floor to the sill, and the drip-tray drain
  p.add("rubber", tube([[-2.4, DECK - 0.03, 1.1], [-2.4, 3.6, 1.0], [-2.45, 3.1, 0.62], [-2.6, 2.86, 0.4]], 0.03, 6, 8));
  p.add(GALV, bar([-0.2, DECK - 0.03, 1.9], [-0.2, 3.45, 1.9], 0.022), box(0.1, 0.03, 0.1, -2.4, DECK - 0.045, 1.1));
  // fire extinguisher in a bracket by the engine room door
  p.add("orange", cyl(0.075, 0.075, 0.42, 3.82, DECK + 0.08, 1.4, 10), cyl(0.075, 0.03, 0.06, 3.82, DECK + 0.5, 1.4, 10));
  p.add("dark", cyl(0.03, 0.03, 0.07, 3.82, DECK + 0.55, 1.4, 6), box(0.03, 0.03, 0.14, 3.82, DECK + 0.61, 1.45), box(0.2, 0.04, 0.2, 3.82, DECK + 0.06, 1.4), box(0.03, 0.5, 0.12, 3.72, DECK + 0.29, 1.4));
  // electrical house: 3.5 x 1.45 x 2.4 m steel cabin on a skid
  const ex = -2.65;
  p.add("dark", box(3.5, 0.07, 1.4, ex, DECK + 0.035, 1.225), box(3.62, 0.05, 1.57, ex, 6.475, 1.225));
  p.add("white", rbox(3.5, 2.4, 1.45, 0.03, ex, 5.25, 1.225, 0, 0, 0, 1));
  p.add("rubber", box(1.5, 2.06, 0.02, -3.3, 5.12, F + 0.004));
  for (const s of [-1, 1]) {
    p.add("white", box(0.71, 1.98, 0.03, -3.3 + s * 0.37, 5.12, F + 0.018));
    p.add("dark", box(0.035, 0.16, 0.05, -3.3 + s * 0.09, 5.1, F + 0.05), box(0.12, 0.03, 0.02, -3.3 + s * 0.14, 5.17, F + 0.07));
    for (const y of [4.4, 5.12, 5.84]) p.add(GALV, pin([-3.3 + s * 0.74, y - 0.07, F + 0.03], [-3.3 + s * 0.74, y + 0.07, F + 0.03], 0.018, 6));
  }
  pane(p, -2.93, 5.7, F + 0.034, 0.26, 0.38);
  stick(p, d.volt, 0.4, 0.28, -3.67, 5.6, F + 0.037);
  stick(p, d.eroom, 0.9, 0.12, -3.3, 6.27, F + 0.004);
  louvre(p, "white", -1.75, 4.6, F + 0.004, 0.9, 0.6, 6);
  bulkhead(p, -2.2, 6.1, F);
  // end wall to the lane: hooded air intake and the shore-supply isolator
  louvre(p, "white", -4.404, 4.75, 1.4, 0.8, 0.55, 6, -Q);
  p.add("white", at(box(0.9, 0.015, 0.18, 0, 0.34, 0.075, 0, 0.5), -4.4, 4.75, 1.4, -Q));
  p.add(GALV, box(0.09, 0.5, 0.36, -4.445, 5.75, 0.86));
  p.add("dark", box(0.03, 0.14, 0.035, -4.5, 5.72, 0.98), tube([[-4.445, 5.5, 0.86], [-4.445, 5.2, 0.86], [-4.43, 4.4, 0.74], [-4.43, DECK, 0.74]], 0.022, 6, 6));
  stick(p, d.volt, 0.24, 0.17, -4.493, 5.86, 0.83, -Q);
  // cable trunking from the house roof up the leg behind it
  p.add(GALV, box(0.3, HG - 6.3, 0.09, -WB, (HG + 6.3) / 2, 0.445), box(0.3, 0.5, 0.2, -WB, 6.75, 0.5));
  for (let y = 7.6; y < HG; y += 2.3) p.add("dark", box(0.38, 0.05, 0.11, -WB, y, 0.447));
  // rooftop air conditioner with its fan grille to the lane
  p.add("white", rbox(0.95, 0.45, 0.7, 0.03, -1.7, 6.72, 1.4, 0, 0, 0, 1));
  p.add("dark", pin([-1.9, 6.74, 1.745], [-1.9, 6.74, 1.757], 0.17, 16), box(0.3, 0.3, 0.012, -1.42, 6.74, 1.752));
  p.add(GALV, new THREE.TorusGeometry(0.17, 0.012, 4, 16).translate(-1.9, 6.74, 1.76), box(0.34, 0.014, 0.012, -1.9, 6.74, 1.763), box(0.014, 0.34, 0.012, -1.9, 6.74, 1.763));
  // diesel day tank in a drip tray between the houses
  p.add("dark", box(1.2, 0.12, 1.5, -0.2, DECK + 0.06, 1.2), box(1.02, 0.05, 1.27, -0.2, 5.0, 1.2), box(1.02, 0.05, 1.27, -0.2, 4.45, 1.2));
  p.add("yellow", rbox(1.0, 1.3, 1.25, 0.1, -0.2, DECK + 0.8, 1.2, 0, 0, 0, 2));
  p.add("dark", cyl(0.05, 0.05, 0.1, -0.2, 5.43, 1.55, 10), tube([[-0.5, 5.4, 0.9], [-0.5, 5.75, 0.9], [-0.42, 5.82, 0.9], [-0.36, 5.72, 0.9]], 0.022, 6, 8));
  p.add("orange", cyl(0.065, 0.065, 0.035, -0.2, 5.52, 1.55, 10));
  p.add("glass", pin([0.12, 4.4, 1.85], [0.12, 5.2, 1.85], 0.014, 6));
  p.add(GALV, box(0.06, 0.05, 0.06, 0.12, 4.38, 1.84), box(0.06, 0.05, 0.06, 0.12, 5.22, 1.84));
  p.add("rubber", tube([[0.25, 4.3, 1.5], [0.4, 4.22, 1.55], [0.52, 4.3, 1.5]], 0.018, 5, 6));
  stick(p, d.diesel, 0.54, 0.16, -0.3, 4.75, 1.829);
  p.add(GALV, box(1.5, 0.08, 0.3, -0.2, 5.95, 0.85)); // cable tray from house to generator
  // generator set: 3.1 x 1.4 x 2.1 m louvred canopy
  const gx = 2.05;
  p.add("dark", box(3.1, 0.07, 1.36, gx, DECK + 0.035, 1.25), box(3.2, 0.04, 1.5, gx, 6.17, 1.25));
  p.add("yellow", rbox(3.1, 2.1, 1.4, 0.03, gx, 5.1, 1.25, 0, 0, 0, 1));
  for (const s of [-1, 1]) {
    const x = gx + s * 0.75;
    p.add("rubber", box(1.42, 1.84, 0.02, x, 5.1, F + 0.004));
    p.add("yellow", box(1.38, 1.8, 0.03, x, 5.1, F + 0.018));
    p.add("dark", box(0.05, 0.2, 0.03, x + 0.58, 5.0, F + 0.04));
    for (const y of [4.5, 5.7]) p.add(GALV, pin([x - 0.71, y - 0.07, F + 0.03], [x - 0.71, y + 0.07, F + 0.03], 0.018, 6));
    louvre(p, "yellow", x - 0.08, 5.5, F + 0.034, 1.0, 0.7, 7);
  }
  stick(p, d.engine, 0.9, 0.12, gx + 0.67, 4.75, F + 0.037);
  louvre(p, "yellow", 3.604, 5.1, 1.25, 1.1, 1.5, 10, Q); // radiator outlet in the end wall
  // exhaust: flexible riser, silencer on saddles, stack with a rain flap
  p.add(GALV, pin([1.1, 6.52, 1.25], [2.4, 6.52, 1.25], 0.2, 14), pin([1.02, 6.52, 1.25], [2.48, 6.52, 1.25], 0.12, 10));
  p.add("dark", box(0.06, 0.2, 0.34, 1.3, 6.28, 1.25), box(0.06, 0.2, 0.34, 2.2, 6.28, 1.25), box(0.5, 0.25, 0.6, 3.2, 6.3, 1.25));
  p.add("dark", tube([[0.8, 6.15, 1.25], [0.8, 6.4, 1.25], [0.88, 6.52, 1.25], [1.05, 6.52, 1.25]], 0.07, 8, 8), tube([[2.45, 6.52, 1.25], [2.68, 6.52, 1.25], [2.8, 6.64, 1.25], [2.8, 7.9, 1.25]], 0.07, 8, 12));
  p.add("dark", at(cyl(0.09, 0.09, 0.012, 0, 0, 0, 10), 2.8, 7.95, 1.25, 0, 0, 0.7), bar([2.8, 7.2, 1.25], [2.8, 6.19, 0.75], 0.016));
}

/** Twin girders, end ties, walkway and floodlights. Origin on the stair-side wheel
 *  line at the gantry centre, z running across the span S. */
function top(p, S, fleet) {
  const d = D, f = fleetDecal(fleet);
  for (const s of [-1, 1]) {
    const x = s * WB;
    // box girder 1.0 x 1.8 m with flange lips, trolley rail and end stops
    p.add("yellow", box(1, GD - 0.06, S + 0.9, x, HG + GD / 2, S / 2), box(1.1, 0.03, S + 0.9, x, HG + 0.015, S / 2), box(1.1, 0.03, S + 0.9, x, HG + GD - 0.015, S / 2));
    p.add("dark", box(0.07, 0.11, S + 0.6, x, HG + GD + 0.055, S / 2));
    for (const [z, g] of [[-0.3, 1], [S + 0.3, -1]]) {
      p.add("yellow", box(0.26, 0.34, 0.14, x, HG + GD + 0.17, z));
      p.add("rubber", pin([x, HG + GD + 0.22, z], [x, HG + GD + 0.22, z + g * 0.2], 0.07));
      // haunch stiffening the corner of leg and girder
      const zh = g > 0 ? 0.4 : S - 0.4;
      p.add("yellow", yz([[zh, HG], [zh + g * 1.6, HG], [zh, HG - 2]], 0.5, x));
    }
    // floodlights under the girder, switched off
    for (const z of [3.4, S / 2, S - 3.4]) {
      p.add("dark", box(0.08, 0.16, 0.08, s * 2.95, HG - 0.07, z));
      flood(p, (g) => at(g, s * 2.95, HG - 0.14, z, 0, 0, -s * 0.4));
    }
    stick(p, f, 2.4, 0.65, s * 3.81, s > 0 ? 20.4 : 19.95, 1.9, s * Q); // decals up here sit 10 mm off: they are only seen from 20 m or more
    stick(p, f, 2.4, 0.65, s * 3.81, s > 0 ? 20.4 : 19.95, S - 1.9, s * Q);
  }
  stick(p, d.maker, 6.4, 0.8, 3.81, 20.4, S / 2, Q);
  stick(p, d.swl, 1.9, 0.6, 3.81, 20.4, S / 2 + 5.2, Q);
  // end ties joining the girder ends over each wheel line
  for (const [z, g] of [[0, -1], [S, 1]]) {
    p.add("yellow", box(5.6, 1.2, 0.7, 0, HG + 1, z), box(0.05, 1.36, 0.86, -2.775, HG + 1, z), box(0.05, 1.36, 0.86, 2.775, HG + 1, z));
    stick(p, f, 2.9, 0.79, 0, HG + 1, z + g * 0.36, g < 0 ? PI : 0);
  }
  // walkway bracketed off the outside of one girder, from the stair head to the far end
  p.add(GALV, box(0.75, 0.04, S + 0.92, -4.225, WALK - 0.02, S / 2 - 0.01), box(0.012, 0.1, S + 0.92, -4.594, WALK + 0.05, S / 2 - 0.01));
  for (let k = 0; k < 7; k++) p.add("yellow", at(extrude([[-3.8, WALK - 0.04], [-4.6, WALK - 0.04], [-4.6, WALK - 0.12], [-3.8, WALK - 0.75]], 0.03), 0, 0, 0.3 + (k * (S - 0.6)) / 6));
  rails(p, [[-4.58, WALK, -0.47], [-4.58, WALK, S + 0.43], [-3.84, WALK, S + 0.43]], 1.65);
  // energy chain in its trough along the girder top, looping up to the trolley
  p.add(GALV, box(0.22, 0.03, S - 1, -3.62, HG + GD + 0.015, S / 2), box(0.012, 0.12, S - 1, -3.73, HG + GD + 0.06, S / 2));
  p.add("dark", yz([[S / 2, 21.33], [3, 21.33], ...arc(3, 21.58, 0.25, -Q, -3 * Q, 6), [ZC, 21.83], [ZC, 21.76], ...arc(3, 21.58, 0.18, -3 * Q, -Q, 6), [S / 2, 21.4]], 0.14, -3.62));
  trolley(p);
  cab(p);
  spreader(p);
}

const RT = HG + GD + 0.11; // trolley rail head, 21.41
const F0 = RT + 0.36, F1 = F0 + 0.45; // trolley frame, underside and deck
const DRUM = [[0, -1.95], [0.5, -1.95], [0.5, -1.9], [0.42, -1.9], [0.42, 1.9], [0.5, 1.9], [0.5, 1.95], [0, 1.95]];

/** Trolley: end trucks on four wheels, frame, twin hoist drums, machinery house. */
function trolley(p) {
  const ym = (F0 + F1) / 2;
  for (const s of [-1, 1]) {
    const x = s * WB;
    p.add("yellow", box(0.5, 0.45, 4.7, x, ym, ZC));
    for (const g of [-1.8, 1.8]) {
      p.add("dark", pin([x - 0.07, RT + 0.25, ZC + g], [x + 0.07, RT + 0.25, ZC + g], 0.25, 16), pin([x - s * 0.07, RT + 0.25, ZC + g], [x - s * 0.1, RT + 0.25, ZC + g], 0.29, 16));
      p.add("yellow", box(0.62, 0.2, 0.5, x, F0 - 0.04, ZC + g));
      p.add("rubber", pin([x, ym, ZC + Math.sign(g) * 2.35], [x, ym, ZC + Math.sign(g) * 2.5], 0.08));
    }
    p.add("blue", pin([x - s * 0.3, RT + 0.25, ZC + 1.8], [x - s * 0.8, RT + 0.25, ZC + 1.8], 0.11, 10)); // travel drive
    // frame: cross girders, drum bearers, rope anchor beams
    p.add("yellow", box(6.1, 0.45, 0.4, 0, ym, ZC + s * 1.5), box(0.3, 0.4, 2.6, s * 2.2, ym, ZC), box(4.1, 0.26, 0.2, 0, F0 + 0.16, ZC + s * 0.57));
    // deck plates round the drum well
    p.add(GALV, box(1.8, 0.03, 4.7, s * 2.85, F1 + 0.015, ZC), box(3.9, 0.03, 0.62, 0, F1 + 0.015, ZC + s * 2.04));
    // hoist drum with its rope wraps, on pedestal bearings
    p.add(GALV, at(lathe(DRUM, 20), 0, F1 + 0.7, ZC + s * 0.75, 0, 0, -Q));
    for (const g of [-1, 1]) {
      p.add("dark", bar([g * 1.15, F1 + 0.7, ZC + s * 0.75], [g * 1.88, F1 + 0.7, ZC + s * 0.75], 0.44, 20));
      p.add("yellow", box(0.2, 0.86, 0.45, g * 2.08, F1 + 0.43, ZC + s * 0.75));
    }
  }
  // machinery house over gearbox, motors and brakes; switchgear cabinet at the other end
  p.add("white", rbox(1.45, 2.1, 3.9, 0.04, 2.98, F1 + 1.08, ZC, 0, 0, 0, 1), rbox(1, 1.5, 2.2, 0.03, -3.05, F1 + 0.78, ZC, 0, 0, 0, 1));
  p.add("dark", box(1.55, 0.05, 4, 2.98, F1 + 2.155, ZC), box(0.012, 1.4, 0.02, -3.553, F1 + 0.78, ZC - 0.36), box(0.012, 1.4, 0.02, -3.553, F1 + 0.78, ZC + 0.36));
  louvre(p, "white", 3.708, F1 + 1.2, ZC, 1.8, 0.9, 6, Q);
  rails(p, [[-3.73, F1 + 0.03, ZC - 2.33], [3.73, F1 + 0.03, ZC - 2.33], [3.73, F1 + 0.03, ZC + 2.33], [-3.73, F1 + 0.03, ZC + 2.33], [-3.73, F1 + 0.03, ZC + 0.4]], 1.55);
  rails(p, [[-3.73, F1 + 0.03, ZC - 0.4], [-3.73, F1 + 0.03, ZC - 2.33]], 1.55);
  // boarding ladder down to the girder walkway
  for (const g of [-0.27, 0.27]) p.add(GALV, pin([-3.86, WALK + 0.1, ZC + g], [-3.86, F1 + 1.13, ZC + g], 0.022, 6));
  for (let y = WALK + 0.3; y < F1; y += 0.3) p.add(GALV, bar([-3.86, y, ZC - 0.27], [-3.86, y, ZC + 0.27], 0.014));
  // mast on the house roof: red obstruction light and anemometer
  const mx = 2.98, mz = ZC - 1.5, my = F1 + 2.18;
  p.add("dark", pin([mx, my, mz], [mx, my + 1.25, mz], 0.03), cyl(0.1, 0.1, 0.04, mx, my + 1.25, mz, 10), bar([mx, my + 0.8, mz], [mx, my + 0.8, mz + 0.45], 0.014), bar([mx, my + 0.8, mz + 0.45], [mx, my + 0.98, mz + 0.45], 0.012));
  p.add("reds", lathe([[0.085, 0], [0.09, 0.06], [0.07, 0.13], [0, 0.16]], 12).translate(mx, my + 1.29, mz));
  for (let k = 0; k < 3; k++) {
    const a = k * 2.094, q = [mx + Math.cos(a) * 0.13, my + 0.98, mz + 0.45 + Math.sin(a) * 0.13];
    p.add("dark", bar([mx, my + 0.98, mz + 0.45], q, 0.01), new THREE.SphereGeometry(0.045, 6, 4).translate(q[0], q[1], q[2]));
  }
}

/** Operator cab hung under the trolley on the stair side of the ropes, facing the spreader. */
function cab(p) {
  const zc = ZC - 3.1, y0 = 17.1, y1 = 19.4, zf = ZC - 1.9, zr = ZC - 4.3;
  p.add("white", rbox(1.7, y1 - y0, 2.4, 0.1, 0, (y0 + y1) / 2, zc, 0, 0, 0, 2));
  pane(p, 0, 18.45, zf, 1.44, 1.6); // front screen
  pane(p, 0, y0, zf - 0.6, 1.3, 0.9, 0, Q); // glazed floor
  for (const s of [-1, 1]) {
    pane(p, s * 0.85, 18.65, zc + 0.2, 1.7, 1.0, s * Q);
    pane(p, s * 0.85, 17.62, zf - 0.55, 0.8, 0.55, s * Q);
    // hangers up to the outrigger beams of the trolley
    for (const z of [zf - 0.15, zr + 0.15]) p.add("yellow", box(0.1, F0 + 0.1 - y1, 0.1, s * 0.75, (F0 + 0.1 + y1) / 2, z));
    p.add("yellow", box(0.2, 0.3, 3.7, s * 0.75, F0 + 0.2, ZC - 3.25));
    p.add("dark", rbox(0.2, 0.12, 0.18, 0.02, s * 0.5, y0 - 0.06, zf - 0.02, 0, 0, 0, 1)); // work light, off
    p.add("glass", box(0.15, 0.012, 0.13, s * 0.5, y0 - 0.123, zf - 0.02));
  }
  p.add("yellow", box(1.7, 0.2, 0.2, 0, F0 + 0.2, ZC - 5.0));
  // guard bars under the floor glass
  for (let k = -2; k <= 2; k++) p.add(GALV, bar([k * 0.28, y0 - 0.05, zf - 1.1], [k * 0.28, y0 - 0.05, zf - 0.1], 0.012));
  for (const z of [zf - 1.1, zf - 0.1]) p.add(GALV, box(1.36, 0.045, 0.03, 0, y0 - 0.028, z));
  p.add("dark", box(0.03, 0.75, 0.02, 0.3, 18.2, zf + 0.025, 0, 0, 0.5), box(0.1, 0.08, 0.05, 0.12, 17.86, zf + 0.03)); // wiper
  p.add(GALV, rbox(0.9, 0.28, 0.8, 0.03, 0, y1 + 0.14, zc - 0.5, 0, 0, 0, 1)); // roof air conditioner
  // rear door, landing and the ladder up to the trolley
  p.add("rubber", box(0.74, 1.9, 0.014, 0.3, 18.12, zr));
  p.add("white", box(0.68, 1.84, 0.03, 0.3, 18.12, zr - 0.01));
  pane(p, 0.3, 18.6, zr - 0.026, 0.4, 0.5, PI);
  p.add("dark", box(0.04, 0.16, 0.05, 0.06, 18.0, zr - 0.04));
  p.add(GALV, box(1.7, 0.04, 0.72, 0, y0 + 0.02, zr - 0.36), box(1.9, 0.03, 0.8, 0, F0 + 0.365, ZC - 4.7));
  for (const s of [-1, 1]) p.add("yellow", yz([[zr, y0], [zr - 0.7, y0], [zr, y0 - 0.5]], 0.03, s * 0.6));
  rails(p, [[0.83, y0 + 0.04, zr - 0.02], [0.83, y0 + 0.04, zr - 0.7], [-0.02, y0 + 0.04, zr - 0.7]], 0.85);
  rails(p, [[-0.83, y0 + 0.04, zr - 0.7], [-0.83, y0 + 0.04, zr - 0.02]], 0.85);
  for (const x of [-0.6, -0.14]) p.add(GALV, pin([x, y0 + 0.04, zr - 0.68], [x, F0 + 1.45, zr - 0.68], 0.022, 6));
  for (let y = y0 + 0.3; y < F0 + 0.3; y += 0.3) p.add(GALV, bar([-0.6, y, zr - 0.68], [-0.14, y, zr - 0.68], 0.014));
}

/** Telescopic 20/40 ft spreader at 40 ft, hoisted on eight falls and locked up under the trolley. */
function spreader(p) {
  const O = "orange";
  for (const s of [-1, 1]) {
    const z = ZC + s * 0.62;
    p.add(O, box(7.6, 0.44, 0.34, 0, 15.98, z)); // main beams
    stick(p, D.swl, 1.5, 0.36, -1.9, 15.98, z + s * 0.18, s > 0 ? 0 : PI);
    for (const e of [-1, 1]) {
      p.add(O, box(2.2, 0.3, 0.24, e * 4.85, 15.96, z)); // telescopic beam drawn out to 40 ft
      p.add("dark", box(0.1, 0.5, 0.4, e * 3.78, 15.98, z));
      // corner: twistlock housing and lock, two flippers folded up
      const cx = e * 5.99, cz = ZC + s * 1.13;
      p.add(O, box(0.32, 0.24, 0.28, cx, 15.67, cz - s * 0.04));
      p.add("dark", cyl(0.03, 0.055, 0.1, cx, 15.46, cz, 8));
      p.add("yellow", box(0.04, 0.62, 0.26, cx + e * 0.26, 16.4, cz - s * 0.03, 0, 0, -e * 0.4), box(0.26, 0.62, 0.04, cx - e * 0.02, 16.4, cz + s * 0.2, 0, s * 0.4, 0));
      p.add("dark", pin([cx + e * 0.15, 16.14, cz - s * 0.18], [cx + e * 0.15, 16.14, cz + s * 0.12], 0.035, 6), pin([cx - e * 0.17, 16.14, cz + s * 0.1], [cx + e * 0.13, 16.14, cz + s * 0.1], 0.035, 6));
      // head block: sheave between cheeks, a fall from the drum and a fall to the dead end
      const hx = e * 1.6, hz = ZC + s * 0.87;
      p.add("dark", pin([hx - 0.04, 17.05, hz], [hx + 0.04, 17.05, hz], 0.3, 16), cyl(0.07, 0.07, 0.18, hx, 16.18, z, 8));
      for (const g of [-1, 1]) p.add("yellow", box(0.03, 0.74, 0.64, hx + g * 0.075, 17.0, hz));
      p.add("dark", bar([hx, 17.05, hz + s * 0.3], [hx, F1 + 0.7, hz + s * 0.3], 0.016, 5), bar([hx, 17.05, hz - s * 0.3], [hx, F0 + 0.04, hz - s * 0.3], 0.016, 5), box(0.08, 0.26, 0.08, hx, F0 - 0.1, hz - s * 0.3));
      // storm lock bar from the trolley frame down to the head block
      p.add("white", pin([e * 0.9, 16.8, ZC + s * 0.25], [e * 0.9, F0 + 0.04, ZC + s * 0.57], 0.04, 8));
      p.add(O, box(0.14, 0.12, 0.14, e * 0.9, 16.82, ZC + s * 0.25));
    }
  }
  for (const e of [-1, 1]) p.add(O, box(0.34, 0.42, 2.44, e * 5.97, 15.97, ZC)); // end beams
  for (const x of [-3.6, -1.8, 0, 1.8, 3.6]) p.add(O, box(0.3, 0.38, 0.9, x, 15.98, ZC));
  for (const e of [-1, 1]) p.add("yellow", box(0.36, 0.45, 2.5, e * 1.6, 16.56, ZC));
  p.add("yellow", box(3.2, 0.4, 0.6, 0, 16.56, ZC));
  p.add("blue", rbox(1, 0.36, 0.7, 0.04, 2.75, 16.38, ZC, 0, 0, 0, 1)); // hydraulic power pack
  // cable basket on the head block and the umbilical coming down into it
  p.add(GALV, twoSided(lathe([[0.36, 16.76], [0.46, 17.3]], 12)).translate(0, 0, ZC));
  p.add("rubber", tube([[0.25, F0 + 0.05, ZC], [0.32, 20, ZC + 0.1], [0.2, 18.2, ZC - 0.05], [0.1, 16.9, ZC]], 0.03, 5, 8));
}

/** An ODEMARK rubber-tyred gantry straddling yard block `block`, parked at x and pinned
 *  down for the storm. Returns its collision boxes. */
export function buildRtg(P, x, block, { fleet = "RTG 04" } = {}) {
  const z0 = BLOCKS[block].z0 - 1.7, z1 = BLOCKS[block].z1 + 1.7; // wheel lines, in the lanes
  decals();
  P.group(x, z1, 0, (p) => sideFrame(p, fleet, true)); // power side
  P.group(x, z0, PI, (p) => sideFrame(p, fleet, false)); // stair side
  P.group(x, z0, 0, (p) => top(p, z1 - z0, fleet));
  const out = [solid(x, z0 - 0.085, 5.7, 0.535), solid(x, z1 + 0.085, 5.7, 0.535)]; // bogies and sill
  for (const s of [-1, 1]) out.push(solid(x + s * WB, z0 - 0.85, 0.12, 0.26), solid(x + s * WB, z1 + 0.85, 0.12, 0.26)); // tie-downs
  out.push(solid(x + 0.35, z0 - 1.32, 0.3, 0.08), solid(x - 4.15, z1 + 2.79, 0.3, 0.08)); // ladder feet
  return out;
}

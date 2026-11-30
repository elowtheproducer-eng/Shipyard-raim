/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// A small modelling kit for the yard's equipment. Every machine is built in
// code from these primitives into named buckets, one bucket per material, and
// each bucket is merged into a single mesh, so a detailed tractor costs no
// more draw calls than a box.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const V = (a, b, c) => new THREE.Vector3(a, b, c);
const euler = (rx, ry, rz) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, "YXZ"));

/** A box centred on (x, y, z), turned ry about the vertical, then rx, rz. */
export function box(w, h, d, x, y, z, ry = 0, rx = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  return g.applyMatrix4(euler(rx, ry, rz).setPosition(x, y, z));
}
/** A box with rounded edges of radius r (pressed panels, cabs, tanks). */
export function rbox(w, h, d, r, x, y, z, ry = 0, rx = 0, rz = 0, seg = 3) {
  const g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2));
  return g.applyMatrix4(euler(rx, ry, rz).setPosition(x, y, z));
}
/** An upright cylinder or cone standing on y: radius r0 at the foot, r1 on top. */
export function cyl(r0, r1, h, x, y, z, seg = 16, open = false) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, open);
  return g.translate(x, y + h / 2, z);
}
/** A round bar from a to b (Vector3). */
export function rod(a, b, r, seg = 8, r1 = r) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r, len, seg, 1);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize());
  return g.applyMatrix4(new THREE.Matrix4().compose(a, q, V(1, 1, 1)));
}
/** A rectangular beam from a to b, w across and d deep. */
export function beam(a, b, w, d = w) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.BoxGeometry(w, len, d);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize());
  return g.applyMatrix4(new THREE.Matrix4().compose(a, q, V(1, 1, 1)));
}
/** A hose, cable or bent pipe through points [[x, y, z], ...]. */
export function tube(points, r, seg = 6, steps = 0, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => V(p[0], p[1], p[2])), closed, "centripetal");
  return new THREE.TubeGeometry(curve, steps || Math.max(8, points.length * 6), r, seg, closed);
}
/** A turned part: profile [[radius, y], ...] spun about the vertical axis. */
export function lathe(profile, seg = 24) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}
/** A flat outline [[x, y], ...] pushed `depth` along z, centred on z = 0. */
export function extrude(outline, depth, holes = []) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 8 });
  return g.translate(0, 0, -depth / 2);
}
/** Move a geometry: turn it (rx, ry, rz in YXZ order), then put it at (x, y, z). */
export function at(g, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
  return g.applyMatrix4(euler(rx, ry, rz).setPosition(x, y, z));
}
/** Both faces of an open surface (a dish, a guard, a flap), for one-sided materials. */
export function twoSided(g) {
  const src = g.index ? g.toNonIndexed() : g;
  const back = src.clone();
  const p = back.attributes.position, n = back.attributes.normal;
  for (let i = 0; i < p.count; i += 3) {
    const bx = p.getX(i + 1), by = p.getY(i + 1), bz = p.getZ(i + 1);
    p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
    p.setXYZ(i + 2, bx, by, bz);
    if (n) {
      const nx = n.getX(i + 1), ny = n.getY(i + 1), nz = n.getZ(i + 1);
      n.setXYZ(i + 1, n.getX(i + 2), n.getY(i + 2), n.getZ(i + 2));
      n.setXYZ(i + 2, nx, ny, nz);
    }
  }
  if (n) for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  for (const k of Object.keys(src.attributes)) if (k !== "position" && k !== "normal") (src.deleteAttribute(k), back.deleteAttribute(k));
  return mergeGeometries([src, back], false);
}
/** A tyre on its rim, axle along z, centred on the origin, outer face toward
 *  +z: grooved tread, rounded shoulders, a dished steel rim with hand holes,
 *  hub and wheel nuts. Returns { rubber, rim, dark } (lists of geometry). */
export function wheel(R, width, { rimR = R * 0.56, nuts = 10, dish = width * 0.28, holes = 5 } = {}) {
  const w2 = width / 2, sh = Math.min(R * 0.12, w2 * 0.45), gd = R * 0.022;
  // tread with three grooves, shoulders, sidewalls down to the bead
  const prof = [[rimR, -w2 * 0.8], [R - sh * 1.8, -w2], [R - sh * 0.4, -w2 * 0.93], [R, -w2 * 0.68]];
  for (const g of [-0.38, 0, 0.38]) {
    const c = g * w2;
    prof.push([R, c - w2 * 0.09], [R - gd, c - w2 * 0.055], [R - gd, c + w2 * 0.055], [R, c + w2 * 0.09]);
  }
  prof.push([R, w2 * 0.68], [R - sh * 0.4, w2 * 0.93], [R - sh * 1.8, w2], [rimR, w2 * 0.8]);
  const tyre = twoSided(lathe(prof, 32)).rotateX(Math.PI / 2);
  const zOut = w2 * 0.8, zDisc = zOut - dish;
  const zc = (g, z) => g.rotateX(Math.PI / 2).translate(0, 0, z);
  const rim = [];
  // rim lip, the dish running in from it, and the wheel disc
  rim.push(new THREE.TorusGeometry(rimR * 0.985, width * 0.03, 6, 28).translate(0, 0, zOut));
  rim.push(twoSided(new THREE.CylinderGeometry(rimR * 0.97, rimR * 0.9, dish, 28, 1, true)).rotateX(Math.PI / 2).translate(0, 0, zOut - dish / 2));
  rim.push(zc(new THREE.CylinderGeometry(rimR * 0.91, rimR * 0.91, width * 0.05, 28), zDisc - width * 0.025));
  // inner side closed with a plain disc
  rim.push(zc(new THREE.CylinderGeometry(rimR * 0.97, rimR * 0.97, width * 0.04, 20), -zOut));
  // hub with its cap, and the ring of wheel nuts
  rim.push(zc(new THREE.CylinderGeometry(rimR * 0.3, rimR * 0.36, dish * 0.75, 16), zDisc + dish * 0.375));
  rim.push(zc(new THREE.CylinderGeometry(rimR * 0.17, rimR * 0.22, dish * 0.3, 12), zDisc + dish * 0.9));
  for (let k = 0; k < nuts; k++) {
    const a = (k / nuts) * Math.PI * 2;
    rim.push(zc(new THREE.CylinderGeometry(rimR * 0.045, rimR * 0.045, width * 0.07, 6), zDisc + width * 0.035).translate(Math.cos(a) * rimR * 0.5, Math.sin(a) * rimR * 0.5, 0));
  }
  // hand holes read as dark ovals in the disc
  const dark = [];
  for (let k = 0; k < holes; k++) {
    const a = ((k + 0.5) / holes) * Math.PI * 2;
    const h = zc(new THREE.CylinderGeometry(rimR * 0.11, rimR * 0.11, 0.004, 12), zDisc + 0.003);
    h.scale(1.5, 1, 1).rotateZ(a + Math.PI / 2).translate(Math.cos(a) * rimR * 0.73, Math.sin(a) * rimR * 0.73, 0);
    dark.push(h);
  }
  return { rubber: [tyre], rim, dark };
}

/** Named buckets of geometry, one per material. */
export class Parts {
  constructor() {
    this.buckets = new Map();
  }
  /** Add geometries (or arrays of them) to a bucket. */
  add(name, ...items) {
    let list = this.buckets.get(name);
    if (!list) this.buckets.set(name, (list = []));
    for (const it of items.flat(Infinity)) if (it) list.push(it);
    return this;
  }
  /** Everything added inside fn is turned by ry and moved to (x, z). */
  group(x, z, ry, fn) {
    const sub = new Parts();
    fn(sub);
    const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z);
    for (const [name, list] of sub.buckets) this.add(name, list.map((g) => g.applyMatrix4(m)));
    return this;
  }
  triangles() {
    let n = 0;
    for (const list of this.buckets.values()) for (const g of list) n += (g.index ? g.index.count : g.attributes.position.count) / 3;
    return Math.round(n);
  }
  /** One merged geometry per bucket (position, normal and, for decals, uv).
   *  Indexed: a part keeps the vertices its faces share, which is about half
   *  the vertex work of handing the card three corners per triangle. */
  merged() {
    const out = new Map();
    for (const [name, list] of this.buckets) {
      if (!list.length) continue;
      const keepUv = name === "decal";
      for (const g of list) {
        for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && !(keepUv && k === "uv")) g.deleteAttribute(k);
        if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
      }
      out.set(name, mergeGeometries(list, false));
    }
    return out;
  }
}

// ---- decals: plates, labels and hazard stripes painted on one shared sheet ----
const SHEET = 2048;
let sheet = null;
function sheetState() {
  if (!sheet) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SHEET;
    sheet = { canvas, ctx: canvas.getContext("2d"), x: 0, y: 0, row: 0, texture: null };
  }
  return sheet;
}
/** The decal sheet as a texture (made on first use). */
export function decalTexture() {
  const s = sheetState();
  if (!s.texture) {
    s.texture = new THREE.CanvasTexture(s.canvas);
    s.texture.colorSpace = THREE.SRGBColorSpace;
    s.texture.anisotropy = 8;
  }
  s.texture.needsUpdate = true;
  return s.texture;
}
/**
 * Paint a decal and get a quad for it. `w` x `h` is its size in metres,
 * `px` its width in sheet pixels, and paint(ctx, pw, ph) draws it with the
 * 2D canvas API in a pw x ph box at the origin. The quad lies in the XY plane
 * facing +z, centred on the origin: move it with at() and add it to the
 * "decal" bucket, 2 to 4 mm off the surface it sits on.
 */
export function decal(w, h, px, paint) {
  const s = sheetState();
  const pw = Math.max(8, Math.round(px)), ph = Math.max(8, Math.round((px * h) / w));
  if (s.x + pw + 2 > SHEET) (s.x = 0), (s.y += s.row + 2), (s.row = 0);
  if (s.y + ph + 2 > SHEET) throw new Error("decal sheet is full");
  const x0 = s.x + 1, y0 = s.y + 1;
  s.ctx.save();
  s.ctx.translate(x0, y0);
  s.ctx.beginPath();
  s.ctx.rect(0, 0, pw, ph);
  s.ctx.clip();
  paint(s.ctx, pw, ph);
  s.ctx.restore();
  s.x += pw + 2;
  s.row = Math.max(s.row, ph);
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (x0 + uv.getX(i) * pw) / SHEET, 1 - (y0 + (1 - uv.getY(i)) * ph) / SHEET);
  }
  return g;
}
/** Diagonal hazard stripes for a decal's paint callback. */
export function hazard(ctx, w, h, a = "#d9a514", b = "#161616", pitch = h) {
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = b;
  for (let x = -h; x < w + h; x += pitch) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + pitch * 0.5, h);
    ctx.lineTo(x + pitch * 0.5 + h, 0);
    ctx.lineTo(x + h, 0);
    ctx.fill();
  }
}

/** An upright box a walking body can't enter: centre, half sizes along its own
 *  x and z, and its turn about the vertical. */
export function solid(cx, cz, hx, hz, ry = 0) {
  return { cx, cz, hx, hz, ry };
}
/** The same thing from a local box [x0, x1] x [z0, z1] of something placed at
 *  (x, z) and turned ry with makeRotationY. */
export function solidLocal(x, z, ry, x0, x1, z0, z1) {
  const lx = (x0 + x1) / 2, lz = (z0 + z1) / 2;
  const c = Math.cos(ry), s = Math.sin(ry);
  return { cx: x + lx * c + lz * s, cz: z - lx * s + lz * c, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, ry };
}

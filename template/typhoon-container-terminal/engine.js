/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// Pure maths for the terminal, with no page or three.js access, so it runs
// in Node tests: ISO 6346 container codes, the yard grid and the storm clock.

// ISO 6346 letter values: A=10 and up, skipping multiples of 11.
const LETTER = {};
{
  let v = 10;
  for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
    if (v % 11 === 0) v++;
    LETTER[ch] = v++;
  }
}

/** Check digit for the first ten characters of a container code
 *  (owner code, category letter, six-digit serial). */
export function checkDigit(code10) {
  if (!/^[A-Z]{4}[0-9]{6}$/.test(code10)) throw new Error(`not an ISO 6346 prefix: ${code10}`);
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = code10[i];
    const val = /[0-9]/.test(ch) ? Number(ch) : LETTER[ch];
    sum += val * 2 ** i;
  }
  return (sum % 11) % 10;
}

/** A freight container code: owner (3 letters) + U, serial, check digit. */
export function containerCode(owner, serial) {
  const s = String(serial).padStart(6, "0");
  return { owner: `${owner}U`, serial: s, check: checkDigit(`${owner}U${s}`) };
}

/** True when a full 11-character code carries the right check digit. */
export function validCode(code) {
  const c = code.replace(/\s+/g, "").toUpperCase();
  return /^[A-Z]{4}[0-9]{7}$/.test(c) && checkDigit(c.slice(0, 10)) === Number(c[10]);
}

// Yard grid: blocks along X either side of a 12 m cross aisle.
export const FT40 = { L: 12.192, W: 2.438, H: 2.591 };
export const HC = 2.896;
export const AISLE = { x0: -6, x1: 6 };
export const BAY_PITCH = 12.8;
export const BAYS_PER_SIDE = 6;

/** Centre x of bay i (0 next to the aisle) on side -1 (west) or +1 (east). */
export function bayX(side, i) {
  return side * (AISLE.x1 + 0.2 + i * BAY_PITCH + FT40.L / 2);
}

/** Painted slot number (1..12, west to east) for a bay. */
export function bayNumber(side, i) {
  return side < 0 ? BAYS_PER_SIDE - i : BAYS_PER_SIDE + 1 + i;
}

/** Thunder delay in seconds for a strike d km away (sound at 343 m/s). */
export function thunderDelay(km) {
  return (km * 1000) / 343;
}

// ---- solids: what a walking body can't pass through ----
// Every solid is an upright box that may be turned about the vertical:
// { cx, cz, hx, hz, ry } (ry as in THREE's makeRotationY). A plain
// { x0, x1, z0, z1 } box is accepted too.

/** Normalise a collision box and precompute what the tests need. */
export function toSolid(b) {
  const o = b.cx === undefined ? { cx: (b.x0 + b.x1) / 2, cz: (b.z0 + b.z1) / 2, hx: (b.x1 - b.x0) / 2, hz: (b.z1 - b.z0) / 2, ry: 0 } : b;
  const ry = o.ry || 0;
  return { cx: o.cx, cz: o.cz, hx: o.hx, hz: o.hz, ry, c: Math.cos(ry), s: Math.sin(ry), reach: Math.hypot(o.hx, o.hz) };
}

/** Move a body of radius r at p = { x, z } out of every solid it overlaps.
 *  Returns true when it had to move. */
export function pushOut(p, solids, r = 0.38) {
  let moved = false;
  // twice, so a body squeezed into the corner between two solids clears both
  for (let pass = 0; pass < 2; pass++) {
    let hit = false;
    for (const b of solids) {
      const wx = p.x - b.cx, wz = p.z - b.cz;
      if (Math.abs(wx) > b.reach + r || Math.abs(wz) > b.reach + r) continue;
      // into the box's own frame (the inverse of makeRotationY)
      let lx = wx * b.c - wz * b.s, lz = wx * b.s + wz * b.c;
      const qx = Math.max(-b.hx, Math.min(lx, b.hx)), qz = Math.max(-b.hz, Math.min(lz, b.hz));
      const dx = lx - qx, dz = lz - qz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      hit = moved = true;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        lx = qx + (dx / d) * r;
        lz = qz + (dz / d) * r;
      } else {
        // inside: out through the nearest face
        const ex = b.hx - Math.abs(lx), ez = b.hz - Math.abs(lz);
        if (ex < ez) lx = (lx < 0 ? -1 : 1) * (b.hx + r);
        else lz = (lz < 0 ? -1 : 1) * (b.hz + r);
      }
      p.x = b.cx + lx * b.c + lz * b.s;
      p.z = b.cz - lx * b.s + lz * b.c;
    }
    if (!hit) break;
  }
  return moved;
}

/** Gap in metres from (x, z) to the nearest solid's surface, negative inside one. */
export function gapTo(solids, x, z) {
  let best = Infinity;
  for (const b of solids) {
    const wx = x - b.cx, wz = z - b.cz;
    const lx = Math.abs(wx * b.c - wz * b.s) - b.hx, lz = Math.abs(wx * b.s + wz * b.c) - b.hz;
    const d = lx > 0 || lz > 0 ? Math.hypot(Math.max(lx, 0), Math.max(lz, 0)) : Math.max(lx, lz);
    if (d < best) best = d;
  }
  return best;
}

// ---- baked shadows: the rules the page draws into its shadow maps ----

/** Points across a lamp head: a sunflower pattern on a level disc of the
 *  given radius, as [dx, dz] offsets from its centre. */
export function headPoints(count, radius) {
  const out = [];
  for (let k = 0; k < count; k++) {
    const r = radius * Math.sqrt((k + 0.5) / count), a = k * 2.399963;
    out.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return out;
}

/**
 * Height below which the column at (x, z) lies in a box's shadow from a lamp
 * at { x, y, z }; 0 when nothing stands in the way. boxes: { x0, x1, z0, z1, h }
 * standing on the ground. Walking from the column toward the lamp, a roof of
 * height h met a share s of the way hides everything under
 * (h - s * lamp.y) / (1 - s), and the first roof edge met is the one that counts.
 */
export function shadowCeiling(boxes, lamp, x, z) {
  const dx = lamp.x - x, dz = lamp.z - z;
  let best = 0;
  for (const b of boxes) {
    let s0 = 0, s1 = 1;
    for (const [o, d, lo, hi] of [[x, dx, b.x0, b.x1], [z, dz, b.z0, b.z1]]) {
      if (Math.abs(d) < 1e-9) {
        if (o < lo || o > hi) s1 = -1;
        continue;
      }
      const a = (lo - o) / d, c = (hi - o) / d;
      s0 = Math.max(s0, Math.min(a, c));
      s1 = Math.min(s1, Math.max(a, c));
    }
    if (s0 >= s1 || s0 >= 1) continue;
    best = Math.max(best, (b.h - s0 * lamp.y) / (1 - s0));
  }
  return Math.max(0, best);
}

// ---------- corrugation ----------
// The wall profile of an ISO box: outer flat, slope in, groove floor, slope
// out. One pitch, in metres along the wall and metres of depth (negative is
// into the box).
export const CORRUGATION = {
  pitch: 0.278,
  depth: 0.036,
  profile: [[0, 0], [0.072, 0], [0.139, -0.036], [0.209, -0.036], [0.278, 0]],
};

/** The numbers the flat-walled boxes need to shade that profile: where the
 *  groove opens (x1), where its floor runs (x2 to x3), and the unit normals of
 *  its two slopes as [along the wall, out of the wall]. */
export function corrugationFaces() {
  const { pitch, depth: D, profile } = CORRUGATION;
  const [, [x1], [x2], [x3]] = profile;
  const near = Math.hypot(x2 - x1, D), far = Math.hypot(pitch - x3, D);
  return { pitch, D, x1, x2, x3, open: pitch - x1, down: [D / near, (x2 - x1) / near], up: [-D / far, (pitch - x3) / far] };
}

/** What a pixel sees of a corrugated wall drawn on a flat panel.
 *
 *  A sight line enters the wall's outer plane at x and drifts sideways by
 *  `drift` metres for each metre it goes in. Over an outer flat it stops
 *  there. Over the groove it lands on the slope behind it, the floor, or the
 *  slope ahead, and which one depends only on where it came in: the first
 *  `ld` metres of the opening see the near slope, the last `lu` the far
 *  slope, the middle the floor. So the normal seen is piecewise constant in
 *  x, and its average over a pixel `w` metres wide has a closed form.
 *  Returns that average as [along the wall, out of the wall], not normalised.
 *  The container shader carries the same three lines (boxes.js). */
export function corrugationSeen(x, w, drift) {
  const { pitch, D, x1, x2, x3, open, down, up } = corrugationFaces();
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const ld = clamp(x2 - x1 - drift * D, 0, open);
  const lu = clamp(pitch - x3 + drift * D, 0, open);
  const G = (r) => {
    const d = clamp(r - x1, 0, ld), u = clamp(r - (pitch - lu), 0, lu);
    return [down[0] * d + up[0] * u, r - d - u + down[1] * d + up[1] * u];
  };
  const F = (v) => {
    const k = Math.floor(v / pitch), whole = G(pitch), part = G(v - k * pitch);
    return [k * whole[0] + part[0], k * whole[1] + part[1]];
  };
  const a = F(x + w / 2), b = F(x - w / 2);
  return [(a[0] - b[0]) / w, (a[1] - b[1]) / w];
}

// ---- the lens, and the shake that builds a sharp picture over a few frames ----
/** The action cam's barrel distortion: how hard the polynomial bends. */
export const LENS_K = 0.85;

/** What the distortion is divided by so the picture's corners stay in the
 *  corners. It is also how many times larger the picture's centre is drawn
 *  than the scene behind it: 2.11 at 16:9. */
export function lensFill(aspect, k = LENS_K) {
  const corner = (aspect * aspect + 1) / 4;
  return 1 + k * corner + 0.25 * k * corner * corner;
}

/** Picture to scene. Both are measured from the centre in picture heights. */
export function lensDistort(x, y, aspect, k = LENS_K) {
  const r2 = x * x + y * y;
  const f = (1 + k * r2 + 0.25 * k * r2 * r2) / lensFill(aspect, k);
  return [x * f, y * f];
}

/** Scene to picture: the inverse, by Newton's method. It starts above the
 *  root, where the curve is convex, so no step overshoots. */
export function lensUndistort(x, y, aspect, k = LENS_K) {
  const rd = Math.hypot(x, y);
  if (rd < 1e-12) return [x * lensFill(aspect, k), y * lensFill(aspect, k)];
  const t = rd * lensFill(aspect, k);
  let r = Math.min(t, (t / (0.25 * k)) ** 0.2);
  for (let i = 0; i < 6; i++) {
    const q = r * r;
    r -= (r * (1 + k * q + 0.25 * k * q * q) - t) / (1 + 3 * k * q + 1.25 * k * q * q);
  }
  return [(x * r) / rd, (y * r) / rd];
}

/** Halton point i (from 1) in base b: 1/2, 1/4, 3/4, 1/8 ... in base 2. */
export function halton(i, b) {
  let f = 1, v = 0;
  for (; i > 0; i = Math.floor(i / b)) {
    f /= b;
    v += f * (i % b);
  }
  return v;
}

/** Where inside its pixel each frame's scene is drawn, as n offsets between
 *  -0.5 and 0.5. Four is the rotated grid a graphics card's own 4x pattern
 *  uses; any other count walks the Halton (2, 3) sequence, which fills a
 *  pixel evenly however many frames have gone by. One means no shake. */
export function shakeOffsets(n) {
  if (n <= 1) return [[0, 0]];
  if (n === 4) return [[-0.125, -0.375], [0.375, -0.125], [-0.375, 0.125], [0.125, 0.375]];
  return Array.from({ length: n }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);
}

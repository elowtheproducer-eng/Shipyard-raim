/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// The visitor is the camera: an action cam strapped to the chest of someone
// walking the yard. Keyboard, mouse, touch and gamepad move the body; the
// camera rides on it with the step bounce, torso sway and the wind shoving
// at it, so it never moves like a floating game camera. A gamepad (an Xbox
// pad, or any the browser maps as standard) needs no mouse: its A button or
// either stick takes over from the walk the page plays by itself. In a
// headset (main.js, "the headset") the body is the visitor's own and this
// file only says where a step may go (stepTo, free, clearance).
import * as THREE from "three";
import { QUAY_Z } from "./structures.js";
import { toSolid, pushOut, gapTo } from "./engine.js";

export const EYE = 1.42; // chest-strap height of a 1.80 m person

// Six fixed lookdev frames: [position, look-at]. Every round of the lookdev
// renders exactly these, so rounds compare like for like.
export const SHOTS = [
  { name: "lane canyon", pos: [34, EYE, -5.2], look: [-10, -0.9, -6.6], roll: -0.06 },
  { name: "door end", pos: [3.4, EYE, -16.6], look: [6.2, 0.96, -19.2], roll: 0.075 },
  { name: "along the quay to the crane", pos: [-110, EYE, -56], look: [10, 22.5, -56], roll: -0.045 },
  { name: "mast up the aisle", pos: [3.5, EYE, -30], look: [0, 4.5, 21.3], roll: 0.055 },
  { name: "reefer row", pos: [-20, EYE, 22.2], look: [-40, 0.65, 26], roll: -0.07 },
  { name: "apron wide", pos: [-62, EYE, -56], look: [30, 4.2, -30], roll: 0.05 },
];

// The walk the page plays until someone takes over, and the capture path.
const PATH = [
  [40, -4.6],
  [28, -5.6],
  [16, -6.6],
  [7.5, -6.8],
  [3.4, -10.5],
  [3.2, -18],
];

function smoothNoise(t, seed) {
  // sum of incommensurate sines, cheap and repeatable
  return (
    Math.sin(t * 1.13 + seed) * 0.5 +
    Math.sin(t * 2.71 + seed * 1.7) * 0.3 +
    Math.sin(t * 5.37 + seed * 2.3) * 0.2
  );
}

/** onEngage: called when a gamepad takes over from the walk the page plays. */
export function createPlayer({ camera, canvas, colliders, storm, calm = false, onEngage = null }) {
  const pos = new THREE.Vector3(PATH[0][0], 0, PATH[0][1]);
  let yaw = Math.PI / 2, pitch = -0.03; // facing -x (down the lane)
  let yawS = yaw, pitchS = pitch;
  let speed = 0, phase = 0;
  let engaged = false;
  let shot = null;
  const keys = new Set();
  const move = new THREE.Vector2();
  const look = new THREE.Vector2();
  const touch = { move: null, look: null };

  // ---- input ----
  addEventListener("keydown", (e) => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    keys.add(e.code);
  });
  addEventListener("keyup", (e) => keys.delete(e.code));
  addEventListener("blur", () => keys.clear());
  canvas.addEventListener("mousemove", (e) => {
    if (document.pointerLockElement === canvas || (e.buttons & 1 && engaged)) {
      look.x += e.movementX;
      look.y += e.movementY;
    }
  });
  const tp = (t) => ({ x: t.clientX, y: t.clientY, id: t.identifier });
  canvas.addEventListener(
    "touchstart",
    (e) => {
      for (const t of e.changedTouches) {
        if (t.clientX < innerWidth * 0.45 && !touch.move) touch.move = { ...tp(t), ox: t.clientX, oy: t.clientY };
        else if (!touch.look) touch.look = tp(t);
      }
    },
    { passive: true },
  );
  canvas.addEventListener(
    "touchmove",
    (e) => {
      for (const t of e.changedTouches) {
        if (touch.move && t.identifier === touch.move.id) {
          touch.move.x = t.clientX;
          touch.move.y = t.clientY;
        } else if (touch.look && t.identifier === touch.look.id) {
          look.x += (t.clientX - touch.look.x) * 2.2;
          look.y += (t.clientY - touch.look.y) * 2.2;
          touch.look.x = t.clientX;
          touch.look.y = t.clientY;
        }
      }
    },
    { passive: true },
  );
  const endTouch = (e) => {
    for (const t of e.changedTouches) {
      if (touch.move && t.identifier === touch.move.id) touch.move = null;
      if (touch.look && t.identifier === touch.look.id) touch.look = null;
    }
  };
  canvas.addEventListener("touchend", endTouch);
  canvas.addEventListener("touchcancel", endTouch);

  const solids = colliders.map(toSolid);
  const collide = (p, r = 0.38) => {
    pushOut(p, solids, r);
    p.z = Math.max(QUAY_Z + 1.2, Math.min(70, p.z));
    p.x = Math.max(-190, Math.min(190, p.x));
  };
  const clearance = (x, z) => gapTo(solids, x, z);
  const probe = new THREE.Vector3();
  // a gamepad's say: a stick off its rest, or A pressed
  const padSays = (pad) => pad.axes.some((v) => Math.abs(v) > 0.3) || !!pad.buttons[0]?.pressed;

  const pathAt = (u) => {
    // u in [0,1] along PATH, Catmull-Rom
    const n = PATH.length - 1;
    const f = Math.min(n - 1e-6, Math.max(0, u * n));
    const i = Math.floor(f), t = f - i;
    const p0 = PATH[Math.max(0, i - 1)], p1 = PATH[i], p2 = PATH[i + 1], p3 = PATH[Math.min(n, i + 2)];
    const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
    return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])];
  };

  const tmpQ = new THREE.Quaternion();
  const eul = new THREE.Euler(0, 0, 0, "YXZ");
  let gustNow = 0;
  return {
    get gust() {
      return gustNow;
    },
    get speed() {
      return speed;
    },
    get stepPhase() {
      return phase;
    },
    get engaged() {
      return engaged;
    },
    /** Whether a key, a thumb or a gamepad stick is moving the body now. */
    get active() {
      if (keys.size > 0 || touch.move || touch.look) return true;
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const pad of pads) if (pad && pad.axes.some((v) => Math.abs(v) > 0.15)) return true;
      return false;
    },
    get position() {
      return pos;
    },
    get yaw() {
      return yaw;
    },
    engage() {
      engaged = true;
      shot = null;
    },
    /** Turn the body to face a heading (radians, 0 looks down -z). */
    face(y) {
      yaw = yawS = y;
    },
    /** Stand the body at (x, z), pushed clear of anything there. */
    place(x, z) {
      pos.set(x, 0, z);
      collide(pos);
    },
    /** For a headset: how far a step from (x0, z0) toward (x1, z1) gets,
     *  taken in pieces of 10 cm, each pushed clear of every solid and kept
     *  inside the yard (so a step along a wall slides on it). Written into
     *  `out` ([x, z]); nothing is made. */
    stepTo(x0, z0, x1, z1, out) {
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.1));
      probe.set(x0, 0, z0);
      for (let i = 0; i < n; i++) {
        probe.x += (x1 - x0) / n;
        probe.z += (z1 - z0) / n;
        collide(probe);
      }
      out[0] = probe.x;
      out[1] = probe.z;
      return out;
    },
    /** clear(), making nothing (for a headset's every frame). */
    free(x, z) {
      probe.set(x, 0, z);
      collide(probe);
      return Math.hypot(probe.x - x, probe.z - z) < 1e-6;
    },
    /** Would a body standing at (x, z) be pushed out of anything? */
    clear(x, z) {
      const p = new THREE.Vector3(x, 0, z);
      collide(p);
      return Math.hypot(p.x - x, p.z - z) < 1e-6;
    },
    /** How far the walk the page plays by itself stays from every solid:
     *  the smallest gap in metres over n samples of the path. */
    pathClearance(n = 240) {
      let least = Infinity;
      for (let i = 0; i <= n; i++) {
        const [x, z] = pathAt(i / n);
        least = Math.min(least, clearance(x, z));
      }
      return least;
    },
    /** Gap from (x, z) to the nearest solid, negative inside one. */
    clearance,
    /** How hard the wind gusts at time t, 0..1 (for a headset, whose body
     *  update() does not move). */
    gustAt: (t) => Math.max(0, smoothNoise(t * 0.33, 11)) * storm,
    /** A fixed lookdev shot: an index into SHOTS, or { pos, look, roll }. */
    setShot(i) {
      shot = typeof i === "object" ? i : SHOTS[i] ?? null;
    },
    /** Advance the body and place the camera. t is stage time. */
    update(dt, t, duration) {
      if (shot) {
        camera.position.set(...shot.pos);
        camera.up.set(0, 1, 0);
        camera.lookAt(...shot.look);
        // a chest mount never sits level, and the wind still leans on it
        camera.rotateZ(shot.roll || 0);
        const g = storm * 0.004;
        camera.rotateZ(smoothNoise(t * 1.6, 3) * g);
        camera.rotateX(smoothNoise(t * 1.9, 7) * g * 0.6);
        return;
      }
      let mx = 0, mz = 0, run = false;
      if (!engaged && navigator.getGamepads) {
        for (const pad of navigator.getGamepads()) {
          if (!pad || !padSays(pad)) continue;
          engaged = true;
          shot = null;
          onEngage?.();
          break;
        }
      }
      if (engaged) {
        if (keys.has("KeyW") || keys.has("ArrowUp")) mz += 1;
        if (keys.has("KeyS") || keys.has("ArrowDown")) mz -= 1;
        if (keys.has("KeyA") || keys.has("ArrowLeft")) mx -= 1;
        if (keys.has("KeyD") || keys.has("ArrowRight")) mx += 1;
        run = keys.has("ShiftLeft") || keys.has("ShiftRight");
        if (touch.move) {
          const dx = (touch.move.x - touch.move.ox) / 60, dy = (touch.move.y - touch.move.oy) / 60;
          mx += Math.max(-1, Math.min(1, dx));
          mz -= Math.max(-1, Math.min(1, dy));
          run = Math.hypot(dx, dy) > 1.4;
        }
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        for (const pad of pads) {
          if (!pad) continue;
          const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
          mx += dz(pad.axes[0]);
          mz -= dz(pad.axes[1]);
          look.x += dz(pad.axes[2]) * 900 * dt;
          look.y += dz(pad.axes[3]) * 600 * dt;
          if (pad.buttons[10]?.pressed || pad.buttons[6]?.value > 0.5) run = true;
        }
        yaw -= look.x * 0.0022;
        pitch -= look.y * 0.0022;
        // a chest mount turns with the torso: it can dip a long way, but it
        // only tips back as far as someone leaning back to look up
        pitch = Math.max(-1.0, Math.min(0.55, pitch));
        look.set(0, 0);
        const len = Math.hypot(mx, mz);
        if (len > 1) (mx /= len), (mz /= len);
        move.set(mx, mz);
        const target = (run ? 3.4 : 1.45) * Math.min(1, len);
        speed += (target - speed) * (1 - Math.exp(-dt / 0.35));
        if (len > 0.01) {
          const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
          const rx = Math.cos(yaw), rz = -Math.sin(yaw);
          const vx = (fx * mz + rx * mx) / Math.max(len, 1e-3), vz = (fz * mz + rz * mx) / Math.max(len, 1e-3);
          pos.x += vx * speed * dt;
          pos.z += vz * speed * dt;
        }
        // the wind pushes you inland in the open, a little
        pos.z += storm * 0.12 * dt * (pos.z < -36 ? 1 : 0.2);
        collide(pos);
      } else {
        // attract walk along the lane
        const u = (t % duration) / duration;
        const [x, z] = pathAt(u);
        const [x2, z2] = pathAt(Math.min(1, u + 0.02));
        pos.set(x, 0, z);
        collide(pos);
        const heading = Math.atan2(-(x2 - x), -(z2 - z));
        yaw = heading + smoothNoise(t * 0.25, 1) * 0.35;
        pitch = -0.04 + smoothNoise(t * 0.21, 5) * 0.08 + (u > 0.8 ? 0.04 : 0);
        speed = 1.45;
      }
      // step cycle: a chest cam bounces twice per stride and sways once
      const freq = speed > 2.4 ? 2.6 : 1.85;
      phase += dt * freq * Math.PI * 2 * Math.min(1, speed / 1.2);
      // calm (reduced motion): no step bounce, sway or buffeting
      const amp = calm ? 0 : Math.min(1, speed / 1.45) * (speed > 2.4 ? 1.7 : 1);
      const bob = Math.cos(phase) * 0.018 * amp;
      const sway = Math.sin(phase * 0.5) * 0.014 * amp;
      // body weight: the torso turns after the input, not with it
      const k = 1 - Math.exp(-dt / 0.09);
      yawS += (yaw - yawS) * k;
      pitchS += (pitch - pitchS) * k;
      // wind: slow lean plus gust-driven buffeting
      const gust = Math.max(0, smoothNoise(t * 0.33, 11)) * storm;
      gustNow = gust;
      const buffet = calm ? 0 : (smoothNoise(t * 9.7, 2) * 0.6 + smoothNoise(t * 15.3, 4) * 0.4) * gust * 0.004;
      const lean = calm ? 0 : smoothNoise(t * 0.7, 9) * storm * 0.006;
      const right = new THREE.Vector3(Math.cos(yawS), 0, -Math.sin(yawS));
      camera.position.set(pos.x, EYE + bob, pos.z).addScaledVector(right, sway);
      eul.set(
        pitchS + Math.sin(phase) * 0.004 * amp + buffet * 0.7,
        yawS + Math.sin(phase * 0.5) * 0.012 * amp + buffet,
        Math.sin(phase * 0.5) * 0.012 * amp + lean + buffet * 1.3,
      );
      tmpQ.setFromEuler(eul);
      camera.quaternion.copy(tmpQ);
    },
  };
}

// ---------------------------------------------------------------- nothing may be walked through
// The rule of the walk: nothing a walker can see at body height may be walked
// through. This is the check for it, for anyone who adds to the yard. It
// lays a grid of points over every drawn surface between shin and head
// height and counts the points where a body could still stand. The answer
// must be none; when it is not, `where` says which spots need a solid.
/**
 * @param scene   the scene
 * @param clear   (x, z) => true when a body may stand there (player.clear)
 * @param low     anything lower is stepped over (metres)
 * @param high    anything higher is walked under
 * @param grain   spacing of the points on a surface
 * @returns {{ points: number, tested: number, where: Array<[number, number, number]> }}
 *   points a body could stand on, points tested, and the worst 2 m cells as [x, z, points]
 */
export function walkThroughs({ scene, clear, low = 0.3, high = 1.75, grain = 0.25 }) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const world = new THREE.Matrix4(), box = new THREE.Box3();
  const seen = new Map(), cells = new Map();
  let points = 0, tested = 0;
  const probe = (x, y, z) => {
    if (y < low || y > high) return;
    tested++;
    // surfaces are mostly upright, so the same spot on the ground comes up again and again
    const key = Math.round(x * 25) * 100003 + Math.round(z * 25);
    let free = seen.get(key);
    if (free === undefined) seen.set(key, (free = clear(x, z)));
    if (!free) return;
    points++;
    const cell = `${Math.round(x / 2) * 2},${Math.round(z / 2) * 2}`;
    cells.set(cell, (cells.get(cell) ?? 0) + 1);
  };
  scene.updateMatrixWorld();
  scene.traverse((o) => {
    // rain, spray, glare and sky are drawn by shader, not standing in the yard
    if (!o.isMesh || !o.visible || !o.material.visible || o.material.isShaderMaterial) return;
    const g = o.geometry, pos = g.attributes.position, index = g.index;
    if (!pos) return;
    if (!g.boundingBox) g.computeBoundingBox();
    const n = index ? index.count : pos.count;
    for (let k = 0, copies = o.isInstancedMesh ? o.count : 1; k < copies; k++) {
      if (o.isInstancedMesh) (o.getMatrixAt(k, world), world.premultiply(o.matrixWorld));
      else world.copy(o.matrixWorld);
      box.copy(g.boundingBox).applyMatrix4(world);
      if (box.min.y > high || box.max.y < low) continue;
      for (let i = 0; i < n; i += 3) {
        a.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(world);
        b.fromBufferAttribute(pos, index ? index.getX(i + 1) : i + 1).applyMatrix4(world);
        c.fromBufferAttribute(pos, index ? index.getX(i + 2) : i + 2).applyMatrix4(world);
        if (Math.max(a.y, b.y, c.y) < low || Math.min(a.y, b.y, c.y) > high) continue;
        const edge = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
        const div = Math.min(40, Math.max(1, Math.ceil(edge / grain)));
        for (let u = 0; u <= div; u++)
          for (let v = 0; v <= div - u; v++) {
            const fu = u / div, fv = v / div, fw = 1 - fu - fv;
            probe(a.x * fu + b.x * fv + c.x * fw, a.y * fu + b.y * fv + c.y * fw, a.z * fu + b.z * fv + c.z * fw);
          }
      }
    }
  });
  const where = [...cells].map(([cell, count]) => [...cell.split(",").map(Number), count]).sort((p, q) => q[2] - p[2]).slice(0, 12);
  return { points, tested, where };
}

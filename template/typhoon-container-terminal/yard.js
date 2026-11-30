/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// The container yard: three blocks of stacked 40 ft boxes either side of a
// cross aisle, lowered and lashed for the storm. The outer rows that face a
// lane get the detailed corrugated model while the camera is near them and a
// flat-walled version of it beyond that; the rows inside a block, which only
// show their roofs, get plain boxes. On both of those the shader draws the
// corrugation.
import * as THREE from "three";
import { FT40, HC, detailedContainer, simpleContainer, containerMaterial } from "./boxes.js";

// Blocks run along X. z ranges are the block footprints.
export const BLOCKS = [
  { name: "A", z0: -28.0, z1: -11.86 },
  { name: "B", z0: -0.5, z1: 15.64 },
  { name: "C", z0: 27.0, z1: 43.1 },
];
export const LANES = [
  { z0: -11.86, z1: -0.5 },
  { z0: 15.64, z1: 27.0 },
];
export const AISLE = { x0: -6, x1: 6 };
export const BAY_PITCH = 12.8;
export const BAYS_PER_SIDE = 6;
const ROWS = 6;
const ROW_PITCH = (BLOCKS[0].z1 - BLOCKS[0].z0) / ROWS; // 2.69 m: box plus gap

export function bayX(side, i) {
  // centre x of bay i on side (-1 west, +1 east); bays start at the aisle
  return side * (AISLE.x1 + 0.2 + i * BAY_PITCH + FT40.L / 2);
}

/** Build the yard. Returns meshes, collision boxes and a description of every
 *  stack (used for lashing gear, labels and the stack canyon lights). */
export function buildYard({ scene, atlas, codes, env, uniforms, lines, rand, lodNear = 10 }) {
  const stacks = [];
  const reefer = (b, side, i) => b === 2 && side < 0 && i < 3;
  BLOCKS.forEach((block, b) => {
    for (const side of [-1, 1])
      for (let i = 0; i < BAYS_PER_SIDE; i++) {
        const x = bayX(side, i);
        for (let r = 0; r < ROWS; r++) {
          const z = block.z0 + ROW_PITCH * (r + 0.5);
          // typhoon prep: stacks lowered to two to four tiers, a few left at
          // five where the plan ran out of time, gaps where boxes were moved
          let tiers = 2 + Math.floor(rand() * 3);
          if (rand() < 0.12) tiers = 5;
          if (rand() < 0.06) tiers = 0;
          if (reefer(b, side, i)) tiers = Math.min(tiers, 3);
          stacks.push({ block: b, side, bay: i, row: r, x, z, tiers, outer: r === 0 || r === ROWS - 1, reefer: reefer(b, side, i) });
        }
      }
  });

  // one entry per container
  const boxes = { detailed: [], simple: [], reefer: [] };
  const neutral = ["#8d8a82", "#6f7174", "#5d6266", "#9a958c", "#4c5a66", "#55624f", "#7b7f80"]; // leasing greys, faded blues and greens
  let codeIx = 0;
  for (const s of stacks) {
    let y = 0;
    for (let t = 0; t < s.tiers; t++) {
      const H = rand() < 0.7 ? HC : FT40.H; // high cubes and standard boxes mixed
      let lineIx = Math.floor(rand() * lines.length);
      let paint, logo = lineIx;
      if (s.reefer) {
        paint = "#b3b1a8";
        rand(); // keeps the draw order (and so the rest of the yard) stable
        logo = -1;
      } else if (rand() < 0.42) {
        paint = neutral[Math.floor(rand() * neutral.length)];
        logo = -1;
      } else {
        paint = lines[lineIx].paint;
        // older liveries and second-hand boxes: the line's colour, no name
        if (rand() < 0.4) logo = -1;
      }
      const flip = s.side > 0 ? (s.bay === 0 || rand() < 0.5) : !(s.bay === 0 || rand() < 0.5);
      const list = s.reefer ? boxes.reefer : s.outer || s.bay === 0 ? boxes.detailed : boxes.simple;
      list.push({
        x: s.x + (rand() - 0.5) * 0.08,
        y,
        z: s.z + (rand() - 0.5) * 0.06,
        yaw: (flip ? Math.PI : 0) + (rand() - 0.5) * 0.004,
        H,
        paint,
        logo,
        rust: s.reefer ? 0.05 + rand() * 0.2 : 0.25 + rand() * 0.75,
        code: codeIx++ % codes.length,
        seed: rand() * 100,
      });
      y += H;
    }
    s.height = y;
  }

  const geoD = detailedContainer({ ...FT40, H: HC });
  const geoF = detailedContainer({ ...FT40, H: HC }, { far: true });
  const geoS = simpleContainer({ ...FT40, H: HC });
  const matD = containerMaterial({ atlas, env, uniforms, detailed: true });
  const matS = containerMaterial({ atlas, env, uniforms, detailed: false });
  const meshes = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  const put = (mesh, i, bx) => {
    q.setFromAxisAngle(up, bx.yaw);
    p.set(bx.x, bx.y, bx.z);
    sc.set(1, bx.H / HC, 1);
    m.compose(p, q, sc);
    mesh.setMatrixAt(i, m);
    c.set(bx.paint);
    mesh.setColorAt(i, c);
    mesh.geometry.attributes.aInfo.setXYZW(i, bx.seed, bx.logo, bx.rust, bx.code);
  };
  const make = (geo, mat, list, fill = true) => {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    geo.setAttribute("aInfo", new THREE.InstancedBufferAttribute(new Float32Array(list.length * 4), 4));
    if (fill) list.forEach((bx, i) => put(mesh, i, bx));
    else {
      // refilled as the camera moves (see update below)
      mesh.setColorAt(0, c);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      geo.attributes.aInfo.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // one mesh spans the whole yard
    scene.add(mesh);
    meshes.push(mesh);
    return mesh;
  };
  const near = make(geoD, matD, boxes.detailed, false);
  const far = make(geoF, matS, boxes.detailed, false);
  make(geoS, matS, boxes.simple);
  make(simpleContainer({ ...FT40, H: HC }), containerMaterial({ atlas, env, uniforms, detailed: false, reefer: true }), boxes.reefer);

  // Which outer boxes are near enough to need their real corrugation. The
  // measure is the distance to the box itself, not to its middle: a box is
  // 12 m long and you may be standing at one end of it. Live, a box that has
  // gone one way has to come 2 m back before it returns, so the sway of a
  // walking camera cannot make one flicker; a seeked frame has no history
  // and uses the middle of that band.
  const isNear = new Uint8Array(boxes.detailed.length);
  const last = { x: 1e9, y: 0, z: 0, steady: null };
  const NEAR = lodNear, BAND = 2;
  function update(cam, { steady = false, force = false } = {}) {
    if (!force && steady === last.steady && Math.hypot(cam.x - last.x, cam.y - last.y, cam.z - last.z) < 0.75) return false;
    const first = last.steady === null;
    Object.assign(last, { x: cam.x, y: cam.y, z: cam.z, steady });
    let changed = first || force;
    boxes.detailed.forEach((bx, i) => {
      const dx = Math.max(Math.abs(cam.x - bx.x) - FT40.L / 2, 0);
      const dz = Math.max(Math.abs(cam.z - bx.z) - FT40.W / 2, 0);
      const dy = Math.max(bx.y - cam.y, cam.y - bx.y - bx.H, 0);
      const d = Math.hypot(dx, dy, dz);
      const v = steady ? d < NEAR + BAND / 2 : isNear[i] ? d < NEAR + BAND : d < NEAR;
      if (v !== !!isNear[i]) (isNear[i] = v ? 1 : 0), (changed = true);
    });
    if (!changed) return false;
    let a = 0, b = 0;
    boxes.detailed.forEach((bx, i) => (isNear[i] ? put(near, a++, bx) : put(far, b++, bx)));
    for (const mesh of [near, far]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      mesh.geometry.attributes.aInfo.needsUpdate = true;
    }
    near.count = a;
    far.count = b;
    return true;
  }
  update({ x: 0, y: 1.5, z: 0 }, { force: true });

  // collision: one box per occupied stack footprint
  const colliders = [];
  for (const s of stacks) {
    if (!s.tiers) continue;
    colliders.push({ x0: s.x - FT40.L / 2 - 0.05, x1: s.x + FT40.L / 2 + 0.05, z0: s.z - FT40.W / 2 - 0.05, z1: s.z + FT40.W / 2 + 0.05 });
  }
  return { stacks, meshes, colliders, update, lod: () => ({ near: near.count, far: far.count }), count: boxes.detailed.length + boxes.simple.length + boxes.reefer.length };
}

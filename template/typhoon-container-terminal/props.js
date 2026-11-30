/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// What a working yard leaves standing when it shuts for a storm: two
// rubber-tyred gantries parked over their blocks and pinned down, terminal
// tractors with empty chassis, and the yard furniture (barriers, cones,
// signs, lashing gear, fire points). Each is modelled in its own module
// (rtg.js, tractor.js, furniture.js) into shared buckets of geometry, one
// bucket per material, so all of it together is a couple of dozen draw calls.
import { Parts } from "./kit.js";
import { steelMaterial, plainMaterial, lampMaterial, decalMaterial, emit, LAMP } from "./structures.js";
import { MATERIALS as RTG_MATERIALS, buildRtg } from "./rtg.js";
import { MATERIALS as TRACTOR_MATERIALS, buildTractor } from "./tractor.js";
import { MATERIALS as FURNITURE_MATERIALS, buildFurniture } from "./furniture.js";

// Paints every module shares. "plain" ones skip the weathering (rust streaks
// and grime) that painted steel gets: rubber, glass and plastics.
const SHARED = {
  yellow: { color: 0xb98f2a, rough: 0.5, metal: 0.1 },
  dark: { color: 0x2a2b2c, rough: 0.6, metal: 0.4 },
  blue: { color: 0x2a4f7a, rough: 0.45, metal: 0.1 },
  orange: { color: 0xd2491a, rough: 0.55, metal: 0 },
  white: { color: 0xd8d6cf, rough: 0.4, metal: 0 },
  concrete: { color: 0x77746d, rough: 0.9, metal: 0 },
  rubber: { color: 0x0d0d0d, rough: 0.55, metal: 0, kind: "plain" },
  glass: { color: 0x050607, rough: 0.05, metal: 0, kind: "plain", env: 1.5 },
  amber: { color: 0x5a3000, rough: 0.2, metal: 0, kind: "plain" },
};
export function buildProps({ scene, env, uniforms, rand }) {
  const P = new Parts();
  const colliders = [];
  colliders.push(...buildRtg(P, -50.5, 1, { fleet: "RTG 04" }));
  colliders.push(...buildRtg(P, -24.5, 0, { fleet: "RTG 06" })); // a second one over block A, seen down the lane
  colliders.push(...buildTractor(P, 13.5, -9.6, Math.PI, { paint: "blue", fleet: "T-07" }));
  colliders.push(...buildTractor(P, -27, 18.4, 0.04, { paint: "yellow", fleet: "T-12", steer: 0.3 }));
  colliders.push(...buildTractor(P, 40, -44, -0.5, { paint: "blue", fleet: "T-21" }));
  colliders.push(...buildFurniture(P, { rand, audit: new URLSearchParams(location.search).has("dbg") }));

  const defs = { ...SHARED, ...RTG_MATERIALS, ...TRACTOR_MATERIALS, ...FURNITURE_MATERIALS };
  const mats = { decal: decalMaterial(env, uniforms), lights: lampMaterial(uniforms, LAMP.halide, 4000), reds: lampMaterial(uniforms, LAMP.red, 900) };
  for (const [name, d] of Object.entries(defs)) {
    mats[name] =
      d.kind === "plain"
        ? plainMaterial(uniforms, { color: d.color, roughness: d.rough, metalness: d.metal ?? 0, envMap: env, envMapIntensity: d.env ?? 1 })
        : steelMaterial({ env, uniforms, color: d.color, rough: d.rough, metal: d.metal ?? 0.1 });
  }
  for (const name of P.buckets.keys()) if (!mats[name]) throw new Error(`no material for bucket "${name}"`);
  const meshes = Object.values(emit(scene, P, mats));
  return { meshes, colliders, triangles: P.triangles() };
}

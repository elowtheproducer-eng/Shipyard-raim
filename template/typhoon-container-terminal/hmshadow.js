/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// Shadows for every flood, baked once. The yard is 2.5D: stacks are boxes
// standing on flat ground, and the floods never move. So the shadow of every
// stack from every lamp can be drawn once, at load, into a handful of small
// top-down maps, and each pixel then reads all ten floods' shadows in three
// lookups instead of marching a ray per lamp:
//   - a ground map: how much of each lamp head the ground can see (soft,
//     from fifteen points across the head, so shadows sharpen toward the box)
//   - a ceiling map: below this height, a stack stands between this column
//     and the lamp (walls, steelwork, rain and fog read it)
// A height map of the stacks stays for sky visibility, spray and splashes.
import * as THREE from "three";
import { FT40, headPoints } from "./engine.js";

export const HM = { x0: -92, z0: -34, w: 184, d: 84, cell: 0.25, maxH: 16 };
/** The ground the baked shadow maps cover: the yard and the apron out to the quay edge. */
export const SM = { x0: -128, z0: -72, w: 256, d: 144, cell: 0.25, maxH: 16, lights: 12, groundLights: 10 };
/** A wall reads its ceiling this far out along its normal, clear of its own stack. */
const WALL_REACH = 0.45;
const GLSL_SM0 = `vec2(${SM.x0.toFixed(2)}, ${SM.z0.toFixed(2)})`;
const GLSL_SMSIZE = `vec2(${SM.w.toFixed(2)}, ${SM.d.toFixed(2)})`;

/** Rasterise stack footprints and heights into a single-channel texture. */
export function buildHeightmap(stacks) {
  const nx = Math.round(HM.w / HM.cell), nz = Math.round(HM.d / HM.cell);
  const data = new Uint8Array(nx * nz);
  for (const s of stacks) {
    if (!s.tiers) continue;
    const v = Math.min(255, Math.round((s.height / HM.maxH) * 255));
    const ix0 = Math.max(0, Math.floor((s.x - FT40.L / 2 - HM.x0) / HM.cell));
    const ix1 = Math.min(nx - 1, Math.ceil((s.x + FT40.L / 2 - HM.x0) / HM.cell) - 1);
    const iz0 = Math.max(0, Math.floor((s.z - FT40.W / 2 - HM.z0) / HM.cell));
    const iz1 = Math.min(nz - 1, Math.ceil((s.z + FT40.W / 2 - HM.z0) / HM.cell) - 1);
    for (let z = iz0; z <= iz1; z++) for (let x = ix0; x <= ix1; x++) data[z * nx + x] = Math.max(data[z * nx + x], v);
  }
  const tex = new THREE.DataTexture(data, nx, nz, THREE.RedFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export const HM_GLSL = /* glsl */ `
uniform sampler2D tHM;
float tt_hmH(vec2 xz) {
  vec2 uv = (xz - vec2(${HM.x0.toFixed(2)}, ${HM.z0.toFixed(2)})) / vec2(${HM.w.toFixed(2)}, ${HM.d.toFixed(2)});
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(tHM, uv).r * ${HM.maxH.toFixed(2)};
}
// how much open sky a point sees past the stacks around it
float tt_hmSky(vec3 p, vec3 n) {
  float occ = 0.0, wsum = 0.0;
  for (int k = 0; k < 8; k++) {
    float a = float(k) * 0.7853982 + 0.39;
    vec2 dir = vec2(cos(a), sin(a));
    float w = max(0.0, n.y + dot(dir, n.xz) * 0.9) + 0.02;
    float hz = 0.0;
    hz = max(hz, (tt_hmH(p.xz + dir * 1.6) - p.y) / 1.6);
    hz = max(hz, (tt_hmH(p.xz + dir * 4.5) - p.y) / 4.5);
    hz = max(hz, (tt_hmH(p.xz + dir * 10.0) - p.y) / 10.0);
    occ += w * hz * inversesqrt(1.0 + hz * hz);
    wsum += w;
  }
  return clamp(1.0 - occ / wsum, 0.0, 1.0);
}
`;

// Twelve shadow ceilings in three lookups. Fetch them once for a column with
// tt_ceilings, then ask tt_lit for each flood.
export const SM_GLSL = /* glsl */ `
uniform sampler2D tCeil0; uniform sampler2D tCeil1; uniform sampler2D tCeil2;
void tt_ceilings(vec2 xz, out vec4 a, out vec4 b, out vec4 c) {
  vec2 uv = (xz - ${GLSL_SM0}) / ${GLSL_SMSIZE};
  // past the maps nothing stands in the way
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  a = texture2D(tCeil0, uv) * inside;
  b = texture2D(tCeil1, uv) * inside;
  c = texture2D(tCeil2, uv) * inside;
}
// fraction of flood i that reaches height y in that column; w is half the
// height of the soft edge (the lamp head is a few metres across)
float tt_lit(int i, vec4 a, vec4 b, vec4 c, float y, float w) {
  float s = (i < 4 ? a[i] : (i < 8 ? b[i - 4] : c[i - 8])) * ${SM.maxH.toFixed(1)};
  if (s < 0.02) return 1.0;
  float l = clamp((y - s) / (2.0 * min(w, s)) + 0.5, 0.0, 1.0);
  return l * l * (3.0 - 2.0 * l);
}
`;

// What each fitting throws, as a three.js spot would through a light map,
// but from one shared texture: a light map per spot costs a texture unit
// each, and ten of them take a shader past the sixteen units that Apple and
// most phone GPUs allow.
const COOKIE_GLSL = /* glsl */ `
uniform sampler2D tMastCookie; uniform float uMastTan;
// v runs from the lamp to the surface, f is the way the lamp points (world)
float tt_cookie(vec3 v, float coneCos, vec3 f) {
  if (coneCos < 0.5) {
    // a mast head: twenty pools (lights.js draws the pattern)
    vec2 q = vec2(-v.x, v.z) / max(-v.y, 1e-3) / uMastTan;
    return textureLod(tMastCookie, q * 0.5 + 0.5, 0.0).r;
  }
  // a crane flood: one rectangular beam, wider along the quay
  vec3 zp = normalize(vec3(0.0, 0.0, 1.0) - f * f.z);
  float tanA = sqrt(max(1.0 - coneCos * coneCos, 0.0)) / coneCos;
  vec2 q = vec2(v.x, dot(v, zp)) / max(dot(v, f), 1e-3) / tanA;
  return 0.15 + 0.85 * exp(-(q.x * q.x * 1.6 + q.y * q.y * 3.2));
}
`;

const GROUND_GLSL = /* glsl */ `
uniform sampler2D tGnd0; uniform sampler2D tGnd1; uniform sampler2D tGnd2;
`;

const SPOT_HOOK = "getSpotLightInfo( spotLight, geometryPosition, directLight );";

/**
 * Patch a standard material's shader (call at the end of onBeforeCompile):
 * every flood gets its cookie and its baked shadow, and the indirect light
 * gets the sky the point can see. `ground: true` is for the flat yard
 * surface, which reads the soft ground map instead of the ceilings.
 */
export function withHeightShadow(shader, uniforms, { ground = false } = {}) {
  const u = shader.uniforms;
  u.tMastCookie = uniforms.tMastCookie;
  u.uMastTan = uniforms.uMastTan;
  u.uTtChan = uniforms.uTtChan;
  if (ground) {
    u.tGnd0 = uniforms.tGnd0;
    u.tGnd1 = uniforms.tGnd1;
    u.tGnd2 = uniforms.tGnd2;
  } else {
    u.tHM = uniforms.tHM;
    u.tCeil0 = uniforms.tCeil0;
    u.tCeil1 = uniforms.tCeil1;
    u.tCeil2 = uniforms.tCeil2;
  }
  let chunk = THREE.ShaderChunk.lights_fragment_begin;
  if (!chunk.includes(SPOT_HOOK)) return shader;
  chunk = chunk.replace(
    "IncidentLight directLight;",
    `IncidentLight directLight;
vec3 ttWp = ((vec4(geometryPosition, 1.0) - viewMatrix[3]) * viewMatrix).xyz;
vec3 ttWn = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
${
  ground
    ? `vec2 ttUv = (ttWp.xz - ${GLSL_SM0}) / ${GLSL_SMSIZE};
float ttIn = step(0.0, ttUv.x) * step(ttUv.x, 1.0) * step(0.0, ttUv.y) * step(ttUv.y, 1.0);
// what the maps hold is the share of each lamp head that is hidden
vec4 ttA = 1.0 - texture2D(tGnd0, ttUv) * ttIn;
vec4 ttB = 1.0 - texture2D(tGnd1, ttUv) * ttIn;
vec4 ttC = 1.0 - texture2D(tGnd2, ttUv) * ttIn;
float ttSky = ttC.b;`
    : `vec3 ttWp0 = ttWp + ttWn * ${WALL_REACH.toFixed(2)};
vec4 ttA, ttB, ttC;
tt_ceilings(ttWp0.xz, ttA, ttB, ttC);
float ttSky = tt_hmSky(ttWp + ttWn * 0.3, ttWn);`
}`,
  );
  chunk = chunk.replace(
    SPOT_HOOK,
    `${SPOT_HOOK}
if (directLight.visible && dot(geometryNormal, directLight.direction) > 0.0) {
  vec3 ttL = ((vec4(spotLight.position, 1.0) - viewMatrix[3]) * viewMatrix).xyz;
  int ttCh = uTtChan[ i ];
  directLight.color *= tt_cookie(ttWp - ttL, spotLight.coneCos, -(vec4(spotLight.direction, 0.0) * viewMatrix).xyz)
    * ${ground ? "(ttCh < 4 ? ttA[ttCh] : (ttCh < 8 ? ttB[ttCh - 4] : ttC[ttCh - 8]))" : "tt_lit(ttCh, ttA, ttB, ttC, ttWp0.y, 0.25)"};
}`,
  );
  // A flood that is behind the surface, outside its cone or cut off by a
  // stack has no light to give, and most floods are one of those for most
  // of the yard. three.js would still run the whole surface model for each.
  const DIRECT = "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
  if (!chunk.includes(DIRECT)) throw new Error("three.js changed its light loop: update the hook in hmshadow.js");
  chunk = chunk.split(DIRECT).join(`if ( directLight.color.r + directLight.color.g + directLight.color.b > 0.0 && dot( geometryNormal, directLight.direction ) > 0.0 ) ${DIRECT}`);
  chunk += `
#if defined( RE_IndirectDiffuse )
  irradiance *= ttSky * ttSky * ttSky;
#endif`;
  shader.fragmentShader = shader.fragmentShader
    .replace("void main() {", `uniform int uTtChan[${SM.lights}];\n${COOKIE_GLSL}\n${ground ? GROUND_GLSL : HM_GLSL + SM_GLSL}\nvoid main() {`)
    .replace("#include <lights_fragment_begin>", chunk)
    .replace(
      "#include <lights_fragment_maps>",
      `#include <lights_fragment_maps>
#if defined( RE_IndirectSpecular )
  radiance *= mix(0.15, 1.0, ttSky);
#endif
#if defined( RE_IndirectDiffuse )
  iblIrradiance *= ttSky * ttSky * 0.22;
#endif`,
    );
  return shader;
}

// ---- the bake ----

const SAMPLES = 15; // 15 x 17 = 255: every point adds a whole step of an 8-bit channel

/**
 * Draw the shadow maps. Every stack is a box, so its shadow from a point is
 * exact geometry: each roof edge and the lamp span a plane, the shadow's
 * ceiling, which meets the ground where the lamp throws that edge. Drawing
 * those planes top-down with a MAX blend gives a flood's ceiling map in one
 * draw; drawing their ground outlines for fifteen points across the lamp
 * head, added up, gives the soft ground map.
 * Returns { ceil: [3 textures], ground: [3 textures] }; flood i is channel
 * i % 4 of texture floor(i / 4), and the ground set's eleventh channel is
 * how much sky the ground sees.
 */
export function bakeShadowMaps({ renderer, stacks, list, tHM }) {
  if (list.length > SM.groundLights) throw new Error(`the ground map holds ${SM.groundLights} floods`);
  const nx = Math.round(SM.w / SM.cell), nz = Math.round(SM.d / SM.cell);
  const target = (depth) => {
    const t = new THREE.WebGLRenderTarget(nx, nz, { depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    t.texture.wrapS = t.texture.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  };
  const ceil = [target(false), target(false), target(false)];
  const gnd = [target(true), target(true), target(true)];

  // geometry: four roof-edge quads per stack (two corners in place, two
  // thrown onto the ground by the vertex shader), then the footprints
  const pos = [], proj = [], edgeIx = [], baseIx = [];
  const quad = (list4, into) => {
    const o = pos.length / 3;
    for (const [x, y, z, p] of list4) {
      pos.push(x, y, z);
      proj.push(p);
    }
    into.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const L = FT40.L / 2, W = FT40.W / 2;
  const solid = stacks.filter((s) => s.tiers && s.height > 0);
  for (const s of solid) {
    const c = [[s.x - L, s.z - W], [s.x + L, s.z - W], [s.x + L, s.z + W], [s.x - L, s.z + W]];
    for (let k = 0; k < 4; k++) {
      const a = c[k], b = c[(k + 1) % 4];
      quad([[a[0], s.height, a[1], 0], [b[0], s.height, b[1], 0], [b[0], s.height, b[1], 1], [a[0], s.height, a[1], 1]], edgeIx);
    }
  }
  for (const s of solid) quad([[s.x - L, 0, s.z - W, 0], [s.x + L, 0, s.z - W, 0], [s.x + L, 0, s.z + W, 0], [s.x - L, 0, s.z + W, 0]], baseIx);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aProj", new THREE.Float32BufferAttribute(proj, 1));
  geo.setIndex([...edgeIx, ...baseIx]);
  const uniforms = { uL: { value: new THREE.Vector3() }, uMask: { value: new THREE.Vector4() }, uFlat: { value: 0 }, uZ: { value: 0 } };
  const common = {
    uniforms,
    vertexShader: /* glsl */ `
attribute float aProj;
uniform vec3 uL;
varying float vH;
void main() {
  vec2 xz = position.xz;
  float h = position.y;
  if (aProj > 0.5) {
    // where the lamp throws this roof corner onto the ground
    xz = uL.xz + (xz - uL.xz) * uL.y / max(uL.y - h, 0.5);
    h = 0.0;
  }
  vH = h;
  gl_Position = vec4((xz - ${GLSL_SM0}) / ${GLSL_SMSIZE} * 2.0 - 1.0, 0.0, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform vec4 uMask; uniform float uFlat; uniform float uZ;
varying float vH;
void main() {
  gl_FragColor = uMask * mix(vH / ${SM.maxH.toFixed(1)}, ${(255 / SAMPLES / 255).toFixed(8)}, uFlat);
  gl_FragDepth = uZ;
}`,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
  };
  // ceilings: the highest plane wins
  const ceilMat = new THREE.ShaderMaterial({ ...common, blendEquation: THREE.MaxEquation, depthTest: false, depthWrite: false });
  // ground: each point of the lamp head adds one step wherever any stack
  // hides it. Every draw sits a little nearer than the last and only passes
  // where it is nearer, so overlapping shadows in one draw count once.
  const gndMat = new THREE.ShaderMaterial({ ...common, blendEquation: THREE.AddEquation, depthTest: true, depthWrite: true, depthFunc: THREE.LessDepth });
  const mesh = new THREE.Mesh(geo, ceilMat);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const prevTarget = renderer.getRenderTarget();
  const prevAuto = renderer.autoClear;
  const prevColor = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 0);
  for (const t of [...ceil, ...gnd]) {
    renderer.setRenderTarget(t);
    renderer.clear(true, true, false);
  }
  const mask = (i) => uniforms.uMask.value.set(0, 0, 0, 0).setComponent(i % 4, 1);
  list.forEach((light, i) => {
    mask(i);
    // the ceiling from the middle of the lamp head
    mesh.material = ceilMat;
    geo.setDrawRange(0, edgeIx.length);
    uniforms.uFlat.value = 0;
    uniforms.uL.value.copy(light.pos);
    renderer.setRenderTarget(ceil[i >> 2]);
    renderer.render(scene, cam);
    // the ground from points across it
    mesh.material = gndMat;
    geo.setDrawRange(0, edgeIx.length + baseIx.length);
    uniforms.uFlat.value = 1;
    renderer.setRenderTarget(gnd[i >> 2]);
    headPoints(SAMPLES, light.kind === "halide" ? 0.8 : 2.0).forEach(([dx, dz], k) => {
      uniforms.uL.value.set(light.pos.x + dx, light.pos.y, light.pos.z + dz);
      uniforms.uZ.value = 0.95 - ((i % 4) * SAMPLES + k) * 0.012;
      renderer.render(scene, cam);
    });
  });
  // sky the ground sees, in the channel after the last flood
  const tri = new THREE.BufferGeometry();
  tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { tHM: { value: tHM } },
    vertexShader: /* glsl */ `varying vec2 vXz; void main() { vXz = ${GLSL_SM0} + (position.xy * 0.5 + 0.5) * ${GLSL_SMSIZE}; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
${HM_GLSL}
varying vec2 vXz;
void main() {
  float hidden = 1.0 - tt_hmSky(vec3(vXz.x, 0.3, vXz.y), vec3(0.0, 1.0, 0.0));
  gl_FragColor = vec4(0.0, 0.0, hidden, 0.0);
}`,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    depthTest: false,
    depthWrite: false,
  });
  const skyMesh = new THREE.Mesh(tri, skyMat);
  skyMesh.frustumCulled = false;
  const skyScene = new THREE.Scene();
  skyScene.add(skyMesh);
  renderer.setRenderTarget(gnd[SM.groundLights >> 2]);
  renderer.render(skyScene, cam);

  renderer.setRenderTarget(prevTarget);
  renderer.autoClear = prevAuto;
  renderer.setClearColor(prevColor, prevAlpha);
  geo.dispose();
  tri.dispose();
  ceilMat.dispose();
  gndMat.dispose();
  skyMat.dispose();
  return { ceil: ceil.map((t) => t.texture), ground: gnd.map((t) => t.texture), targets: { ceil, ground: gnd }, size: [nx, nz] };
}

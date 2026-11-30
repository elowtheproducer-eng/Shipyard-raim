/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// The yard surface: concrete slabs and asphalt patches, painted lane lines,
// tyre-polished tracks, standing water with rain rings, and a planar mirror of
// the scene so lights smear down the wet ground the way they do in footage.
import * as THREE from "three";
import { NOISE, RIPPLES } from "./glsl.js";
import { BLOCKS, LANES, AISLE } from "./yard.js";
import { CRANE, withHeadset } from "./structures.js";
import { withHeightShadow } from "./hmshadow.js";

/** The yard surface in metres: x across, z from the quay edge inland. */
export const GROUND = { x0: -210, z0: -70, w: 420, d: 150 };

// The ground used to work its whole surface out in the shader, forty-odd
// rounds of noise for every pixel of every frame, and on a laptop that was
// the dearest thing in the picture. None of it moves, so it is drawn once
// when the scene loads, into two textures the shader then reads.
function drawInto(renderer, target, fragmentShader) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
  const tri = new THREE.BufferGeometry();
  tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const mesh = new THREE.Mesh(tri, mat);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(scene, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
  renderer.setRenderTarget(before);
  tri.dispose();
  mat.dispose();
  return target.texture;
}
function bakeTarget(w, h, { wrap, anisotropy }) {
  return new THREE.WebGLRenderTarget(w, h, {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: wrap,
    wrapT: wrap,
    anisotropy,
  });
}

// How the fields are stored in eight bits: the two that end in a hard edge
// (standing water, asphalt patches) keep only the range around their
// threshold, stretched, so the edge stays as fine as the texture allows.
const LOW_MID = 0.47, LOW_GAIN = 3.5, ASPH_MID = 0.5525, ASPH_GAIN = 20;

/**
 * Where things are: the low spots that hold water, the film of water over
 * the rest, oil stains and asphalt patches, laid over the whole yard at
 * about 10 cm a texel (20 cm on the low tier). Each is the same function of
 * position the shader used to evaluate, so the puddles stay where they were.
 * Channels: r = low spots, g = film, b = oil, a = asphalt.
 */
export function bakeGroundFields(renderer, quality) {
  const w = quality === "low" ? 2048 : 4096;
  const h = Math.round((w * GROUND.d) / GROUND.w);
  const target = bakeTarget(w, h, { wrap: THREE.ClampToEdgeWrapping, anisotropy: Math.min(16, renderer.capabilities.getMaxAnisotropy()) });
  return drawInto(
    renderer,
    target,
    /* glsl */ `
${NOISE}
varying vec2 vUv;
// the first four octaves of tt_fbm. The fifth of the finer field is smaller
// than a texel here; its mean stands in for it and the surface grain, which
// the shader adds, gives the water's edge its fine detail.
float tt_fbm4(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * tt_noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s + 0.015625;
}
void main() {
  vec2 p = vec2(${GROUND.x0.toFixed(1)} + vUv.x * ${GROUND.w.toFixed(1)}, ${GROUND.z0.toFixed(1)} + vUv.y * ${GROUND.d.toFixed(1)});
  float low = tt_fbm(p * 0.11 + 5.0) * 0.6 + tt_fbm4(p * 0.43 + 2.0) * 0.4;
  float film = tt_fbm(p * 0.45 + 11.0);
  float oil = tt_fbm(p * 0.25 + 9.0);
  float asph = tt_noise(p * 0.035 + 3.0);
  gl_FragColor = vec4(
    clamp((low - ${LOW_MID}) * ${LOW_GAIN.toFixed(1)} + 0.5, 0.0, 1.0),
    film,
    oil,
    clamp((asph - ${ASPH_MID}) * ${ASPH_GAIN.toFixed(1)} + 0.5, 0.0, 1.0));
}`,
  );
}

/**
 * What the surface is made of: grain, pitting, wear and the small relief
 * that breaks up reflections. Where exactly a speck falls does not matter,
 * so this is one tile that repeats (far too large to see repeating under
 * the slabs, paint and puddles). Channels: r and a = two fractal noises,
 * 64 cells across at their coarsest; g and b = two plain value noises, 256
 * cells across. Mip-mapped, so far ground settles to an even tone instead
 * of sparkling.
 */
export function bakeGrain(renderer) {
  const target = bakeTarget(1024, 1024, { wrap: THREE.RepeatWrapping, anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()) });
  return drawInto(
    renderer,
    target,
    /* glsl */ `
${NOISE}
varying vec2 vUv;
// value noise whose lattice repeats every 'period' cells
float tt_tile(vec2 p, float period, float seed) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 a = mod(i, period), b = mod(i + 1.0, period);
  return mix(mix(tt_hash12(a + seed), tt_hash12(vec2(b.x, a.y) + seed), u.x),
             mix(tt_hash12(vec2(a.x, b.y) + seed), tt_hash12(b + seed), u.x), u.y);
}
float tt_tileFbm(vec2 uv, float seed) {
  float s = 0.0, a = 0.5, n = 64.0;
  for (int k = 0; k < 5; k++) { s += a * tt_tile(uv * n, n, seed + float(k) * 19.7); n *= 2.0; a *= 0.5; }
  return s;
}
void main() {
  gl_FragColor = vec4(tt_tileFbm(vUv, 3.0), tt_tile(vUv * 256.0, 256.0, 57.0), tt_tile(vUv * 256.0, 256.0, 211.0), tt_tileFbm(vUv, 131.0));
}`,
  );
}

/** Mirror render target for the ground plane (y = 0). */
export function createMirror(renderer, scale) {
  const rt = new THREE.WebGLRenderTarget(16, 16, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
  });
  const cam = new THREE.PerspectiveCamera();
  const texMatrix = new THREE.Matrix4();
  const plane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const q = new THREE.Vector4();
  const vPos = new THREE.Vector3(), target = new THREE.Vector3(), look = new THREE.Vector3(), up = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0), ORIGIN = new THREE.Vector3();
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  return {
    rt,
    texMatrix,
    setSize(w, h) {
      rt.setSize(Math.max(16, Math.round(w * scale)), Math.max(16, Math.round(h * scale)));
    },
    render(scene, camera, hide) {
      camera.updateMatrixWorld();
      vPos.setFromMatrixPosition(camera.matrixWorld);
      look.set(0, 0, -1).transformDirection(camera.matrixWorld);
      target.copy(vPos).add(look);
      vPos.y = -vPos.y;
      target.y = -target.y;
      cam.position.copy(vPos);
      // (nothing is made here: in a headset this runs every frame)
      up.copy(UP).transformDirection(camera.matrixWorld);
      up.y = -up.y;
      cam.up.copy(up);
      cam.lookAt(target);
      cam.far = camera.far;
      cam.near = camera.near;
      cam.updateMatrixWorld();
      cam.projectionMatrix.copy(camera.projectionMatrix);
      texMatrix.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      // oblique near plane: clip everything below the water line
      plane.setFromNormalAndCoplanarPoint(UP, ORIGIN);
      plane.applyMatrix4(cam.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const e = cam.projectionMatrix.elements;
      q.x = (Math.sign(clip.x) + e[8]) / e[0];
      q.y = (Math.sign(clip.y) + e[9]) / e[5];
      q.z = -1;
      q.w = (1 + e[10]) / e[14];
      clip.multiplyScalar(2 / clip.dot(q));
      e[2] = clip.x;
      e[6] = clip.y;
      e[10] = clip.z + 1 - 0.003;
      e[14] = clip.w;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      for (const o of hide) o.visible = false;
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, cam);
      renderer.setRenderTarget(prev);
      for (const o of hide) o.visible = true;
    },
  };
}

// Painted slot labels at the foot of every bay (block letter + bay number),
// the way yard tractors find their stack: A01 to C12.
export function makeLabels() {
  const c = document.createElement("canvas");
  c.width = 2048;
  c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#fff";
  g.font = '800 54px "Archivo Variable"';
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (let b = 0; b < 3; b++)
    for (let n = 0; n < 12; n++) {
      const i = b * 12 + n;
      const cx = (i % 18) * (2048 / 18) + 2048 / 36, cy = Math.floor(i / 18) * 64 + 34;
      g.save();
      g.translate(cx, cy);
      g.scale(1, 1.1);
      g.fillText("ABC"[b] + String(n + 1).padStart(2, "0"), 0, 0);
      g.restore();
    }
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  return tex;
}
// faces of blocks that look onto a lane: z of the face, which way the lane
// lies (+1: lane at larger z) and the block index
const FACES = [
  { z: BLOCKS[0].z1, dir: 1, b: 0 },
  { z: BLOCKS[1].z0, dir: -1, b: 1 },
  { z: BLOCKS[1].z1, dir: 1, b: 1 },
  { z: BLOCKS[2].z0, dir: -1, b: 2 },
];
const LABELS = /* glsl */ `
uniform sampler2D tLabels;
float tt_labels(vec2 p) {
  float ink = 0.0;
  float side = p.x < 0.0 ? -1.0 : 1.0;
  float i = floor((abs(p.x) - ${(AISLE.x1 + 0.2).toFixed(2)}) / 12.8);
  if (i < 0.0 || i > 5.0) return 0.0;
  float cx = side * (${(AISLE.x1 + 0.2).toFixed(2)} + i * 12.8 + 6.096);
  float bay = side < 0.0 ? 6.0 - i : 7.0 + i;
  ${FACES.map((f) => `{
    float zc = ${f.z.toFixed(2)} + ${f.dir.toFixed(1)} * 1.5;
    float v = (p.y - zc) * ${(-f.dir).toFixed(1)} / 1.1 + 0.5;
    float u = (p.x - cx) * ${(f.dir > 0 ? -1 : 1).toFixed(1)} / 2.6 + 0.5;
    if (u > 0.0 && u < 1.0 && v > 0.0 && v < 1.0) {
      float cell = ${f.b}.0 * 12.0 + bay - 1.0;
      vec2 a = vec2(mod(cell, 18.0), floor(cell / 18.0));
      ink = max(ink, texture2D(tLabels, vec2((a.x + u) / 18.0, (a.y + 1.0 - v) * 0.5), uBias).a);
    }
  }`).join("\n  ")}
  return ink;
}
`;

const LAYOUT = /* glsl */ `
// painted markings: lane edges, centre dashes, bay slots and the aisle box
float tt_line(float d, float w) { return 1.0 - smoothstep(w * 0.5 - 0.012, w * 0.5 + 0.012, abs(d)); }
vec4 tt_markings(vec2 p) {
  float yel = 0.0, wht = 0.0;
  ${LANES.map((l) => `
  if (p.y > ${l.z0.toFixed(2)} && p.y < ${l.z1.toFixed(2)} && abs(p.x) > ${AISLE.x1.toFixed(2)}) {
    yel = max(yel, tt_line(p.y - ${(l.z0 + 0.35).toFixed(2)}, 0.15));
    yel = max(yel, tt_line(p.y - ${(l.z1 - 0.35).toFixed(2)}, 0.15));
  }`).join("")}
  ${BLOCKS.map((b) => `
  if (p.y > ${b.z0.toFixed(2)} - 0.2 && p.y < ${b.z1.toFixed(2)} + 0.2) {
    float r = (p.y - ${b.z0.toFixed(2)}) / ${((b.z1 - b.z0) / 6).toFixed(4)};
    wht = max(wht, tt_line((fract(r) - 0.0) * ${((b.z1 - b.z0) / 6).toFixed(4)}, 0.1) * step(${AISLE.x1.toFixed(2)}, abs(p.x)));
    float bx = (abs(p.x) - ${(AISLE.x1 + 0.2).toFixed(2)}) / 12.8;
    wht = max(wht, tt_line(fract(bx) * 12.8 - 0.0, 0.1) * step(0.0, bx) * step(bx, 6.0));
  }`).join("")}
  // aisle hatch box at the lane crossings
  ${LANES.map((l) => `
  if (abs(p.x) < ${AISLE.x1.toFixed(2)} && p.y > ${l.z0.toFixed(2)} && p.y < ${l.z1.toFixed(2)}) {
    vec2 c = p - vec2(0.0, ${((l.z0 + l.z1) / 2).toFixed(2)});
    float box = max(tt_line(abs(c.x) - 4.6, 0.2), tt_line(abs(c.y) - 4.2, 0.2)) * step(abs(c.x), 4.7) * step(abs(c.y), 4.3);
    float hatch = tt_line(fract((c.x + c.y) / 1.6) * 1.6 - 0.8, 0.22) * step(abs(c.x), 4.5) * step(abs(c.y), 4.1);
    yel = max(yel, max(box, hatch * 0.9));
  }`).join("")}
  // quay: yellow edge band and the crane rails' safety lines
  yel = max(yel, step(p.y, -69.0) * step(-70.0, p.y));
  yel = max(yel, tt_line(p.y + 67.0 + 0.9, 0.15) + tt_line(p.y + 67.0 - 0.9, 0.15));
  // truck lanes under the crane, parallel to the quay: dashed white lines
  // 3.8 m apart, solid at the outer edges
  if (p.y > -64.2 && p.y < -39.9) {
    float lane = (p.y + 63.9) / 3.8;
    float k = floor(lane + 0.5);
    float dash = step(fract(p.x / 7.0), 0.55);
    float solid = step(k, 0.5) + step(5.5, k);
    wht = max(wht, tt_line((lane - k) * 3.8, 0.14) * max(dash, solid) * step(k, 6.5));
  }
  yel = max(yel, tt_line(p.y + 36.5 + 0.9, 0.15) + tt_line(p.y + 36.5 - 0.9, 0.15));
  return vec4(yel, wht, 0.0, 0.0);
}
`;

export function groundMaterial({ env, mirror, uniforms, labels, fields, grain }) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, envMap: env, envMapIntensity: 0.6 });
  m.onBeforeCompile = (s) => {
    s.uniforms.tMirror = { value: mirror.rt.texture };
    s.uniforms.tLabels = { value: labels };
    s.uniforms.tFields = { value: fields };
    s.uniforms.tGrain = { value: grain };
    s.uniforms.uTexMatrix = { value: mirror.texMatrix };
    s.uniforms.uTime = uniforms.uTime;
    s.uniforms.uWet = uniforms.uWet;
    s.uniforms.uRain = uniforms.uRain;
    s.uniforms.uWind = uniforms.uWind;
    s.uniforms.uMirrorRes = uniforms.uMirrorRes;
    s.uniforms.uFoot = uniforms.uFoot;
    s.uniforms.uBias = uniforms.uBias;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWp; varying vec4 vMirror; uniform mat4 uTexMatrix;")
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz; vMirror = uTexMatrix * vec4(vWp, 1.0);",
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D tMirror; uniform float uTime; uniform float uWet; uniform float uRain; uniform vec2 uWind; uniform vec2 uMirrorRes;
uniform sampler2D tFields; uniform sampler2D tGrain; uniform float uFoot; uniform float uBias;
varying vec3 vWp; varying vec4 vMirror;
// the repeating tile (bakeGrain): fractal noise 64 cells across in r and a,
// plain noise 256 cells across in g and b
#define TT_F(q) texture2D(tGrain, (q) / 64.0, uBias)
#define TT_N(q) texture2D(tGrain, (q) / 256.0, uBias)
${NOISE}
${RIPPLES}
${LAYOUT}
${LABELS}
float tt_rough; vec3 tt_nofs; float tt_puddle; vec2 tt_hit;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec2 p = vWp.xz;
  // concrete slabs 6 x 6 m with sawn joints, some replaced with asphalt
  vec2 slab = floor(p / 6.0);
  vec2 sf = fract(p / 6.0) * 6.0;
  float joint = (1.0 - smoothstep(0.0, 0.035, min(min(sf.x, 6.0 - sf.x), min(sf.y, 6.0 - sf.y)))) * clamp(1.5 - max(fwidth(p.x), fwidth(p.y)) * uFoot * 30.0, 0.0, 1.0);
  float slabTone = tt_hash12(slab);
  // where things are, baked over the whole yard (bakeGroundFields)
  vec4 fld = texture2D(tFields, (p - vec2(${GROUND.x0.toFixed(1)}, ${GROUND.z0.toFixed(1)})) / vec2(${GROUND.w.toFixed(1)}, ${GROUND.d.toFixed(1)}));
  float asphalt = smoothstep(0.545, 0.56, (fld.a - 0.5) / ${ASPH_GAIN.toFixed(1)} + ${ASPH_MID});
  float grain = TT_F(p * 1.7).r;
  float fine = TT_N(p * 7.0).g;
  vec3 concrete = vec3(0.28, 0.272, 0.256) * mix(0.75, 1.1, slabTone) * mix(0.8, 1.15, grain);
  vec3 asph = vec3(0.085, 0.085, 0.09) * mix(0.75, 1.25, grain) * mix(0.9, 1.1, fine);
  vec3 col = mix(concrete, asph, asphalt);
  col *= 1.0 - joint * 0.55 * (1.0 - asphalt);
  // the stacking areas are paved with heavy-duty concrete
  // blocks (200 x 100 mm, laid in running bond), as most yards are: each
  // block a slightly different grey, sand in the joints, the pattern fading
  // into an even tone with distance
  float pav = 0.0;
  ${BLOCKS.map((b) => `pav = max(pav, step(${(b.z0 - 0.8).toFixed(2)}, p.y) * step(p.y, ${(b.z1 + 0.8).toFixed(2)}));`).join("\n  ")}
  pav *= step(abs(p.x), 92.0) * step(${(AISLE.x1 + 0.4).toFixed(2)}, abs(p.x));
  vec2 pq = p / vec2(0.2, 0.1);
  pq.x += mod(floor(pq.y), 2.0) * 0.5;
  vec2 pc = floor(pq), pf = fract(pq);
  float pj = min(min(pf.x, 1.0 - pf.x) * 0.2, min(pf.y, 1.0 - pf.y) * 0.1);
  // a joint is 8% of a row: fade the pattern before it gets thinner than a
  // pixel, or the rows alias into stripes at the far ground line
  vec2 pfw = fwidth(pq) * uFoot;
  float pfade = clamp((0.12 - max(pfw.x, pfw.y)) / 0.07, 0.0, 1.0);
  float pjoint = (1.0 - smoothstep(0.003, 0.008, pj)) * pfade;
  float ptone = mix(1.0, mix(0.72, 1.18, tt_hash12(pc)), pfade);
  vec3 paver = vec3(0.25, 0.245, 0.232) * ptone * mix(0.8, 1.12, grain);
  paver *= 1.0 - pjoint * 0.45;
  col = mix(col, paver, pav);
  // oil stains, tyre-blackened tracks along the lanes, patch repairs
  float oil = smoothstep(0.62, 0.78, fld.b);
  col *= 1.0 - oil * 0.5;
  float track = 0.0;
  ${LANES.map((l) => `track = max(track, 1.0 - smoothstep(0.4, 1.6, abs(abs(p.y - ${((l.z0 + l.z1) / 2).toFixed(2)}) - 2.2)));`).join("\n  ")}
  col *= 1.0 - track * 0.3 * (0.6 + 0.4 * grain);
  // paint, worn by tyres
  vec4 mk = tt_markings(p);
  mk.y = max(mk.y, tt_labels(p));
  float wear = smoothstep(0.45, 0.8, TT_F(p * 0.9 + 1.0).a) * 0.6 + smoothstep(0.6, 0.9, TT_F(p * 4.0 + 7.0).a) * 0.2 + track * 0.4;
  float yel = mk.x * (1.0 - wear * 0.8), wht = mk.y * (1.0 - wear * 0.8);
  col = mix(col, vec3(0.62, 0.44, 0.06), yel * 0.9);
  col = mix(col, vec3(0.64, 0.64, 0.6), wht * 0.85);
  // crane rails along the quay: a steel head polished by the wheels, set in
  // a groove that holds water
  float groove = 0.0, head = 0.0;
  ${[CRANE.zWater, CRANE.zLand].map((z) => `groove = max(groove, 1.0 - smoothstep(0.17, 0.2, abs(p.y - (${z.toFixed(2)}))));
  head = max(head, 1.0 - smoothstep(0.035, 0.045, abs(p.y - (${z.toFixed(2)}))));`).join("\n  ")}
  col = mix(col, vec3(0.02), groove * 0.85);
  col = mix(col, vec3(0.3, 0.29, 0.27), head);
  // cast-iron drain grates along the lane edges and across the apron
  float grate = 0.0; float gslot = 0.0;
  ${LANES.map((l) => `{ vec2 g = vec2(mod(p.x + 6.4, 25.6) - 12.8, p.y - ${(l.z0 + 0.9).toFixed(2)}); float in1 = step(abs(g.x), 0.5) * step(abs(g.y), 0.22); grate = max(grate, in1); gslot = max(gslot, in1 * step(0.45, fract(g.x / 0.05))); }`).join("\n  ")}
  { vec2 g = vec2(mod(p.x + 3.0, 18.0) - 9.0, p.y + 52.0); float in1 = step(abs(g.x), 0.5) * step(abs(g.y), 0.3); grate = max(grate, in1); gslot = max(gslot, in1 * step(0.45, fract(g.x / 0.05))); }
  col = mix(col, mix(vec3(0.05, 0.047, 0.043), vec3(0.003), gslot), grate);
  // standing water: low spots, along joints and in the tyre ruts
  // big shallow basins between the drains plus smaller dips, each with an
  // edge you can see
  float low = (fld.r - 0.5) / ${LOW_GAIN.toFixed(1)} + ${LOW_MID} + track * 0.12 + joint * 0.05 - grain * 0.05;
  tt_puddle = smoothstep(0.515, 0.545, low) * uWet;
  tt_puddle = max(tt_puddle * (1.0 - grate), groove * uWet * (1.0 - head));
  float damp = uWet;
  // soaked: water fills the pores and darkens concrete far more than asphalt
  col *= mix(1.0, mix(0.36, 0.7, asphalt * (1.0 - pav)), damp);
  // in a downpour a film of water runs over everything: glossy, but its
  // thickness varies, so the gloss comes in patches
  float film = smoothstep(0.15, 0.55, fld.g);
  // under standing water the ground loses most of its diffuse light
  col *= mix(1.0, 0.45, tt_puddle);
  diffuseColor.rgb = col;
  float r = mix(0.86, 0.6, asphalt) - fine * 0.08;
  r = mix(r, mix(0.36, 0.09, film), damp);
  // water stands in the sanded joints, so they are as glossy as the faces
  // and only darker; the blocks rock and settle a little, each tilted its
  // own way, which breaks the reflections into a loose mosaic
  r = mix(r, r * 0.8, pjoint * pav);
  r = mix(r, 0.035, tt_puddle);
  r = mix(r, 0.5, (yel + wht) * 0.5 * (1.0 - tt_puddle));
  tt_rough = mix(mix(r, 0.2, head), 0.45, grate * (1.0 - gslot));
  // micro-relief everywhere, rain rings in the water, wind ripples
#ifdef TONE_MAPPING
  // (a headset's lightest levels leave the rain rings out: glsl.js uFvLite)
  vec2 rip = uFvLite > 0.5 ? vec2(0.0) : (tt_ripples(p * 5.5, uTime) + tt_ripples(p * 8.0 + 3.0, uTime * 1.13)) * 0.6 * uRain;
#else
  vec2 rip = (tt_ripples(p * 5.5, uTime) + tt_ripples(p * 8.0 + 3.0, uTime * 1.13)) * 0.6 * uRain;
#endif
  vec2 wind = vec2(TT_N(p * vec2(2.0, 6.0) - uWind * uTime * 1.2).g, TT_N(p * vec2(6.0, 2.0) - uWind.yx * uTime * 1.2 + 4.0).b) - 0.5;
  vec2 bump = TT_N(p * 9.0).gb - 0.5;
  // sheet flow: the film runs toward the drains in wandering threads, and
  // the drops still ring it
  vec2 flowP = vec2(p.x * 1.3 + TT_N(p * 0.7).g * 2.0, p.y * 3.5 - uTime * 1.4);
  vec2 flow = TT_N(flowP).gb - 0.5;
  vec2 n2 = mix(bump * 0.12 + (rip * 0.3 + flow * 0.18) * film * damp, rip * 1.2 + wind * 0.06, tt_puddle);
  // impacts: a 3 cm patch throws up a crown of droplets for a frame now and
  // then, which glints wherever a flood catches it; faded out where the
  // patches get smaller than a pixel
  vec2 cellF = floor(p / 0.022);
  float frm = floor(uTime * 30.0);
  float hit = step(0.955, tt_hash13(vec3(cellF, frm)));
  vec2 tilt = (tt_hash22(cellF + frm * 0.37) - 0.5) * 1.5;
  float near = clamp(1.6 - fwidth(p.x / 0.022) * 1.2, 0.0, 1.0);
  // only the reflections show them: a crown breaks the mirror for a frame
  tt_hit = tilt * hit * near * damp * uRain;
  // ripples and rings smaller than a few pixels only alias into glitter
  // where the ground meets the distance: fade them and let the gloss widen
  float gfw = max(fwidth(p.x), fwidth(p.y));
  float nfade = clamp((0.14 - gfw) / 0.08, 0.0, 1.0);
  n2 *= mix(0.2, 1.0, nfade);
  tt_rough = min(1.0, tt_rough + (1.0 - nfade) * 0.08);
  n2 += (tt_hash22(pc) - 0.5) * 0.07 * pav * pfade;
  tt_nofs = vec3(n2.x, 0.0, n2.y);
}`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = tt_rough;")
      .replace(
        "#include <normal_fragment_maps>",
        "#include <normal_fragment_maps>\n normal = normalize(normal + (viewMatrix * vec4(tt_nofs, 0.0)).xyz);",
      )
      .replace(
        "#include <lights_fragment_maps>",
        `#include <lights_fragment_maps>
{
  // the mirror: offset by the surface normal, blurred and stretched
  // vertically as roughness rises, like lights on wet tarmac
  vec2 uv = vMirror.xy / vMirror.w;
  uv += tt_nofs.xz * vec2(0.05, 0.16) + tt_hit * vec2(0.01, 0.025);
  // rain hammering a puddle never leaves a clean mirror: over a 1/30 s
  // exposure the rings average into the same vertical smear as wet concrete
  float rr = max(tt_rough, tt_puddle * uRain * 0.2);
  float lod = clamp(log2(1.0 + rr * 10.0), 0.0, 5.0);
  vec3 refl = vec3(0.0);
  // wet tarmac smears each light into a long vertical streak, broken up by
  // the surface texture
  float stretch = 0.05 + rr * 0.5;
  float brk = 0.6 + 0.8 * TT_N(vWp.xz * vec2(3.0, 0.8)).g;
#ifdef TONE_MAPPING
  // (four looks at a headset's lightest levels: glsl.js uFvLite)
  int fvTaps = uFvLite > 0.5 ? 4 : 10;
  for (int i = 0; i < 10; i++) {
    if (i >= fvTaps) break;
    float o = (float(i) / float(fvTaps - 1) - 0.35) * stretch * brk;
    refl += textureLod(tMirror, uv + vec2(0.0, o), lod).rgb;
  }
  refl /= float(fvTaps);
#else
  for (int i = 0; i < 10; i++) {
    float o = (float(i) / 9.0 - 0.35) * stretch * brk;
    refl += textureLod(tMirror, uv + vec2(0.0, o), lod).rgb;
  }
  refl /= 10.0;
#endif
  // wind ripples cut each streak into short bright dashes that crawl
  refl *= 0.35 + 1.3 * smoothstep(0.3, 0.75, TT_N(vWp.xz * vec2(1.6, 7.0) + vec2(0.0, uTime * 1.7)).b);
  refl = max(refl, vec3(0.0));
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  radiance = mix(radiance, refl, inside * mix(0.35, 1.0, uWet));
}`,
      );
  };
  { const ob = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { ob(s, r); withHeightShadow(s, uniforms, { ground: true }); withHeadset(s, uniforms); }; }
  m.customProgramCacheKey = () => "tt-ground";
  return m;
}

export function buildGround({ scene, env, mirror, uniforms, labels, renderer, quality }) {
  const geo = new THREE.PlaneGeometry(GROUND.w, GROUND.d, 1, 1);
  geo.rotateX(-Math.PI / 2);
  geo.translate(GROUND.x0 + GROUND.w / 2, 0, GROUND.z0 + GROUND.d / 2); // z from -70 (quay edge) to 80
  const fields = bakeGroundFields(renderer, quality);
  const grain = bakeGrain(renderer);
  const mesh = new THREE.Mesh(geo, groundMaterial({ env, mirror, uniforms, labels, fields, grain }));
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

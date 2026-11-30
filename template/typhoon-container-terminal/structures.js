/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// Steel and concrete around the yard: high-mast floodlights, the ship-to-shore
// crane parked with its boom raised for the storm, the quay edge with fenders
// and bollards, and the open sea beyond it. All modelled in code.
import * as THREE from "three";
import { NOISE, LENS_GLSL, VR_VERT, VR_VERT_END, VR_FRAG, VR_SURFACE, VR_LIGHT, VR_ADD } from "./glsl.js";
import { withHeightShadow } from "./hmshadow.js";
import { box, rbox, cyl, rod, beam, tube, lathe, extrude, at, twoSided, Parts, decal, hazard, decalTexture } from "./kit.js";

export const QUAY_Z = -70;
export const SEA_Y = -2.6;
export const CRANE = { x: 10, zWater: -67, zLand: -36.5, gauge: 18 };
/** Where the safety ladders go down the quay wall (x, every 32 m). */
export const QUAY_LADDERS = Array.from({ length: 13 }, (_, k) => -196 + k * 32);

// High masts: position, lamp kind. Newer LED heads in the yard, older
// high-pressure sodium heads at the yard ends and on the apron.
export const MASTS = [
  { x: 0, z: -6.2, kind: "led" },
  { x: 0, z: 21.3, kind: "led" },
  { x: -88, z: -6.2, kind: "sodium" },
  { x: 88, z: -6.2, kind: "sodium" },
  { x: -88, z: 21.3, kind: "sodium" },
  { x: 88, z: 21.3, kind: "sodium" },
  { x: -34, z: -48, kind: "sodium" },
  { x: 52, z: -48, kind: "sodium" },
];
export const MAST_H = 35;

// lamp colours, linear RGB
export const LAMP = {
  sodium: new THREE.Color(1.0, 0.42, 0.1),
  led: new THREE.Color(1.0, 0.84, 0.68),
  halide: new THREE.Color(0.82, 0.9, 1.0),
  red: new THREE.Color(1.0, 0.04, 0.02),
};

const V = (a, b, c) => new THREE.Vector3(a, b, c);
const H = Math.PI / 2, TAU = Math.PI * 2;
/** Flat facets: folded or welded plate, not a smooth pipe. */
const flat = (g) => {
  const f = g.index ? g.toNonIndexed() : g;
  f.computeVertexNormals();
  return f;
};
/** A hex bolt head or nut (or a round boss with more sides) standing on y,
 *  without its hidden underside. */
function bolt(r, h, x = 0, y = 0, z = 0, seg = 6) {
  const g = new THREE.CylinderGeometry(r, r, h, seg);
  g.setIndex([...g.index.array].slice(0, seg * 9));
  return g.translate(x, y + h / 2, z);
}
/** A square section that tapers from w0 at the bottom to w1 at the top. */
function taper(w0, w1, h, x, y, z) {
  const g = new THREE.CylinderGeometry(w1 / Math.SQRT2, w0 / Math.SQRT2, h, 4, 1);
  return flat(g.rotateY(Math.PI / 4).translate(x, y + h / 2, z));
}
/** Rounded rectangle outline, w by h about the origin, corner radius r. */
function rrect(w, h, r, n = 3) {
  const pts = [];
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], q) => {
    for (let i = 0; i <= n; i++) {
      const a = (q + i / n) * H;
      pts.push([sx * (w / 2 - r) + Math.cos(a) * r, sy * (h / 2 - r) + Math.sin(a) * r]);
    }
  });
  return pts;
}

// ---- paint from the decal sheet: plates, and solids in any colour ----
/** A patch painted on the decal sheet; returns its uv box [u0, v0, u1, v1]. */
function patch(pw, ph, paint) {
  const uv = decal(1, ph / pw, pw, paint).attributes.uv, e = 1.5 / 2048;
  let u0 = 1, v0 = 1, u1 = 0, v1 = 0;
  for (let i = 0; i < uv.count; i++) {
    u0 = Math.min(u0, uv.getX(i)), u1 = Math.max(u1, uv.getX(i));
    v0 = Math.min(v0, uv.getY(i)), v1 = Math.max(v1, uv.getY(i));
  }
  return [u0 + e, v0 + e, u1 - e, v1 - e];
}
const swatch = (css) => patch(8, 8, (c, w, h) => ((c.fillStyle = css), c.fillRect(0, 0, w, h)));
/** Give a solid one flat colour from a patch (it then goes in the decal bucket). */
function tint(g, p) {
  const n = g.attributes.position.count, uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) (uv[2 * i] = (p[0] + p[2]) / 2), (uv[2 * i + 1] = (p[1] + p[3]) / 2);
  return g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}
/** Stretch a part's own uv over a patch: bands along a tube. */
function skin(g, p) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p[0] + uv.getX(i) * (p[2] - p[0]), p[1] + uv.getY(i) * (p[3] - p[1]));
  return g;
}
/** Alternating bands of two colours, n of them, for skin(). */
const bands = (n, a, b) => patch(n * 12, 8, (c, w, h) => {
  for (let k = 0; k < n; k++) (c.fillStyle = k % 2 ? b : a), c.fillRect((k * w) / n, 0, w / n + 1, h);
});
/** A lettered plate. rows: [text, letter height as a share of the plate, colour]. */
function sign(w, h, px, bg, ink, rows, edge = ink) {
  return decal(w, h, px, (c, pw, ph) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, pw, ph);
    const lw = Math.max(2, ph * 0.035);
    if (edge) (c.strokeStyle = edge), (c.lineWidth = lw), c.strokeRect(lw, lw, pw - 2 * lw, ph - 2 * lw);
    c.textAlign = "center";
    c.textBaseline = "middle";
    let y = (ph * (1 - rows.reduce((s, r) => s + r[1] * 1.2, 0))) / 2;
    for (const [text, s, color] of rows) {
      c.font = `800 ${s * ph}px "Archivo Variable"`;
      c.fillStyle = color || ink;
      c.save();
      c.translate(pw / 2, y + s * ph * 0.64);
      c.scale(Math.min(1, (pw * 0.86) / c.measureText(text).width), 1);
      c.fillText(text, 0, 0);
      c.restore();
      y += s * ph * 1.2;
    }
  });
}
/** The material for a builder's decal bucket. */
export function decalMaterial(env, uniforms) {
  const m = steelMaterial({ env, uniforms, color: 0xffffff, rough: 0.6, metal: 0 });
  m.map = decalTexture();
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  return m;
}
/** One mesh per bucket of P. Lit lamp glass neither casts nor takes shadow,
 *  and puts its parts into the scene's glow lists (see "lit glass" below). */
export function emit(scene, P, mats) {
  const out = {};
  for (const [name, g] of P.merged()) {
    const mat = mats[name], lit = !!mat.userData.lit;
    const m = (out[name] = new THREE.Mesh(g, mat));
    m.castShadow = m.receiveShadow = !lit;
    scene.add(m);
    if (lit && scene.userData.glow) addGlow(scene.userData.glow, litParts(g), mat.userData);
  }
  return out;
}

/** Weathered painted steel: paint colour per vertex, rust and grime streaks
 *  from the shader, wet sheen. */
export function steelMaterial({ env, uniforms, color = 0xffffff, rough = 0.55, metal = 0.2 }) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, envMap: env, vertexColors: false });
  m.onBeforeCompile = (s) => {
    s.uniforms.uWet = uniforms.uWet;
    s.uniforms.uBias = uniforms.uBias;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWp2; varying vec3 vNw;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWp2 = (modelMatrix * vec4(transformed, 1.0)).xyz; vNw = normalize(mat3(modelMatrix) * objectNormal);");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uWet; uniform float uBias; varying vec3 vWp2; varying vec3 vNw;\n${NOISE}\nfloat tt_r;`)
      // decals: read the sheet as finely as the build-up can use (uBias)
      .replace("#include <map_fragment>", "#ifdef USE_MAP\n  diffuseColor *= texture2D( map, vMapUv, uBias );\n#endif")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
#ifdef TONE_MAPPING
// a headset's lightest levels: the paint as it came, wet (glsl.js uFvLite)
if (uFvLite > 0.5) {
  diffuseColor.rgb *= 0.9 * mix(1.0, 0.8, uWet);
  tt_r = mix(roughness, roughness * 0.55, uWet);
} else
#endif
{
  vec3 an = abs(vNw);
  vec2 p = an.y > 0.6 ? vWp2.xz : (an.x > an.z ? vWp2.zy : vWp2.xy);
  float streak = smoothstep(0.55, 0.9, tt_fbm(vec2(p.x * 3.0, p.y * 0.25)));
  float blotch = smoothstep(0.6, 0.85, tt_fbm(p * 1.5 + 3.0));
  float rust = max(streak * 0.55, blotch * 0.7);
  vec3 rustCol = mix(vec3(0.09, 0.035, 0.015), vec3(0.3, 0.12, 0.045), tt_fbm3(p * 6.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, rustCol, rust * 0.7);
  diffuseColor.rgb *= mix(0.75, 1.05, tt_fbm3(p * 0.7)) * mix(1.0, 0.8, uWet);
  tt_r = mix(roughness, 0.85, rust * 0.6);
  tt_r = mix(tt_r, tt_r * 0.55, uWet);
}`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = tt_r;");
  };
  { const ob = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { ob(s, r); withHeightShadow(s, uniforms); withHeadset(s, uniforms); }; }
  // colour, roughness and metalness are uniforms: every steel part shares one
  // compiled program, which keeps start-up short
  m.customProgramCacheKey = () => "tt-steel";
  return m;
}

/** A built-in material's share of the headset (glsl.js, "in a headset"):
 *  call from its onBeforeCompile, after any other change to its shaders. In
 *  a headset the light in the air is laid over it; on the page nothing of
 *  this is in its programs. Every material of three.js's kinds in the scene
 *  does this, or shows in a headset as if there were no air in front of it. */
export function withHeadset(s, uniforms) {
  s.uniforms.tFvAir = uniforms.tFvAir;
  s.uniforms.uFvLite = uniforms.uFvLite;
  s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${VR_VERT}`).replace("#include <project_vertex>", `#include <project_vertex>\n${VR_VERT_END}`);
  s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${VR_FRAG}`).replace("#include <tonemapping_fragment>", `${VR_SURFACE}\n#include <tonemapping_fragment>`);
}
/** A plain material of three.js's (rubber, rails, glass, plastics) with its
 *  share of the headset and nothing else changed. */
export function plainMaterial(uniforms, params) {
  const m = new THREE.MeshStandardMaterial(params);
  m.onBeforeCompile = (s) => withHeadset(s, uniforms);
  m.customProgramCacheKey = () => "tt-plain";
  return m;
}

// ---------------------------------------------------------------- lit glass
// Flood lenses, obstruction lights, lit windows. Across the yard most of them
// are smaller than a pixel yet hundreds of times brighter than the night
// around them. Drawn as geometry, whether a pixel's sample happens to land on
// one would decide how big the lamp, its glow and its streak on the wet
// ground come out, and all three would flash as the camera moves. Building
// the picture up over shifted frames (post.js) cannot settle it either: a
// sample that lands on a lamp one frame in sixteen swings its pixel between
// white and dark. So a small lit part never goes through the scene's pixels.
//
// - On the picture it is a patch of light drawn after the build-up, beside
//   the rain (coreMaterial): a box with the part's own spread, blurred by
//   what a small wet lens does to a point of light. A lamp far brighter than
//   white blows out a little past its outline with a smooth edge, and a
//   distant one keeps a visible size, the way both do on a sensor. It is
//   placed by formula, not by which pixels it happens to cover, and smeared
//   along the camera's own movement like everything else in the frame.
// - Its glow is one soft spot put straight into the glow's first level
//   (glowMaterial).
// - How much of it shows past whatever stands in front is looked up in the
//   scene's depth once a draw and kept for the last sixteen, a full round of
//   the shake (watchMaterial); both of the above use the average. One draw's
//   depth answers yes or no, and a lens half hidden behind a bracket would
//   come and go as the frames shift. Sixteen draws are also how long the
//   average takes to notice that a lamp has gone behind a stack, so while
//   the camera moves the last four looks cap it, and each look notes as well
//   whether the part is plainly behind something large: three such looks
//   running take its patch and its glow off the picture at once.
//
// Large lit parts (a window seen close) are drawn in the scene and glow from
// their own pixels, and the two fade into each other by size (uLitSplit).
// The ground's mirror is drawn once and blurred, so it takes every part as
// geometry, stretched to at least uLitMin pixels and dimmed by as much.

// what the shaders share: the part's centre, and its spread (aM: how far
// its corners lie from its centre, as a matrix) carried onto the screen in
// pixels of the target, as a long and a short direction and a width on each
const LIT_PART = /* glsl */ `
attribute vec3 aC; attribute vec3 aM0; attribute vec3 aM1; attribute vec3 aN;
struct TtPart { vec2 v1; vec2 v2; float w1; float w2; };
TtPart tt_part(mat4 mv, vec4 mc, vec2 target) {
  mat3 V = mat3(mv);
  mat3 M = mat3(aM0.x, aM1.x, aM1.y, aM1.x, aM0.y, aM1.z, aM1.y, aM1.z, aM0.z);
  mat3 Mv = V * M * transpose(V);
  float iz = -1.0 / mc.z;
  vec2 f = vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * 0.5 * target;
  vec3 j0 = vec3(1.0, 0.0, mc.x * iz) * (f.x * iz), j1 = vec3(0.0, 1.0, mc.y * iz) * (f.y * iz);
  float a = dot(j0, Mv * j0), b = dot(j0, Mv * j1), d = dot(j1, Mv * j1);
  float h = 0.5 * (a + d), q = sqrt(0.25 * (a - d) * (a - d) + b * b);
  TtPart p;
  p.v1 = abs(b) > 1e-6 * (a + d) ? normalize(vec2(h + q - d, b)) : (a >= d ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  p.v2 = vec2(-p.v1.y, p.v1.x);
  p.w1 = 2.0 * sqrt(max(h + q, 0.0));
  p.w2 = 2.0 * sqrt(max(h - q, 0.0));
  return p;
}
// a flat lens lights one way (aN, zero for a part that is lit all round)
float tt_faces(vec3 centre) {
  if (dot(aN, aN) < 0.5) return 1.0;
  return smoothstep(0.0, 0.08, dot(normalize(mat3(modelMatrix) * aN), normalize(cameraPosition - centre)));
}`;
// the part's sixteen slots in the table. x: how much of it shows: their
// average, which is exactly steady while the camera is. Once the camera
// moves (uLitMove), the older looks are of somewhere else, and a lamp that
// has just gone behind a box would hang on in front of it for a quarter of a
// second: then it is no more than the last four looks allow. y: 1 when the
// last three looks all found it plainly behind something (uLitSlot.x is the
// slot filled last).
const LIT_SHOWS = /* glsl */ `
attribute float aId;
uniform sampler2D tLitShows; uniform vec2 uLitShowsRes; uniform vec2 uLitSlot; uniform float uLitMove;
vec2 tt_litShows() {
  vec2 at = vec2(mod(aId, uLitShowsRes.x), floor(aId / uLitShowsRes.x)) + 0.5;
  float rows = uLitShowsRes.y / 16.0, s = 0.0, late = 0.0, gone = 1.0;
  for (int i = 0; i < 16; i++) {
    vec2 v = texture2D(tLitShows, (at + vec2(0.0, float(i) * rows)) / uLitShowsRes).rg;
    float age = mod(uLitSlot.x - float(i) + 16.0, 16.0);
    s += v.x;
    if (age < 3.5) late += v.x;
    if (age < 2.5) gone *= v.y;
  }
  return vec2(min(s / 16.0, mix(1.0, late / 4.0 + 0.25, uLitMove)), gone);
}`;

export function lampMaterial(uniforms, color, strength) {
  const uColor = { value: color.clone().multiplyScalar(strength) };
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uColor,
      uTarget: uniforms.uTarget,
      uLitMin: uniforms.uLitMin,
      uLitGain: uniforms.uLitGain,
      uLitSplit: uniforms.uLitSplit,
      uLitPatches: uniforms.uLitPatches,
      tFvAir: uniforms.tFvAir,
    },
    vertexShader: /* glsl */ `
${LIT_PART}
${VR_VERT}
uniform vec2 uTarget; uniform float uLitMin; uniform vec2 uLitSplit; uniform float uLitPatches;
varying float vDim;
void main() {
  mat4 mv = viewMatrix * modelMatrix;
  vec4 mc = mv * vec4(aC, 1.0);
  vec4 clip = projectionMatrix * (mv * vec4(position, 1.0));
  vDim = 1.0;
  if (mc.z < -0.5 && clip.w > 0.05) {
    TtPart p = tt_part(mv, mc, uTarget);
    // where small parts are patches on the picture (uLitPatches), the
    // geometry gives way to them by size
    float take = uLitPatches * (1.0 - smoothstep(uLitSplit.x, uLitSplit.y, p.w2));
    if (take >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float g1 = max(1.0, uLitMin / (p.w1 + 1e-4));
    float g2 = max(1.0, uLitMin / (p.w2 + 1e-4));
    vec4 cc = projectionMatrix * mc;
    vec2 o = (clip.xy / clip.w - cc.xy / cc.w) * 0.5 * uTarget;
    o = p.v1 * dot(o, p.v1) * g1 + p.v2 * dot(o, p.v2) * g2;
    clip.xy = (cc.xy / cc.w + o / (0.5 * uTarget)) * clip.w;
    vDim = (1.0 - take) / (g1 * g2);
  }
  vDim *= tt_faces((modelMatrix * vec4(aC, 1.0)).xyz);
  gl_Position = clip;
  ${VR_VERT_END}
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uColor; uniform float uLitGain;
varying float vDim;
${VR_FRAG}
void main() {
  gl_FragColor = vec4(uColor * (vDim * uLitGain), 0.0);
  ${VR_LIGHT}
  ${VR_ADD}
  #include <colorspace_fragment>
}`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
    depthWrite: false,
    fog: false,
    // (tone mapped only where three.js tone maps at all: in a headset)
    toneMapped: true,
  });
  m.userData.lit = true;
  m.userData.glow = glowMaterial(uniforms, uColor);
  m.userData.core = coreMaterial(uniforms, uColor);
  m.userData.watch = watchMaterial(uniforms);
  return m;
}
// The soft spot a lit part adds to the glow: one quad a part, drawn with no
// shake (the glow is worked out from single frames, so it must not depend on
// which way this frame's scene was shifted).
function glowMaterial(uniforms, uColor) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor,
      uGlowRes: uniforms.uGlowRes,
      uJit: uniforms.uJit,
      uLitSplit: uniforms.uLitSplit,
      uGlow: uniforms.uGlow,
      uCore: uniforms.uCore,
      tLitShows: uniforms.tLitShows,
      uLitShowsRes: uniforms.uLitShowsRes,
      uLitSlot: uniforms.uLitSlot,
      uLitMove: uniforms.uLitMove,
    },
    vertexShader: /* glsl */ `
${LIT_PART}
${LIT_SHOWS}
uniform vec2 uGlowRes; uniform vec2 uJit; uniform vec2 uLitSplit; uniform vec3 uGlow; uniform vec4 uCore; uniform vec3 uColor;
varying vec2 vQ; varying vec3 vE;
void main() {
  vQ = position.xy * 2.0;
  vE = vec3(0.0);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  mat4 mv = viewMatrix * modelMatrix;
  vec4 mc = mv * vec4(aC, 1.0);
  if (mc.z > -0.5) return;
  TtPart p = tt_part(mv, mc, uGlowRes);
  // (the glow's pixels are two of the scene's)
  float take = 1.0 - smoothstep(uLitSplit.x, uLitSplit.y, 2.0 * p.w2);
  float lit = take * tt_faces((modelMatrix * vec4(aC, 1.0)).xyz);
  if (lit <= 0.0) return;
  vec2 seen = tt_litShows();
  lit *= seen.x * (1.0 - seen.y * uCore.w);
  if (lit <= 0.0) return;
  vec4 cc = projectionMatrix * mc;
  // as wide as the part's own spread, and never under uGlow.y pixels: a
  // narrower spot would be brighter or dimmer by where its centre fell
  // between pixels
  float r1 = sqrt(0.665 * p.w1 * p.w1 + uGlow.y * uGlow.y), r2 = sqrt(0.665 * p.w2 * p.w2 + uGlow.y * uGlow.y);
  // The light as an evenly sampled scene would have handed it to the glow:
  // spread over the scene pixels the part touches (one more than its own
  // width each way, half a pixel here), dimmed by the rain between here and
  // there (the fog pass's own figure is taken at whatever stands behind the
  // lens, which for a distant lamp is the sky), then squeezed the way the
  // glow's first level squeezes every bright pixel.
  float a1 = p.w1 + 0.5, a2 = p.w2 + 0.5;
  vec3 c = uColor * (exp(-uGlow.z * min(-mc.z, 160.0)) * p.w1 * p.w2 / (a1 * a2));
  c /= 1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722)) * 0.002;
  vE = c * (uGlow.x * lit * a1 * a2 / (1.0472 * r1 * r2));
  vec2 o = p.v1 * (vQ.x * r1) + p.v2 * (vQ.y * r2);
  gl_Position = vec4((cc.xy / cc.w - 2.0 * uJit + o / (0.5 * uGlowRes)) * cc.w, cc.z, cc.w);
}`,
    fragmentShader: /* glsl */ `
varying vec2 vQ; varying vec3 vE;
void main() {
  float k = max(1.0 - dot(vQ, vQ), 0.0);
  gl_FragColor = vec4(vE * k * k, 0.0);
}`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
}
// A small lit part on the picture: one quad a part, drawn onto the rain's
// layer through the lens (post.js), with the camera as it stands (no shake).
// uCore: how far the lens spreads a point of light (pixels of the picture;
// an edge falls to a third in that distance), a strength, the light too
// faint to be worth a pixel, and whether a part plainly behind something
// large is dropped at once.
function coreMaterial(uniforms, uColor) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor,
      uOut: uniforms.uOut,
      uTarget: uniforms.uTarget,
      uLitSplit: uniforms.uLitSplit,
      uGlow: uniforms.uGlow,
      uCore: uniforms.uCore,
      uPrevVP: uniforms.uPrevVP,
      tLitShows: uniforms.tLitShows,
      uLitShowsRes: uniforms.uLitShowsRes,
      uLitSlot: uniforms.uLitSlot,
      uLitMove: uniforms.uLitMove,
      uLensK: uniforms.uLensK,
      uLensA: uniforms.uLensA,
    },
    vertexShader: /* glsl */ `
${LIT_PART}
${LIT_SHOWS}
${LENS_GLSL}
uniform vec3 uColor; uniform vec2 uOut; uniform vec2 uTarget; uniform vec2 uLitSplit; uniform vec3 uGlow; uniform vec4 uCore;
uniform mat4 uPrevVP;
varying vec2 vU; varying vec3 vBox; varying vec3 vE;
void main() {
  vU = vec2(0.0);
  vBox = vec3(1.0);
  vE = vec3(0.0);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  mat4 mv = viewMatrix * modelMatrix;
  vec4 wc = modelMatrix * vec4(aC, 1.0);
  vec4 mc = viewMatrix * wc;
  if (mc.z > -0.5) return;
  TtPart p = tt_part(mv, mc, uTarget);
  float lit = (1.0 - smoothstep(uLitSplit.x, uLitSplit.y, p.w2)) * tt_faces(wc.xyz);
  if (lit <= 0.0) return;
  vec4 cc = projectionMatrix * mc;
  vec2 su = cc.xy / cc.w * 0.5 + 0.5;
  if (su.x < -0.2 || su.x > 1.2 || su.y < -0.2 || su.y > 1.2) return;
  // (x: how much of it shows. y: plainly behind something large, so gone at
  // once; the average takes sixteen draws to say so, and a lamp would hang
  // over the stack it has just gone behind.)
  vec2 seen = tt_litShows();
  if (seen.x <= 0.0 || seen.y * uCore.w > 0.5) return;
  // Through the lens: where it falls on the picture, and how many times
  // larger the picture is there than the scene, across the radius (mt) and
  // along it (mr).
  vec3 t = tt_undistort(su);
  vec2 A = vec2(uLensA, 1.0);
  vec2 cp = (t.xy - 0.5) * A;
  float q = dot(cp, cp);
  vec2 rh = q > 1e-9 ? cp * inversesqrt(q) : vec2(1.0, 0.0);
  float mt = t.z, mr = tt_lensN() / (1.0 + 3.0 * uLensK * q + 1.25 * uLensK * q * q);
  // The part's two half-widths as arrows on the picture, in its pixels. What
  // is hidden of it comes off its size, not its brightness: half a lens
  // behind a bracket is a smaller lamp, as bright as ever.
  float sc = sqrt(seen.x) * uOut.y / uTarget.y;
  vec2 a1 = p.v1 * (0.5 * p.w1 * sc), a2 = p.v2 * (0.5 * p.w2 * sc);
  float d1 = dot(a1, rh), d2 = dot(a2, rh);
  a1 = (a1 - rh * d1) * mt + rh * (d1 * mr);
  a2 = (a2 - rh * d2) * mt + rh * (d2 * mr);
  float area = abs(a1.x * a2.y - a1.y * a2.x);
  // and half of how far the camera's movement carried it during the
  // exposure (limited like the scene's own motion blur)
  vec2 mo = vec2(0.0);
  vec4 was = uPrevVP * wc;
  if (was.w > 0.05) {
    vec2 d = clamp(su - (was.xy / was.w * 0.5 + 0.5), -0.04, 0.04) * A;
    float dr = dot(d, rh);
    mo = ((d - rh * dr) * mt + rh * (dr * mr)) * (0.5 * uOut.y);
  }
  // The box that has the spread of all three: its two directions and its
  // half-sizes. The light stays what it was, over whatever area that is.
  float sxx = a1.x * a1.x + a2.x * a2.x + mo.x * mo.x, sxy = a1.x * a1.y + a2.x * a2.y + mo.x * mo.y, syy = a1.y * a1.y + a2.y * a2.y + mo.y * mo.y;
  float hm = 0.5 * (sxx + syy), qd = sqrt(0.25 * (sxx - syy) * (sxx - syy) + sxy * sxy);
  vec2 e1 = abs(sxy) > 1e-6 * (sxx + syy) ? normalize(vec2(hm + qd - syy, sxy)) : (sxx >= syy ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  vec2 e2 = vec2(-e1.y, e1.x);
  float h1 = sqrt(max(hm + qd, 0.0)), h2 = sqrt(max(hm - qd, 0.0));
  // (dimmed by the rain between here and there, as its glow is)
  vE = uColor * (uCore.y * lit * exp(-uGlow.z * min(-mc.z, 160.0)) * area / max(h1 * h2, 1e-5));
  // the quad reaches as far as the blur carries anything worth a pixel
  vec2 ext = vec2(h1, h2) + uCore.x * log(max(dot(vE, vec3(0.2126, 0.7152, 0.0722)) / uCore.z, 2.0)) + 1.0;
  vU = position.xy * 2.0 * ext;
  vBox = vec3(h1, h2, 1.0 / uCore.x);
  gl_Position = vec4(t.xy * 2.0 - 1.0 + (e1 * vU.x + e2 * vU.y) * 2.0 / uOut, 0.0, 1.0);
}`,
    fragmentShader: /* glsl */ `
varying vec2 vU; varying vec3 vBox; varying vec3 vE;
// a box of half-size h, blurred by the lens: how much of it reaches u
float tt_reach(float u, float h) {
  return 1.0 / (1.0 + exp(clamp((u - h) * vBox.z, -60.0, 60.0))) - 1.0 / (1.0 + exp(min((u + h) * vBox.z, 60.0)));
}
void main() {
  vec2 u = abs(vU);
  gl_FragColor = vec4(vE * (tt_reach(u.x, vBox.x) * tt_reach(u.y, vBox.y)), 0.0);
}`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
}
// How much of each lit part shows: one point a part, drawn into one of that
// part's sixteen pixels of a small table (uLitSlot.x says which; post.js
// goes round them). The scene's depth is looked up at the part's centre and
// a little to each side, in the scene as this draw shifted it; anything
// within reach of the part's own housing does not count (a lens a pixel wide
// shares that pixel with its visor). With it goes whether the part is
// plainly behind something large: nine places, out to eight scene pixels
// across or the part's own size and a margin, all with something nearer. (A
// lamp head's own brackets and the next lamp along are never that large,
// and a truss has gaps.)
const watchers = new WeakMap();
function watchMaterial(uniforms) {
  if (!watchers.has(uniforms)) {
    watchers.set(
      uniforms,
      new THREE.ShaderMaterial({
        uniforms: { uGlowRes: uniforms.uGlowRes, uLitShowsRes: uniforms.uLitShowsRes, uLitSlot: uniforms.uLitSlot, tSceneDepth: uniforms.tSceneDepth },
        vertexShader: /* glsl */ `
${LIT_PART}
attribute float aId;
uniform vec2 uGlowRes; uniform vec2 uLitShowsRes; uniform sampler2D tSceneDepth; uniform vec2 uLitSlot;
varying vec2 vShows;
float tt_shows(vec2 uv, float z) {
  float d = texture2D(tSceneDepth, uv).r;
  float n = projectionMatrix[3][2] / (projectionMatrix[2][2] - 1.0), f = projectionMatrix[3][2] / (projectionMatrix[2][2] + 1.0);
  return step(z, n * f / (f - d * (f - n)));
}
void main() {
  float rows = uLitShowsRes.y / 16.0;
  gl_Position = vec4((vec2(mod(aId, uLitShowsRes.x), floor(aId / uLitShowsRes.x) + uLitSlot.x * rows) + 0.5) / uLitShowsRes * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = 1.0;
  vShows = vec2(1.0, 0.0);
  mat4 mv = viewMatrix * modelMatrix;
  vec4 mc = mv * vec4(aC, 1.0);
  vec4 cc = projectionMatrix * mc;
  vec2 uv = cc.xy / cc.w * 0.5 + 0.5;
  if (mc.z > -0.5 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    // off the scene there is nothing to look up: the slot keeps what it
    // had, or on a fresh start (uLitSlot.y) says it shows
    if (uLitSlot.y < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  TtPart p = tt_part(mv, mc, uGlowRes);
  float z = -mc.z - (0.6 + 0.004 * -mc.z);
  vec2 s1 = p.v1 * max(0.25 * p.w1, 0.5) / uGlowRes, s2 = p.v2 * max(0.25 * p.w2, 0.5) / uGlowRes;
  float mid = tt_shows(uv, z);
  vShows.x = (mid * 2.0 + tt_shows(uv + s1, z) + tt_shows(uv - s1, z) + tt_shows(uv + s2, z) + tt_shows(uv - s2, z)) / 6.0;
  // (the glow's pixels are two of the scene's)
  vec2 b1 = p.v1 * max(0.5 * p.w1 + 0.75, 2.0) / uGlowRes, b2 = p.v2 * max(0.5 * p.w2 + 0.75, 2.0) / uGlowRes, d1 = 0.7 * (b1 + b2), d2 = 0.7 * (b1 - b2);
  vShows.y = 1.0 - min(1.0, mid + tt_shows(uv + b1, z) + tt_shows(uv - b1, z) + tt_shows(uv + b2, z) + tt_shows(uv - b2, z)
    + tt_shows(uv + d1, z) + tt_shows(uv - d1, z) + tt_shows(uv + d2, z) + tt_shows(uv - d2, z));
}`,
        fragmentShader: /* glsl */ `
varying vec2 vShows;
void main() {
  gl_FragColor = vec4(vShows, 0.0, 1.0);
}`,
        blending: THREE.NoBlending,
        depthTest: false,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    );
  }
  return watchers.get(uniforms);
}
/** glow: { spots, cores, watch: scenes; parts: how many so far }. Adds a
 *  bucket's parts to all three: a quad each for its soft spot and for its
 *  patch on the picture, a point each for its watch. */
function addGlow(glow, parts, { glow: spotMaterial, core, watch }) {
  const ids = Float32Array.from({ length: parts.count }, (_, i) => glow.parts + i);
  glow.parts += parts.count;
  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute("position", quad.getAttribute("position"));
  for (const k of ["aC", "aM0", "aM1", "aN"]) g.setAttribute(k, new THREE.InstancedBufferAttribute(parts[k], 3));
  g.setAttribute("aId", new THREE.InstancedBufferAttribute(ids, 1));
  g.instanceCount = parts.count;
  for (const [list, material] of [[glow.spots, spotMaterial], [glow.cores, core]]) {
    const quads = new THREE.Mesh(g, material);
    quads.frustumCulled = false;
    list.add(quads);
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute("position", new THREE.BufferAttribute(parts.aC, 3));
  for (const k of ["aC", "aM0", "aM1", "aN"]) pg.setAttribute(k, new THREE.BufferAttribute(parts[k], 3));
  pg.setAttribute("aId", new THREE.BufferAttribute(ids, 1));
  const points = new THREE.Points(pg, watch);
  points.frustumCulled = false;
  glow.watch.add(points);
}
/** The direction a flat part lights: its thin way, pointing down. Null for a
 *  part that is not flat, or stands upright (a window is lit from both sides
 *  as far as this goes: its wall hides the back). m: the six numbers of the
 *  matrix of its spread. */
export function litNormal([xx, yy, zz], [xy, xz, yz]) {
  // the eigenvector of the smallest eigenvalue, by Jacobi rotations
  const A = [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]], Q = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 12; sweep++) {
    for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(A[i][j]) < 1e-15) continue;
      const th = 0.5 * Math.atan2(2 * A[i][j], A[j][j] - A[i][i]), c = Math.cos(th), s = Math.sin(th);
      for (let k = 0; k < 3; k++) {
        const aki = A[k][i], akj = A[k][j];
        A[k][i] = c * aki - s * akj;
        A[k][j] = s * aki + c * akj;
      }
      for (let k = 0; k < 3; k++) {
        const aik = A[i][k], ajk = A[j][k];
        A[i][k] = c * aik - s * ajk;
        A[j][k] = s * aik + c * ajk;
        const qki = Q[k][i], qkj = Q[k][j];
        Q[k][i] = c * qki - s * qkj;
        Q[k][j] = s * qki + c * qkj;
      }
    }
  }
  const order = [0, 1, 2].sort((a, b) => A[a][a] - A[b][b]), lo = order[0];
  if (!(A[lo][lo] < 0.04 * A[order[1]][order[1]])) return null;
  const n = [Q[0][lo], Q[1][lo], Q[2][lo]];
  if (Math.abs(n[1]) < 0.2) return null;
  return n[1] > 0 ? n.map((v) => -v) : n;
}
/** Give each separate part of a lit bucket its centre (aC), its spread (aM0,
 *  aM1: the six numbers of the matrix of how its corners lie around the
 *  centre; for a box that is its half-sizes squared, along its own axes) and
 *  the way it lights (aN). Returns the same per part, for the glow. */
export function litParts(g) {
  const pos = g.attributes.position, n = pos.count;
  // corners that share a place are one corner; faces that share a corner are one part
  const ids = new Map(), corner = new Int32Array(n), pts = [];
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;
    let id = ids.get(k);
    if (id === undefined) {
      id = pts.length;
      ids.set(k, id);
      pts.push([pos.getX(i), pos.getY(i), pos.getZ(i)]);
    }
    corner[i] = id;
  }
  const up = Int32Array.from(pts, (_, i) => i);
  const root = (i) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  const ix = g.index.array;
  for (let t = 0; t < ix.length; t += 3) {
    const a = root(corner[ix[t]]);
    up[root(corner[ix[t + 1]])] = a;
    up[root(corner[ix[t + 2]])] = a;
  }
  const parts = new Map();
  pts.forEach((p, i) => {
    const r = root(i);
    if (!parts.has(r)) parts.set(r, []);
    parts.get(r).push(p);
  });
  const facts = new Map();
  for (const [r, list] of parts) {
    const c = [0, 1, 2].map((k) => list.reduce((s, p) => s + p[k], 0) / list.length);
    const m = (i, j) => list.reduce((s, p) => s + (p[i] - c[i]) * (p[j] - c[j]), 0) / list.length;
    const m0 = [m(0, 0), m(1, 1), m(2, 2)], m1 = [m(0, 1), m(0, 2), m(1, 2)];
    facts.set(r, [c, m0, m1, litNormal(m0, m1) ?? [0, 0, 0]]);
  }
  const names = ["aC", "aM0", "aM1", "aN"];
  const perVertex = names.map(() => new Float32Array(n * 3)), perPart = names.map(() => new Float32Array(parts.size * 3));
  for (let i = 0; i < n; i++) facts.get(root(corner[i])).forEach((v, k) => perVertex[k].set(v, i * 3));
  [...facts.values()].forEach((f, i) => f.forEach((v, k) => perPart[k].set(v, i * 3)));
  const out = { count: parts.size };
  names.forEach((name, k) => {
    g.setAttribute(name, new THREE.BufferAttribute(perVertex[k], 3));
    out[name] = perPart[k];
  });
  return out;
}

/** High-mast floodlights: 35 m, 20-sided folded galvanised poles in four
 *  slip-jointed lengths, 0.75 m across at the flange, with a raise-and-lower
 *  lantern carriage worked by a winch behind the door at the foot. */
export function buildMasts({ scene, env, uniforms }) {
  const P = new Parts();
  const F = Math.PI / 20; // half a facet: turns a flat of the pole to face +z
  const R = (y) => 0.375 - ((y - 0.38) * 0.25) / 34.62; // pole radius at height y
  const hoopPaint = bands(11, "#d9a514", "#141414"), earthPaint = bands(26, "#3f8f3a", "#d8c21c");
  const brass = swatch("#a58a3c");
  const doorTag = sign(0.2, 0.11, 144, "#d9a514", "#111", [["DANGER 400 V", 0.27], ["WINCH INSIDE - ISOLATE", 0.15], ["BEFORE OPENING", 0.15]]);
  const kioskTag = decal(0.12, 0.12, 96, (c, w, h) => {
    // yellow warning triangle with a lightning flash
    c.fillStyle = "#e3b616";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = c.fillStyle = "#111";
    c.lineWidth = w * 0.06;
    c.lineJoin = "round";
    c.beginPath(), c.moveTo(w * 0.5, h * 0.1), c.lineTo(w * 0.92, h * 0.86), c.lineTo(w * 0.08, h * 0.86), c.closePath(), c.stroke();
    c.beginPath(), c.moveTo(w * 0.55, h * 0.3), c.lineTo(w * 0.4, h * 0.56), c.lineTo(w * 0.5, h * 0.56), c.lineTo(w * 0.44, h * 0.78), c.lineTo(w * 0.62, h * 0.48), c.lineTo(w * 0.52, h * 0.48), c.closePath(), c.fill();
  });
  MASTS.forEach((mast, i) => P.group(mast.x, mast.z, 0, (p) => {
    const no = String(i + 1).padStart(2, "0");
    // ---- foot: plinth with a chamfered edge, grout pad, flange, anchor bolts ----
    p.add("concrete", box(1.8, 0.37, 1.8, 0, 0.065, 0), taper(1.8, 1.7, 0.05, 0, 0.25, 0), cyl(0.6, 0.585, 0.04, 0, 0.3, 0, 20));
    p.add("galv", flat(at(cyl(0.56, 0.56, 0.04, 0, 0.34, 0, 20), 0, 0, 0, F)));
    for (let k = 0; k < 12; k++) {
      const a = ((k + 0.5) / 12) * TAU, bx = Math.sin(a) * 0.475, bz = Math.cos(a) * 0.475;
      // washer, nut and the projecting thread of an M36 anchor bolt
      p.add("galv", bolt(0.047, 0.012, bx, 0.38, bz, 10), at(bolt(0.036, 0.04), bx, 0.392, bz, a * 5), cyl(0.019, 0.019, 0.07, bx, 0.43, bz, 6));
      // gusset between each pair of bolts
      p.add("galv", at(extrude([[0, 0], [0.155, 0], [0.155, 0.03], [0, 0.22]], 0.016), Math.sin(a - TAU / 24) * 0.365, 0.38, Math.cos(a - TAU / 24) * 0.365, a - TAU / 24 - H));
    }
    // ---- the pole: four lengths, each sleeved 2 cm over the one below ----
    const J = [0.38, 10.4, 20.2, 28.6, MAST_H];
    for (let k = 0; k < 4; k++) p.add("galv", flat(at(cyl(R(J[k]) + (k ? 0.02 : 0), R(J[k + 1]), J[k + 1] - J[k], 0, J[k], 0, 20), 0, 0, 0, F)));
    // ---- winch door facing +z: welded frame, flush leaf, hinges, two
    // triangle-key locks and a padlocked hasp ----
    const rd = R(1.35) * Math.cos(F);
    p.add("galv", at(extrude(rrect(0.4, 0.92, 0.08), 0.1, [rrect(0.3, 0.82, 0.045)]), 0, 1.35, rd - 0.02));
    p.add("galv", at(extrude(rrect(0.288, 0.808, 0.04), 0.02), 0, 1.35, rd + 0.012));
    for (const y of [1.05, 1.57]) p.add("dark", cyl(0.016, 0.016, 0.1, -0.2, y, rd + 0.036, 8), box(0.06, 0.06, 0.012, -0.17, y + 0.05, rd + 0.03));
    for (const y of [1.04, 1.66]) p.add("dark", at(cyl(0.024, 0.02, 0.016, 0, 0, 0, 10), 0.105, y, rd + 0.02, 0, H));
    p.add("dark", box(0.11, 0.036, 0.012, 0.16, 1.36, rd + 0.034), at(new THREE.TorusGeometry(0.017, 0.006, 5, 8, Math.PI), 0.185, 1.335, rd + 0.05));
    p.add("decal", tint(box(0.046, 0.044, 0.022, 0.185, 1.296, rd + 0.05), brass), at(doorTag.clone(), -0.02, 1.53, rd + 0.026));
    // ---- number plate strapped on with two stainless bands, facing both ways along the lane ----
    const id = sign(0.34, 0.15, 192, "#e8e6dc", "#14181c", [[`HM-${no}`, 0.5], ["KRCT  BERTH 7  35 m", 0.15]]);
    for (const y of [1.56, 1.68]) p.add("galv", flat(at(cyl(R(y) + 0.006, R(y) + 0.006, 0.022, 0, y - 0.011, 0, 20), 0, 0, 0, F)));
    for (const s of [-1, 1]) {
      const rp = R(1.62) * Math.cos(F);
      p.add("galv", box(0.012, 0.17, 0.36, s * (rp + 0.018), 1.62, 0), box(0.07, 0.03, 0.34, s * (rp - 0.022), 1.56, 0), box(0.07, 0.03, 0.34, s * (rp - 0.022), 1.68, 0));
      p.add("decal", at(id.clone(), s * (rp + 0.027), 1.62, 0, s * H));
    }
    // ---- earth lead: lug on the pole, green and yellow cable over the flange
    // and the plinth into a duct at its side ----
    const ea = (307.5 / 360) * TAU, ex = Math.sin(ea), ez = Math.cos(ea);
    const lead = [[0.388, 0.64], [0.392, 0.5], [0.41, 0.42], [0.47, 0.394], [0.55, 0.394], [0.582, 0.375], [0.6, 0.335], [0.64, 0.313], [0.8, 0.312], [1.05, 0.312], [1.1, 0.295], [1.143, 0.25], [1.147, 0.15], [1.147, 0.03]];
    p.add("decal", skin(tube(lead.map(([r, y]) => [ex * r, y, ez * r]), 0.011, 6, 40), earthPaint));
    p.add("galv", at(box(0.05, 0.07, 0.014, 0, 0, 0), ex * 0.378, 0.65, ez * 0.378, ea), at(bolt(0.013, 0.012), ex * 0.385, 0.665, ez * 0.385, ea, H));
    p.add("dark", cyl(0.03, 0.03, 0.14, ex * 1.147, 0, ez * 1.147, 8));
    // ---- cable kiosk on the plinth corner: plinth channel, body, sloped
    // rain roof, door with hinges, swing handle, louvres, conduits to the pole ----
    p.group(Math.sin(0.75 * Math.PI) * 0.85, Math.cos(0.75 * Math.PI) * 0.85, 0.75 * Math.PI, (k) => {
      k.add("dark", box(0.5, 0.06, 0.26, 0, 0.33, 0), box(0.03, 0.15, 0.022, 0.17, 0.86, 0.152), at(cyl(0.02, 0.02, 0.02, 0, 0, 0, 8), 0.17, 0.92, 0.14, 0, H));
      k.add("galv", rbox(0.5, 0.95, 0.26, 0.014, 0, 0.835, 0, 0, 0, 0, 1), box(0.57, 0.03, 0.33, 0, 1.325, 0.012, 0, 0.1), box(0.44, 0.84, 0.012, 0, 0.83, 0.136));
      for (const y of [0.58, 1.1]) k.add("dark", cyl(0.013, 0.013, 0.09, -0.228, y, 0.14, 6));
      for (let j = 0; j < 3; j++) k.add("dark", box(0.26, 0.018, 0.016, -0.02, 1.1 + j * 0.04, 0.146, 0, 0.5));
      k.add("decal", at(kioskTag.clone(), -0.06, 0.9, 0.1445), at(id.clone().scale(0.5, 0.5, 1), 0, 0.72, 0.1445));
      for (const x of [-0.07, 0.07]) k.add("dark", rod(V(x, 0.74, -0.12), V(x, 0.74, -0.5), 0.022), at(bolt(0.033, 0.03), x, 0.74, -0.13, 0, -H), at(bolt(0.033, 0.03), x, 0.74, -0.455, 0, -H));
    });
    // ---- four impact hoops, 114 mm tube, banded yellow and black, bolted down ----
    for (let q = 0; q < 4; q++) p.group(0, 0, q * H, (h) => {
      const leg = [[0.5, 0.02], [0.5, 0.45], [0.5, 0.8], [0.44, 0.94], [0.3, 1], [0, 1]];
      const path = [...leg, ...leg.slice(0, 5).reverse().map(([x, y]) => [-x, y])];
      h.add("decal", skin(tube(path.map(([x, y]) => [x, y, 1.1]), 0.057, 10, 24), hoopPaint));
      for (const x of [-0.5, 0.5]) {
        h.add("galv", box(0.2, 0.016, 0.2, x, 0.008, 1.1));
        for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) h.add("galv", bolt(0.015, 0.014, x + dx * 0.07, 0.016, 1.1 + dz * 0.07));
      }
    });
    // ---- head: pulley frame under a spun dome, lightning finial, obstruction light ----
    p.add("galv", cyl(0.16, 0.16, 0.42, 0, MAST_H - 0.07, 0, 12), twoSided(lathe([[0.02, 0.78], [0.3, 0.74], [0.6, 0.6], [0.74, 0.42], [0.76, 0.35]], 16)).translate(0, MAST_H, 0));
    p.add("galv", rod(V(0, MAST_H + 0.75, 0), V(0, MAST_H + 2.6, 0), 0.02, 6, 0.007));
    p.add("dark", cyl(0.06, 0.06, 0.07, 0.3, MAST_H + 0.71, 0, 10), cyl(0.062, 0.062, 0.025, 0.3, MAST_H + 0.92, 0, 10));
    p.add("red", cyl(0.052, 0.045, 0.14, 0.3, MAST_H + 0.78, 0, 10));
    // three hoist ropes over the head sheaves down to the carriage ring
    const cy = MAST_H - 0.79;
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU + 0.5, sx = Math.sin(a), sz = Math.cos(a);
      p.add("galv", beam(V(0, MAST_H + 0.28, 0), V(sx * 0.56, MAST_H + 0.28, sz * 0.56), 0.14, 0.1));
      p.add("dark", at(cyl(0.12, 0.12, 0.05, 0, -0.025, 0, 10), sx * 0.48, MAST_H + 0.28, sz * 0.48, a, 0, H), rod(V(sx * 0.6, cy, sz * 0.6), V(sx * 0.6, MAST_H + 0.28, sz * 0.6), 0.013, 6));
      // guide arm and roller that steady the ring on the pole
      p.add("galv", beam(V(sx * 0.6, cy, sz * 0.6), V(sx * 0.19, cy, sz * 0.19), 0.05), cyl(0.045, 0.045, 0.1, sx * 0.18, cy - 0.05, sz * 0.18, 8));
    }
    // lantern carriage: guide ring, spokes, and a frame that carries the flood bars
    p.add("galv", new THREE.TorusGeometry(0.6, 0.04, 6, 24).rotateX(H).translate(0, cy, 0));
    const bx = 1.5 + 0.46 * Math.cos(0.95) + 0.108 * Math.sin(0.95), by = MAST_H - 0.3 + 0.46 * Math.sin(0.95) - 0.108 * Math.cos(0.95);
    for (const s of [-1, 1]) {
      p.add("galv", beam(V(s * 0.6, cy, 0), V(s * (bx + 0.25), cy, 0), 0.07), beam(V(0, cy, s * 0.6), V(0, cy, s * 2.42), 0.07), box(2 * bx + 0.58, 0.08, 0.08, 0, cy, s * 2.42));
      for (const e of [-1, 1]) p.add("galv", beam(V(s * (bx + 0.25), cy, e * 2.42), V(s * bx, by, e * 2.42), 0.07), beam(V(s * 0.9, cy, e * 2.42), V(s * bx, by, e * 2.42), 0.06));
    }
    // two banks of five floodheads, two rows each, aimed both ways along the
    // lanes and tilted down 55 degrees. The lit glass is where it always was;
    // each lens sits on a die-cast body with its driver box, a visor and a yoke.
    for (const a of [0, Math.PI]) {
      const ry = -a + H;
      for (let row = 0; row < 2; row++)
        for (let col = -2; col <= 2; col++) {
          const fx = Math.cos(a) * (1.5 + row * 0.25), fz = col * 0.95, fy = MAST_H - 0.3 - row * 0.8, y0 = -0.108;
          const T = (g) => at(g, fx, fy, fz, ry, -0.95);
          p.add(mast.kind, box(0.8, 0.54, 0.02, fx + Math.cos(a) * 0.09, fy - 0.06, fz, ry, -0.95));
          p.add("dark", T(flat(taper(1, 0.66, 0.2, 0, 0, 0).scale(0.9, 1, 0.64).rotateX(H).translate(0, y0, 0.012))));
          for (const e of [-1, 1]) p.add("dark", T(box(0.025, 0.07, 0.38, e * 0.4625, y0, 0.27)));
          p.add("dark", T(box(0.9, 0.016, 0.19, 0, y0 + 0.328, -0.08)), T(box(0.5, 0.3, 0.07, 0, y0, 0.24)));
          if (!col) p.add("galv", T(box(4.92, 0.08, 0.08, 0, y0, 0.46)));
        }
    }
  }));
  const steel = (color, rough, metal) => steelMaterial({ env, uniforms, color, rough, metal });
  const m = emit(scene, P, {
    galv: steel(0xa4a7a8, 0.42, 0.3), // hot-dip galvanised
    dark: steel(0x55585a, 0.6, 0.4),
    concrete: steel(0x77746d, 0.9, 0),
    decal: decalMaterial(env, uniforms),
    led: lampMaterial(uniforms, LAMP.led, 9000),
    sodium: lampMaterial(uniforms, LAMP.sodium, 4500),
    red: lampMaterial(uniforms, LAMP.red, 500),
  });
  return { meshes: [m.galv, m.dark, m.concrete, m.decal], lamps: [m.led, m.sodium, m.red] };
}

/** Handrail along a line: two rails and a post about every 1.5 m. */
function rail(a, b, h = 1.1) {
  const up = V(0, h, 0), mid = V(0, h * 0.5, 0);
  const out = [beam(a.clone().add(up), b.clone().add(up), 0.05), beam(a.clone().add(mid), b.clone().add(mid), 0.04)];
  const n = Math.max(1, Math.round(a.distanceTo(b) / 1.5));
  for (let i = 0; i <= n; i++) {
    const p = a.clone().lerp(b, i / n);
    out.push(beam(p, p.clone().add(up), 0.05));
  }
  return out;
}
/** A ladder from a up to b: flat stiles 0.45 m apart along `across`, a rung every 0.28 m. */
function ladder(a, b, across) {
  const s = across.clone().multiplyScalar(0.225), len = a.distanceTo(b), out = [];
  for (const e of [-1, 1]) out.push(beam(a.clone().addScaledVector(s, e), b.clone().addScaledVector(s, e), across.x ? 0.02 : 0.06, across.x ? 0.06 : 0.02));
  for (let d = 0.14; d < len - 1.2; d += 0.28) {
    const p = a.clone().lerp(b, d / len);
    out.push(beam(p.clone().sub(s), p.clone().add(s), 0.026));
  }
  return out;
}
/** A stair flight from the edge of one landing (a) up to the next (b): two
 *  stringers and a tread for every 0.2 m of rise. Returns [treads, stringers, handrails]. */
function flight(a, b, w = 0.8) {
  const run = V(b.x - a.x, 0, b.z - a.z), n = Math.round((b.y - a.y) / 0.2), treads = [], steel = [], rails = [];
  const alongX = Math.abs(run.x) > Math.abs(run.z), going = run.length() / (n - 1);
  for (const e of [-1, 1]) {
    const o = alongX ? V(0, 0, (e * w) / 2) : V((e * w) / 2, 0, 0), d = o.clone().setY(-0.03);
    steel.push(beam(a.clone().add(d), b.clone().add(d), alongX ? 0.24 : 0.04, alongX ? 0.04 : 0.24));
    rails.push(rail(a.clone().add(o), b.clone().add(o), 1.05));
  }
  for (let i = 1; i < n; i++) {
    const t = (i - 0.5) / (n - 1), y = a.y + (i / n) * (b.y - a.y) - 0.015;
    treads.push(alongX ? box(going + 0.02, 0.03, w, a.x + run.x * t, y, a.z) : box(w, 0.03, going + 0.02, a.x, y, a.z + run.z * t));
  }
  return [treads, steel, rails];
}

/** Ship-to-shore crane, parked with the boom raised, storm pins down and
 *  tie-downs made fast. Proportions follow a post-Panamax crane: 30.5 m rail
 *  gauge, 18 m clear between the legs on each rail, trolley girder 46 m up,
 *  a 58 m boom and the apex at 82 m. Each corner rides on eight 720 mm
 *  double-flanged wheels in four bogies under equaliser beams. */
export function buildCrane({ scene, env, uniforms }) {
  const { x, zWater, zLand, gauge } = CRANE;
  const P = new Parts();
  const hx = gauge / 2, girderY = 46, sillY = 14.5, zMid = (zWater + zLand) / 2;
  const RT = 0.035, AY = RT + 0.36; // rail head; axle height
  const PY = 3.7; // door platforms and the foot of the stair tower
  const colliders = [];
  // ---- paint ----
  const redP = swatch("#a3160f"), amberP = swatch("#b0640a"), blackP = swatch("#101010");
  const stripeA = decal(3.26, 0.5, 256, (c, w, h) => hazard(c, w, h));
  const stripeB = decal(0.56, 0.36, 96, (c, w, h) => hazard(c, w, h, "#d9a514", "#161616", h * 0.5));
  const qc = sign(3.6, 1.12, 512, "#1f3f63", "#e9e7df", [["QC 03", 0.72]]);
  const maker = sign(14, 1.9, 512, "#1f3f63", "#e9e7df", [["O D E M A R K", 0.6]], null);
  const swl = sign(1.05, 0.75, 256, "#e6e3d8", "#15191d", [["QC 03", 0.2], ["SWL 65 t", 0.26, "#a3160f"], ["UNDER SPREADER", 0.1], ["75 t UNDER CARGO BEAM", 0.1]]);
  const clear = sign(1.4, 0.28, 384, "#d9a514", "#111", [["KEEP CLEAR", 0.42], ["CRANE TRAVELS ON THIS RAIL", 0.2]]);
  const plate = sign(0.32, 0.22, 192, "#b9bcbd", "#16181a", [["ODEMARK", 0.24], ["STS 65/75  GANTRY TRUCK", 0.1], ["SERIAL 0317-QC03   2011", 0.1], ["WHEEL LOAD 62 t  RAIL A120", 0.1]]);
  const doorSign = sign(0.34, 0.24, 160, "#e6e3d8", "#15191d", [["LEG ACCESS", 0.24], ["AUTHORISED", 0.15, "#a3160f"], ["PERSONNEL ONLY", 0.15, "#a3160f"]]);
  const pinTag = sign(0.14, 0.2, 96, "#e6e3d8", "#a3160f", [["STORM", 0.2], ["PIN", 0.2], ["IN", 0.2]]);
  // double-flanged wheel, turned profile [radius, across]
  const WHEEL = [[0.12, -0.08], [0.3, -0.08], [0.33, -0.095], [0.388, -0.095], [0.388, -0.068], [0.36, -0.056], [0.36, 0.056], [0.388, 0.068], [0.388, 0.095], [0.33, 0.095], [0.3, 0.08], [0.12, 0.08]].map(([r, y]) => new THREE.Vector2(r, y));
  const along = (g, px, py, pz, s = 1) => at(g, px, py, pz, 0, 0, -s * H); // lay a part that stands on y along +-x
  const across = (g, px, py, pz, s = 1) => at(g, px, py, pz, 0, s * H); // or along +-z

  // ---- one corner of the gantry, about the leg centre. o: +1 when the yard
  // side of the rail is the outside of the crane (landside), -1 waterside ----
  const corner = (p, o) => {
    for (const bx of [-3.05, -1.15, 1.15, 3.05]) {
      const e = Math.sign(bx);
      // bogie: welded box frame with a saddle for the equaliser pin, rail sweeps at both ends
      p.add("white", extrude([[-0.8, 0.4], [0.8, 0.4], [0.8, 0.76], [0.36, 0.93], [-0.36, 0.93], [-0.8, 0.76]], 0.3).translate(bx, 0, 0));
      p.add("yellow", box(0.02, 0.42, 0.26, bx - 0.81, 0.26, 0), box(0.02, 0.42, 0.26, bx + 0.81, 0.26, 0));
      p.add("steel", across(cyl(0.06, 0.06, 0.52, 0, -0.26, 0, 10), bx, 0.8, 0));
      for (const s of [-1, 1]) p.add("dark", box(0.18, 0.05, 0.014, bx, 0.8, s * 0.255));
      for (const wx of [bx - 0.5, bx + 0.5]) {
        // only the half of the wheel that shows below the frame
        p.add("steel", new THREE.LatheGeometry(WHEEL, 10, -H - 0.12, Math.PI + 0.24).rotateX(H).translate(wx, AY, 0));
        for (const s of [-1, 1]) {
          // axle box let into the frame, its end cover and four cover bolts
          p.add("dark", flat(across(cyl(0.15, 0.15, 0.08, 0, 0, 0, 8).rotateY(Math.PI / 8), wx, AY, s * 0.15, s)));
          p.add("steel", across(bolt(0.095, 0.028, 0, 0, 0, 12), wx, AY, s * 0.23, s));
          for (let k = 0; k < 4; k++) p.add("steel", across(bolt(0.017, 0.014), wx + Math.cos(k * H + 0.785) * 0.117, AY + Math.sin(k * H + 0.785) * 0.117, s * 0.23, s));
        }
      }
      if (Math.abs(bx) > 2) {
        // travel drive on the end bogie: gearbox on the axle, motor with fins, fan cowl and terminal box
        const wx = bx + e * 0.5, mz = o * 0.37;
        p.add("blue", rbox(0.36, 0.44, 0.26, 0.03, wx, AY + 0.08, o * 0.36, 0, 0, 0, 1), along(cyl(0.12, 0.12, 0.46, 0, 0, 0, 12), wx - e * 0.18, AY + 0.17, mz, -e));
        for (let k = 0; k < 4; k++) p.add("blue", along(cyl(0.137, 0.137, 0.022, 0, 0, 0, 10), wx - e * (0.3 + k * 0.07), AY + 0.17, mz, -e));
        p.add("dark", along(cyl(0.128, 0.11, 0.1, 0, 0, 0, 12), wx - e * 0.64, AY + 0.17, mz, -e), box(0.14, 0.07, 0.12, wx - e * 0.4, AY + 0.32, mz));
        p.add("steel", across(bolt(0.1, 0.03, 0, 0, 0, 12), wx, AY + 0.08, o * 0.49, o));
        // junction box on the main equaliser and the flexible conduit down to the motor
        p.add("dark", box(0.3, 0.36, 0.1, e * 1.15, 2.05, o * 0.33), tube([[e * 1.15, 1.9, o * 0.34], [e * 1.5, 1.62, o * 0.33], [e * 2.3, 1.5, o * 0.32], [e * 2.85, 1.3, o * 0.3], [e * 3.1, 1.02, o * 0.36], [e * 3.15, 0.77, mz]], 0.018, 6, 16));
        // buffer on the end of the truck
        p.add("dark", box(0.03, 0.3, 0.28, bx + e * 0.815, 0.63, 0), along(cyl(0.135, 0.12, 0.13, 0, 0, 0, 12), bx + e * 1.02, 0.63, 0, e));
        p.add("steel", along(cyl(0.09, 0.09, 0.2, 0, 0, 0, 10), bx + e * 0.83, 0.63, 0, e));
        // travel alarm beacon and an emergency stop on a post
        p.add("dark", box(0.04, 0.62, 0.04, bx + e * 0.6, 1.05, o * 0.17), cyl(0.05, 0.05, 0.03, bx + e * 0.6, 1.36, o * 0.17, 10));
        p.add("yellow", box(0.11, 0.14, 0.07, bx + e * 0.6, 1.15, o * 0.2));
        p.add("decal", tint(cyl(0.045, 0.035, 0.09, bx + e * 0.6, 1.39, o * 0.17, 10), amberP), tint(across(cyl(0.032, 0.032, 0.03, 0, 0, 0, 10), bx + e * 0.6, 1.16, o * 0.235, o), redP));
      }
    }
    for (const c of [-2.1, 2.1]) {
      // sub-equaliser over each pair of bogies, pinned to the main equaliser
      p.add("white", extrude([[-1.2, 0.66], [-0.7, 0.66], [-0.52, 0.98], [0.52, 0.98], [0.7, 0.66], [1.2, 0.66], [1.2, 1.05], [0.42, 1.62], [-0.42, 1.62], [-1.2, 1.05]], 0.42).translate(c, 0, 0));
      p.add("steel", across(cyl(0.08, 0.08, 0.66, 0, -0.33, 0, 12), c, 1.5, 0));
      for (const s of [-1, 1]) {
        p.add("dark", box(0.22, 0.06, 0.014, c, 1.5, s * 0.325));
        p.add("decal", at(stripeB.clone(), c + s * 1.203, 0.855, 0, s * H).scale(1, 1, 0.75), at(stripeB.clone(), s * 2.653, 1.555, 0, s * H));
      }
    }
    p.add("decal", at(plate.clone(), 2.1, 1.28, o * 0.213, o > 0 ? 0 : Math.PI), at(qc.clone().scale(0.2, 0.2, 1), -2.1, 1.28, o * 0.213, o > 0 ? 0 : Math.PI));
    // main equaliser, pinned between the cheek plates under the leg
    p.add("white", extrude([[-2.65, 1.36], [-1.62, 1.36], [-1.42, 1.7], [1.42, 1.7], [1.62, 1.36], [2.65, 1.36], [2.65, 1.75], [0.8, 2.9], [-0.8, 2.9], [-2.65, 1.75]], 0.56));
    p.add("steel", across(cyl(0.11, 0.11, 0.9, 0, -0.45, 0, 14), 0, 2.62, 0));
    for (const s of [-1, 1]) {
      p.add("white", extrude([[-0.75, 3.4], [0.75, 3.4], [0.3, 2.38], [-0.3, 2.38]], 0.06).translate(0, 0, s * 0.37));
      p.add("dark", box(0.3, 0.08, 0.016, 0, 2.62, s * 0.455));
      p.add("decal", at(clear.clone(), 0, 2.05, s * 0.283, s > 0 ? 0 : Math.PI));
    }
    // rail clamp hung under the main equaliser: housing, two jaws on the rail head, thruster
    p.add("yellow", rbox(0.62, 0.5, 0.5, 0.03, 0, 0.62, 0, 0, 0, 0, 1), box(0.1, 0.32, 0.08, 0, 1.56, 0), beam(V(-0.29, 0.86, 0), V(-0.62, 1.71, 0), 0.05), beam(V(0.29, 0.86, 0), V(0.62, 1.71, 0), 0.05));
    p.add("dark", box(0.36, 0.38, 0.05, 0, 0.21, 0.09, 0, 0.1), box(0.36, 0.38, 0.05, 0, 0.21, -0.09, 0, -0.1), cyl(0.1, 0.1, 0.42, 0, 0.87, 0, 12));
    p.add("steel", cyl(0.035, 0.035, 0.16, 0, 1.29, 0, 8));
    // storm pin, dropped into its socket beside the rail
    const pz = -o * 0.42;
    p.add("yellow", box(0.16, 1, 0.16, 2.1, 0.82, pz), box(0.3, 0.1, 0.16, 2.1, 1.05, -o * 0.28), box(0.3, 0.1, 0.16, 2.1, 1.25, -o * 0.28), box(0.42, 0.02, 0.42, 2.1, 0.01, pz));
    p.add("steel", cyl(0.05, 0.05, 0.34, 2.1, 0, pz, 10), cyl(0.1, 0.085, 0.03, 2.1, 0.02, pz, 12), rod(V(1.96, 0.8, pz - o * 0.1), V(2.24, 0.8, pz - o * 0.1), 0.016, 6));
    p.add("dark", box(0.03, 0.03, 0.06, 2.1, 0.8, pz - o * 0.09));
    p.add("decal", at(pinTag.clone(), 2.1, 1.02, pz - o * 0.083, o > 0 ? Math.PI : 0));
    // storm tie-down: bracket on the equaliser, turnbuckle, anchor lug bolted into the apron
    p.add("yellow", box(0.26, 0.06, 0.3, -2.1, 1.82, -o * 0.4), box(0.05, 0.2, 0.2, -2.1, 1.7, pz), box(0.5, 0.025, 0.42, -2.1, 0.0125, pz), box(0.05, 0.3, 0.24, -2.1, 0.17, pz));
    p.add("yellow", flat(cyl(0.055, 0.055, 0.46, -2.1, 0.78, pz, 6)));
    p.add("steel", cyl(0.028, 0.028, 1.42, -2.1, 0.24, pz, 8), along(cyl(0.03, 0.03, 0.18, 0, -0.09, 0, 8), -2.1, 0.24, pz), along(cyl(0.03, 0.03, 0.18, 0, -0.09, 0, 8), -2.1, 1.68, pz));
    for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) p.add("steel", bolt(0.022, 0.02, -2.1 + dx * 0.19, 0.025, pz + dz * 0.15));
    // ---- leg foot: base flange, hazard band, door on the yard side ----
    p.add("white", box(3.26, 1, 3.26, 0, 3.9, 0), box(3.38, 0.1, 3.38, 0, 3.42, 0));
    for (const s of [-1, 1]) p.add("decal", at(stripeA.clone(), s * 1.634, 4.0, 0, s * H), at(stripeA.clone(), 0, 4.0, -1.634, Math.PI));
  };
  // door with its frame, hinges, lever handle and sign, in the yard face of a leg
  const door = (p, dx) => {
    p.add("white", at(extrude(rrect(0.98, 2.08, 0.08), 0.14, [rrect(0.82, 1.92, 0.04)]), dx, PY + 1.06, 1.6));
    p.add("blue", box(0.81, 1.91, 0.04, dx, PY + 1.06, 1.64));
    for (const y of [0.35, 1.06, 1.77]) p.add("dark", cyl(0.02, 0.02, 0.16, dx - 0.42, PY + y - 0.08, 1.672, 8));
    p.add("dark", box(0.06, 0.2, 0.014, dx + 0.31, PY + 1.05, 1.667), rod(V(dx + 0.31, PY + 1.08, 1.67), V(dx + 0.31, PY + 1.08, 1.73), 0.014, 6), rod(V(dx + 0.31, PY + 1.08, 1.72), V(dx + 0.18, PY + 1.08, 1.72), 0.014, 6));
    p.add("decal", at(doorSign.clone(), dx, PY + 1.5, 1.663));
  };
  // grating platform outside a leg door, with bearers and handrails; `e` is the end the ladder comes up
  const platform = (p, e, zz, lx) => {
    p.add("steel", box(3.3, 0.04, 1, 0, PY - 0.02, 2.13));
    for (const bx of [-1.5, 0, 1.5]) p.add("white", box(0.1, 0.16, 1, bx, PY - 0.12, 2.13));
    p.add("yellow", rail(V(-1.62, PY, 2.6), V(1.62, PY, 2.6)), rail(V(-e * 1.62, PY, 1.68), V(-e * 1.62, PY, 2.6)), rail(V(e * 1.62, PY, 1.68), V(e * 1.62, PY, 1.9)));
    // hung ladder from the apron, with a stay back to the leg
    p.add("yellow", ladder(V(e * 1.7, 0.32, 2.2), V(e * 1.7, PY + 1.1, 2.2), V(0, 0, 1)), beam(V(e * 1.7, 2.1, 1.98), V(e * 1.55, 3.4, 1.62), 0.05));
    colliders.push({ x0: lx + e * 1.72 - 0.15, x1: lx + e * 1.72 + 0.15, z0: zz + 1.85, z1: zz + 2.55 });
  };
  for (const sx of [-1, 1]) {
    const lx = x + sx * hx;
    for (const zz of [zWater, zLand]) {
      const o = zz === zLand ? 1 : -1, half = (y) => 1.6 - ((y - 3.4) * 0.45) / (girderY - 3.4);
      // tapered box legs with stiffener bands
      P.add("white", taper(3.2, 2.3, girderY - 3.4, lx, 3.4, zz));
      for (let k = 0; k < 6; k++) P.add("white", box(3.24 - k * 0.15, 0.22, 3.24 - k * 0.15, lx, 6 + k * 6.6, zz));
      P.group(lx, zz, 0, (p) => {
        corner(p, o);
        door(p, o < 0 ? sx * 0.45 : 0);
        p.add("white", box(0.04, 0.79, 1.09, sx * 1.59, 5.1, 0));
        p.add("decal", at(swl.clone(), sx * 1.613, 5.1, 0, sx * H));
        if (o < 0 || sx < 0) platform(p, sx, zz, lx);
        if (o < 0) {
          // caged ladder from the platform up the yard face to the portal-tie walkway
          const cx = -sx * 1.15, a = V(cx, PY, half(PY) + 0.22), b = V(cx, sillY + 2.3, half(sillY + 2.3) + 0.22);
          p.add("yellow", ladder(a, b, V(1, 0, 0)));
          for (let y = PY + 2.3; y < sillY + 1.2; y += 1.15) {
            const zf = half(y) + 0.22;
            p.add("yellow", new THREE.TorusGeometry(0.36, 0.02, 4, 8, Math.PI).scale(0.7, 1, 1).rotateX(H).translate(cx, y, zf + 0.04));
            if (Math.round((y - PY) / 1.15) % 3 === 2) for (const e of [-1, 1]) p.add("yellow", beam(V(cx + e * 0.225, y, zf), V(cx + e * 0.225, y, half(y) - 0.02), 0.04));
          }
          for (const ang of [0, 0.785, 1.571, 2.356, 3.1416]) p.add("yellow", beam(V(cx + Math.cos(ang) * 0.252, PY + 2.3, half(PY + 2.3) + 0.26 + Math.sin(ang) * 0.36), V(cx + Math.cos(ang) * 0.252, sillY + 1.15, half(sillY + 1.15) + 0.26 + Math.sin(ang) * 0.36), 0.03));
        }
      });
      colliders.push({ x0: lx - 4.3, x1: lx + 4.3, z0: zz - 0.8, z1: zz + 0.8 });
    }
    // portal tie joining the waterside and landside legs, with a walkway
    P.add("white", box(1.6, 2.2, zLand - zWater, lx, sillY, zMid));
    P.add("yellow", box(1.2, 0.08, zLand - zWater - 2.6, lx - sx * 1.4, sillY + 1.15, zMid), rail(V(lx - sx * 2.0, sillY + 1.15, zWater + 1.3), V(lx - sx * 2.0, sillY + 1.15, zLand - 1.3)));
    for (let z = zWater + 3; z < zLand; z += 4.1) P.add("white", beam(V(lx - sx * 0.78, sillY + 0.2, z), V(lx - sx * 1.95, sillY + 1.1, z), 0.08));
    // arm and housing for the flood under the walkway
    P.add("dark", box(2, 0.1, 0.1, lx - sx * 1.75, sillY - 0.95, zMid), box(0.8, 0.2, 0.6, lx - sx * 2.6, sillY - 1.06, zMid));
    P.add("decal", at(qc.clone().scale(1.5, 1.5, 1), lx + sx * 0.804, sillY, zMid, sx * H));
    // diagonal in each side frame, portal tie to girder
    P.add("white", beam(V(lx, sillY + 1, zWater + 1.6), V(lx, girderY - 2.4, zLand - 1.6), 1.0, 1.2));
  }
  for (const zz of [zWater, zLand]) {
    // sill beam along each rail between the leg feet: box girder with flange plates and stiffeners
    P.add("white", box(gauge, 1.5, 1.3, x, 4.25, zz), box(gauge, 0.05, 1.42, x, 3.5, zz), box(gauge, 0.05, 1.42, x, 5.0, zz));
    for (let k = 1; k < 8; k++) for (const s of [-1, 1]) if (k !== 4 && !(k === 6 && s > 0 && zz === zLand)) P.add("white", box(0.03, 1.46, 0.04, x - 9 + k * 2.25, 4.25, zz + s * 0.66));
    for (const s of [-1, 1]) {
      P.add("decal", at(qc.clone(), x + (zz === zLand && s > 0 ? 4.5 : 0), 4.25, zz + s * 0.654, s > 0 ? 0 : Math.PI));
      P.add("yellow", rail(V(x - 7.3, 5.02, zz + s * 0.62), V(x + 7.3, 5.02, zz + s * 0.62))); // walkway along the top
    }
    // portal beams across the top of each pair of legs, knee braces in the corners
    P.add("white", box(gauge + 2.6, 3.2, 2.4, x, girderY - 1.6, zz));
    for (const sx of [-1, 1]) P.add("white", beam(V(x + sx * (hx - 1), girderY - 9, zz), V(x + sx * (hx - 6), girderY - 3, zz), 0.9, 1.4));
  }
  // ---- stair tower hung on the east landside leg: a platform along the yard
  // face, a flight down to the apron, and switchback flights up to the portal ----
  P.group(x + hx, zLand, 0, (p) => {
    const half = (y) => 1.6 - ((y - 3.4) * 0.45) / (girderY - 3.4);
    p.add("steel", box(3.24, 0.04, 1.47, 0, PY - 0.02, 2.365));
    for (const bx of [-1.5, 0, 1.5]) p.add("white", box(0.1, 0.16, 1.47, bx, PY - 0.12, 2.365));
    p.add("yellow", rail(V(-1.62, PY, 3.06), V(1.62, PY, 3.06)), rail(V(-1.62, PY, 1.68), V(-1.62, PY, 2.28)));
    const add = ([treads, stringers, rails]) => p.add("steel", treads).add("white", stringers).add("yellow", rails);
    add(flight(V(-5.87, 0.14, 2.7), V(-1.62, PY, 2.7)));
    for (let n = 0; n < 12; n++) {
      const y = PY + n * 3.4, s = n % 2 ? -1 : 1; // odd flights climb back north in the outer lane
      add(flight(V(n % 2 ? 3.0 : 2.1, y, s * 2), V(n % 2 ? 3.0 : 2.1, y + 3.4, -s * 2)));
    }
    for (let n = 0; n <= 12; n++) {
      // landing with its edge beam, end rail and two ties back to the leg
      const y = PY + n * 3.4, s = n % 2 ? -1 : 1;
      p.add("steel", box(1.78, 0.04, 1.1, 2.51, y - 0.02, s * 2.55));
      p.add("white", box(0.08, 0.12, 6.2, 1.66, y - 0.1, 0), box(0.08, 0.12, 6.2, 3.36, y - 0.1, 0));
      for (const e of [-1, 1]) p.add("white", beam(V(1.66, y - 0.1, e), V(half(y) - 0.03, y - 0.1, e), 0.08));
      p.add("yellow", rail(V(1.66, y, s * 3.06), V(3.36, y, s * 3.06)), rail(V(3.36, y, s * 2.05), V(3.36, y, s * 3.06)), n ? rail(V(1.66, y, s * 2.05), V(1.66, y, s * 3.06)) : []);
    }
    for (const px of [1.66, 3.36]) for (const pz of [-3.06, 3.06]) p.add("white", box(0.1, 12 * 3.4 + 1.4, 0.1, px, PY + 6 * 3.4 + 0.5, pz));
    p.add("steel", box(0.6, 0.04, 1.1, 1.36, PY + 40.78, 2.55)); // gangway onto the portal beam
  });
  colliders.push({ x0: x + hx - 6, x1: x + hx - 3.2, z0: zLand + 2.25, z1: zLand + 3.15 });
  // ---- main cable reel on the landside sill beam: monospiral drum, slip-ring
  // housing, guide down to the cable slot in the apron ----
  P.group(x, zLand, 0, (p) => {
    const ry = 4.25, rz = 1.04;
    p.add("white", box(1, 0.9, 0.24, 0, ry, 0.78));
    p.add("dark", across(cyl(0.3, 0.3, 0.34, 0, 0, 0, 16), 0, ry, 0.88), twoSided(across(cyl(0.84, 0.84, 0.16, 0, -0.08, 0, 24, true), 0, ry, rz)));
    p.add("blue", across(cyl(0.45, 0.45, 0.5, 0, 0, 0, 16), 0, ry, 1.2), box(0.4, 0.4, 0.3, 0, ry - 0.6, 1.45));
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU, c = Math.cos(a), s = Math.sin(a);
      p.add("steel", across(bolt(0.026, 0.02), c * 0.38, ry + s * 0.38, 1.7));
      for (const fz of [rz - 0.085, rz + 0.085]) p.add("yellow", beam(V(c * 0.3, ry + s * 0.3, fz), V(c * 1.8, ry + s * 1.8, fz), 0.07, 0.03));
    }
    for (const fz of [rz - 0.085, rz + 0.085]) p.add("yellow", new THREE.TorusGeometry(1.8, 0.035, 5, 36).translate(0, ry, fz));
    // the cable: seven turns on the drum, down through the guide, into the slot
    const pts = [];
    for (let k = 0; k <= 13 * 6; k++) {
      const a = (k / 6) * Math.PI, r = 0.88 + (0.56 * k) / 78;
      pts.push([Math.cos(a) * r, ry + Math.sin(a) * r, rz]);
    }
    pts.push([-1.45, 3.4, rz], [-1.45, 2.4, rz], [-1.45, 1.35, rz]);
    for (let k = 1; k <= 5; k++) pts.push([-2.35 + Math.cos(k * 0.314) * 0.9, 1.3 - Math.sin(k * 0.314) * 0.9, rz]);
    pts.push([-3.3, 0.22, rz], [-4.3, 0.08, rz], [-5.2, 0.05, rz]);
    p.add("decal", tint(tube(pts, 0.04, 5, 170), blackP), tint(rod(V(-5.1, 0.05, rz), V(-30, 0.05, rz), 0.04, 6), blackP));
    // guide: two cheek plates with a fan of rollers, hung from the sill beam
    const cheek = [[-2.1, 1.47], [-1.2, 1.47]];
    for (let k = 0; k <= 6; k++) cheek.push([-2.35 + Math.cos(k * 0.262) * 1.12, 1.3 - Math.sin(k * 0.262) * 1.12]);
    for (let k = 6; k >= 0; k--) cheek.push([-2.35 + Math.cos(k * 0.262) * 0.7, 1.3 - Math.sin(k * 0.262) * 0.7]);
    cheek.push([-2.1, 1.3]);
    for (const s of [-1, 1]) p.add("yellow", extrude(cheek, 0.02).translate(0, 0, rz + s * 0.13), box(0.1, 2.15, 0.12, -2.0, 2.4, rz + s * 0.2));
    p.add("yellow", box(0.1, 0.1, 0.86, -2.0, 3.45, 0.9));
    for (let k = 0; k <= 5; k++) p.add("steel", across(cyl(0.05, 0.05, 0.3, 0, -0.15, 0, 8), -2.35 + Math.cos(k * 0.314) * 0.81, 1.3 - Math.sin(k * 0.314) * 0.81, rz), across(cyl(0.04, 0.04, 0.3, 0, -0.15, 0, 8), -2.35 + Math.cos(k * 0.314) * 0.98, 1.3 - Math.sin(k * 0.314) * 0.98, rz));
    // cable slot in the apron with steel edges, and the feed pit hood
    for (const s of [-1, 1]) p.add("steel", box(100, 0.02, 0.03, 0, 0.01, rz + s * 0.1));
    p.add("dark", box(100, 0.012, 0.17, 0, 0.006, rz));
    p.add("yellow", rbox(0.7, 0.24, 0.4, 0.05, -30.2, 0.12, rz, 0, 0, 0, 1));
  });
  colliders.push({ x0: x - 3.6, x1: x - 1.1, z0: zLand + 0.8, z1: zLand + 1.35 });

  // ---- above the trucks: girders, apex, boom, houses (seen from far away) ----
  // twin box girders: backreach over the yard, trolley rails on top
  const g0 = zWater - 1.5, g1 = zLand + 24;
  for (const sx of [-1, 1]) {
    P.add("white", box(1.6, 4.2, g1 - g0, x + sx * 4.4, girderY + 2.1, (g0 + g1) / 2));
    P.add("dark", box(0.12, 0.18, g1 - g0, x + sx * 4.0, girderY + 4.3, (g0 + g1) / 2));
    P.add("yellow", rail(V(x + sx * 5.4, girderY + 4.2, g0 + 1), V(x + sx * 5.4, girderY + 4.2, g1 - 1)), box(0.5, 0.06, g1 - g0 - 1.6, x + sx * 5.4, girderY + 4.17, (g0 + g1) / 2));
    P.add("decal", at(maker.clone(), x + sx * 5.204, girderY + 2.1, zMid, sx * H));
  }
  for (let k = 0; k < 10; k++) P.add("dark", box(8.8, 0.6, 0.6, x, girderY + 0.3, g0 + 2 + k * ((g1 - g0 - 4) / 9)));
  // apex: two A-frames, a cross head, backstays down to the girder end
  const apexY = 82, apexZ = zWater + 4;
  for (const sx of [-1, 1]) {
    P.add("white", beam(V(x + sx * 4.4, girderY + 4.2, zWater - 0.5), V(x + sx * 2.4, apexY, apexZ), 1.4, 1.6));
    P.add("white", beam(V(x + sx * 4.4, girderY + 4.2, zWater + 9), V(x + sx * 2.4, apexY, apexZ), 1.3, 1.5));
    P.add("dark", beam(V(x + sx * 2.4, apexY, apexZ), V(x + sx * 4.4, girderY + 4.2, g1 - 3), 0.32));
  }
  P.add("white", box(6.4, 1.8, 2.2, x, apexY + 0.6, apexZ));
  // the raised boom: two box girders hinged at the waterside legs
  const hinge = V(x, girderY + 2.6, zWater - 2.2);
  const boomAng = THREE.MathUtils.degToRad(80);
  const boomLen = 58;
  const tip = V(x, hinge.y + Math.sin(boomAng) * boomLen, hinge.z - Math.cos(boomAng) * boomLen);
  for (const sx of [-1, 1]) P.add("white", beam(V(x + sx * 4.4, hinge.y, hinge.z), V(x + sx * 4.4, tip.y, tip.z), 1.5, 3.6));
  for (let k = 1; k < 11; k++) {
    const p = hinge.clone().lerp(tip, k / 11);
    P.add("dark", box(8.8, 0.45, 0.45, x, p.y, p.z));
    if (k % 2) P.add("dark", beam(V(x - 4.2, p.y, p.z), hinge.clone().lerp(tip, (k + 1) / 11).setX(x + 4.2), 0.3));
  }
  // boom tip sheaves and the forestays to the apex
  P.add("white", box(9.6, 2.4, 2.0, x, tip.y, tip.z));
  for (const sx of [-1, 1]) {
    P.add("dark", beam(V(x + sx * 2.4, apexY, apexZ), V(x + sx * 4.4, tip.y - 0.5, tip.z), 0.38));
    P.add("dark", beam(V(x + sx * 2.4, apexY, apexZ), hinge.clone().lerp(tip, 0.55).setX(x + sx * 4.4), 0.32));
  }
  // machinery house over the backreach, electrical room below the girder
  P.add("blue", box(12.6, 7.0, 14, x, girderY + 7.7, g1 - 8), box(12.9, 0.35, 14.3, x, girderY + 11.3, g1 - 8));
  P.add("white", box(7, 4.2, 9, x - 1.5, girderY - 5.4, zLand + 1.5));
  for (let k = 0; k < 5; k++) P.add("lights", box(1.2, 0.5, 0.04, x - 6.31, girderY + 7.8, g1 - 13 + k * 2.4)); // lit windows
  // trolley parked landside with the cab hung beneath and the spreader up
  P.add("dark", box(10, 2.6, 6.5, x, girderY + 5.6, zLand + 4));
  P.add("white", box(3.0, 2.6, 3.2, x - 3.0, girderY - 1.6, zLand + 4));
  P.add("lights", box(2.6, 1.0, 0.04, x - 3.0, girderY - 1.3, zLand + 2.38));
  P.add("dark", box(2.6, 0.8, 12.4, x + 1.0, girderY - 7.5, zLand + 4));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.add("dark", beam(V(x + 1 + sx * 1.0, girderY - 7.1, zLand + 4 + sz * 5), V(x + 1 + sx * 1.0, girderY + 4.3, zLand + 4 + sz * 2), 0.05));
  // floods under the girders and the portal ties, metal halide
  for (let k = 0; k < 6; k++) P.add("lights", box(0.9, 0.14, 0.6, x + (k % 2 ? 3.4 : -3.4), girderY - 0.05, zWater - 3 + Math.floor(k / 2) * 13));
  for (const sx of [-1, 1]) P.add("lights", box(0.7, 0.12, 0.5, x + sx * (hx - 2.6), sillY - 1.2, zMid));
  // red aviation lights on the apex, boom tip and machinery house
  for (const sx of [-1, 1]) {
    P.add("reds", box(0.6, 0.6, 0.6, x + sx * 3.0, apexY + 1.8, apexZ), box(0.6, 0.6, 0.6, x + sx * 4.4, tip.y + 1.5, tip.z), box(0.3, 0.3, 0.3, x + sx * 6.0, girderY + 11.7, g1 - 1.5));
    // walkway lamps along both girders and up the raised boom, every 8 m: at
    // night they draw the crane's outline against the cloud
    for (let zz = g0 + 3; zz < g1 - 2; zz += 8) P.add("walk", box(0.26, 0.26, 0.26, x + sx * 5.35, girderY + 5.0, zz));
    for (let k = 1; k < 8; k++) {
      const p = hinge.clone().lerp(tip, k / 8);
      P.add("walk", box(0.26, 0.26, 0.26, x + sx * 5.35, p.y, p.z));
    }
  }
  const steel = (color, rough, metal) => steelMaterial({ env, uniforms, color, rough, metal });
  const m = emit(scene, P, {
    white: steel(0xc4c1b8, 0.5, 0.1),
    blue: steel(0x2b4a6a, 0.5, 0.1),
    dark: steel(0x2e2f30, 0.6, 0.4),
    yellow: steel(0xb88a12, 0.5, 0.1),
    steel: steel(0x8a8d90, 0.4, 0.45), // bare and galvanised steel: wheels, pins, bolts, gratings
    decal: decalMaterial(env, uniforms),
    lights: lampMaterial(uniforms, LAMP.halide, 6000),
    reds: lampMaterial(uniforms, LAMP.red, 900),
    walk: lampMaterial(uniforms, LAMP.led, 1800),
  });
  return { meshes: [m.white, m.blue, m.dark, m.yellow, m.steel, m.decal], lamps: [m.lights], reds: m.reds, colliders, girderY, tip };
}

/** A chain from a to b: links 26 cm long, every other one turned a quarter. */
function chain(a, b) {
  const n = Math.max(2, Math.round(a.distanceTo(b) / 0.22)), out = [];
  for (let i = 0; i < n; i++) out.push(beam(a.clone().lerp(b, (i - 0.1) / n), a.clone().lerp(b, (i + 1.1) / n), i % 2 ? 0.08 : 0.03, i % 2 ? 0.03 : 0.08));
  return out;
}

/** Quay edge: the cope beam and the wall down into the water, cast mooring
 *  bollards, cone fenders with frontal panels hung on chains, safety ladders
 *  in recesses with grab hoops on the cope, and the crane rails. The cope
 *  line is half a metre seaward of QUAY_Z, so the ladder recesses have depth
 *  and the bollards stand just out of a walker's reach. */
export function buildQuay({ scene, env, uniforms }) {
  const P = new Parts();
  const E = QUAY_Z - 0.5, CT = 0.04, L = 210; // cope line, cope top, half length
  // a [z, y] section run along the quay from xa to xb
  const run = (prof, xa, xb) => at(extrude(prof.map(([z, y]) => [-z, y]), xb - xa), (xa + xb) / 2, 0, 0, H);
  const laid = (g, x, z) => at(g, x, CT + 0.003, z, 0, -H); // a decal laid on the cope, read from the land
  const joint = swatch("#2b2a28");
  const band = decal(4, 0.5, 256, (c, w, h) => {
    // yellow edge band, scuffed through to the concrete
    c.fillStyle = "#c39a10";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#77736b";
    let s = 7;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 120; i++) (c.globalAlpha = 0.3 + rnd() * 0.6), c.beginPath(), c.ellipse(rnd() * w, rnd() * h, 0.8 + rnd() * rnd() * 7, 0.7 + rnd() * 2.2, rnd(), 0, TAU), c.fill();
  });
  const pads = decal(2, 2.4, 128, (c, w, h) => {
    // six low-friction face pads bolted to the fender panel
    c.fillStyle = "#15171a";
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 3; j++) {
        const x = w * (0.035 + i * 0.485), y = h * (0.025 + j * 0.325);
        c.fillStyle = "#9aa0a3";
        c.fillRect(x, y, w * 0.445, h * 0.3);
        c.fillStyle = "#23262a";
        for (const [u, v] of [[0.15, 0.2], [0.85, 0.2], [0.15, 0.8], [0.85, 0.8], [0.5, 0.5]]) c.beginPath(), c.arc(x + w * 0.445 * u, y + h * 0.3 * v, w * 0.022, 0, TAU), c.fill();
      }
  });
  // ---- cope and wall: the seaward strip stops at each ladder recess ----
  const ladders = QUAY_LADDERS;
  const lip = [[E + 0.45, CT], [E + 0.07, CT], [E, CT - 0.07], [E, -0.55], [E + 0.1, -0.65], [E + 0.1, -7.5], [E + 0.45, -7.5]];
  [-L - 0.38, ...ladders].forEach((x, i) => {
    const xa = x + 0.38, xb = (ladders[i] ?? L + 0.38) - 0.38, n = Math.ceil((xb - xa) / 4), w = (xb - xa) / n;
    P.add("conc", run(lip, xa, xb));
    for (let k = 0; k < n; k++) P.add("decal", laid(band.clone().scale(w / 4, 1, 1), xa + (k + 0.5) * w, E + 0.34));
  });
  P.add("conc", box(2 * L, 0.54, 1.85, 0, CT - 0.27, E + 1.375), box(2 * L, 7, 0.45, 0, -4, E + 0.675));
  for (let x = -L + 8; x < L; x += 12) P.add("decal", at(tint(new THREE.PlaneGeometry(0.025, 2.22), joint), x, CT + 0.005, E + 1.18, 0, -H));
  for (const x of ladders) {
    // ladder in its recess: flat stiles, square rungs, brackets to the back wall,
    // and two grab hoops over the cope
    const lz = E + 0.3;
    for (const s of [-1, 1]) {
      P.add("dark", box(0.06, 3.8, 0.025, x + s * 0.2, CT - 1.9, lz));
      for (const y of [-0.3, -1.8, -3.3]) P.add("dark", box(0.03, 0.05, 0.16, x + s * 0.2, y, lz + 0.08));
      // grab hoop, 48 mm pipe: up from the stile, over, and down to a foot plate
      const hx = x + s * 0.3;
      P.add("iron", rod(V(x + s * 0.2, CT - 0.2, lz), V(x + s * 0.285, 0.43, lz), 0.024, 6), bolt(0.024, 0.4, hx, CT, lz + 0.58));
      P.add("iron", tube([[x + s * 0.283, 0.41, lz], [x + s * 0.295, 0.53, lz + 0.015], [hx, 0.6, lz + 0.09], [hx, 0.635, lz + 0.2], [hx, 0.635, lz + 0.38], [hx, 0.6, lz + 0.49], [hx, 0.53, lz + 0.565], [hx, 0.42, lz + 0.58]], 0.024, 6, 12));
      P.add("dark", box(0.14, 0.014, 0.14, x + s * 0.3, CT + 0.007, lz + 0.58));
    }
    for (let y = CT - 0.25; y > -3.7; y -= 0.3) P.add("dark", box(0.4, 0.03, 0.03, x, y, lz));
  }
  // ---- mooring bollards: 100 t pillar castings, 0.75 m high, on six holding-down bolts ----
  const pillar = [[0.46, 0], [0.46, 0.05], [0.43, 0.075], [0.3, 0.085], [0.23, 0.14], [0.205, 0.24], [0.2, 0.4], [0.215, 0.5], [0.3, 0.58], [0.34, 0.63], [0.34, 0.7], [0.3, 0.75], [0.16, 0.785], [0.001, 0.79]];
  for (let k = 0; k < 25; k++) {
    const x = -192 + k * 16, z = E + 0.8;
    P.add("iron", lathe(pillar, Math.abs(x) < 100 ? 24 : 14).translate(x, CT, z));
    for (let j = 0; j < 6; j++) {
      const a = (j / 6) * TAU + 0.5, bx = x + Math.sin(a) * 0.385, bz = z + Math.cos(a) * 0.385;
      P.add("dark", at(bolt(0.04, 0.035), bx, CT + 0.05, bz, a), bolt(0.022, 0.06, bx, CT + 0.05, bz));
    }
    if (Math.abs(x) < 70) P.add("decal", laid(sign(0.46, 0.2, 96, "#c39a10", "#151515", [[`B7-${String(k + 1).padStart(2, "0")}`, 0.62]], null), x, E + 1.75));
  }
  // ---- fenders: rubber cone, steel frontal panel with face pads, weight
  // and tension chains shackled to brackets on the wall ----
  const cone = [[0.3, 0], [0.68, 0], [0.68, 0.07], [0.6, 0.11], [0.43, 0.88], [0.5, 0.93], [0.5, 1], [0.3, 1]];
  for (let x = -200; x <= 200; x += 16) {
    const z0 = E + 0.1, fy = -1.6;
    P.add("rubber", lathe(cone, 10).rotateX(-H).translate(x, fy + 0.1, z0));
    P.add("dark", rbox(2, 2.4, 0.22, 0.04, x, fy, z0 - 1.11, 0, 0, 0, 1));
    P.add("decal", at(pads.clone(), x, fy, z0 - 1.224, Math.PI));
    for (const s of [-1, 1]) {
      const cx = x + s * 0.8;
      P.add("dark", chain(V(cx, -0.3, E - 0.04), V(cx, fy + 1.0, z0 - 1)), chain(V(cx, fy - 0.85, z0 - 0.04), V(cx, fy - 1.0, z0 - 1)));
      P.add("dark", box(0.14, 0.16, 0.1, cx, -0.3, E - 0.03), box(0.14, 0.16, 0.1, cx, fy - 0.85, z0 - 0.03));
    }
  }
  // ---- crane rails: A120 head standing 35 mm proud between the steel edges of its channel ----
  const head = [[-0.05, 0], [-0.05, 0.026], [-0.04, 0.035], [0.04, 0.035], [0.05, 0.026], [0.05, 0]];
  for (const z of [CRANE.zWater, CRANE.zLand]) {
    P.add("rails", run(head.map(([dz, y]) => [z + dz, y]), -L, L));
    for (const s of [-1, 1]) P.add("rails", box(2 * L, 0.016, 0.03, 0, 0.008, z + s * 0.2));
  }
  const steel = (color, rough, metal) => steelMaterial({ env, uniforms, color, rough, metal });
  const m = emit(scene, P, {
    conc: steel(0x6d6a64, 0.9, 0),
    iron: steel(0xb08a18, 0.55, 0.2), // yellow paint on the bollards and grab hoops
    dark: steel(0x34373a, 0.6, 0.4), // chains, ladders, fender panels
    rubber: plainMaterial(uniforms, { color: 0x111111, roughness: 0.45, envMap: env }),
    rails: plainMaterial(uniforms, { color: 0x6b6f72, roughness: 0.25, metalness: 1, envMap: env }),
    decal: decalMaterial(env, uniforms),
  });
  return { meshes: [m.conc, m.iron, m.rubber, m.rails, m.dark, m.decal] };
}

/** The open water past the quay: wind-driven swell and streaks of foam. */
export function buildSea({ scene, env, uniforms }) {
  const geo = new THREE.PlaneGeometry(900, 500, 1, 1);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, SEA_Y, QUAY_Z - 250);
  const m = new THREE.MeshStandardMaterial({ color: 0x0a0f10, roughness: 0.08, metalness: 0, envMap: env });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = uniforms.uTime;
    s.uniforms.uWind = uniforms.uWind;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWs;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWs = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uTime; uniform vec2 uWind; varying vec3 vWs;\n${NOISE}\nvec3 tt_sn; float tt_foam;`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec2 p = vWs.xz;
  vec2 w = normalize(uWind);
  vec2 q = vec2(dot(p, w), dot(p, vec2(-w.y, w.x)));
  float t = uTime;
  // swell rolling in with the wind plus chop
  float h1 = sin(q.x * 0.09 - t * 0.9 + tt_noise(q * 0.02) * 4.0);
  vec2 g = vec2(cos(q.x * 0.09 - t * 0.9) * 0.09, 0.0);
  vec2 c = vec2(tt_noise(p * 0.35 - w * t * 2.0), tt_noise(p * 0.35 + 7.0 - w * t * 2.0)) - 0.5;
  vec2 c2 = vec2(tt_noise(p * 1.7 - w * t * 4.0), tt_noise(p * 1.7 + 3.0 - w * t * 4.0)) - 0.5;
  vec2 grad = g * 2.0 + c * 0.9 + c2 * 0.5;
  tt_sn = vec3(-grad.x * w.x + grad.y * w.y, 0.0, -grad.x * w.y - grad.y * w.x);
  // foam streaks aligned with the wind, and whitecaps on the crests
  float streaks = smoothstep(0.6, 0.85, tt_fbm(vec2(q.x * 0.04, q.y * 0.6) - vec2(t * 0.3, 0.0)));
  float caps = smoothstep(0.75, 0.95, h1 * 0.5 + 0.5 + (tt_noise(p * 0.2 - w * t) - 0.5) * 0.8);
  tt_foam = clamp(streaks * 0.6 + caps * 0.8, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.58, 0.56), tt_foam);
}`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(0.07, 0.8, tt_foam);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n normal = normalize(normal + (viewMatrix * vec4(tt_sn, 0.0)).xyz);");
    withHeadset(s, uniforms);
  };
  m.customProgramCacheKey = () => "tt-sea";
  const mesh = new THREE.Mesh(geo, m);
  mesh.receiveShadow = false;
  scene.add(mesh);
  return { mesh };
}

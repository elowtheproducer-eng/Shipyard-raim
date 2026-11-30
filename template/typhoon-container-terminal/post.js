/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// The camera: everything between the scene and the screen. A small-sensor
// waterproof action cam strapped to a chest, at night, in a typhoon:
// light scattered by rain and spray in the flood cones, bloom and veiling
// glare from water on the lens, auto-exposure that lags behind, wide-angle
// barrel distortion, droplets on the dome, sharpening halos, noise that
// rises with gain and noise reduction smearing the shadows.
//
// The lens draws the middle of the picture about twice the size of the scene
// behind it, so a scene drawn once per frame is soft and stepped exactly
// where people look. Instead each frame's scene is drawn shifted by part of
// a pixel, and the picture is built up from the last several frames on the
// lens's own side (the "resolve" pass below): edges come out smooth, and the
// middle gains the detail the shifted frames hold between them.
import * as THREE from "three";
import { NOISE, LENS_GLSL } from "./glsl.js";
import { LENS_K, shakeOffsets } from "./engine.js";
import { captureMode } from "../_shared/stage.js";
import { LIGHT_GLSL } from "./lights.js";
import { HM, HM_GLSL } from "./hmshadow.js";
import { AIR_GLSL, airLodBias } from "./airlight.js";

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const SAFE = /* glsl */ `
vec3 tt_safe(vec3 c) {
  // NaN and Inf never get past a pass (a single bad pixel blooms into a
  // black or white screen otherwise)
  c = (any(isnan(c)) || any(isinf(c))) ? vec3(0.0) : c;
  return clamp(c, 0.0, 60000.0);
}`;

function pass(fragmentShader, uniforms) {
  const m = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
  return m;
}

// The fog reads its noise from a texture. Hashing eight lattice corners in
// the shader for every sample of every pixel was most of what the fog pass
// cost; one filtered lookup of the same lattice is nearly free. The lattice
// repeats every 64 cells, which at the scales used here is 140 m or more.
const NOISE_CELLS = 64;
function noiseVolume() {
  const data = new Uint8Array(NOISE_CELLS ** 3);
  let a = 0x7f4a7c15;
  for (let i = 0; i < data.length; i++) {
    // mulberry32
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    data[i] = ((t ^ (t >>> 14)) >>> 0) >>> 24;
  }
  const tex = new THREE.Data3DTexture(data, NOISE_CELLS, NOISE_CELLS, NOISE_CELLS);
  tex.format = THREE.RedFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}
// Value noise from that texture: the smooth step is applied to the position
// inside the cell, and the sampler's own filtering does the rest.
const VNOISE = /* glsl */ `
uniform highp sampler3D tNoise3;
float tt_vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(tNoise3, (i + f + 0.5) / ${NOISE_CELLS}.0, 0.0).r;
}`;

function rt(w, h, opts = {}) {
  return new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    ...opts,
  });
}

export function createPost({ renderer, quality, uniforms, lightU, air, glow }) {
  const high = quality !== "low";
  const params = new URLSearchParams(location.search);
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const tri = new THREE.BufferGeometry();
  tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const quad = new THREE.Mesh(tri, null);
  quad.frustumCulled = false;
  scene.add(quad);
  const draw = (mat, target) => {
    quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(scene, cam);
  };

  const depthTexture = new THREE.DepthTexture(16, 16);
  depthTexture.type = THREE.UnsignedIntType;
  const msaa = params.get("msaa");
  const sceneRT = rt(16, 16, { depthBuffer: true, depthTexture, samples: msaa !== null ? Number(msaa) : high ? 4 : 0 });
  // the picture built up over frames (two, read one and write the other)
  // and the rain drawn onto it; both the size of the canvas
  const hist = [rt(16, 16), rt(16, 16)];
  let histIx = 0;
  const dropsRT = rt(16, 16);
  const volRT = rt(16, 16);
  const volSoftRT = rt(16, 16);
  const starRT = rt(16, 16);
  const streakRT = rt(16, 16);
  const lensRT = rt(16, 16);
  const bloom = [];
  const LEVELS = 6;
  for (let i = 0; i < LEVELS; i++) bloom.push({ down: rt(16, 16), up: rt(16, 16) });
  // how much of each small lit part shows: sixteen pixels a part, one for
  // each of its last sixteen looks (structures.js)
  const showsRT = glow ? rt(64, 16 * Math.max(1, Math.ceil(glow.parts / 64)), { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }) : null;
  if (glow) {
    uniforms.tLitShows.value = showsRT.texture;
    uniforms.uLitShowsRes.value.set(showsRT.width, showsRT.height);
  }
  const lumRT = rt(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const adapt = [rt(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), rt(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })];
  let adaptIx = 0;
  let primed = false;

  // ---- volumetric light in rain and spray ----
  const vol = pass(
    /* glsl */ `
${LIGHT_GLSL}
${VNOISE}
${HM_GLSL}
${AIR_GLSL}
uniform sampler2D tDepth; uniform mat4 uProjInv; uniform mat4 uCamWorld; uniform vec3 uCamPos;
uniform float uTime; uniform vec3 uWindV; uniform float uDensity; uniform float uFlash; uniform float uSteps; uniform float uFrame; uniform vec3 uAmbFog; uniform vec3 uRainV; uniform vec3 uRainDir;
uniform float uAirBias;
varying vec2 vUv;
${SAFE}
void main() {
  float depth = texture2D(tDepth, vUv).x;
  vec4 ndc = vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 vp = uProjInv * ndc; vp /= vp.w;
  vec3 wp = (uCamWorld * vec4(vp.xyz, 1.0)).xyz;
  vec3 ro = uCamPos;
  vec3 rd = wp - ro;
  float tMax = min(length(rd), 160.0);
  rd = normalize(rd);
  // white-noise jitter: it reads as sensor grain. (Interleaved gradient
  // noise lined up into stripes where long rays end in the dense spray at
  // the far ground line.)
  float jitter = fract(sin(dot(gl_FragCoord.xy + uFrame * 13.17, vec2(12.9898, 78.233))) * 43758.5453);
  int steps = int(uSteps);
  float acc = 0.0;
  vec3 sum = vec3(0.0);
  float trans = 1.0;
  // steps grow with distance: fine near the camera, coarse far away
  float tPrev = 0.0;
  for (int s = 0; s < 48; s++) {
    if (s >= steps) break;
    float f = (float(s) + jitter) / float(steps);
    float t = tMax * f * f;
    float dt = t - tPrev; tPrev = t;
    vec3 p = ro + rd * t;
    // rain sheets: density blown through the lights by the wind
    vec3 q = p * vec3(0.06, 0.1, 0.06) - uWindV * uTime * 0.06;
    float sheets = tt_vnoise(q) * 0.65 + tt_vnoise(q * 2.7 + 3.0) * 0.35;
    float dens = uDensity * (0.35 + 1.4 * smoothstep(0.35, 0.8, sheets)) * (1.0 - smoothstep(40.0, 70.0, p.y));
    // curtains: the rain itself, streaked along its slanted fall and moving
    // with it, so a lit beam shows streams of rain instead of an even glow
    vec3 qq = p - uRainV * uTime;
    float al = dot(qq, uRainDir);
    float cur = tt_vnoise((qq - uRainDir * al) * 0.3 + uRainDir * al * 0.05);
    dens *= 0.15 + 1.9 * smoothstep(0.35, 0.75, cur);
    // spray and splash mist blown along the ground
    // (near the camera only: far away the steps are metres long and a layer
    // this thin is hit or missed row by row, which drew stripes on the far
    // ground line)
    // (both layers below are a metre or so thick, so most samples are
    // nowhere near them: only those that are pay for the noise)
    float mist = exp(-max(p.y, 0.0) / 0.7) * smoothstep(40.0, 18.0, t);
    if (mist > 0.003) dens += uDensity * 0.7 * mist * smoothstep(0.3, 0.75, tt_vnoise(p * vec3(0.35, 0.9, 0.35) - uWindV * uTime * 0.12));
    // spray torn off the stack roofs by the gusts
    if (p.y < ${(HM.maxH + 5.5).toFixed(1)}) {
      float hh = tt_hmH(p.xz);
      float spray = step(0.5, hh) * step(hh - 0.3, p.y) * exp(-max(p.y - hh, 0.0) / 0.9);
      if (spray > 0.003) dens += uDensity * 1.6 * spray * smoothstep(0.4, 0.8, tt_vnoise(p * vec3(0.45, 1.1, 0.45) - uWindV * uTime * 0.16));
    }
    // the floods, their cookies and the shadows of the stacks, all read from
    // the baked light in the air (airlight.js); a sample that stands for a
    // long stretch of the sight line reads a coarser level of it
    vec3 inS = tt_airLight(p, rd, 0.55, clamp(log2(dt) - uAirBias, 0.0, 3.0));
    inS += vec3(0.6, 0.7, 0.95) * uFlash * 0.12 + uAmbFog;
    sum += trans * inS * dens * dt;
    trans *= exp(-dens * dt);
  }
  // the rain right around each lamp head glows whichever way the floods aim.
  // Integrated in closed form along the ray: the march is too coarse far
  // away to catch a halo a few metres across.
  for (int i = 0; i < TT_MAXL; i++) {
    if (i >= uLCount) break;
    vec3 L = uLPos[i] - ro;
    float t0 = dot(L, rd);
    float h = sqrt(max(dot(L, L) - t0 * t0, 9.0));
    float I = (atan((tMax - t0) / h) - atan(-t0 / h)) / h;
    sum += uLCol[i] * (0.0015 * uDensity) * I * trans;
  }
  gl_FragColor = vec4(tt_safe(sum), trans);
  #include <colorspace_fragment>
}`,
    {
      ...lightU,
      tAirE: { value: air.tE },
      tAirD: { value: air.tD },
      uAirBias: { value: params.has("airlod") ? Number(params.get("airlod")) : air.mips ? airLodBias(air.cell) : 99 },
      tDepth: { value: depthTexture },
      uProjInv: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uCamPos: { value: new THREE.Vector3() },
      uRainV: { value: new THREE.Vector3().copy(uniforms.uWindV.value).setY(-9) },
      uRainDir: { value: new THREE.Vector3().copy(uniforms.uWindV.value).setY(-9).normalize() },
      uTime: uniforms.uTime,
      uWindV: uniforms.uWindV,
      uDensity: { value: 0.0045 },
      uFlash: uniforms.uFlash,
      // sixteen samples a sight line (twelve on the low tier): each pixel's
      // are jittered and five neighbours are averaged afterwards, so a patch
      // of fog is built from eighty
      uSteps: { value: Number(params.get("vsteps")) || (high ? 16 : 12) },
      tNoise3: { value: noiseVolume() },
      uAmbFog: { value: new THREE.Vector3(0.0, 0.0, 0.0) },
      tHM: uniforms.tHM,
      uFrame: { value: 0 },
    },
  );

  // ---- bloom: 13-tap downsample with a firefly-safe first level ----
  const down = pass(
    /* glsl */ `
uniform sampler2D tSrc; uniform sampler2D tVol; uniform vec2 uTexel; uniform float uFirst;
varying vec2 vUv;
${SAFE}
vec3 S(vec2 o) {
  vec3 c = texture2D(tSrc, vUv + o * uTexel).rgb;
  if (uFirst > 0.5) {
    // (small lit glass is not in the scene's pixels: its glow is put in
    // afterwards as soft spots, structures.js)
    vec4 v = texture2D(tVol, vUv + o * uTexel);
    c = tt_safe(c) * v.a + v.rgb;
    c /= 1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722)) * 0.002; // Karis-style weight
  }
  return c;
}
void main() {
  vec3 a = S(vec2(-2, 2)), b = S(vec2(0, 2)), c = S(vec2(2, 2));
  vec3 d = S(vec2(-2, 0)), e = S(vec2(0, 0)), f = S(vec2(2, 0));
  vec3 g = S(vec2(-2, -2)), h = S(vec2(0, -2)), i = S(vec2(2, -2));
  vec3 j = S(vec2(-1, 1)), k = S(vec2(1, 1)), l = S(vec2(-1, -1)), m = S(vec2(1, -1));
  vec3 o = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  gl_FragColor = vec4(tt_safe(o), 1.0);
  #include <colorspace_fragment>
}`,
    { tSrc: { value: null }, tVol: { value: volRT.texture }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } },
  );
  const up = pass(
    /* glsl */ `
uniform sampler2D tSrc; uniform sampler2D tLow; uniform vec2 uTexel; uniform float uMix;
varying vec2 vUv;
${SAFE}
void main() {
  vec3 s = vec3(0.0);
  s += texture2D(tLow, vUv + vec2(-1, -1) * uTexel).rgb;
  s += texture2D(tLow, vUv + vec2(0, -1) * uTexel).rgb * 2.0;
  s += texture2D(tLow, vUv + vec2(1, -1) * uTexel).rgb;
  s += texture2D(tLow, vUv + vec2(-1, 0) * uTexel).rgb * 2.0;
  s += texture2D(tLow, vUv).rgb * 4.0;
  s += texture2D(tLow, vUv + vec2(1, 0) * uTexel).rgb * 2.0;
  s += texture2D(tLow, vUv + vec2(-1, 1) * uTexel).rgb;
  s += texture2D(tLow, vUv + vec2(0, 1) * uTexel).rgb * 2.0;
  s += texture2D(tLow, vUv + vec2(1, 1) * uTexel).rgb;
  vec3 c = mix(texture2D(tSrc, vUv).rgb, s / 16.0, uMix);
  gl_FragColor = vec4(tt_safe(c), 1.0);
  #include <colorspace_fragment>
}`,
    { tSrc: { value: null }, tLow: { value: null }, uTexel: { value: new THREE.Vector2() }, uMix: { value: 0.6 } },
  );

  // ---- three small passes that save the camera pass most of its lookups ----
  // The fog is marched at half size with a different jitter in every pixel.
  // Five taps average that jitter away; done once here, instead of at every
  // place the camera pass reads the fog.
  const volSoft = pass(
    /* glsl */ `
uniform sampler2D tVol; uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec2 t = uTexel;
  gl_FragColor = (texture2D(tVol, vUv) * 2.0 + texture2D(tVol, vUv + vec2(t.x * 2.0, t.y)) + texture2D(tVol, vUv - vec2(t.x * 2.0, t.y))
        + texture2D(tVol, vUv + vec2(-t.x, t.y * 2.0)) + texture2D(tVol, vUv + vec2(t.x, -t.y * 2.0))) / 6.0;
  #include <colorspace_fragment>
}`,
    { tVol: { value: volRT.texture }, uTexel: { value: new THREE.Vector2() } },
  );
  // The six-point stars the small aperture draws on the floods: 36 lookups
  // for a glow that is soft and only there around a lamp, so a quarter of
  // the width and height is plenty.
  const star = pass(
    /* glsl */ `
uniform sampler2D tBloom; uniform float uAspect;
varying vec2 vUv;
${SAFE}
void main() {
  vec3 s = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float a = float(k) * 1.0472 + 0.26;
    vec2 dir = vec2(cos(a) / uAspect, sin(a));
    for (int j = 1; j <= 6; j++) {
      float o = float(j) * 0.011;
      s += (max(texture2D(tBloom, vUv + dir * o).rgb - 6.0, 0.0) + max(texture2D(tBloom, vUv - dir * o).rgb - 6.0, 0.0)) / float(j);
    }
  }
  gl_FragColor = vec4(tt_safe(s), 1.0);
  #include <colorspace_fragment>
}`,
    { tBloom: { value: null }, uAspect: { value: 1 } },
  );
  // The water on the dome is soft blobs and thin runs, but working out which
  // bead covers a pixel means looking at eighteen of them. At a quarter of
  // the width and height that is a sixteenth of the work and looks the same.
  const lens = pass(
    /* glsl */ `
${NOISE}
uniform float uAspect; uniform float uTime; uniform float uWetLens;
varying vec2 vUv;
// Water on the lens dome. The dome sits a centimetre from the lens, so the
// water is far out of focus: soft blobs that blur and bend what is behind
// them, runs that streak downward, and a thin film that warps the picture.
// Returns refraction offset (xy), coverage (z) and run coverage (w).
vec4 tt_lensWater(vec2 uv, float t) {
  vec2 aspect = vec2(uAspect, 1.0);
  vec4 acc = vec4(0.0);
  for (int layer = 0; layer < 2; layer++) {
    float sc = layer == 0 ? 3.2 : 6.5;
    vec2 p = uv * aspect * sc;
    vec2 cell = floor(p);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 c = cell + vec2(float(i), float(j));
      vec2 h = tt_hash22(c + float(layer) * 31.0);
      float rate = 0.08 + h.y * 0.12;
      float gen = floor(t * rate + h.x);
      float life = fract(t * rate + h.x);
      vec2 h2 = tt_hash22(c * 1.37 + gen * 7.1);
      // the wind throws water at the top of the dome: more beads up there
      float present = step(mix(0.86, 0.55, uv.y), h2.x);
      float r = (0.06 + h2.y * h2.y * h2.y * h2.y * 0.16) * (layer == 0 ? 1.0 : 0.6) * smoothstep(0.0, 0.2, life);
      vec2 center = c + 0.15 + h2 * 0.7;
      float runs = step(0.6, h2.y);
      center.y -= runs * life * life * 3.0; // heavy beads run down and away
      vec2 d = p - center;
      d.y *= mix(1.0, 0.6, runs * smoothstep(0.2, 0.6, life)); // elongate as they run
      float rr = length(d) / max(r, 1e-3);
      float m = (1.0 - smoothstep(0.05, 1.0, rr)) * present * (1.0 - smoothstep(0.8, 1.0, life));
      // a bead is a tiny fisheye: it shows the world around it upside down
      if (m > acc.z) acc.xyz = vec3(-d / sc / aspect * 1.4, m);
    }
  }
  // runs: thin wandering trails left by beads that slid down
  float lane = floor(uv.x * 9.0);
  float lh = tt_hash12(vec2(lane, floor(t * 0.07 + tt_hash12(vec2(lane, 3.0)))));
  float xr = (lane + 0.5 + (lh - 0.5) * 0.6) / 9.0 + sin(uv.y * 14.0 + lh * 20.0) * 0.004;
  float run = (1.0 - smoothstep(0.0, 0.006, abs(uv.x - xr))) * step(0.72, lh) * smoothstep(1.0, 0.3, uv.y + lh * 0.5);
  acc.w = run;
  acc.xyz *= uWetLens;
  acc.w *= uWetLens;
  return acc;
}
void main() {
  gl_FragColor = tt_lensWater(vUv, uTime);
  #include <colorspace_fragment>
}`,
    { uAspect: { value: 1 }, uTime: uniforms.uTime, uWetLens: { value: 1 } },
  );
  // Veiling glare from the water film, which streaks lights downward.
  const streak = pass(
    /* glsl */ `
uniform sampler2D tBloomMid;
varying vec2 vUv;
${SAFE}
void main() {
  vec3 s = vec3(0.0);
  for (int i = 1; i <= 5; i++) {
    float o = float(i) * 0.03;
    s += texture2D(tBloomMid, vUv + vec2(0.0, o)).rgb + texture2D(tBloomMid, vUv - vec2(0.0, o * 0.6)).rgb;
  }
  gl_FragColor = vec4(tt_safe(s), 1.0);
  #include <colorspace_fragment>
}`,
    { tBloomMid: { value: null } },
  );

  // ---- metering: centre-weighted average log luminance ----
  const meter = pass(
    /* glsl */ `
uniform sampler2D tSrc;
varying vec2 vUv;
void main() {
  float s = 0.0, w = 0.0;
  for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) {
    vec2 uv = (vec2(float(x), float(y)) + 0.5) / 8.0;
    float l = dot(texture2D(tSrc, uv).rgb, vec3(0.2126, 0.7152, 0.0722));
    float cw = 1.0 - 0.6 * length(uv - 0.5);
    s += log2(max(l, 1e-4)) * cw; w += cw;
  }
  gl_FragColor = vec4(s / w, 0.0, 0.0, 1.0);
  #include <colorspace_fragment>
}`,
    { tSrc: { value: null } },
  );
  // A headset's metering (main.js, "the headset"): its own small picture of
  // the scene and the air in front of it, read as the page reads its glow's
  // small level (the picture is drawn with a mip chain, read two levels down)
  const meterAir = pass(
    /* glsl */ `
uniform sampler2D tSrc; uniform sampler2D tVol;
varying vec2 vUv;
void main() {
  float s = 0.0, w = 0.0;
  for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) {
    vec2 uv = (vec2(float(x), float(y)) + 0.5) / 8.0;
    vec4 v = texture2D(tVol, uv);
    float l = dot(textureLod(tSrc, uv, 2.0).rgb * v.a + v.rgb, vec3(0.2126, 0.7152, 0.0722));
    // (the page's glow takes its floods' glass out of its pixels and weighs
    // down what is far over white: a headset's floods are in them)
    l /= 1.0 + l * 0.002;
    float cw = 1.0 - 0.6 * length(uv - 0.5);
    s += log2(max(l, 1e-4)) * cw; w += cw;
  }
  gl_FragColor = vec4(s / w, 0.0, 0.0, 1.0);
  #include <colorspace_fragment>
}`,
    { tSrc: { value: null }, tVol: { value: null } },
  );
  const adaptMat = pass(
    /* glsl */ `
uniform sampler2D tPrev; uniform sampler2D tLum; uniform float uDt; uniform float uPrime;
varying vec2 vUv;
void main() {
  float prev = texture2D(tPrev, vec2(0.5)).r;
  float target = texture2D(tLum, vec2(0.5)).r;
  if (uPrime > 0.5 || prev != prev) prev = target;
  // opening up into the dark is slow, stopping down for a flood is quicker
  float tau = target > prev ? 1.6 : 0.55;
  float v = prev + (target - prev) * (1.0 - exp(-uDt / tau));
  gl_FragColor = vec4(v, 0.0, 0.0, 1.0);
  #include <colorspace_fragment>
}`,
    { tPrev: { value: null }, tLum: { value: lumRT.texture }, uDt: { value: 0 }, uPrime: { value: 1 } },
  );

  // ---- the picture, built up over frames ----
  // Runs at the canvas's size, on the picture side of the lens. For each
  // pixel: where it looks in the scene, the scene sample that fell nearest
  // this frame and how near (the scene is shifted by a different part of a
  // pixel every frame, so over a few frames samples land all around it), and
  // the same spot in the picture built so far, found through the depth and
  // last frame's camera. A sample counts for more the nearer it fell. The
  // old picture is first pulled inside the range of this frame's neighbours,
  // which is what stops a moved or uncovered surface leaving a ghost, and
  // the averaging is done on compressed values so one very bright sample (a
  // lamp, a glint on the water) cannot push an edge a whole pixel out.
  // The fog in front of the scene is laid on here too, so its edges get the
  // same treatment and every later lookup reads scene and fog together.
  // Alpha keeps the weight gathered so far.
  const resolve = pass(
    /* glsl */ `
${NOISE}
${LENS_GLSL}
uniform sampler2D tScene; uniform sampler2D tDepth; uniform sampler2D tVol; uniform sampler2D tHist; uniform sampler2D tAdapt;
uniform vec2 uRes; uniform vec2 uSRes; uniform vec2 uJit; uniform vec2 uFogJit;
uniform mat4 uInvViewProj; uniform mat4 uViewProj; uniform mat4 uHistViewProj; uniform vec3 uCamPosF;
uniform float uKeep; uniform float uSharp; uniform float uTime; uniform float uEV; uniform float uKnee; uniform float uBox;
varying vec2 vUv;
${SAFE}
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 S(vec2 texel) { return tt_safe(texture2D(tScene, texel / uSRes).rgb); }
float D(vec2 texel) { return texture2D(tDepth, texel / uSRes).x; }
vec3 squeeze(vec3 c, float k) { return c / (1.0 + k * luma(c)); }
// The picture so far at a spot between its pixels, squeezed, with its weight
// in alpha. When the camera moves, the old picture is re-read between its
// pixels every frame, and the card's own blend of the four nearest would
// blur it a little more each time. So it is read by Catmull-Rom's rule, as
// five reads that stand for its sixteen (the corners left out), and the rule
// is applied to squeezed values, where a lamp cannot make it ring.
vec4 H(vec2 uv, float k) {
#if TT_HCR == 1
  vec2 p = uv * uRes, q = floor(p - 0.5) + 0.5, f = p - q;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (1.5 * f - 2.5);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (0.5 * f - 0.5);
  vec2 w12 = w1 + w2;
  vec2 t0 = (q - 1.0) / uRes, t3 = (q + 2.0) / uRes, t12 = (q + w2 / w12) / uRes;
  vec4 hu = texture2D(tHist, vec2(t12.x, t0.y)), hl = texture2D(tHist, vec2(t0.x, t12.y)), hm = texture2D(tHist, t12);
  vec4 hr = texture2D(tHist, vec2(t3.x, t12.y)), hd = texture2D(tHist, vec2(t12.x, t3.y));
  float wu = w12.x * w0.y, wl = w0.x * w12.y, wm = w12.x * w12.y, wr = w3.x * w12.y, wd = w12.x * w3.y;
  vec3 rgb = squeeze(tt_safe(hu.rgb), k) * wu + squeeze(tt_safe(hl.rgb), k) * wl + squeeze(tt_safe(hm.rgb), k) * wm + squeeze(tt_safe(hr.rgb), k) * wr + squeeze(tt_safe(hd.rgb), k) * wd;
  float al = hu.a * wu + hl.a * wl + hm.a * wm + hr.a * wr + hd.a * wd;
  float ws = wu + wl + wm + wr + wd;
  al = (isnan(al) || isinf(al)) ? 0.0 : al;
  return vec4(max(rgb / ws, 0.0), max(al / ws, 0.0));
#else
  vec4 h = texture2D(tHist, uv);
  float al = (isnan(h.a) || isinf(h.a)) ? 0.0 : h.a;
  return vec4(squeeze(tt_safe(h.rgb), k), max(al, 0.0));
#endif
}
void main() {
  // through the lens: this pixel's place in the scene
  vec2 aspect = vec2(uLensA, 1.0);
  vec2 c = (vUv - 0.5) * aspect;
  float r2 = dot(c, c), N = tt_lensN();
  float g = 1.0 + uLensK * r2 + 0.25 * uLensK * r2 * r2;
  vec2 base = c * (g / N) / aspect + 0.5;
  // this pixel's place among the samples of this frame's shifted scene, and
  // the nearest of them
  vec2 xb = (base + uJit) * uSRes;
  vec2 kc = floor(xb) + 0.5;
  // (a step in the scene is 1/Dt as long on the picture across the radius
  // and 1/Dr along it)
  float Dt = g / N, Dr = (1.0 + 3.0 * uLensK * r2 + 1.25 * uLensK * r2 * r2) / N;
  vec2 rh = r2 > 1e-9 ? c * inversesqrt(r2) : vec2(1.0, 0.0);
  // the fog in front (read once: it is far too soft to differ between neighbours)
  vec4 fog = texture2D(tVol, base + uFogJit);
  vec3 add = fog.rgb;
  float d0 = D(kc);
  float dz = min(d0, 0.9995);
  vec4 wp = uInvViewProj * vec4(base * 2.0 - 1.0, dz * 2.0 - 1.0, 1.0);
  wp /= wp.w;
  // the wet ground also mirrors the glowing rain and spray, which the planar
  // mirror never sees (they are drawn after it): look up the fog along the
  // mirrored view direction, smeared downward like every reflection here
  // Ground pixels: where the view ray meets y = 0 at the depth we read. A
  // relative test, so depth precision far away can't flicker it row by row.
  vec3 dv = normalize(wp.xyz - uCamPosF);
  float tg = dv.y < -0.001 ? uCamPosF.y / -dv.y : 1e9;
  // (tolerant: depth is coarse 60 m out, and a tight test flips row by row)
  float gw = (1.0 - smoothstep(0.07, 0.16, abs(length(wp.xyz - uCamPosF) - tg) / tg)) * step(dz, 0.9994);
  // and not right at the horizon, where the mirrored ray skims the half-size
  // fog buffer's edge row by row and draws stripes
  gw *= smoothstep(0.015, 0.07, -dv.y);
  if (gw > 0.0) {
    vec4 rc = uViewProj * vec4(uCamPosF + vec3(dv.x, -dv.y, dv.z) * 60.0, 1.0);
    vec2 ruv = rc.xy / max(rc.w, 1e-3) * 0.5 + 0.5;
    if (rc.w > 0.0 && ruv.x > 0.0 && ruv.x < 1.0 && ruv.y > 0.0 && ruv.y < 1.0) {
      ruv += uFogJit;
      vec3 fogR = (texture2D(tVol, ruv).rgb + texture2D(tVol, ruv + vec2(0.0, 0.03)).rgb + texture2D(tVol, ruv + vec2(0.0, 0.07)).rgb) / 3.0;
      float fres = 0.02 + 0.98 * pow(1.0 - clamp(-dv.y, 0.0, 1.0), 5.0);
      float sheen = 0.5 + 0.5 * tt_noise(wp.xz * vec2(0.9, 2.4) + uTime * vec2(0.0, 0.6));
      add += fogR * fres * sheen * 0.8 * gw;
    }
  }
  // The nine samples around it, squeezed. Each counts by how near this pixel
  // it fell, measured on the picture; together they also say what range of
  // colours is believable here. (The knee of the squeeze follows the
  // exposure and sits eight times above the sensor's white: a lamp still
  // blows out past its own outline, as it does on a real sensor, but
  // smoothly.)
  float kap = exp2(clamp(-texture2D(tAdapt, vec2(0.5)).r + log2(0.03), -8.0, 5.5) + uEV) * uKnee;
  vec3 lo = vec3(1e9), hi = vec3(-1e9), sum = vec3(0.0);
  float W = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j));
      vec3 s = squeeze(S(kc + o) * fog.a + add, kap);
      vec2 d = (xb - kc - o) / uSRes.y;
      float dr = dot(d, rh);
      vec2 dp = ((d - rh * dr) / Dt + rh * dr / Dr) * uRes.y;
      float w = exp(-dot(dp, dp) * uSharp);
      sum += s * w;
      W += w;
      lo = min(lo, s);
      hi = max(hi, s);
    }
  }
  // the picture so far, where this spot was a frame ago (the nearest of the
  // five depths: an edge travels with the surface in front)
  float A0 = 0.0;
  vec3 hc = vec3(0.0);
  if (uKeep > 0.0) {
    float dc = min(min(min(d0, D(kc + vec2(1.0, 0.0))), min(D(kc - vec2(1.0, 0.0)), D(kc + vec2(0.0, 1.0)))), min(D(kc - vec2(0.0, 1.0)), 0.9995));
    vec4 wq = uInvViewProj * vec4(base * 2.0 - 1.0, dc * 2.0 - 1.0, 1.0);
    vec4 pp = uHistViewProj * (wq / wq.w);
    vec2 was = tt_undistort(pp.xy / max(pp.w, 1e-4) * 0.5 + 0.5).xy;
    if (pp.w > 0.0 && was.x > 0.0 && was.x < 1.0 && was.y > 0.0 && was.y < 1.0) {
      vec4 h = H(was, kap);
      A0 = h.a * uKeep;
      vec3 slack = (hi - lo) * uBox;
      hc = clamp(h.rgb, lo - slack, hi + slack);
    }
  }
  float A1 = A0 + W;
  vec3 est = (hc * A0 + sum) / max(A1, 1e-6);
  gl_FragColor = vec4(tt_safe(est / max(1.0 - kap * luma(est), 1e-4)), A1);
  #include <colorspace_fragment>
}`,
    {
      uLensK: uniforms.uLensK,
      uLensA: uniforms.uLensA,
      tScene: { value: sceneRT.texture },
      tDepth: { value: depthTexture },
      tVol: { value: volSoftRT.texture },
      tHist: { value: null },
      tAdapt: { value: null },
      uRes: uniforms.uOut,
      uSRes: uniforms.uRes,
      uJit: uniforms.uJit,
      uFogJit: uniforms.uFogJit,
      uInvViewProj: { value: new THREE.Matrix4() },
      uViewProj: { value: new THREE.Matrix4() },
      uHistViewProj: { value: new THREE.Matrix4() },
      uCamPosF: { value: new THREE.Vector3() },
      uKeep: { value: 0 },
      // a sample half a picture pixel away counts for 0.6 of one dead on
      uSharp: { value: 1 / (2 * (Number(params.get("sig")) || 0.5) ** 2) },
      uTime: uniforms.uTime,
      uEV: { value: 0 },
      // the camera multiplies by 1.6 and clips at 5.5: 1.6 / (8 * 5.5)
      uKnee: { value: Number(params.get("knee")) || 0.036 },
      // the old picture may stray a quarter of the neighbours' range past
      // it: a tighter hold wears fine detail down while the camera moves, a
      // looser one lets a swaying sign leave a ghost
      // (lookdev: ?box= sets it; ?hcr=0 reads the old picture with the
      // card's own blend)
      uBox: { value: params.has("box") ? Number(params.get("box")) || 0 : 0.25 },
    },
  );
  resolve.defines = { TT_HCR: params.get("hcr") === "0" ? 0 : 1 };

  // ---- the camera body: lens, sensor, processing ----
  const final = pass(
    /* glsl */ `
${NOISE}
${LENS_GLSL}
uniform sampler2D tHist; uniform sampler2D tDrops; uniform sampler2D tDepth;
uniform sampler2D tBloom; uniform sampler2D tBloomMid; uniform sampler2D tBloomWide; uniform sampler2D tAdapt;
uniform sampler2D tStar; uniform sampler2D tStreak; uniform sampler2D tLens;
uniform vec2 uRes; uniform vec2 uJit; uniform float uTime; uniform float uFrame; uniform float uWetLens;
uniform float uEV; uniform float uBloom; uniform float uFlash;
uniform mat4 uInvViewProj; uniform mat4 uPrevViewProj; uniform vec2 uSkew; uniform float uBlur; uniform float uGrain; uniform vec2 uSharpen;
varying vec2 vUv;
${SAFE}

vec3 tt_tonemap(vec3 x) {
  // filmic shoulder with a gentle toe (Hable), white point 9
  const float A = 0.15, B = 0.5, C = 0.1, D = 0.2, E = 0.02, F = 0.3;
  vec3 y = ((x * (A * x + C * B) + D * E) / (x * (A * x + B) + D * F)) - E / F;
  float W = 5.5;
  float wy = ((W * (A * W + C * B) + D * E) / (W * (A * W + B) + D * F)) - E / F;
  return y / wy;
}

// the picture built up by the resolve pass: scene and fog, through the lens
vec3 sceneAt(vec2 p) { return tt_safe(texture2D(tHist, p).rgb); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

void main() {
  vec2 uv = vUv;
  vec2 aspect = vec2(uLensA, 1.0);
  // rolling shutter: rows are read top to bottom, so a turning camera skews
  uv.x += (0.5 - uv.y) * uSkew.x;
  uv.y += (0.5 - uv.y) * uSkew.y;
  // wide action-cam lens: strong barrel distortion, normalised to fill
  vec2 c = (uv - 0.5) * aspect;
  float r2 = dot(c, c);
  float k = uLensK, N = tt_lensN();
  float g = 1.0 + k * r2 + 0.25 * k * r2 * r2;
  vec2 cd = c * g / N;
  vec2 base = cd / aspect + 0.5; // where this pixel looks in the scene
  // Offsets below are worked out in the scene, as the lens sees them, and
  // carried onto the picture, which is what is read: a step in the scene is
  // 1/Dt as long on the picture across the radius and 1/Dr along it.
  float Dt = g / N, Dr = (1.0 + 3.0 * k * r2 + 1.25 * k * r2 * r2) / N;
  vec2 rh = r2 > 1e-9 ? c * inversesqrt(r2) : vec2(1.0, 0.0);
  #define ON_PICTURE(v, s) { vec2 e_ = (s) * aspect; float r_ = dot(e_, rh); v = ((e_ - rh * r_) / Dt + rh * r_ / Dr) / aspect; }
  // water on the dome
  // (refraction offset, coverage and run coverage, from the lens pass)
  vec4 w = texture2D(tLens, vUv);
  float film = uWetLens * smoothstep(0.45, 0.8, tt_noise(vUv * vec2(3.0, 2.0) + vec2(0.0, uTime * 0.05)));
  // the bend only shows where the blur already hides the detail, so a bead
  // never draws a sharp warped copy of what's behind it
  vec2 bend = w.xy * w.z * w.z + (vec2(tt_noise(vUv * 5.0 + uTime * 0.3), tt_noise(vUv * 5.0 + 5.0 - uTime * 0.3)) - 0.5) * 0.0018 * film;
  bend.x += sin(vUv.y * 80.0 + uTime) * 0.0015 * w.w;
  base += bend;
  vec2 at;
  ON_PICTURE(at, bend)
  at += uv;
  // lateral chromatic aberration toward the edges
  vec2 ca;
  ON_PICTURE(ca, (cd / aspect) * 0.0025 * r2)
  vec3 col;
  col.r = sceneAt(at + ca).r;
  col.g = sceneAt(at).g;
  col.b = sceneAt(at - ca).b;
  // camera motion blur over a 1/30 s shutter
  // the sky sits on the far plane, where unprojecting blows up: treat it as
  // far scenery, which only moves with the camera's turn
  float dz = min(texture2D(tDepth, base + uJit).x, 0.9995);
  vec4 wp = uInvViewProj * vec4(base * 2.0 - 1.0, dz * 2.0 - 1.0, 1.0);
  wp /= wp.w;
  vec4 pp = uPrevViewProj * wp;
  vec2 prevUv = pp.xy / pp.w * 0.5 + 0.5;
  vec2 vel;
  ON_PICTURE(vel, clamp(base - prevUv, -0.04, 0.04) * uBlur)
  if (dot(vel, vel) > 1e-7) {
    // jittered taps: an even smear, never a row of ghost copies
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTime * 7.31);
    vec3 mb = col;
    for (int i = 0; i < 8; i++) {
      float f = (float(i) + jit) / 8.0 - 0.5;
      mb += sceneAt(at + vel * f);
    }
    col = mb / 9.0;
  }
  // the rain, the splashes and the roof streams, drawn on the picture
  col += tt_safe(texture2D(tDrops, at).rgb);
  vec3 soft = texture2D(tBloom, base).rgb;
  vec3 softer = texture2D(tBloomMid, base).rgb;
  // inside beads the picture is a soft, bent blur; runs smear it sideways
  // the dome is a centimetre from the lens: beads are far out of focus
  // inside a bead the picture is a soft, bent blur, with no hard rim
  col = mix(col, softer * 1.05, sqrt(w.z) * 0.9);
  col = mix(col, soft, w.w * 0.6 + film * 0.12);
  // bloom, plus veiling glare from the water film that streaks lights down
  vec3 glare = texture2D(tBloomWide, base).rgb;
  vec3 streak = texture2D(tStreak, base).rgb;
  col = mix(col, soft, uBloom) + glare * uBloom * (0.25 + uWetLens * 0.4) + streak * 0.004 * uWetLens * (0.4 + film);
  // the small aperture behind the dome draws six-point stars on the floods
  col += texture2D(tStar, base).rgb * 0.004;
  // each bead gathers a little light from the floods around it
  col += glare * w.z * w.z * 0.25;
  // exposure: metered average pulled toward a dark night grey
  float avgLog = texture2D(tAdapt, vec2(0.5)).r;
  float ev = clamp(-avgLog + log2(0.03), -8.0, 5.5) + uEV;
  float gain = exp2(ev);
  col *= gain;
  float gainN = clamp((ev + 1.0) / 6.5, 0.0, 1.0);
  // sensor noise: luminance grain plus blotchy chroma noise, both rising
  // with gain; the encoder smears what it can
  vec2 fc = gl_FragCoord.xy;
  float fr = fract(uFrame * 0.618);
  float n1 = tt_hash12(fc + fr * 431.0) - 0.5;
  vec2 cc = floor(fc / 2.0);
  float n2 = tt_hash12(cc * 1.37 + fr * 211.0) - 0.5;
  float n3 = tt_hash12(cc * 0.71 + fr * 97.0) - 0.5;
  float lum = luma(col);
  float sigma = (0.03 + 0.16 * gainN) * sqrt(max(lum, 0.0) + 0.015) * uGrain;
  col += vec3(n1) * sigma * 1.4 + vec3(n2, n3 * 0.6, -n2 - n3) * sigma * 1.3;
  float darkMask = 1.0 - smoothstep(0.02, 0.18, lum);
  col = mix(col, soft * gain, darkMask * 0.4 * gainN);
  col = max(col, 0.0);
  vec3 tm = tt_tonemap(col * 1.6);
  // in-camera sharpening from the 4 neighbours, luminance only and limited,
  // so bright lamps do not dig black rings. The neighbours sit as far apart
  // as the lens stretches the scene: about two pixels at the picture's
  // centre, one at its corners, which is the halo this camera has always had.
  vec2 px = uSharpen.x / (Dt * uRes);
  float e0 = luma(tt_tonemap(sceneAt(at + vec2(px.x, 0.0)) * gain * 1.6));
  float e1 = luma(tt_tonemap(sceneAt(at - vec2(px.x, 0.0)) * gain * 1.6));
  float e2 = luma(tt_tonemap(sceneAt(at + vec2(0.0, px.y)) * gain * 1.6));
  float e3 = luma(tt_tonemap(sceneAt(at - vec2(0.0, px.y)) * gain * 1.6));
  float lt = luma(tm);
  float sharp = clamp((lt - (e0 + e1 + e2 + e3) * 0.25) * uSharpen.y, -0.05, 0.05);
  // (beside a blown-out neighbour there is no detail to bring out, only a
  // dark ring to dig round the lamp)
  tm += sharp * (1.0 - smoothstep(0.6, 0.95, max(max(e0, e1), max(e2, e3))));
  // white balance for mixed sodium and LED: shadows drift teal-green
  float l2 = luma(tm);
  tm = mix(tm, tm * vec3(0.9, 1.03, 1.05), 1.0 - smoothstep(0.0, 0.35, l2));
  tm = mix(vec3(l2), tm, 1.1);
  // the sensor's black level: deep shadows crush to black instead of
  // sitting on a grey veil
  tm = max(tm - 0.011, 0.0) / (1.0 - 0.011);
  // vignette from the small lens behind the dome
  float vig = 1.0 - smoothstep(0.3, 1.3, length(c) * 1.05);
  tm *= mix(0.45, 1.0, vig);
  tm = clamp(tm, 0.0, 1.0);
  tm += (tt_hash12(fc + 0.5) - 0.5) / 255.0;
  gl_FragColor = vec4(tm, 1.0);
  #include <colorspace_fragment>
}`,
    {
      uLensK: uniforms.uLensK,
      uLensA: uniforms.uLensA,
      tHist: { value: null },
      tDrops: { value: dropsRT.texture },
      uJit: uniforms.uJit,
      tStar: { value: starRT.texture },
      tStreak: { value: streakRT.texture },
      tLens: { value: lensRT.texture },
      tDepth: { value: depthTexture },
      tBloom: { value: null },
      tBloomMid: { value: null },
      tBloomWide: { value: null },
      tAdapt: { value: null },
      uRes: uniforms.uOut,
      uTime: uniforms.uTime,
      uFrame: { value: 0 },
      uWetLens: { value: 1 },
      uEV: { value: 0 },
      uBloom: { value: 0.06 },
      uFlash: uniforms.uFlash,
      uInvViewProj: { value: new THREE.Matrix4() },
      uPrevViewProj: uniforms.uPrevVP,
      uSkew: { value: new THREE.Vector2() },
      uBlur: { value: 1 },
      uGrain: { value: params.has("grain") ? Number(params.get("grain")) : 1 }, // (lookdev: ?grain=0, a clean sensor)
      // in-camera sharpening: how far apart its taps are (picture pixels) and how hard it pushes
      uSharpen: { value: new THREE.Vector2(Number(params.get("shr")) || 1, params.has("shk") ? Number(params.get("shk")) : 0.8) },
    },
  );
  const viewProj = new THREE.Matrix4();
  const histViewProj = new THREE.Matrix4();
  const proj0 = new THREE.Matrix4();
  const lastPos = new THREE.Vector3(), lastDir = new THREE.Vector3(), pos = new THREE.Vector3(), dir = new THREE.Vector3();
  let havePrev = false;
  let haveHist = false;

  // The shake. A live frame draws the scene once, at the next of sixteen
  // offsets, and adds it to what the frames before left. A captured frame
  // must not depend on the frames before it, so it draws the scene SUB
  // times at a fixed pattern of offsets and builds its picture from those
  // alone: the same time always gives the same frame.
  // Lookdev: ?taa=N sets the draws per frame (?taa=0: none of this, each
  // frame alone and unshifted), ?keep= how much of the old picture stays.
  const asked = params.has("taa") ? Math.max(0, Math.min(32, Number(params.get("taa")) || 0)) : null;
  const SUB = asked !== null ? Math.max(1, asked) : captureMode ? 8 : 1;
  const SHAKE = asked === 0 ? [[0, 0]] : shakeOffsets(SUB > 1 ? SUB : 16);
  const KEEP = asked === 0 || SUB > 1 ? 0 : Number(params.get("keep")) || 0.9;
  let shakeIx = 0;
  const jit = uniforms.uJit.value, fogJit = uniforms.uFogJit.value;
  let shaken = false;
  function shake(camera, i) {
    const [jx, jy] = SHAKE[i % SHAKE.length];
    jit.set(jx / SW, jy / SH);
    if (!shaken) proj0.copy(camera.projectionMatrix);
    // the picture moves by +jit in the buffer when the projection's centre
    // moves the other way
    const e = camera.projectionMatrix.copy(proj0).elements;
    e[8] -= 2 * jit.x;
    e[9] -= 2 * jit.y;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    shaken = true;
  }
  function steady(camera) {
    if (!shaken) return;
    camera.projectionMatrix.copy(proj0);
    camera.projectionMatrixInverse.copy(proj0).invert();
    shaken = false;
  }
  uniforms.uLensK.value = LENS_K;
  uniforms.tSceneDepth.value = depthTexture;
  uniforms.tFog.value = volSoftRT.texture;

  let W = 16, H = 16, SW = 16, SH = 16;
  // How much of each small lit part shows: each draw's look at the scene's
  // depth goes into one of the part's sixteen slots, round and round, so
  // their average covers a full round of the shake. A cut fills every slot
  // with the one look there is. So does a captured frame's first draw, and
  // its later draws share the slots out between them: the frame owes nothing
  // to the one before it.
  let slot = 0;
  function watch(camera, k, cut) {
    if (!glow) return;
    const clears = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(showsRT);
    const look = (s, fresh) => {
      uniforms.uLitSlot.value.set(s, fresh ? 1 : 0);
      renderer.render(glow.watch, camera);
    };
    if (SUB > 1 ? k === 0 : cut) {
      for (let s = 0; s < 16; s++) look(s, true);
      slot = 0;
    } else if (SUB > 1) {
      const m = Math.min(SUB, 16);
      for (let s = 0; s < 16; s++) if (s % m === k % m) look(s, true);
    } else look((slot = (slot + 1) % 16), false);
    renderer.autoClear = clears;
  }
  // The glow's levels from the scene just drawn, with the soft spots of the
  // small lit parts added to the first.
  function glowLevels(camera) {
    let src = sceneRT.texture, sw = SW, sh = SH;
    bloom.forEach((b, i) => {
      down.uniforms.tSrc.value = src;
      down.uniforms.uFirst.value = i === 0 ? 1 : 0;
      down.uniforms.uTexel.value.set(1 / sw, 1 / sh);
      draw(down, b.down);
      if (i === 0 && glow) {
        const clears = renderer.autoClear;
        renderer.autoClear = false;
        renderer.render(glow.spots, camera);
        renderer.autoClear = clears;
      }
      src = b.down.texture;
      sw = b.down.width;
      sh = b.down.height;
    });
    for (let i = LEVELS - 2; i >= 0; i--) {
      const low = i === LEVELS - 2 ? bloom[LEVELS - 1].down : bloom[i + 1].up;
      up.uniforms.tSrc.value = bloom[i].down.texture;
      up.uniforms.tLow.value = low.texture;
      up.uniforms.uTexel.value.set(1 / low.width, 1 / low.height);
      up.uniforms.uMix.value = 0.62;
      draw(up, bloom[i].up);
    }
  }
  // The metering from one of the glow's small levels and the lagged
  // exposure. Returns the exposure's target.
  function expose(dt, prime) {
    meter.uniforms.tSrc.value = bloom[3].down.texture;
    draw(meter, lumRT);
    const prev = adapt[adaptIx], next = adapt[1 - adaptIx];
    adaptMat.uniforms.tPrev.value = prev.texture;
    adaptMat.uniforms.uDt.value = dt;
    adaptMat.uniforms.uPrime.value = prime || !primed ? 1 : 0;
    draw(adaptMat, next);
    primed = true;
    adaptIx = 1 - adaptIx;
    return next;
  }
  const api = {
    sceneRT,
    showsRT,
    final,
    vol,
    /** scene draws per frame (1 live, more in a capture) */
    sub: SUB,
    builds: SUB > 1 || KEEP > 0,
    /** every pass's material (main.js builds their programs twice on a Mac) */
    materials: [vol, down, up, volSoft, star, lens, streak, meter, meterAir, adaptMat, resolve, final],
    /** For a headset (main.js), which draws its eyes without this chain: the
     *  light in the air as `camera` sees it, marched from `depth` (the depth
     *  of what that camera sees, drawn at the size of `raw`) into `raw`, then
     *  softened into `out` as the page softens its own. */
    airFor(camera, depth, raw, out, frame) {
      vol.uniforms.tDepth.value = depth;
      vol.uniforms.uProjInv.value.copy(camera.projectionMatrixInverse);
      vol.uniforms.uCamWorld.value.copy(camera.matrixWorld);
      vol.uniforms.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
      vol.uniforms.uFrame.value = frame;
      draw(vol, raw);
      volSoft.uniforms.tVol.value = raw.texture;
      // the page's taps, counted in the air's own pixels (its air is half the scene's size)
      volSoft.uniforms.uTexel.value.set(0.5 / raw.width, 0.5 / raw.height);
      draw(volSoft, out);
      vol.uniforms.tDepth.value = depthTexture;
      volSoft.uniforms.tVol.value = volRT.texture;
      volSoft.uniforms.uTexel.value.set(1 / SW, 1 / SH);
    },
    /** For a headset: meter `src` (a small picture of what the eyes see, with
     *  a mip chain) under `air` (the air in front of it), step the lagged
     *  exposure on by dt as the page does, and return the target that holds
     *  it (its red: the metered log2 luminance). */
    meterFor(src, air, dt) {
      meterAir.uniforms.tSrc.value = src.texture;
      meterAir.uniforms.tVol.value = air.texture;
      draw(meterAir, lumRT);
      const prev = adapt[adaptIx], next = adapt[1 - adaptIx];
      adaptMat.uniforms.tPrev.value = prev.texture;
      adaptMat.uniforms.uDt.value = dt;
      adaptMat.uniforms.uPrime.value = primed ? 0 : 1;
      draw(adaptMat, next);
      primed = true;
      adaptIx = 1 - adaptIx;
      return next;
    },
    /** The gain the camera body puts on a metered log2 luminance (the final
     *  pass's exposure, with its lookdev offset). */
    gainFor(avgLog) {
      return 2 ** (Math.min(5.5, Math.max(-8, -avgLog + Math.log2(0.03))) + final.uniforms.uEV.value);
    },
    /** The target the page's own exposure was last stepped into. */
    get exposure() {
      return adapt[adaptIx];
    },
    /** Draw a full-target pass (a ShaderMaterial on VERT's triangle). */
    draw,
    /** w, h: the canvas (the picture). sw, sh: the scene behind the lens,
     *  which may be drawn smaller. */
    setSize(w, h, sw = w, sh = h) {
      if (w !== W || h !== H) {
        W = w;
        H = h;
        for (const t of hist) t.setSize(w, h);
        dropsRT.setSize(w, h);
        // a small lamp's patch: the lens spreads a point of light by the
        // same share of the picture whatever its size, but never so little
        // that the patch falls between pixels (lookdev: ?core= scales it)
        uniforms.uCore.value.x = (Number(params.get("core")) || 1) * Math.max(0.45, h / 1900);
        const qw = Math.max(1, Math.round(w / 4)), qh = Math.max(1, Math.round(h / 4));
        lensRT.setSize(qw, qh);
        lens.uniforms.uAspect.value = w / h;
        uniforms.uLensA.value = w / h;
        haveHist = false;
      }
      if (sw === SW && sh === SH) return;
      SW = sw;
      SH = sh;
      sceneRT.setSize(sw, sh);
      volRT.setSize(Math.max(1, Math.round(sw / 2)), Math.max(1, Math.round(sh / 2)));
      volSoftRT.setSize(volRT.width, volRT.height);
      volSoft.uniforms.uTexel.value.set(1 / sw, 1 / sh);
      const qw = Math.max(1, Math.round(sw / 4)), qh = Math.max(1, Math.round(sh / 4));
      starRT.setSize(qw, qh);
      streakRT.setSize(qw, qh);
      star.uniforms.uAspect.value = sw / sh;
      let bw = Math.max(1, Math.round(sw / 2)), bh = Math.max(1, Math.round(sh / 2));
      uniforms.uGlowRes.value.set(bw, bh);
      for (const b of bloom) {
        b.down.setSize(bw, bh);
        b.up.setSize(bw, bh);
        bw = Math.max(1, Math.round(bw / 2));
        bh = Math.max(1, Math.round(bh / 2));
      }
    },
    /** Render the scene through the camera into the canvas. drops: the scene
     *  holding the rain, splashes and streams, drawn onto the picture.
     *  prevViewProj: the camera's view-projection one frame earlier (for
     *  motion blur); skew: rolling-shutter skew in screen units; draws: how
     *  many of a captured frame's scene draws to make (a frame that only has
     *  to build the programs makes one). */
    render(scenery, drops, camera, dt, frame, prime = false, prevViewProj = null, skew = null, draws = SUB) {
      const n = Math.max(1, Math.min(SUB, draws));
      if (!shaken) shake(camera, SUB > 1 ? 0 : shakeIx++);
      camera.updateMatrixWorld();
      viewProj.multiplyMatrices(proj0, camera.matrixWorldInverse);
      // a cut (the walk looping round, a new lookdev frame, a resized
      // window) starts the picture again
      pos.setFromMatrixPosition(camera.matrixWorld);
      dir.set(0, 0, -1).transformDirection(camera.matrixWorld);
      const cut = !haveHist || pos.distanceTo(lastPos) > 1.5 || dir.dot(lastDir) < 0.94;
      // has the camera moved since the last frame? (a centimetre, or about a
      // scene pixel's turn: the small lamps' table reads this. A captured
      // frame takes all its looks itself, so none of them is old.)
      uniforms.uLitMove.value = SUB > 1 || !haveHist ? 0 : Math.min(1, Math.max(pos.distanceTo(lastPos) / 0.01, Math.acos(Math.min(1, dir.dot(lastDir))) / 0.001));
      lastPos.copy(pos);
      lastDir.copy(dir);
      resolve.uniforms.uInvViewProj.value.copy(viewProj).invert();
      resolve.uniforms.uViewProj.value.copy(viewProj);
      resolve.uniforms.uCamPosF.value.copy(pos);
      resolve.uniforms.uEV.value = final.uniforms.uEV.value;
      let next = null;
      for (let k = 0; k < n; k++) {
        if (k > 0) shake(camera, k);
        renderer.setRenderTarget(sceneRT);
        renderer.clear();
        renderer.render(scenery, camera);
        watch(camera, k, cut);
        if (k === 0) {
          // volumetrics at half resolution, from the first draw's depth
          vol.uniforms.uProjInv.value.copy(camera.projectionMatrixInverse);
          vol.uniforms.uCamWorld.value.copy(camera.matrixWorld);
          vol.uniforms.uCamPos.value.copy(pos);
          vol.uniforms.uFrame.value = frame;
          fogJit.copy(jit);
          draw(vol, volRT);
          draw(volSoft, volSoftRT);
          // bloom, metering and exposure come from the first draw as well,
          // and before the build-up: its highlight knee follows this frame's
          // exposure, so no frame leans on the one before it
          glowLevels(camera);
          next = expose(dt, prime);
          resolve.uniforms.tAdapt.value = next.texture;
        } else if (k === n - 1) {
          // a captured frame's glow, again, now that each of its draws has
          // had its look at what shows
          glowLevels(camera);
        }
        steady(camera);
        resolve.uniforms.tHist.value = hist[histIx].texture;
        resolve.uniforms.uKeep.value = k > 0 ? 1 : SUB > 1 || cut ? 0 : KEEP;
        resolve.uniforms.uHistViewProj.value.copy(k > 0 ? viewProj : histViewProj);
        draw(resolve, hist[1 - histIx]);
        histIx = 1 - histIx;
      }
      histViewProj.copy(viewProj);
      haveHist = true;
      // where the camera was a frame ago, for the rain's streaks and the
      // motion blur (across a cut there is no frame ago: nothing smears)
      if (prevViewProj) final.uniforms.uPrevViewProj.value.copy(prevViewProj);
      else if (!havePrev || cut) final.uniforms.uPrevViewProj.value.copy(viewProj);
      // the rain, on the picture
      renderer.setRenderTarget(dropsRT);
      renderer.clear();
      renderer.render(drops, camera);
      if (glow) {
        // and the small lamps, each a patch of light of its own (structures.js)
        const clears = renderer.autoClear;
        renderer.autoClear = false;
        renderer.render(glow.cores, camera);
        renderer.autoClear = clears;
      }
      star.uniforms.tBloom.value = bloom[0].up.texture;
      draw(star, starRT);
      streak.uniforms.tBloomMid.value = bloom[1].up.texture;
      draw(streak, streakRT);
      lens.uniforms.uWetLens.value = final.uniforms.uWetLens.value;
      draw(lens, lensRT);
      // the camera body
      final.uniforms.tBloom.value = bloom[0].up.texture;
      final.uniforms.tBloomMid.value = bloom[1].up.texture;
      final.uniforms.tBloomWide.value = bloom[3].up.texture;
      final.uniforms.tHist.value = hist[histIx].texture;
      final.uniforms.uInvViewProj.value.copy(viewProj).invert();
      if (skew) final.uniforms.uSkew.value.copy(skew);
      final.uniforms.tAdapt.value = next.texture;
      final.uniforms.uFrame.value = frame;
      draw(final, null);
      if (!prevViewProj) final.uniforms.uPrevViewProj.value.copy(viewProj);
      havePrev = true;
    },
  };
  return api;
}

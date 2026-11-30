/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// Every light in the terminal, in physical units (candela for the floods).
// The same list feeds three.js, the rain streaks and the volumetric pass, so
// rain only shows where a flood actually shines, as it does on camera.
import * as THREE from "three";
import { MASTS, MAST_H, LAMP, CRANE } from "./structures.js";
import { VR_VERT, VR_VERT_END, VR_FRAG, VR_LIGHT, VR_ADD } from "./glsl.js";

export const MAX_VOL_LIGHTS = 12;

/** Describe the floods: position, aim, colour, candela, cone. */
export function lightList(girderY) {
  const list = [];
  for (const m of MASTS) {
    list.push({
      pos: new THREE.Vector3(m.x, MAST_H - 0.4, m.z),
      aim: new THREE.Vector3(m.x, 0, m.z + 0.01),
      color: LAMP[m.kind],
      cd: m.kind === "led" ? 90000 : 62000, // peak of a flood's beam; the cookie leaves gaps between them
      angle: 1.18,
      penumbra: 0.75,
      kind: m.kind,
    });
  }
  // crane: the floods under the girders light the apron and the lane under
  // the backreach; two smaller ones on the portal ties
  for (const z of [CRANE.zWater + 2, CRANE.zLand - 6]) {
    list.push({
      pos: new THREE.Vector3(CRANE.x, girderY - 0.4, z),
      aim: new THREE.Vector3(CRANE.x, 0, z + 1.5),
      color: LAMP.halide,
      cd: 18000,
      angle: 0.95,
      penumbra: 0.6,
      kind: "halide",
    });
  }
  return list;
}

// Light cookies: what each fitting actually throws. A mast head carries two
// banks of floods aimed both ways along the lanes, so it lights two long
// lobes with darker flanks, not one even disc; the crane floods are
// rectangular beams (drawn in closed form in hmshadow.js). One texture holds
// the mast pattern for every shader: the standard materials, the rain and
// the fog all read it the same way, so the pools line up.
// Texel (i, j) of a straight-down spot maps to world direction (-u, v).
const cookieCache = new Map();
function cookie(tanHalf) {
  const key = tanHalf.toFixed(4);
  if (cookieCache.has(key)) return cookieCache.get(key);
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const qx = ((i + 0.5) / N) * 2 - 1, qy = ((j + 0.5) / N) * 2 - 1;
      const th = Math.atan(Math.hypot(qx, qy) * tanHalf);
      const az = Math.atan2(qy, -qx);
      const b = Math.round(Math.min(1, mastPattern(th, az)) * 255);
      const o = (j * N + i) * 4;
      data[o] = data[o + 1] = data[o + 2] = b;
      data[o + 3] = 255;
    }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  // the pattern is smooth (pools metres across), so it needs no mip chain
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  cookieCache.set(key, tex);
  return tex;
}
/** Relative intensity of a mast head toward angle th from straight down and
 *  azimuth az (world x toward z). */
// Where the twenty floods of a mast head point: [azimuth, angle from straight
// down]. Two banks face +x and -x; each bank's upper row reaches far down the
// lanes, the lower row fills nearer in, and they fan out sideways. Every flood
// throws its own elongated pool, so the ground gets bright patches with dimmer
// gaps between them, as it does under real high masts.
const MAST_AIMS = [];
for (const bank of [0, Math.PI])
  for (let col = -2; col <= 2; col++) {
    MAST_AIMS.push([bank + col * 0.36, 1.0 - Math.abs(col) * 0.05]);
    MAST_AIMS.push([bank + col * 0.42 + 0.18, 0.62 - Math.abs(col) * 0.04]);
  }
export function mastPattern(th, az) {
  let v = 0.32 * Math.exp(-Math.pow(th / 0.3, 2)); // spill straight down from the head
  for (const [a, t] of MAST_AIMS) {
    let da = az - a;
    da -= Math.round(da / (Math.PI * 2)) * Math.PI * 2;
    // a flood beam is narrower across than along: the pool stretches away
    // from the mast
    const dx = da * Math.sin(Math.max(th, 0.2)) / 0.13, dy = (th - t) / 0.11;
    v += 0.62 * Math.exp(-(dx * dx + dy * dy));
  }
  return Math.min(1, 0.045 + v);
}

/**
 * Create the three.js lights: a fixed pool of shadow-casting spot lights
 * that follow the visitor (always the floods nearest to them) and plain spot
 * lights for the rest, so the shader never recompiles when the pool moves.
 * `channels` is filled with the flood each light slot carries, which is how
 * the shaders find that flood's baked shadow.
 */
export function buildLights({ scene, list, quality, channels }) {
  const shadowCount = quality === "low" ? 1 : 3;
  const mapSize = quality === "low" ? 1024 : 2048;
  const lights = list.map((info, i) => {
    // no light map on the spots: the materials draw the cookies themselves
    // from one shared texture (see hmshadow.js)
    const l = new THREE.SpotLight(0xffffff, 1, 0, 1, 0.5, 2);
    l.shadow.focus = 1;
    l.shadow.camera.near = 4;
    l.shadow.camera.far = 220;
    l.castShadow = i < shadowCount;
    if (l.castShadow) {
      l.shadow.mapSize.set(mapSize, mapSize);
      l.shadow.bias = -0.0004;
      l.shadow.normalBias = 0.04;
      l.shadow.radius = 2.5;
    }
    scene.add(l, l.target);
    return l;
  });
  const hemi = new THREE.HemisphereLight(new THREE.Color(0.6, 0.38, 0.24), new THREE.Color(0.04, 0.035, 0.03), 0.04);
  scene.add(hemi);
  const flash = new THREE.DirectionalLight(new THREE.Color(0.75, 0.82, 1.0), 0);
  flash.position.set(-60, 120, -140);
  scene.add(flash, flash.target);

  // the ranking's working space, made once: in a headset the floods are
  // ranked every frame, and a frame makes nothing
  let assigned = [];
  const next = list.map((_, i) => i), weight = new Float64Array(list.length);
  // a stretch of `next` put in the list's order (an insertion sort: a dozen floods at most)
  const ascend = (from, to) => {
    for (let i = from + 1; i < to; i++) {
      const v = next[i];
      let j = i - 1;
      for (; j >= from && next[j] > v; j--) next[j + 1] = next[j];
      next[j + 1] = v;
    }
  };
  const apply = (light, info) => {
    light.position.copy(info.pos);
    light.target.position.copy(info.aim);
    light.target.updateMatrixWorld();
    light.color.copy(info.color);
    light.intensity = info.cd;
    light.angle = info.angle;
    light.penumbra = info.penumbra;
  };
  return {
    lights,
    hemi,
    flash,
    /** Re-rank floods by how much they matter at the visitor's position.
     *  Returns true when the shadow pool changed (shadow maps then redraw). */
    update(camPos) {
      // the floods by how much they matter here, most first (ties keep the
      // list's order); then the ones that cast shadows, and the rest, each
      // in the list's order
      for (let i = 0; i < list.length; i++) {
        weight[i] = list[i].cd / (list[i].pos.distanceToSquared(camPos) + 400);
        next[i] = i;
      }
      for (let i = 1; i < next.length; i++) {
        const v = next[i];
        let j = i - 1;
        for (; j >= 0 && weight[next[j]] < weight[v]; j--) next[j + 1] = next[j];
        next[j + 1] = v;
      }
      ascend(0, shadowCount);
      ascend(shadowCount, next.length);
      let changed = assigned.length !== next.length;
      for (let k = 0; k < next.length && !changed; k++) changed = next[k] !== assigned[k];
      if (changed) {
        next.forEach((ix, k) => {
          apply(lights[k], list[ix]);
          if (channels) channels[k] = ix;
        });
        assigned = next.slice();
      }
      return changed;
    },
    shadowCount,
  };
}

/** Uniform arrays for the custom shaders. */
export function lightUniforms(list) {
  const n = Math.min(MAX_VOL_LIGHTS, list.length);
  const pos = [], dir = [], col = [], cone = [];
  for (let i = 0; i < MAX_VOL_LIGHTS; i++) {
    const l = list[Math.min(i, list.length - 1)];
    pos.push(l.pos.clone());
    dir.push(new THREE.Vector3().subVectors(l.aim, l.pos).normalize());
    col.push(new THREE.Vector3(l.color.r, l.color.g, l.color.b).multiplyScalar(i < n ? l.cd : 0));
    const outer = Math.cos(l.angle), inner = Math.cos(l.angle * (1 - l.penumbra));
    cone.push(new THREE.Vector2(outer, inner));
  }
  const mastAngle = list.find((l) => l.kind !== "halide").angle;
  return {
    tMastCookie: { value: cookie(Math.tan(mastAngle)) },
    uMastTan: { value: Math.tan(mastAngle) },
    uLCount: { value: n },
    uLPos: { value: pos },
    uLDir: { value: dir },
    uLCol: { value: col },
    uLCone: { value: cone },
  };
}

export const LIGHT_GLSL = /* glsl */ `
#define TT_MAXL ${MAX_VOL_LIGHTS}
uniform int uLCount;
uniform vec3 uLPos[TT_MAXL];
uniform vec3 uLDir[TT_MAXL];
uniform vec3 uLCol[TT_MAXL];
uniform vec2 uLCone[TT_MAXL];
uniform sampler2D tMastCookie; uniform float uMastTan;
// irradiance-like term from flood i at point p, and the direction to it
vec3 tt_lightAt(int i, vec3 p, out vec3 toL) {
  vec3 d = uLPos[i] - p;
  float d2 = max(dot(d, d), 1.0);
  toL = d * inversesqrt(d2);
  float c = dot(-toL, uLDir[i]);
  float spot = smoothstep(uLCone[i].x, uLCone[i].y, c);
  // mast heads: the same pattern of pools the three.js spot draws through
  // its cookie, looked up the same way (straight-down spot, texel (u, v)
  // toward world (-x, z))
  if (uLCone[i].x < 0.5 && spot > 0.0) {
    vec3 v = -toL;
    vec2 q = vec2(-v.x, v.z) / max(-v.y, 0.05) / uMastTan;
    spot *= textureLod(tMastCookie, q * 0.5 + 0.5, 0.0).r;
  }
  return uLCol[i] * spot / d2;
}
float tt_hg(float cosT, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (12.566 * pow(max(1.0 + g2 - 2.0 * g * cosT, 1e-4), 1.5));
}
`;

// ---------------------------------------------------------------- glare
// The glare of each flood head as the camera sees it. A flood is blinding
// from inside its beam and only a dull lens from outside it, so each head
// gets a soft camera-facing glow whose strength is the light's own pattern
// (cone and cookie) toward the camera. Standing in a pool, the head above
// blazes and smears into bloom and stars; walking out of it, it dims. In the
// ground mirror the same rule gives the right brightness to each reflection.
export function buildGlare({ scene, lightU, count, tFvAir }) {
  const base = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute("position", base.getAttribute("position"));
  const ix = new Float32Array(count);
  for (let i = 0; i < count; i++) ix[i] = i;
  geo.setAttribute("aLight", new THREE.InstancedBufferAttribute(ix, 1));
  geo.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...lightU, uGain: { value: 0.16 }, uSize: { value: 3.2 }, tFvAir },
    vertexShader: /* glsl */ `
${LIGHT_GLSL}
${VR_VERT}
attribute float aLight;
uniform float uGain; uniform float uSize;
varying vec2 vQ; varying vec3 vC;
void main() {
  int i = int(aLight + 0.5);
  vec3 c = uLPos[i];
  // intensity toward the camera, without the distance falloff (the sprite's
  // size in the image already shrinks with distance)
  vec3 toL;
  vec3 e = tt_lightAt(i, cameraPosition, toL);
  vec3 d = c - cameraPosition;
  vC = e * max(dot(d, d), 1.0) * uGain / (uSize * uSize);
  // pulled a little toward the camera so the head's own housing never hides it
  vec3 p = c - normalize(d) * 1.2;
  vec3 view = normalize(p - cameraPosition);
  vec3 right = normalize(cross(view, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, view);
  p += (right * position.x + up * position.y) * uSize;
  vQ = position.xy * 2.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  ${VR_VERT_END}
}`,
    fragmentShader: /* glsl */ `
varying vec2 vQ; varying vec3 vC;
${VR_FRAG}
void main() {
  float r2 = dot(vQ, vQ);
  float g = exp(-r2 * 9.0) + 0.06 * exp(-r2 * 2.2);
  g *= 1.0 - smoothstep(0.8, 1.0, r2);
  // (alpha stays as it was: the scene's alpha counts lit glass, see post.js)
  gl_FragColor = vec4(vC * g, 0.0);
  ${VR_LIGHT}
  ${VR_ADD}
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  scene.add(mesh);
  return { mesh };
}

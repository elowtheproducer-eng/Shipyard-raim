/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// The storm sky: low cloud racing inland, lit from below by the port's sodium
// glow, with intra-cloud lightning. Also bakes the environment map the wet
// steel reflects.
import * as THREE from "three";
import { NOISE, VR_VERT, VR_VERT_END, VR_FRAG, VR_SURFACE } from "./glsl.js";
import { MASTS, MAST_H, LAMP } from "./structures.js";

const SKY_FRAG = /* glsl */ `
uniform float uTime; uniform vec2 uWind; uniform float uFlash; uniform vec3 uFlashDir; uniform float uStatic;
varying vec3 vDir;
${NOISE}
${VR_FRAG}
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  // project onto a cloud deck 600 m up
  vec2 p = d.xz / max(d.y + 0.08, 0.02) * 0.6;
  vec2 drift = uWind * uTime * 0.012 * (1.0 - uStatic);
  float c1 = tt_fbm(p * 0.9 - drift);
  float c2 = tt_fbm(p * 2.6 - drift * 2.2 + 4.0);
  float cloud = smoothstep(0.25, 0.85, c1 * 0.7 + c2 * 0.45);
  // light pollution from the terminal and the city behind it, strongest near
  // the horizon; denser cloud catches more of it
  float horizon = exp(-up * 2.6);
  float inland = mix(0.3, 1.0, smoothstep(-0.7, 0.5, d.z)); // the sea is to -z
  vec3 glow = vec3(0.9, 0.48, 0.22) * (0.045 + 0.07 * horizon * inland) * (0.35 + cloud * 0.9);
  vec3 base = vec3(0.004, 0.005, 0.008) * (0.4 + cloud);
  // lightning lights the cloud from inside: soft blob around the strike
  float f = max(dot(d, normalize(uFlashDir)), 0.0);
  vec3 flash = vec3(0.7, 0.78, 1.0) * uFlash * (pow(f, 6.0) * 2.5 + 0.25) * (0.3 + cloud * c2 * 1.6);
  vec3 col = base + glow + flash;
  // below the horizon: the sea haze
  if (d.y < 0.0) col = mix(col, vec3(0.012, 0.009, 0.007), smoothstep(0.0, -0.05, d.y));
  gl_FragColor = vec4(col, 1.0);
  ${VR_SURFACE}
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function skyMaterial(uniforms, isStatic = false) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uWind: uniforms.uWind,
      uFlash: uniforms.uFlash,
      uFlashDir: uniforms.uFlashDir,
      uStatic: { value: isStatic ? 1 : 0 },
      tFvAir: uniforms.tFvAir,
    },
    vertexShader: /* glsl */ `varying vec3 vDir; ${VR_VERT} void main(){ vDir = (modelMatrix * vec4(position, 0.0)).xyz; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; ${VR_VERT_END} }`,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
}

export function buildSky({ scene, uniforms }) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), skyMaterial(uniforms));
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  scene.add(mesh);
  return { mesh };
}

/** A small stand-in scene for the reflection probe: the sky, a dark ground
 *  and bright blobs where the floods hang. */
export function bakeEnvironment(renderer, uniforms) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), skyMaterial(uniforms, true)));
  const ground = new THREE.Mesh(new THREE.CircleGeometry(480, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.006, 0.005, 0.004) }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.4;
  s.add(ground);
  for (const m of MASTS) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 8), new THREE.MeshBasicMaterial({ color: LAMP[m.kind].clone().multiplyScalar(25) }));
    b.position.set(m.x, MAST_H, m.z);
    s.add(b);
    // lit ground pool under each mast
    const pool = new THREE.Mesh(new THREE.CircleGeometry(30, 24), new THREE.MeshBasicMaterial({ color: LAMP[m.kind].clone().multiplyScalar(0.05) }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(m.x, -1.3, m.z);
    s.add(pool);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(s, 0.02, 0.1, 1000, { position: new THREE.Vector3(0, 3, 0) });
  pmrem.dispose();
  return rt.texture;
}

/** Lightning: seeded strike times, a flicker of 2 to 4 return strokes, and
 *  thunder delay from distance. Returns flash brightness at time t. */
export function createLightning({ rand, every, duration }) {
  const strikes = [];
  let t = 2.5 + rand() * 3;
  while (t < duration + 60) {
    const dir = new THREE.Vector3(Math.cos(rand() * 6.28) * 0.8, 0.35 + rand() * 0.4, -0.6 - rand() * 0.5).normalize();
    // at most three strokes a strike, well under three flashes a second
    const strokes = 2 + Math.floor(rand() * 2);
    const pattern = [];
    let s = 0;
    for (let k = 0; k < strokes; k++) {
      pattern.push({ at: s, power: (k === 0 ? 1 : 0.5 + rand() * 0.6) * (0.5 + rand() * 0.8) });
      s += 0.34 + rand() * 0.12;
    }
    strikes.push({ t, dir, pattern, dist: 2 + rand() * 9 });
    t += every * (0.7 + rand() * 0.8);
  }
  // the strikes come round again after the last: a visit can outlast them
  const span = duration + 60;
  return {
    strikes,
    /** The flash at `time`: { v, dir }, written into `out` when given (a
     *  headset's frame makes nothing). */
    at(time, out = {}) {
      let v = 0, dir = strikes[0].dir;
      time %= span;
      for (const st of strikes) {
        const dt = time - st.t;
        if (dt < -0.1 || dt > 1.2) continue;
        for (const p of st.pattern) {
          const u = dt - p.at;
          if (u >= 0) v = Math.max(v, p.power * Math.exp(-u * 22));
        }
        dir = st.dir;
      }
      out.v = v;
      out.dir = dir;
      return out;
    },
  };
}

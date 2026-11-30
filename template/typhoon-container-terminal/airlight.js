/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// The light in the air. The floods never move and neither do the stacks, so
// how much light reaches each cubic metre of rain is fixed for the whole
// visit. It is worked out once, when the scene loads, into a 3D texture, and
// the fog pass reads it back with one lookup for every sample along a sight
// line instead of asking ten floods about their cones, cookies and shadows
// each time. On a laptop GPU that loop was most of the frame.
//
// Rain scatters light forward: fog between you and a lamp is far brighter
// than fog lit from the side. So a second texture keeps, for every cell,
// which way the light arrives on average (weighted by brightness). Where one
// flood dominates, which is nearly everywhere, that is exactly its direction.
// Where two meet, the average is shorter than one, and the fog pass makes
// the forward lobe that much wider: a single lobe with the same mean
// direction as the true mixture.
//
// What the lookups cost is memory, not arithmetic: a fog pass reads these
// textures some twenty million times a frame, at points that jump metres
// from one pixel to the next, and a laptop GPU spends the time fetching
// cache lines. So the light is stored four bytes to the cell (packed floats)
// instead of eight, the directions at half the resolution (they change
// slowly), and the light has a mip chain: a far sample, which stands for
// metres of the sight line, reads a coarser level.
import * as THREE from "three";
import { LIGHT_GLSL } from "./lights.js";
import { SM_GLSL } from "./hmshadow.js";

/** The box of air that is baked, in metres: past the quay over the water,
 *  past both ends of the yard, and up to just above the crane's floods. */
export const AIR = { x0: -144, z0: -112, w: 288, d: 192, h: 48 };

const f = (v) => v.toFixed(2);

/** The lookup, for any shader that wants the floods' light at a point in the
 *  air: returns what is scattered toward the eye along `rd`, for a medium
 *  whose forward scattering is `g`. `lod` picks the mip level of the light
 *  (0 = one cell; see airLod). Needs tt_hg (lights.js). */
export const AIR_GLSL = /* glsl */ `
uniform highp sampler3D tAirE; uniform highp sampler3D tAirD;
vec3 tt_airLight(vec3 p, vec3 rd, float g, float lod) {
  // texture axes are (x, z, y): the layers are heights
  vec3 q = vec3((p.x - ${f(AIR.x0)}) / ${f(AIR.w)}, (p.z - ${f(AIR.z0)}) / ${f(AIR.d)}, p.y / ${f(AIR.h)});
  vec3 edge = min(q, 1.0 - q);
  // fades out toward the sides and the top, so the box has no visible wall
  float inside = smoothstep(0.0, 0.04, min(edge.x, edge.y)) * smoothstep(0.0, 0.06, 1.0 - q.z);
  if (inside <= 0.0) return vec3(0.0);
  vec3 e = textureLod(tAirE, q, lod).rgb;
  vec3 d = textureLod(tAirD, q, 0.0).xyz * 2.0 - 1.0;
  float m = min(length(d), 1.0);
  return e * inside * tt_hg(dot(rd, d / max(m, 1e-3)), g * m);
}`;

/**
 * Bake the two textures. `lightU` is lights.js lightUniforms(), `uniforms`
 * the shared set that holds the floods' baked shadow ceilings (hmshadow.js),
 * which must be drawn first. Cells are 1.5 m (3 m on the low tier), finer
 * than the fog pass's own steps a few metres from the camera.
 * Returns { tE, tD, size: [nx, ny, nz], cell, mips }.
 */
export function bakeAirLight({ renderer, lightU, uniforms, quality }) {
  const cell = quality === "low" ? 3 : 1.5;
  const nx = Math.round(AIR.w / cell), nz = Math.round(AIR.d / cell), ny = Math.round(AIR.h / cell);
  const gl = renderer.getContext();
  // packed floats (11, 11 and 10 bits) need the full float-target extension;
  // where a GPU only draws to half floats, use those
  const packed = renderer.extensions.has("EXT_color_buffer_float");
  const target = (w, h, d, type, format, mips) => {
    const t = new THREE.WebGL3DRenderTarget(w, h, d, { type, format, depthBuffer: false });
    t.texture.type = type;
    t.texture.format = format;
    t.texture.magFilter = THREE.LinearFilter;
    t.texture.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    t.texture.wrapS = t.texture.wrapT = t.texture.wrapR = THREE.ClampToEdgeWrapping;
    // the mip chain is made once, by hand, after the last layer is drawn
    t.texture.generateMipmaps = false;
    return t;
  };
  const rtE = packed
    ? target(nx, nz, ny, THREE.UnsignedInt101111Type, THREE.RGBFormat, true)
    : target(nx, nz, ny, THREE.HalfFloatType, THREE.RGBAFormat, true);
  const dx = Math.max(1, nx >> 1), dz = Math.max(1, nz >> 1), dy = Math.max(1, ny >> 1);
  const rtD = target(dx, dz, dy, THREE.UnsignedByteType, THREE.RGBAFormat, false);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...lightU,
      tCeil0: uniforms.tCeil0,
      tCeil1: uniforms.tCeil1,
      tCeil2: uniforms.tCeil2,
      uY: { value: 0 },
      uCell: { value: new THREE.Vector3() },
      uWhich: { value: 0 },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
${LIGHT_GLSL}
${SM_GLSL}
uniform float uY; uniform vec3 uCell; uniform float uWhich;
varying vec2 vUv;
void main() {
  vec3 c = vec3(${f(AIR.x0)} + vUv.x * ${f(AIR.w)}, uY, ${f(AIR.z0)} + vUv.y * ${f(AIR.d)});
  vec3 sum = vec3(0.0), dir = vec3(0.0);
  float lum = 0.0;
  // two points across the cell, so a beam's edge lands as a half tone
  for (int k = 0; k < 2; k++) {
    vec3 p = c + (k == 0 ? vec3(-0.25, -0.25, 0.25) : vec3(0.25, 0.25, -0.25)) * uCell;
    vec4 cA, cB, cC;
    tt_ceilings(p.xz, cA, cB, cC);
    for (int i = 0; i < TT_MAXL; i++) {
      if (i >= uLCount) break;
      vec3 toL;
      vec3 e = tt_lightAt(i, p, toL);
      if (dot(e, e) <= 0.0) continue;
      // the stacks cut the beams: shafts and dark canyons
      e *= tt_lit(i, cA, cB, cC, p.y, 0.6);
      float l = dot(e, vec3(0.2126, 0.7152, 0.0722));
      sum += e; dir += toL * l; lum += l;
    }
  }
  gl_FragColor = uWhich < 0.5 ? vec4(min(sum * 0.5, vec3(60000.0)), 1.0) : vec4(dir / max(lum, 1e-12) * 0.5 + 0.5, 1.0);
}`,
    depthTest: false,
    depthWrite: false,
  });
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const tri = new THREE.BufferGeometry();
  tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const mesh = new THREE.Mesh(tri, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const before = renderer.getRenderTarget();
  for (const [which, rt, layers] of [[0, rtE, ny], [1, rtD, dy]]) {
    mat.uniforms.uWhich.value = which;
    mat.uniforms.uCell.value.set(AIR.w / rt.width, AIR.h / layers, AIR.d / rt.height);
    for (let k = 0; k < layers; k++) {
      mat.uniforms.uY.value = ((k + 0.5) / layers) * AIR.h;
      renderer.setRenderTarget(rt, k);
      renderer.render(scene, cam);
    }
  }
  renderer.setRenderTarget(before);
  // the light's mip chain. If a driver refuses (it would leave the texture
  // unreadable and the fog black), fall back to the one level.
  let mips = true;
  const glTex = renderer.properties.get(rtE.texture).__webglTexture;
  while (gl.getError() !== gl.NO_ERROR); // clear anything older
  renderer.state.bindTexture(gl.TEXTURE_3D, glTex);
  gl.generateMipmap(gl.TEXTURE_3D);
  if (gl.getError() !== gl.NO_ERROR) {
    mips = false;
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    rtE.texture.minFilter = THREE.LinearFilter;
  }
  renderer.state.unbindTexture();
  tri.dispose();
  mat.dispose();
  return { tE: rtE.texture, tD: rtD.texture, targets: [rtE, rtD], size: [nx, ny, nz], cell, mips, packed };
}

/** Which mip level a fog sample that stands for `dt` metres of a sight line
 *  should read, as the constant to subtract from log2(dt): half the step is
 *  the cell it reads, so shafts a few metres across stay sharp. */
export function airLodBias(cell) {
  return Math.log2(cell) + 1;
}

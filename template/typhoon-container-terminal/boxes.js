/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// Shipping containers: real ISO dimensions and corrugation, instanced, with
// paint, rust, grime, decals and rain rivulets computed in the shader.
import * as THREE from "three";
import { NOISE } from "./glsl.js";
import { FT40, HC, containerCode, CORRUGATION, corrugationFaces } from "./engine.js";
import { withHeightShadow } from "./hmshadow.js";
import { withHeadset } from "./structures.js";

export { FT40, HC };
export const FT20 = { L: 6.058, W: 2.438, H: 2.591 };

// ---------- geometry ----------
function builder() {
  const pos = [], nor = [], part = [];
  const tri = (a, b, c, n, p) => {
    pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) nor.push(...n), part.push(p);
  };
  const quad = (a, b, c, d, n, p) => { tri(a, b, c, n, p); tri(a, c, d, n, p); };
  const box = (x0, x1, y0, y1, z0, z1, p, skip = "") => {
    if (!skip.includes("px")) quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], p);
    if (!skip.includes("nx")) quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], p);
    if (!skip.includes("py")) quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], p);
    if (!skip.includes("ny")) quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], p);
    if (!skip.includes("pz")) quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], p);
    if (!skip.includes("nz")) quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], p);
  };
  const done = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 1));
    return g;
  };
  return { tri, quad, box, done };
}

// Trapezoid corrugation profile, pitch 0.278 m, depth 0.036 m (outer flat,
// slope, inner flat, slope).
const PITCH = CORRUGATION.pitch, PROFILE = CORRUGATION.profile;

// The same profile for the flat-walled boxes, which draw it in the shader:
// engine.js corrugationSeen(), line for line, with its numbers written in.
const CORRUGATION_GLSL = (() => {
  const { pitch, D, x1, x2, x3, open, down, up } = corrugationFaces();
  const f = (v) => v.toFixed(5);
  return `
vec2 tt_corrG(float r, float ld, float lu) {
  float d = clamp(r - ${f(x1)}, 0.0, ld);
  float u = clamp(r - (${f(pitch)} - lu), 0.0, lu);
  return vec2(${f(down[0])} * d + ${f(up[0])} * u, (r - d - u) + ${f(down[1])} * d + ${f(up[1])} * u);
}
vec2 tt_corrF(float x, float ld, float lu) {
  float k = floor(x / ${f(pitch)});
  return k * tt_corrG(${f(pitch)}, ld, lu) + tt_corrG(x - k * ${f(pitch)}, ld, lu);
}
vec2 tt_corr(float x, float w, float drift) {
  float ld = clamp(${f(x2 - x1)} - drift * ${f(D)}, 0.0, ${f(open)});
  float lu = clamp(${f(pitch - x3)} + drift * ${f(D)}, 0.0, ${f(open)});
  return (tt_corrF(x + 0.5 * w, ld, lu) - tt_corrF(x - 0.5 * w, ld, lu)) / w;
}`;
})();

function corrugatedWall(b, x0, x1, y0, y1, zWall, side, part) {
  // side = +1 for the +z wall (outward normal +z), -1 for the -z wall
  const n = Math.ceil((x1 - x0) / PITCH);
  const pts = [];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < PROFILE.length - 1; k++) {
      const xa = x0 + i * PITCH + PROFILE[k][0];
      if (xa > x1) break;
      pts.push([Math.min(xa, x1), PROFILE[k][1]]);
    }
  }
  pts.push([x1, 0]);
  for (let i = 0; i < pts.length - 1; i++) {
    const [xa, da] = pts[i], [xb, db] = pts[i + 1];
    const za = zWall + side * da, zb = zWall + side * db;
    const dx = xb - xa, dz = zb - za;
    const len = Math.hypot(dx, dz) || 1;
    let nx = -dz / len * side, nz = dx / len * side;
    // ensure outward
    if (nz * side < 0) { nx = -nx; nz = -nz; }
    if (side > 0) b.quad([xa, y0, za], [xb, y0, zb], [xb, y1, zb], [xa, y1, za], [nx, 0, nz], part);
    else b.quad([xb, y0, zb], [xa, y0, za], [xa, y1, za], [xb, y1, zb], [nx, 0, nz], part);
  }
}

function frontWall(b, xWall, z0, z1, y0, y1, part) {
  // the blind end: vertical corrugations, profile along z, outward -x
  const n = Math.ceil((z1 - z0) / PITCH);
  const pts = [];
  for (let i = 0; i < n; i++)
    for (let k = 0; k < PROFILE.length - 1; k++) {
      const za = z0 + i * PITCH + PROFILE[k][0];
      if (za > z1) break;
      pts.push([za, PROFILE[k][1]]);
    }
  pts.push([z1, 0]);
  for (let i = 0; i < pts.length - 1; i++) {
    const [za, da] = pts[i], [zb, db] = pts[i + 1];
    const xa = xWall - da, xb = xWall - db; // depth goes inward (+x)
    const dz = zb - za, dx = xb - xa, len = Math.hypot(dz, dx) || 1;
    const nx = -dz / len, nz = dx / len;
    b.quad([xa, y0, za], [xb, y0, zb], [xb, y1, zb], [xa, y1, za], [nx, 0, nz], part);
  }
}

/** Detailed container: corrugated sides and blind end, doors with locking
 *  bars, rails, corner posts and castings. Origin at the floor centre.
 *
 *  `far: true` builds the same box for a distance: the frame, posts, castings
 *  and door leaves stay, but the walls are single flat panels and the door
 *  furniture is left off, and the material draws both instead. A wall of
 *  real corrugation is 350 strips 7 cm wide; past about 15 m each strip is
 *  thinner than a pixel, and a GPU shades a pixel once for every triangle
 *  that touches it, so a street of such walls costs several screens' worth of
 *  the container shader. */
export function detailedContainer({ L, W, H }, { far = false } = {}) {
  const b = builder();
  const hx = L / 2, hz = W / 2;
  const post = 0.16, rail = 0.13, botRail = 0.16;
  if (far) {
    b.quad([-hx + post, botRail, hz - 0.004], [hx - post, botRail, hz - 0.004], [hx - post, H - rail, hz - 0.004], [-hx + post, H - rail, hz - 0.004], [0, 0, 1], 0);
    b.quad([hx - post, botRail, -hz + 0.004], [-hx + post, botRail, -hz + 0.004], [-hx + post, H - rail, -hz + 0.004], [hx - post, H - rail, -hz + 0.004], [0, 0, -1], 0);
    b.quad([-hx + 0.004, botRail, -hz + post], [-hx + 0.004, botRail, hz - post], [-hx + 0.004, H - rail, hz - post], [-hx + 0.004, H - rail, -hz + post], [-1, 0, 0], 0);
  } else {
    // corrugated side walls
    corrugatedWall(b, -hx + post, hx - post, botRail, H - rail, hz - 0.004, 1, 0);
    corrugatedWall(b, -hx + post, hx - post, botRail, H - rail, -hz + 0.004, -1, 0);
    frontWall(b, -hx + 0.004, -hz + post, hz - post, botRail, H - rail, 0);
  }
  // roof (slightly sunk) and its rails
  b.quad([-hx + post, H - 0.02, hz - 0.05], [hx - post, H - 0.02, hz - 0.05], [hx - post, H - 0.02, -hz + 0.05], [-hx + post, H - 0.02, -hz + 0.05], [0, 1, 0], 0);
  b.box(-hx, hx, H - rail, H, hz - 0.1, hz, 1, "ny");
  b.box(-hx, hx, H - rail, H, -hz, -hz + 0.1, 1, "ny");
  b.box(-hx, hx, 0, botRail, hz - 0.12, hz + 0.005, 1);
  b.box(-hx, hx, 0, botRail, -hz - 0.005, -hz + 0.12, 1);
  b.box(-hx, -hx + 0.12, 0, botRail, -hz, hz, 1);
  b.box(-hx, -hx + 0.12, H - rail, H, -hz, hz, 1, "ny");
  // corner posts
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x0 = sx < 0 ? -hx : hx - post, z0 = sz < 0 ? -hz : hz - post;
    b.box(x0, x0 + post, 0.118, H - 0.118, z0, z0 + post, 1);
    // castings
    for (const y of [0, H - 0.118]) {
      const cx = sx < 0 ? -hx - 0.003 : hx - 0.175, cz = sz < 0 ? -hz - 0.003 : hz - 0.16;
      b.box(cx, cx + 0.178, y, y + 0.118, cz, cz + 0.163, 4);
    }
  }
  // door end at +x: header, sill, two leaves with ribs, four locking bars
  b.box(hx - 0.1, hx, H - 0.26, H - rail, -hz + post, hz - post, 1, "nx");
  b.box(hx - 0.1, hx, botRail, 0.3, -hz + post, hz - post, 1, "nx");
  const leaf = (z0, z1) => {
    b.quad([hx - 0.02, 0.3, z1], [hx - 0.02, 0.3, z0], [hx - 0.02, H - 0.26, z0], [hx - 0.02, H - 0.26, z1], [1, 0, 0], 2);
    if (far) return;
    for (const y of [0.62, 1.29, 1.96]) b.box(hx - 0.02, hx + 0.012, y, y + 0.07, z0 + 0.02, z1 - 0.02, 2, "nx");
    b.box(hx - 0.02, hx + 0.005, 0.3, H - 0.26, z0, z0 + 0.03, 2, "nx");
  };
  leaf(-hz + post, -0.006);
  leaf(0.006, hz - post);
  if (far) return b.done();
  for (const z of [-0.86, -0.32, 0.32, 0.86]) {
    b.box(hx + 0.012, hx + 0.05, 0.22, H - 0.2, z - 0.02, z + 0.02, 3, "nx");
    // cam keepers top/bottom and handle
    b.box(hx + 0.005, hx + 0.07, 0.2, 0.3, z - 0.05, z + 0.05, 3, "nx");
    b.box(hx + 0.005, hx + 0.07, H - 0.3, H - 0.2, z - 0.05, z + 0.05, 3, "nx");
    b.box(hx + 0.05, hx + 0.1, 1.08, 1.13, z - 0.03, z + 0.22 * Math.sign(z), 3, "nx");
  }
  // hinges on the outer edges
  for (const z of [-hz + post + 0.02, hz - post - 0.02])
    for (const y of [0.45, 1.05, 1.65, 2.25]) b.box(hx - 0.01, hx + 0.04, y, y + 0.1, z - 0.04, z + 0.04, 3, "nx");
  return b.done();
}

/** Plain box for distant containers; the shader draws the corrugation. */
export function simpleContainer({ L, W, H }) {
  const b = builder();
  b.box(-L / 2, L / 2, 0, H, -W / 2, W / 2, 0, "ny");
  return b.done();
}

// ---------- decal atlas (logos and ISO codes) ----------
export const ATLAS = { w: 2048, h: 1280, logoRow: 120, codeW: 256, codeH: 76, codeCols: 8, codeRows: 4 };

export async function makeAtlas(lines, rand) {
  await document.fonts.load('800 100px "Archivo Variable"');
  await document.fonts.load('700 40px "Inter Variable"');
  const c = document.createElement("canvas");
  c.width = ATLAS.w;
  c.height = ATLAS.h;
  const g = c.getContext("2d");
  g.clearRect(0, 0, c.width, c.height);
  lines.forEach((line, i) => {
    const y = i * ATLAS.logoRow;
    g.save();
    g.fillStyle = line.ink;
    g.font = '800 104px "Archivo Variable"';
    g.textBaseline = "middle";
    g.textAlign = "center";
    // condensed-wide shipping lettering: stretch horizontally
    g.translate(ATLAS.w / 2, y + ATLAS.logoRow / 2 + 4);
    g.scale(1.9, 1);
    g.fillText(line.name, 0, 0);
    g.restore();
  });
  const codes = [];
  for (let i = 0; i < ATLAS.codeCols * ATLAS.codeRows; i++) {
    const line = lines[i % lines.length];
    const serial = 100000 + Math.floor(rand() * 899999);
    const code = containerCode(line.code, serial);
    codes.push({ line: i % lines.length, ...code });
    const cx = (i % ATLAS.codeCols) * ATLAS.codeW, cy = 720 + Math.floor(i / ATLAS.codeCols) * ATLAS.codeH;
    g.save();
    g.fillStyle = line.ink;
    g.font = '700 30px "Inter Variable"';
    g.textBaseline = "top";
    g.fillText(`${code.owner} ${code.serial}`, cx + 10, cy + 6);
    g.strokeStyle = line.ink;
    g.lineWidth = 2.5;
    const w = g.measureText(`${code.owner} ${code.serial} `).width;
    g.fillText(String(code.check), cx + 14 + w, cy + 6);
    g.strokeRect(cx + 10 + w, cy + 5, 26, 34);
    g.font = '700 24px "Inter Variable"';
    g.fillText(i % 3 === 0 ? "45G1" : i % 3 === 1 ? "42G1" : "45R1", cx + 10, cy + 44);
    g.restore();
  }
  // weight panels for the right-hand door: max gross, tare, net, cube
  for (let i = 0; i < 16; i++) {
    const line = lines[i % lines.length];
    const cx = (i % 8) * 256, cy = 1024 + Math.floor(i / 8) * 128;
    const tare = 3600 + Math.floor(rand() * 400);
    g.save();
    g.fillStyle = line.ink;
    g.font = '600 19px "Inter Variable"';
    g.textBaseline = "top";
    const rows = [
      ["MAX. GROSS", `${(32500).toLocaleString("en-US")} KG`],
      ["", `${(71650).toLocaleString("en-US")} LB`],
      ["TARE", `${tare.toLocaleString("en-US")} KG`],
      ["NET", `${(32500 - tare).toLocaleString("en-US")} KG`],
      ["CU.CAP.", "76.4 CU.M"],
    ];
    rows.forEach(([k, v], r) => {
      g.fillText(k, cx + 12, cy + 8 + r * 23);
      g.fillText(v, cx + 132, cy + 8 + r * 23);
    });
    g.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false; // rows are addressed from the top in the shader
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return { tex, codes };
}

// ---------- material ----------
export function containerMaterial({ atlas, env, uniforms, detailed, reefer = false, length = FT40.L }) {
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.6,
    metalness: 0.0,
    envMap: env,
    envMapIntensity: 1.0,
  });
  m.onBeforeCompile = (s) => {
    s.uniforms.tAtlas = { value: atlas };
    s.uniforms.uTime = uniforms.uTime;
    s.uniforms.uWet = uniforms.uWet;
    s.uniforms.uLen = { value: length };
    s.uniforms.uFoot = uniforms.uFoot;
    s.uniforms.uBias = uniforms.uBias;
    s.defines = { ...(s.defines || {}), TT_DETAILED: detailed ? 1 : 0, TT_REEFER: reefer ? 1 : 0 };
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float aPart; attribute vec4 aInfo;
varying vec3 vLoc; varying vec3 vNl; varying vec4 vInfo; varying float vPart;
varying vec3 vTx; varying vec3 vTy; varying vec3 vTz; varying vec3 vWp;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vLoc = position; vNl = normal; vInfo = aInfo; vPart = aPart;
mat3 ttIm = mat3(instanceMatrix);
vTx = normalize(normalMatrix * (ttIm * vec3(1.0, 0.0, 0.0)));
vTy = normalize(normalMatrix * (ttIm * vec3(0.0, 1.0, 0.0)));
vTz = normalize(normalMatrix * (ttIm * vec3(0.0, 0.0, 1.0)));
vWp = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D tAtlas; uniform float uTime; uniform float uWet; uniform float uLen; uniform float uFoot; uniform float uBias;
varying vec3 vLoc; varying vec3 vNl; varying vec4 vInfo; varying float vPart;
varying vec3 vTx; varying vec3 vTy; varying vec3 vTz; varying vec3 vWp;
${NOISE}
${CORRUGATION_GLSL}
float tt_rough; vec3 tt_nofs; float tt_ao;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  float seed = vInfo.x;
  vec3 n = vNl;
  bool side = abs(n.z) > 0.5;
  bool endF = abs(n.x) > 0.5;
  bool top = n.y > 0.5;
  // face coordinates in metres
  float u = side ? (n.z > 0.0 ? vLoc.x : -vLoc.x) : (endF ? (n.x > 0.0 ? -vLoc.z : vLoc.z) : vLoc.x);
  float v = top ? vLoc.z : vLoc.y;
  vec2 fp = vec2(u, v) + seed * 37.0;
  vec3 paint = diffuseColor.rgb;
  // fade and repaint patches
  float fade = tt_fbm3(fp * vec2(0.18, 0.5));
  paint *= mix(0.82, 1.12, fade);
  float patchN = tt_hash12(floor(fp * vec2(0.45, 0.9)));
  paint *= patchN > 0.94 ? mix(0.93, 1.05, tt_hash12(floor(fp * vec2(0.45, 0.9)) + 3.1)) : 1.0;
  // rust: streaks hanging from the top rail, corrosion along the bottom,
  // pitting on frames and castings
  float hTop = 2.6 - v;
  float streak = smoothstep(0.55, 0.85, tt_fbm(vec2(u * 2.4, v * 0.22) + seed * 9.0));
  streak *= smoothstep(2.4, 0.2, hTop) * 0.8 + 0.2;
  float bottom = smoothstep(0.55, 0.0, v) * smoothstep(0.35, 0.7, tt_fbm(fp * vec2(3.0, 6.0)));
  float pits = smoothstep(0.66, 0.8, tt_fbm(fp * 7.0));
  float rust = max(max(streak * 0.75, bottom), pits * (vPart < 0.5 ? 0.22 : 0.6)) * mix(0.35, 1.0, vInfo.z);
  if (vPart > 0.5 && vPart < 1.5) rust = max(rust, smoothstep(0.45, 0.75, tt_fbm(fp * 4.0)) * 0.9);
  if (vPart > 3.5) rust = max(rust, 0.7);
  vec3 rustCol = mix(vec3(0.075, 0.032, 0.016), vec3(0.32, 0.12, 0.04), tt_fbm3(fp * 9.0));
  // grime: rain-washed dirt runs down from ledges, darker near the ground
  float grime = smoothstep(0.35, 0.9, tt_fbm(vec2(u * 6.0, v * 0.6) + 4.0)) * 0.35 + smoothstep(1.2, 0.0, v) * 0.25;
  vec3 col = mix(paint, rustCol, clamp(rust, 0.0, 1.0));
  col *= 1.0 - grime * 0.55;
  // dirt and wear gather at every edge: rails, corner posts, castings, so
  // each box reads as its own box in a stack
  if (side) {
    float edgeD = min(min(v, 2.896 - v), uLen * 0.5 - abs(vLoc.x));
    col *= mix(0.5, 1.0, smoothstep(0.0, 0.22, edgeD));
  }
  if (vPart > 2.5 && vPart < 3.5) col = mix(vec3(0.05, 0.05, 0.05), rustCol, 0.5 + 0.5 * pits);
  // lettering: the line's name on the sides, the ISO code by the doors
  float ink = 0.0; vec3 inkCol = vec3(0.0);
  if (side && vPart < 0.5 && vInfo.y >= 0.0) {
    vec2 luv = vec2((u + 4.3) / 8.6, (v - 0.78) / 1.22);
    if (luv.x > 0.0 && luv.x < 1.0 && luv.y > 0.0 && luv.y < 1.0) {
      vec4 a = texture2D(tAtlas, vec2(luv.x, (vInfo.y * 120.0 + (1.0 - luv.y) * 120.0) / 1280.0), uBias);
      ink = a.a; inkCol = a.rgb;
    }
  }
  if (side && vPart < 0.5) {
    float cx = n.z > 0.0 ? uLen * 0.5 - 1.9 : -uLen * 0.5 + 0.45;
    vec2 cuv = vec2((u - cx) / 1.45, (v - 2.02) / 0.42);
    if (cuv.x > 0.0 && cuv.x < 1.0 && cuv.y > 0.0 && cuv.y < 1.0) {
      float ci = vInfo.w;
      vec2 cell = vec2(mod(ci, 8.0), floor(ci / 8.0));
      vec4 a = texture2D(tAtlas, vec2((cell.x + cuv.x) * 256.0 / 2048.0, (720.0 + (cell.y + 1.0 - cuv.y) * 76.0) / 1280.0), uBias);
      ink = max(ink, a.a); inkCol = mix(inkCol, a.rgb, a.a);
    }
  }
  if (endF && n.x > 0.0 && vPart > 1.5 && vPart < 2.5) {
    vec2 cuv = vec2((u - 0.1) / 1.0, (v - 2.12) / 0.3);
    if (cuv.x > 0.0 && cuv.x < 1.0 && cuv.y > 0.0 && cuv.y < 1.0) {
      float ci = vInfo.w;
      vec2 cell = vec2(mod(ci, 8.0), floor(ci / 8.0));
      vec4 a = texture2D(tAtlas, vec2((cell.x + cuv.x) * 256.0 / 2048.0, (720.0 + (cell.y + 1.0 - cuv.y) * 76.0) / 1280.0), uBias);
      ink = a.a; inkCol = a.rgb;
    }
    vec2 duv = vec2((u - 0.1) / 0.85, (v - 1.38) / 0.42);
    if (duv.x > 0.0 && duv.x < 1.0 && duv.y > 0.0 && duv.y < 1.0) {
      float di = mod(vInfo.w, 16.0);
      vec2 cell = vec2(mod(di, 8.0), floor(di / 8.0));
      vec4 a = texture2D(tAtlas, vec2((cell.x + duv.x) * 256.0 / 2048.0, (1024.0 + (cell.y + 1.0 - duv.y) * 128.0) / 1280.0), uBias);
      ink = max(ink, a.a); inkCol = mix(inkCol, a.rgb, a.a);
    }
    // the line's name small on the left door
    vec2 luv2 = vec2((u + 1.05) / 0.95, (v - 2.05) / 0.22);
    if (vInfo.y >= 0.0 && luv2.x > 0.0 && luv2.x < 1.0 && luv2.y > 0.0 && luv2.y < 1.0) {
      vec4 a = texture2D(tAtlas, vec2(0.28 + luv2.x * 0.44, (vInfo.y * 120.0 + 18.0 + (1.0 - luv2.y) * 84.0) / 1280.0), uBias);
      ink = max(ink, a.a); inkCol = mix(inkCol, a.rgb, a.a);
    }
  }
  float wear = smoothstep(0.45, 0.75, tt_fbm(fp * 5.0 + 2.0));
  ink *= 1.0 - wear * 0.7;
  ink *= 1.0 - rust * 0.8;
  col = mix(col, inkCol * mix(0.75, 0.95, fade), ink);
  diffuseColor.rgb = col;
  // wetness: wet paint, rivulets running down the walls
  float riv = 0.0;
  if (!top) {
    float lane = floor(u * 9.0);
    float speed = 0.6 + tt_hash12(vec2(lane, seed)) * 1.4;
    float run = tt_noise(vec2(lane * 3.1, v * 1.6 + uTime * speed));
    float thin = 1.0 - smoothstep(0.0, 0.22, abs(fract(u * 9.0) - 0.5) * 2.0 - 0.6);
    riv = smoothstep(0.62, 0.8, run) * thin * uWet;
  }
  tt_rough = mix(mix(0.62, 0.2, uWet), 0.1, riv);
  tt_rough = mix(tt_rough, 0.8, rust * 0.6);
  tt_rough = mix(tt_rough, 0.5, ink * 0.3);
  diffuseColor.rgb *= mix(1.0, 0.78, uWet * (1.0 - rust * 0.5));
  // shader corrugation for the plain distant boxes
  tt_nofs = vec3(0.0);
#if TT_REEFER == 1
  // reefer: flat white skin with fine shallow ribs and panel seams, a
  // machinery grille at one end and plain doors with four bars at the other
  if (side) {
    float q = vLoc.x / 0.1;
    float aa = clamp(1.0 - fwidth(q) * uFoot * 1.6, 0.0, 1.0);
    float rib = sin(q * 6.2832);
    tt_nofs += vTx * rib * 0.1 * aa * (n.z > 0.0 ? 1.0 : -1.0);
    float seam = 1.0 - smoothstep(0.0, 0.015, abs(fract(vLoc.x / 1.52 + 0.5) - 0.5) * 1.52);
    diffuseColor.rgb *= 1.0 - seam * 0.3;
    tt_rough *= 0.8;
  }
  if (endF && n.x < 0.0) {
    float gx = abs(vLoc.z), gy = vLoc.y;
    float inside = step(gx, 1.05) * step(0.32, gy) * step(gy, 2.4);
    float slat = smoothstep(0.3, 0.5, abs(fract(gy / 0.07) - 0.5) * 2.0);
    vec3 grille = mix(vec3(0.03), vec3(0.11, 0.115, 0.12), slat);
    // the control box and its little window, lower left
    float box = step(abs(vLoc.z + 0.55), 0.32) * step(abs(gy - 1.0), 0.26);
    grille = mix(grille, vec3(0.16, 0.17, 0.17), box);
    diffuseColor.rgb = mix(diffuseColor.rgb, grille, inside);
    tt_nofs += vTy * (slat - 0.5) * 0.5 * inside * (1.0 - box);
    tt_rough = mix(tt_rough, 0.55, inside);
  }
  if (endF && n.x > 0.0) {
    float bars = 0.0;
    for (int k = 0; k < 4; k++) {
      float bx = -0.92 + float(k) * 0.61 + (k > 1 ? 0.0 : 0.0);
      bars = max(bars, 1.0 - smoothstep(0.018, 0.03, abs(vLoc.z - bx)));
    }
    float mid = 1.0 - smoothstep(0.004, 0.012, abs(vLoc.z));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.18, 0.18, 0.17), max(bars * 0.85, mid));
    tt_nofs += vTz * (bars > 0.1 ? 0.25 : 0.0);
  }
#elif TT_DETAILED == 0
  if (vPart < 0.5 && (side || (endF && n.x < 0.0))) {
    // The modelled wall's corrugation, on a flat panel: same place, same
    // profile, and seen the way the real one is. Looking along a wall you
    // see the slopes that face you and little of the rest, which is most of
    // how a corrugated wall is lit at night; a bump that ignored that would
    // make a box change brightness the moment it traded its real corrugation
    // for this one. tt_corr averages what is visible across the pixel, so
    // the ribs fade into their true mean far away instead of shimmering.
    vec3 ttT = side ? vTx : vTz;
    vec3 ttN = side ? vTz * (n.z > 0.0 ? 1.0 : -1.0) : -vTx;
    vec3 ttV = normalize(vViewPosition);
    float drift = -dot(ttV, ttT) / max(dot(ttV, ttN), 0.04);
    float x0 = side ? vLoc.x + uLen * 0.5 - 0.16 : vLoc.z + 1.059;
    vec2 seen = tt_corr(x0, max(fwidth(x0) * uFoot * 1.25, 0.004), drift);
    tt_nofs += ttT * (seen.x / max(seen.y, 0.05));
  }
  if (endF && n.x > 0.0 && vPart > 1.5 && vPart < 2.5) {
    // far doors: the four locking bars and the three ribs of each leaf
    float bars = 0.0;
    for (int k = 0; k < 4; k++) {
      float bz = k == 0 ? -0.86 : (k == 1 ? -0.32 : (k == 2 ? 0.32 : 0.86));
      bars = max(bars, 1.0 - smoothstep(0.02, 0.035, abs(vLoc.z - bz)));
    }
    float ribs = 0.0;
    for (int k = 0; k < 3; k++) ribs = max(ribs, 1.0 - smoothstep(0.03, 0.045, abs(vLoc.y - (0.655 + float(k) * 0.67))));
    diffuseColor.rgb *= 1.0 - ribs * 0.18;
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05), rustCol, 0.5 + 0.5 * pits), bars * 0.9);
  }
#endif
  // door leaves are corrugated too, with vertical ribs
  if (vPart > 1.5 && vPart < 2.5 && endF) {
    float ph = fract(u / 0.24);
    float s2 = (ph > 0.2 && ph < 0.45) ? -1.0 : ((ph > 0.7 && ph < 0.95) ? 1.0 : 0.0);
    tt_nofs += vTz * s2 * 0.35;
  }
  // dents
  tt_nofs += (vTx * (tt_noise(fp * 1.3) - 0.5) + vTy * (tt_noise(fp * 1.3 + 9.0) - 0.5)) * 0.12;
  tt_nofs += (vTx * (tt_noise(vec2(u * 30.0, v * 1.0)) - 0.5)) * riv * 0.6;
  tt_ao = side ? mix(0.75, 1.0, smoothstep(0.0, 0.6, v)) : 1.0;
}`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = tt_rough;")
      .replace(
        "#include <normal_fragment_maps>",
        "#include <normal_fragment_maps>\n normal = normalize(normal + tt_nofs);",
      )
      .replace(
        "#include <aomap_fragment>",
        "#include <aomap_fragment>\n reflectedLight.indirectDiffuse *= tt_ao; reflectedLight.indirectSpecular *= tt_ao;",
      );
  };
  { const ob = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { ob(s, r); withHeightShadow(s, uniforms); withHeadset(s, uniforms); }; }
  m.customProgramCacheKey = () => `tt-box-${detailed ? "d" : "s"}${reefer ? "r" : ""}`;
  return m;
}

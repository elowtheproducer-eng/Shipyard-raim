/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// Typhoon night at a container terminal, seen through a chest-mounted action
// cam. Wires the yard, the lights, the rain, the camera body and the walker
// together and runs them on the shared SkillBay stage clock. The headset
// (SkillBay's VR, with an Xbox pad) is at the end of this file.
import * as THREE from "three";
import { createStage, captureMode, reducedMotion, seeded, hashSeed, fontsReady } from "../_shared/stage.js";
import { addVrEntry } from "../_shared/xr.js";
import { BRIEF } from "./config.js";
import { makeAtlas } from "./boxes.js";
import { buildYard } from "./yard.js";
import { createMirror, buildGround, makeLabels } from "./ground.js";
import { buildMasts, buildCrane, buildQuay, buildSea, MASTS } from "./structures.js";
import { lightList, buildLights, lightUniforms, buildGlare } from "./lights.js";
import { bakeAirLight } from "./airlight.js";
import { buildSky, bakeEnvironment, createLightning } from "./sky.js";
import { buildRain, buildSplashes, buildStreams } from "./rain.js";
import { buildProps } from "./props.js";
import { createSound } from "./sound.js";
import { createPost } from "./post.js";
import { createPlayer, SHOTS, walkThroughs } from "./player.js";
import { detectQuality, drawsInSoftware, drawsOnCpu, renderScale, pixelBudget, linksFasterTwice } from "./quality.js";
import { buildHeightmap, bakeShadowMaps, SM } from "./hmshadow.js";
import { shadowCeiling, FT40, lensFill } from "./engine.js";

const params = new URLSearchParams(location.search);
const DEBUG = params.get("dbg"); // lookdev only: "raw" skips the camera body
const shotParam = params.has("shot") ? Math.max(1, Math.min(SHOTS.length, Number(params.get("shot")) || 1)) - 1 : null;
const canvas = document.getElementById("scene");
const ui = document.getElementById("ui");
const loader = document.getElementById("loader");

function fail() {
  loader.hidden = true;
  document.getElementById("fallback").hidden = false;
}

let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false, // the scene target multisamples instead
    alpha: false,
    stencil: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: captureMode,
  });
} catch {
  fail();
  throw new Error("WebGL unavailable");
}
const gl = renderer.getContext();
// lookdev only: ?cold=<anything> makes every shader's text new to the
// browser, so nothing comes out of its shader cache: how a first visit runs
if (params.has("cold")) {
  const source = gl.shaderSource.bind(gl);
  gl.shaderSource = (shader, text) => source(shader, `${text}\n// ${params.get("cold").replace(/[^\w.-]/g, "")}`);
}
const software = drawsInSoftware(gl);
const onCpu = drawsOnCpu(gl); // true in a capture as well, which is otherwise drawn as on a graphics card
const quality = detectQuality(gl);
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.NoToneMapping;
// three.js's custom tone mapping, made the camera body's (post.js, the final
// pass), for the headset only (at the end of this file): the metered gain and
// the lift ahead of the curve come in as toneMappingExposure; then Hable's
// filmic curve to the body's white, the drift of the shadows, the saturation
// and the black level, and the page's dither against banding in the dark.
// FvAddTone is the same curve for light added over what is already there
// (glsl.js VR_ADD): its gain without the black level or the drift, which came
// off what lies under it. (Set before anything is compiled: only a program
// compiled with tone mapping reads either, and on this page those are a
// headset's.)
const BODY = { white: 5.5, lift: 1.6, shadows: [0.9, 1.03, 1.05], saturation: 1.1, black: 0.011 };
{
  const f = (v) => Number(v).toFixed(4);
  const HOOK = "vec3 CustomToneMapping( vec3 color ) { return color; }";
  const HABLE = /* glsl */ `
vec3 FvHable( vec3 color ) {
  vec3 x = max(color * toneMappingExposure, 0.0);
  const float A = 0.15, B = 0.5, C = 0.1, D = 0.2, E = 0.02, F = 0.3, W = ${f(BODY.white)};
  vec3 y = (x * (A * x + C * B) + D * E) / (x * (A * x + B) + D * F) - E / F;
  float wy = (W * (A * W + C * B) + D * E) / (W * (A * W + B) + D * F) - E / F;
  return y / wy;
}
vec3 FvAddTone( vec3 color ) {
  vec3 tm = FvHable(color);
  float l = dot(tm, vec3(0.2126, 0.7152, 0.0722));
  return max(mix(vec3(l), tm, ${f(BODY.saturation)}), 0.0) / (1.0 - ${f(BODY.black)});
}
vec3 CustomToneMapping( vec3 color ) {
  vec3 tm = FvHable(color);
  float l = dot(tm, vec3(0.2126, 0.7152, 0.0722));
  tm = mix(tm, tm * vec3(${BODY.shadows.map(f).join(", ")}), 1.0 - smoothstep(0.0, 0.35, l));
  tm = mix(vec3(l), tm, ${f(BODY.saturation)});
  tm = max(tm - ${f(BODY.black)}, 0.0) / (1.0 - ${f(BODY.black)});
  return clamp(tm + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0, 0.0, 1.0);
}`;
  const PARS = THREE.ShaderChunk.tonemapping_pars_fragment;
  if (PARS.includes(HOOK)) THREE.ShaderChunk.tonemapping_pars_fragment = PARS.replace(HOOK, HABLE);
  else if (!PARS.includes("vec3 FvAddTone(")) console.warn("three.js changed its custom tone mapping: the headset's colours are off (main.js)");
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;

const rand = seeded(hashSeed(BRIEF.port + BRIEF.storm));
// in a headset (the end of this file), the light in the air in front of an
// eye; on the page nothing is in front: everything shows through
const NO_AIR = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
NO_AIR.needsUpdate = true;
const storm = Math.max(0, Math.min(1, BRIEF.storm_strength));
const windDir = new THREE.Vector2(0.34, 0.94).normalize(); // off the sea, inland
const windSpeed = 12 + storm * 18; // m/s at chest height in the gusts
const uniforms = {
  uTime: { value: 0 },
  uWet: { value: 0.75 + storm * 0.25 },
  uRain: { value: 0.4 + storm * 0.6 },
  uWind: { value: windDir.clone().multiplyScalar(0.6 + storm) },
  uWindV: { value: new THREE.Vector3(windDir.x, 0, windDir.y).multiplyScalar(windSpeed * 0.75) },
  uFlash: { value: 0 },
  uFlashDir: { value: new THREE.Vector3(0, 0.5, -1).normalize() },
  uRes: { value: new THREE.Vector2(1, 1) },
  uMirrorRes: { value: new THREE.Vector2(1, 1) },
  // the stacks' height map and the baked shadow maps of every flood
  tHM: { value: null },
  tCeil0: { value: null },
  tCeil1: { value: null },
  tCeil2: { value: null },
  tGnd0: { value: null },
  tGnd1: { value: null },
  tGnd2: { value: null },
  // the mast cookie and, per three.js light slot, the flood it carries
  tMastCookie: { value: null },
  uMastTan: { value: 1 },
  uTtChan: { value: new Int32Array(SM.lights) },
  // the camera's side (post.js fills these in): the picture's size, the
  // lens, where this frame's scene was shifted to, and the scene's depth and
  // fog for the rain, which is drawn on the picture itself
  uOut: { value: new THREE.Vector2(1, 1) },
  uLensK: { value: 0 },
  uLensA: { value: 16 / 9 },
  uJit: { value: new THREE.Vector2() },
  uFogJit: { value: new THREE.Vector2() },
  tSceneDepth: { value: null },
  tFog: { value: null },
  // where the camera was a frame ago (its view and projection in one)
  uPrevVP: { value: new THREE.Matrix4() },
  // lit glass (structures.js): the size in pixels of what is being drawn; the
  // least width a part is stretched to there and how much of its light is
  // drawn (both for the ground's mirror); whether small parts are left to
  // their patches on the picture, and the sizes (the part's short side, in
  // scene pixels) between which a patch gives way to the part's own pixels
  uTarget: { value: new THREE.Vector2(1, 1) },
  uLitMin: { value: 0 },
  uLitGain: { value: 1 },
  uLitPatches: { value: 0 },
  uLitSplit: { value: new THREE.Vector2(4, 9) },
  // the glow's first level: its size, and for the soft spots their strength,
  // their least radius there and how fast the rain dims them with distance
  uGlowRes: { value: new THREE.Vector2(8, 8) },
  uGlow: { value: new THREE.Vector3(params.has("glow") ? Number(params.get("glow")) : 1, Number(params.get("glowmin")) || 1.75, 0.0052) },
  // a small lamp's patch on the picture: how far the lens spreads a point of
  // light (picture pixels, set with the picture's size by post.js), its
  // strength, the light too faint to be worth a pixel, and whether a lamp
  // plainly behind something large is dropped at once (lookdev: ?lithide=0)
  uCore: { value: new THREE.Vector4(0.5, params.has("corek") ? Number(params.get("corek")) : 1, 0.004, params.get("lithide") === "0" ? 0 : 1) },
  // how much of each lit part shows: a table, sixteen pixels a part, and
  // which of the sixteen this draw fills (post.js keeps both)
  tLitShows: { value: null },
  uLitShowsRes: { value: new THREE.Vector2(64, 16) },
  uLitSlot: { value: new THREE.Vector2(0, 1) },
  uLitMove: { value: 0 },
  // how much of a scene pixel one sample of a pattern stands for (1 is all
  // of it), and the same as mip levels: under the build-up, patterns are
  // worked out finer than a scene pixel and the frames average them
  uFoot: { value: 1 },
  uBias: { value: 0 },
  // a headset's (the end of this file, glsl.js "in a headset"; on the page
  // these stay as set here and no program the page draws its picture with
  // reads them): the light in the air in front of the eye being drawn,
  // whether a drop keeps its own depth, how much of the dome's blur drops
  // passing close get, and whether the surfaces shade as cheaply as they can
  tFvAir: { value: NO_AIR },
  uFvEye: { value: 0 },
  uFvNear: { value: 1 },
  uFvLite: { value: 0 },
};
// how much of a lamp's own glass the wet ground mirrors (1 is all of its
// light; a little under it keeps the streak's core from clipping white)
const LIT_MIRROR = params.has("litmirror") ? Number(params.get("litmirror")) : 0.8;
// the least width lit glass is drawn at in the mirror, which is drawn once
// and never built up
const LIT_MIN_MIRROR = 2;
// (lookdev: ?foot= holds the pattern footprint; 1 is a whole scene pixel)
const heldFoot = params.has("foot") ? Math.max(0.2, Math.min(1, Number(params.get("foot")) || 1)) : null;

const scene = new THREE.Scene();
const drops = new THREE.Scene(); // rain, splashes and roof streams: drawn after the lens, on the picture
// for every small lit part: a soft spot, drawn into the glow; a patch of light, drawn on the picture; and a point that watches how much of it shows
const glow = (scene.userData.glow = { spots: new THREE.Scene(), cores: new THREE.Scene(), watch: new THREE.Scene(), parts: 0 });
const camera = new THREE.PerspectiveCamera(104, 16 / 9, 0.06, 1500); // wide action-cam lens, before distortion

// The renderer and the checks drive the page from outside: a tool opens it,
// waits for it to load, then looks for window.__SKILLBAY__, often with a time
// limit of a few seconds. They run where the browser draws on the CPU, and
// there that look cannot get in once the yard's bakes and the first frame are
// under way: it waits behind every pixel of them, a quarter of a minute or
// more. So on such a browser the page finishes loading and leaves half a
// second for the first look before any of that work starts. (A page drawn on
// a graphics card starts at once.)
const firstLook = () =>
  new Promise((resolve) => {
    const go = () => setTimeout(resolve, 500);
    if (document.readyState === "complete") go();
    else addEventListener("load", go, { once: true });
    setTimeout(resolve, 5000);
  });

async function build() {
  setStep("Painting the boxes");
  if (onCpu) await firstLook();
  await fontsReady();
  const { tex: atlas, codes } = await makeAtlas(BRIEF.lines, rand);
  setStep("Raising the masts");
  const env = bakeEnvironment(renderer, uniforms);
  scene.background = null;
  const crane = buildCrane({ scene, env, uniforms });
  buildMasts({ scene, env, uniforms });
  buildQuay({ scene, env, uniforms });
  buildSea({ scene, env, uniforms });
  buildSky({ scene, uniforms });
  // lookdev only: ?lod=0 draws every outer box flat-walled, ?lod=999 none
  const yard = buildYard({ scene, atlas, codes, env, uniforms, lines: BRIEF.lines, rand, lodNear: params.has("lod") ? Number(params.get("lod")) : undefined });
  uniforms.tHM.value = buildHeightmap(yard.stacks);
  const props = buildProps({ scene, env, uniforms, rand });
  const mirror = createMirror(renderer, quality === "low" ? 0.33 : 0.5);
  const ground = buildGround({ scene, env, mirror, uniforms, labels: makeLabels(), renderer, quality });
  const list = lightList(crane.girderY);
  setStep("Casting the shadows");
  const shadowMaps = bakeShadowMaps({ renderer, stacks: yard.stacks, list, tHM: uniforms.tHM.value });
  shadowMaps.ceil.forEach((t, i) => (uniforms["tCeil" + i].value = t));
  shadowMaps.ground.forEach((t, i) => (uniforms["tGnd" + i].value = t));
  const lights = buildLights({ scene, list, quality, channels: uniforms.uTtChan.value });
  const lightU = lightUniforms(list);
  uniforms.tMastCookie.value = lightU.tMastCookie.value;
  uniforms.uMastTan.value = lightU.uMastTan.value;
  const air = bakeAirLight({ renderer, lightU, uniforms, quality });
  buildGlare({ scene, lightU, count: lightU.uLCount.value, tFvAir: uniforms.tFvAir });
  setStep("Turning on the rain");
  const rain = buildRain({ scene: drops, uniforms, lightU, rand, quality });
  if (params.has("rg")) rain.setGain(Number(params.get("rg")));
  const splash = buildSplashes({ scene: drops, uniforms, lightU, rand, quality });
  if (params.has("sg")) splash.mesh.material.uniforms.uGain.value = Number(params.get("sg"));
  const streams = buildStreams({ scene: drops, uniforms, lightU, stacks: yard.stacks, rand });
  const post = createPost({ renderer, quality, uniforms, lightU, air, glow });
  const colliders = [...yard.colliders, ...crane.colliders, ...props.colliders, ...MASTS.map((m) => ({ x0: m.x - 0.9, x1: m.x + 0.9, z0: m.z - 0.9, z1: m.z + 0.9 }))];
  const player = createPlayer({ camera, canvas, colliders, storm, calm: reducedMotion && !captureMode, onEngage: padEngaged });
  if (shotParam !== null) player.setShot(shotParam);
  // lookdev only: ?shot=1&cam=x,y,z,lx,ly,lz frames any spot
  if (shotParam !== null && params.has("cam")) {
    const c = params.get("cam").split(",").map(Number);
    if (c.length === 6 && c.every(Number.isFinite)) player.setShot({ pos: c.slice(0, 3), look: c.slice(3), roll: 0 });
  }
  const lightning = createLightning({ rand, every: BRIEF.lightning_every, duration: 600 });
  const sound = createSound({ storm, rand: seeded(hashSeed(BRIEF.storm + " sound")) });
  return { yard, codes, mirror, ground, list, shadowMaps, lights, rain, splash, streams, post, player, lightning, sound, colliders };
}

// Build every shader program twice (see linksFasterTwice in quality.js):
// draw a frame so each is linked and used, let them all go, and draw again,
// when the browser hands back the copies it stored a moment ago. About a
// quarter of a second on the laptop it was measured on, once, behind the
// loader. For the first frame nothing is culled, so a program is never
// first built (the slow way, and with a hitch) halfway through the walk.
function relinkShaders() {
  const materials = new Set(world.post.materials);
  const culled = [];
  for (const s of [scene, drops, glow.spots, glow.cores, glow.watch]) {
    s.traverse((o) => {
      for (const m of [].concat(o.material ?? [])) materials.add(m);
      if (o.frustumCulled) {
        o.frustumCulled = false;
        culled.push(o);
      }
    });
  }
  render(stage.time, 0);
  for (const m of materials) m.dispose(); // frees the programs; textures stay
  render(stage.time, 0);
  for (const o of culled) o.frustumCulled = true;
}

function setStep(text) {
  const el = document.getElementById("loader-step");
  if (el) el.textContent = text;
}

let world;
let vr = null; // the headset (the end of this file), once the page has its toolbar
let frame = 0;
const shotCam = new THREE.PerspectiveCamera();
const fwd = new THREE.Vector3();
const skew = new THREE.Vector2();
let lastYaw = 0, lastPitch = 0;
let size = { w: 0, h: 0, sw: 0, sh: 0 };
// How many pixels to draw. There are two sizes: the picture (the canvas,
// where the camera pass and the frame-to-frame build-up run) and the scene
// behind the lens, which is most of the cost. A budget caps the picture
// first: a 4K or ultrawide window would otherwise cost four times a
// laptop's. Then dynamic resolution, on the scene only, holds sixty frames a
// second: it starts a step below the picture's size, steps up after a calm
// spell, and after a spell of late frames draws fewer pixels, by as much as
// the lateness calls for (the cost follows the pixel count, the square of
// the scale). The picture keeps its size while the scene is no smaller than
// SCENE_SHARE of it, and the build-up fills in what a smaller scene leaves
// out; lower than that, the picture shrinks along. If going all the way
// down bought nothing, pixels are not what is slow (a hidden tab, a busy
// CPU, a 50 Hz screen), so it goes back up and stops trying. Captures and
// lookdev frames always draw the scene at the picture's size.
const fixedSize = captureMode || shotParam !== null;
const budget = params.has("mp") ? Number(params.get("mp")) * 1e6 : pixelBudget(quality);
const FLOOR = 0.5, STEP = 0.85, LATE = 1 / 52, CALM = 1 / 57.5, TARGET = 1 / 60;
// The scene is never under this share of the picture's size. The build-up has
// sixteen places to put a frame, and at the picture's centre the lens already
// shows each scene pixel twice as large: below about a third of the picture's
// sharpness there, a walk outruns it and the frames show as a grid of dots.
// When the scene has to go lower than this, the picture shrinks with it.
const SCENE_SHARE = 0.7;
// (lookdev: ?scale= holds the scene at that share of the picture's size)
const heldScale = params.has("scale") ? Math.max(0.25, Math.min(2, Number(params.get("scale")) || 1)) : null;
const gov = { scale: heldScale ?? (fixedSize ? 1 : STEP), n: 0, sum: 0, skip: 1, calm: 0, wait: 3, sinceUp: 99, downs: 0, firstMean: 0, firstScale: 1, stuck: false };
function govern(dt) {
  if (fixedSize || heldScale !== null || !(dt > 0) || dt >= 0.25) return;
  gov.n++;
  gov.sum += dt;
  if (gov.n < 40 && gov.sum < 1.2) return;
  const mean = gov.sum / gov.n;
  gov.n = gov.sum = 0;
  if (gov.skip > 0) {
    gov.skip--; // the targets were just rebuilt: let a window pass
    return;
  }
  gov.sinceUp++;
  if (mean > LATE) {
    gov.calm = 0;
    if (gov.stuck) return;
    if (gov.downs === 0) {
      gov.firstMean = mean;
      gov.firstScale = gov.scale;
    } else if (gov.scale <= FLOOR && mean > gov.firstMean * 0.9) {
      gov.stuck = true;
      gov.downs = 0;
      gov.scale = gov.firstScale;
      gov.skip = 1;
      return;
    }
    if (gov.scale > FLOOR) {
      // late again right after stepping up: wait longer before the next try
      if (gov.sinceUp <= 2) gov.wait = Math.min(gov.wait * 2, 96);
      gov.scale = Math.max(FLOOR, gov.scale * Math.min(STEP, Math.max(0.6, Math.sqrt(TARGET / mean))));
      gov.downs++;
      gov.skip = 1;
    }
  } else {
    gov.downs = 0;
    if (mean < CALM && ++gov.calm >= gov.wait && gov.scale < 1) {
      gov.scale = Math.min(1, gov.scale / STEP);
      gov.calm = 0;
      gov.sinceUp = 0;
      gov.skip = 1;
    }
  }
}
function resize() {
  const dpr = captureMode ? 1 : Math.min(devicePixelRatio || 1, quality === "low" ? 1.25 : 1.5);
  const rect = canvas.getBoundingClientRect();
  const full = rect.width * dpr * rect.height * dpr;
  const cap = captureMode || !(full > budget) ? 1 : Math.sqrt(budget / full);
  const scale = renderScale(quality, software) * cap;
  const pic = scale * Math.min(1, gov.scale / SCENE_SHARE), sc = scale * gov.scale;
  const w = Math.max(16, Math.round(rect.width * dpr * pic));
  const h = Math.max(16, Math.round(rect.height * dpr * pic));
  const sw = Math.max(16, Math.round(rect.width * dpr * sc)), sh = Math.max(16, Math.round(rect.height * dpr * sc));
  if (w === size.w && h === size.h && sw === size.sw && sh === size.sh) return;
  if (w !== size.w || h !== size.h) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    uniforms.uOut.value.set(w, h);
  }
  size = { w, h, sw, sh };
  uniforms.uRes.value.set(sw, sh);
  world.mirror.setSize(sw, sh);
  world.post.setSize(w, h, sw, sh);
}

// What the graphics card was asked for, for the checks: every shader must
// link and stay within sixteen texture units, the least WebGL 2 promises and
// all that Apple and most phone GPUs give.
let glSeen = null;
function glReport() {
  if (glSeen && glSeen.programs === renderer.info.programs.length) return glSeen;
  const SAMPLERS = new Set([gl.SAMPLER_2D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_3D, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_CUBE_SHADOW, gl.SAMPLER_2D_ARRAY_SHADOW]);
  let failed = 0, most = 0;
  for (const p of renderer.info.programs) {
    if (!gl.getProgramParameter(p.program, gl.LINK_STATUS)) {
      failed++;
      continue;
    }
    let n = 0;
    for (let i = gl.getProgramParameter(p.program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const u = gl.getActiveUniform(p.program, i);
      if (u && SAMPLERS.has(u.type)) n += u.size;
    }
    most = Math.max(most, n);
  }
  return (glSeen = { units: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS), programs: renderer.info.programs.length, failed, samplers: most });
}
// The baked ceiling map against the same rule worked out in plain maths, at
// a spread of spots on open ground: the worst difference in metres.
let mapError = null;
function shadowMapError(w) {
  if (mapError !== null) return mapError;
  const boxes = w.yard.stacks.filter((s) => s.tiers && s.height > 0).map((s) => ({ x0: s.x - FT40.L / 2, x1: s.x + FT40.L / 2, z0: s.z - FT40.W / 2, z1: s.z + FT40.W / 2, h: s.height }));
  const [nx, nz] = w.shadowMaps.size;
  const px = new Uint8Array(4);
  let worst = 0, read = 0;
  for (let k = 0; k < 400 && read < 60; k++) {
    // a fixed scatter over the map, half a cell off the grid lines
    const ix = Math.floor(((k * 0.6180339887) % 1) * nx), iz = Math.floor(((k * 0.7548776662) % 1) * nz);
    const x = SM.x0 + (ix + 0.5) * SM.cell, z = SM.z0 + (iz + 0.5) * SM.cell;
    // open ground only, a metre clear of any box: the map is exact there
    if (boxes.some((b) => x > b.x0 - 1 && x < b.x1 + 1 && z > b.z0 - 1 && z < b.z1 + 1)) continue;
    const i = read++ % w.list.length;
    renderer.readRenderTargetPixels(w.shadowMaps.targets.ceil[i >> 2], ix, iz, 1, 1, px);
    const lamp = w.list[i].pos;
    worst = Math.max(worst, Math.abs((px[i % 4] / 255) * SM.maxH - Math.min(SM.maxH, shadowCeiling(boxes, lamp, x, z))));
  }
  return (mapError = worst);
}

const DURATION = 24;
const stage = createStage({ duration: DURATION, loop: true, still: 9, onFrame: (t, dt) => render(t, dt) });

// draws: how many times a captured frame draws the scene (all of them, unless
// the caller only needs something on the canvas)
function render(t, dt, draws) {
  // (in a headset the runtime draws each eye itself: the end of this file)
  if (!world || vr?.presenting) return;
  govern(dt);
  resize();
  // each lookdev frame is taken at its own moment so the lens water and the
  // gusts differ between them, as they would in real footage
  const time = shotParam !== null ? 6.0 + shotParam * 7.3 : t;
  const T = captureMode || shotParam !== null ? time : performance.now() / 1000;
  uniforms.uTime.value = T;
  world.player.update(dt, time, DURATION);
  camera.updateMatrixWorld();
  if (world.lights.update(camera.position)) renderer.shadowMap.needsUpdate = true;
  world.yard.update(camera.position, { steady: fixedSize });
  // no flashes for people who asked for reduced motion
  const fl = world.lightning.at(T);
  if (reducedMotion && !captureMode) fl.v = 0;
  uniforms.uFlash.value = fl.v * storm;
  uniforms.uFlashDir.value.copy(fl.dir);
  world.lights.flash.intensity = fl.v * 1.4 * storm;
  world.rain.update(camera.position);
  world.splash.update(camera.position);
  if (world.sound.started) {
    const p = camera.position;
    // open ground (apron, quay) gets the full wind; the stacks shelter you
    const openness = p.z < -32 ? 1 : Math.abs(p.x) < 6 ? 0.7 : 0.35;
    world.sound.update(T, { gust: world.player.gust, speed: world.player.speed, stepPhase: world.player.stepPhase, strikes: world.lightning.strikes, openness });
  }
  // the ground's mirror first, unshifted: what the ground shows of it is
  // blurred far beyond a pixel, so a shift would only add noise
  uniforms.uTarget.value.set(world.mirror.rt.width, world.mirror.rt.height);
  uniforms.uLitGain.value = LIT_MIRROR;
  uniforms.uLitMin.value = LIT_MIN_MIRROR;
  uniforms.uLitPatches.value = 0;
  uniforms.uFoot.value = 1;
  uniforms.uBias.value = 0;
  world.mirror.render(scene, camera, [world.ground]);
  uniforms.uTarget.value.set(size.sw, size.sh);
  uniforms.uLitGain.value = 1;
  uniforms.uLitMin.value = 0;
  // (the raw view has no picture to put the patches on)
  uniforms.uLitPatches.value = DEBUG === "raw" ? 0 : 1;
  // the picture's centre shows each scene pixel lensFill times larger, and
  // the build-up fills that in from frames drawn a part of a pixel apart:
  // patterns are computed that much finer, so the frames have something
  // finer than a scene pixel to add up
  const foot = heldFoot ?? (world.post.builds ? Math.max(0.4, Math.min(1, size.sh / (size.h * lensFill(camera.aspect)))) : 1);
  uniforms.uFoot.value = foot;
  uniforms.uBias.value = Math.log2(foot);
  if (DEBUG === "raw") {
    renderer.setRenderTarget(null);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = Number(params.get("exp") || 0.5);
    renderer.render(scene, camera);
    return;
  }
  // camera motion for blur and rolling shutter. A lookdev frame has no
  // previous frame, so it borrows the motion of a walking chest mount.
  let prevVP = null;
  if (shotParam !== null) {
    shotCam.copy(camera);
    // a chest camera never holds still: about 25 degrees a second of sway
    shotCam.rotateY(0.009);
    shotCam.rotateX(-0.006);
    shotCam.position.y -= 0.012;
    shotCam.updateMatrixWorld();
    prevVP = new THREE.Matrix4().multiplyMatrices(shotCam.projectionMatrix, shotCam.matrixWorldInverse);
  }
  fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
  const yawNow = Math.atan2(fwd.x, fwd.z), pitchNow = Math.asin(Math.max(-1, Math.min(1, fwd.y)));
  let dYaw = shotParam !== null ? 0.009 : yawNow - lastYaw, dPitch = shotParam !== null ? 0.006 : pitchNow - lastPitch;
  if (dYaw > Math.PI) dYaw -= Math.PI * 2;
  if (dYaw < -Math.PI) dYaw += Math.PI * 2;
  lastYaw = yawNow;
  lastPitch = pitchNow;
  const hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
  const per = dt > 0 ? (1 / 30) / dt : 1; // per-frame motion at 30 fps readout
  skew.set(Math.max(-0.03, Math.min(0.03, -dYaw * per * 0.8 / hfov)), Math.max(-0.03, Math.min(0.03, dPitch * per * 0.8 / THREE.MathUtils.degToRad(camera.fov))));
  world.post.render(scene, drops, camera, Math.max(dt, 1 / 60), frame++, frame === 1, prevVP, skew, draws);
}

build()
  .then((w) => {
    world = w;
    if (DEBUG) window.__tt = { world, camera, scene, drops, renderer, uniforms };
    // what the automated checks read: the walker, the yard and the camera body
    window.__SKILLBAY__.study = () => ({
      quality,
      software,
      engaged: w.player.engaged,
      position: [w.player.position.x, w.player.position.z],
      yaw: w.player.yaw,
      eye: camera.position.y,
      clearHere: w.player.clear(w.player.position.x, w.player.position.z),
      // the walk the page plays by itself never comes closer to a solid than this (metres)
      pathClearance: w.player.pathClearance(),
      stacks: w.yard.stacks.length,
      aStack: (({ x, z }) => [x, z])(w.yard.stacks.find((s) => s.tiers > 0)),
      // a stack on the lane side of block A, east of the aisle, away from the mast
      laneStack: (({ x, z }) => [x, z])(w.yard.stacks.find((s) => s.block === 0 && s.row === 5 && s.side > 0 && s.bay > 0 && s.tiers > 0)),
      boxes: w.yard.count,
      lod: w.yard.lod(),
      codes: w.codes.map((c) => `${c.owner}${c.serial}${c.check}`),
      lights: w.lights.lights.length,
      shadowPool: w.lights.shadowCount,
      flash: uniforms.uFlash.value,
      sound: { started: w.sound.started, muted: w.sound.muted },
      size: [size.w, size.h],
      // the scene behind the lens, and how many times a frame draws it
      sceneSize: [size.sw, size.sh],
      sub: w.post.sub,
      scale: gov.scale,
      frame,
      gl: glReport(),
      shadowMapError: shadowMapError(w),
      act(a) {
        if (a?.place) w.player.place(a.place[0], a.place[1]);
        if (a?.face !== undefined) w.player.face(a.face);
        if (a?.engage) w.player.engage();
        if (a?.clear) return w.player.clear(a.clear[0], a.clear[1]);
        // every solid as { cx, cz, hx, hz, ry }: the headset's check walks into one
        if (a?.solids) return w.colliders.map((b) => ({ cx: b.cx ?? (b.x0 + b.x1) / 2, cz: b.cz ?? (b.z0 + b.z1) / 2, hx: b.hx ?? (b.x1 - b.x0) / 2, hz: b.hz ?? (b.z1 - b.z0) / 2, ry: b.ry || 0 }));
        // surface points at body height a walker could pass through: must be none (takes seconds)
        if (a?.walkThroughs) return walkThroughs({ scene, clear: (x, z) => w.player.clear(x, z) });
        return true;
      },
    });
    renderer.shadowMap.needsUpdate = true;
    resize();
    // The first frame builds the programs and puts something on the canvas.
    // Where the browser draws on the CPU a captured frame takes most of a
    // minute (eight draws of the scene), and whatever drives a capture seeks
    // before it looks, so there one draw is enough.
    if (linksFasterTwice(gl)) relinkShaders();
    else render(stage.time, 0, onCpu ? 1 : undefined);
    loader.hidden = true;
    setupUI();
    stage.markReady();
    stage.play();
    settle();
  })
  .catch((err) => {
    console.error(err);
    fail();
  });

addEventListener("resize", () => {
  if (!world) return;
  stage.render();
  settle();
});

// A picture that is going to be held (reduced motion, a paused page that was
// resized) would be built from a single frame's samples. A few more frames
// drawn on the spot make a still as clean as the moving picture. Not where
// the browser draws on the CPU: a frame takes seconds there.
function settle() {
  if (stage.playing || fixedSize || software || !world.post.builds) return;
  for (let i = 0; i < 12; i++) render(stage.time, 0);
}

// Reduced motion: the page holds a still and draws only while the visitor is
// walking or looking, then stops again.
let calmRaf = 0, calmLast = 0, calmUntil = 0;
function calmFrame(now) {
  const dt = Math.min(0.1, (now - calmLast) / 1000);
  calmLast = now;
  render(stage.time, dt);
  if (world.player.active) calmUntil = now + 400;
  calmRaf = now < calmUntil ? requestAnimationFrame(calmFrame) : 0;
}
function kickCalm() {
  if (!reducedMotion || captureMode || !world?.player.engaged) return;
  calmUntil = performance.now() + 400;
  if (!calmRaf) {
    calmLast = performance.now();
    calmRaf = requestAnimationFrame(calmFrame);
  }
}
for (const type of ["keydown", "mousemove", "touchstart", "touchmove", "gamepadconnected"]) addEventListener(type, kickCalm, { passive: true });
// A gamepad sends no events while it is held: under reduced motion, which
// draws only while someone moves, the page looks at it a few times a second.
if (reducedMotion && !captureMode && shotParam === null)
  setInterval(() => {
    if (!world || vr?.presenting || calmRaf || !navigator.getGamepads) return;
    for (const pad of navigator.getGamepads()) {
      if (!pad || !(pad.axes.some((v) => Math.abs(v) > 0.15) || pad.buttons[0]?.pressed)) continue;
      calmUntil = calmLast = performance.now();
      calmUntil += 400;
      calmRaf = requestAnimationFrame(calmFrame);
      return;
    }
  }, 200);

// A gamepad took over from the walk the page plays by itself (player.js):
// it needs no mouse, so the card goes. (Sound still waits for a click: a
// gamepad's press does not count as one to a browser.)
function padEngaged() {
  const card = document.getElementById("card");
  if (card) card.hidden = true;
  kickCalm();
}

function setupUI() {
  if (captureMode || shotParam !== null) {
    ui.hidden = true;
    return;
  }
  ui.innerHTML = `
    <div class="card" id="card">
      <p class="kicker">${BRIEF.port} · ${BRIEF.berth}</p>
      <h1>${BRIEF.storm}, 01:17</h1>
      <p class="lede">Walk the yard on a typhoon night with ${BRIEF.camera.toLowerCase()} strapped to your chest.</p>
      <button class="go" id="go" type="button">Walk the yard</button>
      <p class="keys"><span>WASD or arrows</span> move · <span>mouse</span> look · <span>Shift</span> run · <span>Esc</span> stop</p>
      <p class="keys"><span>Gamepad</span> left stick walks · right stick looks · <span>LT</span> runs</p>
      <p class="keys touch">Left thumb walks, right thumb looks</p>
    </div>
    <div class="tools">
      <button class="pause" id="sound" type="button" aria-pressed="false">Sound on</button>
      <button class="pause" id="pause" type="button" aria-pressed="false">Pause</button>
    </div>
    <p class="note">Sample output · fictional port, storm and shipping lines</p>
  `;
  const card = document.getElementById("card");
  const pause = document.getElementById("pause");
  const soundBtn = document.getElementById("sound");
  // a gamepad that took over before the card was there
  if (world.player.engaged) card.hidden = true;
  const syncSound = () => {
    const on = world.sound.started && !world.sound.muted;
    soundBtn.textContent = on ? "Sound off" : "Sound on";
    soundBtn.setAttribute("aria-pressed", String(on));
  };
  soundBtn.addEventListener("click", () => {
    if (!world.sound.started) world.sound.start();
    else world.sound.setMuted(!world.sound.muted);
    syncSound();
  });
  document.getElementById("go").addEventListener("click", () => {
    world.sound.start();
    syncSound();
    world.player.engage();
    kickCalm();
    card.hidden = true;
    if (matchMedia("(pointer: fine)").matches) canvas.requestPointerLock?.();
    if (!stage.playing) stage.play();
  });
  canvas.addEventListener("click", () => {
    if (world.player.engaged && document.pointerLockElement !== canvas && matchMedia("(pointer: fine)").matches) canvas.requestPointerLock?.();
  });
  document.addEventListener("pointerlockchange", () => {
    if (document.pointerLockElement !== canvas && world.player.engaged) card.hidden = true;
  });
  // the headset: its button goes first in the toolbar (the end of this file)
  vr = attachVr({
    renderer,
    scene,
    drops,
    camera,
    uniforms,
    world,
    mount: ui.querySelector(".tools"),
    litMirror: [LIT_MIRROR, LIT_MIN_MIRROR],
    enter() {
      if (document.pointerLockElement) document.exitPointerLock();
      card.hidden = true;
      world.player.engage();
      syncSound();
    },
    // back on the page where the head was: the targets are sized again, the
    // shadows drawn again and the picture starts afresh, as after a cut
    leave(x, z, yaw) {
      world.player.place(x, z);
      world.player.face(yaw);
      size = { w: 0, h: 0, sw: 0, sh: 0 };
      frame = 0;
      renderer.shadowMap.needsUpdate = true;
      if (!stage.playing) stage.render();
      kickCalm();
    },
  });
  pause.addEventListener("click", () => {
    if (stage.playing) {
      stage.pause();
      pause.textContent = "Play";
      pause.setAttribute("aria-pressed", "true");
    } else {
      stage.play();
      pause.textContent = "Pause";
      pause.setAttribute("aria-pressed", "false");
    }
  });
}

// ---------------------------------------------------------------- the headset
// The purple VR button in the toolbar's first slot (shown only by a browser
// that can open an immersive session: Safari on Apple Vision Pro, the Quest
// browser, a desktop browser with a PC headset) and the adapter that hands
// the yard to SkillBay's shared runtime (../_shared/xr-runtime.js). The
// runtime walks it as it walks every SkillBay scene: the head looks; an Xbox
// pad's left stick walks where the head faces and the right stick turns in
// steps; with no pad, a pinch held and pointed walks slowly. A step never
// goes through a stack, a machine or anything else solid (player.js stepTo).
//
// In a headset the eyes are the camera, so none of the camera body is drawn
// there: no bent lens, no grain, no water on the dome, no glow, no frames
// built up over time. The yard and its light are the page's own (one way of
// drawing for both): the same materials, floods, baked and live shadows, the
// same light in the rain and spray and the same rain, under the camera
// body's tone curve and its lagged exposure.
//   - Each eye draws straight into the headset's picture: an eye of Apple
//     Vision Pro is 4493 by 3604 pixels, drawn coarser toward its edges, and
//     no target of the page's own could be that large. Every material tone
//     maps itself there with the camera body's curve (BODY and the hook near
//     the top of this file, and glsl.js "in a headset").
//   - The light in the air: before the eyes, each eye's depth is drawn small
//     and the page's own march runs from it (post.js airFor); every surface
//     lays it over itself.
//   - The exposure: a small picture of what the head faces and its air,
//     metered and lagged as the page's is (post.js meterFor), read back a
//     few times a second without waiting for it.
//   - Once a frame for both eyes: the ground's mirror, and with it the
//     shadows of the floods nearest the head when that set changes, and the
//     boxes near the head drawn in full when that set changes (yard.js). The
//     rain falls round the head; each eye's own depth hides what is behind
//     the scene.
// The runtime's rules for a headset's frame hold: everything that is not the
// headset's picture is drawn in update(), an eye only draws, and nothing is
// made in a frame.
const VR_NEAR = 0.05; // m, a headset's near plane
const AIR_MOST = 640; // pixels across an eye's air is worked out at: a quarter of an eye, at most this
const MIRROR_MOST = 512; // pixels high the ground's mirror is drawn at in a headset, at most
const METER = [128, 80]; // the small picture the exposure is metered from
const METER_EVERY = 4; // frames between meterings (the exposure lags by seconds anyway)
const PASS_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** A camera that sees as `src` does (the runtime's eyes and its `both`). */
function lensLike(dst, src, near, far) {
  dst.position.copy(src.position);
  dst.quaternion.copy(src.quaternion);
  dst.scale.set(1, 1, 1);
  dst.projectionMatrix.copy(src.projectionMatrix);
  dst.projectionMatrixInverse.copy(src.projectionMatrix).invert();
  dst.near = near;
  dst.far = far;
  dst.updateMatrixWorld(true);
}

// what draws no depth (glass, glare, the sky, anything blended or see-through):
// left out of an eye's small depth, which the air is marched to
const drawsDepth = (m) => m && !m.transparent && m.depthWrite !== false && m.blending === THREE.NormalBlending && m.visible !== false;

/**
 * ctx: { renderer, scene, drops, camera, uniforms, world (build()), mount
 * (the toolbar), litMirror: [gain, least width], enter(), leave(x, z, yaw) }.
 * Returns { presenting }.
 */
function attachVr(ctx) {
  const { renderer, scene, drops, camera, uniforms, world } = ctx;
  const { post, player, mirror, lights } = world;
  const state = { presenting: false, air: false };
  const FAR = camera.far;

  // ---- made once: nothing below is made in a frame
  const eyeCam = new THREE.PerspectiveCamera();
  const bothCam = new THREE.PerspectiveCamera();
  const tiny = new THREE.WebGLRenderTarget(1, 1);
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  const half = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  const withDepth = (w, h, opts = {}) => {
    const t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h), ...opts });
    t.depthTexture.type = THREE.UnsignedIntType;
    return t;
  };
  // an eye's depth and air, sized by the headset (sizeAir)
  let depthRT = null, airRaw = null;
  const air = [null, null];
  let aw = 0, ah = 0;
  // the exposure's own small picture of what the head faces, its depth and its air
  const meterRT = withDepth(METER[0], METER[1], { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const meterRaw = half(METER[0], METER[1]), meterAir = half(METER[0], METER[1]);
  // the lagged exposure, packed into two bytes so that any browser reads it back
  const packRT = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  const pack = new THREE.ShaderMaterial({
    uniforms: { tAdapt: { value: null } },
    vertexShader: PASS_VERT,
    fragmentShader: /* glsl */ `
uniform sampler2D tAdapt;
varying vec2 vUv;
void main() {
  float v = floor(clamp((texture2D(tAdapt, vec2(0.5)).r + 24.0) / 48.0, 0.0, 1.0) * 65535.0 + 0.5);
  float hi = floor(v / 256.0);
  gl_FragColor = vec4(hi / 255.0, (v - hi * 256.0) / 255.0, 0.0, 1.0);
}`,
    depthTest: false,
    depthWrite: false,
  });
  const packed = new Uint8Array(4);
  const exposure = () => post.gainFor(((packed[0] * 256 + packed[1]) / 65535) * 48 - 24) * BODY.lift;
  let reading = false;
  const readBack = () => {
    if (reading || !renderer.readRenderTargetPixelsAsync) return;
    reading = true;
    renderer
      .readRenderTargetPixelsAsync(packRT, 0, 0, 1, 1, packed)
      .then(() => state.presenting && (renderer.toneMappingExposure = exposure()))
      .catch(() => {})
      .finally(() => (reading = false));
  };

  // ---- what a session changes, and what it keeps
  const hidden = []; // made at start: what draws no depth
  const wasVisible = [];
  const dropMats = [];
  const groundOnly = [world.ground];
  const saved = {};
  const flash = { v: 0, dir: null };
  const sound = { gust: 0, speed: 0, stepPhase: 0, strikes: world.lightning.strikes, openness: 1 };
  const yardArgs = { steady: false };
  const stepOut = [0, 0];
  let vrFrame = 0, metered = 0, since = 0;
  let lastX = 0, lastZ = 0, speed = 0, stride = 0;
  let level = 1, shadowsDue = true;
  const lever = { air: false, mirror: false };
  const rainFull = world.rain.meshes.map((m) => m.geometry.instanceCount);
  const splashFull = world.splash.mesh.geometry.instanceCount;
  const [litMirrorGain, litMirrorMin] = ctx.litMirror;

  const sizeAir = (w, h) => {
    const nw = Math.max(64, Math.min(AIR_MOST, Math.round(w / 4))), nh = Math.max(36, Math.round((nw * h) / w));
    if (nw === aw && nh === ah) return;
    aw = nw;
    ah = nh;
    if (!depthRT) {
      depthRT = withDepth(aw, ah);
      airRaw = half(aw, ah);
      air[0] = half(aw, ah);
      air[1] = half(aw, ah);
    } else for (const t of [depthRT, airRaw, air[0], air[1]]) t.setSize(aw, ah);
  };
  const sizeMirror = (eyeH) => {
    const e = bothCam.projectionMatrix.elements;
    const mh = Math.max(64, Math.min(MIRROR_MOST, Math.round(eyeH / 4)));
    const mw = Math.round(mh * (e[5] / e[0]));
    if (mirror.rt.width !== mw || mirror.rt.height !== mh) mirror.rt.setSize(mw, mh);
  };
  // the ground's mirror for both eyes; three.js draws the floods' shadow maps
  // first when they are due, before anything is drawn into the headset's picture
  const drawMirror = () => {
    uniforms.uTarget.value.set(mirror.rt.width, mirror.rt.height);
    uniforms.uLitGain.value = litMirrorGain;
    uniforms.uLitMin.value = litMirrorMin;
    uniforms.uLitPatches.value = 0;
    uniforms.uFoot.value = 1;
    uniforms.uBias.value = 0;
    mirror.render(scene, bothCam, groundOnly);
  };
  // the shadow maps alone (the bench's "no mirror"): a draw of one pixel
  const drawShadows = () => {
    renderer.setRenderTarget(tiny);
    renderer.render(scene, camera);
  };
  // an eye's depth at the air's size: what draws depth, and nothing else
  const drawDepth = (cam) => {
    for (let i = 0; i < hidden.length; i++) {
      wasVisible[i] = hidden[i].visible;
      hidden[i].visible = false;
    }
    scene.overrideMaterial = depthOnly;
    renderer.setRenderTarget(depthRT);
    renderer.clear();
    renderer.render(scene, cam);
    scene.overrideMaterial = null;
    for (let i = 0; i < hidden.length; i++) hidden[i].visible = wasVisible[i];
  };
  // the exposure, from a small picture of what the head faces and its air
  const meter = () => {
    uniforms.uTarget.value.set(METER[0], METER[1]);
    renderer.setRenderTarget(meterRT);
    renderer.clear();
    renderer.render(scene, bothCam);
    post.airFor(bothCam, meterRT.depthTexture, meterRaw, meterAir, vrFrame);
    pack.uniforms.tAdapt.value = post.meterFor(meterRT, meterAir, since).texture;
    since = 0;
    post.draw(pack, packRT);
  };
  // what the page's camera body sets for its own picture, as an eye needs it
  const forEyes = (w, h) => {
    uniforms.uTarget.value.set(w, h);
    uniforms.uOut.value.set(w, h);
    uniforms.uLensA.value = w / h;
    uniforms.uLitGain.value = 1;
    uniforms.uLitMin.value = 0;
    uniforms.uLitPatches.value = 0;
    uniforms.uFoot.value = 1;
    uniforms.uBias.value = 0;
    uniforms.uJit.value.set(0, 0);
    uniforms.uFogJit.value.set(0, 0);
  };
  // the menu's places (the pad's X): the lookdev shots, where a body may stand
  const places = SHOTS.filter((sh) => player.clear(sh.pos[0], sh.pos[2])).map((sh) => ({
    label: sh.name,
    x: sh.pos[0],
    z: sh.pos[2],
    yaw: Math.atan2(-(sh.look[0] - sh.pos[0]), -(sh.look[2] - sh.pos[2])),
  }));

  const adapter = () => {
    // the button's click: the sound may start now, and plays in the headset
    if (!world.sound.started) world.sound.start();
    return {
      renderer,
      title: BRIEF.port,
      near: VR_NEAR,
      far: FAR,
      // Full draws all of it. Lower: fewer steps through the air, less rain;
      // from half way down the cheapest shading (glsl.js uFvLite); at the
      // lightest level no air and no far rain. No level compiles anything.
      detail: (k) => {
        level = k;
        uniforms.uFvLite.value = k < 0.5 ? 1 : 0;
        world.rain.meshes.forEach((m, i) => (m.geometry.instanceCount = Math.round(rainFull[i] * (i === 0 ? 0.4 + 0.6 * k : k))));
        world.splash.mesh.geometry.instanceCount = Math.round(splashFull * (0.3 + 0.7 * k));
      },
      detail0: 1,
      levers: {
        "no air": (on) => (lever.air = on),
        "no rain": (on) => {
          for (const m of world.rain.meshes) m.visible = !on;
        },
        "no mirror": (on) => (lever.mirror = on),
        "cheap shading": (on) => on && (uniforms.uFvLite.value = 1),
      },
      places,
      body: () => ({ x: player.position.x, z: player.position.z, yaw: player.yaw, floor: 0 }),
      move: (x0, z0, x1, z1) => player.stepTo(x0, z0, x1, z1, stepOut),
      canStand: (x, z, from) => {
        if (!player.free(x, z)) return false;
        // and the way there passes through nothing
        const [hx, hz] = from ?? [x, z];
        const n = Math.ceil(Math.hypot(x - hx, z - hz) / 0.2);
        for (let i = 1; i < n; i++) if (player.clearance(hx + ((x - hx) * i) / n, hz + ((z - hz) * i) / n) < 0) return false;
        return true;
      },
      inWall: (x, z) => player.clearance(x, z) < 0,
      start: () => {
        state.presenting = true;
        ctx.enter();
        saved.toneMapping = renderer.toneMapping;
        saved.exposure = renderer.toneMappingExposure;
        saved.lensK = uniforms.uLensK.value;
        saved.lensA = uniforms.uLensA.value;
        saved.steps = post.vol.uniforms.uSteps.value;
        saved.mirror = [mirror.rt.width, mirror.rt.height];
        renderer.toneMapping = THREE.CustomToneMapping;
        // up now, not at its first use in an eye (the lightest level has no air)
        renderer.initTexture(NO_AIR);
        // the page's exposure as it stands: the headset opens with it
        pack.uniforms.tAdapt.value = post.exposure.texture;
        post.draw(pack, packRT);
        try {
          renderer.readRenderTargetPixels(packRT, 0, 0, 1, 1, packed);
          renderer.toneMappingExposure = exposure();
        } catch {
          renderer.toneMappingExposure = BODY.lift;
        }
        // what draws no depth, as it stands now
        hidden.length = wasVisible.length = 0;
        scene.traverse((o) => {
          if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
          if (o.isMesh && [].concat(o.material).every(drawsDepth)) return;
          hidden.push(o);
          wasVisible.push(o.visible);
        });
        // the rain keeps its depth (glsl.js DROPS_VERT): each eye's depth hides it
        dropMats.length = 0;
        drops.traverse((o) => o.material && dropMats.push(o.material));
        for (const m of dropMats) m.depthTest = true;
        uniforms.uFvEye.value = 1;
        // no lens: what goes through its formula comes out as it went in
        uniforms.uLensK.value = 1e-6;
        uniforms.uPrevVP.value.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        shadowsDue = true;
        vrFrame = metered = since = 0;
      },
      warm: (target) => {
        renderer.toneMapping = THREE.CustomToneMapping;
        renderer.setRenderTarget(target);
        return Promise.all([renderer.compileAsync(scene, camera), renderer.compileAsync(drops, camera)]);
      },
      // behind the first frame, into one pixel of the headset's picture:
      // everything off it once (the eyes' depth and air, the mirror with the
      // shadows, the metering), then the yard with nothing left out by its
      // view, then the rain
      prime: (i, target, kit, view) => {
        if (i === 0) {
          lensLike(bothCam, view.both, VR_NEAR, FAR);
          sizeAir(...view.size);
          sizeMirror(view.size[1]);
          renderer.shadowMap.needsUpdate = true;
          drawMirror();
          forEyes(...view.size);
          meter();
          for (let e = 0; e < 2; e++) {
            lensLike(eyeCam, view.eyes[e] ?? view.camera, VR_NEAR, FAR);
            drawDepth(eyeCam);
            post.airFor(eyeCam, depthRT.depthTexture, airRaw, air[e], 0);
          }
          shadowsDue = false;
          renderer.setRenderTarget(target);
          return true;
        }
        lensLike(eyeCam, view.eyes[0] ?? view.camera, VR_NEAR, FAR);
        if (i === 1) {
          const culled = [];
          scene.traverse((o) => o.frustumCulled && (culled.push(o), (o.frustumCulled = false)));
          uniforms.tFvAir.value = air[0].texture;
          renderer.render(scene, eyeCam);
          for (const o of culled) o.frustumCulled = true;
          return true;
        }
        renderer.render(drops, eyeCam);
        return false;
      },
      update: (dt, view) => {
        vrFrame++;
        since += dt;
        const h = view.head;
        // the page's camera stands where the head is: the floods' ranking,
        // the boxes drawn in full and the sound go by it
        camera.position.copy(h);
        camera.quaternion.copy(view.quaternion);
        camera.updateMatrixWorld();
        const T = performance.now() / 1000;
        uniforms.uTime.value = T;
        // how fast the visitor goes, for the footsteps
        const moved = Math.hypot(h.x - lastX, h.z - lastZ);
        lastX = h.x;
        lastZ = h.z;
        if (dt > 0 && vrFrame > 1) speed += (Math.min(6, moved / dt) - speed) * (1 - Math.exp(-dt / 0.35));
        stride += dt * 1.85 * Math.PI * 2 * Math.min(1, speed / 1.2);
        if (lights.update(h)) shadowsDue = true;
        // the boxes near the head drawn in full (yard.js): a changed set sends
        // its instance buffers with the first draw of the yard below
        const boxesMoved = world.yard.update(h, yardArgs);
        // lightning, softer than on a screen: it fills all of a headset's
        // view (and none for those who asked for reduced motion)
        world.lightning.at(T, flash);
        const fl = reducedMotion ? 0 : flash.v * 0.6 * storm;
        uniforms.uFlash.value = fl;
        uniforms.uFlashDir.value.copy(flash.dir);
        lights.flash.intensity = fl * 1.4;
        world.rain.update(h);
        world.splash.update(h);
        if (world.sound.started) {
          sound.gust = player.gustAt(T);
          sound.speed = speed;
          sound.stepPhase = stride;
          // open ground (apron, quay) gets the full wind; the stacks shelter you
          sound.openness = h.z < -32 ? 1 : Math.abs(h.x) < 6 ? 0.7 : 0.35;
          world.sound.update(T, sound);
        }
        // once for both eyes: the ground's mirror, and the shadows when due
        lensLike(bothCam, view.both, VR_NEAR, FAR);
        const [w, hh] = view.size;
        sizeMirror(hh);
        renderer.shadowMap.needsUpdate = shadowsDue;
        if (!lever.mirror) drawMirror();
        else if (shadowsDue) drawShadows();
        shadowsDue = false;
        forEyes(w, hh);
        post.vol.uniforms.uSteps.value = Math.round(8 + 8 * level);
        sizeAir(w, hh);
        if (vrFrame - metered >= METER_EVERY || vrFrame === 1) {
          metered = vrFrame;
          meter();
          readBack();
          uniforms.uTarget.value.set(w, hh);
        }
        // the air in front of each eye (none at the lightest level)
        state.air = level > 0.2 && !lever.air;
        if (state.air) {
          for (let i = 0; i < 2 && i < view.eyes.length; i++) {
            lensLike(eyeCam, view.eyes[i], VR_NEAR, FAR);
            drawDepth(eyeCam);
            post.airFor(eyeCam, depthRT.depthTexture, airRaw, air[i], vrFrame);
          }
        } else if (boxesMoved && lever.mirror) {
          // the mirror and the eyes' depth draw the yard whole (it is never
          // culled): with neither, its moved boxes go up here, not in an eye
          drawDepth(bothCam);
        }
        // the dome's blur on drops passing close is the camera's: a little of it
        uniforms.uFvNear.value = 0.3 * level;
      },
      // an eye only draws: its target and viewport are set; nothing is
      // cleared, set or uploaded here
      drawEye: (cam, _, i) => {
        uniforms.tFvAir.value = state.air && air[i] ? air[i].texture : NO_AIR;
        lensLike(eyeCam, cam, VR_NEAR, FAR);
        renderer.render(scene, eyeCam);
        renderer.render(drops, eyeCam);
      },
      end: (view) => {
        state.presenting = false;
        renderer.toneMapping = saved.toneMapping;
        renderer.toneMappingExposure = saved.exposure;
        uniforms.uLensK.value = saved.lensK;
        uniforms.uLensA.value = saved.lensA;
        uniforms.uFvEye.value = 0;
        uniforms.uFvNear.value = 1;
        uniforms.uFvLite.value = 0;
        uniforms.tFvAir.value = NO_AIR;
        post.vol.uniforms.uSteps.value = saved.steps;
        for (const m of dropMats) m.depthTest = false;
        for (const m of world.rain.meshes) m.visible = true;
        mirror.rt.setSize(...saved.mirror);
        const head = view?.head ?? camera.position;
        ctx.leave(head.x, head.z, view?.yaw ?? player.yaw);
      },
    };
  };

  const entry = addVrEntry({
    mount: ctx.mount,
    className: "pause",
    adapter,
    card: {
      title: "Walk the yard in VR",
      text: "Look around with your head. Walk with a gamepad's left stick and turn with the right, or pinch, hold and point where to walk.",
    },
  });
  // test hook (left out of a download package): the adapter's state and sizes, to walk it without a headset
  if (globalThis.SKILLBAY_XR_HOOKS !== false) window.__FV_VR__ = { entry, state, sizes: () => ({ air: [aw, ah], mirror: [mirror.rt.width, mirror.rt.height], hidden: hidden.length }), exposure: () => renderer.toneMappingExposure };
  return state;
}

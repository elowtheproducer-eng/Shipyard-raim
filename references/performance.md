# Making it fast on the machine people actually use

The first version of this scene took about 50 ms a frame at 1920 x 1080 on an Apple M3 Pro laptop in a Chromium browser, and on Apple GPUs it drew neither its containers nor its ground. It now takes about 15 ms on a first visit, with far more detailed models. Nothing in the picture was removed to get there. This file is how the time was found and where it went.

## 1. Measure a pass, not a feeling

A frame-rate counter tells you that it is slow. It does not tell you what is slow, and a browser's frame times are full of things that are not yours. Time the frame by hand, in the page, with `?capture=1&taa=1&dbg=1` (`taa=1` makes a capture draw each frame once, the way the live page does; without it a captured frame is eight draws of the scene, see camera.md):

```js
const { renderer } = window.__tt, gl = renderer.getContext(), px = new Uint8Array(4);
let t = 6;
function frame() {
  window.__SKILLBAY__.seek((t += 1 / 30)); // draw one frame of the capture walk
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // wait until the GPU has really finished it
}
const a = performance.now(); frame(); console.log(performance.now() - a);
```

Four rules made the numbers trustworthy:

1. **Cost of one pass: draw it again.** Wrap `renderer.render` so that the n-th call of a frame runs K times, and divide the extra time by K - 1. This scene makes 26 calls a frame (mirror, scene, the look at which small lamps show, fog, fog smoothing, eleven of bloom, the small lamps' soft spots, metering, exposure, the build-up, rain, lamp patches, stars, streak, lens water, camera). Skipping a pass instead does not work: the passes after it then read stale or empty targets and cost something else.
2. **Compare variants frame by frame.** Run A, B, A, B and take the minimum of ten or twenty each. Timing ten of A and then ten of B drifts by several milliseconds as the laptop warms up or another tab wakes.
3. **Swap one thing.** To test a cheaper shader, swap the material of that one pass and leave the rest alone.
4. **Reload before you believe a new shader.** See section 3: in Chromium on a Mac a shader that has just been written is several times slower than it will be on the next visit.

Results on the M3 Pro at 1920 x 1080, high tier, timed this way (a hidden tab, each frame finished before the next starts, so it is a cost, not an on-screen frame rate):

| | Whole frame | Scene (4x multisampled) | Ground mirror | Fog | Camera pass | The 17 small passes |
| --- | --- | --- | --- | --- | --- | --- |
| Now, first visit | about 15 ms | 8.9 | 1.85 | 1.05 | 0.87 | 2 to 3 |

The whole frame read 14.0 to 16.3 ms over an hour of runs; a laptop's GPU does not hold still, which is why variants are compared frame by frame. Those figures are from before the picture was built up over frames (camera.md). The build-up, the rain's own target and the small lamps' patches added under a millisecond between them: in one session the frame read 16.0 to 16.3 ms with a 2240 x 938 picture over a 1814 x 760 scene, against 15.0 to 15.6 ms for the build before it at 1904 x 797. On that machine a frame now costs about 5 ms per megapixel of scene, 0.9 ms per megapixel of picture and 6.8 ms whatever the size. By size, detailed models included: 1920 x 1080 14 to 16 ms; 1798 x 1168, the 2.1 megapixel cap in a taller window, about the same; 1632 x 918, where the dynamic resolution starts in a 1920 x 1080 window, 11.5 to 13 ms; 1528 x 993, where it starts in the taller one, about 11.5 ms.

## 2. Sixteen textures a shader

WebGL promises a fragment shader only 16 texture units, and Apple's GPUs and most phones give exactly 16. A desktop card gives 32, and software WebGL (which is what a headless check runs on) gives 32 too. So a shader that reads 17 textures works everywhere you test and fails to link on a MacBook: the material is not drawn, and nothing is printed on screen.

three.js spends units quickly: one per shadow map, one per spot light map, the environment map, your own maps. This scene's ground asked for 18 and its three container materials for 17 (ten spot light maps, three shadow maps and their own), so on a MacBook four programs failed to link and the yard was lamps, rain and fog over nothing. What brought every program down to 13 or fewer:

- **One cookie texture for every flood.** A light map per `SpotLight` is a unit each. The materials read the mast pattern from one shared texture and draw the crane floods' rectangular beams in closed form (`hmshadow.js`).
- **Ten floods' shadows in three textures.** The baked maps keep four floods to a texture, one per channel.

Hold it with a check, since your own machine will not tell you. `study().gl` reports `{ units, programs, failed, samplers }`: how many units this GPU has, how many programs were built, how many failed to link and the most textures any of them reads. The check asserts `failed === 0` and `samplers <= 16`.

## 3. The shader that is slow only the first time

The strangest finding, and the largest. In Chromium on a Mac, WebGL runs through ANGLE on Metal, and a program linked from source there ran about four times slower than the very same program on the next visit, when Chromium hands it back from its program cache:

| M3 Pro, 1920 x 1080 | Whole frame | Fog | Camera pass | Scene |
| --- | --- | --- | --- | --- |
| Shaders new to the cache | 19.6 ms | 3.6 | 2.8 | 8.9 |
| The same build on a second visit | 14.9 ms | 1.07 | 0.85 | 8.9 |
| New to the cache, built twice at load | 15.3 ms | 1.0 | 0.77 | 8.75 |

The evidence that it is the cache and not the shader: a fog shader measured 4.4 to 5.5 ms a pass fresh from source and 1.0 to 1.3 ms with byte-identical text already in the cache. Adding one comment line to the cached text made it slow again. Reloading the page made it fast. And compiling the same source a second time in the same page, after disposing the first program, was fast at once. The full-screen passes pay most; the scene pass hardly changes.

This matters twice. Your visitors' first visit, the one that decides whether they stay, is the slow one. And every time you edit a shader and measure it, you measure the penalty, so a real improvement can look like a regression (it did here, for an afternoon).

The fix costs about 0.2 s at load on that machine (`main.js`):

```js
function relinkShaders() {
  const materials = new Set(world.post.materials);
  const culled = [];
  scene.traverse((o) => {
    for (const m of [].concat(o.material ?? [])) materials.add(m);
    if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } // so every program is built now
  });
  render(stage.time, 0);
  for (const m of materials) m.dispose(); // frees the programs; textures stay
  render(stage.time, 0); // builds them again, this time out of the cache
  for (const o of culled) o.frustumCulled = true;
}
```

It runs only where the effect was measured (`linksFasterTwice` in `quality.js`: the renderer string says ANGLE on Metal). Elsewhere a second build would only add load time. `?relink=0` and `?relink=1` force it off and on, and `?cold=<any word>` appends that word as a comment to every shader, so nothing comes out of the cache and you can measure a true first visit again and again.

## 4. Move the work out of the frame

Most of what a night scene computes never changes: the floods do not move and neither do the stacks. Each of these was the dearest pass when it was done.

| What was slow | Why | What it reads now |
| --- | --- | --- |
| Shadows: a ray marched toward each of ten floods, in every material | 16 steps times 10 floods a pixel | Shadow maps baked at load. Each stack is a box, so its shadow from a lamp is exact geometry, drawn top-down once: a soft ground map and a ceiling map (`hmshadow.js`) |
| Lights that give nothing | three.js runs the whole surface model for every spot, lit or not | A flood behind the surface, outside its cone or cut off by a stack is skipped before the surface model runs |
| Fog: ten floods asked about cone, cookie and shadow at every step of every sight line | 28 steps times 10 floods | The light in the air, baked into a 3D texture at 1.5 m a cell (`airlight.js`). One lookup a step, 16 steps |
| Fog noise | eight hashes a sample | A 64-cell noise texture; the sampler's filtering does the interpolation |
| The fog lookups themselves | twenty million scattered reads a frame miss the GPU's cache | Packed floats (four bytes a cell, not eight), directions at half resolution, and a mip chain so far samples read a coarser level |
| The ground | forty-odd rounds of noise a pixel | Two textures drawn at load: where water, oil and asphalt lie (10 cm a texel over the yard) and a repeating grain tile. 3.8 ms became 2.2 |
| Container walls far away | 350 strips of corrugation a wall, each thinner than a pixel, and a GPU shades a pixel once for every triangle that touches it | Past 10 m a wall is one flat panel and the shader draws what the corrugation would show from that angle (`corrugationSeen` in `engine.js`, tested against the closed form) |
| Stars, lens water, fog smoothing in the camera pass | dozens of lookups a pixel at full size | Three small passes at a quarter or half size, read once |

Bake with the same functions the shader used, so nothing moves: the puddles are where they were, the shadows fall where they fell. Then compare frames before and after; the ground bake, the fog steps and the air-light mips were each checked against the old frames.

## 5. Pixels

A camera body this soft gains nothing past about two megapixels, and the cost of a frame follows the pixel count.

There are two sizes now: the picture (the canvas, where the camera pass and the build-up run) and the scene behind the lens, which is most of the cost.

- **A cap on the picture.** `pixelBudget`: 2.1 megapixels on the high tier, 1.1 on the low, whatever the window and screen. A 4K window would otherwise cost four times a laptop's.
- **Dynamic resolution that holds sixty, on the scene.** The scene starts one step (0.85) below the picture's size, steps down after a window of late frames by as much as the lateness calls for (the cost follows the square of the scale), and steps back up after a calm spell. The picture keeps its size through that, and the build-up fills in what the smaller scene leaves out, so a step down softens fine texture a little instead of blurring the whole frame. If going all the way down bought nothing, pixels are not what is slow (a hidden tab, a busy CPU, a 50 Hz screen), so it returns to where it was and stops trying.
- **A floor under the scene.** It never goes below 0.7 of the picture's size (`SCENE_SHARE`). With the lens showing the middle about twice as large, a smaller scene leaves more picture pixels than sixteen shifted frames can fill while the camera moves, and the frames show as a grid of dots (seen at 0.42, faintly at 0.61, not at 0.81). Below the floor the picture shrinks along with the scene.
- **Captures and lookdev frames always draw the scene at the picture's size**, so the governor never changes a recorded frame.

## 6. Triangles

The equipment is about 268 000 triangles. Merged by material into 27 meshes and indexed, it cost about 1 ms of the frame on the M3 Pro, the mirror included; see [modelling.md](modelling.md). Draw calls measured about 3 microseconds each there, which is why merging by material was enough. On a phone, measure again before you trust that.

## 7. What was not worth doing

- Turning the containers' and the steel's noise into textures: a small gain once the shaders are warm, and it would have changed rust patterns that took rounds of lookdev to tune.
- Trimming the rain (about 1.5 ms) or the camera pass: they are the look.
- A cheaper mirror: it is already half size, and every bright lamp's streak on the ground comes from it.

---

_Part of [Typhoon Container Port: Photoreal Chest Cam](https://skillbay.dev/skills/typhoon-container-terminal), an Agent Skill from [SkillBay](https://skillbay.dev)._

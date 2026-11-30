# The camera body

The scene is shown through one device: a small waterproof action cam strapped to the chest of someone walking the yard. Everything after the render is that camera. Get it right and the viewer stops asking whether the place is real, because they're busy believing the camera. Get it wrong (a perfect lens, steady exposure, clean blacks) and the best lighting still reads as a game.

The chain lives in `post.js`. In order:

1. **Scene render** into a float target, multisampled on the high tier, and shifted by part of a pixel, a different part every frame (see "Smooth edges" below). The rain is not in it.
2. **Volumetrics** at half resolution (see lighting.md), composited per pixel with the scene's transmittance.
3. **Barrel distortion, and the build-up.** The render is 104 degrees tall before distortion, bent with `k = 0.85` and zoomed so the corners fill, which leaves the field of a small action cam in its wide mode. Verticals curve toward the edges, more at the sides. The same pass that bends the scene adds it to the picture kept from the frames before.
4. **Rain and small lamps, straight onto the picture.** Streaks, splashes and roof streams are drawn through the lens formula at the picture's own sharpness, tested against the scene's depth. Lamps only a few pixels across are drawn here too, each as a soft patch of light.
5. **Rolling shutter.** Rows are read top to bottom over about 1/30 s, so a turning camera skews vertical lines. The skew comes from the frame's yaw and pitch change, clamped.
6. **Water on the dome.** Two layers of beads in a cell grid. More collect at the top (the wind throws water there). Each lives a few seconds, and some grow heavy and run down. A bead is far out of focus: inside it the picture is the blurred bloom level, bent a little and turned upside down like a tiny fisheye, and it catches some glare from the lamps around it. The bend only shows where the blur is already strong, so a bead never draws a sharp, warped copy of what's behind it. Thin runs streak down where beads slid. A faint film warps the whole picture.
7. **Chromatic aberration**, lateral and growing toward the edges.
8. **Motion blur** over the 1/30 s shutter, from the camera's movement since the last frame. The picture is reprojected with the previous view-projection, using eight jittered taps so the blur is a smear and not a row of ghosts. Sky depth is clamped so the far plane doesn't blow up.
9. **Bloom and glare.** Six levels of bloom. A wide veiling glare that grows with the water on the dome. Short vertical streaks from the wet film. Six-point stars on the brightest lamps from the small aperture.
10. **Auto-exposure.** The frame is metered from a small bloom level, and exposure adapts with a lag toward a dark night grey (`log2(0.03)`). Walking from a dark canyon into a lit lane overexposes for a moment, then settles.
11. **Sensor noise and noise reduction.** Luminance grain, plus blotchy 2 × 2 chroma noise. Both rise with the gain. In the darkest areas, noise reduction smears the picture toward a blurred copy, which gives the waxy shadows of a small sensor at night.
12. **Tone and colour.** A Hable filmic curve, then in-camera sharpening, clamped to ±0.05 and held off beside blown-out pixels so lamps don't dig black rings. Shadows drift teal-green under mixed sodium and LED. Saturation goes up slightly, a black level crushes the deepest shadows, and the vignette comes from the small lens.

## Smooth edges: build the picture up over frames

A wide lens bent this hard shows the middle of the frame about twice the size of the scene behind it (2.11 times at 16:9). A scene drawn once a frame, even four times multisampled, is therefore soft and stepped exactly where people look: every container edge in the middle of the picture is a staircase, and the corrugation crawls as you walk. Drawing the scene twice as large would fix it and cost four times the frame.

What the template does costs about one millisecond on a laptop:

- **Shift each frame.** The scene is drawn at the next of sixteen offsets inside a pixel (a Halton pattern, `shakeOffsets` in `engine.js`) by nudging two terms of the projection matrix. The camera has not moved, so every pass that works from world positions is unaffected.
- **Add it up on the lens's side.** The `resolve` pass runs at the picture's size. For each pixel of the picture it finds where the lens looks in the scene, takes the nine scene pixels around that spot, and weights each by how near its true centre (shift included) falls to this pixel. It then blends the result with the picture kept from the earlier frames (nine parts in ten are the old picture), found by projecting the pixel's world position back into the previous frame.
- **Keep the old picture honest.** It is read with a sharp (Catmull-Rom) filter so that walking does not blur it a little more every frame, and clamped to the range of the nine new samples plus a little slack, so nothing that has left the frame lingers as a ghost. A jump of the camera (the walk looping round, a new fixed frame, a resized window) starts the picture again.
- **Weigh highlights down first.** Samples are averaged as `c / (1 + k * luminance)` and expanded afterwards, with `k` following the exposure. Otherwise one wet glint a thousand times brighter than its neighbours owns the average, and the pixel flickers with the shift.
- **A capture owes nothing to the frame before.** `?capture=1` draws the scene eight times per frame at a fixed pattern of offsets and builds the frame from those alone, so the same time always gives the same picture and a video can be rendered out of order. Eight draws are nothing to a graphics card and most of a minute to a headless browser that draws on the CPU, which is where posters and clips are usually rendered. Two things in `main.js` keep such a browser usable: the frame the page draws by itself when it loads is a single draw there (whatever drives a capture seeks before it looks), and the page waits half a second after loading before it starts any GPU work, because a tool's first look at the page (`waitForFunction` and the like) otherwise queues behind that work and can outlast the tool's time limit.

Three things must stay out of the build-up:

- **Rain.** A streak crosses many pixels a frame; kept nine parts in ten it turns into a row of ghosts. Rain, splashes and streams go into their own target after the build-up, at the picture's size (step 4), and take their fog from the scene behind them.
- **Small lamps.** A lamp head a pixel wide and hundreds of times brighter than white is hit by one shifted frame in sixteen and missed by the rest, so no weighting keeps it steady: it shimmers, and a row of floods on a far mast breaks into crawling fragments. A lit part whose short side is under four scene pixels (fading into ordinary geometry by nine) is not drawn into the scene at all. It becomes three things (`structures.js`): a **patch on the picture**, worked out in closed form from the part's projected size, the lens's local stretch there and the camera's movement during the exposure, with its total light conserved; a **soft spot in the bloom's first level**, carrying what the scene would have handed the bloom; and a **row in a small table of what shows**. Each frame tests the part against the scene's depth at five points across it and writes the answer into one of the part's sixteen slots, one per shift, round and round. Readers average the sixteen, which is exactly constant while the camera is still. Sixteen frames is also how long that average takes to notice a lamp going behind a stack, so while the camera moves the newest four looks cap it, and a lamp that has been plainly behind something for three frames is dropped at once, with its glow: measured frame by frame, a lamp passing behind a container edge shrinks to nothing in about six frames, and one coming out swells to full size in sixteen. A half-hidden lamp is drawn smaller, not dimmer. The ground's mirror still draws every lamp as geometry, stretched to at least two of its pixels.
- **The frame-to-frame noise of the camera** (grain, the fog's jitter) is added after, as before.

Dynamic resolution (performance.md) changes the size of the scene only. The picture keeps its size, and the build-up fills in what a smaller scene leaves out, down to a scene 0.7 times the picture's size; below that sixteen offsets no longer cover a picture pixel while walking and the frames show as a grid of dots, so the picture shrinks along.

Switches for looking at it: `?taa=0` draws each frame alone and unshifted, as before all this; `?capture=1&taa=1` runs the live path in a capture so `seek` can walk it; `?keep=` sets how much of the old picture stays (0.9); `?scale=` holds the scene at that share of the picture; `?grain=0` turns the sensor noise off so shimmer can be measured. When comparing two builds, give both the same history: open each fresh and seek the same times in the same order, because the body's pose and the exposure both depend on the frames before.

## Movement

`player.js` walks the body, and the camera rides on it. There is a step bounce, a sway that follows the step, a lean into the wind, buffeting in the gusts, and a roll that never sits level. A chest mount turns with the torso, not the head: looking around turns the body, slowly, with the camera lagging slightly behind. It sits a little below level and never tips back far, because a torso doesn't. A camera that looks up at a mast from 1.3 m reads as knee height to every viewer. Fixed lookdev frames borrow the motion of a walking chest mount (about 25 degrees a second of sway), so their blur and skew match the moving page.

## Tuning

- If it looks like a game: check the black level, the noise in the shadows and the exposure lag first.
- If it looks like a cheap phone filter: the lens water and the glare are too strong, or the beads are too sharp. Beads should be soft blobs you notice over lamps, not marbles.
- Don't add the wearer's jacket or chest to the bottom of the frame. Every critic read it as a car bonnet and the shot as dashcam footage.
- Keep the distortion constant. Critics who ask for more fisheye in one round complain about bent stacks in the next.

---

_Part of [Typhoon Container Port: Photoreal Chest Cam](https://skillbay.dev/skills/typhoon-container-terminal), an Agent Skill from [SkillBay](https://skillbay.dev)._

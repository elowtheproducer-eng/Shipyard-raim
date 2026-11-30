---
name: typhoon-container-terminal
description: "Build a first-person three.js scene that passes for real night footage: a container terminal in a typhoon seen through a chest-mounted action cam, with floods in physical units, height-field shadows for every light, rain lit only where a flood reaches it, volumetric beams, wet ground that mirrors the lamps in long broken streaks, and a full camera body (barrel distortion, laggy auto-exposure, gain noise, lens water, rolling shutter, motion blur). It comes with the lookdev loop that got it there: six fixed frames, a blind critic every round, twenty-three rounds. Worked example: Kestrel Reach, Berth 7, at 01:17 under Typhoon Ondine."
compatibility: "A current browser with WebGL and Web Audio runs the template, which loads three.js 0.186.1 from /vendor/three/ (import map) and fonts from /vendor/fonts/. The optional scripts/capture.mjs needs Node.js 22+, Playwright 1.58.2 with Chromium and, for MP4, ffmpeg."
license: MIT
metadata:
  homepage: https://skillbay.dev/skills/typhoon-container-terminal
  publisher: SkillBay
  version: "1.1.0"
---

# A storm you'd swear was filmed

Make a real-time scene people mistake for footage: a camera walking through a place at night, in bad weather, lit only by what would really be there. The template is **Kestrel Reach Container Terminal, Berth 7**, an invented port at 01:17 as **Typhoon Ondine** comes ashore. You see it through a small waterproof action cam strapped to your chest. The stacks are lowered to two to four tiers and lashed. The ship-to-shore crane is parked with its boom raised and the rubber-tyred gantries are tied down. Rain drives sideways through the floodlights, and the ground is a sheet of water that hands every lamp back as a long broken streak. Walk anywhere in the yard with the keyboard, mouse, touch or a gamepad, or put on a headset: in VR you stand in the yard at full scale, the head looks, and an Xbox pad's sticks walk and turn.

Everything is made in code: every box, mast, crane, cone and drain, and every texture is drawn on a canvas or computed in a shader. There are no models, photos or recordings. The port, the storm and the shipping lines are invented. The look comes from studying how two creators made scenes like this (a long loop of lookdev rounds with outside critique). It borrows the method, never their scenes, props or overlays.

## When to use

- Someone wants a first-person scene that reads as filmed, not rendered: night, weather, practical light, a real device's camera.
- A trailer, a game's opening, a music video or a mood piece needs a walkable place at night: a port, a depot, a car park, a rail yard, an airport apron, a construction site.
- You want to learn the craft behind photoreal real-time scenes: physical light units, cheap shadows for many lights, rain and fog that only show where lit, wet ground, a camera model, and the loop that ties them together.
- Not for daylight scenes, for copying a particular game's, film's or creator's scene or overlay, or for engineering-accurate terminal layouts.

## Inputs

Ask for, and don't invent, the parts that matter to the user:

1. The place in a line or two, and the moment: where, what time, what weather, how bad.
2. The device that films it: a chest or helmet action cam, a phone held up, a camcorder. Its lens, frame rate and how it is worn shape the whole camera body.
3. What is there at real sizes: the main structures, what has been put away for the weather, what's left lying about, the light fittings and their colours.
4. The names on things (lines, signs, codes), invented, never real brands.
5. The route someone would walk, and the six frames that should sell it.
6. Overlay copy in the user's own words, or none.

## Workflow

1. **Write the brief as data** (`config.js`): place, berth, storm, strength, shipping lines with ISO 6346 owner codes and colours, how often lightning flashes. `engine.js` keeps the pure rules: ISO 6346 check digits, container sizes, the yard grid, thunder delay.
2. **Block out at real scale** (`yard.js`, `structures.js`, `props.js`): 40 ft high cubes and standard boxes in rows with gaps, lanes and a cross aisle. Masts 35 m high, a ship-to-shore crane with 46 m to the girder and a raised boom, gantries straddling blocks, the quay edge, fenders, bollards, rails and the sea. Stand at chest height in every lane before adding any detail.
3. **Model what a walker stands next to** (`kit.js`, `tractor.js`, `rtg.js`, `furniture.js`, `structures.js`): a first-person camera passes within a metre of everything, so a box with a colour reads as a box. Give each machine the parts someone beside it would look for: tyres with rims and wheel nuts, steps and handrails, hoses, chocks under the wheels, lashings, hazard stripes and data plates with invented makers. Each is built from the kit's primitives into one merged mesh per material, so a detailed tractor costs no more draw calls than a box. See [modelling.md](references/modelling.md).
4. **Make everything solid.** Every builder returns the boxes a walker cannot enter, turned to match the machine, and `player.js` pushes the body out of them. Nothing above shin height may be passable, a fallen cone included. The page checks itself: `window.__SKILLBAY__.study().act({ walkThroughs: true })` lays points over every drawn surface from 0.3 m to 1.75 m up and counts those where a body could still stand. The answer must be zero, and the walk the page plays by itself must stay 0.8 m from every solid.
5. **Light it in physical units** (`lights.js`): one list of floods (position, aim, colour, candela, cone) drives the three.js lights, the rain, the splashes and the volumetrics. Each fitting gets a cookie for its real throw (a mast head is twenty floods aimed at different spots, so it lights pools with dimmer gaps). Keep the fill light tiny. See [lighting.md](references/lighting.md).
6. **Shadow every flood once, at load** (`hmshadow.js`): the stacks are boxes on flat ground and the floods never move, so each flood's shadow is exact geometry. It is drawn top-down into a few small maps when the scene loads: a soft ground map (how much of each lamp head the ground sees) and a ceiling map (below this height a stack hides the lamp). Walls, steelwork, rain and fog then read all ten floods' shadows in three lookups. A height map of the stacks stays for sky visibility, which turns the canyons between stacks black. The three floods nearest the walker also keep real shadow maps for the crane, the gantries and the vehicles.
7. **Make the weather from light** (`rain.js`, `airlight.js`, `post.js`): streaks lit only by the floods they pass through, mostly backlit; crowns on the ground and roofs; ropes of water off roof corners; the floods' light in the air, baked once into a 3D texture that the fog pass reads along every sight line for the beams in the rain sheets; and the glow of rain around each lamp head in closed form.
8. **Wet the ground** (`ground.js`): soaked concrete and asphalt, a film of water with patchy gloss, puddles, sheet flow, and a planar mirror smeared downward and broken by ripples. Add the glow of the lit rain mirrored from the fog. Where the water stands, the oil stains, the asphalt patches and the surface grain never move, so they are drawn into two textures at load and only the ripples are worked out each frame.
9. **Build the camera body** (`post.js`, `player.js`): lens distortion, dome water, chromatic aberration, motion blur, rolling shutter, bloom and glare, lagging auto-exposure, gain noise, noise reduction, sharpening, tone and black level, plus a body that walks, sways and leans into the wind. The lens shows the middle of the frame twice the size of the scene behind it, so smooth edges come from building the picture up over frames: the scene is drawn shifted by part of a pixel each frame and added up on the lens's side, with the rain and the smallest lamps drawn straight onto the picture. See [camera.md](references/camera.md).
10. **Run the lookdev loop** until a cold reviewer stops naming big giveaways. Use six fixed frames (`?shot=1..6`), the same render every round, a blind critic, and one or two physical fixes a round. Keep every round. See [lookdev.md](references/lookdev.md).
11. **Then make it fast, by measuring** (`quality.js`, `main.js`): time each pass on the machine people will use, find the dearest one and move its work out of the frame, never the light that sells the shot. Bake what never moves (shadows, the light in the air, the ground's patterns), read noise from textures, and draw far boxes as flat panels that shade like corrugation. Keep every shader within 16 textures, or Apple's and most phones' GPUs will not draw that material at all. In Chromium on a Mac a shader built for the first time runs several times slower than the same shader out of the browser's cache, so `main.js` builds every program twice there. After that come the tiers (fewer streaks and splashes, a smaller mirror, one shadow map, no multisampling), a cap on the picture's pixels (2.1 megapixels, 1.1 on the low tier) and dynamic resolution, on the scene behind the lens, that holds sixty frames a second. On an Apple M3 Pro a frame at 1920 x 1080 went from about 50 ms on a first visit to about 15 ms, detailed models included. See [performance.md](references/performance.md).
12. **Open it in a headset** (`main.js`, the headset section at its end; `../_shared/xr.js`): a VR button goes first in the toolbar where immersive VR can start (Safari on Apple Vision Pro, the Quest browser, a desktop browser with a PC headset). In a headset the eyes are the camera, so none of the camera body is drawn there: no bent lens, grain, dome water, glow or build-up, which would be faults of the visitor's own eyes. The yard and its light are the page's own: every material tone maps itself with the camera body's curve (three.js's custom tone mapping, replaced), the light in the rain is marched for each eye from a small depth of that eye, floods, glare and rain add light with the curve's gain, the ground's mirror and the shadows are drawn once for both eyes, and the exposure is metered and lags as on the page. The headset's shader code sits under `#ifdef TONE_MAPPING`, which three.js defines only for a headset's programs here, so the page's picture is byte for byte what it was. An Xbox pad's left stick walks where the head faces and the right turns in steps; with no pad, pinch, hold and point to walk; a step never goes through a solid (`player.js stepTo`). The waist menu has three levels (Full, Medium, Light: fewer steps through the air, less rain, then the cheapest shading and no air) and the six lookdev places.

## Implementation notes

- **A headset's frame makes nothing.** Everything that is not the headset's picture (the mirror, the shadows, the eyes' small depth and air, the metering) is drawn in the adapter's `update`, before the eyes; an eye only draws; the floods' ranking, the mirror's vectors and the lightning reuse what they made once. A headset's programs read one texture more than the page's (the air), and the check holds them to 16 as well.
- **Nothing recompiles at run time.** Every flood has a fixed slot and reads its cookie from one shared texture. All ten read the baked shadow maps; the three nearest also take real shadow maps, re-ranked as you walk, and those are redrawn only when the three change.
- **Sixteen textures a shader.** A light map per spot, a shadow map per light and a few maps of your own add up fast, and a shader past 16 fails to link on Apple and most phone GPUs: the material is simply not drawn, with no error on screen. `study().gl` reports the most any program reads and how many failed to link, and the check holds both.
- **Smooth edges without a larger render.** Each frame's scene is drawn shifted by part of a pixel (sixteen offsets) and the picture is built up from the last several frames at its own size, past the lens. Rain and lamps under a few pixels wide cannot be built up that way (rain ghosts, a small lamp shimmers), so they are drawn straight onto the picture: the rain in its own pass, each small lamp as a patch worked out in closed form with a table of how much of it shows. A capture draws eight shifted scenes per frame and uses no earlier frame, so it repeats exactly. See [camera.md](references/camera.md).
- **Patch three's standard material instead of replacing it.** Containers, steel and ground are `MeshStandardMaterial` with `onBeforeCompile` hooks for corrugation, rust, wet roughness, decals and the height-field shadows, so they keep three's lighting, fog and tone pipeline.
- **The decal atlas** draws every line's logo and every box's code, check digit and weight panel on one canvas at load. Codes are valid ISO 6346 with correct check digits (there's a test for it).
- **Models are buckets of geometry.** `Parts` collects primitives by material name; `merged()` returns one indexed mesh per bucket. Lettering, plates and hazard stripes are painted once onto a shared decal sheet. A builder is a plain function `(P, x, z, ry, options)` that returns its solids, so adding a machine is one call in `props.js`.
- **Seeded and deterministic.** One seed lays out the yard, the codes and the props. Time comes from the shared stage clock, so `?capture=1` frames repeat exactly.
- **Sound** (`sound.js`) is synthesized in Web Audio: wind with gusts, rain on steel and on water, footsteps that splash, distant thunder timed from the flash. It starts on the first tap and has no files.

## Accessibility

- The overlay's buttons are real buttons with pressed states. Pause stops the clock and Sound toggles the audio. Esc releases the mouse.
- Walking needs no mouse: W A S D or the arrows walk and Shift runs. On touch screens the left thumb walks and the right looks. A gamepad's left stick walks, the right stick looks and the left trigger runs; its first push or A takes over from the walk the page plays by itself. Under reduced motion the page looks for a pad five times a second.
- The VR button is a real button, shown only where a headset can start. In the headset the right stick turns in steps (no smooth turning) and lightning is softer than on a screen, and none at all with reduced motion.
- With reduced motion the page draws on input only. Without WebGL it says what it needs instead of showing a blank canvas.
- Lightning comes about every 14 seconds (never sooner than 9) with at most three strokes, under three flashes a second, and not at all with reduced motion.

## Adapt and capture

Change `config.js` for the place, storm and names. Change `yard.js` for the layout, `structures.js` for masts, crane and quay, `props.js` for which machines stand where, `furniture.js` for what's lying about, `lights.js` for fittings and colours, and `player.js` for the walk, the eye height and the six lookdev frames. `?capture=1` plays the 24-second walk down a lane and into a stack canyon. `?shot=N` holds lookdev frame N, and `&cam=x,y,z,lx,ly,lz` points it anywhere. `?quality=low|high` forces a tier. For measuring: `?dbg=1` exposes the scene as `window.__tt` and prints furniture that overlaps a lane or another object, `?dbg=raw` skips the camera body, `?relink=0|1` turns the build-twice warm-up off or on, `?cold=<any word>` makes every shader new to the browser's cache, and `?mp=`, `?msaa=`, `?vsteps=` and `?lod=` set the pixel cap, the multisampling, the fog steps and the distance at which boxes go flat. `?taa=0` draws each frame alone and unshifted, and `?scale=` holds the scene at a share of the picture's size ([camera.md](references/camera.md) lists the rest). In a headset, `?vr-stats` shows the frame time, the level and anything drawn between the eyes, and `?vr=enter` offers the VR card at once. The package's `scripts/capture.mjs` drives `window.__SKILLBAY__.seek(t)`. Serve the template over HTTP so the import map resolves. In React or Vue, mount it in an iframe: `main.js` owns page-lifetime listeners and one WebGL context.

## Files

- `index.html`, `style.css`, `config.js`: the page, the overlay and the brief.
- `main.js`: wiring, the frame loop, capture and lookdev parameters, the overlay, and the headset (its tone curve near the top, its adapter at the end).
- `engine.js`: pure rules (ISO 6346, sizes, the yard grid, thunder).
- `yard.js`, `boxes.js`: the stacks, container geometry, materials and the decal atlas.
- `kit.js`: the modelling kit (primitives, `Parts`, the decal sheet, solids).
- `structures.js`, `tractor.js`, `rtg.js`, `furniture.js`, `props.js`: masts, crane, quay and sea; terminal tractors with their chassis; rubber-tyred gantries; barriers, cones, signs, lashing gear, fire points and bins; and the list of what stands where.
- `sky.js`, `ground.js`: the storm sky and the environment map; the ground, its baked patterns and its mirror.
- `lights.js`, `hmshadow.js`, `airlight.js`: the light list, cookies, the shadow pool and lamp glare; the baked shadow maps; the light baked into the air.
- `rain.js`: rain streaks, crowns and roof streams.
- `post.js`: volumetrics, the frame-to-frame build-up and the camera body.
- `player.js`, `quality.js`, `sound.js`, `glsl.js`: the walker, the lookdev frames and the walk-through check; quality tiers; synthesized sound; shared noise and the lens formula.
- `template/_shared/stage.js`, `scripts/capture.mjs`: the clock and the capture helper.
- `template/_shared/xr.js`, `xr-runtime.js`: SkillBay's shared VR entry and runtime, minified in this package.
- References: [lookdev.md](references/lookdev.md), [lighting.md](references/lighting.md), [camera.md](references/camera.md), [modelling.md](references/modelling.md), [performance.md](references/performance.md).

## Dependencies

three.js 0.186.1 through the import map, byte for byte: `<script type="importmap">{"imports":{"three":"/vendor/three/three.module.js","three/addons/":"/vendor/three/addons/"}}</script>`, with `mergeGeometries` from `three/addons`. Serve three.js and the fonts from your own origin; nothing is fetched from elsewhere at run time.

## Quality checklist

- Nothing copies another creator's scene, prop or overlay. Every name, code and line is invented, and the "Sample output" note is visible.
- At chest height in every lane, the stacks, crane, masts and gantries read at their real size; nothing floats, and fallen cones lie on their base edge and tip.
- Standing a metre from any machine, it holds up: wheels, steps, rails, hoses, plates and lettering are modelled, and no real maker, operator or logo appears on anything.
- Nothing can be walked through. The walk-through check reports zero points, and pushing into a stack or a parked chassis stops the walker.
- Light comes from somewhere you can point at. The gaps between pools and the bottoms of canyons go dark. Rain shows only in beams, mostly where a lamp is behind it. Every bright lamp has a long broken reflection on the wet ground.
- The camera behaves like the device: the distortion never changes, exposure lags when you walk from dark into light, the shadows are noisy and smeared and never grey, and beads on the dome are soft blobs, not marbles.
- The six lookdev frames and the capture walk repeat frame for frame. A cold reviewer's top giveaways are recorded with each round.
- In a headset both eyes show the yard, lit and neither black nor blown out; the pad walks and stops at a stack's face; nothing but draws happens between the eyes; leaving puts the page back where the head was.
- Every shader links and none reads more than 16 textures, a headset's included. The page holds its frame rate on the target machines at the chosen tier, on a first visit as well as a second, and the overlay stays under 40% of a phone screen.

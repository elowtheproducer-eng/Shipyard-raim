# Light, rain and water

A night scene looks filmed when its light behaves like light: it comes from somewhere you can see, it falls off, the stacks cut it, the rain shows it, and the wet ground hands it back as long streaks. This file covers how the template does each part, and the numbers it uses.

## 1. One list of lights for everything

`lights.js` builds one list: eight masts and two floods under the crane girder. Each light has a position, an aim, a colour, a candela value and a cone. The same list drives four consumers, so they never disagree:

- the three.js `SpotLight`s that light the containers, steel and ground;
- the rain streaks, splashes and roof streams (`rain.js`), lit per vertex;
- the light baked into the air (`airlight.js`), which the volumetric pass reads;
- the baked shadow maps and the light pool's real ones.

Units are physical: an LED mast flood peaks at about 90 000 cd and a sodium one at about 62 000 cd. With inverse-square falloff that puts 20 to 30 lux on the ground under a 35 m mast, about what a real terminal is lit to. Exposure is the camera's job (see camera.md), not the lights'.

## 2. Cookies: what each fitting throws

A cookie is the pattern a fitting throws, and three.js would take one as a `map` on each `SpotLight`. That costs a texture unit per light, and ten of them push a material past the 16 units an Apple or phone GPU allows (see performance.md). So no spot carries a map. Every material, the rain and the air-light bake read one shared texture instead (`tMastCookie`, `uMastTan`), the same way, which is also why a pool on the ground and a beam in the rain line up.

- **Mast heads.** Twenty floods in two banks facing +x and -x. The upper row reaches far down the lanes and the lower row fills in nearer, fanned sideways (`MAST_AIMS`). Each flood adds an elongated Gaussian pool, and there is a little spill straight down. The ground gets bright pools with dimmer gaps between them, not one even disc. This is the shared texture.
- **Crane floods.** One rectangular beam, wider along the quay, drawn in closed form in the shader, so it needs no texture at all.

For a spot pointing straight down, texel (u, v) of the pattern lands at world direction (-u, v). Every flood keeps a fixed slot, so nothing recompiles when lights move in and out of the shadow pool.

## 3. Shadows for every flood, baked once

Shadow maps for ten floods at 35 m would cost ten scene renders a frame. The yard is 2.5D, though: stacks are boxes standing on flat ground, and neither they nor the floods move. So the shadow every stack throws from every lamp is exact geometry, and `hmshadow.js` draws it once, when the scene loads, into small top-down maps (0.25 m cells over 256 x 144 m):

- **A ceiling map** for each flood: below this height, a stack stands between this column of air and the lamp. Each roof edge and the lamp span a plane; drawing those planes top-down with a MAX blend gives the whole map in one draw. Walls, steelwork, rain and fog read it. `tt_ceilings` fetches twelve ceilings in three lookups (four floods to a texture, one per channel) and `tt_lit(i, ...)` gives the share of flood i that reaches a height, with a soft edge the size of the lamp head.
- **A ground map** for each flood: how much of the lamp head the ground sees, from fifteen points across the head (`headPoints`), so a shadow is sharp at the foot of a box and soft far from it. The channel after the last flood holds how much sky the ground sees.
- **A height map of the stacks** (184 x 84 m) stays for `tt_hmSky(p, n)`: eight directions at three distances give a horizon angle, which darkens the bottoms of the canyons between stacks and the indirect light there. Spray and splashes read roof heights from it.

The rule the maps are drawn from is also written in plain arithmetic (`shadowCeiling` in `engine.js`), unit-tested against stepping along the line to the lamp, and the page compares its baked maps with it at sixty spots on open ground (`study().shadowMapError`, about 3 cm).

`withHeightShadow(shader, uniforms)` patches a `MeshStandardMaterial` at the end of your own `onBeforeCompile`: every flood gets its cookie and its baked shadow, the indirect light gets the sky the point can see, and a flood that is behind the surface, outside its cone or cut off by a stack is skipped before three.js runs its surface model for it. The three floods nearest the walker also keep real shadow maps for what is not a stack: the crane, the gantries, the tractors and the furniture.

## 4. Volumetric light in the rain

How much light reaches each cubic metre of air is fixed for the whole visit, so `airlight.js` works it out once at load: every flood's cone, cookie, falloff and baked shadow, summed into a 3D texture at 1.5 m a cell (3 m on the low tier) over the yard, the quay and 48 m of height. Rain scatters light forward, so a second texture keeps the average direction the light arrives from in each cell. Where one flood dominates, which is nearly everywhere, that is its direction; where two meet, the average is shorter, and the fog makes its forward lobe that much wider.

A half-resolution pass then marches each pixel's ray up to 160 m in 16 steps (12 on the low tier), spaced closer near the camera and jittered per pixel. At each step:

- density = rain sheets (noise blown by the wind, read from a noise texture) + curtains streaked along the rain's fall + ground spray and spray torn off the stack roofs (both only near the camera and near their layer);
- the light is one lookup of the baked air light with a Henyey-Greenstein phase of g = 0.55. A far step stands for metres of the sight line, so it reads a coarser mip level.

Five neighbours are averaged afterwards, so a patch of fog is built from eighty samples. The glow of rain right around each lamp head is too small for the march to catch at distance, so it is added in closed form along the ray: `(atan((tMax - t0) / h) - atan(-t0 / h)) / h`, where t0 is the ray distance closest to the lamp and h the miss distance. There is no ambient fog term at all: fog only shows where a light is.

## 5. Rain that shows only where it is lit

`rain.js` draws two decks of streaks around the camera: a dense one within 4.5 m and a sparse one out to 17 m. Each streak is a world-space drop, wrapped in a box that follows the camera. Its quad is built in screen space between where the drop is now and where it was 1/30 s ago, so near drops make long streaks and far ones short. Light comes from the same list through a phase function that is nearly all forward scatter (a lobe of g = 0.95, a weaker one of 0.75 and a trace of side light): a drop with a lamp behind it glows and a drop lit from the side barely shows, so the rain gathers in cones round the lamps. Streaks thinner than a pixel get wider and fainter instead of flickering. Drops a hand's breadth from the dome turn into large faint smears. Gusts swirl the wind in 6 m cells and each drop wobbles a little, so neighbouring streaks aren't quite parallel. Smaller cells make streaks cross like scratches on film.

The same file throws short-lived crowns, each a ring of droplets, on the ground and on stack roofs within about 9 m (heights from the height field); further out a crown is under a pixel, so the broken reflections carry the impacts. It also pours ropes of water off roof corners.

## 6. Wet ground

`ground.js` draws concrete slabs with sawn joints and asphalt patches, painted lane and crane-rail markings, drains and rails. Water does most of the work:

- Soaked concrete darkens far more than asphalt.
- A film of water covers nearly everything, so roughness is low (about 0.1 to 0.35) with patchy gloss. Puddles in the low spots are almost mirrors.
- Reflections come from a half-resolution planar mirror. They are offset by the surface normal, blurred with roughness and stretched downward in ten taps, so each lamp becomes a long broken streak.
- Rain rings, wind ripples and sheet flow toward the drains move the normals. Impact crowns only move the reflection lookup, so they show as breaks in the reflections, not as white specks.
- What never moves is drawn at load, not every frame: where the water stands, the film over the rest, oil stains and asphalt patches go into one texture over the whole yard (about 10 cm a texel), and grain, pitting and wear into a repeating tile. Both come from the same functions the shader used to run per pixel, so the puddles are where they were.

---

_Part of [Typhoon Container Port: Photoreal Chest Cam](https://skillbay.dev/skills/typhoon-container-terminal), an Agent Skill from [SkillBay](https://skillbay.dev)._

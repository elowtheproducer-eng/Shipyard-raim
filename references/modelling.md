# Modelling in code for a camera that walks up to things

A first-person camera at chest height ends up a metre from everything in the scene. A tractor that is a blue box with black cylinders passes from across the yard and fails the moment someone walks round it. And a walker who passes through a parked chassis stops believing in the whole place. This file is how the template models its machines in code, how it keeps them cheap, and how it makes sure none of them can be walked through.

## 1. The kit (`kit.js`)

Everything is built from a handful of functions that return three.js geometry already placed in metres:

| Function | Makes |
| --- | --- |
| `box`, `rbox` | plates, beams and housings; `rbox` rounds the edges for pressed panels, cabs and tanks |
| `cyl`, `rod(a, b, r)`, `beam(a, b, w, d)` | posts, axles, pins; a round or square bar between two points |
| `tube(points, r)` | hoses, cables, handrails and grab hoops along a curve |
| `lathe(profile)` | anything turned: tyres, drums, cones, bollards, lamp bowls |
| `extrude(outline, depth, holes)` | cut plate: brackets, sign blanks, cab sides with window openings |
| `wheel(R, width, options)` | a disc wheel with its rim, hand holes and nuts |
| `at(g, x, y, z, ry, rx, rz)` | moves and turns any of them |

`Parts` collects them by material name:

```js
const P = new Parts();
P.add("yellow", box(1.2, 0.08, 4, 0, 2.3, 0), rod(V(0, 0, 0), V(0, 2.3, 0), 0.03));
P.group(x, z, ry, (p) => buildCab(p)); // build in the machine's own frame, place it in the world
const meshes = emit(scene, P, materials); // one mesh per bucket
```

A bucket is one material and becomes one merged mesh, so the whole fleet of machines is a couple of dozen draw calls. `merged()` keeps the vertices that a part's faces share (indexed geometry), which is about half the vertex work of three corners per triangle.

Materials come in two kinds (`props.js`). Painted steel goes through `steelMaterial`, which adds rust streaks, grime and a wet sheen in the shader. Rubber, glass, plastic, wood and webbing are `kind: "plain"`: the same standard material without the weathering. A module names the materials only it needs in its own `MATERIALS` and shares the common paints (`yellow`, `dark`, `blue`, `orange`, `white`, `concrete`, `rubber`, `glass`).

## 2. Lettering and stripes: one decal sheet

`decal(w, h, px, paint)` paints with the 2D canvas API into the next free spot on one shared 2048 px sheet and returns a quad `w` by `h` metres with the right texture coordinates. Add it to the `decal` bucket 2 to 4 mm off the surface. `hazard(ctx, w, h)` draws diagonal stripes. Fleet numbers, data plates, tyre sidewalls, warning signs, bin labels and bollard numbers are all decals: one texture, one draw call, and sharp at a hand's breadth because the pixel density is chosen per decal.

Every name on the sheet is invented: the makers on the data plates, the terminal's initials, the tyre pattern. Search any maker or product name you coin before you ship it, and change it if a real company answers.

## 3. What makes a machine hold up at one metre

Start from real dimensions and write them at the top of the module, as `rtg.js` and `tractor.js` do. Then model what someone standing beside the machine would look for. From the template:

- **Terminal tractor and chassis** (`tractor.js`, about 27 000 triangles): 5.1 m long and 2.5 m wide with the cab roof at 3.0 m, a 3.1 m wheelbase, 11R22.5 tyres with shoulders, sidewall bulge and tread grooves, ten nuts a wheel, steps and grab rails, mirrors on arms, a fifth wheel, coiled air lines to the chassis, fuel and hydraulic tanks with straps, a hazard-striped bumper, and a 12.2 m gooseneck skeletal chassis with twist-lock pockets, landing legs and a tandem bogie. Chocks sit under the wheels because it is parked for a storm.
- **Rubber-tyred gantry** (`rtg.js`, about 59 000 triangles): six boxes wide and one over five high on eight 18.00-25 tyres, 6.6 m between bogie pivots, a 0.9 by 1.1 m sill beam, the girder underside at 19.5 m. Power pack with louvres and handrails, stair tower with treads, cable tray, the trolley parked and the spreader hoisted and locked, storm pins down and the corners tied to anchor plates.
- **Yard furniture** (`furniture.js`, about 70 000 triangles for everything): precast barriers with lifting slots and stencilled numbers, cones with a rubber base and reflective bands, signs on posts with concrete feet, a rack of lashing rods, stillages of twist locks and turnbuckles, fire points with a hose reel, lifebuoy stations, a distribution kiosk behind sandbags, wheelie bins strapped to a rail, drums on a pallet.

Three habits carry most of the realism:

1. **Tell what the storm did.** Things are strapped, chocked, weighted with sandbags or already over: a cone on its side with its tip downwind, a sign flat on the ground, a bin lid thrown open, a pallet stood up against the bins by the wind.
2. **Rest everything on the ground properly.** A fallen cone lies on the edge of its base and its tip. A drum on its side rests on its rolling hoops. Feet have base plates and bolts.
3. **Repeat by stamping, not by copying code.** `furniture.js` builds a cone, a pallet, a drum or a barrier once (`template`) and stamps clones with a pose. Seeded random numbers decide which are knocked over, so the yard is the same on every visit.

Check a module by itself in plain daylight materials before it goes into the storm: night, rain and noise hide mistakes that a visitor walking up to the thing will still find.

## 4. Nothing may be walked through

The rule is simple: if a walker can see it at body height, the walker cannot pass through it.

- Every builder returns its solids: upright boxes `{ cx, cz, hx, hz, ry }` from `solid(cx, cz, hx, hz, ry)` or `solidLocal(x, z, ry, x0, x1, z0, z1)`, which takes a box in the machine's own frame. A tractor is two (the cab unit and the chassis). A gantry is eight (bogies, sill beams, stair tower and the gear on the deck). Turned boxes matter: an axis-aligned box round a tractor parked at 30 degrees leaves invisible walls off its corners.
- `engine.js` `pushOut(p, solids, r)` moves a body of radius 0.38 m out of every solid and lets it slide along a face; `gapTo` measures the gap. Both are pure and unit-tested.
- Furniture records a footprint with a height for each thing it places. Anything under 0.3 m (a pallet flat on the ground, a dropped sandbag) is stepped over. A thing that has fallen gets its footprint measured from the geometry that was built (`fallen` in `furniture.js`), not guessed.
- The walk the page plays by itself must stay 0.8 m from every solid (`study().pathClearance`), or the opening shot brushes a truck.

Then prove it. `walkThroughs` (`player.js`) lays a grid of points 25 cm apart over every drawn triangle between 0.3 m and 1.75 m up and asks, for each, whether a body could stand there:

```js
const report = window.__SKILLBAY__.study().act({ walkThroughs: true });
// { points: 0, tested: 1941752, where: [] }   where: the worst 2 m cells as [x, z, points]
```

It takes a third of a second for 1.9 million points, because surfaces are mostly upright and the answer for a spot on the ground is remembered. Run it after every change to the yard. When it is not zero, `where` tells you which spots need a solid. With the first tractor's solids taken away it reports 143 000 points along the tractor.

`?dbg=1` also prints every piece of furniture whose footprint lies in a lane, on a crane rail, in the aisle, in a lookdev frame's foreground or on top of another piece. Some of those are meant (cones blown into a lane); the list is for catching the ones that are not, like a cone half inside a container wall.

## 5. What it costs

All the equipment together is about 268 000 triangles in 27 draw calls and 385 000 vertices. On an Apple M3 Pro that was about 1 ms of a 15 ms frame at 1920 x 1080, counting the ground mirror, which draws the scene a second time. Before the meshes were indexed it was about 1.4 ms. Draw calls measured about 3 microseconds each on that machine, so buckets by material are the right trade there; if you need more, split the furniture by area so the parts off screen are culled.

The real shadow maps redraw only when the three floods nearest the walker change, so the equipment's triangles are drawn into them a few times per walk, not every frame.

---

_Part of [Typhoon Container Port: Photoreal Chest Cam](https://skillbay.dev/skills/typhoon-container-terminal), an Agent Skill from [SkillBay](https://skillbay.dev)._

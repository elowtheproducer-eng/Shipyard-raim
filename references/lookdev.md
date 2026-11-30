# Lookdev: how a scene drawn in code gets to look filmed

The people who make real-time scenes that pass for footage don't get there in one go. They block the scene out, then go round the same loop many times: look at fixed frames, have someone who wasn't involved say what gives it away, fix the worst thing, and look again. This skill was built that way, over twenty-three rounds. This file is the loop, so you can run it on your own place.

## The loop

1. **Fix six frames before you start.** Pick six first-person frames that cover what the place is about. Here they are a lane between the stacks, the door end of a box up close, the quay looking at the crane, a mast at the end of the aisle, the reefer row and the open apron. Store them in `SHOTS` (`player.js`) as a position, a look-at point and a roll. `?shot=N` renders frame N at a fixed time. Never change a frame to hide a problem. Change one only when it can't show what it's for (shot 3 was moved once so the crane fills it).
2. **Render every frame the same way every round.** This skill uses headless Chromium with software WebGL at 960 × 540, the same seed and the same moment per frame (`?capture=1&shot=N`). Then it builds a contact sheet. The script is small: open the page, wait for `__SKILLBAY__.ready`, seek a few frames so auto-exposure settles, then screenshot.
3. **Get a blind critique.** Give the six images to a reviewer who has never seen the code or the earlier rounds: a fresh agent, a colleague, or an image model asked to describe what looks fake. The prompt is below. Ask for the five things that most give it away, worst first. For each, ask what real footage would show instead, and for one score from 1 to 10. A reviewer who knows how it was made forgives the right things.
4. **Fix the worst one or two things properly, not all five a little.** Look for the physical cause. "The lighting is flat" was never fixed by contrast; it was fixed by cutting the fill light and giving each mast head separately aimed floods with gaps between their pools. Write down what you changed.
5. **Keep every round.** Save the frames, the sheet, the critique, the score and the change list (`lookdev/rNN/`, `critiques.md`). When a change makes things worse, the old frames show it. Compare round 1 with the latest from time to time: progress over a few rounds is easy to miss.

Expect the score to stall for several rounds while the critic moves from one giveaway to the next. That's normal. Each round removes a different reason to doubt the image.

## The critic prompt

```
You are a cinematographer and VFX supervisor reviewing frames cold. Look at these six frames: <paths>.
They are meant to pass as real footage from <the camera> at <the place, the time, the weather, what is there>.
Do not guess how they were made and do not be polite. Name the 5 things that most give away that this is
computer generated, ranked worst first. For each: which frame(s), what exactly looks wrong, and what real
footage of this place and moment would show instead (concrete and physical: scale, light behaviour,
materials, camera behaviour, missing objects). Then give one realism score from 1 to 10 where 10 is
indistinguishable from real footage. Keep the whole answer under 350 words.
```

## What the critics found, in the order they found it

These are the giveaways that came up on this scene, roughly in the order they were fixed. Most will come up on any night scene.

| Giveaway | The physical fix |
| --- | --- |
| Rain is an overlay: same streaks everywhere, even over black | Light each streak only by the floods that reach it, with a phase function that is almost all forward scatter, so rain shows where a lamp is behind it and vanishes against dark steel. Gusts make sheets: density comes from moving noise. |
| Light has no source; everything has an even grey fill | No ambient fog. A weak hemisphere fill only. Floods in candela with inverse-square falloff. A shadow of the stacks for every flood (baked at load, see lighting.md), so canyons between stacks go black. A cookie per fitting so each mast throws separate pools. |
| Lamps are dots or rings | Model the head the way it is built (banks of rectangular floods on a 35 m pole). Add the glow of the rain around each head in closed form, star streaks from the aperture, and glare from the wet dome. |
| Crane reads as a small gate | Real proportions (46 m to the girder, a 30.5 m rail gauge, legs 18 m apart on each rail, a raised boom), flat welded box legs, not tubes, and walkway lamps every 8 m that draw the outline against the cloud. Frame it from far down the quay. |
| Ground is dry and matte | A film of water nearly everywhere with patchy gloss, puddles in the low spots, sheet flow toward the drains, reflections stretched downward and broken by the surface, and raindrop crowns that only show in the reflections. |
| Containers look like game assets | ISO sizes and corrugation, door bars and castings, codes with real check digits, rust from the edges and repaint patches, reefers with ribbed skins and machinery grilles, and grime darkening the edges. |
| Not a real camera | Barrel distortion, 1/30 s motion blur from the walk, rolling-shutter skew, auto-exposure that meters the frame and lags, gain noise with blotchy chroma, noise reduction smearing the shadows, limited sharpening, a black level that crushes, and beads and runs of water on the dome. A chest mount that sits slightly below level, because a camera looking up reads as knee height. |
| Rain over black and over lit walls alike | Light the streaks almost only from a lamp right behind the drop (a phase lobe of g 0.95 plus a weaker 0.75 one and a trace of side light), so rain glows in cones round the lamps. Too forward and the rain vanishes; too much side light and it reads as scratches on the film. |
| Stripes and arcs where the ground meets the distance | Not the rain. The wet ground's fog reflection picked ground pixels with a tight test on reconstructed depth, which flipped row by row 60 m out. A loose relative ray-to-ground test fixed it. Find a post artefact by switching stages off one at a time (`?dbg=raw` skips the whole camera body). |
| Splashes as white rectangles, or a glittering band far away | Draw a crown as a ring of droplets over a faint landing ring, and only within about 9 m; past that a crown is under a pixel, so the mirror's breakup carries it. |
| Floating props | Rest knocked-over cones on the edge of the base and the tip, the way a real cone falls. Put contact darkening under everything. |

## What not to chase

- **Detail the frame can't show.** At 960 × 540 after blur and noise reduction, details smaller than a few pixels never registered with any critic. Spend the effort on light and water first.
- **Critics who contradict each other.** One round asked for more fisheye, the next said the bent stacks looked fake. Keep the camera physically right and move on.
- **Fixing a frame instead of the place.** If shot 4 looks wrong, walk to it in the page and see why from a few metres either side.

---

_Part of [Typhoon Container Port: Photoreal Chest Cam](https://skillbay.dev/skills/typhoon-container-terminal), an Agent Skill from [SkillBay](https://skillbay.dev)._

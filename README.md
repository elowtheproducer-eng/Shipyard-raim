# Typhoon Container Port: Photoreal Chest Cam

![Typhoon Container Port: Photoreal Chest Cam](docs/typhoon-container-terminal.mp4)

Preview clip of the chest-cam walk through Kestrel Reach during Typhoon Ondine.

A first-person three.js scene of a container terminal in a typhoon, seen through a small waterproof action cam strapped to your chest. The place is Kestrel Reach Container Terminal, Berth 7, at 01:17 as Typhoon Ondine comes ashore. Stacks are lowered and lashed, the ship-to-shore crane is parked with its boom raised, and the rubber-tyred gantries are tied down. Rain is drawn where the floodlights reach it, and the wet ground hands the lamps back as long broken streaks.

The port, the storm, and the shipping lines are invented. Every box, mast, crane, and texture is drawn in code. There are no models, photos, or recordings.

**Live demo:** [skillbay.dev/skills/typhoon-container-terminal](https://skillbay.dev/skills/typhoon-container-terminal)

Version 1.1.0. It is also an [Agent Skill](#use-it-as-an-agent-skill) for Claude Code, Codex, Cursor, and other coding agents, published by [SkillBay](https://skillbay.dev).

## See it

Two ways. Both are in this repository.

### Open the offline preview

Open [`preview/index.html`](preview/index.html) in a browser. It is one page: the sample, three.js, and the fonts are built in, and it works offline. Nothing needs to be installed. The licenses for what that page embeds are in [`preview/THIRD-PARTY-NOTICES.txt`](preview/THIRD-PARTY-NOTICES.txt).

### Run the source

The scene source is ES modules. `index.html` loads three.js from `/vendor/three/` through an import map, and fonts from `/vendor/fonts/`. `npm run dev` serves the template and provides those paths from the packages below. The page requests nothing from another origin while it runs.

Needs [Node.js 22](https://nodejs.org/) or newer.

```sh
npm install
npm run dev
```

Then open [http://127.0.0.1:5173/](http://127.0.0.1:5173/). The same page is at [http://127.0.0.1:5173/template/typhoon-container-terminal/](http://127.0.0.1:5173/template/typhoon-container-terminal/). `npm start` does the same thing. `PORT=8080 npm run dev` changes the port. `HOST=127.0.0.1 npm run dev` listens on that address only (the default is `127.0.0.1` and `::1`).

`npm install` pins:

- `three@0.186.1`, the version the skill declares. `/vendor/three/three.module.js` is `node_modules/three/build/three.module.js` (it imports `three.core.js` beside it). `/vendor/three/addons/` is `node_modules/three/examples/jsm/`.
- `@fontsource-variable/archivo@5.3.0` as **Archivo Variable** (width and weight), and `@fontsource-variable/inter@5.3.0` as **Inter Variable**. The template's CSS and canvas lettering use those family names. Both are OFL.

The server serves the scene files as they are in the repository.

## Controls

From the skill, and from the card on the page:

- Walk with the keyboard, mouse, touch, or a gamepad. Until you take over, the page plays a walk by itself.
- **W A S D** or the arrow keys walk. **Shift** runs. The mouse looks. **Esc** releases the mouse. The card on the page writes that as **Esc stop**.
- On a touch screen the left thumb walks and the right thumb looks.
- A gamepad's left stick walks, the right stick looks, and the left trigger runs. The first push, or **A**, takes over from the walk the page plays by itself.
- **Pause** stops the clock. **Sound** toggles the audio. Sound is synthesized in the browser (wind, rain, footsteps, thunder) and starts on the first tap. There are no audio files.
- A **VR** button is shown only where a headset can start: Safari on Apple Vision Pro, the Quest browser, or a desktop browser with a PC headset. It is the first control in the toolbar. In the headset you stand in the yard at full scale and the head looks. An Xbox pad's left stick walks where the head faces and the right stick turns in steps. With no pad, pinch, hold, and point to walk. The waist menu has three levels (Full, Medium, Light) and the six lookdev places. With reduced motion the page draws on input only, and lightning is off.

## Query flags

Append these to the page URL. They are the ones the skill and the reference notes document.

| Flag | What it does |
| --- | --- |
| `?capture=1` | Plays the 24-second walk down a lane and into a stack canyon. The clock does not free-run; each frame is rendered by `seek(t)`. This is what `scripts/capture.mjs` turns on. |
| `?shot=N` | Holds lookdev frame N (1 through 6) at a fixed time. |
| `&cam=x,y,z,lx,ly,lz` | With `?shot=`, places the camera and its look-at point. |
| `?quality=low` or `?quality=high` | Forces a quality tier. |
| `?dbg=1` | Exposes the scene as `window.__tt` and prints furniture that overlaps a lane or another object. |
| `?dbg=raw` | Skips the camera body. |
| `?relink=0` or `?relink=1` | Turns the build-twice shader warm-up off or on. |
| `?cold=<word>` | Makes every shader new to the browser's cache. |
| `?mp=` | Pixel cap, in megapixels. |
| `?msaa=` | Multisampling. |
| `?vsteps=` | Fog steps. |
| `?lod=` | Distance at which boxes are drawn as flat panels. |
| `?taa=0` | Draws each frame alone and unshifted. `?capture=1&taa=1` runs the live path inside a capture. |
| `?scale=` | Holds the scene at that share of the picture's size. |
| `?vr-stats` | In a headset, shows the frame time, the level, and anything drawn between the eyes. |
| `?vr=enter` | Offers the VR card at once. |

[`references/camera.md`](references/camera.md) lists the rest of the camera switches (`?keep=`, `?grain=0`, and the capture path). [`references/performance.md`](references/performance.md) uses `?capture=1&taa=1&dbg=1` when timing a frame by hand.

## Layout

| Path | What it is |
| --- | --- |
| [`SKILL.md`](SKILL.md) | Agent skill instructions. Start here when an agent is adapting the scene. |
| [`template/typhoon-container-terminal/`](template/typhoon-container-terminal/) | The scene: `index.html`, `style.css`, `config.js`, `main.js`, and the yard, lights, weather, camera, and player modules. |
| [`template/_shared/`](template/_shared/) | `stage.js` (the clock), `xr.js` and minified `xr-runtime.js` (VR), `icon.svg`. |
| [`references/`](references/) | Lookdev, lighting, camera, modelling, and performance notes. |
| [`preview/`](preview/) | The offline single-file demo and its third-party notices. |
| [`scripts/dev-server.mjs`](scripts/dev-server.mjs) | The local server `npm run dev` starts. |
| [`scripts/capture.mjs`](scripts/capture.mjs) | Optional poster, MP4, or PNG export from a page you are already serving. |
| [`package.json`](package.json), [`package-lock.json`](package-lock.json) | `three@0.186.1` and the two variable fonts. |

`config.js` is the brief: place, berth, storm, shipping lines, lightning. The other modules are what an agent edits for a new place. [`SKILL.md`](SKILL.md) is the map of which file does what, and the rules that should stay (collision, sixteen textures a shader, invented names).

## Capture

`scripts/capture.mjs` drives `window.__SKILLBAY__.seek(t)` on a page you are already serving and writes a poster, an MP4, or the page's own PNG. It uploads nothing. MP4 export needs `ffmpeg` on `PATH`.

With `npm run dev` already running:

```sh
npm install --no-save playwright@1.58.2
npx playwright@1.58.2 install chromium
node scripts/capture.mjs --url http://127.0.0.1:5173/ --poster 4 --out poster.png
node scripts/capture.mjs --url http://127.0.0.1:5173/ --video 8 --fps 30 --out film.mp4
node scripts/capture.mjs --url http://127.0.0.1:5173/ --export --out artwork.png
```

`node scripts/capture.mjs --help` prints the flags and the exit codes. Needs Node.js 22 or newer.

## Use it as an Agent Skill

Copy this repository into an agent's skills directory and keep the layout, so `SKILL.md` stays at the root of the skill folder:

```sh
mkdir -p ~/.claude/skills
cp -R . ~/.claude/skills/typhoon-container-terminal
```

`SKILL.md` is the entry. The agent reads it first and adapts `template/typhoon-container-terminal/` to the brief you give it. Install paths for other agents are at [skillbay.dev/install](https://skillbay.dev/install). The SkillBay CLI installs the skill without `preview/`. This repository includes `preview/`.

Nothing here runs during installation. Read `scripts/` before you run them.

## License

Code and instructions are [MIT](LICENSE). Copyright (c) 2026 SkillBay (https://skillbay.dev). [`LICENSE.txt`](LICENSE.txt) is the same text; the preview's third-party notices point at that name.

The sample's names, lines, and figures are fictional placeholders.

Third-party software keeps its own license. The full texts for what the offline preview embeds, and for the same libraries the dev server serves, are in [`preview/THIRD-PARTY-NOTICES.txt`](preview/THIRD-PARTY-NOTICES.txt):

- **three.js 0.186.1** is MIT, Copyright © 2010-2026 three.js authors. After `npm install`, the copy you run is `node_modules/three`, and its license is `node_modules/three/LICENSE`.
- **Archivo** (Archivo Variable) is used under the [SIL Open Font License 1.1](https://scripts.sil.org/OFL). Copyright 2020 The Archivo Project Authors (https://github.com/Omnibus-Type/Archivo). The files the server serves come from `@fontsource-variable/archivo`. Its `LICENSE` is in that package after install.
- **Inter** (Inter Variable) is the UI face and some of the lettering. It is also OFL 1.1. Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter). The package is `@fontsource-variable/inter`.

There is no tracking, no account, and no API key. The page talks only to the origin that served it.

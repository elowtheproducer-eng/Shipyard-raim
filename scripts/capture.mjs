#!/usr/bin/env node
/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// SkillBay capture helper (MIT). Exports a poster PNG, an MP4 or the page's own
// PNG export from a template page you are already serving locally. Run it with
// --help for the flags, examples and exit codes.
//
// The page must use the template's stage.js clock. "?capture=1" is appended so
// the page stops free-running and each frame is rendered exactly by seek(t).
// MP4 export needs ffmpeg on PATH. This script never uploads anything.
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const PLAYWRIGHT = "1.58.2";
const USAGE = `Usage: node scripts/capture.mjs --url <page> [--poster <s> | --video <s> | --export] [options]

Captures a template page that you are already serving locally. Nothing is
uploaded.

Modes (one at most; without one, --poster 0):
  --poster <seconds>  a PNG of the frame at that time
  --video <seconds>   an MP4 of that length (needs ffmpeg on PATH)
  --export            the PNG that the page's own export makes

Options:
  --url <url>         the http(s) page to capture (required)
  --out <file>        output file (default poster.png, film.mp4 or artwork.png)
  --size <WxH>        viewport in CSS pixels (default 1280x720)
  --fps <n>           frames per second for --video (default 30)
  -h, --help          show this help

Examples:
  node scripts/capture.mjs --url http://localhost:5173/ --poster 4 --out poster.png
  node scripts/capture.mjs --url http://localhost:5173/ --video 8 --fps 30 --out film.mp4
  node scripts/capture.mjs --url http://localhost:5173/ --export --out artwork.png

Needs Node.js 22+ and Playwright ${PLAYWRIGHT} with Chromium:
  npm install --no-save playwright@${PLAYWRIGHT}
  npx playwright@${PLAYWRIGHT} install chromium

Exit codes: 0 file written, 1 capture failed, 2 invalid arguments.
`;

function usageError(message) {
  console.error(
    `capture.mjs: ${message}\nRun node scripts/capture.mjs --help for usage.`,
  );
  process.exit(2);
}

// Every flag is known, and every value is checked, before a browser starts.
const VALUED = new Set(["url", "out", "size", "poster", "video", "fps"]);
const options = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  const name = arg === "-h" ? "help" : arg.startsWith("--") ? arg.slice(2) : "";
  if (name === "help") {
    process.stdout.write(USAGE);
    process.exit(0);
  }
  if (Object.hasOwn(options, name)) usageError(`--${name} is given twice`);
  if (name === "export") options.export = true;
  else if (VALUED.has(name)) {
    const value = argv[++i];
    if (value === undefined || value.startsWith("--"))
      usageError(`--${name} needs a value`);
    options[name] = value;
  } else usageError(`unknown argument ${JSON.stringify(arg)}`);
}

if (!options.url)
  usageError("--url is required, for example --url http://localhost:5173/");
let url;
try {
  url = new URL(options.url);
} catch {
  usageError(`--url is not a URL: ${options.url}`);
}
if (url.protocol !== "http:" && url.protocol !== "https:")
  usageError("--url must be an http:// or https:// page");
url.searchParams.set("capture", "1");
const modes = ["poster", "video", "export"].filter((mode) => options[mode]);
if (modes.length > 1)
  usageError("use only one of --poster, --video and --export");
const mode = modes[0] ?? "poster";
const number = (name, fallback, valid) => {
  const value = Number(options[name] ?? fallback);
  if (!valid(value)) usageError(`--${name} ${options[name]} is out of range`);
  return value;
};
const poster = number("poster", 0, (t) => Number.isFinite(t) && t >= 0);
const duration = number(
  "video",
  1,
  (t) => Number.isFinite(t) && t > 0 && t <= 600,
);
const fps = number("fps", 30, (n) => Number.isInteger(n) && n >= 1 && n <= 120);
const size = /^(\d{2,4})x(\d{2,4})$/.exec(options.size ?? "1280x720");
if (!size) usageError("--size must look like 1280x720");
const [width, height] = [Number(size[1]), Number(size[2])];
const out =
  options.out ??
  { poster: "poster.png", video: "film.mp4", export: "artwork.png" }[mode];

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  console.error(
    `capture.mjs: Playwright is not installed. Run:\n  npm install --no-save playwright@${PLAYWRIGHT}\n  npx playwright@${PLAYWRIGHT} install chromium`,
  );
  process.exit(1);
}
try {
  const browser = await chromium.launch({
    args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: 1,
    });
    page.on("pageerror", (error) =>
      console.error(`page error: ${error.message}`),
    );
    await page.goto(url.href, { waitUntil: "load" });
    await page.waitForFunction(() => window.__SKILLBAY__?.version === 1, null, {
      timeout: 15000,
    });
    await page.evaluate(() => window.__SKILLBAY__.ready);

    if (mode === "export") {
      const dataUrl = await page.evaluate(() =>
        window.__SKILLBAY__.exportImage(),
      );
      writeFileSync(out, Buffer.from(dataUrl.split(",")[1], "base64"));
    } else if (mode === "video") {
      const ffmpeg = spawn(
        "ffmpeg",
        [
          "-y",
          "-loglevel",
          "error",
          "-f",
          "image2pipe",
          "-framerate",
          String(fps),
          "-c:v",
          "mjpeg",
          "-i",
          "-",
          "-c:v",
          "libx264",
          "-crf",
          "20",
          "-pix_fmt",
          "yuv420p",
          "-movflags",
          "+faststart",
          "-an",
          out,
        ],
        { stdio: ["pipe", "inherit", "inherit"] },
      );
      // A missing or failing ffmpeg stops the frame loop and is reported once.
      let failed = null;
      ffmpeg.stdin.on("error", () => {});
      const finished = new Promise((resolve, reject) => {
        ffmpeg.on("error", (error) =>
          reject(new Error(`ffmpeg could not start: ${error.message}`)),
        );
        ffmpeg.on("close", (code) =>
          code === 0
            ? resolve()
            : reject(new Error(`ffmpeg exited with ${code}`)),
        );
      });
      finished.catch((error) => {
        failed = error;
      });
      for (let frame = 0; frame < Math.round(duration * fps); frame++) {
        if (failed) break;
        await page.evaluate((t) => window.__SKILLBAY__.seek(t), frame / fps);
        const jpeg = await page.screenshot({ type: "jpeg", quality: 94 });
        // Wait for ffmpeg to take more, unless it has already exited.
        if (!ffmpeg.stdin.write(jpeg))
          await Promise.race([
            new Promise((resolve) => ffmpeg.stdin.once("drain", resolve)),
            finished.catch(() => {}),
          ]);
      }
      ffmpeg.stdin.end();
      await finished;
    } else {
      await page.evaluate((t) => window.__SKILLBAY__.seek(t), poster);
      writeFileSync(out, await page.screenshot({ type: "png" }));
    }
    console.log(`Wrote ${out}`);
  } finally {
    await browser.close();
  }
} catch (error) {
  console.error(`capture.mjs: ${error.message}`);
  process.exit(1);
}

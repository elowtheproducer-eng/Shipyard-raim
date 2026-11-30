#!/usr/bin/env node
/*! Typhoon Container Port: Photoreal Chest Cam | MIT License */
// Static server for the unchanged template.
//
//   npm install
//   npm run dev
//
// http://127.0.0.1:5173/ is template/typhoon-container-terminal/index.html.
// The same page is also at /template/typhoon-container-terminal/.
// /vendor/three/ is three@0.186.1 (build/ at the root, examples/jsm/ at addons/).
// /vendor/fonts/ is Archivo Variable and Inter Variable from the fontsource
// packages named in package.json. Scene modules are not rewritten.

import { createReadStream } from "node:fs";
import { access, readFile, realpath, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const sceneDir = join(root, "template", "typhoon-container-terminal");
const sharedDir = join(root, "template", "_shared");
const templateDir = join(root, "template");
const threeBuild = join(root, "node_modules", "three", "build");
const threeAddons = join(root, "node_modules", "three", "examples", "jsm");
const fontFiles = [
  join(root, "node_modules", "@fontsource-variable", "archivo", "files"),
  join(root, "node_modules", "@fontsource-variable", "inter", "files"),
];
const fontStyles = [
  join(root, "node_modules", "@fontsource-variable", "archivo", "wdth.css"),
  join(root, "node_modules", "@fontsource-variable", "archivo", "wdth-italic.css"),
  join(root, "node_modules", "@fontsource-variable", "inter", "wght.css"),
  join(root, "node_modules", "@fontsource-variable", "inter", "wght-italic.css"),
];

const PORT = Number(process.env.PORT || 5173);
const HOSTS = (process.env.HOST ? [process.env.HOST] : ["127.0.0.1", "::1"]).filter(
  (host, index, list) => list.indexOf(host) === index,
);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
};

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error("dev-server: PORT must be an integer from 1 to 65535");
  process.exit(1);
}

const required = [
  join(threeBuild, "three.module.js"),
  join(threeBuild, "three.core.js"),
  join(threeAddons, "utils", "BufferGeometryUtils.js"),
  join(threeAddons, "geometries", "RoundedBoxGeometry.js"),
  ...fontStyles,
  join(fontFiles[0], "archivo-latin-wdth-normal.woff2"),
  join(fontFiles[0], "archivo-latin-wdth-italic.woff2"),
  join(fontFiles[1], "inter-latin-wght-normal.woff2"),
  join(fontFiles[1], "inter-latin-wght-italic.woff2"),
];
for (const file of required) {
  try {
    await access(file);
  } catch {
    console.error(`dev-server: missing ${file}\nRun npm install from the repository root.`);
    process.exit(1);
  }
}

const fontCss =
  "/* Archivo Variable (@fontsource-variable/archivo, width and weight) and\n" +
  "   Inter Variable (@fontsource-variable/inter, weight). SIL Open Font License 1.1.\n" +
  "   Notices: preview/THIRD-PARTY-NOTICES.txt and each package's LICENSE. */\n" +
  (
    await Promise.all(fontStyles.map((file) => readFile(file, "utf8")))
  )
    .join("\n")
    .replaceAll("url(./files/", "url(/vendor/fonts/files/");

function inside(base, file) {
  const rootPath = base.endsWith(sep) ? base : base + sep;
  return file === base || file.startsWith(rootPath);
}

function partsOf(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  const parts = decoded.split("/").filter((part) => part.length > 0);
  if (parts.some((part) => part === "." || part === "..")) return null;
  return parts;
}

async function fileIn(base, parts) {
  const abs = join(base, ...parts);
  if (!inside(base, abs)) return null;
  let st;
  try {
    st = await stat(abs);
  } catch {
    return null;
  }
  const candidate = st.isDirectory() ? join(abs, "index.html") : abs;
  if (candidate !== abs) {
    try {
      if (!(await stat(candidate)).isFile()) return null;
    } catch {
      return null;
    }
  } else if (!st.isFile()) return null;
  let real;
  try {
    real = await realpath(candidate);
  } catch {
    return null;
  }
  const realBase = await realpath(base);
  return inside(realBase, real) ? real : null;
}

async function fontFile(name) {
  if (!/^[\w.+-]+\.woff2$/.test(name)) return null;
  for (const dir of fontFiles) {
    const found = await fileIn(dir, [name]);
    if (found) return found;
  }
  return null;
}

async function resolvePath(parts) {
  if (parts.length === 0) return fileIn(sceneDir, ["index.html"]);
  if (parts[0] === "node_modules" || parts[0] === ".git" || parts.some((part) => part.startsWith(".")))
    return null;
  if (parts[0] === "vendor" && parts[1] === "three") {
    if (parts[2] === "addons") return fileIn(threeAddons, parts.slice(3));
    return fileIn(threeBuild, parts.slice(2));
  }
  if (parts[0] === "vendor" && parts[1] === "fonts") {
    if (parts.length === 3 && parts[2] === "fonts.css") return { css: fontCss };
    if (parts.length === 4 && parts[2] === "files") {
      const file = await fontFile(parts[3]);
      return file;
    }
    return null;
  }
  if (parts[0] === "_shared") return fileIn(sharedDir, parts.slice(1));
  if (parts[0] === "template") return fileIn(templateDir, parts.slice(1));
  return (await fileIn(sceneDir, parts)) ?? (await fileIn(root, parts));
}

function send(res, status, body, type, method) {
  const payload = Buffer.from(body);
  res.writeHead(status, {
    "Content-Type": type,
    "Content-Length": payload.length,
    "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(method === "HEAD" ? undefined : payload);
}

function onRequest(req, res) {
  const method = req.method || "GET";
  if (method !== "GET" && method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" });
    res.end();
    return;
  }
  const url = new URL(req.url || "/", "http://127.0.0.1");
  const parts = partsOf(url.pathname);
  if (!parts) {
    send(res, 400, "Bad request\n", "text/plain; charset=utf-8", method);
    return;
  }
  resolvePath(parts)
    .then((found) => {
      if (!found) {
        send(res, 404, "Not found\n", "text/plain; charset=utf-8", method);
        return;
      }
      if (typeof found === "object" && found.css) {
        send(res, 200, found.css, "text/css; charset=utf-8", method);
        return;
      }
      stat(found)
        .then((st) => {
          const type = TYPES[extname(found).toLowerCase()] || "application/octet-stream";
          res.writeHead(200, {
            "Content-Type": type,
            "Content-Length": st.size,
            "Cache-Control": "no-cache",
            "X-Content-Type-Options": "nosniff",
          });
          if (method === "HEAD") {
            res.end();
            return;
          }
          createReadStream(found)
            .on("error", () => {
              if (!res.headersSent) send(res, 500, "Read error\n", "text/plain; charset=utf-8", method);
              else res.destroy();
            })
            .pipe(res);
        })
        .catch(() => send(res, 404, "Not found\n", "text/plain; charset=utf-8", method));
    })
    .catch((error) => {
      console.error(error);
      if (!res.headersSent) send(res, 500, "Server error\n", "text/plain; charset=utf-8", method);
    });
}

const servers = [];
for (const host of HOSTS) {
  try {
    const server = createServer(onRequest);
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(PORT, host, () => {
        server.off("error", reject);
        resolve();
      });
    });
    servers.push(server);
  } catch (error) {
    if (host === "::1" && !process.env.HOST) continue;
    console.error(`dev-server: ${host}:${PORT} ${error.message}`);
    process.exit(1);
  }
}
if (servers.length === 0) {
  console.error("dev-server: could not listen");
  process.exit(1);
}

const shown = servers.map((server) => {
  const address = server.address();
  const host = address.family === "IPv6" ? `[${address.address}]` : address.address;
  return `http://${host}:${address.port}/`;
});
console.log("Typhoon Container Terminal");
for (const url of shown) console.log(`  ${url}`);
console.log("  same scene at /template/typhoon-container-terminal/");

// Local, read-only gallery. Only checked-in packs may be previewed. No URL or path imports.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";

const root = fileURLToPath(new URL("../src/renderer/atlas/", import.meta.url));
const origin = "http://127.0.0.1:43220";
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".json": "application/json" };

export function settingsFor(game, query) {
  const skin = query.get("skin");
  const params = {};
  for (const p of game.params) {
    const value = Number(query.get(p.id) || p.default);
    const clamped = Number.isFinite(value) ? Math.max(p.min, Math.min(value, p.max)) : p.default;
    params[p.id] = Number((p.min + Math.round((clamped - p.min) / p.step) * p.step).toFixed(6));
  }
  return { skin: game.skins.some(s => s.id === skin) ? skin : "original", params };
}

export function remix(game, files, query) {
  const { skin, params } = settingsFor(game, query);
  const output = { ...files };
  if (game.id === "2048") {
    const source = strFromU8(files["js/game_manager.js"]);
    const pattern = /this\.startTiles\s*=\s*2;/;
    if (!pattern.test(source)) throw new Error("Missing startTiles adapter");
    output["js/game_manager.js"] = strToU8(source.replace(pattern, "this.startTiles = " + params.startTiles + ";"));
  } else {
    const html = strFromU8(files["index.html"]);
    const marker = "new URLSearchParams(location.search)";
    if (!html.includes(marker)) throw new Error("Missing OpenGame adapter");
    const defaults = new URLSearchParams({ skin, ...params }).toString();
    output["index.html"] = strToU8(html.replaceAll(marker, "new URLSearchParams(" + JSON.stringify(defaults) + ")"));
  }
  output["atlas.json"] = strToU8(JSON.stringify({ version: 1, template: game.id, source: game.source, skin, params }, null, 2));
  output["ATLAS.md"] = strToU8([
    "# " + game.title, "Source: " + game.source, "Modified by Atlas Game Studio. Keep the source attribution and license files.",
    "Run index.html on a local HTTP server. The chosen defaults are already applied to the game files.",
    "Settings recorded at creation: " + JSON.stringify({ skin, params }),
    game.id === "2048" ? "Edit startTiles in js/game_manager.js." : "Edit the OpenGame adapter defaults in index.html. Live tuning accepts og-tune messages.",
  ].join("\n\n"));
  return output;
}

export function atlasServer() {
  const games = JSON.parse(readFileSync(resolve(root, "packs/manifest.json"), "utf8"));
  let current;
  function entries(game) {
    if (current?.id !== game.id) current = { id: game.id, files: unzipSync(readFileSync(resolve(root, "packs", game.id + ".zip"))) };
    return current.files;
  }
  return createServer((req, res) => {
    const finish = (code, body, type = "text/plain") => {
      res.writeHead(code, { "Content-Type": type, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" });
      res.end(body);
    };
    if (req.headers.host !== "127.0.0.1:43230" || req.method !== "GET") return finish(403, "Forbidden");
    res.setHeader("Access-Control-Allow-Origin", origin);
    try {
      const url = new URL(req.url, origin);
      if (url.pathname === "/templates") return finish(200, JSON.stringify(games), types[".json"]);
      if (url.pathname === "/catalog") return finish(200, readFileSync(resolve(root, "catalog.json")), types[".json"]);
      const [, action, id, ...parts] = decodeURIComponent(url.pathname).split("/");
      const game = games.find(g => g.id === id);
      if (!game) return finish(404, "Unknown template");
      if (action === "cover") return finish(200, readFileSync(resolve(root, "packs", id + ".webp")), types[".webp"]);
      if (action === "export") {
        if (req.headers.origin !== origin) return finish(403, "Forbidden");
        const files = remix(game, entries(game), url.searchParams);
        return finish(200, zipSync(files, { level: 1 }), "application/zip");
      }
      const path = parts.join("/");
      if (action !== "play" || !Object.hasOwn(entries(game), path)) return finish(404, "Missing file");
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data:; frame-ancestors " + origin + "; base-uri 'none'; form-action 'none'");
      let data = entries(game)[path];
      if (id === "2048" && path === "index.html") {
        const { params } = settingsFor(game, url.searchParams);
        data = strToU8(strFromU8(data).replace("js/game_manager.js", "js/game_manager.js?startTiles=" + params.startTiles));
      }
      if (id === "2048" && path === "js/game_manager.js") data = remix(game, entries(game), url.searchParams)[path];
      return finish(200, data, types[extname(path)] || "application/octet-stream");
    } catch (error) {
      console.error(error);
      return finish(500, "Atlas pack unavailable");
    }
  });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  atlasServer().listen(43230, "127.0.0.1", () => console.log("Atlas previews ready on 43230"));
}

// Local gallery. Only pinned recipes and bundled packs are accepted.
import { createServer } from "node:http";
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";

import { analyzeParams } from "./atlas-ai.mjs";
import { applyParams, extractParams } from "./atlas-extract.mjs";
import { fingerprint, restore } from "./atlas-import.mjs";

const root = fileURLToPath(new URL("../src/renderer/atlas/", import.meta.url));

const types = {
  ".mjs": "text/javascript",
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".wav": "audio/wav",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".json": "application/json",
};

export function settingsFor(game, query) {
  const skin = query.get("skin");
  const params = {};
  for (const p of game.params) {
    const value = Number(query.get(p.id) || p.default);
    const clamped = Number.isFinite(value)
      ? Math.max(p.min, Math.min(value, p.max))
      : p.default;
    params[p.id] = Number(
      (p.min + Math.round((clamped - p.min) / p.step) * p.step).toFixed(6),
    );
  }
  return {
    skin: game.skins.some((s) => s.id === skin) ? skin : "original",
    params,
  };
}

export function remix(game, files, query) {
  const { skin, params } = settingsFor(game, query);
  const output = { ...files };
  if (game.digest) {
    Object.assign(output, applyParams(files, game.params, params));
  } else if (game.id === "2048") {
    const source = strFromU8(files["js/game_manager.js"]);
    const pattern = /this\.startTiles\s*=\s*2;/;
    if (!pattern.test(source)) throw new Error("Missing startTiles adapter");
    output["js/game_manager.js"] = strToU8(
      source.replace(pattern, "this.startTiles = " + params.startTiles + ";"),
    );
  } else {
    const html = strFromU8(files["index.html"]);
    const marker = "new URLSearchParams(location.search)";
    if (!html.includes(marker)) throw new Error("Missing OpenGame adapter");
    const defaults = new URLSearchParams({ skin, ...params }).toString();
    output["index.html"] = strToU8(
      html.replaceAll(
        marker,
        "new URLSearchParams(" + JSON.stringify(defaults) + ")",
      ),
    );
  }
  output["atlas.json"] = strToU8(
    JSON.stringify(
      {
        version: game.digest ? 2 : 1,
        digest: game.digest,
        model: game.model,
        bindings: game.digest ? game.params : undefined,
        template: game.id,
        source: game.source,
        skin,
        params,
      },
      null,
      2,
    ),
  );
  output["ATLAS.md"] = strToU8(
    [
      "# " + game.title,
      "Source: " + game.source,
      "Modified by Atlas Game Studio. Keep the source attribution and license files.",
      "Run index.html on a local HTTP server. The chosen defaults are already applied to the game files.",
      "Settings recorded at creation: " + JSON.stringify({ skin, params }),
      game.digest
        ? "Numeric edits are listed in atlas.json (original source offsets). Review code and asset rights before distribution."
        : game.id === "2048"
          ? "Edit startTiles in js/game_manager.js."
          : "Edit the OpenGame adapter defaults in index.html. Live tuning accepts og-tune messages.",
    ].join("\n\n"),
  );
  return output;
}

// Games run in an opaque iframe. Storage exists only for the lifetime of a preview.
const storage = `<script>(()=>{for(const key of ["localStorage","sessionStorage"]){
const data=Object.create(null);Object.defineProperty(window,key,{value:new Proxy(data,{get:(d,k)=>({
getItem:x=>d[x]??null,setItem:(x,v)=>{d[x]=String(v)},removeItem:x=>{delete d[x]},
clear:()=>Object.keys(d).forEach(x=>delete d[x]),key:i=>Object.keys(d)[i]??null,length:Object.keys(d).length
})[k]??d[k]})})}})()</script>`;

export function atlasServer({
  review,
  port = 43230,
  origin = "http://127.0.0.1:43220",
} = {}) {
  const games = review
    ? JSON.parse(readFileSync(resolve(review, "stage.json")))
    : [
        ...JSON.parse(readFileSync(resolve(root, "packs/manifest.json"))),
        ...JSON.parse(readFileSync(resolve(root, "generated.json"))),
      ];
  const cache = review
    ? resolve(review, "stage")
    : resolve(".data/atlas-packs");
  const location = (game) =>
    resolve(game.digest ? cache : resolve(root, "packs"), game.id + ".zip");
  for (const g of games)
    if (g.digest) g.cover = existsSync(resolve(cache, g.id + ".webp"));
  const pending = new Map();
  let analyzing = false;
  let current;
  function entries(game) {
    if (current?.id !== game.id) {
      const files = unzipSync(readFileSync(location(game)));
      if (game.digest && fingerprint(files) !== game.digest)
        throw Error("Invalid cache");
      current = { id: game.id, files };
    }
    return current.files;
  }
  async function prepare(game) {
    if (existsSync(location(game))) {
      try {
        entries(game);
        return;
      } catch {
        /* restore invalid cache */
      }
    }
    const pack = await restore(game);
    mkdirSync(cache, { recursive: true });
    writeFileSync(location(game), zipSync(pack, { level: 1 }));
  }
  return createServer(async (req, res) => {
    const finish = (code, body, type = "text/plain") => {
      res.writeHead(code, {
        "Content-Type": type,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      });
      res.end(body);
    };
    if (req.headers.host !== "127.0.0.1:" + port)
      return finish(403, "Forbidden");
    res.setHeader("Access-Control-Allow-Origin", origin);
    try {
      const url = new URL(req.url, origin);
      if (req.method === "POST" && req.headers.origin === origin && !review) {
        const target = games.find(
          (g) => g.digest && url.pathname === "/analyze/" + g.id,
        );
        if (target) {
          if (analyzing) return finish(429, "Local analysis busy");
          analyzing = true;
          try {
            const ids = new Set(target.params.map((p) => p.id));
            const input = extractParams(entries(target))
              .filter((p) => ids.has(p.id))
              .slice(0, 4);
            const result = await analyzeParams(
              target,
              input.map((p, i) => ({ ...p, id: "p" + i })),
              { timeoutMs: 30000 },
            );
            const picks = result.params.map((p) => ({
              id: input[Number(p.id.slice(1))].id,
              label: p.label,
              zh: p.zh,
            }));
            return finish(
              200,
              JSON.stringify({ model: result.model, picks }),
              types[".json"],
            );
          } finally {
            analyzing = false;
          }
        }
        const game = games.find(
          (g) => g.digest && url.pathname === "/prepare/" + g.id,
        );
        if (!game) return finish(404, "Unknown template");
        if (!pending.has(game.id))
          pending.set(
            game.id,
            prepare(game).finally(() => pending.delete(game.id)),
          );
        await pending.get(game.id);
        return finish(200, "Ready");
      }
      if (req.method !== "GET") return finish(403, "Forbidden");
      if (review && url.pathname === "/review")
        return finish(
          200,
          "<!doctype html><style>*{margin:0;border:0}iframe{width:100vw;height:100vh;display:block}</style>",
          types[".html"],
        );
      if (url.pathname === "/templates")
        return finish(200, JSON.stringify(games), types[".json"]);
      if (url.pathname === "/catalog")
        return finish(
          200,
          readFileSync(resolve(root, "catalog.json")),
          types[".json"],
        );
      const [, action, id, ...parts] = decodeURIComponent(url.pathname).split(
        "/",
      );
      const game = games.find((g) => g.id === id);
      if (!game) return finish(404, "Unknown template");
      if (action === "cover")
        return finish(
          200,
          readFileSync(
            resolve(game.digest ? cache : resolve(root, "packs"), id + ".webp"),
          ),
          types[".webp"],
        );
      if (action === "export") {
        if (req.headers.origin !== origin) return finish(403, "Forbidden");
        const files = remix(game, entries(game), url.searchParams);
        return finish(200, zipSync(files, { level: 1 }), "application/zip");
      }
      const preset = game.digest ? parts.shift() : null;
      const path = parts.join("/");
      if (action !== "play" || !Object.hasOwn(entries(game), path))
        return finish(404, "Missing file");
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader(
        "Content-Security-Policy",
        "sandbox allow-scripts; default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data:; frame-ancestors " +
          origin +
          "; base-uri 'none'; form-action 'none'",
      );
      let data = entries(game)[path];
      if (game.digest) {
        if (current.preset !== preset) {
          const { params } = settingsFor(game, new URLSearchParams(preset));
          current.modified = applyParams(current.files, game.params, params);
          current.preset = preset;
        }
        data = current.modified[path];
        if (path === "index.html")
          data = strToU8(
            strFromU8(data).replace(/<script\b/i, storage + "<script"),
          );
      }
      if (id === "2048" && path === "index.html") {
        const { params } = settingsFor(game, url.searchParams);
        data = strToU8(
          strFromU8(data).replace(
            "js/game_manager.js",
            "js/game_manager.js?startTiles=" + params.startTiles,
          ),
        );
      }
      if (id === "2048" && path === "js/game_manager.js")
        data = remix(game, entries(game), url.searchParams)[path];
      return finish(
        200,
        data,
        types[extname(path)] || "application/octet-stream",
      );
    } catch (error) {
      console.error(error);
      return finish(500, "Atlas pack unavailable");
    }
  });
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  atlasServer().listen(43230, "127.0.0.1", () =>
    console.log("Atlas previews ready on 43230"),
  );
}

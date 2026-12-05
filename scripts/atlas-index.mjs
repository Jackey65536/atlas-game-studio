import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_ATLAS_ROOT = resolve(ROOT, "..", "..", "game-source-atlas");
const OUTPUT = join(ROOT, "src", "renderer", "atlas", "catalog.json");
const SOURCE = "https://github.com/Jackey65536/game-source-atlas";

// Keep this aligned with game-source-atlas/scripts/search.py. Each file is
// structured game data, rather than a rendered Markdown catalog.
const DATASETS = [
  "engine-projects.jsonl",
  "games.jsonl",
  "more-repos.jsonl",
  "platform-games.jsonl",
  "jam-games.jsonl",
  "collection-games.jsonl",
  "community-games.jsonl",
  "multilingual-games.jsonl",
  "cross-games.jsonl",
  "sf-games.jsonl",
  "crate-games.jsonl",
  "ifarchive-games.jsonl",
  "distro-games.jsonl",
  "flathub-games.jsonl",
  "jam-catalog-games.jsonl",
  "wikidata-games.jsonl",
];

const ENGINE_TAGS = new Map([
  ["bevy", "Bevy"],
  ["cocos", "Cocos"],
  ["defold", "Defold"],
  ["ebitengine", "Ebitengine"],
  ["flutter", "Flutter"],
  ["godot", "Godot"],
  ["libgdx", "libGDX"],
  ["love2d", "LÖVE"],
  ["phaser", "Phaser"],
  ["pygame", "Pygame"],
  ["raylib", "raylib"],
  ["ren'py", "Ren'Py"],
  ["renpy", "Ren'Py"],
  ["spritekit", "SpriteKit"],
  ["unity", "Unity"],
  ["unreal", "Unreal Engine"],
  ["unreal engine", "Unreal Engine"],
]);

function text(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .replace(/&#(x[\da-f]+|\d+);/gi, (_, code) => String.fromCodePoint(Number(code.startsWith("x") ? `0${code}` : code)))
    .replace(/&(amp|apos|gt|lt|quot);/gi, (_, name) => ({ amp: "&", apos: "'", gt: ">", lt: "<", quot: '"' })[name.toLowerCase()])
    .replace(/<[^>]*>|[<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function unique(values) {
  const result = new Map();
  for (const value of values) {
    const clean = text(value);
    if (clean) result.set(clean.toLowerCase(), clean);
  }
  return [...result.values()].sort(compare);
}

function compare(left, right) {
  const a = left.toLowerCase();
  const b = right.toLowerCase();
  return a === b ? (left === right ? 0 : left < right ? -1 : 1) : a < b ? -1 : 1;
}

function canonicalUrl(value) {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Invalid source protocol");
  url.hostname = url.hostname.toLowerCase();
  url.hash = "";
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  if (url.hostname === "github.com" || url.hostname === "codeberg.org") {
    const parts = url.pathname.slice(1).split("/");
    if (parts.length >= 2) {
      parts[0] = parts[0].toLowerCase();
      parts[1] = parts[1].toLowerCase();
      url.pathname = `/${parts.join("/")}`;
    }
  }
  return url.toString();
}

function readJsonl(file) {
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
}

function records(atlasRoot) {
  const data = join(atlasRoot, "data");
  const examples = JSON.parse(readFileSync(join(data, "catalogs.json"), "utf8"));
  const rows = examples.flatMap((catalog) =>
    catalog.examples.map((example) => ({
      ...example,
      source_url: example.source_url,
      tags: [...(catalog.tags ?? []), ...(example.tags ?? [])],
      sources: [catalog.repo],
    })),
  );
  for (const file of DATASETS) rows.push(...readJsonl(join(data, file)));
  return rows;
}

function engine(row) {
  const explicit = unique(row.engines ?? []);
  if (explicit.length) return explicit.join(", ");
  const tags = new Set((row.tags ?? []).map((tag) => text(tag).toLowerCase()));
  if (tags.has("cocos") && tags.has("creator")) return "Cocos Creator";
  return unique((row.tags ?? []).map((tag) => ENGINE_TAGS.get(text(tag).toLowerCase()) ?? "")).join(", ");
}

function merge(row, current) {
  const names = unique([current.name, row.name]);
  const tags = unique([...current.genre.split(" · ").filter(Boolean), ...(row.tags ?? [])]);
  const keywords = unique([
    ...current.keywords.split(" · ").filter(Boolean),
    ...names,
    ...(row.tags ?? []),
    ...(row.platforms ?? []),
    ...(row.languages ?? []),
    ...(row.sources ?? []),
  ]);
  const engines = unique([current.engine, engine(row)]);
  const licenses = unique([current.license, row.license_id]);
  return {
    name: names[0] || "",
    url: current.url,
    engine: engines.join(" · "),
    genre: tags.join(" · "),
    license: licenses.join(" · "),
    keywords: keywords.join(" · "),
  };
}

function item(row) {
  const tags = unique(row.tags ?? []);
  return {
    name: text(row.name),
    url: canonicalUrl(text(row.source_url)),
    engine: engine(row),
    genre: tags.join(" · "),
    license: text(row.license_id),
    keywords: unique([row.name, ...(row.tags ?? []), ...(row.platforms ?? []), ...(row.languages ?? []), ...(row.sources ?? [])]).join(" · "),
  };
}

function atlasRevision(atlasRoot) {
  return execFileSync("git", ["-C", atlasRoot, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
}

export function buildIndex(atlasRoot = DEFAULT_ATLAS_ROOT) {
  const indexed = new Map();
  for (const row of records(atlasRoot)) {
    if (!text(row.name) || !text(row.source_url)) continue;
    const value = item(row);
    indexed.set(value.url, indexed.has(value.url) ? merge(row, indexed.get(value.url)) : value);
  }
  const items = [...indexed.values()].sort((a, b) => compare(a.name, b.name) || compare(a.url, b.url));
  return { revision: atlasRevision(atlasRoot), source: SOURCE, items };
}

export function writeIndex(atlasRoot = DEFAULT_ATLAS_ROOT, output = OUTPUT) {
  const index = buildIndex(atlasRoot);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(index)}\n`);
  return index;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const index = writeIndex(process.argv[2] ? resolve(process.argv[2]) : DEFAULT_ATLAS_ROOT);
  process.stdout.write(`${index.items.length} Atlas items\n`);
}

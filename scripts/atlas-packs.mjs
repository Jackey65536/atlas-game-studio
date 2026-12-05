import { execFileSync } from "node:child_process";
import { createWriteStream } from "node:fs";
import { access, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import yazl from "yazl";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packsRoot = join(root, "src", "renderer", "atlas", "packs");
const openGameRoot = process.argv[2] ? resolve(process.argv[2]) : resolve(root, "..", "OpenGame");
const templatesRoot = join(openGameRoot, "templates", "games");
const openGameLicense = join(openGameRoot, "LICENSE");
const evidenceRoot = resolve(root, "..", "evidence", "ohmygame");
const original2048 = process.argv[3] ? resolve(process.argv[3]) : join(evidenceRoot, "Atlas-2048.zip");
const openGameRevision = "657f4934bb5c8408c88598537e74e14dac46d016";
const original2048Revision = "478b6ec346e3787f589e4af751378d06ded4cbbc";
const openGameSource = "https://github.com/nexu-io/OpenGame";
const original2048Source = "https://github.com/gabrielecirulli/2048";

const templateIds = [
  "lantern-hop",
  "comet-guard",
  "gate-legion",
  "glyph-garden",
  "lane-turret",
  "neon-drift",
  "pin-rescue",
  "slime-swell",
  "stack-the-moon",
];

const textExtensions = new Set([".css", ".html", ".htm", ".js", ".json", ".mjs", ".svg"]);
const remoteUrl = /(?:https?:)?\/\//i;
const remoteLoader = /<(?:script|img|audio|video|source|iframe|link)\b[^>]*\b(?:src|href)\s*=\s*["']\s*(?:https?:)?\/\//i;
const remoteCss = /url\(\s*["']?\s*(?:https?:)?\/\//i;

function fail(message) {
  throw new Error(`Atlas pack validation failed: ${message}`);
}

function currentRevision(folder) {
  return execFileSync("git", ["-C", folder, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
}

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function archivePath(path) {
  return path.split(sep).join("/");
}

async function filesIn(folder) {
  const files = [];
  async function visit(current) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const file = join(current, entry.name);
      if (entry.isSymbolicLink()) fail(`symbolic link is not allowed: ${file}`);
      if (entry.isDirectory()) await visit(file);
      else if (entry.isFile()) files.push(file);
      else fail(`unsupported source entry: ${file}`);
    }
  }
  await visit(folder);
  return files.sort();
}

function asPackRelative(base, file) {
  const result = relative(base, file);
  if (!result || result.startsWith("..") || result.includes(`..${sep}`)) fail(`invalid pack path: ${file}`);
  return archivePath(result);
}

async function validateNoRemoteLoaders(folder) {
  for (const file of await filesIn(folder)) {
    const extension = file.slice(file.lastIndexOf(".")).toLowerCase();
    if (!textExtensions.has(extension)) continue;
    const content = await readFile(file, "utf8");
    if (remoteLoader.test(content) || remoteCss.test(content)) fail(`remote resource loader in ${file}`);
    if (extension !== ".html" && remoteUrl.test(content)) fail(`remote URL in executable/resource data: ${file}`);
  }
}

async function validateTemplate(id) {
  const folder = join(templatesRoot, id);
  const definitionPath = join(folder, "game.json");
  if (!(await exists(join(folder, "index.html")))) fail(`${id} has no root index.html`);
  if (!(await exists(join(folder, "cover.webp")))) fail(`${id} has no cover.webp`);
  const game = JSON.parse(await readFile(definitionPath, "utf8"));
  if (game.id !== id || game.entry !== "index.html") fail(`${id} has unexpected game metadata`);
  if (!Array.isArray(game.remix?.skins) || !game.remix.skins.length) fail(`${id} has no remix skins`);
  if (!Array.isArray(game.remix?.params)) fail(`${id} has no remix parameters`);

  for (const skin of game.remix.skins) {
    if (!skin.id || !skin.name) fail(`${id} has invalid skin metadata`);
    for (const asset of [skin.thumb, skin.hero, ...(skin.heroes ?? []).map((hero) => hero.src)]) {
      if (!asset || !(await exists(join(folder, asset)))) fail(`${id} is missing a skin asset: ${asset}`);
    }
  }
  for (const parameter of game.remix.params) {
    if (![parameter.id, parameter.label, parameter.min, parameter.max, parameter.step, parameter.default].every((value) => value !== undefined)) {
      fail(`${id} has incomplete parameter metadata`);
    }
  }
  await validateNoRemoteLoaders(folder);
  return { folder, game };
}

function writeZip(destination, entries) {
  return new Promise((resolveZip, rejectZip) => {
    const zip = new yazl.ZipFile();
    const output = createWriteStream(destination);
    output.on("close", resolveZip);
    output.on("error", rejectZip);
    zip.outputStream.on("error", rejectZip).pipe(output);
    for (const entry of entries) zip.addFile(entry.source, entry.path);
    zip.end();
  });
}

async function packageTemplate(id, folder, staging) {
  const entries = (await filesIn(folder)).map((file) => ({ source: file, path: asPackRelative(folder, file) }));
  entries.push({ source: openGameLicense, path: "LICENSE" });
  await writeZip(join(staging, `${id}.zip`), entries);
}

function archiveMembers(archive) {
  return execFileSync("unzip", ["-Z1", archive], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
}

async function package2048(staging) {
  const members = archiveMembers(original2048);
  if (members.some((member) => member.startsWith("/") || member.split("/").includes(".."))) fail("2048 archive has an unsafe path");
  if (!members.includes("2048-main/index.html") || !members.includes("2048-main/LICENSE.txt")) fail("2048 archive does not have its expected root files");
  const comment = execFileSync("unzip", ["-z", original2048], { encoding: "utf8" });
  if (!comment.includes(original2048Revision)) fail("2048 archive revision does not match its approved source");

  const extract = await mkdtemp(join(tmpdir(), "atlas-2048-"));
  try {
    execFileSync("unzip", ["-q", original2048, "-d", extract]);
    const source = join(extract, "2048-main");
    const entries = (await filesIn(source)).map((file) => ({ source: file, path: asPackRelative(source, file) }));
    await writeZip(join(staging, "2048.zip"), entries);
  } finally {
    await rm(extract, { recursive: true, force: true });
  }
}

function manifestEntry(game) {
  return {
    id: game.id,
    title: game.title,
    zh: game.i18n?.["zh-CN"]?.title ?? game.title,
    genre: game.genre,
    source: `${openGameSource}/tree/${openGameRevision}/templates/games/${game.id}`,
    params: game.remix.params.map(({ id, label, min, max, step, default: defaultValue }) => ({ id, label, min, max, step, default: defaultValue })),
    skins: game.remix.skins.map(({ id, name }) => ({ id, name })),
  };
}

async function build() {
  if (currentRevision(openGameRoot) !== openGameRevision) fail("OpenGame revision is not the approved fixed source");
  if (!(await exists(openGameLicense))) fail("OpenGame Apache-2.0 license is unavailable");
  if (!(await exists(original2048))) fail("approved original 2048 archive is unavailable");

  const templates = [];
  for (const id of templateIds) templates.push(await validateTemplate(id));

  await mkdir(packsRoot, { recursive: true });
  const staging = await mkdtemp(join(tmpdir(), "atlas-packs-"));
  try {
    for (const { game, folder } of templates) await packageTemplate(game.id, folder, staging);
    await package2048(staging);
    for (const { game, folder } of templates) await writeFile(join(staging, `${game.id}.webp`), await readFile(join(folder, "cover.webp")));

    const manifest = [
      {
        id: "2048",
        title: "2048",
        zh: "2048",
        genre: "puzzle",
        source: `${original2048Source}/tree/${original2048Revision}`,
        params: [{ id: "startTiles", label: "Starting tiles", min: 1, max: 8, step: 1, default: 2 }],
        skins: [],
      },
      ...templates.map(({ game }) => manifestEntry(game)),
    ];
    for (const entry of manifest) await rename(join(staging, `${entry.id}.zip`), join(packsRoot, `${entry.id}.zip`));
    for (const { game } of templates) await rename(join(staging, `${game.id}.webp`), join(packsRoot, `${game.id}.webp`));
    await writeFile(join(packsRoot, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

await build();

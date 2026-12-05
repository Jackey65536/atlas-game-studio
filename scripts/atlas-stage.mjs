import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { zipSync } from "fflate";
import { normalize, fingerprint } from "./atlas-import.mjs";
import { extractParams, applyParams } from "./atlas-extract.mjs";

const dir = resolve(process.argv[2]);
const sources = JSON.parse(readFileSync("src/renderer/atlas/sources.json"));
const stats = {};
mkdirSync(dir + "/stage", { recursive: true });
const games = [];
for (const g of sources) {
  if (!/^web-[a-f0-9]{12}$/.test(g.id)) throw Error("id");
  const file = dir + "/downloads/" + g.id + ".zip";
  try {
    if (!existsSync(file)) throw Error("download");
    const { pack, entry } = normalize(g, readFileSync(file));
    const params = extractParams(pack).filter((p) => {
      try {
        const value = Number(
          (p.default + (p.default < p.max ? p.step : -p.step)).toFixed(6),
        );
        applyParams(pack, [p], { [p.id]: p.default });
        applyParams(pack, [p], { [p.id]: value });
        return value !== p.default;
      } catch {
        return false;
      }
    });
    if (!params.length) throw Error("params");
    const game = {
      ...g,
      entry,
      digest: fingerprint(pack),
      source: g.url + "/tree/" + g.revision,
      genre: "HTML5",
      zh: "",
      skins: [],
      params,
    };
    games.push(game);
    writeFileSync(dir + "/stage/" + g.id + ".zip", zipSync(pack, { level: 1 }));
  } catch (e) {
    stats[e.message] = (stats[e.message] || 0) + 1;
  }
}
writeFileSync(dir + "/stage.json", JSON.stringify(games));
writeFileSync(dir + "/counts.json", JSON.stringify(stats));
console.log(games.length, stats);

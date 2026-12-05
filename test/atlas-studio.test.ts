import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { search, settings, urlFor, type Game, type Reference } from "../src/renderer/atlas/model.js";
// @ts-expect-error The local preview process is a standalone Node entry point.
import { remix, settingsFor } from "../scripts/atlas-server.mjs";

const dir = join(import.meta.dirname, "../src/renderer/atlas/packs");
const games: Game[] = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
it("filters by multiple terms, engine and license together", () => {
  const entries: Reference[] = [{ name: "Puzzle", url: "https://example.org/game", keywords: "益智 Web", engine: "Godot", genre: "puzzle", license: "MIT" }];
  expect(search(entries, "GODOT 益智", "Godot", "MIT")).toEqual(entries);
  expect(search(entries, "Godot 解谜", "", "")).toEqual(entries);
  const defense = [{ ...entries[0]!, genre: "tower-defense" }];
  for (const query of ["タワーディフェンス", "塔防", "tower defense", "타워 디펜스", "défense de tours"]) {
    expect(search(defense, query, "", "")).toEqual(defense);
  }
  expect(search(entries, "Web", "Godot", "GPL")).toEqual([]);
  expect(search(entries, "Web", "Unity", "")).toEqual([]);
});

it("bounds settings and ignores extra keys or unknown skins", () => {
  const game = games.find(g => g.id === "lantern-hop")!;
  const q = new URLSearchParams("speed=999&gravity=NaN&jump=0.77&skin=bad&arbitrary=hello");
  expect(settingsFor(game, q)).toEqual({ skin: "original", params: { speed: 2, gravity: 1, jump: 0.75, gap: 1 } });
  expect(settings(game, { skin: "missing", params: { speed: -2 } })).toEqual(settings(game));
});

it("ships ten editable, attributed packs", () => {
  expect(new Set(games.map(game => game.id)).size).toBe(10);
});
for (const game of games) {
  it("creates a standalone copy without modifying the source " + game.id, () => {
    expect(game.source).toMatch(/^https:\/\/github.com\/.+\/tree\/[0-9a-f]{40}/);
    const original = unzipSync(readFileSync(join(dir, game.id + ".zip")));
    const choices = settings(game);
    choices.skin = game.skins[1]?.id ?? "original";
    const p = game.params[0]!;
    choices.params[p.id] = p.max;
    const copy = remix(game, original, new URL(urlFor(game, choices, "export")).searchParams);
    expect(JSON.parse(strFromU8(copy["atlas.json"]))).toMatchObject(choices);
    expect(original["atlas.json"]).toBeUndefined();
    expect(copy["LICENSE"] ?? copy["LICENSE.txt"]).toBeTruthy();
    if (game.id === "2048") {
      expect(strFromU8(copy["js/game_manager.js"])).toContain("this.startTiles = 8;");
      expect(strFromU8(original["js/game_manager.js"]!)).toMatch(/startTiles\s*= 2;/);
    } else {
      const html = strFromU8(copy["index.html"]);
      expect(html).toContain("skin=" + choices.skin);
      expect(html).toContain(p.id + "=" + p.max);
    }
  });
}

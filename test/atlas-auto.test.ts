import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { strFromU8, strToU8, zipSync } from "fflate";
import { settings, urlFor, type Game } from "../src/renderer/atlas/model.js";
// @ts-expect-error Standalone Node tooling.
import { normalize, fingerprint } from "../scripts/atlas-import.mjs";
// @ts-expect-error Standalone Node tooling.
import { extractParams } from "../scripts/atlas-extract.mjs";
// @ts-expect-error Standalone Node tooling.
import { remix } from "../scripts/atlas-server.mjs";
// @ts-expect-error Standalone Node tooling.
import { rankGames } from "../scripts/atlas-ai.mjs";

const revision = "a".repeat(40);
function fixture(
  license = "Permission is hereby granted, free of charge",
  src = "game.js",
) {
  const root = "test-" + revision + "/";
  const zip = zipSync({
    [root + "LICENSE"]: strToU8(license),
    [root + "src/index.html"]: strToU8('<script src="' + src + '"></script>'),
    [root + "src/game.js"]: strToU8("const jumpSpeed = 4;"),
    [root + "src/.env"]: strToU8("ignore"),
    [root + "src/package.json"]: strToU8("{}"),
    [root + "src/../escape.js"]: strToU8("ignore"),
  });
  zip[zip.length - 2] = 40;
  return new Uint8Array([...zip, ...strToU8(revision)]);
}
const sample = { revision, license: "MIT" };
it("rejects missing provenance, wrong license and remote entry scripts", () => {
  expect(() =>
    normalize({ ...sample, revision: "b".repeat(40) }, fixture()),
  ).toThrow("revision");
  expect(() => normalize(sample, fixture("unknown"))).toThrow("license");
  expect(() =>
    normalize(sample, fixture(undefined, "https://example.org/code.js")),
  ).toThrow("entry");
});
it("uses identical numeric bindings for external preview scripts and exported games", () => {
  const { pack } = normalize(sample, fixture());
  expect(Object.keys(pack).sort()).toEqual([
    "LICENSE",
    "game.js",
    "index.html",
  ]);
  const digest = fingerprint(pack);
  const game = {
    id: "demo",
    title: "Demo",
    zh: "",
    source: "demo",
    genre: "Web",
    skins: [],
    digest,
    params: extractParams(pack),
  };
  const choices = settings(game);
  choices.params[game.params[0].id] = 5;
  const path = new URL(urlFor(game, choices, "play")).pathname;
  const query = new URLSearchParams(decodeURIComponent(path.split("/")[3]!));
  const output = remix(game, pack, query);
  const copy = remix(
    game,
    pack,
    new URL(urlFor(game, choices, "export")).searchParams,
  );
  expect(strFromU8(copy["game.js"])).toBe("const jumpSpeed = 5;");
  expect(copy["game.js"]).toEqual(output["game.js"]);
  expect(fingerprint(pack)).toBe(digest);
  expect(JSON.parse(strFromU8(copy["atlas.json"]))).toMatchObject({
    version: 2,
    digest,
  });
});
it("only accepts model choices from the corresponding game", async () => {
  const game = {
    id: "test",
    title: "Test",
    digest: "digest",
    params: [{ id: "jump", label: "Jump", default: 3 }],
  };
  const reply = (g0: string) => async () =>
    Response.json({ message: { content: JSON.stringify({ g0 }) } });
  expect((await rankGames([game], reply("0")))[0].pick).toBe("jump");
  expect((await rankGames([game], reply("skip")))[0].pick).toBeNull();
  await expect(rankGames([game], reply("1"))).rejects.toThrow();
});
it("ships only pinned, attributed recipes without source excerpts", () => {
  const read = (name: string) =>
    JSON.parse(
      readFileSync(
        new URL("../src/renderer/atlas/" + name + ".json", import.meta.url),
        "utf8",
      ),
    );
  const games: Game[] = read("generated");
  const sources = new Map(
    read("sources").map((g: { id: string; url: string; revision: string }) => [
      g.id,
      g.url + "/tree/" + g.revision,
    ]),
  );
  expect(games.length).toBeGreaterThan(0);
  expect(new Set(games.map((g) => g.id)).size).toBe(games.length);
  for (const game of games) {
    expect(game.source).toBe(sources.get(game.id));
    expect(game.digest).toMatch(/^[a-f0-9]{64}$/);
    expect(game.params.length).toBeGreaterThan(0);
    expect(game.params.some((p) => p.recommended)).toBe(Boolean(game.model));
    expect(
      game.params.every(
        (p) =>
          p.min <= p.default &&
          p.default <= p.max &&
          p.step > 0 &&
          !("context" in p),
      ),
    ).toBe(true);
  }
});

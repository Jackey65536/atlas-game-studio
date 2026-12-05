import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
// @ts-expect-error The dependency-free generator has no type declarations.
import { buildIndex } from "../scripts/atlas-index.mjs";

const atlasRoot = resolve(import.meta.dirname, "..", "..", "..", "game-source-atlas");
const output = join(import.meta.dirname, "..", "src", "renderer", "atlas", "catalog.json");

it("creates a compact, URL-deduplicated index with the original 2048", () => {
  const index = JSON.parse(readFileSync(output, "utf8"));
  expect(index.source).toBe("https://github.com/Jackey65536/game-source-atlas");
  expect(index.revision).toMatch(/^[0-9a-f]{40}$/);
  expect(new Set(index.items.map((item: { url: string }) => item.url)).size).toBe(index.items.length);
  expect(index.items).toContainEqual(expect.objectContaining({
    name: "2048",
    url: "https://github.com/gabrielecirulli/2048",
    genre: expect.stringContaining("official"),
  }));
  for (const item of index.items as Record<string, string>[]) {
    expect(Object.keys(item).sort()).toEqual(["engine", "genre", "keywords", "license", "name", "url"]);
    expect(Object.values(item).every((value) => typeof value === "string" && !/[<>]/.test(value))).toBe(true);
  }
});

it.runIf(existsSync(join(atlasRoot, "data/games.jsonl")))("matches the local Atlas checkout", () => {
  const expected = JSON.stringify(buildIndex(atlasRoot));
  expect(readFileSync(output, "utf8").trim()).toBe(expected);
});

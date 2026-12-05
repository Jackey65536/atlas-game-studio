import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { rankGames } from "./atlas-ai.mjs";
import { screened } from "./atlas-screen.mjs";
const dir = resolve(process.argv[2]);
const file = dir + "/ranked.jsonl";
const done = new Set(
  existsSync(file)
    ? readFileSync(file, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line).digest)
    : [],
);
const queue = screened(dir).filter((g) => !done.has(g.digest));
while (queue.length) {
  const batch = queue.splice(0, 8);
  const rows = await rankGames(batch);
  for (const row of rows) appendFileSync(file, JSON.stringify(row) + "\n");
  console.log(
    "remaining",
    queue.length,
    "picks",
    rows.filter((r) => r.pick).length,
  );
}

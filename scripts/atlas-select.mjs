import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { analyzeParams } from "./atlas-ai.mjs";

const dir = resolve(process.argv[2]);
const path = dir + "/selections.jsonl";
const done = new Set(
  existsSync(path)
    ? readFileSync(path, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((row) => JSON.parse(row).key)
    : [],
);
const games = JSON.parse(readFileSync(dir + "/stage.json"));
const validated = dir + "/checked.jsonl";
for (const g of games) {
  const check = readFileSync(validated, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .findLast((row) => row.id === g.id);
  if (!check?.ok) continue;
  const seen = new Set();
  const params = g.params
    .filter(
      (p) =>
        check.ids.includes(p.id) &&
        /speed|velocity|gravity|lives|health|\bhp\b|time limit|time left|jump|bounce|spawn|enemy|damage|power|force|cooldown|ammo|fuel|level|wave|coin|gold|friction|score|points|duration|timer/i.test(
          p.label,
        ) &&
        !/filter|audio|ramp|timeout|vertex|frequency|shader/i.test(p.label) &&
        !seen.has(p.label) &&
        seen.add(p.label),
    )
    .slice(0, 3);
  if (!params.length) continue;
  const key = g.digest + ":" + params.map((p) => p.id).join(",");
  if (done.has(key)) continue;
  try {
    const result = await analyzeParams(
      g,
      params.map((p, i) => ({ ...p, id: "p" + i })),
      { timeoutMs: 30000 },
    );
    const picks = result.params.map((p) => ({
      id: params[Number(p.id.slice(1))].id,
      label: p.label,
      zh: p.zh,
    }));
    appendFileSync(
      path,
      JSON.stringify({ key, id: g.id, model: result.model, picks }) + "\n",
    );
    console.log(g.id, picks.length);
  } catch (err) {
    console.warn(g.id, err.message);
  }
}

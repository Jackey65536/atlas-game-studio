import { readFileSync, existsSync } from "node:fs";
export const lines = (path) =>
  existsSync(path)
    ? readFileSync(path, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : [];

export function screened(dir) {
  const checks = new Map(
    lines(dir + "/checked.jsonl").map((row) => [row.key, row]),
  );
  const result = [];
  for (const g of JSON.parse(readFileSync(dir + "/stage.json"))) {
    const check = checks.get(
      g.digest + ":" + g.params.map((p) => p.id).join(","),
    );
    if (!check?.ok) continue;
    const seen = new Set();
    const params = g.params
      .filter(
        (p) =>
          check.ids.includes(p.id) &&
          !/debug|tex size|button|tile fix|medal|particle|sprite|point size|border|resolution|buffer|sample|tick rate|aspect|pixel|camera|letter|phrase|palette|texture|^scale$|^size$|^rate$|^time$|^distance$|^range$|^delay$|^duration$|^create enemy|load time|timestamp|seed|fps/i.test(
            p.label,
          ) &&
          !seen.has(p.label) &&
          seen.add(p.label),
      )
      .slice(0, 6);
    if (params.length) result.push({ ...g, params });
  }
  return result;
}

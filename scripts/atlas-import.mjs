import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { unzipSync, strFromU8 } from "fflate";

const licenses = {
  MIT: /permission is hereby granted,? free of charge/i,
  ISC: /permission to use, copy, modify, and.or distribute/i,
  "Apache-2.0": /apache license\s+version 2\.0/i,
  "BSD-2-Clause": /redistribution and use in source and binary forms/i,
  "BSD-3-Clause": /redistribution and use in source and binary forms/i,
  "CC0-1.0": /CC0 1\.0 Universal/i,
};
const notice =
  /^(?:license|licence|copying|copyright|notice|authors|credits|readme)(?:[._-][\w.-]+)?$/i;
const staticFile =
  /\.(?:css|m?js|json|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|mp3|ogg|wav|txt|glsl|frag|vert)$/i;

export function normalize(game, bytes) {
  if (
    bytes.length > 1800000 ||
    !/^[a-f0-9]{40}$/.test(game.revision) ||
    strFromU8(bytes.slice(-40)) !== game.revision ||
    bytes.at(-42) !== 40 ||
    bytes.at(-41) !== 0
  )
    throw Error("revision");
  let size = 0,
    count = 0;
  const files = Object.create(null);
  const archive = unzipSync(bytes, {
    filter(file) {
      if (++count > 2200 || (size += file.originalSize) > 12000000)
        throw Error("size");
      return !file.name.endsWith("/") && file.originalSize <= 1500000;
    },
  });
  for (const [path, data] of Object.entries(archive)) {
    const [root, ...parts] = path.split("/");
    if (
      !root.endsWith("-" + game.revision) ||
      !parts.length ||
      parts.some(
        (s) =>
          !/^[\w @+()-][\w .@+()-]*$/.test(s) ||
          /^(?:node_modules|__proto__|prototype|constructor|tests?|tools|coverage)$/i.test(
            s,
          ),
      )
    )
      continue;
    files[parts.join("/")] = data;
  }
  const doc = Object.keys(files).find((k) =>
    /^(?:licen[sc]e|copying)(?:\.\w+)?$/i.test(k),
  );
  if (
    !doc ||
    !licenses[game.license]?.test(strFromU8(files[doc]).replace(/\s+/g, " "))
  )
    throw Error("license");
  const entries = Object.keys(files)
    .filter((k) => /^(?:[\w -]+\/){0,3}index\.html$/i.test(k))
    .sort(
      (a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b),
    );
  for (const entry of entries) {
    const base = entry.slice(0, entry.lastIndexOf("/") + 1);
    const html = strFromU8(files[entry]);
    if (
      !/<script\b/i.test(html) ||
      /<(?:base|iframe|object|embed)\b|http-equiv\s*=\s*["']?refresh/i.test(
        html,
      )
    )
      continue;
    const pack = { "index.html": files[entry] };
    for (const [name, data] of Object.entries(files)) {
      if (notice.test(name)) pack[name] = data;
      if (!name.startsWith(base)) continue;
      const path = name.slice(base.length);
      if (
        /^(?:package(?:-lock)?\.json|(?:gulp|grunt)file\.js|.*\.config\.[cm]?js|tsconfig\.json|sw\.js|service-worker\.js)$/i.test(
          path,
        )
      )
        continue;
      if (staticFile.test(path) || notice.test(path.split("/").at(-1)))
        pack[path] = data;
    }
    if (pack[doc] !== files[doc] || Object.keys(pack).length > 400) continue;
    const sources = [
      ...html.matchAll(/<script\b[^>]*?\bsrc\s*=\s*["']?([^"'\s>?#]+)/gi),
    ].map((m) => m[1].replace(/^\.\//, ""));
    if (sources.some((k) => !Object.hasOwn(pack, k))) continue;
    return { entry, pack };
  }
  throw Error("entry");
}

export function fingerprint(files) {
  const hash = createHash("sha256");
  for (const key of Object.keys(files).sort())
    hash.update(JSON.stringify([key, files[key].length])).update(files[key]);
  return hash.digest("hex");
}

export async function restore(game) {
  if (
    !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(game.url) ||
    !/^[a-f0-9]{40}$/.test(game.revision)
  )
    throw Error("source");
  const url =
    game.url.replace("github.com/", "codeload.github.com/") +
    "/zip/" +
    game.revision;
  const { stdout } = await promisify(execFile)(
    "curl",
    ["-q", "-fsS", "--max-time", "30", "--max-filesize", "1800000", url],
    { encoding: "buffer", maxBuffer: 1800000 },
  );
  const { pack } = normalize(game, stdout);
  if (fingerprint(pack) !== game.digest) throw Error("Source mismatch");
  return pack;
}

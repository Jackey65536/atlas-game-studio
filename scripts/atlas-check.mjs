// A single project-specific headless session, with disposable contexts per game.
import { readFileSync, appendFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { once } from "node:events";
import sharp from "sharp";
import { atlasServer } from "./atlas-server.mjs";
const { chromium } = await import(
  process.env.ATLAS_PLAYWRIGHT || "playwright-core"
);
const dir = resolve(process.argv[2]);
const output = dir + "/checked.jsonl";
const games = JSON.parse(readFileSync(dir + "/stage.json"));
const done = new Set(
  existsSync(output)
    ? readFileSync(output, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line).key)
    : [],
);
const port = 43231;
const origin = "http://127.0.0.1:" + port;
const server = atlasServer({ review: dir, port, origin }).listen(
  port,
  "127.0.0.1",
);
await once(server, "listening");
const browser = await chromium.launch({
  headless: true,
  channel: "chrome",
  chromiumSandbox: true,
  args: [
    "--disable-background-networking",
    "--mute-audio",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
  ],
});
async function check(game) {
  const context = await browser.newContext({
    viewport: { width: 800, height: 500 },
    acceptDownloads: false,
    serviceWorkers: "block",
  });
  const prefix = origin + "/play/" + game.id + "/";
  const source = new Set();
  const errors = [];
  try {
    await context.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith(prefix) || url === origin + "/review")
        return route.continue();
      return route.abort();
    });
    await context.routeWebSocket(/.*/, (ws) => ws.close());
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on("pageerror", (err) => errors.push(err.message.slice(0, 140)));
    page.on("response", (r) => {
      if (!r.url().startsWith(prefix)) return;
      const file = decodeURIComponent(
        r
          .url()
          .split("?")[0]
          .slice(prefix.length)
          .split("/")
          .slice(1)
          .join("/"),
      );
      if (r.ok()) source.add(file);
      else if (r.request().resourceType() !== "image")
        errors.push("HTTP " + r.status() + " " + file);
    });
    await page.goto(origin + "/review");
    async function run(query) {
      source.clear();
      await page.evaluate(
        (src) => {
          const f = document.createElement("iframe");
          f.sandbox = "allow-scripts";
          f.src = src;
          document.body.replaceChildren(f);
        },
        prefix + encodeURIComponent(query) + "/index.html",
      );
      await page
        .frameLocator("iframe")
        .locator("body")
        .waitFor({ state: "attached" });
      await page.waitForTimeout(800);
      if (errors.length) throw Error(errors[0]);
      const screenshot = await page.screenshot({
        type: "jpeg",
        quality: 78,
        timeout: 3500,
      });
      const buf = await sharp(screenshot).resize(240, 150).webp().toBuffer();
      const { channels } = await sharp(buf).stats();
      if (Math.max(...channels.map((c) => c.stdev)) < 7) throw Error("blank");
      if (errors.length) throw Error(errors[0]);
      return buf;
    }
    const cover = await run("default");
    const params = game.params.filter((p) => source.has(p.file));
    if (!params.length) throw Error("inactive");
    const changes = Object.fromEntries(
      params.map((p) => [
        p.id,
        Number((p.default + (p.default < p.max ? p.step : -p.step)).toFixed(6)),
      ]),
    );
    await run(new URLSearchParams(changes).toString());
    if (!params.every((p) => source.has(p.file))) throw Error("inactive");
    await sharp(cover).toFile(dir + "/stage/" + game.id + ".webp");
    return { ok: true, ids: params.map((p) => p.id) };
  } catch (e) {
    return { ok: false, reason: e.message.slice(0, 150) };
  } finally {
    await context.close();
  }
}
try {
  const queue = [...games];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length) {
        const game = queue.shift();
        const key = game.digest + ":" + game.params.map((p) => p.id).join(",");
        if (done.has(key)) continue;
        const result = await check(game);
        appendFileSync(
          output,
          JSON.stringify({ id: game.id, ...result, key }) + "\n",
        );
        if (queue.length % 20 === 0) console.log("remaining", queue.length);
      }
    }),
  );
} finally {
  await browser.close();
  server.close();
}

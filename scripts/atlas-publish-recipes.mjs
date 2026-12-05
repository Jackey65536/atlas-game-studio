// Writes local cache and recipe metadata only. Never publish downloaded games or their captures.
import { mkdirSync, readFileSync, copyFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { screened, lines } from "./atlas-screen.mjs";
import { fingerprint } from "./atlas-import.mjs";
import { remix } from "./atlas-server.mjs";

const dir = resolve(process.argv[2]);
const cache = resolve(".data/atlas-packs");
const output = "src/renderer/atlas/generated.json";
const ranked = new Map(
  lines(dir + "/ranked.jsonl").map((row) => [row.digest, row]),
);
const selected = new Map(
  lines(dir + "/selections.jsonl").map((row) => [row.id, row]),
);
const names = {
  Speed: "速度",
  "Game Speed": "游戏速度",
  "Base Speed": "基础速度",
  "Ship Speed": "飞船速度",
  "Ship Size": "飞船大小",
  "Ball Speed": "球速",
  "Paddle Speed": "球拍速度",
  "Max Speed": "速度上限",
  "Initial Speed": "初始速度",
  "Max Velocity": "最大速度",
  "Enemy Speed": "敌人速度",
  "Enemy Max": "敌人上限",
  Velocity: "移动速度",
  Gravity: "重力",
  "Gravity Scale": "重力系数",
  Friction: "摩擦系数",
  Bounce: "弹力",
  Lives: "生命数",
  Hp: "生命值",
  Health: "生命值",
  "Max Health": "生命上限",
  "Enemy Health": "敌人生命值",
  Damage: "伤害",
  Jump: "跳跃",
  "Jump Speed": "跳跃速度",
  "Fall Speed": "下落速度",
  "Jump Force": "跳跃力度",
  Score: "分数",
  "Max Score": "最高分",
  Points: "积分",
  Gold: "金币",
  Coins: "金币数",
  Level: "关卡",
  "Start Level": "起始关卡",
  Wave: "波次",
  "Wave Count": "波次数",
  "Spawn Rate": "生成频率",
  "Time Limit": "时间限制",
  "Time Left": "剩余时间",
  Timer: "计时器",
  "Total Time": "总时间",
  Fuel: "燃料",
  Power: "力量",
  "Ball Size": "球的大小",
  "Block Size": "方块大小",
  "Tile Size": "格子大小",
  "Grid Size": "网格大小",
  "Board Size": "棋盘大小",
  "Velocity X": "水平速度",
  "Velocity Y": "垂直速度",
  "Ai Speed": "电脑速度",
};
const recipes = [];
const priority = (game) =>
  game.params.filter((p) => p.zh).length +
  Number(game.title === "Falling Down") * 10;
mkdirSync(cache, { recursive: true });
for (const g of screened(dir)) {
  if (!/^web-[a-f0-9]{12}$/.test(g.id)) throw Error("id");
  const rank = ranked.get(g.digest);
  const selectedRow = selected.get(g.id);
  const picks = selectedRow?.key.startsWith(g.digest + ":")
    ? selectedRow.picks
    : [];
  const params = g.params
    .filter(
      (p) =>
        !/(?:^gameobject|^state|type enemy|enemy type|^kind |^pmf |^point$|^hpeffect|^title |^loading |^computer icon|^anim |^zoom level|^delta time|^playback|^attack time|^release time|^time signature|^decay rate|^echo |^vk |^pool |^save timer|^timestamp|^score [xy]$|^load level|^time update|^power knee|^power floor|^clip level|^level id|^det scale|^fft |^mini map|^display score|^#|^[^a-z]|^t ranger|^ccsize|^sizex|^sizey|^spawn i$|^object type|^page size|^chunk size|^time unit|^temperate$|upload|^times$|update fixed|^scale [xy]$|^time [a-z]$|^size\d|alive|index|^size [xy]$|^set score|^stick scale|^time to wait|^element level|^object wave$|^ease|^easing|^can |^scene size|^vertex|^depth scale|^grid count|^max timestep|^rotate$)/i.test(
          p.label,
        ),
    )
    .map(({ context, ...p }) => {
      const pick = picks.find((c) => c.id === p.id);
      const recommended = rank?.pick === p.id || Boolean(pick);
      const zh =
        names[p.label] || (pick?.label === p.label ? pick.zh : undefined);
      return { ...p, zh, recommended };
    })
    .sort((a, b) => Number(b.recommended) - Number(a.recommended));
  if (!params.length) continue;
  const game = {
    ...g,
    params,
    model: params.some((p) => p.recommended)
      ? rank?.model || selectedRow.model
      : undefined,
  };
  const file = dir + "/stage/" + g.id + ".zip";
  const original = unzipSync(readFileSync(file));
  if (fingerprint(original) !== g.digest) throw Error("bad digest");
  for (const p of params) {
    const value = Number(
      (p.default + (p.default < p.max ? p.step : -p.step)).toFixed(6),
    );
    const copy = remix(game, original, new URLSearchParams({ [p.id]: value }));
    if (
      JSON.parse(strFromU8(copy["atlas.json"])).params[p.id] !== value ||
      strFromU8(copy[p.file]) === strFromU8(original[p.file])
    )
      throw Error("no change: " + p.id);
  }
  for (const ext of [".zip", ".webp"])
    copyFileSync(dir + "/stage/" + g.id + ext, cache + "/" + g.id + ext);
  recipes.push(game);
}
if (!recipes.length) throw Error("No verified games");
recipes.sort(
  (a, b) =>
    Number(Boolean(b.model)) - Number(Boolean(a.model)) ||
    priority(b) - priority(a) ||
    b.params.length - a.params.length ||
    a.title.localeCompare(b.title, "en"),
);
writeFileSync(
  output,
  "[\n" + recipes.map((g) => JSON.stringify(g)).join(",\n") + "\n]\n",
);
console.log({
  games: recipes.length,
  controls: recipes.reduce((n, g) => n + g.params.length, 0),
  ai: recipes.filter((g) => g.model).length,
  ranked: ranked.size,
});

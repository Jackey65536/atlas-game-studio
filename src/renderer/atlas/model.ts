import { aliases } from "./terms.js";
export const base = "http://127.0.0.1:43230";
export interface Game {
  id: string;
  title: string;
  zh: string;
  source: string;
  genre: string;
  digest?: string;
  model?: string;
  license?: string;
  cover?: boolean;
  url?: string;
  params: { id: string; zh?: string; recommended?: boolean; file?: string; start?: number; label: string; min: number; max: number; step: number; default: number }[];
  skins: { id: string; name: string }[];
}
export interface Reference { name: string; url: string; keywords: string; genre: string; engine: string; license: string }
export interface Catalog { source: string; revision: string; items: Reference[] }
export interface Choices { skin: string; params: Record<string, number> }

export function settings(game: Game, draft?: Partial<Choices> | null): Choices {
  const skin = game.skins.find(s => s.id === draft?.skin)?.id ?? "original";
  const params = Object.fromEntries(game.params.map(p => {
    const v = draft?.params?.[p.id] ?? p.default;
    return [p.id, Number.isFinite(v) && v >= p.min && v <= p.max ? v : p.default];
  }));
  return { skin, params };
}

function normalize(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[-_–‑‐]+/g, " ").trim().replace(/\s+/g, " ");
}

function phrases(query: string) {
  const words = normalize(query).split(" ").filter(Boolean);
  const terms: string[][] = [];
  for (let i = 0; i < words.length;) {
    let n = Math.min(8, words.length - i);
    for (; n > 0; n--) {
      const phrase = words.slice(i, i + n).join(" ");
      const key = phrase.normalize("NFD").replace(/(\p{Script=Latin})\p{M}+/gu, "$1").normalize("NFC")
        .replace(/ı/g, "i").replace(/ł/g, "l").replace(/đ/g, "d").replace(/ي/g, "ی").replace(/ك/g, "ک");
      if (Object.hasOwn(aliases, key)) { terms.push([phrase, ...aliases[key]!]); break; }
    }
    if (!n) terms.push([words[i]!]);
    i += n || 1;
  }
  return terms;
}

export function search(items: Reference[], query: string, engine: string, license: string) {
  const terms = phrases(query);
  return items.filter(item => {
    if ((engine && item.engine !== engine) || (license && item.license !== license)) return false;
    if (!terms.length) return true;
    const text = normalize([item.name, item.url, item.keywords, item.engine, item.genre, item.license].join(" "));
    return terms.every(group => group.some(term => text.includes(term)));
  });
}

export function urlFor(game: Game, choices: Choices, kind: "play" | "export") {
  const url = new URL(base + "/" + kind + "/" + game.id + (kind === "play" ? "/index.html" : ""));
  url.searchParams.set("skin", choices.skin);
  for (const [name, value] of Object.entries(choices.params)) url.searchParams.set(name, String(value));
  if (game.digest && kind === "play") {
    return base + "/play/" + game.id + "/" + encodeURIComponent(url.searchParams.toString()) + "/index.html";
  }
  return url.href;
}

import { strFromU8, strToU8 } from "fflate";
import { expect, it } from "vitest";
// @ts-expect-error This deliberately stays a Node-executable .mjs helper.
import { applyParams, extractParams } from "../scripts/atlas-extract.mjs";

it("extracts named gameplay literals from JavaScript and inline HTML", () => {
  const files = {
    "game.js": strToU8(
      "const playerSpeed = 5; let lives = 3; settings.gravity = 0.8; setGravity(1.1); const canvasWidth = 800; let index = 2;",
    ),
    "index.html": strToU8(
      '<script>const JUMP_FORCE = 12; config = { spawn_rate: 2.5, score: 0 };</script><script type="application/json">{"speed":99}</script>',
    ),
  };
  const params: {
    id: string;
    label: string;
    file: keyof typeof files;
    start: number;
    end: number;
    context: string;
    step: number;
    max: number;
  }[] = extractParams(files);
  expect(params.map((param) => param.label)).toEqual(
    expect.arrayContaining([
      "Player Speed",
      "Lives",
      "Gravity",
      "Jump Force",
      "Spawn Rate",
    ]),
  );
  expect(params.map((param) => param.label)).not.toEqual(
    expect.arrayContaining(["Canvas Width", "Index", "Score"]),
  );
  const jump = params.find((param) => param.label === "Jump Force")!;
  expect(strFromU8(files[jump.file]).slice(jump.start, jump.end)).toBe("12");
  expect(jump.context).toContain("JUMP_FORCE");
});

it("does not treat browser, rendering, audio, or device API arguments as gameplay tuning", () => {
  const files = {
    "game.js": strToU8(
      "setTimeout(500); exponentialRampToValueAtTime(0.3, 1); vertexAttribPointer(3, 4); textSize(24); frameRate = 60; vibrate(100); hpFilterCutoff = 220;",
    ),
  };
  expect(extractParams(files)).toEqual([]);
});

it("applies only validated selected values without changing the source mapping", () => {
  const files = { "game.js": strToU8("const speed = 5; const lives = 3;") };
  const params: {
    id: string;
    label: string;
    file: keyof typeof files;
    start: number;
    end: number;
    context: string;
    step: number;
    max: number;
  }[] = extractParams(files);
  const speed = params.find((param) => param.label === "Speed")!;
  const updated = applyParams(files, params, { [speed.id]: 8 });
  expect(strFromU8(updated["game.js"])).toBe(
    "const speed = 8; const lives = 3;",
  );
  expect(strFromU8(files["game.js"])).toBe("const speed = 5; const lives = 3;");
  expect(() =>
    applyParams(files, params, { [speed.id]: speed.max + speed.step }),
  ).toThrow(/Rejected/);
  expect(() =>
    applyParams(files, [{ ...speed, default: 7 }], { [speed.id]: 8 }),
  ).toThrow(/Stale/);
});

it("avoids library-like and unsafe literals", () => {
  const files = {
    "vendor/phaser.min.js": strToU8("const speed = 7;".repeat(1_000)),
    "game.js": strToU8(
      "const gravity = -9.8; for (let score = 1; score < 10; score++) {}",
    ),
  };
  expect(extractParams(files)).toEqual([]);
});

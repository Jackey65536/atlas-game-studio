import { spawn } from "node:child_process";
import { resolve } from "node:path";
const env = { ...process.env, DAEMON_PORT: "43210", DAEMON_HOST: "127.0.0.1",
  OHMYGAME_PLUGIN_FRAME_ANCESTORS: "http://127.0.0.1:43220",
  OHMYGAME_DATA_DIR: process.env.ATLAS_DATA_DIR || resolve(".data/atlas") };
const child = spawn(process.execPath, ["node_modules/concurrently/dist/bin/index.js", "--kill-others", "--names", "gallery,daemon,studio",
  "node scripts/atlas-server.mjs", "bun run dev:daemon", "node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 43220"],
  { env, stdio: "inherit" });
child.on("exit", code => { process.exitCode = code ?? 1; });

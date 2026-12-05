# Atlas Game Studio · Web v1

[English](../../README.md) · [简体中文](../../README.zh-CN.md) · [日本語](../../README.ja.md)

## Local setup

Use Node.js 22.22.1 and Bun 1.4.5. Install with `bun install --frozen-lockfile`, then run `bun run atlas` in the repository root. Open **http://127.0.0.1:43220/** in a desktop browser. Keep this exact origin so the gallery can respond to the editor. The first startup also prepares OhMyGame plugins and downloads their pinned dependencies. A network connection may be required for setup.

This local Web edition runs a Vite renderer on 43220, the OhMyGame daemon on 43210 and a read-only gallery on 43230. All three listen on loopback. Do not expose them to the public internet. Ctrl+C stops the group. Set `ATLAS_DATA_DIR` to choose a persistent workspace before starting. The default is `.data/atlas`. A renderer build alone does not include the local services. The original development command is available as `bun run dev:upstream`. The upstream desktop binaries do not include Atlas.

## Make a game

1. Finish onboarding. You may skip model setup. Open Lantern Hop, choose the space theme and adjust the speed. The preview accepts OpenGame's `og-tune` messages. A theme change reloads the game. Some settings affect the next round.
2. Try 2048 and change the starting tile count. This reloads the board. Each template keeps its latest parameter choices in browser storage. Reset restores defaults. These drafts do not store a playthrough.
3. Give the copy a name. **Create project** imports a new project through OhMyGame's normal ZIP import. Click **Start preview** to run the new copy. A new project may have no cover until its first preview. Further changes to the gallery draft do not overwrite existing projects.
4. **Download ZIP** writes a standalone Web source bundle. Serve the extracted directory with a local HTTP server. The game includes the tuned defaults, an attribution and settings record in `atlas.json`, editing notes in `ATLAS.md` and the upstream license. Settings are baked into the game files. Editing the record alone does not change gameplay.
5. **Source atlas** searches a pinned offline index. Combine an engine, a license and a multilingual gameplay term such as tower defense, 塔防 or タワーディフェンス. **Use as AI reference** puts a URL and instructions into an editable draft. Check its content and connect your own model before sending. It does not download or execute arbitrary repositories. The original 2048 entry also links to its editable template.

## Scope and sources

The gallery includes 2048, Lantern Hop, Comet Guard, Gate Legion, Glyph Garden, Lane Turret, Neon Drift, Pin Rescue, Slime Swell and Stack the Moon. The library lists 16,445 distinct source URLs at the recorded revision. Entries may represent examples, incomplete ports, forks or games with separate content rights. A license label in an index does not establish redistribution rights.

- [OhMyGame](https://github.com/WhiteTowerAI/ohmygame/tree/12f7e671c7db48ec2e55f2d1d1e81435d21e82ed), Apache-2.0. This fork changes the Web home screen, startup, branding and gallery workflow. See [project archives](../project-archives.md).
- [OpenGame](https://github.com/nexu-io/OpenGame/tree/657f4934bb5c8408c88598537e74e14dac46d016/templates/games), Apache-2.0 at repository root. Nine template packs include the upstream license. The gallery uses the template adapter, theme IDs and tuning metadata. Each [manifest entry](../../src/renderer/atlas/packs/manifest.json) links to the exact template and revision.
- [2048 by Gabriele Cirulli](https://github.com/gabrielecirulli/2048/tree/478b6ec346e3787f589e4af751378d06ded4cbbc), MIT. Its license is in the ZIP. Atlas changes the starting tile count on export.
- [Game Source Atlas](https://github.com/Jackey65536/game-source-atlas/tree/0c5ce119b123f878f5f18b21967e7185719004e6) supplies the search data and multilingual terms. Check individual code, asset, font, music and trademark permissions before distributing a game.

## Maintaining the snapshots

The generated index, terms and packs are committed. Normal startup requires no sibling checkout. For a deliberate refresh, run these commands from the fork. Use trusted, reviewed source revisions. The vocabulary exporter imports the Atlas search module. Pack generation needs Git and unzip.

```sh
node scripts/atlas-index.mjs /path/to/game-source-atlas
python3 -B scripts/atlas-terms.py /path/to/game-source-atlas
git -C /path/to/2048 archive --format=zip --prefix=2048-main/ -o /tmp/atlas-2048-input.zip 478b6ec346e3787f589e4af751378d06ded4cbbc
node scripts/atlas-packs.mjs /path/to/OpenGame /tmp/atlas-2048-input.zip
bun run test -- test/atlas-index.test.ts test/atlas-studio.test.ts
```

Restart the local services after refreshing. Keep the output small enough for local startup. The index loads when the library opens, pages render 12 results at a time and the gallery keeps only the most recently unpacked template in memory. One preview iframe runs at a time. Selecting a different template unmounts the old frame. This version targets desktop browsers. Mobile power, memory and sustained frame times have not been benchmarked.

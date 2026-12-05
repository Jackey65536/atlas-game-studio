# Atlas Game Studio · Web v2

[English](../../README.md) · [简体中文](../../README.zh-CN.md) · [日本語](../../README.ja.md)

## Local setup

Use Node.js 22.22.1 and Bun 1.4.5. Install with `bun install --frozen-lockfile`, then run `bun run atlas` in the repository root. Open **http://127.0.0.1:43220/** in a desktop browser. Keep this exact origin so the gallery can respond to the editor. The first startup also prepares OhMyGame plugins and downloads their pinned dependencies. A network connection may be required for setup.

This local Web edition runs a Vite renderer on 43220, the OhMyGame daemon on 43210 and a local gallery on 43230. All three listen on loopback. Do not expose them to the public internet. Ctrl+C stops the group. Set `ATLAS_DATA_DIR` to choose a persistent workspace before starting. The default is `.data/atlas`. A renderer build alone does not include the local services. The original development command is available as `bun run dev:upstream`. The upstream desktop binaries do not include Atlas.

## Make a game

1. Finish onboarding. You may skip model setup. Open Lantern Hop, choose the space theme and adjust the speed. The preview accepts OpenGame's `og-tune` messages. A theme change reloads the game. Some settings affect the next round.
2. Try 2048 and change the starting tile count. This reloads the board. Each template keeps its latest parameter choices in browser storage. Reset restores defaults. These drafts do not store a playthrough.
3. Give the copy a name. **Create project** imports a new project through OhMyGame's normal ZIP import. Click **Start preview** to run the new copy. A new project may have no cover until its first preview. Further changes to the gallery draft do not overwrite existing projects.
4. **Download ZIP** writes a standalone Web source bundle. Serve the extracted directory with a local HTTP server. The game includes the tuned defaults, an attribution and settings record in `atlas.json`, editing notes in `ATLAS.md` and the upstream license. Settings are baked into the game files. Editing the record alone does not change gameplay.
5. **Source atlas** searches a pinned offline index. Combine an engine, a license and a multilingual gameplay term such as tower defense, 塔防 or タワーディフェンス. **Use as AI reference** puts a URL and instructions into an editable draft. Check its content and connect your own model before sending. It does not download or execute arbitrary repositories. Use **Remixable only** to open 303 matching source entries, including 2048.

## Automatically generated templates

Select **AI picks** to browse games with a recommended control, or **Auto-generated** for the whole batch. A star marks a suggestion. Search by title or parameter name. In **Falling Down**, changing Jump Speed from 25 to 26 updates the preview script and the downloaded game. New games restart 450 ms after the last change. A reset restores the upstream values.

Each [recipe](../../src/renderer/atlas/generated.json) records a fixed GitHub revision, source file, UTF-16 literal span, range and default. The first open requires curl and GitHub access unless a verified copy already exists in `.data/atlas-packs`. The service checks the SHA-256 digest of the normalized files. Source packs and local preview captures stay outside Git. Other installations show initials for uncached artwork. Running the existing controls does not require an AI service.

**Select controls with local AI** uses Ollama on 127.0.0.1:11434 and `qwen2.5:0.5b`. Run `ollama pull qwen2.5:0.5b` once to install the model. The server sends up to four local candidate excerpts to that endpoint and accepts only known identifiers and validated labels. Recommendations affect ordering and labels for this session. Only the slider values change the source. No automatic cloud fallback is configured.

The preview runs in a sandboxed iframe with temporary storage. ZIPs and imported projects contain third-party code. Review them before running outside the gallery or sharing. The automated check looks for root license text. It cannot verify permissions for every asset.

### Rebuild the batch

Use a fresh working directory, a local Atlas checkout, Node, Python 3, curl, a running Ollama and headless Chrome. Point ATLAS_PLAYWRIGHT to an installed Playwright Core ESM entry with WebSocket routing support. Use an isolated machine when processing unfamiliar inputs. The browser stage executes untrusted games with a restricted network policy. No upstream package installs or build commands run.

```sh
work=$(mktemp -d)
export ATLAS_PLAYWRIGHT=/path/to/playwright-core/index.mjs
python3 -B scripts/atlas-sources.py --atlas /path/to/game-source-atlas --cache "$work/downloads"
node scripts/atlas-stage.mjs "$work"
node scripts/atlas-check.mjs "$work"
node scripts/atlas-rank.mjs "$work"
# Optional, slower bilingual pass
node scripts/atlas-select.mjs "$work"
node scripts/atlas-publish-recipes.mjs "$work"
bun run test -- test/atlas-*.test.ts
```

Use `--limit 20` on the downloader for a small run. Omit `--atlas` to reuse the pinned list. The final step replaces the local generated manifest and populates the ignored cache. Review the diff before committing. Restart the gallery after changes. The two AI stages can be omitted to generate only static controls.

### December 5, 2026 batch

| Stage | Count |
| --- | ---: |
| Source URLs in the offline index | 16,445 |
| Pinned GitHub Web candidates with eligible license tags | 1,688 |
| Archives retrieved within the 1.8 MB and time limits | 1,202 |
| Static sites with editable numeric candidates | 468 |
| Nonblank default and modified launches with loaded candidate scripts | 322 |
| Games after initial parameter screening, ranked locally | 304 |
| New recipes after final filtering | 302 |
| New recipes retaining AI suggestions | 272 |
| New numeric controls | 934 |

Each smoke test used an 800 × 500 desktop viewport, an 800 ms observation interval per launch and a screenshot contrast check. It changed active candidates together by one step. All 934 final bindings were also exercised individually during export generation. Local HTTP checks prepared and exported all 302 recipes and requested each first changed source. One cold GitHub restoration was checked for Falling Down. Its [jump and fall assignments](https://github.com/js13kGames/falling-down/blob/ec71a539219b007551b3f5181c386319a93b4ca1/js/game_reverse.js) and the [inline speed constants in Ace Cadet](https://github.com/js13kGames/ace-cadet/blob/1d08c704dd945733e684bf5b29ef72537fc63d36/index.html) illustrate both binding types.

The model often picked the first candidate (264 of 304 rankings). Suggestions, labels and ranges are heuristic. The checks do not establish playability through every level, visible effects for every value, offline completeness or sustained performance. An opening screen can pass. Compiled engine projects, remote dependencies and unsupported builds remain searchable references.

## Scope and sources

The ten bundled games include 2048, Lantern Hop, Comet Guard, Gate Legion, Glyph Garden, Lane Turret, Neon Drift, Pin Rescue, Slime Swell and Stack the Moon. The library lists 16,445 distinct source URLs at the recorded revision. Entries may represent examples, incomplete ports, forks or games with separate content rights. A license label in an index does not establish redistribution rights.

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

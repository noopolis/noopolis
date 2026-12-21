# A simulation from one Noopolis project

**Choose A. Let the agent write one compact `noopolis.json` in a new folder.**
Open that folder in the local static editor, play the scene and prove the requested event.
The user can change it in the UI and reopen it without the agent.

Keep the existing `noopolis.design.v1` document. The folder reader already accepts
`noopolis.json` alone. It also imports native projects and merges companion files when present.
Today `noopolis create` writes both a design and compiled files. UI Export adds checks and a runner.
Building on `create` plus setter commands would require a command for each edit, ordering rules
and recovery from partial updates. A single document lets the agent check all references together.
The cost is a shared defaulting reader, a compact writer and round-trip tests for older designs.
Older editors need the expanded document until they support omitted fields.

## The authoring contract

The scenario file is the project's own `noopolis.json`. This complete proposed example gives
three invented residents of one Almagro flat a five-minute round of applause at 21:00.

```json
{
  "format": "noopolis.design.v1",
  "society": {
    "id": "evening", "worldLayout": "buenos-aires-almagro",
    "liveSession": { "date": "2020-03-25", "startMinute": 1258, "simSecondsPerTick": 60, "ticks": 12 },
    "teams": [{ "id": "home-mara-julian", "groupType": "Household",
      "homeDay": { "moments": [{ "at": "21:00", "minutes": 5, "act": "applaud" }] } }],
    "people": [{ "id": "mara" }, { "id": "julian" }, { "id": "ines" }]
  }
}
```

- The city's baked anchor locates `home-mara-julian`. The household moment sets a visible action.
- In `@noopolis/model`, add `readDesign` and `writeDesign`. Use the same functions for UI
  import, download, folder I/O and CLI. Normalize before `validateSociety`. Keep full internal types.
  Bundle the reader in the exported wiring checks, which currently read raw JSON.
- Derive display names from IDs. Default to a society, the city's skin and behavior, empty
  descriptions, relations and tools. A household defaults to no parent, blue, swarm mode,
  no lead, empty dynamics and `mapSymbol: "home"`. Focus the sole home. Give residents the role
  Resident, adult status, empty story, goal and instructions, mechanical bodies and no voices.
  Infer omitted `teamIds` only for one unambiguous household. Preserve explicit values, including arrays.
- Use the existing generated world seed (project ID). Expose resolved defaults in validation.
  Omit a value on save only if reading it back gives the same value. Preserve extensions and
  explicit exceptions. Keep current revision files readable. Freeze v1 defaults across releases.
- Publish the input contract as JSON Schema 2020-12 in the repo at
  `schemas/noopolis.design.v1.schema.json`. Bundle it with the CLI and skill for offline use.
  New `node scripts/design-schema.ts` generates it from the Zod input definitions.
  `--check` fails on drift. Document defaults, examples and allowed values. No runtime fetch.
- New `noopolis validate <folder> [--json]` reads without writing. Check syntax, schema, likely
  typos, unique IDs, parent cycles, memberships, city anchors, capacity, event times and references.
  Check the resolved world and export in memory. Report all independent failures in source order.
  Return 0 for valid, 1 for invalid, 2 for usage or I/O errors. JSON gives `valid`, `revision`, `defaults`
  and `issues[]` with file, JSON Pointer, line, column, code, message and suggested fix.
  For example, an explicit membership with a typo gives this diagnostic.

  `noopolis.json /society/people/0/teamIds/0  unknown_team  "home-mara-julin" is missing. Use "home-mara-julian".`

A connected Save already writes `.noopolis/current.json` pointing to a revision with
`society.json`, sidecars and generated files. Use `loadWorkspace` for the effective design.
After a save, that revision wins. Never edit a stale root copy. For subsequent agent edits,
extend the CLI with `noopolis save <folder> --revision <hash>` reading the same document on stdin
through `saveWorkspace`. Reject conflicts, preserve existing revisions and surface draft failures.
Use the UI's existing sidecar rules only for large referenced data. Keep compiled output outside
the source folder so an old companion cannot change the next load.

## Install from a pinned checkout

Follow GlyphCSS's standalone installer structure. One `skills/noopolis-simulation/SKILL.md`
holds triggers, workflow and stop conditions. Put the schema, example and optional detail in
`references/`. New root `install.mjs` and `uninstall.mjs` delegate to `scripts/manage-skills.ts`.
Use Node built-ins only. Run one command from the repo root, then start a fresh agent session.

| Agent | Install | Parent of `noopolis-simulation/` |
| --- | --- | --- |
| Claude Code | `node install.mjs --provider claude` | `$CLAUDE_CONFIG_DIR/skills` or `~/.claude/skills` |
| Codex | `node install.mjs --provider codex` | `$CODEX_HOME/skills` or `~/.codex/skills` |
| Cursor | `node install.mjs --provider cursor` | `~/.cursor/skills` |
| Gemini CLI | `node install.mjs --provider gemini` | `~/.gemini/skills` |
| Antigravity IDE | `node install.mjs --provider antigravity` | `~/.gemini/config/skills` |
| Antigravity CLI | `node install.mjs --provider agy` | `~/.gemini/antigravity-cli/skills` |
| Other hosts | `node install.mjs --dest .agents/skills` | The chosen skills directory |

Link by default. Allow `--copy` for hosts unable to follow links. Both use the pinned checkout
for tools. Write an adjacent `.noopolis-simulation.install.json` with checkout path, mode, CLI package
version, full Git commit and hashes of installed files. Resolve the receipt from the install path.
Check the pin and clean tool sources before running. Stamp the build with that identity.
On drift, stop and give the uninstall and reinstall commands. Never follow a moving release.
`node uninstall.mjs --provider codex` removes only its verified link or unchanged copy and receipt.
Use the same selector as install. Preflight before changes, roll back partial installs, refuse
unrelated targets and modified copies. Repeat installs are safe. Uninstall before changing pins.
Leave host settings and dependencies alone.

## Open the folder

**Default to the packaged local editor.** The product entry is `npx noopolis <folder>`.
For offline checks run the pinned equivalent, `node packages/noopolis/dist/noopolis.js <folder>`.
Below, `noopolis` means that binary. Use Node 22.19+, the repo's pinned pnpm and installed Chrome.
Prepare a clean checkout with `pnpm install --offline --frozen-lockfile` from a primed store,
then `pnpm --filter @noopolis/model build`, `pnpm --filter @noopolis/builder build` and
`pnpm --filter noopolis build`. Report missing prerequisites. Never fetch tools during a run.

The existing launcher serves the static builder and a folder on the same loopback origin.
`startNoopolis` binds to 127.0.0.1. The editor reads a session token from the page, then
`/api/workspace` and referenced sidecars. Keep the existing host, origin and token checks.
The browser runs the simulation. No application server, new API or hosted storage is needed.

**Hosted alternative.** Use noopolis.ai only for an explicitly requested online review.
Its existing folder picker can import a portable design or the user can import the latest ZIP.
A hosted page fetching the launcher directly would cross origins. Chrome 142 introduced
[Local Network Access permission](https://developer.chrome.com/release-notes/142).
Current [Chrome guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access)
requires secure context, loopback permission and normal CORS for that read. The old Private
Network Access preflight alone cannot grant it. The launcher supplies neither a cross-origin
workspace grant nor a token to the site. Skip that bridge. Never relax browser or launcher checks.

## From request to proof

1. **Write the folder.** Extract the place, cast, time, event and observable outcome.
   Resolve IDs in the generated registry. Layout sets geometry, skin sets appearance,
   behavior sets rules. For presets, add `noopolis create <kind> <slug> <folder> --design-only`.
   Use `registryDocument` and `writeDesign` to seed just the editable design. Record the
   resolved `kind/slug@version` in the proof. Preserve today's default `create` behavior.
   For an organization, describe teams, leads, people and memberships. To simulate them, place
   the organization in a society with a world. A standalone org chart cannot prove a running world.
   Record assumptions. Write the design into a new empty folder. Never author Spawnfile or Simfile,
   including as embedded text. Fix fields reported by `noopolis validate <folder> --json`.
2. **Compile.** New `noopolis compile <folder> --out <empty-dir>` loads the same revision,
   calls `loadExportTools()` and `designFiles(society)` from `@noopolis/builder/export`, and
   writes the same relative paths and bytes as the extracted UI Export ZIP. Reuse
   `compileProject(society, liveSessionFiles)` underneath. Include the design, sidecars,
   scaffold, checks and preview runner. Fail on drafts or incomplete output.
   A mechanical society seats its people in `preview/organization/Spawnfile` and has an
   unlinked world. Only promoted agents enter a simulation's deployable root Spawnfile.
   Spawnfile owns organization compilation, scheduling and deployment. Simfile owns world time,
   mechanics and replay. Consume public CLIs and receipts only. Never deploy from the skill.
3. **Load.** New `noopolis open <folder>` resolves the current ID via `loadWorkspace`,
   starts the existing launcher and prints a deep link. Choose an available port in 46000 to
   46999. Never probe or bind 4321 or 55531. Keep the process in the foreground until Ctrl+C.
   New `node packages/noopolis/scripts/check-simulation.ts <folder> --out <proof-dir>`
   runs validation, compilation into a fresh output directory and this launcher as a child.
   It drives the printed link with `launchChrome()` from the existing Chrome driver.
   The launcher itself never starts a browser.
4. **Play.** Open `/canvas?project=<encoded-id>&place=<encoded-team-id>#world` in an empty
   profile. Omit `place` for the whole project. `project` selects a loaded ID, never a path.
   `#split` shows both panes. `?builder=world`, `?add=1` and home `?start=society` open editing
   tools. None imports a design. Check the workspace response, ID, title, focus and resident count.
   Start paused with reduced motion. Install the page clock before navigation for exact steps.
   Use `playToTick` from `time-driver.ts` to click Play and Pause. Wait for the settled dock
   (`aria-busy="false"`), advancing `data-live-tick` on dock and world, then `painted(page)`.
5. **Prove the event.** Compare an initial frame with one inside the requested event.
   Require a visible world canvas with nonzero dimensions, varied pixels in its scene area
   and the right subject. Check a meaningful change independent of the clock.
   Add a read-only accessible activity summary from actual rendered poses for the applause
   fixture. Assert the three named residents are home and clapping at 21:02, quiet before and after.
   Fail on a blank frame, wrong project, stalled ticks, uncaught errors, console errors, failed
   requests, HTTP errors or lost WebGL context. Bound waits by readiness signals. Never sleep.
6. **Cross-check.** In the fresh compiled folder run `node --test checks/project.test.mjs`
   and, for the mechanical live preview, `node preview/play.mjs --verify --record --acts`.
   Inspect the two-run digest, tick count, `session.jsonl` and `session-acts.json`. Compare
   selected observations with the UI. A visual gesture needs its own UI check.
   For a native organization check, use `spawnfile validate .` and `spawnfile compile .` on
   the generated root only. Read `.spawn/spawnfile-report.json`. No agent needs to start.
7. **Hand off.** Save `before.png`, `world.png`, `page.png` and `check.json` outside the project.
   Extract the capture helper from `packages/builder/scripts/open-debug-pointer.ts`. If a subject
   was picked, restore its `debug=1&dbg=...` link and save `selection.json`. Require full
   restore and zero page errors. Check the normal link again with fresh storage and no mocks.
   The agent inspects both pictures for framing, legibility and the requested action.
   On failure, keep diagnostics, fix the source and verify again before claiming success.

## The lockdown rumor

The separate `feat/lockdown-rumor` pilot used a fixed 68-person building. Its saved
`k=1`, group chat, `seed-1` receipt has 864 five-minute ticks, 2,435 events and zero model calls.
Its event hash matches the direct model. Its replay positions match the recorded frames.
The city preset has 56 residents. Neither count answers a request for 60.

- Bring the pilot's model, provider and cutaway into the product before offering this event.
  Add one typed `society.rumor` setting with building ID, text, seed, initial resident IDs,
  threshold, contact window and chat mode. Use the project's date, clock and people.
  For Palacio Raggio, default to the pilot's 07:00 start on 25 March 2020, five-minute
  ticks, three days, one distinct source in 24 hours and group chat. Report these assumptions.
  Generate exactly 60 stable person IDs in the design, with homes and stair assignments.
  Validate all references and seat the same roster in both views. Label behavior as modeled.
- Adapt `rumor-batch.ts` into a single-run export and check. The shared compiler writes
  `experiment/Simfile`, trusted provider and lockfiles. The agent only edits the design.
  The static builder runs the same pure rules in a worker and draws the cutaway at the dock's
  simulated minute. Rebuild the trace locally on reopen. Never load a Node provider in the browser.
  Replace the pilot's intercepted `?rumor=` replay URL and separate clock. No test fixture may
  supply data absent from the user's project.
- For one pilot use the pinned Simfile CLI in the compiled `experiment/` directory.
  Resolve native tools from explicit `SIMFILE_BIN` and `SPAWNFILE_BIN` paths only when needed.
  Pin their hashes in a new `skills/noopolis-simulation/references/tools.json`. Never search sibling repositories.
  Run `simfile validate ./Simfile --json` then
  `simfile run ./Simfile --local --ticks 864 --seed seed-1 --out ./run`.
  Compare ordered canonical rumor events from `run/raw/world/causal.jsonl` to the direct model
  and browser trace by SHA-256. Check each ID and position in `run/raw/frames.jsonl`,
  including frame count and terminal state. Match heard and repeating counts at sampled ticks.
  Save `events.jsonl`, `curves.csv`, `replay.json` and the receipt. An unexpected result is valid
  if supported by the evidence. Never require the rumor to spread.
- Verify sealed replay with `simfile view ./run --no-open --port <free-port>` in headless Chrome.
  Scrub forward and back and match recorded events. Local runs reject `--view`.
  `simfile run ./Simfile --view` belongs to linked projects and can start an organization.
  Keep it outside the default skill. Simfile never schedules or waits for cognition.

## Limits and delivery

- Local files only. No uploads, publishing, external messages, paid endpoints or remote assets.
  Block outbound requests and inherited credentials. Run only trusted, pinned code.
  Mechanical scenes use zero model calls. For explicit AI scenes allow only the local Ollama
  endpoint `http://127.0.0.1:11434/v1`. Test the model in Providers, cap calls and tokens,
  require a recorded response and effect, and stop if unavailable. Never claim AI determinism.
  Browser provider settings stay local. Keep secrets and private traces out of proof.
- Use baked maps, addresses and surveyed dimensions. Check `pnpm city:verify <city-id>`
  and compare the selected footprint and height to the source at 2.4 metres per scene unit.
  Keep map attribution. Flag missing geometry. Never rescale a building to fit more people.
- Measure real playback separately from stepped screenshots. After warm-up, sample displayed
  frames for 10 seconds at 1x, 1280 by 720, DPR 1, on a 60 Hz GPU run. Require 60 fps rounded
  to the nearest frame per second and p95 frame work below 16.7 ms. Reuse the measurements
  from `rush-frames-browser.test.ts`. Report frame count, median,
  p95 and worst gaps, hardware and renderer. Software rendering cannot certify this target.
- Record revision, tool versions, seed, ticks, per-check results, errors, hashes, elapsed time,
  calls and cost in `check.json`. Close test browsers and child processes even on failure.
  Return a working URL only while its launcher is alive. Otherwise give one tested reopen command
  using absolute paths to the pinned binary and project, plus the before and event images.
  For example, `node "/work/noopolis/packages/noopolis/dist/noopolis.js" open "/work/evening"`
  prints a link like `http://127.0.0.1:46120/canvas?project=evening&place=home-mara-julian#world`.
  Reopening starts the saved scene. It needs no prior browser storage.

## Build and acceptance gates

1. **Pilot one host, one home.** Build the shared reader, writer, schema, validate, compile,
   open and headless check. New `node packages/noopolis/scripts/agent-smoke.ts --provider codex`
   installs the skill in an isolated home and runs a real coding agent
   from a clean checkout with cached dependencies, a local model and no internet. Give only
   “Show Mara, Julian and Ines applauding at 21:00 in their Almagro flat.” Require skill
   discovery, one authored design, visible applause, proof images and zero simulation API calls.
   An independent test stops the launcher and uses the returned command in a fresh profile.
   Check the same residents, time and event. Record resource use before scaling.
   With defaults filled in by hand on `c0c73cbb2`, all five exported checks passed and the
   runner reproduced 12 ticks. All three home routines chose applause at 21:02 and other
   actions at 20:59 and 21:06. The compact reader and UI test remain to be built.
2. **Prove portability.** Add `create --design-only` and revision-aware `save`. Test each host
   in isolation, link and copy, repeated install, drift, conflicts and safe uninstall.
   Round-trip old and compact designs, sidecars and a UI edit.
   Compare every extracted UI export path and SHA-256 to CLI output for the same revision.
   Test organization and mixed casts. Reject bad IDs, times, paths, stale saves and missing data.
   Make blank canvas, frozen clock, wrong event, offline leak and console-error tests fail first.
3. **Add the rumor.** Reproduce the 68-person reference. Then check the 60-person case with one
   seed, repeat for equality and use a second seed as a negative control. Corrupt a frame and an
   event to prove detection. Check true scale and 60 fps. Gate any batch on explicit approval.
4. **Add optional AI.** Prove one local turn, budget enforcement and failure with Ollama offline.
   Keep tests beside their owners. Use targeted Vitest cases while building, then `pnpm verify`
   at integration. Report each failed check separately.

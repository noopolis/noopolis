# @noopolis/model

The project document and everything computed from it without a DOM: the
schema and its types, validation, the skin registry, Simfile world packages,
the Spawnfile export and the Node-only folder reader. The builder and the CLI
both consume it. Strict TypeScript; the tsconfig has no DOM library.

| Path | Holds |
|---|---|
| `src/project/schema.ts` | The zod schemas of the design document. Every design type (`Society`, `Team`, `Person`, ...) is `z.infer` of a schema here. |
| `src/project/simfile.ts` | The parts of a Simfile world the model reads and writes. |
| `src/project/design-*.ts` | The `noopolis.json` document: `readDesign` and `writeDesign` (`design-io.ts`), which every reader and writer uses, the frozen v1 defaults a compact design omits (`design-defaults.ts`: never change them, a new default needs a new format) and the input contract the JSON Schema is generated from (`design-input.ts`). |
| `src/project/` | Graph queries, validation, the outline and its edits (`society-edits.ts`: removing an organization, renaming, undo snapshots, dangling-reference checks), access and tool wiring, world packages (weather, daylight, transport, personal transport in `personal-transport.ts`: vehicle kinds, looks, behavior presets and rules; clothing in `clothing.ts`: body slots, garments, outfit presets and population defaults, and `clothing-weather.ts`: how warm and wet a body feels in its clothes and the seeded dress rule; the climate weather generator, its presets and the rain field are `weather-*.ts`, described in `docs/weather.md`), routes, ids, the browser workspace merge and the Library file format. |
| `src/bundles/` | Tools by place: the bundle format and starter bundles, items, checks, the network migration, the hearing rule and the wake. Its guide has the rules. |
| `src/canvas/` | The editor canvas layout (group frames, member tiles, ties and ports) and hierarchy scopes (`groupScope`, `orbitScope`, landmarks). |
| `src/skins/` | Skin rules (engine, art set, camera, kept root, group match) per skin id, the default skin by project type, transport kinds, and `createSkinCatalog`, which joins the rules with registry skin entries. Body looks (`body-looks.ts`) and who wears which (`body-mix.ts`). Engines live in the builder. |
| `src/world/` | The three world axes: the layout and blueprint registries, axis resolution and one-axis edits (`setSkin`, `setLayout`, `applyBlueprint`), and the normalized districts, places and corridors. Its guide has the rules. |
| `src/behavior/` | Behavior settings (travel modes, line tuning, mode shares, corridor rules and the resolved corridor table), merging a preset with a project's own settings, and `createBehaviorCatalog` over registry behavior entries. |
| `src/population/` | Population by rules (trait categories, nested group trees, routines, merge rules, seeded trait draws and lowering to Simfile 0.2 cohorts) and `createPopulationCatalog` over registry population entries. |
| `src/rumor/` | The lockdown rumor experiment: the Palacio Raggio residents, their seeded days, the k-distinct-sources rumor rule, the cutaway layout and the Simfile dynamics provider. Its guide has the rules. |
| `src/forecast/` | Two rain forecast methods (ancient wind vane and sky log, modern 11:00 bulletin fitted on real KNMI records) and how to judge them against observed rain. Its guide has the rules. |
| `src/registry/` | The zod schema of each registry entry kind, entry references (`kind/slug@version`) and the index check. |
| `src/export/` | `compileProject` (`project-export.ts`: the deployable Spawnfile holds only LLM agents, the browser preview under `preview/` seats everyone; `compileBrowserSession` for the live session), `compileOrganization`, the documents they write, the scripted voice harness and the Simfile serializer. `#export-payload` holds the files an export copies as they are (the packed tool filter, `composed/`): at once in Node, after `loadExportPayload` in a browser. A live session reads none of them. |
| `src/project/agent-body.ts` | Each person's body (`person.mind`): mechanical by default in a sim, LLM agents in organizations and teams. `setAgentMind` gives a promoted agent Daimon and strips a mechanical one; `validateSociety` settles every design on load. An inner mind (`inner-mind.ts`): bodiless parts kept in `person.mind.parts`, the Jungian presets, and the parts' model (`person.mind.model`). |
| `src/folder/` | `@noopolis/model/folder`: contained paths, safe reads and writes, reading a Spawnfile folder and reading the registry folder. Node only. |
| `src/civics/` | The civic order: role catalog, government and the versioned ADICO rulebook (schema, checks, law history), its Simfile variables and browser agent decisions, its Spawnfile docs and rulebook tool wiring, and editing helpers. Golden compile output in `golden/` (rewrite with `NOOPOLIS_UPDATE_GOLDEN=1`). |
| `scripts/build-payloads.ts` | Writes the generated `filter-payload.ts`, `voice-payload.json`, `civics/rulebook-payload.json` and `export/composed-payload.json`. `pnpm build` runs it. |
| `src/export/composed-world.ts` | Adds the composed-run world to an export whose root Simfile links its Spawnfile: `dynamics`, `actors`, `world` and `world_sidecar` blocks (after a marker line `stripComposedWorld` cuts at, so the browser engine still sees the world as authored), the portable `composed/` folder and `composed/run-meta.json` (people and last tick). |

```sh
pnpm --filter @noopolis/model build   # payloads, then dist/ with tsup
pnpm --filter @noopolis/model test
```

## Rules

- Import nothing from the builder, the CLI, the registry or the website (the registry's data reaches the model as an argument), and
  nothing that needs a DOM or a UI framework. dependency-cruiser enforces it.
- The street skins' geometry stays in the builder. `compileProject`,
  `readSource` and `mergeCompanion` take the preview session as a
  `LiveSessionFiles` function; callers pass `liveSessionFiles` from
  `@noopolis/builder/live`.
- `access.ts`, `project-config.ts` and their imports are bundled into exported
  project checks (`packages/builder/scripts/build-project-checks.ts`). Keep
  their runtime code free of browser or Node-only APIs.
- Types come from the schemas. No `any`, no `as unknown as`, no non-null
  assertions. Untrusted input is narrowed at the boundary (`validateSociety`).
- Workspace tests and the builder's Vite config read `src/` directly; Node
  consumers load `dist/`, so run `pnpm build` before running the CLI.
- Generated payload files are never edited by hand.

# @noopolis/registry

The Library's presets as data, in one package. Edit these files by hand; they
are the source of truth. The zod schemas that check them live in
`@noopolis/model` (`src/registry/entries.ts`).

| Folder | Kind | Holds |
|---|---|---|
| `societies/<slug>/` | society | A world with several organizations living in it. |
| `organizations/<slug>/` | organization | One chain of command: a Spawnfile `source/` folder (an exported `noopolis.json` or a team Spawnfile), or a default world it is usually shown in. |
| `teams/<slug>/` | team | One group with no world: a `project.json`, or a subteam of an organization entry. |
| `layouts/<slug>/` | layout | A world's physical morphology and the engine that draws it (`engine`). Never looks. Street: `city`, `amsterdam`, `berlin`, `florence`, `paris`, `tokyo`, `rome`, `metropolis`; others: `building`, `summit`, `mind`, `hierarchy`, `graph`. |
| `skins/<slug>/` | skin | Looks only: engine and art set, vocabulary, vehicle dressing per transport kind (`transport`) and network dressing per network (`networks`, e.g. `{ "rail": { "drawAs": "water" } }`), a name and building model per civic place kind (`places`), paint per corridor class (`corridorArt`) and outfits for agents (`characters`). Never behavior. |
| `behaviors/<slug>/` | behavior | How a world runs: `settings` with `travelModes`, line tuning per kind (`speed`, `dwell`, `fleet`), and optionally `modeShare`, `speedKmh`, `corridors` (a rule per corridor class and mode, optionally within `hours`) and `lines` (the corridor classes each line runs on). `modern-city` is today's defaults. |
| `populations/<slug>/` | population | Population rules for a city's crowd: `settings` with trait categories, nested group trees, routines, route planner instrument and adaptive foot detail. |
| `blueprints/<slug>/` | blueprint | A one-click world preset: one `layout`, one `skin` and optionally one `behavior`. Applying it sets them together; each stays editable apart. Its bundle must match the model's blueprint rule. |

Beside the kinds, `cities/<id>/` holds a real city as data (docs/cities.md): `city.json` (map origin and clip,
anchors, typologies, landmark builders, transport, night light, climate), `areas.geo.json` (extent, districts,
neighbourhoods, landmarks) and the baked `map.json` and `settled.json`, which only the bake writes. A city is not a
Library entry: worlds reach it through the layout its `city.json` names. `scripts/registry.test.ts` checks each
city folder; `pnpm city:verify <id>` checks it against the fidelity checklist.

Each entry folder holds `entry.json` (kind, slug, name, description, version,
Library `order`, `tags`, the `skin` it is drawn in, optionally the `layout` it is
laid out on (else the skin engine's default), the `behavior` it runs by, the `bodyLooks`
mix its people wear when its world sets none (every real city: 97% people, 3% robots; a scene set on a real past day, people only), and how
its world is made)
and, for an authored world, `project.json` (a `noopolis.design.v1` document).
Folders inside a kind are flat; categories are `tags`. Kind folders hold only entry
folders, so this guide documents them instead of a nested `AGENTS.md`.

- Entries reference each other as `kind/slug`, optionally pinned
  `kind/slug@version`. A composed world lists `includes` (another entry's teams,
  people and relations, optionally under a `parent` group) and `overrides`
  (field values for included groups and people by id) instead of copying them.
- Procedural worlds store only `{ "generator", "params", "seed" }`. The
  builder expands them (`@noopolis/builder/presets`); no expanded copy is kept.
- `registry.json` is generated and git-ignored: the dev server, the build, the tests, `pnpm typecheck` and
  `pnpm install` rewrite it when it is missing or stale, and `pnpm generate` does it by hand.
  `scripts/registry.test.ts` fails when it is stale, when a folder holds
  unexpected files, or when an entry does not load in the skin it names.
- No code lives here. dependency-cruiser enforces it.

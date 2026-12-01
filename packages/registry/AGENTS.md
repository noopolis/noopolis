# @noopolis/registry

The Library's presets as data, in one package. Edit these files by hand; they
are the source of truth. The zod schemas that check them live in
`@noopolis/model` (`src/registry/entries.ts`).

| Folder | Kind | Holds |
|---|---|---|
| `societies/<slug>/` | society | A world with several organizations living in it. |
| `organizations/<slug>/` | organization | One chain of command: a Spawnfile `source/` folder (an exported `noopolis.json` or a team Spawnfile), or a default world it is usually shown in. |
| `teams/<slug>/` | team | One group with no world: a `project.json`, or a subteam of an organization entry. |
| `skins/<slug>/` | skin | Looks only: engine and art set, vocabulary, vehicle dressing per transport kind (`transport`) and network dressing per network (`networks`, e.g. `{ "rail": { "drawAs": "water" } }`), a name and building model per civic place kind (`places`) and outfits for agents (`characters`). Never behavior. |
| `behaviors/<slug>/` | behavior | How a world runs: `settings` with `travelModes` and line tuning per kind (`speed`, `dwell`, `fleet`). `modern-city` is today's defaults. |

Each entry folder holds `entry.json` (kind, slug, name, description, version,
Library `order`, `tags`, the `skin` it is drawn in, optionally the `behavior` it
runs by, and how its world is made)
and, for an authored world, `project.json` (a `noopolis.design.v1` document).
Folders inside a kind are flat; categories are `tags`.

- Entries reference each other as `kind/slug`, optionally pinned
  `kind/slug@version`. A composed world lists `includes` (another entry's teams,
  people and relations, optionally under a `parent` group) and `overrides`
  (field values for included groups and people by id) instead of copying them.
- Procedural worlds store only `{ "generator", "params", "seed" }`. The
  builder expands them (`@noopolis/builder/presets`); no expanded copy is kept.
- `registry.json` is generated: run `pnpm registry` after editing a manifest.
  `scripts/build-registry.test.ts` fails when it is stale, when a folder holds
  unexpected files, or when an entry does not load in the skin it names.
- No code lives here. dependency-cruiser enforces it.

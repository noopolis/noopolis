# Architecture

Lasting decisions behind the repository. Day-to-day rules and commands live in
the root `AGENTS.md` and each package's `AGENTS.md`.

## Repository

- One pnpm workspace. `packages/model` (`@noopolis/model`) is the project
  document, `packages/builder` (`@noopolis/builder`) the web app,
  `packages/noopolis` (`noopolis`) the CLI, `packages/registry` the presets,
  `website/` the static site.
- `@noopolis/model` is DOM-free strict TypeScript: the zod schema and the types
  inferred from it, validation, the skin registry, Simfile world packages, the
  Spawnfile export and (`@noopolis/model/folder`, Node only) folder reading.
  It imports no other workspace. The builder and the CLI both depend on it.
- The street skins' geometry stays in the builder. The model's export and
  folder reader take the preview session as a function, and callers pass
  `liveSessionFiles` from `@noopolis/builder/live`.
- The CLI depends on the model and the builder, never the reverse. It imports
  builder modules by package name, so every builder module it needs must be in
  the builder's `files` list; a tarball test enforces it. tsup bundles those
  modules into the CLI, because part of the builder source is TypeScript and
  Node does not strip types inside `node_modules`. It serves the builder's
  static build from `@noopolis/builder/dist`.
- `exports/` in the CLI holds the harness files copied into exported projects.
  The builder build embeds them as text. They stay plain JavaScript because
  they run with plain `node` in the user's project.
- Everything ships static. The website copies the builder build beside its
  output and mounts it at `/`, with Starlight docs at `/docs` and a blog at
  `/blog`. Sample worlds run in the browser. No server adapter.
- Nothing is published from an agent session.

## Registry

- `@noopolis/registry` is one data package and the source of truth for the
  Library: `societies/`, `organizations/`, `teams/`, `skins/` and `behaviors/`, flat
  within a kind, categories as `tags`. Each folder has an `entry.json` checked
  by its kind's zod schema in `@noopolis/model`. `registry.json` is the
  generated index, never committed: every reader writes it first when it is missing or
  stale (`packages/builder/scripts/generated-files.ts`, `pnpm generate`).
- Kinds: a society is a world with several organizations in it; an
  organization is one chain of command, with a Spawnfile `source/` or a default
  world and skin it is usually shown in (the G7 newsroom replay); a team is one group with no world; a skin is a
  costume; a behavior is how a world runs.
- Entries reference each other as `kind/slug` (optionally `@version`). A
  composed world `includes` other entries and `overrides` fields of what it
  included, instead of copying them. Every entry names its skin, and projects
  created from it carry that skin explicitly; an entry may name a behavior the
  same way.
- Procedural worlds store their generator name and inputs. Expansion needs
  builder code (world routines, street layouts), so the builder expands them at
  load, in the browser and for the CLI; no expanded copy exists, in or out of
  git.
- `noopolis create <kind> <name>` resolves an entry in `registry.json`, builds
  its project through `@noopolis/builder/presets` and gives it a fresh
  identity. Old kind spellings, old package names and former societies still
  resolve.

## Skins and behavior

- Skin and behavior are separate and combine freely: a modern city can run in
  the Roman skin, and Roman carts can run fast and many in a modern one.
- A skin is looks only: engine, art set, vocabulary (bus becomes chariot),
  vehicle dressing per transport kind and network dressing per network (rail
  drawn as water is a canal, and its vehicles run where the rails were).
- Dressing is by id, never by skin: a transport kind names a vehicle model
  (`bus` drawn as `carriage`, `tram` as `ox-wagon`), a network a surface
  (`road` in `stone-paving`, `rail` in `cart-ruts`) and `furniture` a style
  per kind (`lamp`, `stop`, `station`, `crossing`). The street engine keeps one
  model or paint per id; a skin that names none gets its layout's own. Only
  drawn scenes carry a dressing, so a model that changes shape moves nothing
  the session reads. The view lists what it dressed on the world pane
  (`data-dressing`, `data-live-vehicle-models`). The
  model keeps only what must be code per skin id (camera, kept root, group
  match) and joins it with the entries in `createSkinCatalog`.
- Civic places are behavior, their buildings looks. The model's civic catalog
  (`place-kinds.ts`: city hall, courthouse, police and fire stations,
  hospital, post office, temple, theater, stadium, baths, bank, museum,
  library, archive, square) gives each kind its needs, hours, staff and
  visitors; a team holds one as its `buildingUse`. A skin's `places` names
  each kind and picks its building model by id (`city-hall` drawn as
  `clock-tower-hall`, `civic-center-tower` or `curia`); the street engine
  keeps one builder per model (`layout/civic-*.ts`) and draws it on the lot
  the plain workplace had, with the same entrance. A test requires a name
  and model for every kind in every street skin.
- A skin dresses agents the same way (`characters`): an outfit per civic role
  (the `dress` of the role a person holds: civilian, police, government, judge), then
  per kind of civic workplace, then civilian variants chosen by agent id. The
  street view resolves outfits on the drawn scene's mesh (`mesh.outfits`) and
  the detailed bodies wear them as part of the chassis and helmet, so clothes
  follow every pose and stride. The session never reads them.
- Bodies wear looks (`skins/body-looks.ts`): today's robot, more robots, people, pets and city animals. A
  world picks a mix of shares (`bodyLooks`, looks or whole families) and a person may wear a look of their own
  (`bodyLook`); without either everyone stays the robot. A registry entry may declare the mix its world starts
  with (`bodyLooks`): every real-city preset opens with people and a few robots. The mix is deterministic for the project id: named
  people split exactly by the shares, the crowd by a seeded hash of each member's id (`body-mix.ts`). Looks
  only: the session never reads them. Each look draws its own model at two levels of detail and moves by its
  own gait in the scene shader (`shared/layout/body-gait.ts`), so it works in every render look format.
  A person or pet is generated from a seed of its id (build, age, face, hair, clothes, breed, coat) out of
  shared instanced parts, and carries its own eight colours per instance (`shared/layout/look-palette.ts`).
- A project chooses its skin explicitly (`sceneRenderer`). Another skin on the
  same engine keeps the world's layout (`worldLayout`, the skin that laid it
  out), so a skin change never moves anything the simulation reads. Tests
  compile every registry project in every same-engine skin and require
  byte-identical output.
- A skin dressing another skin's layout paints it in its own art set
  (`dressedArchitecture`): Rome on a Metropolis draws Roman walls,
  roofs, roads, signs and carts over the same lots, paths and stops. The art
  set reaches the street view only through its `StreetDressing`; the live
  session builds scenes without one.
- Behavior is configuration: a transport kind is the network it rides (road,
  rail, water, air, foot) times how it serves riders (line, on demand,
  private), tuned per line kind by speed, terminal dwell and fleet; travel
  modes say which private kinds residents take. Prior art is GTFS route types
  and Cities: Skylines' vehicle AI versus asset.
- A behavior preset (`behaviors/<slug>`) bundles those settings. A project
  references one (`behavior: "behavior/<slug>"`) and its own
  `behaviorSettings` override it field by field; compile applies the preset,
  then the project. `modern-city` is today's defaults and changes nothing;
  `historical-rome` is slow, rare lines and no cars or bicycles.
- Only settings the compiled Simfile carries are in the schema. Place opening
  hours, vehicle capacity and acceleration wait for Simfile fields.

## Civic order

- A project's `civics` holds a role catalog, a government and a rulebook
  (`packages/model/src/civics/`). A role has a rank (1 is highest), the role
  it reports to (always of higher rank), permissions (`read`, `enact`,
  `enforce`, `judge`) and the costume skins dress it in (`dress`). A person's
  `civicRole` names a role; without a catalog the default one applies (mayor,
  legislator, judge, police officer, civilian), and a costume id saved before
  the catalog still dresses and grants nothing.
- The government is a team in a city hall (drawn as the curia in Rome). It
  changes laws directly: anyone whose role may enact adds, amends or repeals
  rules. Voting and elections are not modelled yet.
- Rules use the ADICO grammar of institutions (Crawford and Ostrom):
  attributes (role ids, none for everyone), deontic (must, may, must not),
  aim, conditions and or else. Each rule carries the version of its text; the
  editor shows it as one sentence (`ruleSentence`).
- The agenda lists the changes and violation reports the browser run plays,
  each by one agent at one tick; `lawHistory` folds it over the opening
  rulebook and refuses changes the code at that moment does not allow.
- Spawnfile has no rank, reporting line or permission fields, so the order
  goes where its spec puts coordination rules beyond the manifest: a `Civic
  order` section in the top TEAM.md and a `Civic role` section in each
  holder's AGENTS.md. Holders get the `rulebook` stdio MCP server
  (`packages/noopolis/exports/rulebook-mcp.mjs`) from a read-only bundle
  (`infrastructure/civics.tar`) with the tools their role allows; the server
  checks the role too and journals each change with the Simfile act it stands
  for.
- Simfile holds numbers, not text, and records one agent act, `world.act`
  (variable:set on a variable fed by one agent). Each rule is a global
  `law_<rule>` variable holding the version in force (0 when not in force),
  each reporting officer a `civic_reports_<agent>` counter, and each agenda
  item a browser agent decision. The ledger records the change as a
  `world.act` whose act id ends in `civic.<agenda id>`; the live dock's law
  history, the activity log and a replayed session file read the text from
  the agenda (`civicEventOf`, `civicRecording`).
- In the registry, Imperial Rome seats the Senate of Rome in the Curia
  (consul, senator, praetor, aedile, vigil, citizen; four laws; a grain dole enacted,
  a light scale reported and the cart law amended in the run), and Midtown Manhattan
  seats Manhattan Community Board 5 with the default roles and three civic laws. Their exports
  gain the civic docs, the rulebook tool and bundle, the law variables and the
  agenda decisions; the roles match the outfits their workplaces already gave,
  so nothing drawn changes. Every other entry compiles as before.
- Upstream gaps, left at this seam: Simfile variables carry no text (the
  design's variable `description` is not in the schema), a fed variable has
  exactly one writer, and the live `world_act` tool binding has not landed;
  Spawnfile has no org-wide shared mutable store across containers, so each
  agent's rulebook tool journals its own changes for a driver to queue.

## Builder layers

- `packages/builder/src` is layered from bottom to top: `ui/` (domain-free
  design system), `worlds/`, `simulation/` (live, export, world, summit,
  cities, catalog), `workbench/` (React feature slices over `workbench/shared/`) and
  `app/` (the shell), plus `assets/`. Every folder may import
  `@noopolis/model`; every folder and feature sits behind an `index.ts`.
- Files went where their imports put them, so the folder graph is acyclic.
  dependency-cruiser fails on cycles, orphans, unreachable modules,
  unresolvable imports, devDependencies in shipped code, relative imports
  across workspaces, builder imports of the CLI, code in the registry, imports
  that bypass a barrel, and production imports of a higher layer. Tests may
  reach higher layers for fixtures.

## World engines (phase 4 of the rewrite)

- `worlds/` holds three engines: street (city, metropolis, real cities),
  building (office building, summit hall, robot mind) and hierarchy. Summit
  and mind are art sets of the building engine, not engines of their own: the
  same cutaway building view draws them, with summit decks and the mind's
  voice as options.
- `WorldEngine` (`worlds/core/`, exported by `worlds/contract/`) is the seam: `mount` with a canvas, the
  project, view state, callbacks and the skin's dressing returns a view
  (`draw`, `resize`, `zoom`, `fit`, `pick`, `setLiveFrame`, `dispose`), and
  `thumbnail` draws a still. `worlds/manifest.ts` lists the engines; the host
  mounts whichever one a skin names. React panes and three.js scenes replace
  one manifest entry at a time.
- Each engine and `shared/` split `layout/` (pure geometry), `three/`
  (DOM-free meshes and the three.js renderer) and `view/` (the DOM side). The
  hierarchy engine was the three.js pilot, the building engine followed and
  the street engine came last; all three draw through three.js
  ([three-migration.md](three-migration.md)). Houses and offices are entered
  from streets, so most interior and building geometry is shared, and the
  building engine's own layout is small.
- The street scene builders live in `engines/street/layout/` and build a scene
  as solids: polygons with colour and owner, no vertex buffers. The live
  session and the CLI read them through `contract/services.ts` for clearance
  (stop shelters, waiting bays, lamps, visitor spaces) and reach no `three/`,
  `view/` or three.js module (`session-reads-layout`). The view builds the
  same scenes with names lettered through a dressing from `three/`, and
  derives the vertex buffers there.
- A real city is a folder of data in the registry (`cities/<id>/`, see
  [cities.md](cities.md)): its configuration, GeoJSON areas and the baked
  OpenStreetMap map. The street engine lays every city out by the same
  general rules; a city adds only bespoke landmark builders in code.
  Amsterdam's old centre is the first. Only a whole world runs on a city's
  map. A district that asks for it inside a grid world is laid out as any
  grid district. A society can be laid onto any area of a city (`mapArea`)
  without code that knows the city.
- The skin's vocabulary and transport names reach engines through the
  contract. The street engine names vehicles and transit with them, so the
  Imperial Rome's cars are carts and its boats are Tiber barges.

## Model and world

- People have stable identities across teams, households and circles. Team
  memberships and directed relationships refer to those identities. The map,
  3D view and inspector edit the same society.
- The canvas shows parentage by enclosing child frames. Children store offsets
  relative to their parent; the same geometry drives placement, focus,
  dragging and relationship endpoints.
- Each preset creates independent people and keeps its roles, layouts and
  ties. A saved society becomes one organization on the destination canvas.
  User presets stay in the browser's workspace.
- Skins are registry entries joined with the model's skin rules. Every engine draws an observed
  frame through `setLiveFrame(frame)` and keeps no clock. A camera change or a
  skin change uses the current observations from the same run.
- Street skins draw and route through one physical path network. Rooms supply
  openings and stairs; streets supply walking surfaces, lanes, stops and
  entrances. The same paths serve every resident between two places. When a
  route is missing, World names the missing connection.
- The society author supplies destinations, travel mode and time. Simfile owns
  the clock, departures, arrivals and physical availability. Spawnfile owns
  agents, teams and tool grants. Moltnet rooms carry messages only.
- Local trips and weather compile into Simfile declarations; decisions compile
  into Spawnfile policies. The editor exports public Spawnfile sources and
  saves local folder revisions.
- Mneme recall stays scoped to the selected character. Imported recall packets
  live in the current browser session; the inspector shows only their prepared
  sections. Applying a personality edits `SOUL.md`; a starting memory writes
  `MEMORY.md`.
- Marketplace entries describe reusable MCP services and optional skills. Each
  use names a resource, the group that shares it and who may read or change
  it. The service must enforce access too.

## Tooling (phase 1 of the rewrite)

- pnpm workspaces, a strict `tsconfig.base.json` (strict, `noImplicitAny`,
  `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) and one project
  per package, built together by `tsc -b`.
- TypeScript everywhere; the builder kept JavaScript under `allowJs` while it
  converted folder by folder (finished in phase 5). Its barrels emit declarations
  into `types/`, and the package `exports` map carries a `types` condition, so
  TypeScript consumers see them.
- Node 22.18+ runs repo scripts as `.ts` directly (type stripping, `.ts`
  import extensions). The CLI is bundled with tsup.
- Vitest runs every workspace's tests. Browser tests use headless Chrome
  through `playwright-core` when `NOOPOLIS_PLAYWRIGHT` is set.
- Golden render snapshots of the seven skin presets guard the planned move of
  the renderers to three.js and the panes to React.
- ESLint bans `any`, `@ts-nocheck`, raw HTML writes and JavaScript files in
  the builder source. The shrink-only lists that tracked the last JavaScript
  and raw HTML files emptied with the street port and were removed.
- Nightly Full verify runs `pnpm verify --browser` with one build and one test pass.
  Pull request CI checks types and runs the fast test tier. Use `pnpm test:focus`
  for direct checks while editing and `pnpm verify:fast` for related fast tests.

## Model package (phase 2 of the rewrite)

- Types are the contract: each design type is `z.infer` of a schema in
  `src/project/schema.ts`. `validateSociety` keeps its friendly rules and then
  checks the schema, so it returns a typed `Society`.
- Workspace tests and the builder's Vite config read the model's `src/`;
  Node consumers load the tsup `dist/`, and `tsc -b` writes the declarations.
- Exported project checks bundle the model's access and project config
  source. A strict conversion keeps that code identical, but esbuild's
  minified identifiers follow the source text, so `checks/wiring-support.cjs`
  changes names whenever those files change.

## React panes (phase 5 of the rewrite)

- The builder is strict TypeScript; the world drawing code followed when the
  street engine moved to three.js.
- Every pane is a React component rendering the DOM the string panes used to
  build, so the browser tests and golden renders held. Clicks still flow
  through `data-action` delegation to the dispatcher in `app/`.
- Dialog forms render through one host on `#dialog` and still read their
  values with FormData on submit. Imperative controllers (canvas drag and
  zoom, wires, engine mounting) stay imperative and typed, fed by refs.
- Workbench features never import each other; `app/` composes them (the
  Library gets its world preview as a slot). `workbench/shared/` holds what
  two features need, including `ViewState`, the page's mutable view object.
- `core/` dissolved: canvas layout, group scopes, workspace merge and the
  Library file format moved to the model; skins and live-frame helpers to the
  world contract; icons and text helpers to `ui/`; page routes to
  `workbench/shared/`. `presets/` became `simulation/catalog/` and keeps its
  `@noopolis/builder/presets` subpath.
- Plain Node loads `simulation/` and `worlds/` behind the CLI server, so no
  JSX may sit there; `ui/` splits its plain helpers (`index.ts`) from its
  components (`components.ts`).

## Planned

- Move `world/` into the model, now that the live session reads street
  layout alone.
- Feed the rest of the skin vocabulary into labels; today vehicle and transit
  names and the street view's district word use it.
- Paint the neighborhood (city) layout and the building engine in a dressing
  skin's art set too; today only the Metropolis layout repaints.
- Describe the population by rules: groups, traits, visitors and players ([population.md](population.md)).

# Noopolis

Build a society, organization or team in your browser. Open a city, follow
its residents through the day and see how a change affects their routines.
Export the design, agent instructions and simulation as Spawnfile and Simfile
projects.

## Start the Builder

Use the Node.js version in `.nvmrc` and the pnpm version in `package.json`.
From the repository root, run these commands.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

Open the address Vite prints. Choose **New simulation**, filter by **Cities**
or scroll to **Pompeii** to expand its row (open **Options** inline if you want
to rename it or start with an empty map), and click **Start Pompeii**. Use
**Find** to visit a person or place. Open **My projects** to go back.

The browser keeps projects in local storage. Export a copy before clearing
site data or moving to a different device. For file-based saves, see the
[folder launcher](#folder-launcher).

## Repository

| Path | Package | Role |
|---|---|---|
| `packages/builder/` | `@noopolis/builder` | Browser editor and the static build |
| `packages/model/` | `@noopolis/model` | Project format, validation and export |
| `packages/ui/` | `@noopolis/ui` | Design tokens and shared controls |
| `packages/noopolis/` | `noopolis` | Local folder launcher and command-line tools |
| `packages/registry/` | `@noopolis/registry` | Library presets, city maps and source credits |
| `website/` | `@noopolis/website` | Static website, Builder, docs and blog |
| `scripts/` | | Registry generator and verification |

`pnpm test:focus` runs the closest quick checks for your edits.
`pnpm verify:fast` checks types, lints changed files and follows imports in the fast tier.
Pull requests run types and the fast tier. Nightly verification builds once and runs
the full suite once with headless Chrome and golden snapshots enabled.
The website output in `website/dist` is fully
static. Lasting design decisions are in [docs/architecture.md](docs/architecture.md).
See [CONTRIBUTING.md](CONTRIBUTING.md).

## Using the builder

Use **Build** to change the world. Open **Measure** to add an instrument
and inspect a run. Project settings include the population, rules and clock.

To check a recorded run for missed speech, interrupted tasks, stalled trips and
unreconciled purchases, see [interaction evaluation](docs/interaction-calibration.md).
Use `noopolis eval <run-dir>` for those checks. The older `noopolis grade`
command reports a dialogue heuristic. Neither score measures a percentage
of human realism. The [Almagro study](docs/interaction-results.md) and
[follow-up trials](docs/interaction-trials.md) compare the minute-by-minute
evidence with independent observations. The [repeated comparisons](docs/interaction-repeats.md)
keep both the frozen scores and later findings.

The editable design is in `noopolis.json`. Group memberships connect residents
to their homes and daytime places. Agent trips store their destinations, times
and travel modes. Export writes the agents and teams as nested Spawnfiles.
It writes routes, vehicles, stops and pedestrian paths to the Simfile used
by both the World view and the downloaded runner.

Choose **Play the newsroom** to follow the Clank & Slop newsroom in Berlin through a day: the morning conference, research trips, the page conference and the paper going out at 18:00.
The World clock opens the activity log. **Session** edits travel times, scripts,
probabilities, the seed and the forecast. The weather package adds sun, clouds,
rain, wind and ground wetness to the Simfile. A browser worker runs the actual
Simfile and Spawnfile engines, including their local room transport.

In **Session**, open **Public transport** to add city buses, set the fleet
size or choose a train or tram. Buses come with a signed station where they
pause after each circuit. Rail vehicles run between platforms and return to
their terminus. You can combine either rail service with buses. Open the
World clock to see each vehicle's next stop, layover and passenger count.
City sessions start with a full local day. In **Session**
you can switch daylight on or off and choose a scripted or weighted forecast.
Streetlights turn on at dusk. Clouds travel above the buildings, and rain
lands on the roofs and pavement as you orbit or open a floor. Buildings carry
their names in raised rooftop letters. Park names float above the trees as
3D letters. Click the lettering to focus on its building or park.
**Find a place** opens an overhead street map. Type a name or filter by
neighborhood, building, park, agent or transit. Click a pin or press Enter
on a search result to visit it. During playback, agent pins use the same
positions as the World view. Escape returns to your previous view.

Neighborhood names float above their own blocks. They face the camera as
you orbit. Hover a name or reach it with Tab to outline that neighborhood.
Click, tap or press Enter to explore it.

In World, choose **Close road** or **Close walkway**. Move the pointer over
the map to highlight a block, sidewalk or crossing. Click or tap to close
it. Closed sections have barriers. Click again to reopen one. Drag to move
the camera. With the tool active, arrow keys highlight a section, Enter
toggles it and Escape returns to navigation.

Road closures affect cars, buses and carts. Walkway closures affect people
walking to a building, bus stop or parked car. Agents can finish crossing a
section they already entered. They detour or wait if their way ahead is
closed. Edits work while paused. The project saves their timing and exports
them with the Simfile so the same day can be replayed.

**Download session** records the seeded day as JSONL. **Export** includes the
definitions, the same engines and a Node runner. In the extracted project,
`node preview/play.mjs --verify --record` checks and records a full loop.
Worlds with weather also include a read-only `weather_current` MCP tool.

Each society preset shows a miniature of its groups, agents and connections.
Use the trash button beside a saved project or choose **Delete society** in
the open society’s menu to remove its browser copy. For a connected folder,
**Reopen folder project** opens the saved files again.

Drag a portrait into a group to add a
membership. Connect two nodes to define their relationship. With a keyboard,
select a “Connect from” port followed by a “Connect to” port. Teams sit inside their parent group. Dragging
the parent header moves its entire organization.

The organization canvas opens with its immediate groups inside the parent
frame. Each folded group shows its member count. Open a group to see who belongs.

Projects open in **World**. Choose **Canvas** to edit the graph or **Split**
to work in both views. The cameras are independent. **Settings** opens the
project inspector. Selecting a group or agent shows its settings there.
Organizations open at
an isometric angle. Zoom toward a group or
click it to go inside. Zoom out one level or follow the path back. Small teams
show their robot avatars in the overview. Drag to pan, hold Command to orbit,
or choose either control below the scene. **Fit view** frames the active view.
The group editor lets you choose its visual skin.

Robot faces follow the pointer and stay with each agent across groups.
Add `?faces=portraits` to the Builder URL to use saved human portraits.

Agent profiles hold stories, goals, personality traits and daily trips.
Use the Routine tab to set a departure time, travel duration and media along
the way. The generated AGENTS.md includes these journeys. The Memory tab opens
a prepared Mneme packet for one agent. Every agent in a sim starts as a
mechanical NPC, and an export of it deploys no agent. Make one an **LLM agent**
in its Mind tab to give it Daimon, then choose its runtime, model, private
Mneme bank and dream interval. AGENTS.md holds the instructions and SOUL.md
sets the voice. Teams and societies have an editable TEAM.md.

**Tools** shows each installation and which group supplied it. In an agent
profile, **Group tools for export** selects the memberships used to build
its Spawnfile. **Simulation** in project settings edits the clock, variables,
generators and rules. Add **Local weather** there or in the Library.

OpenClaw, PicoClaw and Daimon compile with the included Spawnfile adapters.
Hermes Agent, OpenCode and OpenFang need additional adapters. OpenClaw and
PicoClaw produce actual dream jobs. The current Daimon adapter retains
the private bank and does not emit the requested dream timer.

## Share a library

Open **Library** to browse the Noopolis examples, your saved definitions, or
a library someone shared. The sidebar lists the object types in each source.
Choose **Import library** there and paste the URL of the author’s JSON index.
Use **View details** to inspect a group, its agents and relationships, or a tool's
definition. **Open agent** opens the profile editor. **New agent** starts an
independent profile. Both save into **My library**. The editor can copy a voice
preset into SOUL.md, set starting memories and attach tools. To use an entry in a
project, select its destination or create a project from the card. Imported items
also appear in the node palette.

The index names each entry and provides its definition inline or by URL.
Relative links resolve against the index's final address, including redirects.
For example, this index points to an organization and includes an agent.

```json
{
  "format": "noopolis.library.v1",
  "id": "night-shift",
  "name": "Night Shift",
  "entries": [
    { "id": "desk", "kind": "organization", "name": "Night desk", "url": "./desk/noopolis.json" },
    { "id": "relay", "kind": "agent", "name": "Relay", "definition": {
      "format": "noopolis.agent.v1",
      "agent": { "id": "relay", "name": "Relay", "role": "Editor", "prompt": "Check each source before filing." }
    } }
  ]
}
```

Society, organization, team and family entries use the exported
`noopolis.design.v1` document. A family is a team with a Household root.
An agent entry uses `noopolis.agent.v1`. Servers, toolsets, bundles,
personalities and starting memories use `noopolis.asset.v1`. Their kind names
are `server`, `toolset`, `bundle`, `personality` and `memory`. Tool entries
carry their resolved MCP connections. Personality and memory entries carry
Markdown in `asset.text`.

Star a profile or group, or choose **Save to my library** in the project menu.
In **My library**, **Export library** downloads a named, self-contained JSON
file. Recipients can open that file directly or import its URL. A static host
serving an index or definitions across origins must allow browser access
through CORS. The browser saves the index locally and downloads a linked
definition when you use it. **Refresh** reads a new index. Existing project
copies keep their own edits.

The official organization sources live in `packages/registry/organizations/*/source/`.
Each folder holds an exported organization design or a team Spawnfile with
its Markdown and members. Vite includes these in the offline app and builds
an example index with relative URLs. Open `/library.json` on your local server.

## Presets

Choose **Add node**, press **N**, or use the plus on a group to open the searchable component palette. Click a result, press Enter in the search box, or drag an item onto the canvas. Drop a group inside another group to nest it. **Browse Library** opens the full catalog.
Each copy has editable people, leadership and relationships.

For a society, choose a real city (**Amsterdam**, **Berlin**, **Florence**, **Paris**, **Tokyo**, **Pompeii (AD 79)** or **Imperial Rome (AD 320)**)
or a real neighbourhood (**Midtown Manhattan**, **Times Square**, **Zehlendorf** or the **NDSM Wharf**), for a society with real streets,
schools, workplaces and public transit. Each resident belongs to a family and a
school or workplace. Both memberships have private Moltnet rooms.
**Export** downloads the nested Spawnfiles, Simfile and editable design.
Each project ZIP includes offline wiring tests. From the extracted folder run
`node --test checks/project.test.mjs`.

Journeys describe local routines in agent prompts.

The Library also includes **G7 world** and **G20 world**.
Each opens with editable member delegations, named officeholders and dated
roster sources. The EU has both of its presidents. The G20 also includes the
African Union and its Commission chair.

**G7 newsroom replay** opens the Évian summit society on 15 June 2026.
Choose **Open replay** to browse eight reports from the preceding seven days.
Pick a speaker, edit the delegation’s interests and follow a representative’s
brief through a modeled policy commission. Record a forecast before revealing
themes from the leader’s public summit record. The editable baseline runs
offline. **Training data** downloads Paideia cases from four summits. The
regular project export contains the news and agent instructions. [News archive](https://data.gdeltproject.org/events/index.html)

In the organization presets, **Clank & Slop** opens a portable editorial newsroom with Brass as chief, twelve Daimon agents and six local rooms. Its roles and handoffs follow the checked-in newsroom. Production services and human publication are managed in the source project.

**Amsterdam Civic Assembly** is an organization preset for rehearsing a public
hearing on the Magere Brug restoration with 63 scripted Amsterdam residents across
five district panels. Open a resident's **Mind** tab and edit
**Speaking lines** to write their testimony and proposal. **Export** includes the scripts, nested Spawnfiles
and a local Node harness. Open **REHEARSAL.md** in the ZIP to compile the
district panels and run the roll call. Each transcript entry names the round,
speaker and line. The rehearsal uses no model or account.

Standalone organizations and teams appear under **My projects** in the palette of other projects. Star a group or choose **Save to my library** in the project menu to keep a reusable snapshot.

Create MCP servers, select their tools into toolsets, and group toolsets into
bundles. The starter endpoints describe services you supply. Drop an item on
a person, group or empty canvas. The **Tools** tab shows inherited connections
and lets each agent enable individual tools. Reconnect a Library item to
apply a newer configuration to an existing placement.

## Folder launcher

Build the command-line tools and create a fresh Amsterdam project in a temporary folder.
Open the local address the launcher prints.

```sh
pnpm install --frozen-lockfile
pnpm --filter 'noopolis...' build
project=$(mktemp -d)
node packages/noopolis/dist/noopolis.js create society amsterdam "$project"
node packages/noopolis/dist/noopolis.js "$project"
```

`noopolis create <society|organization|team|skin> <name> [dir]` writes a
project from a registry entry into an empty folder.

Saves create revisions under `.noopolis/revisions`. Export downloads nested
Spawnfiles, agent and team Markdown, and MCP connections. A standalone team or organization exports its own root Spawnfile. Societies also include a linked Simfile and a local Moltnet configuration. A society with network follows needs Moltnet
v0.1.20 or later. The ZIP also carries the editable society. Authored memory
documents and session-only recall packets have separate roles.

## Development and production

Vite serves the source with React Fast Refresh. `pnpm start` runs the same app.
Use `pnpm start ./my-society` to edit an existing folder in development. The packaged
folder launcher serves the production build on loopback.

`pnpm build` writes the static app to `packages/builder/dist/`. Run
`pnpm --filter @noopolis/builder preview` to open that build locally. Static servers can serve it at the root or a subfolder,
including direct visits to Canvas, Agents and Library. For a standalone
offline copy, open the generated `packages/builder/dist/offline.html`.

Builder code lives in layered feature folders under `packages/builder/src/`, each
behind an `index.ts` barrel; `pnpm lint:deps` checks the layers, cycles and
package boundaries. React owns the menus, palette, inspector and editor surface in `packages/builder/src/app/`.
Wouter handles client navigation. The editor surface mounts and disposes the
canvas engines. The build compiles the official organization folders into the Library.

`packages/model/src/skins/renderers.ts` registers the skin name, team-type matching rule, camera and
drawing engine together. Office buildings and summits share an engine.
An explicit skin takes priority. Team types and skins are editor metadata in the
exported `noopolis.json` companion, alongside ordinary Spawnfiles.

## License

The project code uses the [MIT license](LICENSE). See [third-party notices](THIRD_PARTY.md)
for model, artwork and city data credits and licenses.

# Noopolis

Noopolis is a local React app for building agent societies, organizations and
teams with Spawnfile and Simfile. From this checkout with Node.js 22 or later,
start the Vite development server.

```sh
npm ci
npm run dev
```

Open the address Vite prints. [Local Noopolis app](http://127.0.0.1:55520/)
Choose **New society**, **New organization**, **Use a preset**, or **Open saved**.
Projects are saved in this browser. Open a project to enter its canvas and agent roster.
An editor bookmark opens that project. Home returns to the project list.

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
[Open portrait mode](http://127.0.0.1:55520/?faces=portraits) to use saved human portraits.

Agent profiles hold stories, goals, personality traits and daily trips.
Use the Routine tab to set a departure time, travel duration and media along
the way. The generated AGENTS.md includes these journeys. The Memory tab opens
a prepared Mneme packet for one agent. Edit a profile to choose its runtime,
private Mneme bank and dream interval. AGENTS.md holds the instructions and
SOUL.md sets the voice. Teams and societies have an editable TEAM.md.

**Tools** shows each installation and which group supplied it. In an agent
profile, **Group tools for export** selects the memberships used to build
its Spawnfile. **Simulation** in project settings edits the clock, variables,
generators and rules. Add **Local weather** there or in the Marketplace.

OpenClaw, PicoClaw and Daimon compile with the included Spawnfile adapters.
Hermes Agent, OpenCode and OpenFang need additional adapters. OpenClaw and
PicoClaw produce actual dream jobs. The current Daimon adapter retains
the private bank and does not emit the requested dream timer.

## Newsroom bulletin

Follow Spool-8’s bulletin to Dial-6 through a public room or a private network copy. A bus-stop board uses a Simfile sense grant. The private copy needs a receiving Moltnet server at v0.1.20 or later. Download and open the example folder to edit the cast and inspect its source rooms. [Open the local distribution example](http://127.0.0.1:55520/bulletin).

## Contribute an organization

The Marketplace builds from `marketplace/organizations/`. Each subfolder holds one
organization. A pull request can add just that folder. The directory name is its
stable listing ID. Use lowercase words separated by hyphens.

Include the `noopolis.json` from an exported organization, or a root team
`Spawnfile` with its referenced local projects and Markdown documents.
The build reads these as data and checks that the organization can export.
Names, descriptions, roles and diagram previews come from the project itself.

From a checkout with Node.js 22 or later:

```sh
npm ci
npm run build
npm test
```

In the running app, choose **Marketplace**, then **Organizations**.
**Create organization** opens an independent local copy. With a project open,
**Add to canvas** nests a copy inside the selected group. Open a pull request
with the example folder. The PR check builds the static catalog. The next site
build includes accepted examples. Builds on GitHub also link contributors to
the source folders and the pull request form.

## Presets

Choose **Add node**, press **N**, or use the plus on a group to open the searchable component palette. Click a result, press Enter in the search box, or drag an item onto the canvas. Drop a group inside another group to nest it. **Browse Marketplace** opens the full catalog.
Each copy has editable people, leadership and relationships.

Choose **Use a preset**, then **Canal Ward**, for a fictional town with 200
residents in 50 households. Set the household count before creating the town.
Each resident belongs to a family and a school or
workplace. Both memberships have private Moltnet rooms. Relay-001 at the Canal
Ledger starts with the only copy of a notice about the East Footbridge.
**Export** downloads the nested Spawnfiles, Simfile and editable design.
To generate a smaller town from this checkout, run
`node scripts/export-canal-ward.js ./my-ward 8`. The last argument selects
1 to 50 households. Choose a new output directory.

Spawnfile currently compiles up to 128 residents in a single organization.
The 32-household version compiles together with 125 residents, both private
rooms per resident and all school and workplace links. For the full design,
each of the five residential district Spawnfiles compiles its 40 residents
with their family rooms. Journeys describe local routines in agent prompts.

From the welcome canvas, **Use a preset** offers **G7 world** and **G20 world**.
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

**Canal Ward Assembly** is an organization preset for rehearsing a public
hearing. Choose up to 50 households for a cast of 200 voices. Open a
resident's **Edit profile** and change **Speaking lines** to write their
testimony and proposal. **Export** includes the scripts, nested Spawnfiles
and a local Node harness. Open **REHEARSAL.md** in the ZIP to compile the
district panels and run the roll call. Each transcript entry names the round,
speaker and line. The rehearsal uses no model or account.

Standalone organizations and teams appear under **My projects** in the palette of other projects. Star a group or choose **Save as preset** in the project menu to keep a snapshot under **Saved presets**.

Create MCP servers, select their tools into toolsets, and group toolsets into
bundles. The starter endpoints describe services you supply. Drop an item on
a person, group or empty canvas. The **Tools** tab shows inherited connections
and lets each agent enable individual tools. Reconnect a Marketplace item to
apply a newer configuration to an existing placement.

## Folder launcher

With Node.js 22 or later, open a local folder in the editor.

```sh
cd /Users/apresmoi/Documents/noopolis-org/noopolis
npm ci
npm run build
npm install --global .
mkdir -p .local/my-society
noopolis .local/my-society
```

Saves create revisions under `.noopolis/revisions`. Export downloads nested
Spawnfiles, agent and team Markdown, and MCP connections. A standalone team or organization exports its own root Spawnfile. Societies also include a linked Simfile and a local Moltnet configuration. A society with network follows needs Moltnet
v0.1.20 or later. The ZIP also carries the editable society. Authored memory
documents and session-only recall packets have separate roles.

## Development and production

Vite serves the source with React Fast Refresh. `npm start` runs the same app.
Use `npm start -- ./my-society` to edit an existing folder in development. The packaged
folder launcher serves the production build on loopback.

`npm run build` writes the static app to `dist/`. Run `npm run preview` to
open that build locally. Static servers can serve it at the root or a subfolder,
including direct visits to Canvas, Agents and Marketplace. For a standalone
offline copy, open the generated `dist/offline.html`.

React owns the menus, palette, inspector and editor surface in `src/app/`.
Wouter handles client navigation. The editor surface mounts and disposes the
canvas engines. The build compiles contributed folders into the Marketplace.

`src/renderers/` registers the skin name, team-type matching rule, camera and
drawing engine together. Office buildings and summits share an engine.
An explicit skin takes priority. Team types and skins are editor metadata in the
exported `noopolis.json` companion, alongside ordinary Spawnfiles.

```sh
cd /Users/apresmoi/Documents/noopolis-org/noopolis
npm ci
npm run build
npm test
```

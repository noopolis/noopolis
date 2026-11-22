# Noopolis worklog

## Status

Codex completed the welcome panel on the live canvas. Home offers a blank
project, an independent copy of a preset, or a saved project. Fresh static
workspaces preview Evening edition. The first project started in an empty
connected folder uses that folder. Projects and reusable presets stay local.

Add node, the group plus button and the N shortcut open the same searchable
library. Standalone teams and organizations appear in other projects' palettes.
Each exports its own root Spawnfile, leadership, Markdown and nested groups.
Societies also export their world and Moltnet files.

Headless checks covered desktop and mobile, all three project types, actor
and group editing, keyboard insertion, drag and drop, ZIP reimport and cross-tab
changes. The static subpath and the offline file both reopened saved projects.
The offline file issued zero HTTP requests. Four downloaded projects compiled
with Spawnfile, both society Simfiles validated, and a society inserted as a
group compiled with its remapped newsroom members. A fresh folder kept its
team draft through reload and saved the expected root Spawnfile.

Codex completed the four static workspace pages, agent prompts, runtime
choice, private Mneme banks, dream schedules and the local component library.
Clank & Slop supplied the AGENTS.md, SOUL.md and shared TEAM.md convention.
The editor keeps stable agent IDs and lets scopes share attached toolsets.
Source export nests group directories, keeps one source per agent, and carries
world, room and follow declarations. The default Moltnet is a loopback
configuration. Infrastructure cards describe connections to running services.

The local Spawnfile adapters compile OpenClaw, PicoClaw and Daimon. Hermes,
OpenCode and OpenFang require additional adapters. Native OpenClaw and
PicoClaw output omits MCP tool lists, so their restricted connections use
an offline MCP tool filter. Integration tests listed tools, called an enabled
tool and refused a disabled call over both local process and HTTP connections.
The downloaded six-agent newsroom compiled for all three active targets. Its
PicoClaw job file contains the edited 12-hour dream interval. OpenClaw also
emitted a dream job in the mixed-runtime pilot. The current Daimon adapter
writes memory configuration without a dream timer. The editor labels this.

Forty tests pass. Headless checks covered real navigation, Back, Forward,
refresh, cross-tab society selection, a custom MCP, toolset and bundle, native
drag and drop, exact prompt text, and a complete ZIP reimport on a static
subpath and from one offline file. Both world files and the receiver Moltnet
validated. The current sample with follows requires Moltnet v0.1.20 or later.

Codex fixed scroll zoom in the canvas and 3D views. Zoom now follows scroll
distance. Six one-pixel events at the same starting scale previously moved the
canvas from 105% to 57%. They now move it by 0.25 percentage points. Headless
checks exercised the local folder and offline HTML, including the cursor
anchor in 2D, pinching, wheel units, zoom limits, toolbar and keyboard.

The operator wants one library of ready-made societies, organizations, teams,
agent personalities, starting memories and infrastructure. A society or any
group can attach a reusable service to a particular shared resource.
In a temporary compile, three residents received the same web connection. Two
households used the same list tool with different resource addresses. A
newsroom colleague outside both households received only the web connection.
The current library adds these connections at the society, group or agent scope.

The newsroom produces dated newspaper editions. Codex verified that Spawnfile
compiles a society browser endpoint into Dial-6’s runtime configuration.
A two-team compile gave Spool-8 the optional newspaper server and omitted it
for Pica-4. Dial-6 in the transit team could use the same URL. The compiler
rejected a name-only reference there.

Codex completed the local newsroom example. Robot bodies, dot displays,
aerials and paint now vary by stable identity. The newsroom preset uses call
signs. The local preview opens the editable example in its own folder.

The downloaded Spawnfile compiled. On loopback, its pinned Moltnet v0.1.19
served public history. A v0.1.20 receiver followed the empty bulletin into a
private mirror. Dial-6 received 403 before membership and 200 after admission.
No story was posted. Simfile validated the board sense. No commute or read
was simulated. The example and actual source-room inspector passed headless
desktop, mobile and offline checks.

Codex added nested organization and team frames to the local canvas. Each
parent carries its descendants when moved. The newsroom starter's five ties
use facing ports and route around people and group headers. Headless checks
covered older saved positions, three levels of groups, sibling placement,
keyboard tie editing, and a direct Ben Price to Mara Ortiz test relationship.
A fresh browser reopened the child positions from a saved folder revision.

Robot faces are the default in the builder. The cast, character sheets,
directory and team presets share each agent’s face. Pointer tracking follows
the browser’s reduced motion setting.

The preset library ships two organizations and four individual teams. Codex
implemented the shelf, preset contents and shared insertion path. The user can
drag a preset onto the canvas or add it under a selected group.

The local HTML society editor now uses an n8n-style canvas and character sheets
inspired by The Sims. Codex owns the editor and this redesign. The folder
launcher and original Spawnfile export build on the earlier Opus contribution.
The previous design remains on the visual-builder branch.

The earlier set of 29 tests passed. Headless checks covered desktop and mobile,
keyboard insertion, native dragging, an empty canvas, saved societies, folder
revisions and offline use. The public Spawnfile CLI compiled the exported
project containing repeated teams and nested organizations.

## Decisions

The newsroom owns the issue and its Markdown text. A stable address on the
society’s web and printed copies at a newsstand can refer to that same issue.
Agents can discover the paper and choose to open it or pick up a copy. Simfile
owns the clock and physical availability. Spawnfile grants reader tools. A
Moltnet room can carry a tip or link. To study readership, the reader tool
would record which issue it returned, separately from any later quotation.

Library entries describe reusable MCP services and optional skills. Each use
chooses a resource, the society or group that shares it, and who can read or
change it. For example, a team can connect its repository, an organization
its archive or Confluence space, and a household its album, board or groceries.
Different groups can use separate resources from one service. One person can
access resources through both household and team memberships. Access must also
be enforced by the service.

The library supplies societies, teams, organizations, personalities, starting
memory documents and reusable connections. Applying a personality edits
SOUL.md. Applying a starting memory writes the agent's MEMORY.md. The private
Mneme bank is runtime state. Prepared recall packets open in the inspector.

A Markdown web can connect all residents. A publisher claims an in-world
address and puts issues there. Readers use the same browsing tools for every
paper. A civic service might expose rules and voting, with deadlines driven
by Simfile ticks. Clock integration is optional. Spawnfile can wire the
selected tools. Cross-team tool discovery remains a separate idea.

The canvas displays parentage by enclosing child frames. Moved children store
offsets relative to their parent. Older absolute coordinates supply sibling
spacing on first load. The same geometry drives preset placement, focus,
dragging and relationship endpoints.

The user accepted the mechanical face direction. Faces use stable actor IDs.
Saved human portraits are available with `?faces=portraits`.

Each preset creates independent people and retains its internal roles, layouts
and ties. A saved society becomes one organization on the destination canvas.
User presets stay in this browser’s workspace.

People have stable identities across teams, households and circles. Dragging a
person into a second group adds a membership. Ports create directed, editable
ties. Favourites retain people, group positions, leadership and internal ties.
Character sheets hold stories, traits, goals and editable daily journeys with
media encounters. Journeys are design data. Mneme recall stays scoped to the
selected character, with prepared packets held in the current browser session.
The editor exports public Spawnfile sources and saves local folder revisions.

## Next steps

Story propagation in Simfile, live agent controls and runtime ingestion
of curated Mneme ledger entries remain future work. The newsroom web and
household board cards can connect to independently provided MCP services.

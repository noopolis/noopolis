# Noopolis

Open [Noopolis](index.html) and choose **Open canvas**. Home, Canvas, People and Library are static pages. They share the societies saved in this browser. Drag a portrait into a group to add a
membership. Connect two nodes to define their relationship. With a keyboard,
select a “Connect from” port followed by a “Connect to” port. Teams sit inside their parent group. Dragging
the parent header moves its entire organization.

Robot faces follow the pointer and stay with each agent across groups.
[Open portrait mode](index.html?faces=portraits) to use saved human portraits.

Character sheets hold stories, goals, personality traits and daily trips.
Use the Routine tab to set a departure time, travel duration and media along
the way. These are authoring details in the local design. The Memory tab opens
a prepared Mneme packet for one person. Edit a profile to choose its runtime,
private Mneme bank and dream interval. AGENTS.md holds the instructions and
SOUL.md sets the voice. Teams and societies have an editable TEAM.md.

OpenClaw, PicoClaw and Daimon compile with the included Spawnfile adapters.
Hermes Agent, OpenCode and OpenFang need additional adapters. OpenClaw and
PicoClaw produce actual dream jobs. The current Daimon adapter retains
the private bank and does not emit the requested dream timer.

## Newsroom bulletin

Follow Spool-8’s bulletin to Dial-6 through a public room or a private network copy. A bus-stop board uses a Simfile sense grant. The private copy needs a receiving Moltnet server at v0.1.20 or later. Download and open the example folder to edit the cast and inspect its source rooms. [Open the local distribution example](index.html?example=bulletin).

## Presets

Open **Library** in the rail for all collections. The **Library** button on the canvas opens the drag shelf.
Drag a card onto open space to place it, or onto a group to nest it.
**Add to canvas** uses the group selected under **Add groups inside**.
Each copy has editable people, leadership and relationships.

Star a group or choose **Save society as preset** from the society menu.
Your copies appear under **Saved** across societies in the same local browser workspace.

Create MCP servers, select their tools into toolsets, and group toolsets into
bundles. The starter endpoints describe services you supply. Drop an item on
a person, group or empty canvas. The **Tools** tab shows inherited connections
and lets each agent enable individual tools. Reconnect a library item to
apply a newer configuration to an existing placement.

## Folder launcher

With Node.js 22 or later, open a local folder in the editor.

```sh
cd /Users/apresmoi/Documents/noopolis-org/noopolis
npm install --global .
mkdir -p .local/my-society
noopolis .local/my-society
```

Saves create revisions under `.noopolis/revisions`. Export downloads nested
Spawnfiles, agent and team Markdown, MCP connections, a linked Simfile and a
local Moltnet configuration. A society with network follows needs Moltnet
v0.1.20 or later. The ZIP also carries the editable society. Authored memory
documents and session-only recall packets have separate roles.

Any static server can serve the contents of `dist`, including under a subfolder.
Opening the self-contained index file directly uses full-document links in
that file so the browser can share its local storage between views.

## Development

```sh
cd /Users/apresmoi/Documents/noopolis-org/noopolis
npm ci
npm run build
npm test
```

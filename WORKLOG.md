# Noopolis worklog

## Status

The operator clarified that the newsroom produces dated newspaper editions.
The next editor proposal follows one issue from the press to a reader. Codex
verified that Spawnfile compiles a society browser endpoint into Dial-6’s
runtime configuration. The browser and newsstand are proposed features.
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

Twenty-six automated tests pass. Headless checks covered desktop and mobile,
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

The proposed tool belongs to the agent or team offering it. Spawnfile already
supports team-scoped, author-time MCP opt-in. An offer that outside agents or
teams can find by publisher would need a provider declaration and cross-team
lookup. Choosing new connections during a run is a separate design question.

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

The operator’s design decision is whether to build the newspaper example with
both a website and a newsstand. Verify that the website returns the released
issue for the simulated time and the stand offers the same issue after delivery.

Story propagation in Simfile, live agent controls and the existing constitution
remain open.

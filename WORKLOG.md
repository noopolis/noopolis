# Noopolis worklog

## Status

Codex added an opt-in robot face preview to the local builder. The canvas,
cast strip, character sheets, People directory and team presets share it.
Headless checks verified that a shared member looks the same in both groups,
renaming preserves the face, and the preview works offline and on a phone.
Pointer tracking respects the browser’s reduced motion setting.

The preset library ships two organizations and four individual teams. Codex
implemented the shelf, preset contents and shared insertion path. The user can
drag a preset onto the canvas or add it under a selected group.

The local HTML society editor now uses an n8n-style canvas and character sheets
inspired by The Sims. Codex owns the editor and this redesign. The folder
launcher and original Spawnfile export build on the earlier Opus contribution.
The previous design remains on the visual-builder branch.

Eighteen automated tests pass. Headless checks covered desktop and mobile,
keyboard insertion, native dragging, an empty canvas, saved societies, folder
revisions and offline use. The public Spawnfile CLI compiled the exported
project containing repeated teams and nested organizations.

## Decisions

The robot design uses three mechanical heads with paired eyes, small mouths
and interchangeable hardware, selected by stable actor ID. The preview opens
with `?faces=robots`. A preview profile edit preserves its portrait choice.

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

The user is choosing whether robot faces become the default.

Story propagation in Simfile, live agent controls and the existing constitution
remain open.

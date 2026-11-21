# Noopolis worklog

## Status

The local HTML society editor now uses an n8n-style canvas and character sheets
inspired by The Sims. Codex owns the editor and this redesign. The folder
launcher and original Spawnfile export build on the earlier Opus contribution.
The previous design remains on the visual-builder branch.

Ten automated tests pass. Headless checks covered keyboard connections, dragging,
households, nested groups, favourites, trips, recall, 3D, mobile and offline use.
The public Spawnfile CLI compiled a project exported from the redesigned UI.

## Decisions

People have stable identities across teams, households and circles. Dragging a
person into a second group adds a membership. Ports create directed, editable
ties. Favourites retain people, group positions, leadership and internal ties.
Character sheets hold stories, traits, goals and editable daily journeys with
media encounters. Journeys are design data. Mneme recall stays scoped to the
selected character, with prepared packets held in the current browser session.
The editor exports public Spawnfile sources and saves local folder revisions.

## Next steps

Story propagation in Simfile, live agent controls and the existing constitution
remain open.

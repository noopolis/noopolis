# Noopolis

Open [the HTML builder](index.html). Drag a portrait into a group to add a
membership. Connect two nodes to define their relationship. With a keyboard,
select a “Connect from” port followed by a “Connect to” port. Teams sit inside their parent group. Dragging
the parent header moves its entire organization.

Robot faces follow the pointer and stay with each agent across groups.
[Open portrait mode](index.html?faces=portraits) to use saved human portraits.

Character sheets hold stories, goals, personality traits and daily trips.
Use the Routine tab to set a departure time, travel duration and media along
the way. These are authoring details in the local design. The Memory tab opens
a prepared Mneme packet for one person.

## Newsroom bulletin

Follow Spool-8’s bulletin to Dial-6 through a public room or a private network copy. A bus-stop board uses a Simfile sense grant. The private copy needs a receiving Moltnet server at v0.1.20 or later. Download and open the example folder to edit the cast and inspect its source rooms. [Open the local distribution example](index.html?example=bulletin).

## Presets

Open **Presets** on the canvas to browse two organizations and four teams.
Drag a card onto open space to place it, or onto a group to nest it.
**Add to canvas** uses the group selected under **Add inside**.
Each copy has editable people, leadership and relationships.

Star a group or choose **Save society as preset** from the society menu.
Your copies appear under **Saved** across societies in the same local browser workspace.

## Folder launcher

With Node.js 22 or later, open a local folder in the editor.

```sh
cd /Users/apresmoi/Documents/noopolis-org/noopolis
npm install --global .
mkdir -p .local/my-society
noopolis .local/my-society
```

Saves create revisions under `.noopolis/revisions`. Exported Spawnfiles target OpenClaw. Browser edits also work offline.

## Development

```sh
cd /Users/apresmoi/Documents/noopolis-org/noopolis
npm ci
npm run build
npm test
```

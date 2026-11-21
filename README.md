# Noopolis

Open [the HTML builder](index.html). Drag a portrait into a group to add a
membership. Drag from one node’s right port to another node’s left port to
define their relationship. You can also select the two ports with the keyboard.

Character sheets hold stories, goals, personality traits and daily trips.
Use the Routine tab to set a departure time, travel duration and media along
the way. These are authoring details in the local design. The Memory tab opens
a prepared Mneme packet for one person. Star a group to reuse its people,
subgroups, layout and internal relationships.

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

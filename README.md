# Noopolis

Open [the HTML builder](index.html). Create people and nested teams, edit relationships, or rotate the organization in 3D. Star a team to reuse it. The Memory tab opens a prepared Mneme packet for one person.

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

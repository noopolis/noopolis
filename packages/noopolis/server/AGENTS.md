# Folder launcher

The server binds to loopback and serves the static build from `@noopolis/builder/dist`.
`developmentFolder` mounts the same folder API on the builder's Vite dev server.
Opening a folder reads its design or its Spawnfiles. Saving writes an immutable
revision and replaces a single current-revision pointer. Path handling and
Spawnfile input live in `@noopolis/builder/folder`, so the builder build can read
registry sources without importing the CLI. The browser never receives general
filesystem access.

`create.js` resolves a registry package through `@noopolis/registry/registry.json`,
gives the project a fresh identity and writes `noopolis.json` with its
Spawnfile sources into an empty folder.

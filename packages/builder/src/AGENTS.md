# Society editor

The society model uses stable identities. Team memberships and directed relationships refer to those identities. The map, 3D view and inspector edit the same society. Keep imported Mneme packets in the current session and display only their prepared sections.

The World view draws observed session frames. Compile local trips and weather
into Simfile declarations and decisions into Spawnfile policies. A camera
transition or a skin change uses the current observations from the same run.

## Folder map

Each folder is a feature with an `index.js` barrel. Files import their own
folder directly and every other folder only through its barrel. Folders form
layers; a folder imports only folders listed before it.

| Folder | Holds |
|---|---|
| `core/` | Design model and schema, validation, project format and config, skin registry (`core/renderers/`), camera presets, pure shared helpers. Imports nothing else. |
| `graphics/` | Mesh primitives, surfaces, signs and type, labels, lighting, atmosphere, weather geometry, camera input. |
| `robot/` | Robot bodies, avatars, motion and paint. |
| `render/` | Traffic models and the GPU and software city painters. |
| `street-network/` | Street graph, paths, parking, lanes, lights, transit network, routing and movement. |
| `interiors/` | Building meshes, rooms, beds, cutaways, indoor walks and floor navigation. |
| `ui/` | Small HTML helpers shared by views and panels. |
| `city/` | City, metropolis and Roman layouts, blocks, districts and the street models of each skin. |
| `street-places/` | Where places meet streets: anchors, visitor spaces, path context, pedestrian routes. |
| `live/` | Live session engine, input, runtime, frames drawn in the world and the exported live design. |
| `export/` | Spawnfile and folder export, export checks and embedded harness payloads. |
| `folder/` | Node-only project folder reading for the CLI and build scripts. |
| `world/` | World builder: population, activities, transport and daily routines. |
| `summit/` | Summit worlds, archive, replay and evaluation. |
| `presets/` | Built-in examples, templates and project catalog. |
| `orbit/` | The hierarchy engine. |
| `building/` | The cutaway building engine view. |
| `street-view/` | The street engine view, playback, finder and road controls. |
| `scene/` | World host, skin thumbnails and previews. |
| `forms/` | Agent and group forms. |
| `library/` | Library catalog, items, storage and actions. |
| `editor/` | Canvas, wires, palette, panels and editing. |
| `app/` | Boot (`entry.js`, `main.js`), page state and the React shell. |
| `assets/` | Images referenced by styles and `index.html`. |

`.dependency-cruiser.cjs` at the repo root enforces the layers (its `LAYERS`
list mirrors this table); run `npm run lint:deps`. Tests obey the barrel rule
but may import higher layers for fixtures. Harness code that a test bundles
with esbuild names module files directly, so the bundle holds only what it
exercises and never the Node-only marketplace loader behind `presets/`. A new folder needs an `index.js`, an
`AGENTS.md` with a `CLAUDE.md` symlink, an entry in `LAYERS` and an `exports`
entry in `package.json` if other workspaces use it.

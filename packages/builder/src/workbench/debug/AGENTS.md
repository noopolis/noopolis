# workbench/debug

The debug pointer: `?debug` (or `?debug=1`) in the address docks a small panel over the world so the owner can point
an engineer at an exact spot or object. `app/main.ts` imports this folder only when the flag is on, as a chunk of its
own with its stylesheet; without the flag nothing here loads and nothing draws. `pageUrl` keeps `debug` across in-app
links.

- `mount.tsx`: mounts the panel on its own React root beside the app and opens the pointer in the address (`dbg`).
- `DebugPanel.tsx`: the dock. It reads the page every 250 ms (project, city, camera, cutaway and floor, live tick and
  clock, the ground point under the cursor in world units and, on a real map, latitude and longitude). Alt+click, or
  any click while Pick is on, picks through the engine's probe; a ring tracks the clicked surface point. Moving bodies keep the offset from their origin. Copy (Alt+Shift+C) puts
  the text block and its link on the clipboard and in the panel's text box.
- `pointer.ts`: the `dbg` value: versioned JSON with short keys in base64url. Every field is optional and unknown
  keys are ignored; `pointer.test.ts` keeps a version 1 golden that must keep opening. Plain TypeScript with type-only
  imports, so `scripts/open-debug-pointer.ts` runs it in Node.
- `pointer-text.ts`: the rows the panel lists and the copied text block.
- `reading.ts`: one reading of the page and the pointer that opens it again; the preset and design hash only on Copy.
- `restore.ts`: opening a pointer, each step waiting on what the page shows: the project (made again from its preset
  under the same id when this browser lacks it), the world, the tick (the dock's `seek-tick` event pauses and steps
  there in full, `timeline/debug-seek.ts`; a pointer taken paused between ticks also holds the blend the dock marked
  on `.live-mount[data-live-blend]`, so walkers stand where they stood), the camera, cutaway and floor (`WorldDebug.restore`), then the selection (probed again at the same
  pixel, else found by id). New links mark the saved surface point with `s.hit`. Older links use the fresh probe once map tiles load. Whatever does not come back is listed in `data-problems`.
- `debug-host.ts`: what the app hands the panel, and the dock and pane readers.

The panel exposes its state for scripts: `.debug-pointer[data-restore]` (`running`, `done`, `partial`),
`data-problems`, `data-selection` (the probe as JSON) and `data-pointer-url` after a copy.

The engine side is `WorldView.debug()` (`worlds/core/world-debug.ts`), built on the first call; the street engine's is
`worlds/engines/street/view/street-debug.ts`. Other engines offer none, and the panel then shows only the project and
the tick.

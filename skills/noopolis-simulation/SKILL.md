---
name: noopolis-simulation
description: Build and prove a Noopolis simulation scene from a plain request, such as "Show Mara, Julian and Ines applauding at 21:00 in their Almagro flat." Writes one compact noopolis.json in a new folder, validates it, compiles it, plays it in the local editor in headless Chrome, proves the event with images and checks, and returns a reopen command. Use for Noopolis scenes and requests to add or verify simulation instruments for queues, stock or arrivals.
---

# Noopolis simulation

You write one file: `noopolis.json`. Never write a Spawnfile or a Simfile, not even as text inside the design. Those are compiled outputs.

## 1. Preflight

Run the preflight from this skill folder, using the path you loaded this skill from. Do not resolve symlinks in it:
the install receipt sits beside that path.

```sh
node <this-skill-folder>/scripts/preflight.mjs
```

It prints the `CHECKOUT` folder and two commands, `NOOPOLIS` and `CHECK`. Use them exactly as printed. If it fails, stop
and show its message to the user.

## 2. Where to run

- One home, a few residents, no model calls: run everything here, on this machine.
- A batch of scenes, long recordings, or residents that think through a model: these belong on the 4090 or a Colab
  GPU. Read `references/colab.md`, then ask the user before you start. It uses the network and Colab costs money.

## 3. Write the design

For a measurement request, read the project probes section of `references/authoring.md`.
Declare the requested checks in `society.dynamics.probes` before compiling. Preserve existing checks.
For a queue and a delivery, copy `references/supermarket.noopolis.json` as `noopolis.json`.
Validate it, then use `<NOOPOLIS> open <folder>` and play the seven ticks.
Check the sidebar for four waiting at 09:01 and ten sold at 09:04.
Each minute plays in two seconds unless you set `liveSession.speed`.
At the end, choose Session, Systems, Download session. The zip includes the recorded inputs and `receipt.json`.
For a local replay, compile into an empty folder and run `node preview/play.mjs --record --verify` there.
A later `node preview/play.mjs --verify` checks the saved files in `scene-run/` against the replay.
The household proof below checks applause only. For other designs, use these defaults.

1. Pick a short project id from the request, for example `evening`.
2. Make a new empty folder named after it in the current directory.
3. Copy `references/example.noopolis.json` into the folder as `noopolis.json`.
4. Change only what the request needs:
   - `society.id`: the project id.
   - `teams[0].id`: the home id. In Almagro, use `home-mara-julian` for a flat on Avenida Rivadavia.
   - `teams[0].homeDay.moments[0]`: `at` is the event time (24-hour `HH:MM`), `minutes` is its length, `act` is `applaud` or `window`.
   - `people`: one `{ "id": "..." }` per resident, lowercase, ASCII only (Inés is `ines`).
   - `liveSession.startMinute`: the event time in minutes after midnight, minus 2 (21:00 is 1260, so 1258).
   - `liveSession.ticks`: the event length plus 7. Keep `simSecondsPerTick` at 60.
5. Leave every other field out. Reading the file fills in names, roles, colours, the skin and the memberships.
   `references/authoring.md` lists the defaults and the allowed values.

## 4. Validate

```sh
<NOOPOLIS> validate <folder> --json
```

Fix each issue at its `pointer` with its `fix`, then validate again. Continue only when `valid` is `true`.

## 5. Prove it

For project probes, follow the recording and verification instructions in `references/authoring.md`.
Use the following browser check only for household applause.

```sh
<CHECK> <folder> --out <folder>-proof
```

Every line must start with `PASS`. Look at `<folder>-proof/before.png`, `<folder>-proof/world.png` and
`<folder>-proof/close.png` (the residents up close at the event). If a check fails, read `<folder>-proof/check.json`, fix `noopolis.json`, delete `<folder>-proof` and run the check again. Stop after three failed attempts and report the failing checks.

## 6. Answer

For measurements, report each probe, its result, match count and evidence from the verified receipt.
Include the design and receipt locations. Distinguish a failed expectation from a failed run.

For household applause, reply with:

- The folder and the `Reopen:` command, copied exactly as the check printed it. Keep its absolute paths, so it works
  from any directory.
- The paths of `close.png`, `before.png` and `world.png`.
- What you assumed (place, date, length of the event).

## Rules

- Local files only. Do not use the network, upload, publish or send messages.
- Never edit files under `.noopolis/` or in the compiled output.
- Never use ports 4321 or 55531. The open command picks a port from 46000 to 46999.

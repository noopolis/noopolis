---
title: Getting started
description: Follow a resident in Amsterdam, inspect live readings, and work from a local folder or checkout.
---

<div class="docs-meta-strip">
  <span><strong>Browser app:</strong> Local static run, saves to <code>localStorage</code></span>
  <span><strong>CLI runtime:</strong> Node.js 22+</span>
  <span><strong>Exports:</strong> Spawnfile + Simfile</span>
</div>

## First exercise: follow a resident and measure a district

Try this two-minute walkthrough in the browser with the built-in **Amsterdam** society:

1. Open [Create a sim](/builder/?start=society) (or choose **New simulation** in the Builder). **Amsterdam** opens expanded at the top of the list; use the **All**, **Ready**, **Cities** and **More** groups to browse and expand any row.
2. Optionally click **Options** inside the expanded row to set a simulation name or switch between **With residents** and **Empty map**.
3. Click **Start Amsterdam** to launch the city (63 residents, 20 households, trams, buses, metro and trains), then click **Explore by myself** on the opening prompt.
4. Open **Find** in the top-left bar, switch to **People**, and select **Anneke de Vries** (`Nurse`, `De Vries household`). The camera frames `De Vries household` and opens her inspector with **Following** active so you can watch her routine between home and `Warmoesstraat Care Post`.
5. Open **Measure** beside **Find** to view installed live instruments for **De Wallen** (`Queue` and `Visits`), or open **Events** and **Run setup** on the bottom timeline to inspect live activity, speed (`60x`), weather and transit.

<figure class="docs-figure">
  <img
    src="/docs/amsterdam-follow-measure.webp"
    alt="Live Amsterdam simulation in the Noopolis Builder showing De Vries household cutaway, Anneke de Vries inspector with Following active, and the Measure panel for De Wallen."
    width="1280"
    height="740"
    decoding="async"
  />
  <figcaption>
    <strong>Amsterdam in the Builder:</strong> following <strong>Anneke de Vries</strong> inside <code>De Vries household</code> while <strong>Measure</strong> tracks live <code>Queue</code> and <code>Visits</code> readings for De Wallen.
  </figcaption>
</figure>

### Browser saves and entry points

- **Entry routes**: [Create a sim](/builder/?start=society) opens the scrolling picker (**All**, **Ready**, **Cities**, **More**) with **Amsterdam** expanded, inline **Options** and a **Start** button; [Choose a preset](/builder/?start=presets) opens **Our picks** and ready-made templates directly; [Open a folder](/builder/?start=folder) imports a ZIP/JSON or shows the local folder command.
- **Top bar**: switch between **World**, **Team graph** and **Split**, open the project menu (`Amsterdam`), or click **Export** to download a portable ZIP.
- **Browser storage**: browser projects save in `localStorage` on this origin. Use **Export** or a local folder before clearing site data or switching devices.

## On your machine (npm CLI)

The published npm package `noopolis@0.1.0` (Node.js 22+) creates projects from `@noopolis/registry` and serves the static Builder on `127.0.0.1`:

```sh
npx noopolis create society amsterdam ./amsterdam
npx noopolis ./amsterdam
```

Open the printed `127.0.0.1` URL in your browser. Nothing is written to disk until you choose **Save to folder**, which records an immutable revision in `./amsterdam/.noopolis/`.

## From a checkout

To run the latest Builder, website, and newer CLI commands (`validate`, `compile`, `open`), build from a clean repository checkout with Node.js 22+ and pnpm:

```sh
git clone https://github.com/noopolis/noopolis.git
cd noopolis
pnpm install --frozen-lockfile
pnpm dev
```

To build and run the local CLI binary from the same checkout:

```sh
pnpm --filter 'noopolis...' build
node packages/noopolis/dist/noopolis.js \
  validate ./amsterdam
node packages/noopolis/dist/noopolis.js \
  compile ./amsterdam --out ./amsterdam-export
```

- `pnpm dev` starts the Vite development server for the Builder.
- `pnpm start ./my-society` opens the dev server connected to a local folder.
- `pnpm build` builds `@noopolis/model`, `@noopolis/builder`, `noopolis` and the static website.
- `pnpm verify:fast` runs type checks, changed-file lint and related fast tests.

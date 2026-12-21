---
title: Getting started
description: Open the builder, explore a ready-made simulation and save to a local folder.
---

<div class="docs-meta-strip">
  <span><strong>Browser app:</strong> Runs locally, no account required</span>
  <span><strong>CLI runtime:</strong> Node.js 22+</span>
  <span><strong>Exports:</strong> Spawnfile + Simfile</span>
</div>

## In the browser

Open the [Builder](/builder/), or jump directly to [Create a sim](/builder/?start=society) or [Use a preset](/builder/?start=presets). Browser projects are stored in local storage; export a copy before clearing site data or moving devices.

On the Builder home screen:

- Pick a ready-made world under **Our picks**, such as **Amsterdam**, **Brewed Awakening, Berlin**, **Covid 2020 couple, Almagro**, or **Clank & Slop newsroom, Berlin**.
- Choose **New simulation** to start from an empty town, a real city map, or another preset.
- Open **Library** in the left rail to browse cities, organizations, teams, skins, tools and shared libraries.

<figure class="docs-figure">
  <img src="/builder/covers/society-scene-clank-and-slop.avif" alt="Cutaway floor plan of the Clank and Slop newsroom simulation in Berlin" decoding="async" />
  <figcaption>
    <strong>Clank &amp; Slop newsroom, Berlin:</strong> follow the morning conference, field trips, page conference and the 18:00 edition inside a live browser simulation.
  </figcaption>
</figure>

### Working inside a world

Once a project opens in the World view, use the main controls to inspect and edit:

- **Find** searches people and places so you can jump to any resident, building or landmark.
- **Build** opens editing controls to place groups, adjust structures, or switch between **World**, **Team graph** and **Split** view.
- **Measure** adds instruments and reads live metrics from the running day.
- The bottom timeline controls **Play**, **Events** (the live activity log) and **Setup** (seed, weather forecast, daylight and transit).
- The top-left project menu opens **People & places**, **World rules & clock**, **Installed tools** and **Export project**.

## On your machine

With Node.js 22 or later, create a project folder from the registry and open it in the local loopback Builder:

```sh
npx noopolis create society amsterdam ./amsterdam
npx noopolis ./amsterdam
```

The second command prints a `127.0.0.1` URL. Open it in your browser. Nothing is written to disk until you choose **Save to folder**, which records an immutable revision in `./amsterdam/.noopolis/`.

To verify and compile a saved folder into portable Spawnfile and Simfile outputs without opening the browser:

```sh
npx noopolis validate ./amsterdam
npx noopolis compile ./amsterdam --out ./amsterdam-export
```

## From a checkout

To run the Builder and website from source, use Node.js 22+ and pnpm:

```sh
git clone https://github.com/noopolis/noopolis.git
cd noopolis
pnpm install --frozen-lockfile
pnpm dev
```

- `pnpm dev` starts the Vite development server for the Builder.
- `pnpm start ./my-society` launches the dev server connected to a local project folder.
- `pnpm build` builds the model, Builder, CLI and static website.
- `pnpm verify:fast` runs type checks, lints changed files and executes related fast tests.

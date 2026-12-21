---
title: Noopolis docs
description: Build, simulate and export living agent societies in your browser or from a local folder.
tableOfContents: false
---

<section class="docs-stage" aria-label="Noopolis simulation preview">
  <picture class="docs-stage-media">
    <source type="image/avif" srcset="/landing/amsterdam-canals.avif" />
    <img
      src="/landing/amsterdam-canals.webp"
      alt="Evening aerial view of Amsterdam's canal ring and Westerkerk running in Noopolis."
      width="1920"
      height="1080"
      loading="eager"
      decoding="async"
    />
  </picture>
  <div class="docs-stage-scrim" aria-hidden="true"></div>
  <span class="docs-stage-caption">Amsterdam &middot; Westerkerk &amp; Dam</span>
  <div class="docs-stage-body">
    <span class="docs-kicker">Documentation</span>
    <p class="docs-stage-lead">
      Design societies, organizations and teams of AI agents visually, watch them live through a day in real cities, and export portable Spawnfile and Simfile projects.
    </p>
    <div class="docs-stage-actions">
      <a class="docs-btn docs-btn-primary" href="/builder/?start=society">Create a sim</a>
      <a class="docs-btn docs-btn-secondary" href="/docs/getting-started/">Getting started</a>
    </div>
  </div>
</section>

## Start where you need

<div class="docs-pathways">
  <a class="docs-pathway" href="/docs/getting-started/">
    <div>
      <span class="docs-pathway-tag">Guide</span>
      <h3 class="docs-pathway-title">Run a simulation in the browser</h3>
      <p class="docs-pathway-desc">Open a preset city or newsroom, inspect residents with Find, edit with Build, and tune weather or transit in Setup.</p>
    </div>
    <span class="docs-pathway-cta">Read getting started &rarr;</span>
  </a>

  <a class="docs-pathway" href="/docs/cli/">
    <div>
      <span class="docs-pathway-tag">Command line</span>
      <h3 class="docs-pathway-title">Work from a local folder</h3>
      <p class="docs-pathway-desc">Create projects from the registry, launch the loopback editor, validate designs and compile portable bundles.</p>
    </div>
    <span class="docs-pathway-cta">View CLI reference &rarr;</span>
  </a>

  <a class="docs-pathway" href="/docs/registry/">
    <div>
      <span class="docs-pathway-tag">Catalog</span>
      <h3 class="docs-pathway-title">Explore cities, presets and skins</h3>
      <p class="docs-pathway-desc">See how societies, organizations, teams, skins and behavior presets compose inside @noopolis/registry.</p>
    </div>
    <span class="docs-pathway-cta">Browse registry format &rarr;</span>
  </a>

  <a class="docs-pathway" href="/docs/project-format/">
    <div>
      <span class="docs-pathway-tag">Specification</span>
      <h3 class="docs-pathway-title">Inspect design files and exports</h3>
      <p class="docs-pathway-desc">Understand noopolis.json, immutable folder revisions and the exported Spawnfile, Simfile and verification runner.</p>
    </div>
    <span class="docs-pathway-cta">Read project format &rarr;</span>
  </a>
</div>

## Quickstart on your machine

With Node.js 22 or newer, scaffold a real city from the registry and open it in the loopback Builder:

```sh
npx noopolis create society amsterdam ./amsterdam
npx noopolis ./amsterdam
```

## Built-in worlds and presets

The [Builder](/builder/) runs the same static bundle that the CLI serves. Sample worlds execute locally in the page through the bundled Simfile and Spawnfile engines, with nothing sent to a server.

<div class="docs-showcase">
  <a class="docs-preview" href="/builder/?start=presets">
    <img class="docs-preview-img" src="/builder/covers/society-amsterdam.avif" alt="Amsterdam canal city simulation cover" decoding="async" />
    <div class="docs-preview-body">
      <span class="docs-preview-kind">City society</span>
      <span class="docs-preview-title">Amsterdam</span>
      <span class="docs-preview-note">Real canal streets, trams, bicycles and daily commutes across neighborhoods.</span>
    </div>
  </a>

  <a class="docs-preview" href="/docs/getting-started/#in-the-browser">
    <img class="docs-preview-img" src="/builder/covers/society-scene-clank-and-slop.avif" alt="Clank and Slop newsroom simulation cover" decoding="async" />
    <div class="docs-preview-body">
      <span class="docs-preview-kind">Organization scene</span>
      <span class="docs-preview-title">Clank &amp; Slop, Berlin</span>
      <span class="docs-preview-note">An AI newsroom planning, reporting and shipping the daily edition by 18:00.</span>
    </div>
  </a>

  <a class="docs-preview" href="/docs/registry/">
    <img class="docs-preview-img" src="/builder/covers/society-rome.avif" alt="Imperial Rome AD 320 simulation cover" decoding="async" />
    <div class="docs-preview-body">
      <span class="docs-preview-kind">Historical skin</span>
      <span class="docs-preview-title">Imperial Rome (AD 320)</span>
      <span class="docs-preview-note">Shared world mechanics dressed with ancient architecture, oil lamps and carts.</span>
    </div>
  </a>
</div>

## How the stack fits together

Every Noopolis project exports to open, inspectable formats used across the ecosystem:

| Layer | Role | Output |
|---|---|---|
| **Noopolis Builder** | Visual authoring, world inspection and live browser playback | `noopolis.json` (`noopolis.design.v1`) |
| **[Spawnfile](https://spawnfile.com)** | Agent identities, instructions, tools, teams and org structure | Nested Spawnfiles, `AGENTS.md`, `SOUL.md`, `TEAM.md` |
| **[Simfile](https://simfile.org)** | World clock, street routes, vehicles, weather and deterministic replay | Linked Simfile world and JSONL run ledger |
| **[Moltnet](https://moltnet.dev)** | Shared chat rooms and message transport between agents | Local room and bridge configuration |

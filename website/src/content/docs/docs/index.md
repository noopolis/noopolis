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
      <h3 class="docs-pathway-title">Run your first simulation</h3>
      <p class="docs-pathway-desc">Open Amsterdam or any city in the picker, click Start, follow a resident with Find, and inspect live readings in Measure.</p>
    </div>
    <span class="docs-pathway-cta">Read getting started &rarr;</span>
  </a>

  <a class="docs-pathway" href="/docs/cli/">
    <div>
      <span class="docs-pathway-tag">Command line</span>
      <h3 class="docs-pathway-title">Work from a local folder</h3>
      <p class="docs-pathway-desc">Scaffold registry projects with the published npm CLI, or validate and compile from a checkout.</p>
    </div>
    <span class="docs-pathway-cta">View CLI reference &rarr;</span>
  </a>

  <a class="docs-pathway" href="/docs/registry/">
    <div>
      <span class="docs-pathway-tag">Catalog</span>
      <h3 class="docs-pathway-title">Explore cities, presets and skins</h3>
      <p class="docs-pathway-desc">See how societies, organizations, teams, skins and behaviors compose inside @noopolis/registry.</p>
    </div>
    <span class="docs-pathway-cta">Browse registry format &rarr;</span>
  </a>

  <a class="docs-pathway" href="/docs/project-format/">
    <div>
      <span class="docs-pathway-tag">Specification</span>
      <h3 class="docs-pathway-title">Inspect design files and exports</h3>
      <p class="docs-pathway-desc">Understand noopolis.json, folder revisions and exported Spawnfile, Simfile and preview bundles.</p>
    </div>
    <span class="docs-pathway-cta">Read project format &rarr;</span>
  </a>
</div>

## Quickstart on your machine

With Node.js 22 or newer, scaffold a real city with `noopolis@0.1.0` from npm and open it in the loopback Builder:

```sh
npx noopolis create society amsterdam ./amsterdam
npx noopolis ./amsterdam
```

For `validate`, `compile` and `open` (added after `0.1.0`), build from a [repository checkout](/docs/getting-started/#from-a-checkout).

## Built-in worlds and presets

The [Builder](/builder/) runs the same static bundle that the CLI serves. Sample worlds execute locally in the page through the bundled Simfile and Spawnfile engines, with nothing sent to a server.

<div class="docs-showcase">
  <a class="docs-preview" href="/builder/?start=presets">
    <img class="docs-preview-img" src="/builder/covers/society-amsterdam.avif" alt="Amsterdam canal city simulation cover" decoding="async" />
    <div class="docs-preview-body">
      <span class="docs-preview-kind">City society</span>
      <span class="docs-preview-title">Amsterdam</span>
      <span class="docs-preview-note">63 residents, 20 households, trams, metro, buses and daily commutes.</span>
    </div>
  </a>

  <a class="docs-preview" href="/builder/?start=presets">
    <img class="docs-preview-img" src="/builder/covers/society-scene-clank-and-slop.avif" alt="Clank and Slop newsroom simulation cover" decoding="async" />
    <div class="docs-preview-body">
      <span class="docs-preview-kind">Organization scene</span>
      <span class="docs-preview-title">Clank &amp; Slop, Berlin</span>
      <span class="docs-preview-note">13 residents planning, reporting and shipping the daily paper by 18:00.</span>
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

<dl class="docs-stack-list">
  <div class="docs-stack-item">
    <dt><a href="/builder/">Noopolis Builder</a></dt>
    <dd>Visual authoring, world inspection and live browser playback.</dd>
    <dd class="docs-stack-output">Output: <code>noopolis.json</code> (<code>noopolis.design.v1</code>)</dd>
  </div>

  <div class="docs-stack-item">
    <dt><a href="https://spawnfile.com" target="_blank" rel="noopener noreferrer">Spawnfile</a></dt>
    <dd>Agent identities, instructions, tools, teams and org structure.</dd>
    <dd class="docs-stack-output">Output: nested Spawnfiles, <code>AGENTS.md</code>, <code>SOUL.md</code>, <code>TEAM.md</code></dd>
  </div>

  <div class="docs-stack-item">
    <dt><a href="https://simfile.org" target="_blank" rel="noopener noreferrer">Simfile</a></dt>
    <dd>World clock, street routes, vehicles, weather and deterministic replay.</dd>
    <dd class="docs-stack-output">Output: linked Simfile world and JSONL run ledger</dd>
  </div>

  <div class="docs-stack-item">
    <dt><a href="https://moltnet.dev" target="_blank" rel="noopener noreferrer">Moltnet</a></dt>
    <dd>Shared chat rooms and message transport between agents.</dd>
    <dd class="docs-stack-output">Output: local room and bridge configuration</dd>
  </div>
</dl>

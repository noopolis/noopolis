---
title: Registry
description: Societies, organizations, teams, skins and behavior presets packaged as data.
---

The Library's built-in presets live in one workspace package, `@noopolis/registry`, as hand-edited data. Each entry is a folder with an `entry.json` manifest, and `registry.json` indexes every entry for the Builder and CLI.

## Entry kinds

| Kind | Folder | What it holds | Examples |
|---|---|---|---|
| Society | `societies/` | A world with real streets, places and organizations | `society/amsterdam`, `society/pompeii`, `society/g7-world` |
| Organization | `organizations/` | One chain of command with a Spawnfile `source/` or default world | `organization/clank-and-slop`, `organization/local-newsroom` |
| Team | `teams/` | A standalone group with no world | `team/news-desk`, `team/lumen-household` |
| Skin | `skins/` | Visual dressing, vocabulary and transport styling over the shared world | `skin/rome`, `skin/amsterdam`, `skin/summit` |
| Behavior | `behaviors/` | Reusable city routine and transit presets for `--behavior` | `amsterdam-cycle`, `tokyo-transit`, `historical-rome` |

<div class="docs-showcase">
  <div class="docs-preview">
    <img class="docs-preview-img" src="/builder/covers/society-amsterdam.avif" alt="Amsterdam society cover" decoding="async" />
    <div class="docs-preview-body">
      <span class="docs-preview-kind">society/amsterdam</span>
      <span class="docs-preview-title">Real-map city</span>
      <span class="docs-preview-note">Baked OpenStreetMap roads, canals, trams and 17,000+ footprints.</span>
    </div>
  </div>

  <div class="docs-preview">
    <img class="docs-preview-img" src="/builder/covers/preset-local-newsroom.avif" alt="Local newsroom organization cover" decoding="async" />
    <div class="docs-preview-body">
      <span class="docs-preview-kind">organization/local-newsroom</span>
      <span class="docs-preview-title">Authored organization</span>
      <span class="docs-preview-note">Multi-floor cutaway workspace backed by Spawnfile sources.</span>
    </div>
  </div>

  <div class="docs-preview">
    <img class="docs-preview-img" src="/builder/covers/society-pompeii.avif" alt="Pompeii AD 79 society cover" decoding="async" />
    <div class="docs-preview-body">
      <span class="docs-preview-kind">society/pompeii</span>
      <span class="docs-preview-title">Historical skin</span>
      <span class="docs-preview-note">Ancient street kit, courtyards, oil lamps and period transport vocabulary.</span>
    </div>
  </div>
</div>

## References and composition

Entries reference each other as `kind/slug`, optionally pinned to a version (`organization/local-newsroom@0.1.0`).

- A **society** names its skin and includes organizations and teams by reference instead of duplicating them.
- **Procedural and real-map cities** such as Amsterdam, Berlin, Florence, Paris, Tokyo, New York, Pompeii and Imperial Rome store their generator inputs and map references cleanly.
- A **skin** declares the drawing engine and art set, local vocabulary overrides (for example, dressing a bus as a chariot or post coach), transport presentation and the example entry shown in the Library.

## Contributing an organization

1. Add `packages/registry/organizations/<name>/source/` with an exported `noopolis.json` or a team Spawnfile.
2. Add an `entry.json` manifest beside `source/` (copy an existing organization entry as a template).
3. Regenerate the index and run the targeted verification checks:

```sh
pnpm generate
pnpm test:focus
```

`pnpm generate` rewrites `packages/registry/registry.json`, which is git-ignored so parallel branches never collide on it. The dev server, build and test suite also refresh the index automatically and fail if an entry cannot load.

# src/bundles

Tools by place (`TOOLS_DESIGN.md` at the ecosystem root): what a place or an item carries, and what an agent
standing there perceives. Data and pure functions only; the run's verbs live in the builder's world layer.

| File | Holds |
|---|---|
| `bundle-schema.ts` | The bundle format (space, rules, spots, signs, things with actions, networks, staff, stop, capacity, params, needs), attached bundles, items, senses and templates. |
| `starter-bundles.ts` | The eight starter bundles. `offeredBundles` leaves out those marked `pending` (the run cannot carry them out yet). |
| `place-setup.ts` | `placeSetup`: attached bundles with params filled in, as the run, the wake and the editor read them. |
| `items.ts` | Item helpers: references ("cash 4"), add, remove, presets and the networks items carry. |
| `bundle-checks.ts` | One space bundle per place, `needs` met, bundles fit where attached. |
| `bundle-migration.ts` | `placeNetworks` to a network-access bundle, `phone: true` to a phone item; `validateSociety` runs it. |
| `hearing.ts` | The hearing rule: voice x hearing x quiet, bands, the seeded mask, gist, crowds and bodies. |
| `wake.ts`, `place-preview.ts` | The wake text with fixed headings, and "What an agent sees here" for the editor. |

## Rules

- Actions are data. Never add a tool or a code path for one place or one bundle; extend the format instead.
- The wake's headings are fixed (`WAKE_HEADINGS`) and print "none" when empty: every turn has the same shape.
- Anything random is seeded by run, line and listener, so a replay hears the same.
- A bundle the browser run cannot carry out carries `pending` and is not offered in the editor.

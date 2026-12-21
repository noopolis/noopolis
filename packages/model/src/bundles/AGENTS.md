# src/bundles

Tools by place (`TOOLS_DESIGN.md` at the ecosystem root): what a place or an item carries, and what an agent
standing there perceives. Data and pure functions only; the run's verbs live in the builder's world layer.

| File | Holds |
|---|---|
| `bundle-schema.ts` | The bundle format (space, rules, spots, signs, things with actions that use up, give, wear or take off, networks, staff, stop, capacity, params, needs), attached bundles, items, senses and templates. |
| `starter-bundles.ts` | The starter bundles. `offeredBundles` leaves out those marked `auto` (the world adds them by itself, like the vehicle bundle every city bus and train carries, or the wardrobe every home gets while Clothing is installed). |
| `place-setup.ts` | `placeSetup`: attached bundles with params filled in, as the run, the wake and the editor read them. |
| `items.ts` | Item helpers: references ("cash 4"), add, remove, presets and the networks items carry. |
| `package-items.ts` | Items by package: `offeredItemPresets` (base presets plus installed packages'), `installedPackages`, a held item's package bundles. |
| `banking.ts`, `bank.ts`, `banking-bundles.ts` | The Banking package (docs/banking.md): install state and account settings, the account rules and replay, its bundles. |
| `place-money.ts` | A shop's or bar's money for its sidebar: whether it takes cards, its till and its wages, read and set over the counter and payroll bundles. |
| `live-edit.ts` | Live edits and loadouts: an agent's holding, operator edits checked against installed packages, their world record entries, `holdingAt` (a replay reads the record, never recomputes), `supportedItems` (a package's items hide where it is not installed). |
| `action-args.ts` | Actions the agent fills in ("withdraw {amount}"): the matcher and the grammar's choices. |
| `bundle-checks.ts` | One space bundle per place, `needs` met, bundles fit where attached. |
| `bundle-migration.ts` | `placeNetworks` to a network-access bundle, `phone: true` to a phone item; `validateSociety` runs it. |
| `hearing.ts` | The hearing rule: voice x hearing x quiet, bands, the seeded mask, gist, crowds and bodies. |
| `wake.ts`, `place-preview.ts` | The wake's values (`wakeParts`, Daimon's `WorldWake` shape) and their print, line for line Daimon's `formatWorldWake`; "What an agent sees here" for the editor. |

## Rules

- Actions are data. Never add a tool or a code path for one place or one bundle; extend the format instead.
- The wake's headings are fixed (`WAKE_HEADINGS`) and print "none" when empty: every turn has the same shape.
- Anything random is seeded by run, line and listener, so a replay hears the same.
- Every bundle the editor offers works in a browser run. One the world adds by itself carries `auto` and is not offered.
- A bundle or item a package provides is offered and run only while that package is installed; items held stay valid.
- The transit stop takes no params: the city's own lines board there (the live world gives the place ride routes).

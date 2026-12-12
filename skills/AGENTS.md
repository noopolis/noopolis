# skills

Agent skills shipped from this checkout. `node install.mjs --provider <host>` links or copies one into a host's
skills folder with a receipt pinning this checkout's commit; `node uninstall.mjs` with the same selector removes it.
`scripts/manage-skills.ts` does both and its test is `scripts/manage-skills.test.ts`.

| Folder | Holds |
|---|---|
| `noopolis-simulation/` | The skill that turns a plain request into one compact `noopolis.json`, validates, compiles and proves it in headless Chrome. |

Rules: skills use Node built-ins only and never write Spawnfiles or Simfiles. Generated reference files come from
`node scripts/design-schema.ts`; never edit them by hand.

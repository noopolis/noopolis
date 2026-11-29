---
title: Registry
description: Presets published as npm packages.
---

Every Library preset is an npm package under the `@noopolis` scope. Each
package holds one `noopolis.json`: the project the Library creates from it.

| Kind | Package prefix | Example |
|---|---|---|
| Society | `@noopolis/society-` | `@noopolis/society-canal-ward` |
| Organization | `@noopolis/org-` | `@noopolis/org-local-newsroom` |
| Team | `@noopolis/team-` | `@noopolis/team-news-desk` |
| Skin | `@noopolis/skin-` | `@noopolis/skin-roman-empire` |

`@noopolis/registry` publishes `registry.json`, the index the CLI reads to
map a kind and name to a package.

A skin package holds the skin's built-in example project with that skin
chosen, the same example the Library shows for it.

## Contributing an organization

Organizations are authored as folders. Add
`packages/registry/org-<name>/source/` with an exported `noopolis.json` or a
team Spawnfile, then run:

```sh
npm run registry
npm test
```

`npm run registry` regenerates every package from the builder Library. The
test suite fails when the checked-in registry differs from it.

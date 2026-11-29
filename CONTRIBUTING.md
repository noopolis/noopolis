# Contributing

## Setup

Use Node.js 22 or later. Install once at the root; npm links the workspaces.

```sh
npm ci
npm run build
npm test
```

Browser tests drive headless Chrome through `playwright-core`. Build first,
then run:

```sh
NOOPOLIS_PLAYWRIGHT=playwright-core npm test
```

## Where changes go

- Editor behaviour and styles: `packages/builder/`.
- Folder launcher, `noopolis create` and exported harness files: `packages/noopolis/`.
- Presets: edit the builder preset modules, or an organization in
  `packages/registry/org-*/source/`, then run `npm run registry`. The registry
  test fails when the generated packages are out of date.
- Website, docs and blog: `website/`.

Every implementation folder has an `AGENTS.md` and a `CLAUDE.md` symlink to it.
Keep source files under 400 lines, use named exports and put tests beside the
files they cover.

## Commits

Every commit is one Conventional Commits line: `type(scope)!: summary`, with
scope and `!` optional. Allowed types: feat, fix, docs, style, refactor, perf,
test, build, ci, chore, revert. No body, trailers, Co-Authored-By, "generated
with/by" or robot emoji.

Never commit to `main`. Every change lands through a pull request.

## Publishing

Registry packages, `@noopolis/builder` and `noopolis` are publishable at
version 0.1.0. Publishing is a maintainer step and is never done from a
contributor or agent session.

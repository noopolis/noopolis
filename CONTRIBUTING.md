# Contributing

## Setup

Use Node.js 22.18 or later and the pnpm version in `packageManager`
(`corepack enable` installs it). Install once at the root; pnpm links the
workspaces.

```sh
pnpm install
pnpm verify        # the full check (build, dependency rules, ESLint, types, tests); CI on pull requests type-checks and runs the fast tests
pnpm verify:fast   # only the files changed on your branch
```

Browser tests and golden render snapshots drive headless Chrome through
`playwright-core`:

```sh
pnpm test:browser
```

After an intended visual change, refresh the snapshots with
`NOOPOLIS_UPDATE_SNAPSHOTS=1 pnpm test:browser`, look at the images and commit
them.

## Where changes go

- Editor behaviour and styles: `packages/builder/`.
- Folder launcher, `noopolis create` and exported harness files: `packages/noopolis/`.
- Presets: edit the entry folders in `packages/registry/` (an organization's
  Spawnfile lives in `organizations/<name>/source/`), and the git-ignored
  `registry.json` index follows: the dev server, the build and the tests rewrite it, or run `pnpm generate`.
- Website, docs and blog: `website/`.

The repository root and each package have an `AGENTS.md` and a `CLAUDE.md`
symlink to it. New code is TypeScript with no `any`. Keep source files under
400 lines, use named exports and put tests beside the files they cover.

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

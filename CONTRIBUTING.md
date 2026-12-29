# Contributing

## Setup

Use Node.js 22.23.4 or later on 22, or Node.js 24 or 26 and later (root `engines`;
`.nvmrc` pins the CI version), and the pnpm version in `packageManager`
(`corepack enable` installs it). Astro refuses older 22 releases, and the dev tools skip
Node 23 and 25. Install once at the root; pnpm links the
workspaces with `pnpm install`. Landing media verification tests
(`packages/builder/scripts/landing-media-verify.test.ts`) also require `ffmpeg`
and `ffprobe` on `PATH` (Ubuntu: `sudo apt-get install -y --no-install-recommends ffmpeg`).

## Choosing checks

- While editing, use `pnpm test:focus`. It selects matching test names and tests that import your files directly by relative path.
- Use `pnpm test:focus --list` to see the selection. A smoke check samples nearby behavior. It cannot prove a particular fix.
- Pass a source or test file to narrow the check. For example, `pnpm test:focus packages/builder/src/worlds/shared/view/camera-flight.ts` checks camera math.
- To check the same interaction in headless Chrome, build with `pnpm build` and add `--deferred` to that command. This selects matching browser and heavier tests. Some files contain both kinds of check.
- Before handoff, use `pnpm verify:fast`. It checks types and changed-file lint, then follows imports with Vitest. Registry, configuration and deletion changes can trigger the entire fast tier.
- Add a small regression test for new behavior. Keep the full scenario when it checks timing, a whole city or rendered output. Use `-browser.test.ts` for browser-only tests.

Both quick commands use the nearest common ancestor with the local integration branch or main. They include staged, unstaged and untracked files. Use `--base HEAD^` to check the latest commit or specify a branch point with `--base <ref>`. Explicit file paths work without Git history.

Pull requests use fresh GitHub-hosted Ubuntu runners with an early `gate` job
(`scripts/ci-plan.ts`) before any test shards start. Pure markdown docs edits
take the `docs-only` fast path; PRs editing only fast or extended Node test
files run typecheck plus those exact files once in `gate` without booting the
four `test` shards; code, deletes, renames, browser tests, tooling, workflows,
and manual runs execute typecheck in `gate` followed by the four fail-fast
`test` shards. Long tests that the change affects run beside the shards in
`long` jobs, shared out by `longTestSeconds`. Preview the CI plan locally before pushing with
`node scripts/ci-plan.ts --base origin/main` and run `pnpm typecheck`.
Run `pnpm verify` before pushing. The nightly job runs `pnpm verify --browser`
with `NOOPOLIS_SWIFTSHADER=1` for headless Chrome. Use `pnpm test:browser`
to run functional browser tests on an existing build. Dedicated performance
benchmarks (load-budget, long-tasks, GPU, timing) are excluded by default and
run only on explicit user request with `NOOPOLIS_BENCHMARKS=1`.
Keep private runners disconnected from public repositories.


After an intended visual change, refresh the snapshots with
`NOOPOLIS_UPDATE_SNAPSHOTS=1 pnpm test:browser`, look at the images and commit
them.

## Where changes go

- Editor behaviour and styles: `packages/builder/`.
- Folder launcher, `noopolis create` and exported harness files: `packages/noopolis/`.
- Presets: edit the entry folders in `packages/registry/` (an organization's
  Spawnfile lives in `organizations/<name>/source/`), and the git-ignored
  `registry.json` index follows: the dev server, the build and the tests rewrite it, or run `pnpm generate`.
- Website, docs and blog: `website/`. After a renderer change that affects the
  landing slideshow, use the repeatable capture and verification workflow in
  [docs/landing-video.md](docs/landing-video.md).

The repository root and each package have an `AGENTS.md` and a `CLAUDE.md`
symlink to it. New code is TypeScript with no `any`. Keep source files under
400 lines, use named exports and put tests beside the files they cover.

## Commits

Every commit is one Conventional Commits line up to 120 characters with no
trailing spaces: `type(scope)!: summary`, with scope and `!` optional. Allowed
types: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert.
No body, trailers, credit phrases, robot emoji, or banned model/tool names in
commit messages, commit authors, PR titles, or PR text.

`pnpm install` installs the local Husky `commit-msg` hook (`scripts/commit-policy.ts`),
and the `pr-text` workflow checks all PR commits, authors, PR title and PR text
on every pull request open, edit, reopen, and sync.

Never commit to `main`. Every change lands through a pull request.

## Publishing

Registry packages, `@noopolis/builder` and `noopolis` are publishable at
version 0.1.0. Publishing is a maintainer step and is never done from a
contributor or agent session.

## GitHub Pages release

Every merge to `main` automatically publishes the static website.
`.github/workflows/pages.yml` builds `website/dist` from `main` (or manual
`workflow_dispatch`), runs `scripts/pages-release-marker.ts` to write and
validate `/release.json` with the built commit SHA and SHA-256 digests of
`index.html` and `builder/index.html`, deploys to GitHub Pages, and then runs
`scripts/pages-release-marker.ts --verify-live` against the deployed site. The
workflow fails if the live `/release.json` does not report the newly merged
commit SHA and matching entry digests. The `gh-pages` branch is no longer used.

### Rollback

- **Fast rollback:** re-run the prior approved `Publish the static website`
  workflow run while its run and artifacts are still available.
- **Clean source rollback:** open a revert pull request against `main` and
  merge it once CI passes; `pages.yml` publishes the revert commit and verifies
  `/release.json` automatically.

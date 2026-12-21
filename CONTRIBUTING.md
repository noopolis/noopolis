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
`test` shards. Preview the CI plan locally before pushing with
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

Every commit is one Conventional Commits line: `type(scope)!: summary`, with
scope and `!` optional. Allowed types: feat, fix, docs, style, refactor, perf,
test, build, ci, chore, revert. No body, trailers, Co-Authored-By, "generated
with/by" or robot emoji.

Never commit to `main`. Every change lands through a pull request.

## Publishing

Registry packages, `@noopolis/builder` and `noopolis` are publishable at
version 0.1.0. Publishing is a maintainer step and is never done from a
contributor or agent session.

## GitHub Pages release

Merging to `main` does not publish the website. `.github/workflows/pages.yml`
deploys `website/dist` only from the `gh-pages` branch (or manual
`workflow_dispatch`) and runs `scripts/pages-release-marker.ts` during the
trusted build to write and verify `/release.json` with the built commit SHA and
SHA-256 digests of `index.html` and `builder/index.html`.

### Promote a reviewed `main` commit

1. Confirm the target `main` commit passed CI and copy its full 40-character SHA.
2. From a clean checkout, validate the SHA against fetched `origin/main` and
   fast-forward `origin/gh-pages` with an explicit refspec (no branch switch):

   ```sh
   printf 'Reviewed main SHA: ' && IFS= read -r RELEASE_SHA
   printf '%s\n' "$RELEASE_SHA" | grep -Eq '^[0-9a-f]{40}$'
   git fetch origin main gh-pages
   git merge-base --is-ancestor "$RELEASE_SHA" origin/main
   git merge-base --is-ancestor origin/gh-pages "$RELEASE_SHA"
   git push origin "${RELEASE_SHA}:refs/heads/gh-pages"
   ```

3. Wait for `Publish the static website` to finish for `$RELEASE_SHA`.
4. Verify the served marker and entry digests at the deployed Pages URL:

   ```sh
   printf 'Deployed Pages URL: ' && IFS= read -r PAGES_URL
   curl -fsSL "${PAGES_URL%/}/release.json"
   curl -fsSL "${PAGES_URL%/}/" | shasum -a 256
   curl -fsSL "${PAGES_URL%/}/builder/" | shasum -a 256
   ```

   Confirm `commit` equals `$RELEASE_SHA` and both digests match
   `entries["index.html"]` and `entries["builder/index.html"]`.

### Rollback

- **Fast rollback:** re-run the prior entire approved `Publish the static website`
  workflow run while its run and artifacts are still available. Earlier releases
  built before `/release.json` was added may not serve a marker.
- **Clean source rollback:** open a revert pull request against `main`, wait
  for CI, fast-forward `origin/gh-pages` to the revert merge commit using the
  steps above, and verify `/release.json`.

# Check a simulation in a temporary runtime

A small simulation runs locally. For larger jobs you can use a separate machine
or a Colab runtime with Node.js, pnpm and Chrome. No GPU is required for this check.

Get permission before uploading a checkout or using paid resources. Use a clean
checkout and the example below. Keep browser profiles, secrets and personal
projects on your own machine.

## Run the example

From the repository root, use the Node.js version in `.nvmrc` and the pnpm version
in `package.json`. The output folder must be new.

```sh
set -eu
pnpm install --frozen-lockfile
pnpm --filter 'noopolis...' build
work=$(mktemp -d)
mkdir "$work/evening"
cp skills/noopolis-simulation/references/example.noopolis.json "$work/evening/noopolis.json"
node packages/noopolis/dist/noopolis.js validate "$work/evening" --json
node packages/noopolis/scripts/check-simulation.ts "$work/evening" --out "$work/proof"
printf 'Saved checks in %s\n' "$work/proof"
```

The example uses rules and makes no model calls. Check the saved result and
copy the proof to durable storage before ending a temporary session.

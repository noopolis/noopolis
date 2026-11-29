# Repo scripts

`test.js` runs every package's tests in one `node --test` run; `--browser`
enables the headless Chrome tests. `build-registry.js` writes the registry
packages from `registry-packages.js`, and `--check` reports drift.

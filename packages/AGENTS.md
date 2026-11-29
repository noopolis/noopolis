# Workspace packages

Each folder is one npm workspace package with its own `package.json`.
Keep cross-package imports through package names when the importing code ships
in a tarball. Build and test tooling may use relative paths inside this repo.

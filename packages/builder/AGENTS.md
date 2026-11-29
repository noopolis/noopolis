# @noopolis/builder

The web app: `src/` modules, `styles/`, `index.html`, `vite.config.js` and the
build scripts in `scripts/`. `npm run build` writes the static build to `dist/`.

The package exports `src/<file>.js` as `@noopolis/builder/<file>.js` and the
build as `@noopolis/builder/dist/*`. The `files` list publishes `dist/` and the
modules the CLI imports. Add a module there when the CLI starts to import it.
Build scripts read `../noopolis/exports/` and the organization sources in
`../registry/org-*/source/`.

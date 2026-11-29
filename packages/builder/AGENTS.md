# @noopolis/builder

The web app: `src/` modules, `styles/`, `index.html`, `vite.config.js` and the
build scripts in `scripts/`. `npm run build` writes the static build to `dist/`.

The package exports each feature barrel `src/<feature>/index.js` as
`@noopolis/builder/<feature>`, the UI test drivers `scripts/<name>-driver.js`
as `@noopolis/builder/drivers/<name>` and the build as `@noopolis/builder/dist/*`.
The `files` list publishes `dist/`, `src/` without the app shell, tests and
guides, and the drivers. Build scripts read `../noopolis/exports/` and the
organization sources in `../registry/org-*/source/` as data. The builder never
imports the `noopolis` CLI package.

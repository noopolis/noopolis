# noopolis CLI

`bin/` parses arguments. `server/` holds the folder launcher and `create.js`.
`exports/` holds the harness files that exported projects carry; the builder
build embeds them. The launcher serves `@noopolis/builder/dist`.
`scripts/folder-package.test.js` checks that the tarballs hold every module
the installed CLI imports.

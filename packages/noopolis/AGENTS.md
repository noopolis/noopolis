# noopolis CLI

`bin/` parses arguments. `server/` holds the folder launcher and `create.js`.
`exports/` holds the harness files that exported projects carry; the builder
build embeds them as text. The launcher serves `@noopolis/builder/dist`.
`e2e/` holds the browser tests of folders opened through the launcher.
`scripts/folder-package.test.js` checks that the tarballs hold every module
the installed CLI imports. The CLI depends on the builder, never the reverse.

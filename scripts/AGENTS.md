# Local build

Vite serves the React app in development and builds static assets into dist.
Keep the portable offline copy in the build output. Exported projects include
the local MCP tool filter and scripted harness.

The live engine payload is built from the compiled public browser exports of
Simfile and Spawnfile. Pass their checkout paths, in that order, to
`scripts/build-browser-engines.js` with Node. The payload records both Git
revisions and the hashes of the worker and the downloadable module.

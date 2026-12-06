# workbench/live-run

Floating right-hand Live Run drawer mounted over the world when the editor runs
through the CLI's local loopback launcher (`npx noopolis` / `pnpm start`).
Never mounts on the website or static offline build.

- `LazyLiveRunPanel.tsx`: code-split entry loaded only when the user opens Live run.
- `LiveRunPanel.tsx`: drawer shell, real Spawnfile Start/Stop controls, and polling.
- `LiveRunTargets.tsx`: detected local machine plus project-declared LAN and cloud targets.
- `LiveRunAgents.tsx`: per-agent runtime and Spawnfile model editor with real local CLI auth status.
- `LiveRunStats.tsx`: Moltnet room summary plus live machine and browser session stats.
- `model-options.ts`: curated and local Ollama model choices mapped to Spawnfile `execution.model.primary`.

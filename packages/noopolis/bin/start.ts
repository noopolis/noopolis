// The repo dev entry (`pnpm start`) accepts the same folder and port arguments as the installed launcher.
import { existsSync } from "node:fs";
import path from "node:path";
import { ensureGenerated } from "@noopolis/builder/generated";
import type { CliArgs } from "./noopolis.ts";

try {
  // The server and the CLI read the generated registry index and project checks as they load, so write them first.
  await ensureGenerated();
  const { killActiveProbeProcesses } = await import("../server/live-run-exec.ts");
  const { BUILDER_ROOT, developmentFolder } = await import("../server/server.ts");
  const { main, parseArgs } = await import("./noopolis.ts");
  const argv = process.argv.slice(2);
  const { folder, port, help }: Partial<CliArgs> = argv[0] === "create" ? {} : parseArgs(argv);
  const config = path.join(BUILDER_ROOT, "vite.config.ts");
  if (argv[0] === "create" || !existsSync(config)) {
    const status = await main();
    if (status !== null) process.exitCode = status;
  } else if (help) {
    console.log("Usage: pnpm start [folder] [--port N]");
  } else {
    const { createServer } = await import("vite");
    const plugins = folder ? [developmentFolder(path.resolve(folder))] : [];
    // An explicit --port, including 0 for any free port, overrides the config's fixed dev port.
    const explicitPort = argv.some((a) => a === "--port" || a.startsWith("--port="));
    const dev = await createServer({ root: BUILDER_ROOT, configFile: config, configLoader: "native", plugins, server: explicitPort && port !== undefined ? { port } : {} });
    await dev.listen();
    dev.printUrls();
    dev.bindCLIShortcuts({ print: true });
    // The folder API can start spawnfile; stop it and its children before leaving.
    const stop = () => void killActiveProbeProcesses().then(() => dev.close()).finally(() => process.exit(0));
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  }
} catch (error) {
  console.error("noopolis: " + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
}

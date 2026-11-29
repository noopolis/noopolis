// The npm entry accepts the same folder and port arguments as the installed launcher.
import { existsSync } from "node:fs";
import path from "node:path";
import { BUILDER_ROOT, developmentFolder } from "../server/server.js";
import { main, parseArgs } from "./noopolis.js";

try {
  const argv = process.argv.slice(2);
  const { folder, port, help } = argv[0] === "create" ? {} : parseArgs(argv);
  const config = path.join(BUILDER_ROOT, "vite.config.js");
  if (argv[0] === "create" || !existsSync(config)) {
    const status = await main();
    if (status !== null) process.exitCode = status;
  } else if (help) {
    console.log("Usage: npm start -- [folder] [--port N]");
  } else {
    const { createServer } = await import("vite");
    const plugins = folder ? [developmentFolder(path.resolve(folder))] : [];
    // An explicit --port, including 0 for any free port, overrides the config's fixed dev port.
    const explicitPort = argv.some((a) => a === "--port" || a.startsWith("--port="));
    const dev = await createServer({ root: BUILDER_ROOT, configFile: config, plugins, server: explicitPort ? { port } : {} });
    await dev.listen();
    dev.printUrls();
    dev.bindCLIShortcuts({ print: true });
  }
} catch (error) {
  console.error("noopolis: " + error.message);
  process.exitCode = 1;
}

// The npm entry accepts the same folder and port arguments as the installed launcher.
import { existsSync } from "node:fs";
import { main, parseArgs } from "./noopolis.js";

try {
  const { folder, port, help } = parseArgs(process.argv.slice(2));
  if (!existsSync(new URL("../vite.config.js", import.meta.url))) {
    const status = await main();
    if (status !== null) process.exitCode = status;
  } else if (help) {
    console.log("Usage: npm start -- [folder] [--port N]");
  } else {
    if (folder) process.env.NOOPOLIS_FOLDER = folder;
    const { createServer } = await import("vite");
    const dev = await createServer({ server: port ? { port } : {} });
    await dev.listen();
    dev.printUrls();
    dev.bindCLIShortcuts({ print: true });
  }
} catch (error) {
  console.error("noopolis: " + error.message);
  process.exitCode = 1;
}

import { readFile } from "node:fs/promises";
import { packageFile } from "./package-file.js";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { writePayload } from "./write-payload.js";

export async function buildProjectChecks() {
  const root = new URL("../", import.meta.url);
  const exports = new URL("../noopolis/exports/", root);
  const license = await readFile(packageFile("yaml", "LICENSE"), "utf8");
  const support = await build({
    stdin: {
      contents: [
        'export { parse, stringify } from "yaml";',
        'export { effectiveConnections } from "./src/core/access.js";',
        'export { simulationSource, teamDirectory } from "./src/core/project-config.js";',
      ].join("\n"),
      resolveDir: fileURLToPath(root),
    },
    platform: "node",
    target: "node22",
    format: "cjs",
    bundle: true,
    minify: true,
    write: false,
    banner: { js: "/* YAML parser\n" + license.trimEnd() + "\n*/" },
  });
  const weather = await build({ entryPoints: [fileURLToPath(new URL("scripts/weather-mcp.ts", root))],
    platform: "node", target: "node22", format: "cjs", bundle: true, minify: true, write: false });
  const payload = {
    weather: gzipSync(weather.outputFiles[0].contents, { level: 9 }).toString("base64"),
    weatherLicense: await readFile(packageFile("@modelcontextprotocol/sdk", "LICENSE"), "utf8"),
    liveRunner: await readFile(new URL("scripts/play-session.mjs", root), "utf8"),
    clearanceCheck: await readFile(new URL("scripts/verify-clearance.mjs", root), "utf8"),
    suite: await readFile(new URL("scripts/project-wiring.mjs", root), "utf8"),
    native: await readFile(new URL("scripts/native-checks.mjs", root), "utf8"),
    probe: await readFile(new URL("scripts/tool-probe.mjs", root), "utf8"),
    newsroomWorld: await readFile(new URL("newsroom.Simfile", exports), "utf8"),
    newsroomCheck: await readFile(new URL("newsroom-check.mjs", exports), "utf8"),
    newsroomDelivery: await readFile(new URL("newsroom-delivery.mjs", exports), "utf8"),
    support: gzipSync(support.outputFiles[0].contents, { level: 9 }).toString("base64"),
  };
  await writePayload(new URL("src/export/project-check-payload.json", root), JSON.stringify(payload, null, 2) + "\n");
}

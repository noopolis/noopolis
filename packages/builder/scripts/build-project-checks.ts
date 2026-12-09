import { readFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { packageFile } from "./package-file.ts";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { writePayload } from "./write-payload.ts";

// gzip at level 9 as base64. The header names the system that wrote it (macOS and Linux differ), so it is pinned to
// Unix and every machine writes the same bytes.
function packed(bytes: Uint8Array): string {
  const gzip = gzipSync(bytes, { level: 9 });
  gzip[9] = 3;
  return gzip.toString("base64");
}

function contents(result: { outputFiles?: { contents: Uint8Array }[] }): Uint8Array {
  const output = result.outputFiles?.[0];
  if (!output) throw Error("esbuild wrote no project check bundle.");
  return output.contents;
}

export async function buildProjectChecks(): Promise<void> {
  const root = new URL("../", import.meta.url);
  const exports = new URL("../noopolis/exports/", root);
  const license = await readFile(packageFile("yaml", "LICENSE"), "utf8");
  const support = await build({
    stdin: {
      contents: [
        'export { parse, stringify } from "yaml";',
        'export { effectiveConnections } from "./src/project/access.ts";',
        'export { simfileAgentIds, upgradeSimfileWorld } from "./src/project/simfile.ts";',
        'export { simulationSource, teamDirectory } from "./src/project/project-config.ts";',
        'export { parseProjectWorld, referencedWorldFiles, worldDirectoryPrefix } from "./src/export/world-sidecars.ts";',
        'export { stripComposedWorld } from "./src/export/composed-world.ts";',
      ].join("\n"),
      // The model's source, read as data: the checks carry the same functions the export used.
      resolveDir: path.dirname(createRequire(import.meta.url).resolve("@noopolis/model/package.json")),
    },
    absWorkingDir: fileURLToPath(root),
    // Bundle the TypeScript source as the JavaScript source was, without a strict-mode prologue.
    tsconfigRaw: { compilerOptions: { alwaysStrict: false } },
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
    weather: packed(contents(weather)),
    weatherLicense: await readFile(packageFile("@modelcontextprotocol/sdk", "LICENSE"), "utf8"),
    liveRunner: await readFile(new URL("scripts/play-session.mjs", root), "utf8"),
    clearanceCheck: await readFile(new URL("scripts/verify-clearance.mjs", root), "utf8"),
    suite: await readFile(new URL("scripts/project-wiring.mjs", root), "utf8"),
    native: await readFile(new URL("scripts/native-checks.mjs", root), "utf8"),
    probe: await readFile(new URL("scripts/tool-probe.mjs", root), "utf8"),
    newsroomWorld: await readFile(new URL("newsroom.Simfile", exports), "utf8"),
    newsroomCheck: await readFile(new URL("newsroom-check.mjs", exports), "utf8"),
    newsroomDelivery: await readFile(new URL("newsroom-delivery.mjs", exports), "utf8"),
    support: packed(contents(support)),
  };
  await writePayload(new URL("src/simulation/export/project-check-payload.json", root), JSON.stringify(payload, null, 2) + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await buildProjectChecks();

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

const root = new URL("../", import.meta.url);
const exports = new URL("../noopolis/exports/", root);
const model = path.dirname(createRequire(import.meta.url).resolve("@noopolis/model/package.json"));

/** Where the payload is written (git ignores it; generated-files.ts keeps it current). */
export const checkPayloadFile = fileURLToPath(new URL("src/simulation/export/project-check-payload.json", root));

/** The files and folders the payload is built from: when one is newer than the payload, it is rebuilt. */
export const checkPayloadSources = (): string[] => [
  path.join(model, "src"),
  ...["build-project-checks.ts", "package-file.ts", "weather-mcp.ts", "play-session.mjs", "verify-clearance.mjs",
    "project-wiring.mjs", "native-checks.mjs", "tool-probe.mjs"].map((name) => fileURLToPath(new URL("scripts/" + name, root))),
  ...["newsroom.Simfile", "newsroom-check.mjs", "newsroom-delivery.mjs"].map((name) => fileURLToPath(new URL(name, exports))),
  fileURLToPath(new URL("../../pnpm-lock.yaml", root)),
];

export async function buildProjectChecks(): Promise<void> {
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
        'export { readDesign } from "./src/project/design-io.ts";',
      ].join("\n"),
      // The model's source, read as data: the checks carry the same functions the export used.
      resolveDir: model,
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
  await writePayload(pathToFileURL(checkPayloadFile), JSON.stringify(payload, null, 2) + "\n");
}

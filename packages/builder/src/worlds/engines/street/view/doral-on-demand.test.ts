// The real Doral weighs far more than a city may: only its own world loads it. What every page loads must not reach it,
// but by the import() of the loaders named here.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";

const src = fileURLToPath(new URL("../../../../", import.meta.url)), builder = path.resolve(src, "..");
const inside = (name: string): string => path.join(src, "worlds", name);
const aliases = (JSON.parse(readFileSync(path.join(builder, "package.json"), "utf8")) as { imports: Record<string, { browser: string }> }).imports;
/** The files of the real Doral. */
const own = /\/((city-)?doral-(?!landmark-)|venue-(glb|zones|files))[^/]*$|\/doral-detailed\//;
/** Tell which look is chosen and load the rest. */
const loaders = new Set(["engines/street/three/doral-look.ts", "engines/street/three/doral-parts.ts", "shared/three/doral-scene-load.ts"].map(inside));

function imports(file: string): string[] {
  const text = readFileSync(file, "utf8").replace(/^\s*(import|export) type [^;]*;/gm, "");
  return [...text.matchAll(/^\s*(?:import\s+(?:[^;"'()]*?from\s*)?|export\s*[*{][^;"'()]*?from\s*)["']([^"']+)["']/gm)].map((m) => m[1]!);
}

/** Everything `entries` load at once, each with the file that asks for it. */
function reached(...entries: string[]): Map<string, string> {
  const found = new Map(entries.map((entry) => [inside(entry), "the page"])), queue = [...found.keys()];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (!/\.tsx?$/.test(file)) continue;
    for (const name of imports(file)) {
      const at = name.startsWith(".") ? path.resolve(path.dirname(file), name) : aliases[name]?.browser ? path.resolve(builder, aliases[name].browser) : name;
      if (found.has(at) || path.isAbsolute(at) && !existsSync(at)) continue;
      found.set(at, path.relative(src, file));
      if (path.isAbsolute(at)) queue.push(at);
    }
  }
  return found;
}

test("no page, worker or other city loads the code or data of the real Doral", () => {
  const shared = reached("manifest.ts", "contract/index.ts", "engines/street/layout/index.ts", "shared/three/index.ts", "shared/view/index.ts");
  assert.ok(shared.has(inside("engines/street/three/street-drawing.ts")) && shared.has(inside("shared/three/scene-renderer.ts")), "the walk follows the page");
  const wrong = [...shared].filter(([file]) => own.test(file) && !loaders.has(file)).map(([file, by]) => path.basename(file) + " in " + by);
  assert.deepEqual(wrong, []);
});

test("its own world still gets all of it", () => {
  const drawing = reached("engines/street/three/doral-drawing.ts", "shared/three/doral-scene.ts", "engines/street/layout/doral-venue.ts");
  for (const file of ["engines/street/three/city-doral-detail.ts", "shared/three/venue-glb-layer.ts", "shared/three/doral-entrance-host.ts", "engines/street/layout/doral-venue-builders.ts"])
    assert.ok(drawing.has(inside(file)), file);
});

import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// Find an installed package folder, wherever the workspace placed it. Exports maps hide LICENSE files.
export function packageFile(name: string, file: string): string {
  for (const dir of createRequire(import.meta.url).resolve.paths(name) ?? []) {
    const candidate = path.join(dir, name, file);
    if (existsSync(path.join(dir, name, "package.json")) && existsSync(candidate)) return candidate;
  }
  throw Error("Install " + name + " to read " + file);
}

// The tests' global setup: brings the generated files (packages/builder/scripts/generated-files.ts) up to date first.
// It runs them in their own Node process, which resolves the model's source the way pnpm generate does.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export function setup(): void {
  execFileSync(process.execPath, ["--conditions=noopolis-source", "packages/builder/scripts/generated-files.ts"],
    { cwd: fileURLToPath(new URL("..", import.meta.url)), stdio: "inherit" });
}

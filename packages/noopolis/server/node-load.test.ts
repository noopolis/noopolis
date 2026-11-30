// `pnpm start` runs the server with plain Node, which strips types but cannot compile JSX. Everything the
// server reaches in the builder (simulation, worlds and the ui helpers) must stay free of .tsx modules.
import { test } from "vitest";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const modules = ["./server.ts", "./create.ts", "./workspace.ts", "../../builder/scripts/marketplace.js"];

test("plain Node loads the server and the builder modules it imports", () => {
  for (const module of modules) {
    const file = fileURLToPath(new URL(module, import.meta.url));
    const out = execFileSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(file)}); console.log("loaded")`],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    assert.match(out, /loaded/, module);
  }
});

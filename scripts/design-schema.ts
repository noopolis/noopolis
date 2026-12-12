// Usage: pnpm schema [--check]   (node --conditions=noopolis-source scripts/design-schema.ts; plain node reads the built model)
// Writes schemas/noopolis.design.v1.schema.json, the JSON Schema 2020-12 of a noopolis.json document, from the zod
// input definitions in @noopolis/model (design-input.ts), and the copies the noopolis-simulation skill carries for
// offline use: the schema and the example design. --check writes nothing and fails when any file has drifted.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DESIGN_EXAMPLE, designJsonSchema } from "@noopolis/model";

const file = (rel: string): string => fileURLToPath(new URL("../" + rel, import.meta.url));
const json = (value: unknown): string => JSON.stringify(value, null, 2) + "\n";

/** Every generated file and what it must hold. */
export function generated(): Record<string, string> {
  const schema = json(designJsonSchema());
  return {
    "schemas/noopolis.design.v1.schema.json": schema,
    "skills/noopolis-simulation/references/noopolis.design.v1.schema.json": schema,
    "skills/noopolis-simulation/references/example.noopolis.json": json(DESIGN_EXAMPLE),
  };
}

function main(check: boolean): number {
  let drifted = 0;
  for (const [rel, next] of Object.entries(generated())) {
    let current = "";
    try { current = readFileSync(file(rel), "utf8"); } catch { /* missing: drifted */ }
    if (current === next) continue;
    drifted++;
    if (check) process.stderr.write(`${rel} is out of date. Run pnpm schema.\n`);
    else {
      writeFileSync(file(rel), next);
      process.stdout.write(`Wrote ${rel}\n`);
    }
  }
  return check && drifted ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = main(process.argv.includes("--check"));

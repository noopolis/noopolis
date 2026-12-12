// Usage: pnpm schema [--check]   (node --conditions=noopolis-source scripts/design-schema.ts; plain node reads the built model)
// Writes the one source, schemas/noopolis.design.v1.schema.json: the JSON Schema 2020-12 of a noopolis.json document,
// from the zod input definitions in @noopolis/model (design-input.ts). Then copies it, byte for byte, into the
// noopolis-simulation skill, which carries it for offline use beside the example design it also writes.
// --check writes nothing and fails when the source, a copy or the example has drifted.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DESIGN_EXAMPLE, designJsonSchema } from "@noopolis/model";

const file = (rel: string): string => fileURLToPath(new URL("../" + rel, import.meta.url));
const json = (value: unknown): string => JSON.stringify(value, null, 2) + "\n";
const read = (rel: string): string => { try { return readFileSync(file(rel), "utf8"); } catch { return ""; } };

export const SCHEMA = "schemas/noopolis.design.v1.schema.json";
/** Generated copies of a source file, by copy path. */
export const COPIES: Readonly<Record<string, string>> = { "skills/noopolis-simulation/references/noopolis.design.v1.schema.json": SCHEMA };

/** Every file generated from the model and what it must hold. */
export function generated(): Record<string, string> {
  return { [SCHEMA]: JSON.stringify(designJsonSchema()) + "\n", "skills/noopolis-simulation/references/example.noopolis.json": json(DESIGN_EXAMPLE) };
}

function main(check: boolean): number {
  const made = generated();
  const wanted = { ...made, ...Object.fromEntries(Object.entries(COPIES).map(([copy, source]) => [copy, made[source] ?? read(source)])) };
  let drifted = 0;
  for (const [rel, next] of Object.entries(wanted)) {
    if (read(rel) === next) continue;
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

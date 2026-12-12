// Usage: node scripts/design-schema.ts [--check]
// Writes schemas/noopolis.design.v1.schema.json, the JSON Schema 2020-12 of a noopolis.json document, from the zod
// input definitions in @noopolis/model (design-input.ts). --check writes nothing and fails when the file has drifted.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { designJsonSchema } from "../packages/model/src/project/design-input.ts";

export const schemaFile = fileURLToPath(new URL("../schemas/noopolis.design.v1.schema.json", import.meta.url));
export const schemaText = (): string => JSON.stringify(designJsonSchema(), null, 2) + "\n";

function main(check: boolean): number {
  const next = schemaText();
  let current = "";
  try { current = readFileSync(schemaFile, "utf8"); } catch { /* missing: drifted */ }
  if (check) {
    if (current === next) return 0;
    process.stderr.write("schemas/noopolis.design.v1.schema.json is out of date. Run node scripts/design-schema.ts.\n");
    return 1;
  }
  if (current !== next) writeFileSync(schemaFile, next);
  process.stdout.write(`Wrote ${schemaFile}\n`);
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = main(process.argv.includes("--check"));

// Reading and writing a noopolis.json document. Every reader of a design document (the editor's import, the folder
// launcher, the CLI and the exported checks) goes through readDesign, and every writer through writeDesign, so a
// compact design and an expanded one open the same.
import { FORMAT } from "./model-schema.ts";
import type { Society } from "./schema.ts";
import { validateSociety } from "./validation.ts";
import { compactSociety, expandSociety, type AppliedDefault } from "./design-defaults.ts";

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

/** A design read from a document: the full society and the defaults reading filled in. */
export interface ReadDesign { society: Society; defaults: AppliedDefault[] }

/** A bare society (a saved revision's society.json) with its v1 defaults filled in, validated. */
export function readSociety(input: unknown): Society {
  return validateSociety(expandSociety(input).society);
}

/** Reads a design document, its text or its parsed JSON: checks the format, fills the v1 defaults, validates. */
export function readDesignDocument(input: unknown): ReadDesign {
  let doc = input;
  if (typeof input === "string") {
    try {
      doc = JSON.parse(input) as unknown;
    } catch {
      throw new Error("The design must contain valid JSON.");
    }
  }
  if (!record(doc) || doc.format !== FORMAT) throw new Error(`Choose a Noopolis design: its format must be "${FORMAT}".`);
  const { society, applied } = expandSociety(doc.society);
  return { society: validateSociety(society), defaults: applied };
}

/** The society of a design document, as readDesignDocument reads it. */
export const readDesign = (input: unknown): Society => readDesignDocument(input).society;

/** The design document of a society, in its compact form: each value reading fills in again is left out. */
export function writeDesign(society: Society): string {
  return JSON.stringify({ format: FORMAT, society: compactSociety(society) }, null, 2) + "\n";
}

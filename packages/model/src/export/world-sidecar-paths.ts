import { parse, parseDocument } from "yaml";
import { SIM_DATA_SECTIONS, type SimDataSection } from "../project/simfile.ts";

/** Top-level world files always allowed in `society.worldFiles`. */
export const FIXED_WORLD_FILES: ReadonlySet<string> = new Set(["Simfile", "board/Simfile", "reader/follows.yaml"]);

const DATA_PATH_MAX_CODE_UNITS = 256;
const SAFE_PATH_SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/u;
const URL_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/u;
const SIDECAR_EXT = /\.(?:json|yaml|yml)$/u;
const MAP_EXT = /\.(?:geojson|json)$/u;
const RESERVED_PROJECT_FILES: ReadonlySet<string> = new Set([
  "noopolis.json", "live-session.json", "browser-agents.json", "rehearsal.json",
  "Simfile", "board/Simfile", "reader/follows.yaml", "Spawnfile", "Moltnet", "SOURCE-NOTES.md",
]);
const RESERVED_PROJECT_PREFIXES = ["agents/", "teams/", "checks/", "harness/", "infrastructure/", "briefing/"];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function isValidRelativeWorldRef(value: unknown, ext: RegExp): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > DATA_PATH_MAX_CODE_UNITS) return false;
  if (!value.startsWith("./") || value.includes("\\") || value.includes("\0") || value.includes("?") || value.includes("#")) {
    return false;
  }
  if (URL_SCHEME.test(value) || !ext.test(value)) return false;
  return value.slice(2).split("/").every((segment) => SAFE_PATH_SEGMENT.test(segment));
}

/** True when `value` is a spec-valid Simfile `data.<section>.path` reference. */
export const isValidSidecarRef = (value: unknown): value is string => isValidRelativeWorldRef(value, SIDECAR_EXT);

/** True when `value` is a spec-valid Simfile `map` file reference. */
export const isValidMapRef = (value: unknown): value is string => isValidRelativeWorldRef(value, MAP_EXT);

/**
 * True when `rel` (without leading `./`) is a legal project-relative path for a world sidecar
 * or map file, matching the Simfile path grammar and avoiding reserved Noopolis project files.
 */
export function isAllowedWorldSidecarKey(rel: string): boolean {
  if (RESERVED_PROJECT_FILES.has(rel)) return false;
  if (RESERVED_PROJECT_PREFIXES.some((prefix) => rel.startsWith(prefix))) return false;
  const ref = "./" + rel;
  return isValidSidecarRef(ref) || isValidMapRef(ref);
}

/** Returns the directory prefix for `worldPath` (for example `"preview/"` for `"preview/Simfile"`, `""` for `"Simfile"`). */
export function worldDirectoryPrefix(worldPath: string): string {
  const slash = worldPath.lastIndexOf("/");
  return slash >= 0 ? worldPath.slice(0, slash + 1) : "";
}

/** Spec-valid relative `./...` paths referenced by `map` or `data` in a Simfile YAML source string. */
export function referencedWorldFiles(source: string): string[] {
  let doc: unknown;
  try {
    doc = parse(source, { maxAliasCount: 50 });
  } catch {
    return [];
  }
  if (!isRecord(doc)) return [];
  const paths: string[] = [];
  const seen = new Set<string>();
  const add = (candidate: string): void => {
    if (seen.has(candidate)) return;
    seen.add(candidate);
    paths.push(candidate);
  };
  if (isValidMapRef(doc.map)) add(doc.map);
  if (isRecord(doc.data)) {
    for (const section of SIM_DATA_SECTIONS) {
      const entry = doc.data[section];
      if (isRecord(entry) && isValidSidecarRef(entry.path)) add(entry.path);
    }
  }
  return paths;
}

/** Allowed project-relative sidecar/map keys referenced by `Simfile` or `board/Simfile` in `worldFiles`. */
export function referencedWorldProjectPaths(worldFiles: Readonly<Record<string, unknown>>): Set<string> {
  const allowed = new Set<string>();
  for (const worldPath of ["Simfile", "board/Simfile"] as const) {
    const source = worldFiles[worldPath];
    if (typeof source !== "string") continue;
    const prefix = worldDirectoryPrefix(worldPath);
    for (const ref of referencedWorldFiles(source)) {
      const key = prefix + ref.slice(2);
      if (isAllowedWorldSidecarKey(key)) allowed.add(key);
    }
  }
  return allowed;
}

/**
 * Splits `worldFiles` into inline fixed files (kept in `society.json` / `noopolis.json`)
 * and external referenced sidecar/map files stored at their own relative paths.
 */
export function splitWorldSidecars(worldFiles: Readonly<Record<string, string>> | undefined): {
  inline: Record<string, string> | undefined;
  sidecars: Record<string, string>;
} {
  if (!worldFiles) return { inline: undefined, sidecars: {} };
  const referenced = referencedWorldProjectPaths(worldFiles);
  const inline: Record<string, string> = {};
  const sidecars: Record<string, string> = {};
  for (const [key, value] of Object.entries(worldFiles)) {
    if (referenced.has(key) && !FIXED_WORLD_FILES.has(key)) sidecars[key] = value;
    else inline[key] = value;
  }
  return { inline, sidecars };
}

/** Returns a shallow copy of `society` with external world sidecar payloads stripped out. */
export function stripWorldSidecars<T extends { worldFiles?: Record<string, string> | undefined }>(
  society: T,
): { design: T; sidecars: Record<string, string> } {
  const { inline, sidecars } = splitWorldSidecars(society.worldFiles);
  if (Object.keys(sidecars).length === 0) return { design: society, sidecars };
  return { design: { ...society, worldFiles: inline }, sidecars };
}

function findDuplicateJsonKey(text: string): string | undefined {
  const stack: (Set<string> | null)[] = [];
  const isSpace = (ch: string | undefined): boolean => ch === " " || ch === "\t" || ch === "\n" || ch === "\r";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const top = stack[stack.length - 1];
    if (ch === "\"") {
      let end = i + 1;
      while (text[end] !== "\"") end += text[end] === "\\" ? 2 : 1;
      let next = end + 1;
      while (isSpace(text[next])) next++;
      if (top && text[next] === ":") {
        const key = JSON.parse(text.slice(i, end + 1)) as string;
        if (top.has(key)) return key;
        top.add(key);
      }
      i = end;
    } else if (ch === "{" || ch === "[") {
      stack.push(ch === "{" ? new Set() : null);
    } else if (ch === "}" || ch === "]") {
      stack.pop();
    }
  }
  return undefined;
}

/** Parses one JSON or YAML sidecar payload, rejecting duplicate keys and non-object roots. */
export function parseSidecarPayload(text: string, reference: string, section: SimDataSection): Record<string, unknown> {
  let payload: unknown;
  if (reference.endsWith(".json")) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw Error(`Invalid JSON in world sidecar ${reference}: ${detail}`);
    }
    const duplicate = findDuplicateJsonKey(text);
    if (duplicate !== undefined) {
      throw Error(`Duplicate key ${JSON.stringify(duplicate)} in world sidecar ${reference}.`);
    }
  } else {
    const doc = parseDocument(text, { uniqueKeys: true });
    if (doc.errors.length > 0) {
      throw Error(`Invalid YAML in world sidecar ${reference}: ${doc.errors[0]?.message ?? "parse error"}`);
    }
    try {
      payload = doc.toJS({ maxAliasCount: 50 }) as unknown;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw Error(`Invalid YAML in world sidecar ${reference}: ${detail}`);
    }
  }
  if (!isRecord(payload)) {
    throw Error(`World sidecar ${reference} must hold an object for ${section}.`);
  }
  return payload;
}

import { parse } from "yaml";
import { sha256Hex } from "../population/sha256.ts";
import {
  SIM_DATA_SECTIONS, upgradeSimfileWorld,
  type SimData, type SimDataRef, type SimDataSection, type SimWorld,
} from "../project/simfile.ts";
import { streetWorldSource, utf8ByteLength, writtenWorld } from "./street-world-source.ts";

/** Largest single external data sidecar emitted by Noopolis (16 MiB UTF-8, matching Simfile's 16M code-unit cap). */
export const MAX_WORLD_SIDECAR_UTF8_BYTES = 16 * 1024 * 1024;

/** Largest combined size of all external data sidecars for one world (64 MiB UTF-8, matching Simfile's 64M total cap). */
export const MAX_WORLD_SIDECAR_TOTAL_UTF8_BYTES = 64 * 1024 * 1024;

/** Folder beside the compiled Simfile where Noopolis writes external data sidecar JSON files. */
export const WORLD_SIDECAR_DIR = "world-data";

/** Navigation JSON byte threshold above which a compiled world splits spatial sections into sidecars. */
export const SIDECAR_NAV_SPLIT_MIN_BYTES = 65_536;

/** Overall world JSON byte threshold above which a compiled world splits spatial sections into sidecars. */
export const SIDECAR_WORLD_SPLIT_MIN_BYTES = 131_072;

const SAFE_SIDECAR_REF = /^\.\/(?:[a-z0-9._-]+\/)*[a-z0-9._-]+\.(?:json|yaml|yml)$/iu;
const SHA256_HEX = /^[0-9a-f]{64}$/u;

export interface CompiledWorldPackage {
  /** The main Simfile YAML text (always within MAX_WORLD_UTF8_BYTES). */
  source: string;
  /** External sidecar files keyed by the exact `./...` path declared in `data`. */
  files: Record<string, string>;
}

interface PackagedCache {
  source: string;
  sidecars: Record<string, string>;
  world: SimWorld;
}

let lastPackaged: PackagedCache | undefined;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptySection = (value: unknown): boolean =>
  isRecord(value) && Object.keys(value).length > 0;

/** Returns the directory prefix for `worldPath` (for example `"preview/"` for `"preview/Simfile"`, `""` for `"Simfile"`). */
export function worldDirectoryPrefix(worldPath: string): string {
  const slash = worldPath.lastIndexOf("/");
  return slash >= 0 ? worldPath.slice(0, slash + 1) : "";
}

/** Prefixes `./...` sidecar paths with the world's directory so they sit beside the Simfile in `ProjectFiles`. */
export function prefixSidecarFiles(worldPath: string, sidecars: Readonly<Record<string, string>>): Record<string, string> {
  const prefix = worldDirectoryPrefix(worldPath);
  const out: Record<string, string> = {};
  for (const [ref, text] of Object.entries(sidecars)) {
    out[prefix + ref.slice(2)] = text;
  }
  return out;
}

/** Validated list of `data.<section>` references declared on a parsed Simfile world. */
export function worldDataRefs(world: Pick<SimWorld, "data">): { section: SimDataSection; path: string; sha256: string }[] {
  if (!isRecord(world.data)) return [];
  const refs: { section: SimDataSection; path: string; sha256: string }[] = [];
  for (const section of SIM_DATA_SECTIONS) {
    const entry = world.data[section];
    if (!isRecord(entry) || typeof entry.path !== "string" || typeof entry.sha256 !== "string") continue;
    refs.push({ section, path: entry.path, sha256: entry.sha256 });
  }
  return refs;
}

/** Relative `./...` paths referenced by `map` or `data` in a Simfile YAML source string. */
export function referencedWorldFiles(source: string): string[] {
  let doc: unknown;
  try {
    doc = parse(source);
  } catch {
    return [];
  }
  if (!isRecord(doc)) return [];
  const paths: string[] = [];
  const seen = new Set<string>();
  const add = (candidate: unknown): void => {
    if (typeof candidate !== "string" || !candidate.startsWith("./")) return;
    if (candidate.includes("..") || candidate.includes("\\") || seen.has(candidate)) return;
    seen.add(candidate);
    paths.push(candidate);
  };
  if (typeof doc.map === "string") add(doc.map);
  if (isRecord(doc.data)) {
    for (const section of SIM_DATA_SECTIONS) {
      const entry = doc.data[section];
      if (isRecord(entry)) add(entry.path);
    }
  }
  return paths;
}

const shouldSplitWorld = (world: SimWorld): boolean => {
  const hasAny = SIM_DATA_SECTIONS.some((section) => isNonEmptySection(world[section]));
  if (!hasAny) return false;
  if (world.navigation && utf8ByteLength(JSON.stringify(world.navigation)) >= SIDECAR_NAV_SPLIT_MIN_BYTES) {
    return true;
  }
  return utf8ByteLength(JSON.stringify(world)) >= SIDECAR_WORLD_SPLIT_MIN_BYTES;
};

/**
 * Compiles a SimWorld into its main Simfile YAML plus optional sha256-verified JSON sidecars
 * under `./world-data/`. Small worlds stay single-file; large/city worlds externalize spatial
 * data sections (`places`, `navigation`, `routes`, `services`, `bodies`) so the main Simfile
 * stays compact and well below MAX_WORLD_UTF8_BYTES.
 */
export function streetWorldPackage(input: SimWorld): CompiledWorldPackage {
  const world = upgradeSimfileWorld(input);
  if (!shouldSplitWorld(world)) {
    return { source: streetWorldSource(world), files: {} };
  }

  const data: SimData = {};
  const sidecars: Record<string, string> = {};
  const splitSections = new Set<string>();
  let totalSidecarBytes = 0;

  for (const section of SIM_DATA_SECTIONS) {
    const value = world[section];
    if (!isNonEmptySection(value)) continue;
    const text = JSON.stringify(value) + "\n";
    const bytes = utf8ByteLength(text);
    if (bytes > MAX_WORLD_SIDECAR_UTF8_BYTES) {
      throw new RangeError(
        `Compiled sidecar ${section} exceeds the ${MAX_WORLD_SIDECAR_UTF8_BYTES}-byte UTF-8 cap (${bytes} bytes).`,
      );
    }
    totalSidecarBytes += bytes;
    if (totalSidecarBytes > MAX_WORLD_SIDECAR_TOTAL_UTF8_BYTES) {
      throw new RangeError(
        `Compiled sidecars exceed the ${MAX_WORLD_SIDECAR_TOTAL_UTF8_BYTES}-byte combined UTF-8 cap (${totalSidecarBytes} bytes).`,
      );
    }
    const refPath = `./${WORLD_SIDECAR_DIR}/${section}.json`;
    const ref: SimDataRef = { path: refPath, sha256: sha256Hex(text) };
    data[section] = ref;
    sidecars[refPath] = text;
    splitSections.add(section);
  }

  if (splitSections.size === 0) {
    return { source: streetWorldSource(world), files: {} };
  }

  const slim: Record<string, unknown> = {};
  let insertedData = false;
  for (const [key, value] of Object.entries(world)) {
    if (key === "data" || splitSections.has(key)) continue;
    slim[key] = value;
    if (key === "clock") {
      slim.data = data;
      insertedData = true;
    }
  }
  if (!insertedData) slim.data = data;

  const source = streetWorldSource(slim as SimWorld);
  lastPackaged = { source, sidecars, world };
  return { source, files: sidecars };
}

/** Collects the sidecar file map (keyed by `./...`) referenced by `mainWorld.data` from `files`. */
export function collectWorldSidecars(
  files: Readonly<Record<string, unknown>>,
  worldPath: string,
  mainWorld: Pick<SimWorld, "data">,
): Record<string, string> {
  const prefix = worldDirectoryPrefix(worldPath);
  const refs = worldDataRefs(mainWorld);
  const sidecars: Record<string, string> = {};
  for (const ref of refs) {
    if (!SAFE_SIDECAR_REF.test(ref.path) || ref.path.includes("..")) {
      throw Error(`Invalid world sidecar path ${ref.path}.`);
    }
    const projectKey = prefix + ref.path.slice(2);
    const body = files[projectKey];
    if (typeof body !== "string") {
      throw Error(`World sidecar file ${projectKey} is missing from this project.`);
    }
    sidecars[ref.path] = body;
  }
  return sidecars;
}

/**
 * Parses `files[worldPath]` and resolves any `data` sidecars beside it, verifying each
 * sidecar's SHA-256 digest. Uses a fast-path cache when called immediately after
 * `streetWorldPackage` with identical unmodified file strings.
 */
export function parseProjectWorld(
  files: Readonly<Record<string, unknown>>,
  worldPath = "preview/Simfile",
): { world: SimWorld; sidecars: Record<string, string> } {
  const source = files[worldPath];
  if (typeof source !== "string") {
    throw Error(`World file ${worldPath} is missing from this project.`);
  }
  const prefix = worldDirectoryPrefix(worldPath);
  if (lastPackaged && lastPackaged.source === source) {
    const entries = Object.entries(lastPackaged.sidecars);
    const sameSidecars = entries.every(([ref, text]) => files[prefix + ref.slice(2)] === text);
    if (sameSidecars) {
      return { world: lastPackaged.world, sidecars: { ...lastPackaged.sidecars } };
    }
  }

  const cachedMain = writtenWorld(source);
  const mainWorld = cachedMain ?? (parse(source) as SimWorld);
  const refs = worldDataRefs(mainWorld);
  if (refs.length === 0) {
    return { world: mainWorld, sidecars: {} };
  }

  const sidecars = collectWorldSidecars(files, worldPath, mainWorld);
  const merged: Record<string, unknown> = { ...mainWorld };
  delete merged.data;
  for (const ref of refs) {
    if (!SHA256_HEX.test(ref.sha256)) {
      throw Error(`Invalid sha256 digest for data.${ref.section}.`);
    }
    const text = sidecars[ref.path];
    if (typeof text !== "string") {
      throw Error(`World sidecar file ${ref.path} is missing from this project.`);
    }
    const actual = sha256Hex(text);
    if (actual !== ref.sha256) {
      throw Error(`World sidecar ${ref.path} sha256 mismatch: expected ${ref.sha256}, got ${actual}.`);
    }
    const payload: unknown = ref.path.endsWith(".json") ? JSON.parse(text) : parse(text);
    if (!isRecord(payload)) {
      throw Error(`World sidecar ${ref.path} must hold an object for ${ref.section}.`);
    }
    merged[ref.section] = payload;
  }
  return { world: merged as SimWorld, sidecars };
}

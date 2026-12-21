import { parse } from "yaml";
import { sha256Hex } from "../population/sha256.ts";
import {
  SIM_DATA_SECTIONS, upgradeSimfileWorld,
  type SimData, type SimDataRef, type SimDataSection, type SimWorld,
} from "../project/simfile.ts";
import { streetWorldSource, utf8ByteLength, writtenWorld } from "./street-world-source.ts";
import {
  FIXED_WORLD_FILES, isAllowedWorldSidecarKey, isValidMapRef, isValidSidecarRef,
  parseSidecarPayload, referencedWorldFiles, referencedWorldProjectPaths,
  splitWorldSidecars, stripWorldSidecars, worldDirectoryPrefix,
} from "./world-sidecar-paths.ts";

export {
  FIXED_WORLD_FILES, isAllowedWorldSidecarKey, isValidMapRef, isValidSidecarRef,
  referencedWorldFiles, referencedWorldProjectPaths,
  splitWorldSidecars, stripWorldSidecars, worldDirectoryPrefix,
};

/** Computes lowercase hex SHA-256 digests for each external sidecar payload. */
export function sidecarDigests(sidecars: Readonly<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(sidecars)) out[key] = sha256Hex(value);
  return out;
}

/** Largest single external data sidecar allowed by Simfile (16 MiB UTF-16 code units). */
export const DATA_FILE_MAX_CODE_UNITS = 16_777_216;

/** Largest combined size of all external data sidecars for one Simfile (64 MiB UTF-16 code units). */
export const DATA_TOTAL_MAX_CODE_UNITS = 67_108_864;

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

const SHA256_HEX = /^[0-9a-f]{64}$/u;
const SIM_DATA_SECTION_SET: ReadonlySet<string> = new Set(SIM_DATA_SECTIONS);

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

function cloneNormalized<T>(value: T): T {
  if (typeof value === "number") return (value === 0 ? 0 : value) as T;
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(cloneNormalized) as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (v !== undefined) out[k] = cloneNormalized(v);
  }
  return out as T;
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
  lastPackaged = { source, sidecars: { ...sidecars }, world: cloneNormalized(world) };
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
    if (!isValidSidecarRef(ref.path)) {
      throw Error(`Invalid world sidecar path ${ref.path}.`);
    }
    const projectKey = prefix + ref.path.slice(2);
    const body = Object.hasOwn(files, projectKey) ? files[projectKey] : undefined;
    if (typeof body !== "string") {
      throw Error(`World sidecar file ${projectKey} is missing from this project.`);
    }
    sidecars[ref.path] = body;
  }
  return sidecars;
}

/** Parses a Simfile YAML source string together with its `./...`-keyed sidecars map. */
export function parseWorldSource(source: string, sidecars?: Readonly<Record<string, string>>): SimWorld {
  return parseProjectWorld({ Simfile: source, ...prefixSidecarFiles("Simfile", sidecars ?? {}) }, "Simfile").world;
}

/**
 * Parses `files[worldPath]` and resolves any `data` sidecars beside it, enforcing Simfile 0.2
 * `data` rules: version gating, strict schema, distinct paths, inline+sidecar exclusivity,
 * per-file and total size bounds, SHA-256 verification, and duplicate-key rejection.
 */
export function parseProjectWorld(
  files: Readonly<Record<string, unknown>>,
  worldPath = "preview/Simfile",
): { world: SimWorld; sidecars: Record<string, string> } {
  const source = Object.hasOwn(files, worldPath) ? files[worldPath] : undefined;
  if (typeof source !== "string") {
    throw Error(`World file ${worldPath} is missing from this project.`);
  }
  const prefix = worldDirectoryPrefix(worldPath);
  if (lastPackaged && lastPackaged.source === source) {
    const entries = Object.entries(lastPackaged.sidecars);
    const sameSidecars = entries.every(([ref, text]) => {
      const key = prefix + ref.slice(2);
      return Object.hasOwn(files, key) && files[key] === text;
    });
    if (sameSidecars) {
      return { world: structuredClone(lastPackaged.world), sidecars: { ...lastPackaged.sidecars } };
    }
  }

  const cachedMain = writtenWorld(source);
  const mainWorld = cachedMain ? cloneNormalized(cachedMain) : (parse(source) as SimWorld);
  if (!isRecord(mainWorld) || mainWorld.data === undefined) {
    return { world: mainWorld, sidecars: {} };
  }
  if (mainWorld.simfile_version === "0.1") {
    throw Error('data is a 0.2 key; this file declares simfile_version "0.1" (run simfile migrate).');
  }
  if (mainWorld.simfile_version !== "0.2" && mainWorld.simfile_version !== "0.3") {
    throw Error('data requires simfile_version "0.2" or "0.3".');
  }
  if (!isRecord(mainWorld.data)) {
    throw Error("data must be a mapping of sidecar sections.");
  }
  for (const [key, value] of Object.entries(mainWorld.data)) {
    if (value !== undefined && !SIM_DATA_SECTION_SET.has(key)) {
      throw Error(`Unrecognized data section ${JSON.stringify(key)}.`);
    }
  }

  const seenPaths = new Map<string, SimDataSection>();
  const resolved: { section: SimDataSection; path: string; sha256: string; text: string }[] = [];
  const sidecars: Record<string, string> = {};
  let totalCodeUnits = 0;

  for (const section of SIM_DATA_SECTIONS) {
    const entry = mainWorld.data[section];
    if (entry === undefined) continue;
    if (!isRecord(entry) || Object.keys(entry).some((key) => key !== "path" && key !== "sha256")) {
      throw Error(`data.${section} must declare only path and sha256.`);
    }
    if (!isValidSidecarRef(entry.path)) {
      throw Error(`Invalid world sidecar path ${String(entry.path)}.`);
    }
    if (typeof entry.sha256 !== "string" || !SHA256_HEX.test(entry.sha256)) {
      throw Error(`Invalid sha256 digest for data.${section}.`);
    }
    const prior = seenPaths.get(entry.path);
    if (prior !== undefined) {
      throw Error(`data file ${entry.path} is already referenced by data.${prior}.`);
    }
    seenPaths.set(entry.path, section);
    if (Object.hasOwn(mainWorld, section)) {
      throw Error(`data.${section} cannot be combined with inline ${section}.`);
    }
    const projectKey = prefix + entry.path.slice(2);
    const text = Object.hasOwn(files, projectKey) ? files[projectKey] : undefined;
    if (typeof text !== "string") {
      throw Error(`World sidecar file ${projectKey} is missing from this project.`);
    }
    if (text.length > DATA_FILE_MAX_CODE_UNITS) {
      throw Error(`World sidecar ${entry.path} exceeds ${DATA_FILE_MAX_CODE_UNITS} code units.`);
    }
    totalCodeUnits += text.length;
    if (totalCodeUnits > DATA_TOTAL_MAX_CODE_UNITS) {
      throw Error(`World sidecars exceed combined limit of ${DATA_TOTAL_MAX_CODE_UNITS} code units.`);
    }
    sidecars[entry.path] = text;
    resolved.push({ section, path: entry.path, sha256: entry.sha256, text });
  }

  if (resolved.length === 0) {
    throw Error("data must reference at least one section.");
  }

  const merged: Record<string, unknown> = { ...mainWorld };
  delete merged.data;
  for (const { section, path: refPath, sha256: expected, text } of resolved) {
    const actual = sha256Hex(text);
    if (actual !== expected) {
      throw Error(`World sidecar ${refPath} sha256 mismatch: expected ${expected}, got ${actual}.`);
    }
    merged[section] = parseSidecarPayload(text, refPath, section);
  }
  return { world: merged as SimWorld, sidecars };
}

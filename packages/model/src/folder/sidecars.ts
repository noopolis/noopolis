import {
  DATA_FILE_MAX_CODE_UNITS,
  DATA_TOTAL_MAX_CODE_UNITS,
  referencedWorldProjectPaths,
} from "../export/world-sidecars.ts";
import { BoundaryError, readContained, sha256 } from "./fsafe.ts";

const UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });

/** Decodes strict UTF-8 sidecar bytes and enforces the 16 MiB per-file and remaining 64 MiB combined caps. */
export function decodeSidecarUtf8(bytes: Uint8Array, label: string, remainingCodeUnits = DATA_TOTAL_MAX_CODE_UNITS): string {
  let decoded: string;
  try {
    decoded = UTF8_DECODER.decode(bytes);
  } catch {
    throw new BoundaryError(`World sidecar is not valid UTF-8: ${label}`, 422);
  }
  if (decoded.length > DATA_FILE_MAX_CODE_UNITS) {
    throw new BoundaryError(`File too large: ${label}`, 413);
  }
  if (decoded.length > remainingCodeUnits) {
    throw new BoundaryError("World sidecar files exceed the 64 MiB combined limit.", 413);
  }
  return decoded;
}

/** Reads one contained sidecar file, checking the remaining 64 MiB budget before buffering. */
export async function readSidecarFile(
  root: string,
  rel: string,
  remainingCodeUnits = DATA_TOTAL_MAX_CODE_UNITS,
  label = rel,
): Promise<{ text: string; sha256: string } | null> {
  if (remainingCodeUnits <= 0) {
    throw new BoundaryError("World sidecar files exceed the 64 MiB combined limit.", 413);
  }
  const maxBytes = Math.min(3 * DATA_FILE_MAX_CODE_UNITS, 3 * remainingCodeUnits);
  const buf = await readContained(root, rel, maxBytes);
  if (!buf) return null;
  const text = decodeSidecarUtf8(buf, label, remainingCodeUnits);
  return { text, sha256: sha256(buf) };
}

/**
 * Loads missing sidecar/map files referenced by `worldFiles` from `baseRel` inside `root`,
 * enforcing spec bounds. Returns `rel -> sha256` for each external file loaded from disk.
 */
export async function hydrateWorldSidecars(
  root: string,
  baseRel: string,
  worldFiles: Record<string, string>,
  options?: { required?: boolean },
): Promise<Record<string, string>> {
  const referenced = referencedWorldProjectPaths(worldFiles);
  const externalHashes: Record<string, string> = {};
  let sidecarTotal = 0;
  for (const rel of referenced) {
    if (Object.hasOwn(worldFiles, rel)) {
      const existing = worldFiles[rel];
      if (typeof existing === "string") {
        if (existing.length > DATA_FILE_MAX_CODE_UNITS) {
          throw new BoundaryError(`File too large: ${rel}`, 413);
        }
        sidecarTotal += existing.length;
        if (sidecarTotal > DATA_TOTAL_MAX_CODE_UNITS) {
          throw new BoundaryError("World sidecar files exceed the 64 MiB combined limit.", 413);
        }
      }
      continue;
    }
    const diskRel = baseRel ? `${baseRel}/${rel}` : rel;
    const loaded = await readSidecarFile(root, diskRel, DATA_TOTAL_MAX_CODE_UNITS - sidecarTotal, rel);
    if (!loaded) {
      if (options?.required) {
        throw new BoundaryError(`Missing world sidecar file: ${rel}`, 409);
      }
      continue;
    }
    sidecarTotal += loaded.text.length;
    worldFiles[rel] = loaded.text;
    externalHashes[rel] = loaded.sha256;
  }
  return externalHashes;
}

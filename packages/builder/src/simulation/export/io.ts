import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
import { liveChecks, projectChecks, worldOnlyChecks } from "./export-checks.ts";
import {
  compileProject,
  DATA_FILE_MAX_CODE_UNITS,
  DATA_TOTAL_MAX_CODE_UNITS,
  filterTar,
  parseProjectWorld,
  projectGitScaffold,
  referencedWorldProjectPaths,
  stripWorldSidecars,
  validateSociety,
  FORMAT,
} from "@noopolis/model";
import type { Person, ProjectFiles, Society } from "@noopolis/model";
import { liveSessionFiles } from "../live/index.ts";

// The Spawnfile project with the street skins' preview session, as the editor and the folder launcher write it.
export const projectFiles = (society: Society): ProjectFiles => compileProject(society, liveSessionFiles);

// A prepared Mneme packet, as read from a file before it is checked.
interface MemoryPacket { principal?: { scope?: unknown; agentId?: unknown; qualifier?: unknown }; sections?: unknown }
export interface MemoryNotes { scope: string; source: string; sections: { heading: string; text: string }[] }
const isSection = (value: unknown): value is { heading: string; text: string } =>
  !!value && typeof value === "object" && "heading" in value && typeof value.heading === "string" && "text" in value && typeof value.text === "string";

// The browser writes a download from its blob URL after the click returns, and a run of gigabytes takes it minutes:
// revoking the URL sooner cancels the download. The last one's URL lives until the next download or ten minutes.
let saving: { url: string; timer: ReturnType<typeof setTimeout> } | undefined;
const releaseSaving = (): void => {
  if (!saving) return;
  clearTimeout(saving.timer);
  URL.revokeObjectURL(saving.url);
  saving = undefined;
};

export function saveDownload(filename: string, data: BlobPart, type: string): void {
  releaseSaving();
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  saving = { url, timer: setTimeout(releaseSaving, 10 * 60_000) };
}

export function downloadZip(filename: string, files: Readonly<ProjectFiles>): void {
  const bytes = Object.fromEntries(
    Object.entries(files).map(([key, value]) => [key, typeof value === "string" ? strToU8(value) : value]),
  );
  saveDownload(filename, zipSync(bytes), "application/zip");
}

const UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });
const MAX_DESIGN_FILE_BYTES = 5_000_000;
const MAX_PLAIN_DESIGN_BYTES = 20_000_000;
const MAX_ZIP_DESIGN_BYTES = MAX_PLAIN_DESIGN_BYTES + 3 * DATA_TOTAL_MAX_CODE_UNITS;

const liveSession = (files: ProjectFiles): string | undefined => {
  const settings = files["live-session.json"];
  return typeof settings === "string" ? settings : undefined;
};
const designDocument = (society: Society): string => JSON.stringify({ format: FORMAT, society }, null, 2) + "\n";
export function designFiles(society: Society): ProjectFiles {
  const files = projectFiles(society);
  // A simulation of mechanical NPCs has no root Spawnfile; its checks read the organization its preview seats.
  const seated = files["preview/organization/Spawnfile"] !== undefined;
  const checks = files.Spawnfile || seated
    ? projectChecks(Object.hasOwn(files, (seated ? "preview/organization/" : "") + filterTar)) : worldOnlyChecks();
  const { design } = stripWorldSidecars(society);
  return { ...projectGitScaffold(society), ...files, "noopolis.json": designDocument(design), ...checks, ...liveChecks(liveSession(files)) };
}
export function download(s: Society, designOnly = false): void {
  if (designOnly) saveDownload(s.id + ".noopolis.json", designDocument(s), "application/json");
  else downloadZip(s.id + "-spawnfile.zip", designFiles(s));
}
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] || null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}
export async function openDesign(file: File): Promise<Society> {
  const isZip = file.name.toLowerCase().endsWith(".zip");
  const maxBytes = isZip ? MAX_ZIP_DESIGN_BYTES : MAX_PLAIN_DESIGN_BYTES;
  if (file.size > maxBytes) {
    throw new Error(isZip ? "Choose a project ZIP within the world sidecar size limit." : "Choose a design smaller than 20 MB.");
  }
  let raw: string;
  let zipped: Uint8Array | undefined;
  if (isZip) {
    zipped = new Uint8Array(await file.arrayBuffer());
    const files = unzipSync(zipped, {
      filter: (entry) => entry.name === "noopolis.json" && entry.originalSize <= MAX_DESIGN_FILE_BYTES,
    });
    if (!files["noopolis.json"])
      throw new Error("Choose a Noopolis design ZIP. Open other Spawnfile projects with the folder launcher.");
    raw = strFromU8(files["noopolis.json"]);
  } else raw = await file.text();
  let data: { format?: unknown; society?: unknown } | null;
  try {
    data = JSON.parse(raw) as { format?: unknown; society?: unknown } | null;
  } catch {
    throw new Error("The design must contain valid JSON.");
  }
  if (data?.format !== FORMAT) throw new Error("Choose a Noopolis design or an exported project ZIP.");
  const society = validateSociety(data.society);
  if (zipped && society.worldFiles) {
    const referenced = referencedWorldProjectPaths(society.worldFiles);
    const missing = new Set<string>();
    let totalCodeUnits = 0;
    for (const rel of referenced) {
      if (Object.hasOwn(society.worldFiles, rel)) {
        const existing = society.worldFiles[rel];
        if (typeof existing === "string") {
          if (existing.length > DATA_FILE_MAX_CODE_UNITS) throw new Error(`World sidecar ${rel} exceeds the 16 MiB limit.`);
          totalCodeUnits += existing.length;
          if (totalCodeUnits > DATA_TOTAL_MAX_CODE_UNITS) throw new Error("World sidecars exceed the 64 MiB combined limit.");
        }
      } else {
        missing.add(rel);
      }
    }
    if (missing.size > 0) {
      let rawTotal = 0;
      let oversizeError: string | undefined;
      const extracted = unzipSync(zipped, {
        filter: (entry) => {
          if (!missing.has(entry.name)) return false;
          if (entry.originalSize > 3 * DATA_FILE_MAX_CODE_UNITS) {
            oversizeError = `World sidecar ${entry.name} exceeds the 16 MiB limit.`;
            return false;
          }
          rawTotal += entry.originalSize;
          if (rawTotal > 3 * DATA_TOTAL_MAX_CODE_UNITS) {
            oversizeError = "World sidecars exceed the 64 MiB combined limit.";
            return false;
          }
          return true;
        },
      });
      if (oversizeError) throw new Error(oversizeError);
      for (const rel of missing) {
        const bytes = extracted[rel];
        if (!bytes) continue;
        let text: string;
        try {
          text = UTF8_DECODER.decode(bytes);
        } catch {
          throw new Error(`World sidecar is not valid UTF-8: ${rel}`);
        }
        if (text.length > DATA_FILE_MAX_CODE_UNITS) throw new Error(`World sidecar ${rel} exceeds the 16 MiB limit.`);
        totalCodeUnits += text.length;
        if (totalCodeUnits > DATA_TOTAL_MAX_CODE_UNITS) throw new Error("World sidecars exceed the 64 MiB combined limit.");
        society.worldFiles[rel] = text;
      }
    }
    for (const worldPath of ["Simfile", "board/Simfile"] as const) {
      if (typeof society.worldFiles[worldPath] === "string") {
        parseProjectWorld(society.worldFiles, worldPath);
      }
    }
  }
  return society;
}
export async function readMemory(file: File, person: Pick<Person, "id" | "mnemeId">): Promise<MemoryNotes> {
  if (file.size > 3_000_000) throw new Error("Choose a prepared Mneme packet smaller than 3 MB.");
  const packet = JSON.parse(await file.text()) as MemoryPacket | null;
  const scope = packet?.principal?.scope,
    expected = person.mnemeId || person.id;
  if (packet?.principal?.agentId !== expected) throw new Error("Choose a memory packet for agent " + expected + ".");
  if (
    typeof scope !== "string" ||
    !["global", "team", "room", "pair", "task", "role", "artifact"].includes(scope) ||
    !Array.isArray(packet?.sections) ||
    !packet.sections.every(isSection)
  )
    throw new Error("Choose a Mneme MemoryPacket with prepared sections.");
  return {
    scope: scope + (packet.principal?.qualifier ? " · " + String(packet.principal.qualifier) : ""),
    source: file.name,
    sections: packet.sections.map(({ heading, text }) => ({ heading, text })),
  };
}

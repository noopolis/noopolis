// Browser folder picker for opening a local Noopolis project folder in static mode.
import {
  DATA_FILE_MAX_CODE_UNITS,
  DATA_TOTAL_MAX_CODE_UNITS,
  parseProjectWorld,
  referencedWorldProjectPaths,
  type Society,
} from "@noopolis/model";
import { openDesign } from "./io.ts";

const relativePathOf = (file: File): string => {
  const rel = file.webkitRelativePath;
  if (!rel) return file.name;
  const slash = rel.indexOf("/");
  return slash >= 0 ? rel.slice(slash + 1) : rel;
};

/** Prompts the user to pick a local directory using the browser folder input. */
export function pickFolder(): Promise<File[] | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.setAttribute("webkitdirectory", "");
    input.setAttribute("directory", "");
    input.onchange = () => resolve(input.files && input.files.length > 0 ? Array.from(input.files) : null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

/** Reads a chosen browser folder, validating its noopolis.json design and any referenced world sidecars. */
export async function openDesignFolder(files: readonly File[]): Promise<Society> {
  const byRel = new Map<string, File>();
  let folderName = "folder";
  for (const file of files) {
    const rel = relativePathOf(file);
    if (!byRel.has(rel)) byRel.set(rel, file);
    const full = file.webkitRelativePath;
    if (full && full.includes("/")) folderName = full.slice(0, full.indexOf("/"));
  }
  const designFile = byRel.get("noopolis.json") ?? [...byRel.entries()].find(([k]) => k.endsWith("/noopolis.json"))?.[1];
  if (!designFile) {
    const hasNative = byRel.has("Spawnfile") || byRel.has("Simfile");
    if (hasNative) {
      throw new Error(`This folder has Spawnfile/Simfile sources without noopolis.json. Open it with the CLI: npx noopolis ./${folderName}`);
    }
    throw new Error("Choose a folder containing noopolis.json, or open Spawnfile folders with npx noopolis <folder>.");
  }
  const society = await openDesign(designFile);
  if (society.worldFiles) {
    const referenced = referencedWorldProjectPaths(society.worldFiles);
    let totalCodeUnits = 0;
    for (const rel of referenced) {
      const existing = society.worldFiles[rel];
      if (typeof existing === "string") {
        if (existing.length > DATA_FILE_MAX_CODE_UNITS) throw new Error(`World sidecar ${rel} exceeds the 16 MiB limit.`);
        totalCodeUnits += existing.length;
      } else {
        const sidecar = byRel.get(rel);
        if (!sidecar) continue;
        const text = await sidecar.text();
        if (text.length > DATA_FILE_MAX_CODE_UNITS) throw new Error(`World sidecar ${rel} exceeds the 16 MiB limit.`);
        totalCodeUnits += text.length;
        society.worldFiles[rel] = text;
      }
      if (totalCodeUnits > DATA_TOTAL_MAX_CODE_UNITS) throw new Error("World sidecars exceed the 64 MiB combined limit.");
    }
    for (const worldPath of ["Simfile", "board/Simfile"] as const) {
      if (typeof society.worldFiles[worldPath] === "string") parseProjectWorld(society.worldFiles, worldPath);
    }
  }
  return society;
}

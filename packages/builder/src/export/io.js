import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
import { liveChecks, projectChecks, worldOnlyChecks } from "./export-checks.js";
import { compileProject, filterTar, validateSociety, FORMAT, STORAGE, uid } from "@noopolis/model";
import { liveSessionFiles } from "../live/index.js";

// The Spawnfile project with the street skins' preview session, as the editor and the folder launcher write it.
export const projectFiles = (society) => compileProject(society, liveSessionFiles);

export function saveDownload(filename, data, type) {
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadZip(filename, files) {
  const bytes = Object.fromEntries(
    Object.entries(files).map(([key, value]) => [key, typeof value === "string" ? strToU8(value) : value]),
  );
  saveDownload(filename, zipSync(bytes), "application/zip");
}

const designDocument = (society) => JSON.stringify({ format: FORMAT, society }, null, 2) + "\n";
export function designFiles(society) {
  const files = projectFiles(society);
  const checks = files.Spawnfile ? projectChecks(Object.hasOwn(files, filterTar)) : worldOnlyChecks();
  return { ...files, "noopolis.json": designDocument(society), ...checks, ...liveChecks(files["live-session.json"]) };
}
export function download(s, designOnly = false) {
  if (designOnly) saveDownload(s.id + ".noopolis.json", designDocument(s), "application/json");
  else downloadZip(s.id + "-spawnfile.zip", designFiles(s));
}
export function pickFile(accept) {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => resolve(input.files[0] || null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}
export async function openDesign(file) {
  if (file.size > 20_000_000) throw new Error("Choose a design smaller than 20 MB.");
  let raw;
  if (file.name.toLowerCase().endsWith(".zip")) {
    const zipped = new Uint8Array(await file.arrayBuffer());
    const files = unzipSync(zipped, {
      filter: (entry) => entry.name === "noopolis.json" && entry.originalSize <= 5_000_000,
    });
    if (!files["noopolis.json"])
      throw new Error("Choose a Noopolis design ZIP. Open other Spawnfile projects with the folder launcher.");
    raw = strFromU8(files["noopolis.json"]);
  } else raw = await file.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("The design must contain valid JSON.");
  }
  if (data.format !== FORMAT) throw new Error("Choose a Noopolis design or an exported project ZIP.");
  return validateSociety(data.society);
}
export async function readMemory(file, person) {
  if (file.size > 3_000_000) throw new Error("Choose a prepared Mneme packet smaller than 3 MB.");
  const packet = JSON.parse(await file.text());
  const scope = packet?.principal?.scope,
    expected = person.mnemeId || person.id;
  if (packet?.principal?.agentId !== expected) throw new Error("Choose a memory packet for agent " + expected + ".");
  if (
    !["global", "team", "room", "pair", "task", "role", "artifact"].includes(scope) ||
    !Array.isArray(packet.sections) ||
    !packet.sections.every((s) => s && typeof s.heading === "string" && typeof s.text === "string")
  )
    throw new Error("Choose a Mneme MemoryPacket with prepared sections.");
  return {
    scope: scope + (packet.principal.qualifier ? " · " + packet.principal.qualifier : ""),
    source: file.name,
    sections: packet.sections.map(({ heading, text }) => ({ heading, text })),
  };
}
export async function folderRead() {
  if (!document.querySelector('meta[name="noopolis-folder"]')) return null;
  if (!["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) || location.protocol !== "http:") return null;
  const response = await fetch("/api/workspace", { cache: "no-store" });
  if (response.status === 404 || !response.headers.get("content-type")?.includes("json")) return null;
  if (!response.ok) {
    const problem = await response.json();
    throw new Error(problem.error || "Could not open this folder.");
  }
  const data = await response.json();
  if (data.society) validateSociety(data.society);
  return data;
}
export async function folderWrite(folder, society) {
  const response = await fetch("/api/workspace", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ revision: folder.revision, society }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || data.message || "Could not save this folder.");
  return data;
}

export function draftKey(folder) {
  return STORAGE + ".folder." + folder.key;
}

export function readFolderDraft(folder) {
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey(folder)));
    if (draft) validateSociety(draft.society);
    return draft;
  } catch {
    return null;
  }
}

export function folderDismissed(folder, data) {
  return !!folder?.society && data.dismissedFolders?.[folder.key] === folder.society.id;
}

export function restoreFolder(folder, data, toast) {
  if (folderDismissed(folder, data)) return { s: null, dirty: false };
  let s = folder.society;
  const draft = readFolderDraft(folder);
  if (draft && draft.revision === folder.revision) {
    if (folder.society) {
      const nativeNodes = [s, ...s.teams, ...s.people];
      const draftNodes = [draft.society, ...draft.society.teams, ...draft.society.people];
      const byId = new Map(nativeNodes.map((n) => [n.id, n]));
      for (const n of draftNodes)
        for (const key of ["networks", "surfaces", "worldFiles", "follows"])
          if (n[key] === undefined && byId.get(n.id)?.[key] !== undefined) n[key] = byId.get(n.id)[key];
    }
    s = draft.society;
  } else if (draft) {
    const recovered = { ...draft.society, id: uid("recovered"), name: draft.society.name + " (recovered)" };
    data.societies.push(recovered);
    toast("A local draft was recovered as a separate society.");
    localStorage.removeItem(draftKey(folder));
  }
  if (!s) return { s: null, dirty: false };
  const local = data.societies.findIndex((x) => x.id === s.id);
  if (local < 0) data.societies.push(s);
  else data.societies[local] = s;
  return { s, dirty: !!draft && draft.revision === folder.revision };
}

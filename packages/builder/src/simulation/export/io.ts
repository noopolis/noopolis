import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
import { liveChecks, projectChecks, worldOnlyChecks } from "./export-checks.ts";
import { localSessionToken } from "./live-run-client.ts";
import { compileProject, filterTar, projectGitScaffold, validateSociety, FORMAT, STORAGE, uid } from "@noopolis/model";
import type { FolderLink, GraphNode, Person, ProjectFiles, RoomSummary, Society, Workspace } from "@noopolis/model";
import { liveSessionFiles } from "../live/index.ts";

// The Spawnfile project with the street skins' preview session, as the editor and the folder launcher write it.
export const projectFiles = (society: Society): ProjectFiles => compileProject(society, liveSessionFiles);

// The open folder as the folder API reports it.
export interface WorkspaceFolder extends FolderLink {
  key: string;
  revision?: string | undefined;
  society?: Society | null;
  name?: string | undefined;
  // Where the folder came from (empty, imported, spawnfile, ...) and where a save writes.
  source?: string | undefined;
  target?: string | undefined;
  // What the folder API said about the last save.
  message?: string | undefined;
  // The Moltnet rooms the folder's original Spawnfiles declare.
  outlets?: RoomSummary[] | undefined;
  [key: string]: unknown;
}
// A local copy of an unsaved folder design.
interface FolderDraft { revision?: unknown; society: Society }
// A prepared Mneme packet, as read from a file before it is checked.
interface MemoryPacket { principal?: { scope?: unknown; agentId?: unknown; qualifier?: unknown }; sections?: unknown }
export interface MemoryNotes { scope: string; source: string; sections: { heading: string; text: string }[] }
const isSection = (value: unknown): value is { heading: string; text: string } =>
  !!value && typeof value === "object" && "heading" in value && typeof value.heading === "string" && "text" in value && typeof value.text === "string";

export function saveDownload(filename: string, data: BlobPart, type: string): void {
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadZip(filename: string, files: Readonly<ProjectFiles>): void {
  const bytes = Object.fromEntries(
    Object.entries(files).map(([key, value]) => [key, typeof value === "string" ? strToU8(value) : value]),
  );
  saveDownload(filename, zipSync(bytes), "application/zip");
}

const liveSession = (files: ProjectFiles): string | undefined => {
  const settings = files["live-session.json"];
  return typeof settings === "string" ? settings : undefined;
};
const designDocument = (society: Society): string => JSON.stringify({ format: FORMAT, society }, null, 2) + "\n";
export function designFiles(society: Society): ProjectFiles {
  const files = projectFiles(society);
  const checks = files.Spawnfile ? projectChecks(Object.hasOwn(files, filterTar)) : worldOnlyChecks();
  return { ...projectGitScaffold(society), ...files, "noopolis.json": designDocument(society), ...checks, ...liveChecks(liveSession(files)) };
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
  if (file.size > 20_000_000) throw new Error("Choose a design smaller than 20 MB.");
  let raw: string;
  if (file.name.toLowerCase().endsWith(".zip")) {
    const zipped = new Uint8Array(await file.arrayBuffer());
    const files = unzipSync(zipped, {
      filter: (entry) => entry.name === "noopolis.json" && entry.originalSize <= 5_000_000,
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
  return validateSociety(data.society);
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
export async function folderRead(): Promise<WorkspaceFolder | null> {
  const token = localSessionToken();
  if (!token) return null;
  const response = await fetch("/api/workspace", {
    cache: "no-store",
    headers: { "X-Noopolis-Token": token },
  });
  if (response.status === 404 || !response.headers.get("content-type")?.includes("json")) return null;
  if (!response.ok) {
    const problem = (await response.json()) as { error?: string };
    throw new Error(problem.error || "Could not open this folder.");
  }
  const data = (await response.json()) as WorkspaceFolder;
  if (data.society) validateSociety(data.society);
  return data;
}
export async function folderWrite(folder: Pick<WorkspaceFolder, "revision">, society: Society): Promise<WorkspaceFolder> {
  const token = localSessionToken();
  if (!token) throw new Error("Local launcher session token is unavailable.");
  const response = await fetch("/api/workspace", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Noopolis-Token": token },
    body: JSON.stringify({ revision: folder.revision, society }),
  });
  const data = (await response.json()) as WorkspaceFolder & { error?: string; message?: string };
  if (!response.ok) throw new Error(data.error || data.message || "Could not save this folder.");
  return data;
}

export function draftKey(folder: Pick<FolderLink, "key">): string {
  return STORAGE + ".folder." + folder.key;
}

export function readFolderDraft(folder: Pick<FolderLink, "key">): FolderDraft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey(folder)) ?? "null") as FolderDraft | null;
    if (draft) validateSociety(draft.society);
    return draft;
  } catch {
    return null;
  }
}

export function folderDismissed(folder: WorkspaceFolder | null | undefined, data: Pick<Workspace, "dismissedFolders">): boolean {
  return !!folder?.society && data.dismissedFolders?.[folder.key] === folder.society.id;
}

export function restoreFolder(folder: WorkspaceFolder, data: Workspace, toast: (message: string) => void): { s: Society | null; dirty: boolean } {
  if (folderDismissed(folder, data)) return { s: null, dirty: false };
  let s = folder.society ?? null;
  const draft = readFolderDraft(folder);
  if (draft && draft.revision === folder.revision) {
    if (s) {
      const nativeNodes: GraphNode[] = [s, ...s.teams, ...s.people];
      const draftNodes: GraphNode[] = [draft.society, ...draft.society.teams, ...draft.society.people];
      const byId = new Map<string, Record<string, unknown>>(nativeNodes.map((n) => [n.id, n]));
      for (const n of draftNodes) {
        const node: Record<string, unknown> = n, native = byId.get(n.id);
        for (const key of ["networks", "surfaces", "worldFiles", "follows"])
          if (node[key] === undefined && native?.[key] !== undefined) node[key] = native[key];
      }
    }
    s = draft.society;
  } else if (draft) {
    const recovered = { ...draft.society, id: uid("recovered"), name: draft.society.name + " (recovered)" };
    data.societies.push(recovered);
    toast("A local draft was recovered as a separate society.");
    localStorage.removeItem(draftKey(folder));
  }
  if (!s) return { s: null, dirty: false };
  const kept = s;
  const local = data.societies.findIndex((x) => x.id === kept.id);
  if (local < 0) data.societies.push(s);
  else data.societies[local] = s;
  return { s, dirty: !!draft && draft.revision === folder.revision };
}

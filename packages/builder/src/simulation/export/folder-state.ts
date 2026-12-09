// The open folder: reading and writing it through the local launcher, its unsaved draft and restoring it into the
// workspace. It stays apart from the export code so the Projects page can restore a folder without the engines.
import {
  DATA_FILE_MAX_CODE_UNITS, DATA_TOTAL_MAX_CODE_UNITS, sidecarDigests, stripWorldSidecars, validateSociety, STORAGE, uid,
} from "@noopolis/model";
import type { FolderLink, GraphNode, RoomSummary, Society, Workspace } from "@noopolis/model";
import { localSessionToken } from "./live-run-client.ts";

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
  // External world sidecars on the server, keyed by project-relative path -> sha256.
  sidecars?: Record<string, string> | undefined;
  [key: string]: unknown;
}
// A local copy of an unsaved folder design.
export interface FolderDraft { revision?: unknown; society: Society }
async function hydrateFolderSidecars(
  data: WorkspaceFolder,
  token: string,
  localSidecars?: Readonly<Record<string, string>>,
  localDigests?: Readonly<Record<string, string>>,
): Promise<void> {
  if (!data.society || !data.sidecars) return;
  const entries = Object.entries(data.sidecars);
  if (entries.length === 0) return;
  const worldFiles = (data.society.worldFiles ??= {});
  let totalCodeUnits = 0;
  for (const [rel, expectedSha] of entries) {
    let text: string;
    if (localSidecars && localDigests?.[rel] === expectedSha && typeof localSidecars[rel] === "string") {
      text = localSidecars[rel];
    } else {
      const res = await fetch(`/api/workspace/sidecar?path=${encodeURIComponent(rel)}`, {
        cache: "no-store",
        headers: { "X-Noopolis-Token": token },
      });
      if (!res.ok) {
        const problem = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(problem.error || `Could not load world sidecar ${rel}.`);
      }
      text = await res.text();
      if (sidecarDigests({ [rel]: text })[rel] !== expectedSha) {
        throw new Error(`World sidecar ${rel} digest mismatch.`);
      }
    }
    if (text.length > DATA_FILE_MAX_CODE_UNITS) throw new Error(`World sidecar ${rel} exceeds the 16 MiB limit.`);
    totalCodeUnits += text.length;
    if (totalCodeUnits > DATA_TOTAL_MAX_CODE_UNITS) throw new Error("World sidecars exceed the 64 MiB combined limit.");
    worldFiles[rel] = text;
  }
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
  await hydrateFolderSidecars(data, token);
  if (data.society) validateSociety(data.society);
  return data;
}
export async function folderWrite(folder: Pick<WorkspaceFolder, "revision" | "sidecars">, society: Society): Promise<WorkspaceFolder> {
  const token = localSessionToken();
  if (!token) throw new Error("Local launcher session token is unavailable.");
  const { design, sidecars } = stripWorldSidecars(society);
  const digests = sidecarDigests(sidecars);
  let totalCodeUnits = 0;
  for (const [rel, content] of Object.entries(sidecars)) {
    if (content.length > DATA_FILE_MAX_CODE_UNITS) throw new Error(`World sidecar ${rel} exceeds the 16 MiB limit.`);
    totalCodeUnits += content.length;
    if (totalCodeUnits > DATA_TOTAL_MAX_CODE_UNITS) throw new Error("World sidecars exceed the 64 MiB combined limit.");
    if (folder.sidecars?.[rel] === digests[rel]) continue;
    const upload = await fetch(`/api/workspace/sidecar?path=${encodeURIComponent(rel)}`, {
      method: "PUT",
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-Noopolis-Token": token },
      body: content,
    });
    if (!upload.ok) {
      const problem = (await upload.json().catch(() => ({}))) as { error?: string };
      throw new Error(problem.error || `Could not upload world sidecar ${rel}.`);
    }
  }
  const payload = Object.keys(digests).length > 0
    ? { revision: folder.revision, society: design, sidecars: digests }
    : { revision: folder.revision, society: design };
  const response = await fetch("/api/workspace", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Noopolis-Token": token },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as WorkspaceFolder & { error?: string; message?: string };
  if (!response.ok) throw new Error(data.error || data.message || "Could not save this folder.");
  await hydrateFolderSidecars(data, token, sidecars, digests);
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

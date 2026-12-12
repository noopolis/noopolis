import path from "node:path";
import { promises as fs } from "node:fs";
import { randomUUID } from "node:crypto";
import {
  compileProject,
  DATA_FILE_MAX_CODE_UNITS,
  DATA_TOTAL_MAX_CODE_UNITS,
  isAllowedWorldSidecarKey,
  referencedWorldProjectPaths,
  readSociety,
  stripWorldSidecars,
  validateSociety,
  type ProjectFiles,
  type RoomSummary,
  type Society,
} from "@noopolis/model";
import {
  originalRooms,
  readSource,
  BoundaryError,
  cleanRelative,
  ensureDirContained,
  hydrateWorldSidecars,
  inspectContained,
  readContained,
  sha256,
  withFolderLock,
} from "@noopolis/model/folder";
// The street skins' geometry adds the preview session to every compiled project.
import { liveSessionFiles } from "@noopolis/builder/live";

const pointer = ".noopolis/current.json";
const versions = ".noopolis/revisions";
const format = "noopolis.folder.v1";
const revisionPattern = /^[a-f0-9]{64}$/;
const MAX_DESIGN_BYTES = 5_000_000;
const outputPath = (revision: string): string => versions + "/" + revision;
const workspaceKey = (root: string): string => sha256(root).slice(0, 24);

function revisionHash(design: string | Buffer, externalHashes: Record<string, string>): string {
  const entries = Object.entries(externalHashes).sort(([a], [b]) => a.localeCompare(b));
  return entries.length === 0 ? sha256(design) : sha256(sha256(design) + "/" + JSON.stringify(entries));
}

/** What the folder API reports about the open folder. */
export interface WorkspaceView {
  name: string;
  key: string;
  revision?: string;
  society?: Society | undefined;
  source?: string;
  target: string;
  draft: boolean;
  message?: string;
  sourceChanged?: boolean;
  unmapped?: unknown[];
  outlets?: RoomSummary[] | undefined;
}
export interface SaveRequest { revision?: unknown; society?: unknown; sidecars?: unknown }
export interface StagedSidecar { sha256: string; content: string }
export interface SaveWorkspaceOptions { stagedSidecars?: ReadonlyMap<string, StagedSidecar> | undefined }

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function parseSidecarRefs(raw: unknown): Record<string, string> | undefined {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new BoundaryError("Sidecar manifest must be an object.", 400);
  }
  const refs: Record<string, string> = {};
  for (const [key, digest] of Object.entries(raw as Record<string, unknown>)) {
    const clean = cleanRelative(key);
    if (!isAllowedWorldSidecarKey(clean) || typeof digest !== "string" || !revisionPattern.test(digest)) {
      throw new BoundaryError(`Invalid world sidecar entry: ${key}`, 400);
    }
    refs[clean] = digest;
  }
  return refs;
}

export async function loadWorkspace(root: string): Promise<{ view: WorkspaceView }> {
  const buf = await readContained(root, pointer);
  if (!buf) {
    const { society, ...opened } = await readSource(root, liveSessionFiles);
    return {
      view: {
        ...opened,
        society: society ?? undefined,
        key: workspaceKey(root),
        name: society?.name || path.basename(root),
        target: versions,
        draft: false,
      },
    };
  }
  let marker: { format?: unknown; revision?: unknown; draft?: unknown } | null;
  try {
    marker = JSON.parse(buf.toString("utf8")) as typeof marker;
  } catch {
    throw new BoundaryError("Could not read the current Noopolis revision.", 422);
  }
  const revision = marker?.revision;
  if (marker?.format !== format || typeof revision !== "string" || !revisionPattern.test(revision))
    throw new BoundaryError("This folder has an unrecognised Noopolis revision.", 422);
  const target = outputPath(revision);
  const design = await readContained(root, target + "/society.json", MAX_DESIGN_BYTES);
  if (!design) throw new BoundaryError("The selected design revision is incomplete.", 409);
  const society = readSociety(JSON.parse(design.toString("utf8")));
  const externalHashes = society.worldFiles
    ? await hydrateWorldSidecars(root, target, society.worldFiles, { required: true })
    : {};
  if (revisionHash(design, externalHashes) !== revision)
    throw new BoundaryError("The selected design revision is incomplete.", 409);
  const companion = await originalRooms(root, society);
  if (companion) {
    const targets = new Map(society.people.map((p) => [p.id, p]));
    for (const source of companion.society.people) {
      const person = targets.get(source.name) ?? targets.get(source.id);
      if (!person) continue;
      if (source.runtime !== undefined) person.runtime = source.runtime;
      if (source.execution !== undefined) person.execution = source.execution;
    }
  }
  return {
    view: {
      name: society.name,
      key: workspaceKey(root),
      revision: companion ? sha256(revision + "/" + companion.revision) : revision,
      society,
      target,
      source: "design",
      outlets: companion?.rooms,
      draft: marker.draft === true,
    },
  };
}

export async function loadWorkspaceSidecar(root: string, rel: string): Promise<{ text: string; sha256: string }> {
  const clean = cleanRelative(rel);
  if (!isAllowedWorldSidecarKey(clean)) {
    throw new BoundaryError(`Unsupported world sidecar path: ${rel}`, 400);
  }
  const { view } = await loadWorkspace(root);
  const worldFiles = view.society?.worldFiles;
  if (!worldFiles || !referencedWorldProjectPaths(worldFiles).has(clean) || typeof worldFiles[clean] !== "string") {
    throw new BoundaryError(`World sidecar not found: ${clean}`, 404);
  }
  const text = worldFiles[clean];
  return { text, sha256: sha256(text) };
}

async function writeRevision(
  root: string,
  revision: string,
  design: string,
  files: ProjectFiles,
  sidecars: Record<string, string>,
): Promise<void> {
  const revisionsDir = await ensureDirContained(root, versions);
  const target = outputPath(revision);
  const existing = await inspectContained(root, target);
  if (existing.exists) {
    const prior = await readContained(root, target + "/society.json", MAX_DESIGN_BYTES);
    if (!prior) throw new BoundaryError("The saved revision does not match this design.", 409);
    const priorSociety = readSociety(JSON.parse(prior.toString("utf8")));
    const priorHashes = priorSociety.worldFiles
      ? await hydrateWorldSidecars(root, target, priorSociety.worldFiles, { required: true })
      : {};
    if (revisionHash(prior, priorHashes) !== revision)
      throw new BoundaryError("The saved revision does not match this design.", 409);
    return;
  }
  const scratch = await fs.mkdtemp(path.join(revisionsDir, ".saving-"));
  try {
    const written = new Set<string>();
    const write = async (relative: string, content: string | Uint8Array) => {
      const rel = cleanRelative(relative);
      if (written.has(rel)) return;
      written.add(rel);
      const dir = path.dirname(rel);
      if (dir !== ".") await ensureDirContained(scratch, dir);
      await fs.writeFile(path.join(scratch, rel), content, { flag: "wx", mode: 0o600 });
    };
    for (const [rel, content] of Object.entries(files)) await write(rel, content);
    for (const [rel, content] of Object.entries(sidecars)) await write(rel, content);
    await write("society.json", design);
    await fs.rename(scratch, path.join(root, target));
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
}

export async function saveWorkspace(
  root: string,
  { revision, society, sidecars: rawSidecars }: SaveRequest,
  options: SaveWorkspaceOptions = {},
): Promise<WorkspaceView> {
  if (typeof revision !== "string") throw new BoundaryError("The current folder revision is required.", 400);
  const sidecarRefs = parseSidecarRefs(rawSidecars);
  let valid: Society;
  try {
    valid = readSociety(society);
  } catch (error) {
    throw new BoundaryError(message(error), 422);
  }
  return withFolderLock(root, async (): Promise<WorkspaceView> => {
    const { view: current } = await loadWorkspace(root);
    if (current.revision !== revision)
      throw new BoundaryError("The folder changed. Reopen it before saving another revision.", 409);
    const { design: strippedDesign, sidecars: inlineSidecars } = stripWorldSidecars(valid);
    const referenced = valid.worldFiles ? referencedWorldProjectPaths(valid.worldFiles) : new Set<string>();
    if (sidecarRefs) {
      for (const rel of Object.keys(sidecarRefs)) {
        if (!referenced.has(rel)) throw new BoundaryError(`Unsupported world sidecar path: ${rel}`, 422);
      }
    }
    const resolvedSidecars: Record<string, string> = {};
    const sidecarHashes: Record<string, string> = {};
    let totalCodeUnits = 0;
    for (const rel of referenced) {
      const expected = sidecarRefs?.[rel];
      let content: string | undefined;
      let digest: string | undefined;
      if (Object.hasOwn(inlineSidecars, rel)) {
        content = inlineSidecars[rel];
        digest = content !== undefined ? sha256(content) : undefined;
        if (expected && digest !== expected) {
          throw new BoundaryError(`World sidecar digest mismatch: ${rel}`, 409);
        }
      } else {
        const staged = options.stagedSidecars?.get(rel);
        if (staged && (!expected || staged.sha256 === expected)) {
          content = staged.content;
          digest = staged.sha256;
        } else {
          const existing = current.society?.worldFiles?.[rel];
          const existingDigest = typeof existing === "string" ? sha256(existing) : undefined;
          if (typeof existing === "string" && (!expected || existingDigest === expected)) {
            content = existing;
            digest = existingDigest;
          } else if (expected) {
            throw new BoundaryError(`Missing or mismatched world sidecar: ${rel}`, 409);
          }
        }
      }
      if (content === undefined || digest === undefined) continue;
      if (content.length > DATA_FILE_MAX_CODE_UNITS) {
        throw new BoundaryError(`File too large: ${rel}`, 413);
      }
      totalCodeUnits += content.length;
      if (totalCodeUnits > DATA_TOTAL_MAX_CODE_UNITS) {
        throw new BoundaryError("World sidecar files exceed the 64 MiB combined limit.", 413);
      }
      resolvedSidecars[rel] = content;
      sidecarHashes[rel] = digest;
    }
    const fullSociety: Society = Object.keys(resolvedSidecars).length > 0
      ? { ...strippedDesign, worldFiles: { ...strippedDesign.worldFiles, ...resolvedSidecars } }
      : valid;
    let files: ProjectFiles = {},
      draft = false,
      reason = "";
    try {
      files = compileProject(fullSociety, liveSessionFiles);
    } catch (error) {
      draft = true;
      reason = message(error);
    }
    const design = JSON.stringify(strippedDesign, null, 2) + "\n";
    if (Buffer.byteLength(design, "utf8") > MAX_DESIGN_BYTES) {
      throw new BoundaryError("Design document exceeds the 5 MB limit.", 413);
    }
    const next = revisionHash(design, sidecarHashes);
    await writeRevision(root, next, design, files, resolvedSidecars);
    const tmp = path.join(root, ".noopolis", ".current-" + randomUUID());
    try {
      await fs.writeFile(tmp, JSON.stringify({ format, revision: next, draft }) + "\n", { flag: "wx", mode: 0o600 });
      await inspectContained(root, pointer);
      await fs.rename(tmp, path.join(root, pointer));
    } finally {
      await fs.rm(tmp, { force: true });
    }
    const { view } = await loadWorkspace(root);
    view.message = draft ? "Design draft saved. " + reason : "Saved a Spawnfile revision in the open folder.";
    return view;
  });
}

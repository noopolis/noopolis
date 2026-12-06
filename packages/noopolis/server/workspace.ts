import path from "node:path";
import { promises as fs } from "node:fs";
import { randomUUID } from "node:crypto";
import { compileProject, validateSociety, type ProjectFiles, type RoomSummary, type Society } from "@noopolis/model";
import { originalRooms, readSource, BoundaryError, cleanRelative, ensureDirContained, inspectContained, readContained, sha256, withFolderLock } from "@noopolis/model/folder";
// The street skins' geometry adds the preview session to every compiled project.
import { liveSessionFiles } from "@noopolis/builder/live";

const pointer = ".noopolis/current.json";
const versions = ".noopolis/revisions";
const format = "noopolis.folder.v1";
const revisionPattern = /^[a-f0-9]{64}$/;
const outputPath = (revision: string): string => versions + "/" + revision;
const workspaceKey = (root: string): string => sha256(root).slice(0, 24);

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
export interface SaveRequest { revision?: unknown; society?: unknown }

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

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
  const design = await readContained(root, target + "/society.json", 5_000_000);
  if (!design || sha256(design) !== revision)
    throw new BoundaryError("The selected design revision is incomplete.", 409);
  const society = validateSociety(JSON.parse(design.toString("utf8")));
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

async function writeRevision(root: string, revision: string, design: string, files: ProjectFiles): Promise<void> {
  const revisionsDir = await ensureDirContained(root, versions);
  const target = outputPath(revision);
  const existing = await inspectContained(root, target);
  if (existing.exists) {
    const prior = await readContained(root, target + "/society.json", 5_000_000);
    if (!prior || sha256(prior) !== revision)
      throw new BoundaryError("The saved revision does not match this design.", 409);
    return;
  }
  const scratch = await fs.mkdtemp(path.join(revisionsDir, ".saving-"));
  try {
    const write = async (relative: string, content: string | Uint8Array) => {
      const rel = cleanRelative(relative);
      const dir = path.dirname(rel);
      if (dir !== ".") await ensureDirContained(scratch, dir);
      await fs.writeFile(path.join(scratch, rel), content, { flag: "wx", mode: 0o600 });
    };
    for (const [rel, content] of Object.entries(files)) await write(rel, content);
    await write("society.json", design);
    await fs.rename(scratch, path.join(root, target));
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
}

export async function saveWorkspace(root: string, { revision, society }: SaveRequest): Promise<WorkspaceView> {
  if (typeof revision !== "string") throw new BoundaryError("The current folder revision is required.", 400);
  let valid: Society;
  try {
    valid = validateSociety(society);
  } catch (error) {
    throw new BoundaryError(message(error), 422);
  }
  return withFolderLock(root, async (): Promise<WorkspaceView> => {
    const { view: current } = await loadWorkspace(root);
    if (current.revision !== revision)
      throw new BoundaryError("The folder changed. Reopen it before saving another revision.", 409);
    let files: ProjectFiles = {},
      draft = false,
      reason = "";
    try {
      files = compileProject(valid, liveSessionFiles);
    } catch (error) {
      draft = true;
      reason = message(error);
    }
    const design = JSON.stringify(society, null, 2) + "\n",
      next = sha256(design);
    await writeRevision(root, next, design, files);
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

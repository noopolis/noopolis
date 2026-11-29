import path from "node:path";
import { promises as fs } from "node:fs";
import { randomUUID } from "node:crypto";
import { validateSociety } from "@noopolis/builder/model.js";
import { projectFiles } from "@noopolis/builder/spawnfile.js";
import { originalRooms, readSource } from "./import.js";
import {
  BoundaryError,
  cleanRelative,
  ensureDirContained,
  inspectContained,
  readContained,
  sha256,
  withFolderLock,
} from "./fsafe.js";

const pointer = ".noopolis/current.json";
const versions = ".noopolis/revisions";
const format = "noopolis.folder.v1";
const revisionPattern = /^[a-f0-9]{64}$/;
const outputPath = (revision) => versions + "/" + revision;
const workspaceKey = (root) => sha256(root).slice(0, 24);

export async function loadWorkspace(root) {
  const buf = await readContained(root, pointer);
  if (!buf) {
    const opened = await readSource(root);
    return {
      view: {
        ...opened,
        key: workspaceKey(root),
        name: opened.society?.name || path.basename(root),
        target: versions,
        draft: false,
      },
    };
  }
  let marker;
  try {
    marker = JSON.parse(buf);
  } catch {
    throw new BoundaryError("Could not read the current Noopolis revision.", 422);
  }
  if (marker?.format !== format || !revisionPattern.test(marker.revision))
    throw new BoundaryError("This folder has an unrecognised Noopolis revision.", 422);
  const target = outputPath(marker.revision);
  const design = await readContained(root, target + "/society.json", 5_000_000);
  if (!design || sha256(design) !== marker.revision)
    throw new BoundaryError("The selected design revision is incomplete.", 409);
  const society = validateSociety(JSON.parse(design));
  return {
    view: {
      name: society.name,
      key: workspaceKey(root),
      revision: marker.revision,
      society,
      target,
      source: "design",
      outlets: (await originalRooms(root, society))?.rooms,
      draft: marker.draft === true,
    },
  };
}

async function writeRevision(root, revision, design, files) {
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
    const write = async (relative, content) => {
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

export async function saveWorkspace(root, { revision, society }) {
  if (typeof revision !== "string") throw new BoundaryError("The current folder revision is required.", 400);
  try {
    validateSociety(society);
  } catch (error) {
    throw new BoundaryError(error.message, 422);
  }
  return withFolderLock(root, async () => {
    const { view: current } = await loadWorkspace(root);
    if (current.revision !== revision)
      throw new BoundaryError("The folder changed. Reopen it before saving another revision.", 409);
    let files = {},
      draft = false,
      reason = "";
    try {
      files = projectFiles(society);
    } catch (error) {
      draft = true;
      reason = error.message;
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

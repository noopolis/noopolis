// `noopolis compile <folder> --out <dir>`: the same files, at the same paths and with the same bytes, as the editor's
// Export ZIP of the folder's current revision. Both call designFiles from @noopolis/builder/export.
import { promises as fs } from "node:fs";
import path from "node:path";
import type { ProjectFiles, Society } from "@noopolis/model";
import { BoundaryError } from "@noopolis/model/folder";
import { loadWorkspace } from "./workspace.ts";

/** Everything the editor's Export writes for a society. The checks and engines load first, as in the editor. */
export async function exportFiles(society: Society): Promise<ProjectFiles> {
  const { designFiles, loadExportTools } = await import("@noopolis/builder/export");
  await loadExportTools(society);
  return designFiles(society);
}

/** The society a folder opens at, refusing a draft revision or a folder with no design. */
export async function currentSociety(root: string): Promise<{ society: Society; revision: string | undefined }> {
  const { view } = await loadWorkspace(root);
  if (!view.society) throw new BoundaryError(`No Noopolis design in ${root}. Write noopolis.json first.`);
  if (view.draft) throw new BoundaryError("The folder's current revision is a draft that does not compile: " + (view.message ?? ""));
  return { society: view.society, revision: view.revision };
}

async function emptyDir(dir: string): Promise<void> {
  const entries = await fs.readdir(dir).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (entries?.length) throw new BoundaryError(`Output folder is not empty: ${dir}`);
  await fs.mkdir(dir, { recursive: true });
}

/** Compiles a folder's current revision into an empty folder outside it. Resolves the paths written. */
export async function compileFolder(root: string, out: string): Promise<{ files: string[]; revision: string | undefined }> {
  const target = path.resolve(out);
  const inside = path.relative(root, target);
  if (inside === "" || (!inside.startsWith("..") && !path.isAbsolute(inside)))
    throw new BoundaryError("Compile into a folder outside the project, so old output never changes the next load.");
  const { society, revision } = await currentSociety(root);
  const files = await exportFiles(society);
  const names = Object.keys(files).sort();
  if (!names.includes("noopolis.json") || !names.some((name) => name.startsWith("checks/")))
    throw new BoundaryError("The export is incomplete: it lacks the design or its checks.");
  await emptyDir(target);
  for (const rel of names) {
    // Export paths are relative and may be hidden (.gitignore), never absolute or above the output folder.
    const file = path.resolve(target, rel), content = files[rel];
    if (path.isAbsolute(rel) || !file.startsWith(target + path.sep)) throw new BoundaryError(`Unsafe export path: ${rel}`);
    if (content === undefined) continue;
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content, { flag: "wx" });
  }
  return { files: names, revision };
}

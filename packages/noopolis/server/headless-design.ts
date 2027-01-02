import { stat } from "node:fs/promises";
import path from "node:path";
import { openDesign } from "@noopolis/builder/export";
import { registryDocument } from "@noopolis/builder/presets";
import { validateSociety, voiceSheets, type Society } from "@noopolis/model";
import { hydrateWorldSidecars, readContained } from "@noopolis/model/folder";
import { LIVES_FILE, withSavedLives } from "./saved-lives.ts";
import { VOICES_FILE, voicesIn } from "./saved-voices.ts";

/** The design that a target names: a folder with its saved lives and voices, or a ready world of the registry. */
export async function readProject(target: string): Promise<{ project: Society; root: string; voices?: readonly unknown[] }> {
  const root = path.resolve(target);
  const local = await stat(root).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (!local && /^[a-z-]+\/[\w.-]+$/u.test(target)) return { project: validateSociety(registryDocument(target)), root: process.cwd() };
  const bytes = await readContained(root, "noopolis.json", 20 * 1024 * 1024);
  if (!bytes) throw Error("Missing noopolis.json in " + root);
  const project = await openDesign(new File([bytes.toString("utf8")], "noopolis.json"));
  if (project.worldFiles) await hydrateWorldSidecars(root, "noopolis.json", project.worldFiles, { required: true });
  const [lives, voices] = await Promise.all([LIVES_FILE, VOICES_FILE].map(file => readContained(root, file, 20 * 1024 * 1024)));
  const sheets = voices ? voicesIn(voices.toString("utf8")) : voiceSheets(project);
  return { project: withSavedLives(project, lives?.toString("utf8")), root, ...(sheets.length && { voices: sheets }) };
}

// Opening a debug pointer: the project (made again from its preset when this browser lacks it), the world, the tick,
// then the camera, cutaway and floor, and last the selection. Each step waits on what the page shows.
import { reidProject, type Society } from "@noopolis/model";
import { projectFromTemplate, projectTemplates } from "../../simulation/catalog/index.ts";
import type { WorldDebug, WorldProbe } from "../../worlds/contract/index.ts";
import { readDock, seekTick, until, worldPane, worldSpace, type DebugHost } from "./debug-host.ts";
import { designHash, type DebugPointer } from "./pointer.ts";

export interface RestoreReport {
  // What did not come back as it was; empty when everything did.
  problems: string[];
  selection: WorldProbe | null;
}

const WORLD_MS = 180_000, TICK_MS = 120_000, SETTLE_MS = 20_000;
// The dock marks a paused picture's blend to four places, 1 when it shows the tick itself.
const blendIs = (shown: number | undefined, wanted: number | undefined): boolean => Math.abs((shown ?? 1) - (wanted ?? 1)) < 1e-4;

// The preset a project was made from: same root group, teams and people.
export function presetOf(host: DebugHost, project: Society): string | undefined {
  return projectTemplates(host.library()).find((t) => {
    const preset = t.societyPreset;
    return preset ? preset.rootGroupId === project.rootGroupId && preset.teams.length === project.teams.length && preset.people.length === project.people.length
      : t.root === project.rootGroupId && t.teams.length === project.teams.length && t.people.length === project.people.length;
  })?.id;
}

function openProject(host: DebugHost, pointer: DebugPointer): string | undefined {
  if (host.project()?.id === pointer.project) return;
  if (host.library().societies.some((p) => p.id === pointer.project)) { host.openSaved(pointer.project); return; }
  const template = pointer.template && projectTemplates(host.library()).find((t) => t.id === pointer.template);
  if (!template) return "Project " + pointer.project + " is not in this browser and names no preset to make it from.";
  host.openNew(reidProject(projectFromTemplate(template, pointer.name ?? template.name), pointer.project));
  host.ui.cityTourOffer = false;
}

// The camera key stays the same for a few frames running: the view has stopped moving.
async function settled(signal: AbortSignal): Promise<boolean> {
  let last = "", same = 0;
  return until(() => {
    const pane = worldPane(), key = (pane?.dataset["camera"] ?? "") + "|" + (pane?.dataset["cutDepth"] ?? "");
    same = key === last ? same + 1 : 0;
    last = key;
    return same >= 8;
  }, SETTLE_MS, signal);
}

export async function restorePointer(host: DebugHost, pointer: DebugPointer, signal: AbortSignal): Promise<RestoreReport> {
  const problems: string[] = [];
  const missing = openProject(host, pointer);
  if (missing) return { problems: [missing], selection: null };
  const found: { world?: WorldDebug | null } = {};
  const mounted = await until(() => worldPane()?.dataset["worldLayer"] === "meshes" && !!(found.world = host.world())?.camera(), WORLD_MS, signal);
  const view = found.world, project = host.project();
  if (!mounted || !view) return { problems: ["The world did not open."], selection: null };
  if (pointer.design && project && designHash(project) !== pointer.design) problems.push("This copy of the design differs from the one the pointer was taken on.");
  if (pointer.tick !== undefined && document.querySelector(".live-dock")) {
    const tick = pointer.tick;
    const ready = await until(() => { const dock = readDock(); return dock.tick !== undefined && !dock.busy; }, TICK_MS, signal);
    if (ready) seekTick(tick, pointer.blend);
    if (!ready || !await until(() => { const dock = readDock(); return dock.tick === tick && !dock.busy && !dock.running && blendIs(dock.blend, pointer.blend); }, TICK_MS, signal))
      problems.push("The session did not reach tick " + tick + (pointer.blend ? " at blend " + pointer.blend : "") + ".");
  }
  if (pointer.pose) {
    view.restore(pointer.pose);
    await settled(signal);
    const open = pointer.pose.cutaway;
    if (open && !await until(() => worldPane()?.dataset["cutaway"] === open, SETTLE_MS, signal)) problems.push("Cutaway " + open + " did not open.");
    await settled(signal);
  }
  const space = worldSpace(), canvas = pointer.canvas;
  if (canvas && space && (Math.abs(space.clientWidth - canvas[0]) > 1 || Math.abs(space.clientHeight - canvas[1]) > 1))
    problems.push(`The world is ${space.clientWidth}x${space.clientHeight} here, ${canvas[0]}x${canvas[1]} in the pointer: open it at the same size.`);
  const chosen = pointer.selection;
  let selection: WorldProbe | null = null;
  if (chosen) {
    // A legacy link needs a fresh surface reading. Camera motion can stop before its tiles finish drawing.
    await until(() => (worldPane()?.dataset["mapTilesPending"] ?? "0") === "0", SETTLE_MS, signal);
    const at = chosen.point && view.probe({ x: chosen.point[0], y: chosen.point[1] });
    selection = at && at.id === chosen.id ? at : view.find(chosen.id);
    if (chosen.surface && chosen.at) {
      if (selection) selection = { ...selection, at: chosen.at };
      else if (chosen.kind === "ground") selection = { kind: chosen.kind, id: chosen.id, at: chosen.at };
    }
    if (!selection) problems.push("The selected " + chosen.kind + " " + chosen.id + " is not in the world.");
  }
  return { problems, selection };
}

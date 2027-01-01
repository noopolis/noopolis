import type { Society } from "@noopolis/model";
import type { LiveFrame, SessionInput } from "../../simulation/live/index.ts";

// What the harness page exposes: the mounted world and a reader of what it drew.
export interface Graph { draw(): void; resize(): void; setLiveFrame(frame: object | null): void; focus(id: string): void; dispose(): void }
export interface Mounted {
  skin: string | undefined;
  people: { id: string; teamIds: string[] }[];
  groups: { id: string; parentId: string | null; type: string | undefined }[];
}
export interface Reading {
  layer: boolean; share: number; order: string[]; live: string | null; tick: string | null; agents: number; status: string | null;
  seats: (string | undefined)[]; dimmed: (string | undefined)[]; cutaway: string;
}
export interface Engine { createSession(input: SessionInput): { step(): { frame: LiveFrame } }; sessionInput: typeof import("../../simulation/live/index.ts").sessionInput }
declare global {
  interface Window {
    mountWorld(kind: string): Mounted;
    readWorld(): Reading;
    world: { graph: Graph; project: Society; ui: { yaw: number; cityAnchor: number[] } };
    mainCanvas?: Element | null;
  }
}

// Mounts the real world engines in headless Chrome and reads their own canvases.
// Set NOOPOLIS_LIVE_ARTIFACTS to a local folder to keep the rendered pages as PNG files.

// The page the live world browser test bundles: it mounts a world kind and reads what the engine drew.
export const harness = `
import "../../../styles/main.css";
import { renderWorldPane } from "../../workbench/world-pane/index.ts";
import {mountScene} from "../manifest.ts";
import { pinLook } from "../core/index.ts";
import { initialView } from "../../workbench/shared/index.ts";
import {drawIcons} from "@noopolis/ui";
import { gridSociety } from "../../simulation/cities/index.ts";
import {summitWorld} from "../../simulation/summit/summit-worlds.ts";

pinLook("current"); // the tests know the exact colours of this look
const trackingCity = () => {
  const design = gridSociety(3, { layout: "metropolis" });
  const driver = design.people[0], rider = design.people.find((p) => p.teamIds[0] === "home-2");
  for (const [p, mode] of [[driver, "Car"], [rider, "Bus"]]) {
    if (!p?.trips?.length) continue;
    for (const trip of p.trips) if (trip.id === "out" || trip.id === "back") { trip.mode = mode; if (trip.id === "out") trip.departure = "07:30"; }
  }
  return design;
};

const designs = {
  // No daylight package: the open home is lit the same before and during its frames, and its residents keep their
  // seats instead of following the hour through their rooms.
  city: () => {
    const design = gridSociety(3);
    design.liveSession = { ...design.liveSession, daylight: false };
    return design;
  },
  "small-city": () => gridSociety(1, { layout: "metropolis" }),
  "tracking-city": () => trackingCity(),
  "full-city": () => gridSociety(20, { layout: "metropolis" }),
  metropolis: () => {
    const design = gridSociety(2, { layout: "metropolis" });
    design.people[0].teamIds.push("home-2");
    return design;
  },
  rome: () => ({ ...gridSociety(2, { layout: "metropolis" }), sceneRenderer: "rome", worldLayout: "metropolis" }),
  building: () => ({ ...gridSociety(3), sceneRenderer: "building", worldLayout: "building" }),
  summit: () => summitWorld("G7"),
  hierarchy: () => ({ ...gridSociety(3), sceneRenderer: "hierarchy", worldLayout: "hierarchy" }),
};
window.mountWorld = (kind) => {
  const project = designs[kind](), ui = initialView(project);
  const panel = document.querySelector("[data-pane=world]");
  renderWorldPane(panel, project, ui.focus);
  drawIcons(panel);
  let graph;
  const inspect = (id) => { ui.selected = id; graph?.select?.(); graph?.draw(); };
  graph = mountScene(panel.querySelector("#orbit"), project, ui, inspect, { focusChanged() {}, visitScene() {} });
  window.world = { graph, project, ui };
  return {
    skin: panel.querySelector(".orbit-pane").dataset.skin,
    people: project.people.map((p) => ({ id: p.id, teamIds: p.teamIds })),
    groups: project.teams.map((t) => ({ id: t.id, parentId: t.parentId, type: t.groupType })),
  };
};
// Only travelling agents in schematic views need an additional sprite canvas.
window.readWorld = () => {
  const pane = document.querySelector(".orbit-pane"), layer = pane.querySelector(".live-world-layer");
  let painted = 0, total = 0;
  if (layer) {
    const data = layer.getContext("2d").getImageData(0, 0, layer.width, layer.height).data;
    total = data.length / 4;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 8) painted++;
  }
  return {
    layer: !!layer, share: total ? painted / total : 0,
    order: [...pane.querySelector(".orbit-space").children].map((el) => el.id || el.classList[0]),
    live: pane.dataset.live || null, tick: pane.dataset.liveTick || null, agents: Number(pane.dataset.liveAgents || 0),
    status: pane.querySelector(".live-world-status")?.textContent || null,
    seats: [...pane.querySelectorAll(".city-resident:not([hidden])")].map((el) => el.dataset.orbitId),
    dimmed: [...pane.querySelectorAll(".orbit-hit.live-away")].map((el) => el.dataset.orbitId),
    cutaway: pane.dataset.cutaway || "",
  };
};
`;

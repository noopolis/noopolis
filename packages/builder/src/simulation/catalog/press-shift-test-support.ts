// Press shift, the first newsroom: two agents in Amsterdam trade messages, cross Nes and print the morning edition, with
// rain at the desk at tick 9. It left the registry so the one newsroom players open is Clank & Slop in Berlin; its short,
// fixed day stays here as the design the live-session tests run on.
import { readFileSync } from "node:fs";
import { societySchema, type Society } from "@noopolis/model";
import { worldPreset } from "./presets.ts";
import { projectFromTemplate } from "./projects.ts";

const design: unknown = JSON.parse(readFileSync(new URL("./press-shift.design.json", import.meta.url), "utf8"));
const society = societySchema.parse(typeof design === "object" && design && "society" in design ? design.society : undefined);

/** A fresh copy of Press shift's world as its design file holds it, before routines (as `registryWorld` gives a world). */
export const pressShiftWorld = (): Society => structuredClone(society);

/** Press shift as the Library made it: in Amsterdam, with its daily routines (as `registryDocument` gives a project). */
export const pressShiftProject = (): Society => projectFromTemplate(worldPreset(
  { kind: "organization", slug: "press-shift", skin: "skin/amsterdam", layout: "layout/amsterdam" }, pressShiftWorld()));

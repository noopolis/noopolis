// Holds what draws the real Doral (doral-drawing.ts), loaded only when its world opens in the detailed look.
import type { DoralDrawing } from "./doral-drawing.ts";
import { realDoral } from "./doral-look.ts";

let drawing: DoralDrawing | undefined;

/** Undefined until it is loaded, and for every other city and look. */
export const doralDrawing = (city: string | undefined): DoralDrawing | undefined => realDoral(city) ? drawing : undefined;

export const loadDoralDrawing = (city: string | undefined): Promise<void> | undefined =>
  realDoral(city) ? import("./doral-drawing.ts").then(async ({ doralParts }) => { drawing = await doralParts(); }) : undefined;

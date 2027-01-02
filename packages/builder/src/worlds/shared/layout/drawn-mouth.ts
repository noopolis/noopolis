// Where the lips of each person's authored character were last drawn, from the head joint of the look's own skeleton, in
// that head's frame: characters differ in neck and chin, and a cup or a fork goes to the lips that are seen. Looks only.
import type { Triple } from "./body-skeleton.ts";

const mouths = new Map<string, Triple>();
export const noteDrawnMouth = (id: string, at: Triple | undefined): void => void (at ? mouths.set(id, at) : mouths.delete(id));
export const drawnMouth = (id: string): Triple | undefined => mouths.get(id);

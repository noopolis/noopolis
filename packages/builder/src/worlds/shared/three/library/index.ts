export { actOf, roomFigures, splitFigures, unitOfBodies } from "./split.ts";
export { libraryPeople, libraryWaiting, loadedPeople, requestLibrary, wearsLibrary } from "./gate.ts";
export type { Act, Figure, Library } from "./frame.ts";
export const loadResidentBody = async (...args: Parameters<typeof import("./near.ts").residentBody>) =>
  (await import("./near.ts")).residentBody(...args);

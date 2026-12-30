export { actOf, roomFigures, splitFigures, unitOfBodies } from "./split.ts";
export { guest, libraryPeople, libraryWaiting, loadedPeople, requestLibrary, wearsLibrary } from "./gate.ts";
export { headsFor, romanOf, romansIn, seatRomans, TINTS, type RomanLook } from "./romans.ts";
export { ACTS, type House, type HouseFrame } from "./house-frame.ts";
export type { Act, Figure, Library } from "./frame.ts";
export const loadResidentBody = async (...args: Parameters<typeof import("./near.ts").residentBody>) =>
  (await import("./near.ts")).residentBody(...args);

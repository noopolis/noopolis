export { actOf, outfitFor, roomFigures, somebodyNear, splitFigures, unitOfBodies, unstaged } from "./split.ts";
export { calmsCrowd, libraryPeople, libraryWaiting, loadedPeople, requestLibrary, tallEnough, wearsLibrary, wearsRomans, releaseLibrary, wantsLibrary } from "./gate.ts";
export { armsOf, headsFor, holdsRomans, puppetOf, romanOf, looksFor, romansIn, seatRomans, TINTS, type RomanLook } from "./romans.ts";
export { ACTS, type House, type HouseFrame } from "./house-frame.ts";
export { guest, onLibraryLoaded, ROMAN_SEAT, type Act, type Choice, type Figure, type Library } from "./frame.ts";
export type { NearResident } from "./near.ts";
export { aboutAxis, blendPose, POSE, setBone, turnOnto, unitVector, type Puppet } from "./puppet.ts";
export const loadResidentBody = async (...args: Parameters<typeof import("./near.ts").residentBody>) =>
  (await import("./near.ts")).residentBody(...args);

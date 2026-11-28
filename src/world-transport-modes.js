// Resident trip values retain their display spelling in the project and use
// native lower-case modes in Simfile. Unrecognized authored modes stay intact.
export const localTravelModes = {
  walk: "Walk", bicycle: "Bicycle", car: "Car", horse: "Horse", cart: "Cart", boat: "Boat",
};
const aliases = { walking: "walk", foot: "walk", bike: "bicycle", cycle: "bicycle", drive: "car",
  driving: "car", mount: "horse", rail: "train" };
export function travelModeId(value) {
  const name = String(value || "").trim().toLowerCase();
  return Object.hasOwn(aliases, name) ? aliases[name] : name;
}

export function readLocalTravelModes(project) {
  const modes = project.liveSession?.travelModes;
  if (modes === undefined) return;
  if (!Array.isArray(modes) || !modes.includes("walk") || new Set(modes).size !== modes.length ||
      modes.some(id => !Object.hasOwn(localTravelModes, id))) throw Error("Choose supported travel modes and keep walking available.");
  return modes;
}

export function permittedTripMode(mode, selection) {
  const id = travelModeId(mode);
  if (!selection || !Object.hasOwn(localTravelModes, id) || selection.includes(id)) return mode;
  const equivalent = { bicycle: "horse", car: "cart", horse: "bicycle", cart: "car" }[id];
  return selection.includes(equivalent) ? localTravelModes[equivalent] : "Walk";
}

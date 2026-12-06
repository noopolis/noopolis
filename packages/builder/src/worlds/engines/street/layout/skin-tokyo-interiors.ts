// What the Tokyo skin dresses its homes' interiors in, by typology (cities/tokyo/city.json):
// - machiya: warm hinoki planks, woven igusa tatami rooms, dark earthen doma hall, cedar beams.
// - nagaya: weathered timber floors, compact tatami washitsu, packed-earth doma entry.
// - manshon-compact: pale Japanese oak flooring, tiled sunken genkan, crisp white unit bath.
// - manshon-family: warm honey oak flooring, granite-tiled genkan hall, cool ofuro soaking bath.
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";

/** The finishes the Tokyo skin gives each of Tokyo's typologies (cities/tokyo/city.json), by its id. */
export const tokyoInteriorFinishes: Readonly<Record<string, InteriorFinish>> = {
  machiya: {
    floors: { living: "#b8ad74", bedroom: "#b3a86f", attic: "#9c8260", kitchen: "#9b9387", wc: "#d9dcd6", bath: "#c7d1cc", hall: "#5f5850" },
    planks: "#6c533c", hall: ["#69625a", "#554f48"], tiles: "#e7e5dc", beams: "#433930",
  },
  nagaya: {
    floors: { living: "#b4a76e", bedroom: "#ada069", attic: "#917a5c", kitchen: "#8f887d", wc: "#d4d6cf", bath: "#c5cec8", hall: "#676059" },
    planks: "#745c44", hall: ["#706961", "#5d5750"], tiles: "#e5e2d8", beams: "#4c4136",
  },
  "manshon-compact": {
    floors: { living: "#c9ae85", bedroom: "#cfb68f", kitchen: "#d6d4cc", wc: "#e3e7ea", bath: "#e4ecee", hall: "#c0c3c7" },
    planks: "#9e835e", hall: ["#cfd2d6", "#b8bcc1"], tiles: "#eef1f3", beams: "#6a6e73",
  },
  "manshon-family": {
    floors: { living: "#be9869", bedroom: "#b9ae78", kitchen: "#d4cfc4", wc: "#e1e6e5", bath: "#d5e2df", hall: "#b9b6ae" },
    planks: "#8d6d48", hall: ["#d6d3cb", "#9a9790"], tiles: "#ebf0ee", beams: "#5b554c",
  },
};

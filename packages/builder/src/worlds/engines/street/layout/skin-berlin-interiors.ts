// What the Berlin skin dresses its homes' interiors in, by housing typology (cities/berlin/city.json):
// - gruenderzeit-altbau: wide oiled pine floorboards (Dielen), stucco-bordered terracotta/cream hallway tiles,
//   white-glazed subway tiles in kitchen and bath, warm timber door frames, and the cream glazed Kachelofen that
//   heated each room until the coal stoves went.
// - plattenbau-wbs70: light PVC/linoleum flooring over precast concrete slabs, compact utilitarian tiles in the
//   internal wet cell (Sanitaerzelle), pale grey-beige hall, and the dark veneered Schrankwand of the living room.
// - postwar-infill: pale oak parquet (Kritische Rekonstruktion), limestone-toned entry hall, crisp light tiles.
import type { InteriorFinish } from "../../../shared/layout/index.ts";

/** The finishes the Berlin skin gives each of Berlin's typologies (cities/berlin/city.json), by its id. */
export const berlinInteriorFinishes: Readonly<Record<string, InteriorFinish>> = {
  "gruenderzeit-altbau": {
    floors: { living: "#c29868", bedroom: "#c9a374", attic: "#ae885c", kitchen: "#d2c8b6", wc: "#e3e2da", bath: "#d8dfd8", hall: "#b88f60" },
    planks: "#8b643e", hall: ["#ebe4d4", "#a94932"], tiles: "#f0ece2", beams: "#694d34", stove: "#e9e1cc",
  },
  "plattenbau-wbs70": {
    floors: { living: "#c5b99e", bedroom: "#cbbda2", kitchen: "#b8b6ad", wc: "#cdd2d4", bath: "#c4cfd4", hall: "#b6b1a4" },
    planks: "#9e937d", hall: ["#c8c3b8", "#9ea2a6"], tiles: "#dbe0e2", beams: "#7e7c76", wallUnit: "#5e3f2a",
  },
  "postwar-infill": {
    floors: { living: "#ccb086", bedroom: "#d1b78f", kitchen: "#cec8bc", wc: "#e0e2e0", bath: "#d6dedc", hall: "#c2a882" },
    planks: "#a18762", hall: ["#dcd6ca", "#b4aea2"], tiles: "#eceee9", beams: "#7a6852",
  },
  "zehlendorf-villa": {
    floors: { living: "#c49c6e", bedroom: "#cca67a", attic: "#b08a5f", kitchen: "#d6cebe", wc: "#e4e3dc", bath: "#dae2de", hall: "#ba9468" },
    planks: "#8f6a44", hall: ["#ece5d6", "#b87a56"], tiles: "#f1eee5", beams: "#6b5036",
  },
};

// Material palettes and interior finishes for Imperial Rome's AD 320 bespoke landmarks.
// Travertine (Colosseum, Basilica Julia, Theatre of Marcellus), Luna/Proconnesian marble (temples, Basilica Ulpia),
// opus latericium Roman brick (Curia Julia, Basilica of Maxentius, Baths of Trajan, Palatine, Arcus Neroniani),
// and peperino tuff (Tabularium, Forum of Augustus firewall).
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";

export interface RomeLandmarkLook {
  wall: string;
  stone: string;
  marble: string;
  brick: string;
  trim: string;
  roof: string;
  roofRib: string;
  timber: string;
  shutter: string;
  dark: string;
  sand: string;
  water: string;
  gold: string;
  lamp: string;
  accent: string;
  foliage: string;
  finish: InteriorFinish;
}

const MARBLE_FINISH: InteriorFinish = {
  floors: {
    living: "#dfd5c2", bedroom: "#d8cdb8", attic: "#c8bc9f", kitchen: "#d2c7b2",
    wc: "#e5ded0", bath: "#a9bebc", hall: "#eae2d2",
  },
  planks: "#825b3e",
  hall: ["#efe8da", "#c9bba4"],
  tiles: "#e6dfd0",
  beams: "#5c402c",
};

const BRICK_FINISH: InteriorFinish = {
  floors: {
    living: "#c99f78", bedroom: "#be946e", attic: "#a67e5c", kitchen: "#ba9472",
    wc: "#dcd4c4", bath: "#9fb5b2", hall: "#d9ccb4",
  },
  planks: "#6e4b34",
  hall: ["#dfd4be", "#b87454"],
  tiles: "#ddd3c0",
  beams: "#4f3728",
};

export const ROME_TRAVERTINE_LOOK: RomeLandmarkLook = {
  wall: "#dfd4be", stone: "#cfc1a6", marble: "#f0eae0", brick: "#be7252",
  trim: "#e8e0cf", roof: "#b25b3d", roofRib: "#8c432b", timber: "#6e4b30", shutter: "#563822",
  dark: "#3b2f26", sand: "#d9c298", water: "#5d8e8c", gold: "#d4a442", lamp: "#f5b04c", accent: "#8c362e", foliage: "#5c7848",
  finish: MARBLE_FINISH,
};

export const ROME_MARBLE_LOOK: RomeLandmarkLook = {
  wall: "#eee7da", stone: "#d9ceba", marble: "#f5f0e6", brick: "#c27858",
  trim: "#e5dccb", roof: "#b85f40", roofRib: "#91452c", timber: "#6e4b30", shutter: "#563822",
  dark: "#3e3027", sand: "#dcc59e", water: "#5e9290", gold: "#dfb048", lamp: "#f6b450", accent: "#923a30", foliage: "#5c7848",
  finish: MARBLE_FINISH,
};

export const ROME_BRICK_LOOK: RomeLandmarkLook = {
  wall: "#c27654", stone: "#cfc1a6", marble: "#eee7da", brick: "#b66848",
  trim: "#e2d7c2", roof: "#a85236", roofRib: "#843c26", timber: "#6b472d", shutter: "#533520",
  dark: "#3b2c23", sand: "#d8c096", water: "#5a8e8d", gold: "#d4a442", lamp: "#f5ab48", accent: "#7c342b", foliage: "#5b7747",
  finish: BRICK_FINISH,
};

export const ROME_TUFF_LOOK: RomeLandmarkLook = {
  wall: "#968a78", stone: "#857a6a", marble: "#ebe3d5", brick: "#bc7050",
  trim: "#d8cdb8", roof: "#a65438", roofRib: "#823d27", timber: "#69462d", shutter: "#523521",
  dark: "#352d26", sand: "#d5be96", water: "#5d8c8a", gold: "#cfa042", lamp: "#f5ad4a", accent: "#7b392e", foliage: "#5a7446",
  finish: BRICK_FINISH,
};

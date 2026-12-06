// Colour palettes for Tokyo's bespoke landmarks, measured from Wikimedia Commons reference photos
// (docs/cities/tokyo/colours.md). Structure stays in tokyo-landmark-*.ts; looks live here.
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";

export interface TokyoStationLook {
  brick: string; brickDark: string; granite: string; graniteDark: string; slate: string; copper: string;
  glass: string; glassLight: string; lit: string; bronze: string; gold: string; marble: string;
  plaza: string; plazaCurb: string; lawn: string; water: string;
  viaduct: string; viaductArch: string; ballast: string; rail: string; platform: string; platformSide: string;
  tenji: string; jrGreen: string; jrBlue: string; yamanoteGreen: string; yamanoteSilver: string;
  shinkansenWhite: string; shinkansenTeal: string; shinkansenPink: string;
  granRoof: string; granRoofGlow: string; steel: string; steelDark: string; towerGlass: string; towerMullion: string;
  finish: InteriorFinish;
}

export interface EdoCastleLook {
  ishigaki: string; ishigakiDark: string; shikkui: string; kawara: string; ridge: string;
  copper: string; timber: string; door: string; glass: string; finish: InteriorFinish;
}

export interface TokyoCivicLook {
  wall: string; trim: string; accent: string; roof: string; glass: string; lit: string;
  metal: string; dial: string; marble: string; finish: InteriorFinish;
}

export const TOKYO_STATION_LOOK: TokyoStationLook = {
  brick: "#b84832", brickDark: "#8f3827", granite: "#ece8df", graniteDark: "#b4b0a6", slate: "#3d434c",
  copper: "#528a7c", glass: "#2f3e4a", glassLight: "#6c808e", lit: "#ffd399",
  bronze: "#3b352d", gold: "#d4ae52", marble: "#ece7dc",
  plaza: "#d8d7d2", plazaCurb: "#aba8a0", lawn: "#465c3a", water: "#3a4f52",
  viaduct: "#a6a39c", viaductArch: "#8c4a3c", ballast: "#383735", rail: "#c6cbd0",
  platform: "#d6d4ce", platformSide: "#8c8982", tenji: "#f2c900",
  jrGreen: "#008c45", jrBlue: "#004b93", yamanoteGreen: "#80c241", yamanoteSilver: "#cfd3d6",
  shinkansenWhite: "#f2f4f7", shinkansenTeal: "#008c8d", shinkansenPink: "#e05a97",
  granRoof: "#f4f6f8", granRoofGlow: "#eaf3ff", steel: "#c4ccd4", steelDark: "#46505a",
  towerGlass: "#4d606e", towerMullion: "#bcc4cc",
  finish: {
    floors: {
      "ticket-hall": "#e6e1d6",
      office: "#d4cec2",
      ops: "#cdd4da",
      meeting: "#dfd9cc",
      reception: "#e4dfd4",
      waiting: "#d9d4c8",
      cafe: "#cfc4b2",
      breakroom: "#c8b393",
      hall: "#dcd6c8",
    },
    planks: "#9b8a76", hall: ["#e8e3d8", "#9f4b38"], tiles: "#e4dfd4", beams: "#544940",
  },
};

export const EDO_CASTLE_LOOK: EdoCastleLook = {
  ishigaki: "#696560", ishigakiDark: "#56514c", shikkui: "#e9e7e0", kawara: "#3d4043", ridge: "#d8d7d0",
  copper: "#527971", timber: "#433930", door: "#2a241f", glass: "#2b2a27",
  finish: {
    floors: { office: "#b39870", meeting: "#b8ad74", reception: "#8f887d", storage: "#9d8768", hall: "#7c756c" },
    planks: "#6c543c", hall: ["#8b867e", "#696560"], tiles: "#e9e7e0", beams: "#3d332a",
  },
};

export const MEIJI_LOOK: TokyoCivicLook = {
  wall: "#b6afa3", trim: "#cfc8bc", accent: "#2d2a25", roof: "#5a5d60", glass: "#32404a", lit: "#ffe0a8",
  metal: "#3d362d", dial: "#f3ebd7", marble: "#e6e0d4",
  finish: {
    floors: { office: "#c4b69d", meeting: "#b69873", reception: "#e4dfd3", archive: "#c0b8a8", hall: "#dfd9cc" },
    planks: "#8b7254", hall: ["#eae5d9", "#9e978b"], tiles: "#e8e3d8", beams: "#5d5347",
  },
};

export const FORUM_LOOK: TokyoCivicLook = {
  wall: "#5d7280", trim: "#cfd4d8", accent: "#8c969e", roof: "#cfd4d8", glass: "#6b8291", lit: "#e6f2ff",
  metal: "#b6bec4", dial: "#f0f4f8", marble: "#d8dade",
  finish: {
    floors: { office: "#cfd3d6", meeting: "#d6d9dc", reception: "#dce0e3", hall: "#d2d6d9" },
    planks: "#9ca2a8", hall: ["#dce0e3", "#b8bec4"], tiles: "#e4e8ec", beams: "#6c747c",
  },
};

export const WAKO_LOOK: TokyoCivicLook = {
  wall: "#bdb09d", trim: "#d4c8b6", accent: "#2d2a25", roof: "#6f6b64", glass: "#33414a", lit: "#ffe3a8",
  metal: "#332e26", dial: "#fff3d6", marble: "#eae3d5",
  finish: {
    floors: { office: "#d4cab8", meeting: "#d9cfbe", reception: "#ebe4d6", hall: "#e3dacb" },
    planks: "#9a8569", hall: ["#efe8da", "#a69783"], tiles: "#efeae0", beams: "#4d4337",
  },
};

export const KABUKIZA_LOOK: TokyoCivicLook = {
  wall: "#e4e0d5", trim: "#545958", accent: "#b5382c", roof: "#545958", glass: "#2e353b", lit: "#ffd68c",
  metal: "#c9a24b", dial: "#282b3a", marble: "#d8d3c8",
  finish: {
    floors: { office: "#c6a478", meeting: "#b8956a", reception: "#d6c5a8", hall: "#9c2f25" },
    planks: "#7a5436", hall: ["#a83228", "#7d251d"], tiles: "#e8e3d8", beams: "#4a3326",
  },
};

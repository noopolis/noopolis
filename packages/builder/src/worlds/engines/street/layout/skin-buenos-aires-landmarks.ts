// The colours of Almagro's landmarks (buenos-aires-landmark-*.ts) and the finishes of their floors inside.
import type { InteriorFinish } from "../../../shared/layout/index.ts";

/** Almagro's academic stone, Salesian brick and slate, iron and café glass. */
export const ALMAGRO_PALETTE = {
  // Palacio Raggio: French academic stone in two tones over a rusticated base, a slate mansard and dome.
  stone: "#ddd3c0", stoneShade: "#c9bda6", rustic: "#b7ab95", cornice: "#efe8da",
  slate: "#4f5860", slateDark: "#3c444b", zinc: "#7d8a8c",
  // The Basílica de San Carlos: Lombard red brick, pale stone dressings, grey slate and the dome's zinc.
  brick: "#a65a43", brickDark: "#8a4836", dressing: "#e2d6bf", roof: "#5a6168", dome: "#6f7f80", gold: "#c9a54a",
  // Jesús Sacramentado: neo-Gothic grey render with darker tracery and a slate spire.
  gothic: "#bdb7ab", gothicShade: "#a29c91", tracery: "#e4dfd4",
  // Las Violetas: cream walls, its violet glass and the café's black and gold lettering.
  cream: "#ebe1c9", violet: "#6c4f86", violetLit: "#b493cf", ink: "#24201c",
  // Common: iron railings and dark window glass.
  iron: "#2b2d30", glass: "#2f3a42", warmGlass: "#4a4237",
} as const;

/** Inside the basilica and the church: marble floors, dark pews and oak. */
export const SAN_CARLOS_FINISH: InteriorFinish = {
  floors: { chapel: "#d9d2c4", lobby: "#cfc6b4", storage: "#b9ae9c", office: "#c4b49c", gallery: "#d6cbb6" },
  planks: "#6b4a30", hall: ["#ece6da", "#8c7b66"], tiles: "#e9e4d9", beams: "#4e3a28",
};

/** Palacio Raggio's marble hall and parquet flats. */
export const RAGGIO_FINISH: InteriorFinish = {
  floors: { lobby: "#d8d0c2", reception: "#d8d0c2", living: "#b58a5e", bedroom: "#bb9064", kitchen: "#d0cbc0", cafe: "#b9a184" },
  planks: "#86603c", hall: ["#ebe5d8", "#9a8f7e"], tiles: "#ecebe6", beams: "#5e4630",
};

/** Las Violetas: black and white tiles under the stained glass, oak counters. */
export const VIOLETAS_FINISH: InteriorFinish = {
  floors: { cafe: "#e7e2d8", kitchen: "#d2cdc2", storage: "#b7ab98", office: "#c0ad92", lobby: "#e7e2d8" },
  planks: "#6e4b30", hall: ["#efebe3", "#2a2724"], tiles: "#efebe3", beams: "#4a3626",
};

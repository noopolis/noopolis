// What Almagro's homes are dressed in inside, by housing typology (cities/buenos-aires-almagro/city.json).
import type { InteriorFinish } from "../../../shared/layout/index.ts";

/** The finishes of Buenos Aires' typologies, by id: pinotea floors and patio tiles in a casa chorizo, parquet and
 *  ceramic in a propiedad horizontal flat. */
export const buenosAiresInteriorFinishes: Readonly<Record<string, InteriorFinish>> = {
  "casa-chorizo": {
    floors: { living: "#a8744a", bedroom: "#b07c50", kitchen: "#c9b9a2", wc: "#dcd8cf", bath: "#d3dbd6", hall: "#b9a58c" },
    planks: "#7a5232", hall: ["#e6dccb", "#8f5a3c"], tiles: "#e4ddd0", beams: "#5c3f28", bidet: true, calefon: true,
  },
  "propiedad-horizontal": {
    floors: { living: "#bd9466", bedroom: "#c39b6e", kitchen: "#d0cbc0", wc: "#e2e2dc", bath: "#d6dfdc", hall: "#b8aa94" },
    planks: "#8c6640", hall: ["#e2ddd2", "#a49c8e"], tiles: "#ecebe6", beams: "#6a5038", bidet: true, calefon: true,
  },
};

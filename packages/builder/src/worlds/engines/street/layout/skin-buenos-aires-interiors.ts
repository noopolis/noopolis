// What Almagro's homes are dressed in inside, by housing typology (cities/buenos-aires-almagro/city.json).
import type { InteriorFinish } from "../../../shared/layout/index.ts";

/** The finishes of Buenos Aires' typologies, by id: pinotea floors and patio tiles in a casa chorizo, parquet and
 *  ceramic in a propiedad horizontal flat. */
export const buenosAiresInteriorFinishes: Readonly<Record<string, InteriorFinish>> = {
  "petit-hotel": academic("#996036", "#633e28"),
  "renta-francesa": academic("#bd8c57", "#806245"),
  "torre-portena": academic("#b58b65", "#88715b"),
  conventillo: {
    floors: { living: "#ac714f", bedroom: "#b2784d", kitchen: "#cfc1ac", bath: "#97bcb6", hall: "#c36643" },
    planks: "#70442e", hall: ["#deae84", "#953e25"], tiles: "#eee0bf", beams: "#365e5f", calefon: true,
  },
  "casa-chorizo": {
    floors: { living: "#a8744a", bedroom: "#b07c50", kitchen: "#c9b9a2", wc: "#dcd8cf", bath: "#d3dbd6", hall: "#b9a58c" },
    planks: "#7a5232", hall: ["#e6dccb", "#8f5a3c"], tiles: "#e4ddd0", beams: "#5c3f28", bidet: true, calefon: true,
  },
  "propiedad-horizontal": {
    floors: { living: "#bd9466", bedroom: "#c39b6e", kitchen: "#d0cbc0", wc: "#e2e2dc", bath: "#d6dfdc", hall: "#b8aa94" },
    planks: "#8c6640", hall: ["#e2ddd2", "#a49c8e"], tiles: "#ecebe6", beams: "#6a5038", bidet: true, calefon: true,
  },
};

function academic(parquet: string, planks: string): InteriorFinish {
  return {
    floors: { living: parquet, bedroom: parquet, kitchen: "#e5d7b8", bath: "#c5d0ca", hall: "#dccdb9" },
    planks, hall: ["#eadfc9", "#695954"], tiles: "#e4e6df", beams: "#624831", bidet: true, calefon: true,
  };
}

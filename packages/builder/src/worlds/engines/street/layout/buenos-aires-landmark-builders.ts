// Almagro's bespoke landmarks, by the names packages/registry/cities/buenos-aires-almagro/city.json gives them: Palacio
// Raggio, the Basílica de San Carlos, Jesús Sacramentado and Las Violetas.
import { JESUS_SACRAMENTADO, LAS_VIOLETAS } from "./buenos-aires-landmark-corrientes.ts";
import { PALACIO_RAGGIO } from "./buenos-aires-landmark-raggio.ts";
import { SAN_CARLOS } from "./buenos-aires-landmark-san-carlos.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { barolo, casaRosada, colon, congreso, obelisco } from "./buenos-aires-centre.ts";

/** Almagro's landmark builders, keyed by city.json landmark id (`buenos-aires-almagro/<name>`). */
export const buenosAiresLandmarks: Readonly<Record<string, MapLandmark>> = {
  "buenos-aires/obelisco": obelisco,
  "buenos-aires/casa-rosada": casaRosada,
  "buenos-aires/congreso": congreso,
  "buenos-aires/teatro-colon": colon,
  "buenos-aires/palacio-barolo": barolo,
  "buenos-aires-almagro/palacio-raggio": PALACIO_RAGGIO,
  "buenos-aires-almagro/san-carlos": SAN_CARLOS,
  "buenos-aires-almagro/jesus-sacramentado": JESUS_SACRAMENTADO,
  "buenos-aires-almagro/las-violetas": LAS_VIOLETAS,
};

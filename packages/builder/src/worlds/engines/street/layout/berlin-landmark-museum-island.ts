// Registry of Berlin's Museum Island landmarks (Altes Museum, Berliner Dom, Neues Museum, Alte Nationalgalerie,
// Pergamonmuseum, Bode-Museum, James-Simon-Galerie) and the Neue Synagoge on Oranienburger Strasse.
import { ALTE_NATIONALGALERIE_LANDMARK } from "./berlin-landmark-alte-nationalgalerie.ts";
import { ALTES_MUSEUM_LANDMARK } from "./berlin-landmark-altes-museum.ts";
import { BODE_MUSEUM_LANDMARK } from "./berlin-landmark-bode-museum.ts";
import { BERLINER_DOM_LANDMARK } from "./berlin-landmark-dom.ts";
import { JAMES_SIMON_LANDMARK } from "./berlin-landmark-james-simon.ts";
import { NEUE_SYNAGOGE_LANDMARK } from "./berlin-landmark-neue-synagoge.ts";
import { NEUES_MUSEUM_LANDMARK } from "./berlin-landmark-neues-museum.ts";
import { PERGAMONMUSEUM_LANDMARK } from "./berlin-landmark-pergamonmuseum.ts";
import type { MapLandmark } from "./city-landmark-types.ts";

export const BERLIN_MUSEUM_ISLAND_LANDMARKS: Readonly<Record<string, MapLandmark>> = {
  "berlin/berliner-dom": BERLINER_DOM_LANDMARK,
  "berlin/altes-museum": ALTES_MUSEUM_LANDMARK,
  "berlin/neues-museum": NEUES_MUSEUM_LANDMARK,
  "berlin/alte-nationalgalerie": ALTE_NATIONALGALERIE_LANDMARK,
  "berlin/pergamonmuseum": PERGAMONMUSEUM_LANDMARK,
  "berlin/bode-museum": BODE_MUSEUM_LANDMARK,
  "berlin/james-simon-galerie": JAMES_SIMON_LANDMARK,
  "berlin/neue-synagoge": NEUE_SYNAGOGE_LANDMARK,
};

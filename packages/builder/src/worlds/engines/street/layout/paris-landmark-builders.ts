// Paris's bespoke landmark builders, by the name cities/paris/city.json gives them (paris/<name>).
import type { MapLandmark } from "./city-landmark-types.ts";
import { ARC_DE_TRIOMPHE } from "./paris-landmark-arc-de-triomphe.ts";
import { CONCIERGERIE } from "./paris-landmark-conciergerie.ts";
import { EIFFEL_TOWER } from "./paris-landmark-eiffel.ts";
import { GARE_DE_LYON } from "./paris-landmark-gare-de-lyon.ts";
import { HOTEL_DE_VILLE } from "./paris-landmark-hotel-de-ville.ts";
import { LOUVRE, PYRAMIDE } from "./paris-landmark-louvre.ts";
import { NOTRE_DAME } from "./paris-landmark-notre-dame.ts";
import { CENTRE_POMPIDOU } from "./paris-landmark-pompidou.ts";
import { SAINT_EUSTACHE } from "./paris-landmark-saint-eustache.ts";
import { SAINTE_CHAPELLE } from "./paris-landmark-sainte-chapelle.ts";
import { GROUPE_LE_MONDE } from "./paris-landmark-le-monde.ts";

/** Paris's builders, by the name city.json gives them (paris/<name>). */
export const parisLandmarks: Readonly<Record<string, MapLandmark>> = {
  "paris/notre-dame": NOTRE_DAME,
  "paris/sainte-chapelle": SAINTE_CHAPELLE,
  "paris/louvre": LOUVRE,
  "paris/pyramide": PYRAMIDE,
  "paris/hotel-de-ville": HOTEL_DE_VILLE,
  "paris/centre-pompidou": CENTRE_POMPIDOU,
  "paris/conciergerie": CONCIERGERIE,
  "paris/saint-eustache": SAINT_EUSTACHE,
  "paris/gare-de-lyon": GARE_DE_LYON,
  "paris/tour-eiffel": EIFFEL_TOWER,
  "paris/arc-de-triomphe": ARC_DE_TRIOMPHE,
  "paris/groupe-le-monde": GROUPE_LE_MONDE,
};

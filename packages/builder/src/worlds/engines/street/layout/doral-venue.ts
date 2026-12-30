// The measured Doral beside its map: configuration, areas and landmark builders, loaded with that map only.
import config from "@noopolis/registry/cities/doral-detailed/city.json" with { type: "json" };
import areas from "@noopolis/registry/cities/doral-detailed/areas.geo.json" with { type: "json" };
import type { MeasuredCity } from "./city-data-choice.ts";
import { doralLandmarks as landmarks } from "./doral-venue-builders.ts";

export const doralVenue: MeasuredCity = { config, areas, landmarks };

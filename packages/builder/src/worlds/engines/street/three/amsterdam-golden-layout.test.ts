// The Amsterdam golden for its reference society's sites, doors, networks and floors.
// city-golden-test-support.ts says how to take new values.
import { describe, expect, it } from "vitest";
import { validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityMapLayout, cityMapLayoutParts } from "../layout/city-map-layout.ts";
import { typologyOf } from "../layout/city-map-homes.ts";
import { cityById } from "../layout/city-registry.ts";
import { goldenCheck, hash, type Golden } from "./city-golden-test-support.ts";

const GOLDEN: Golden = {
  // The walking network follows the measured bridge decks.
  // Updated for the tree register's trees (drawn as instances, out of the tiles) and the Nieuwe Kerk and Zuiderkerk.
  // Updated for two-sided sidewalks, OSM crossing links, shared-street lanes,
  // 0.12 walk-way simplification tolerance, and corrected OSM left/right kerb sign.
  // The packed layout also includes an empty station entrance map for Amsterdam, and open places their standing spots.
  // Main's NS rail corridors and portal places, and walk links with their walkable width, change the packed layout.
  // The walk network from before the kerb series, with footway chords bent out at the kerb, packs smaller; walk links
  // along the Centraal forecourt tram loop step clear of its tracks, and walk chords through a carriageway step out to
  // the kerb again. Places furnished as their own kind (a bakery's counter, a cafe's tables) lay out their guests' places.
  // Retaken with the bridge piers hidden and the building drift fixes in the map.
  // Narrow-wall hall clamping in footprint planning shifts zeedijk-press scale/body by 1 ULP while preserving all finishes, floors and typologies.
  // Stops keep clear of turning trams, car lanes and doors (#216): 33 of 48 moved and 11 shelters without room became
  // poles. Nothing else in the layout changed.
  layoutParts: "821388480119a321",
  // Updated after c7cf89fd3 gave small-footprint homes (home-bakker, home-chen, home-osei) their typology finish.
  finishes: "4c41c6fbd62cfebf",
  // Interiors moved when each kind of place got a furnished program of its own (counters, kitchens, classrooms).
  floors: "5b93bd0725026b30",
  // Every map building's typology (homeType on main, the city's first matching typology now).
  typologies: "9dfb441f85e6afc0",
};

describe("Amsterdam golden: layout", () => {
  const project = validateSociety(amsterdamSociety());
  const map = cityMap("amsterdam");
  const check = goldenCheck("Amsterdam layout", GOLDEN);

  it("lays the reference society out on the same sites, doors, networks and floors", () => {
    const parts = structuredClone([...cityMapLayoutParts(project)]);
    // The design each part names is the reference society itself, not something laid out.
    check("layoutParts", hash(parts.map((part) => "layout" in part ? { layout: part.layout } : { floors: part.floors })));
    const { placed } = cityMapLayout(project);
    check("finishes", hash(placed.map(({ site, finish }) => [site.place.id, finish ?? null])));
    check("floors", hash(placed.map(({ site, footprint }) => [site.place.id, footprint?.floors() ?? null])));
    const city = cityById("amsterdam");
    check("typologies", hash(map.buildings.map((b) => typologyOf(city, b)?.id ?? "")));
    const pressLayout = placed.find(({ site }) => site.place.id === "zeedijk-press")?.footprint?.plan().layout;
    expect(pressLayout?.scale).toBeCloseTo(0.37561835, 6);
    expect(pressLayout?.body).toBeCloseTo(0.31521446, 6);
  });
}, 600_000);

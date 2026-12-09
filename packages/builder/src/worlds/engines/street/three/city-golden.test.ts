// Amsterdam on the generic real-city pipeline is the Amsterdam it was: digests of the baked map, the decoded map, the
// reference society's layout and floors, its scene, its compiled session and the backdrop's tiles, taken on main
// before the pipeline was made generic. A change here is a change to what Amsterdam looks like or how it runs; run
// with NOOPOLIS_PRINT_GOLDEN=1 to print the new values, and only take them with screenshots that show why.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/catalog/index.ts";
import { prepareSession } from "../../../../simulation/live/index.ts";
import type { Backdrop } from "../../../shared/three/city-mesh.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityMapLayout, cityMapLayoutParts } from "../layout/city-map-layout.ts";
import { typologyOf } from "../layout/city-map-homes.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { cityById } from "../layout/city-registry.ts";
import { passingTrains } from "../layout/city-map-trains.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { trainShedBodies } from "./city-train-sheds.ts";

const MAP_FILE = new URL("../../../../../../registry/cities/amsterdam/map.json", import.meta.url);
const SETTLED_FILE = new URL("../../../../../../registry/cities/amsterdam/settled.json", import.meta.url);

// Updated for real baked GVB transit lines (13 lines, 37 transfer hubs), resident travel traits,
// goal actors with personal indoor standing spots, and removal of synthetic district stop/track furniture.
const GOLDEN: Record<string, string | number> = {
  mapFile: "8a60d0478373efb3",
  settledFile: "cf454d9d2e92254f",
  buildings: 17292,
  hidden: 47,
  // Squares keep off the water (cut along the banks, a fountain's basin left open).
  decoded: "0e29b9e595af1513",
  // Updated for two-sided sidewalks, OSM crossing links, shared-street lanes,
  // 0.12 walk-way simplification tolerance, and corrected OSM left/right kerb sign.
  // The packed layout also includes an empty station entrance map for Amsterdam, and open places their standing spots.
  // Main's NS rail corridors and portal places, and walk links with their walkable width, change the packed layout.
  // The walk network from before the kerb series, with footway chords bent out at the kerb, packs smaller; walk links
  // along the Centraal forecourt tram loop step clear of its tracks, and walk chords through a carriageway step out to
  // the kerb again.
  layoutParts: "085735997ac8a8b1",
  finishes: "0caa326b3abbdc02",
  // Interiors are seeded from each resident's record: they moved when residents became mechanical NPCs with no runtime.
  floors: "6cec5c70460a778d",
  // Updated for real-city sidewalk/island stop furniture (48 surface bus/tram shelters, platforms, poles)
  // clear of lanes, rails, buildings and trees, and sidewalk-offset waiting poses.
  sceneFaces: 23774,
  // Hashed at 12 significant digits so the arm64 Mac and the x64 runner agree.
  scene: "923cb5177cfe59ce",
  trains: "57c84a2de0f0ab15",
  // The preset uses workplace meeting rooms and reuses the Rembrandtplein interchange as a population gateway.
  // Errand drivers never take an open square as their home curb, and its visitors stand on spots around its middle.
  // Car links carry class r, so the compiled session is larger.
  // Lines run their full peak-headway fleets, a quarter of planners keep to trams and buses, and each tram direction
  // keeps its own track of a double track.
  // Every city with cohorts runs them as group flows (navigation.flow_groups).
  // Trams ride the drawn tracks' curves to within a centimetre, so their courses keep more points.
  // The preset runs the centre's real daytime 230,000 with its outings declared as data (CBS ODiN hours), and
  // commuters who arrive on a square park their cars in garages. A tram turning at a terminus crosses to its other
  // track along the rails, so its courses keep those points.
  // A third of the trips go by bike (onderzoek.amsterdam.nl 2024): riders ride OSM cycleways, cycle lanes and
  // residential streets, stop at the signals there and park at OSM bike racks and kerbside stands. Links carry their
  // cycle kind so riders keep to cycleways, which now stay ridden wherever they clear a tram bed by a rider's width.
  // The walk network from before the kerb series keeps far fewer walk nodes in the session; the road plan is
  // baked against the regional rail stops, and walk links along the Centraal tram loop step off its tracks. Commuters
  // who start parked in the city lots fill half of each lot, leaving the rest to cross-town drivers. Walk chords
  // through a carriageway step out to the kerb, keeping only the points that turn. Export-only agent fields leave the
  // session (5b4f6cdf7). The crowd adds up to its cited 230,000: 84,000 commuters, and residents counting the 3,200
  // who leave by train.
  sessionBytes: 2495639,
  session: "36b1f64358172f77",
  tiles: 920,
  // The Stopera and the NRC-gebouw drawn as themselves in the backdrop tiles. Junctions met at their mouths: an upright
  // kerb face round each kerb return, paint and crossings ending at the mouth, kerbs on the ground's tapered widths.
  // Streets bend in curves, tapers ease in enough pieces with kerbs on them and sidewalks keeping to the building line,
  // and each junction's road is filled. Tram tracks curve through their bends, joins and switches. Bridge walls stop
  // inside decks and ashore and run round bridge areas over the water; lane paint keeps off tram beds. Each junction's
  // road runs out along both kerb lines to the mouth and in to the middle, with a pedestrian street's own ground under
  // it; a bridge's walls end where they come ashore. Squares keep off the water. Where two streets meet almost straight
  // on, the road between them turns at their kerbs' meeting point.
  tileVertices: 4991607,
  tileHash: "30851b7950e86d80",
  sheds: "8cb1c379efa199e8",
  // Every map building's typology (homeType on main, the city's first matching typology now).
  typologies: "9dfb441f85e6afc0",
};

// A value as one string: typed arrays by their bytes, maps and sets as lists, functions left out. Values here hold
// no cycles (a scene's graph and sites are digested through their plain parts).
// `digits` hashes plain numbers at that many significant digits: the drawn scene's trigonometry can differ in the
// last bit between the Mac (arm64) and the Linux runner (x64).
function hash(value: unknown, digits?: number): string {
  const sha = createHash("sha256");
  sha.update(JSON.stringify(value, (_key, v: unknown) => {
    if (ArrayBuffer.isView(v)) {
      sha.update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
      return "#" + v.byteLength;
    }
    if (v instanceof Map) return [...v];
    if (v instanceof Set) return [...v];
    if (digits && typeof v === "number") return Number(v.toPrecision(digits));
    return typeof v === "function" ? undefined : v;
  }));
  return sha.digest("hex").slice(0, 16);
}
const fileHash = (url: URL): string => createHash("sha256").update(readFileSync(url)).digest("hex").slice(0, 16);

// Every tile of every level, built in order.
function tileDigest(backdrop: Backdrop): { tiles: number; vertices: number; hash: string } {
  const { tiles } = backdrop, parts: unknown[] = [];
  let count = 0, vertices = 0;
  while (tiles.prepare && !tiles.prepare());
  for (const level of tiles.levels)
    for (let row = 0; row < Math.ceil(tiles.depth / level.size); row++)
      for (let column = 0; column < Math.ceil(tiles.width / level.size); column++) {
        const box = level.box(column, row);
        if (!box) continue;
        const tile = level.build(column, row);
        count++;
        vertices += tile.flats.length / 6;
        parts.push(hash([box, tile.flats, tile.facades ?? [], tile.ground ?? [], tile.layers ?? [], [...tile.spans ?? []]]));
      }
  return { tiles: count, vertices, hash: hash(parts) };
}

describe("Amsterdam golden", () => {
  const project = validateSociety(amsterdamSociety());
  const map = cityMap("amsterdam");
  const measured: Record<string, string | number> = {};
  const check = (key: string, value: string | number): void => {
    measured[key] = value;
    if (process.env["NOOPOLIS_PRINT_GOLDEN"]) return;
    expect(value, key).toBe(GOLDEN[key]);
  };

  it("bakes the same map bytes and settlement", () => {
    check("mapFile", fileHash(MAP_FILE));
    check("settledFile", fileHash(SETTLED_FILE));
  });

  it("decodes the same map", () => {
    check("buildings", map.buildings.length);
    check("hidden", map.buildings.filter((b) => b.hidden).length);
    // The decoded map now names its city; everything it held before is unchanged.
    check("decoded", hash({ ...map, city: undefined, buildingsNear: undefined }));
  });

  it("lays the reference society out on the same sites, doors, networks and floors", () => {
    check("layoutParts", hash(structuredClone([...cityMapLayoutParts(project)])));
    const { placed } = cityMapLayout(project);
    check("finishes", hash(placed.map(({ site, finish }) => [site.place.id, finish ?? null])));
    check("floors", hash(placed.map(({ site, footprint }) => [site.place.id, footprint?.floors() ?? null])));
    const city = cityById("amsterdam");
    check("typologies", hash(map.buildings.map((b) => typologyOf(city, b)?.id ?? "")));
  });

  it("draws the same scene", () => {
    const scene = cityMapScene(project, true, true);
    check("sceneFaces", scene.mesh.faces.length);
    check("scene", hash({ faces: scene.mesh.faces, buildings: [...scene.buildings.values()].map((b) => [b.id, b.x, b.z, b.entrance, b.anchor, b.shell]),
      districts: [...scene.districts.values()].map((d) => [d.id, d.name, d.bounds]), landmarks: scene.landmarks, scenery: scene.scenery }, 12));
    check("trains", hash(passingTrains(map)));
  });

  it("compiles the same session", () => {
    const prepared = prepareSession(project);
    check("sessionBytes", prepared.key?.length ?? 0);
    check("session", hash(prepared.key ?? prepared.error));
  });

  it("builds the same backdrop tiles and train sheds", () => {
    const { mapSkip } = cityMapScene(project, false, false);
    const digest = tileDigest(cityBackdrop(map, mapSkip ?? new Set()));
    check("tiles", digest.tiles);
    check("tileVertices", digest.vertices);
    check("tileHash", digest.hash);
    check("sheds", hash(trainShedBodies(map)));
    const out = process.env["NOOPOLIS_PRINT_GOLDEN"];
    if (out) writeFileSync(out, JSON.stringify(measured, null, 2) + "\n");
  });
}, 600_000);

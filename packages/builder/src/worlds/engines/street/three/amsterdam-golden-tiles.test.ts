// The Amsterdam golden for its backdrop tiles and train sheds.
// city-golden-test-support.ts says how to take new values.
import { describe, it } from "vitest";
import { validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { trainShedBodies } from "./city-train-sheds.ts";
import { goldenCheck, hash, tileDigest, type Golden } from "./city-golden-test-support.ts";

const GOLDEN: Golden = {
  // Movable spans and piers use the measured deck outlines.
  // Updated for the tree register's trees (drawn as instances, out of the tiles) and the Nieuwe Kerk and Zuiderkerk.
  // Real Amsterdam backyards, gardens, sheds, walls, fences, hedges, evergreen shrubs and yard props baked from
  // open city data (BGT, AHN, Beeldmateriaal Nederland) in yards.json, with weathered dark courtyard stone under LAND.
  tiles: 923,
  // The Stopera and the NRC-gebouw drawn as themselves in the backdrop tiles. Junctions met at their mouths: an upright
  // kerb face round each kerb return, paint and crossings ending at the mouth, kerbs on the ground's tapered widths.
  // Streets bend in curves, tapers ease in enough pieces with kerbs on them and sidewalks keeping to the building line,
  // and each junction's road is filled. Tram tracks curve through their bends, joins and switches. Bridge walls stop
  // inside decks and ashore and run round bridge areas over the water; lane paint keeps off tram beds. Each junction's
  // road runs out along both kerb lines to the mouth and in to the middle, with a pedestrian street's own ground under
  // it; a bridge's walls end where they come ashore. Squares keep off the water. Where two streets meet almost straight
  // on, the road between them turns at their kerbs' meeting point. Deep blocks pitch as rows of ridges, shops gable,
  // elms grow rounder crowns and Amsterdammertjes line the kerbs of ordinary streets. Buildings with a 3D BAG roof
  // wear it at every level, its main forms only from afar, never below their ground. Houseboats float on their hull's
  // band; its stripe, deck rails and fenders come with the street detail, as do the period gables, hoisting beams and
  // chimneys of the houses the 3D BAG roofs and the map dates.
  // Upright roof steps follow the adjacent lower roof. Collapsed triangles no longer reach the buffer.
  // Party walls stop at roof crossings. Seams retain exposed faces and use the same roof outline as the walls.
  // The tiles include the Koepelkerk dome, refitted roof slopes, steps and exposed walls, and courtyard triangulation.
  // Collinear roof corners no longer emit a triangle that can flip in the vertex buffer.
  // Includes real Amsterdam backyards (yards.json) and weathered brick quay walls with mooring rings and fenders.
  // Walls under a roof line that juts out carry the ledge's mark, so no window is drawn across it.
  // The list of ground layers has one more, empty here: surveyed streets seen from afar.
  // 61 roof pieces stop at the highest corner measured on their own faces.
  tileVertices: 13011162,
  // Three lamps and five bollards moved out of the lanes that cars drive.
  tileHash: "ca2af6f5c8c13e27",
  sheds: "3171a402ab0ce3e9",
};

describe("Amsterdam golden: tiles", () => {
  const project = validateSociety(amsterdamSociety());
  const map = cityMap("amsterdam");
  const check = goldenCheck("Amsterdam tiles", GOLDEN);

  it("builds the same backdrop tiles and train sheds", () => {
    const { mapSkip } = cityMapScene(project, false, false);
    const digest = tileDigest(cityBackdrop(map, mapSkip ?? new Set()));
    check("tiles", digest.tiles);
    check("tileVertices", digest.vertices);
    check("tileHash", digest.hash);
    check("sheds", hash(trainShedBodies(map)));
  });
}, 600_000);

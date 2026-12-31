// The Amsterdam golden for its drawn scene and passing trains.
// city-golden-test-support.ts says how to take new values.
import { describe, it } from "vitest";
import { validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { passingTrains } from "../layout/city-map-trains.ts";
import { goldenCheck, hash, type Golden } from "./city-golden-test-support.ts";

const GOLDEN: Golden = {
  // The fitted roofs and new facade windows change the street mesh.
  // Updated for the tree register's trees (drawn as instances, out of the tiles) and the Nieuwe Kerk and Zuiderkerk.
  // Updated for real-city sidewalk/island stop furniture (48 surface bus/tram shelters, platforms, poles)
  // clear of lanes, rails, buildings and trees, and sidewalk-offset waiting poses.
  // Places in buildings with a 3D BAG roof wear it when their storeys fit under it.
  // The sides of their roof steps now reach the lower roof, including near the edge.
  // Exposed roof faces remain between higher wings, including over corrected region edges.
  // Stepped roofs add faces to placed buildings. Coplanar overlaps draw once and sides reach the roof base.
  // All 48 stops remain. Seven shelters and four platforms became poles where room was tight,
  // including the shelter by the bridge at Elandsgracht. Only the mesh changed.
  sceneFaces: 26300,
  // Hashed at 12 significant digits so the arm64 Mac and the x64 runner agree.
  scene: "c3eeaa9360036c7d",
  trains: "57c84a2de0f0ab15",
};

describe("Amsterdam golden: scene", () => {
  const project = validateSociety(amsterdamSociety());
  const map = cityMap("amsterdam");
  const check = goldenCheck("Amsterdam scene", GOLDEN);

  it("draws the same scene", () => {
    const scene = cityMapScene(project, true, true);
    check("sceneFaces", scene.mesh.faces.length);
    check("scene", hash({ faces: scene.mesh.faces, buildings: [...scene.buildings.values()].map((b) => [b.id, b.x, b.z, b.entrance, b.anchor, b.shell]),
      districts: [...scene.districts.values()].map((d) => [d.id, d.name, d.bounds]), landmarks: scene.landmarks, scenery: scene.scenery }, 12));
    check("trains", hash(passingTrains(map)));
  });
}, 600_000);

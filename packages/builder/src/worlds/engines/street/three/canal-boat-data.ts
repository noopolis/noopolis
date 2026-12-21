// The canal boats' triangles (canal-boats.json, written by scripts/canal-boats-blender.py), a chunk of their own that
// canal-boat-meshes.ts imports the first time a city with boats draws.
import models from "./canal-boats.json" with { type: "json" };

export const canalBoatData = models;

// A stone landmark: its one mesh drawn by the stone shader (landmark-stone-shader.ts) in the city's own light, by a day
// program and, once the field of the street lamps is there, by a night program.
import type { Object3D } from "three";
import type { LandmarkDressing } from "./landmark-hbf.ts";
import type { CityUniforms } from "./person-glb-light.ts";

const STONE = "Stone_";
/** Bands lit by floodlights: foot, top, strength and how fast the light thins out upwards, in the building's metres. */
export type FloodBands = readonly (readonly [foot: number, top: number, strength: number, fall: number])[];

/** Whether a file holds a stone landmark. */
export const isStoneModel = (scene: Object3D): boolean => scene.children.some(({ name }) => name.startsWith(STONE));

export async function dressStone(scene: Object3D, city: CityUniforms): Promise<LandmarkDressing> {
  const { dressBlocks } = await import("./landmark-stone-shader.ts");
  return dressBlocks(scene, city);
}

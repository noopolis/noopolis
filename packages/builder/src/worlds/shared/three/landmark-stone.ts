// A stone landmark: its one mesh drawn by the stone shader (landmark-stone-shader.ts) in the city's own light, by a day
// program and, once the field of the street lamps is there, by a night program.
import { BufferGeometry, FrontSide, GLSL3, Mesh, NoBlending, RawShaderMaterial, type Object3D } from "three";
import type { LandmarkDressing } from "./landmark-hbf.ts";
import { landmarkShadow } from "./landmark-shadow.ts";
import type { CityUniforms } from "./person-glb-light.ts";

const STONE = "Stone_";
/** Bands lit by floodlights: foot, top, strength and how fast the light thins out upwards, in the building's metres. */
export type FloodBands = readonly (readonly [foot: number, top: number, strength: number, fall: number])[];

/** Whether a file holds a stone landmark. */
export const isStoneModel = (scene: Object3D): boolean => scene.children.some(({ name }) => name.startsWith(STONE));

/** What a file says of itself in the extras of its first group: its floodlights and the tone of its stone. */
function toldBy(scene: Object3D, limit: number): { flood: FloodBands; tint: readonly number[] } {
  const told = scene.children.find(({ name }) => name.startsWith(STONE))?.userData ?? {}, bands: unknown = told["flood"], tint: unknown = told["tint"];
  return { flood: Array.isArray(bands) ? (bands as FloodBands).slice(0, limit) : [], tint: Array.isArray(tint) ? (tint as number[]) : [1, 1, 1] };
}

export async function dressStone(scene: Object3D, city: CityUniforms): Promise<LandmarkDressing> {
  const { FLOOD_BANDS, stoneFragmentShader, stoneVertexShader } = await import("./landmark-stone-shader.ts");
  const flood = new Float32Array(FLOOD_BANDS * 4), told = toldBy(scene, FLOOD_BANDS);
  told.flood.forEach((band, i) => flood.set(band, i * 4));
  const make = (night: boolean): RawShaderMaterial => new RawShaderMaterial({
    name: night ? "StoneNight" : "Stone", vertexShader: stoneVertexShader, fragmentShader: stoneFragmentShader, glslVersion: GLSL3,
    ...(night && { defines: { NIGHT_LAMPS: 1 } }), uniforms: { ...city, floodBands: { value: flood }, stoneTint: { value: told.tint } }, side: FrontSide, blending: NoBlending,
  });
  const day = make(false), night = make(true), meshes: Mesh[] = [];
  scene.traverse((node) => { if (node instanceof Mesh) meshes.push(node); });
  for (const mesh of meshes) {
    for (const material of [mesh.material].flat()) material.dispose();
    mesh.material = day;
    mesh.frustumCulled = false;
  }
  // Both programs link before the model first stands, so dusk does not stop the picture.
  const probe = new Mesh(new BufferGeometry(), night);
  probe.visible = false;
  scene.add(probe);
  const shadow = landmarkShadow(scene, meshes);
  return {
    materials: [day, night], shadows: shadow ? [shadow] : [], ownLight: true,
    sync: () => { for (const mesh of meshes) mesh.material = city["lampField"]?.value ? night : day; },
  };
}

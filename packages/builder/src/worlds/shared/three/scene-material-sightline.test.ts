import { expect, test } from "vitest";
import { followSightline, sceneCamera } from "../layout/index.ts";
import { SceneMaterials } from "./scene-material.ts";

test("the same opening clips walls, roofs and their depth pass while residents keep their full shape", () => {
  const materials = new SceneMaterials();
  const camera = sceneCamera([-6, 6, -6, 6], 4, { yaw: 0, tilt: .4, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1440, 900);
  const cut = followSightline(camera, [0, 1, 0], .7);
  materials.section(cut);
  const solid = materials.model(false, "solid", 1, true);
  const depth = materials.model(false, "depth", .5, true), blend = materials.model(false, "blend", .5, true);
  for (const material of [solid, depth, blend, materials.facade(), materials.facade(false, true)]) {
    expect(material.uniforms.cutCenterRadius?.value).toEqual([...cut.center, cut.radius]);
    expect(material.uniforms.cutFront?.value).toEqual(cut.front);
    expect(material.depthWrite).toBe(true);
  }
  for (const material of [materials.model(true, "solid"), materials.model(false, "solid"), materials.weather(1)])
    expect(material.uniforms.cutCenterRadius?.value).toEqual([0, 0, 0, 0]);
  materials.section();
  expect(solid.uniforms.cutCenterRadius?.value).toEqual([0, 0, 0, 0]);
  materials.dispose();
});

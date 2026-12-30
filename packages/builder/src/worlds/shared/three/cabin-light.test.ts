import { afterEach, expect, it } from "vitest";
import { pinQuality, setRenderLook } from "../../core/index.ts";
import { cabinRoom, LIT_CABINS } from "./cabin-light.ts";
import { sceneFragmentShader } from "./shader-chunks.ts";
import { loadVehicleFile, vehicleAsset, type FleetPart } from "./vehicle-assets.ts";
import { vertexShader } from "./scene-vertex.ts";

afterEach(() => { pinQuality(null); setRenderLook("current"); });

const part = (name: string): FleetPart => ({ name, section: "cab", unit: 1 });
const blues = (vertices: readonly number[]): number[] => vertices.filter((_, i) => i % 6 === 5);
const lined = (b: number): boolean => b < -10.5, lit = (b: number): boolean => b < -8.5 && b >= -10.5;

it("lights the room of every tram and bus after dusk, near and far, and leaves its day alone", async () => {
  setRenderLook("detailed");
  for (const name of LIT_CABINS) {
    await Promise.all([loadVehicleFile(name + "-near"), loadVehicleFile(name + "-far")]);
    for (const near of [true, false]) {
      const day = vehicleAsset(part(name), near)!, night = vehicleAsset(part(name), near, undefined, undefined, true)!;
      expect(day.room, name).toBeUndefined();
      expect(blues(day.body.vertices).some((b) => b < -8.5), name).toBe(false);
      // The same faces stand in the same places: only their colours carry a mark.
      expect(night.body.triangleIndices!.length, name).toBeGreaterThanOrEqual(day.body.triangleIndices!.length);
      expect(blues(night.body.vertices).filter(lit).length, name).toBeGreaterThan(near ? 400 : 20);
      if (near) expect(blues(night.body.vertices).filter(lined).length, name).toBeGreaterThan(200);
      const { room } = night;
      expect(room!.to - room!.from, name).toBeGreaterThan(2);
    }
  }
}, 30_000);

it("keeps the paint of the outside: no shell, roof or outer half of a door is lit from the street", async () => {
  setRenderLook("detailed");
  await loadVehicleFile("bvg-flexity-near");
  const { body, room } = vehicleAsset(part("bvg-flexity"), true, undefined, undefined, true)!, v = body.vertices, index = body.triangleIndices!;
  let shell = 0, roof = 0, ceiling = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i]! * 6, index[i + 1]! * 6, index[i + 2]! * 6] as const, y = (v[a + 1]! + v[b + 1]! + v[c + 1]!) / 3, z = (v[a + 2]! + v[b + 2]! + v[c + 2]!) / 3;
    const marked = v[a + 5]! < -8.5;
    if (y > room!.ceiling + .03) { roof++; expect(marked).toBe(false); }
    else if (y > room!.ceiling - .02 && Math.abs(z) < 1) ceiling += Number(marked);
    // The outer half of a door leaf stands .02 before the shell, its inner half behind it.
    if (Math.abs(z) > room!.side + .03) { shell++; expect(marked).toBe(false); }
  }
  expect(shell).toBeGreaterThan(20);
  expect(roof).toBeGreaterThan(100);
  expect(ceiling).toBeGreaterThan(0);
  expect(room!.ceiling - room!.head).toBeGreaterThan(.3);
});

it("gives an open door leaf no room of its own: it is lit on its inner half and throws no light on the road", async () => {
  setRenderLook("detailed");
  for (const name of ["bvg-flexity", "gvb-15g", "sirio-tram"]) {
    await Promise.all([loadVehicleFile(name + "-near"), loadVehicleFile(name + "-far")]);
    for (const near of [true, false]) {
      const { body, room } = vehicleAsset({ ...part(name), section: "door" }, near, undefined, undefined, true)!, v = body.vertices, index = body.triangleIndices!;
      expect(room, name).toBeUndefined();
      let inner = 0;
      for (let i = 0; i < index.length; i += 3) {
        const [a, b, c] = [index[i]! * 6, index[i + 1]! * 6, index[i + 2]! * 6] as const, pane = Math.abs(v[a + 5]! + 9.55) < .001;
        if (pane || v[a + 5]! > -8.5) continue;
        inner++;
        expect((v[a + 2]! + v[b + 2]! + v[c + 2]!) / 3, name).toBeLessThan(0);
      }
      if (near) expect(inner, name).toBeGreaterThan(0);
    }
  }
}, 30_000);

it("lights nothing in the other looks, in a car or in the driver's cab", async () => {
  await Promise.all(["bus-near", "sedan-near", "bvg-flexity-near"].map(loadVehicleFile));
  setRenderLook("pixel");
  expect(vehicleAsset(part("bus"), true, undefined, undefined, true)!.room).toBeUndefined();
  setRenderLook("detailed");
  expect(vehicleAsset({ ...part("sedan"), section: "body" }, true, undefined, undefined, true)!.room).toBeUndefined();
  const { room } = vehicleAsset(part("bvg-flexity"), true, undefined, undefined, true)!;
  expect(room!.nose - room!.to).toBeGreaterThan(1);
  expect(cabinRoom({ parts: ["#fff|0"], partOf: new Float32Array(3), positions: new Float32Array(9), fields: new Float32Array(12), indices: new Float32Array(3) }, 2.4, .35)).toBeUndefined();
});

it("takes the mark off in the vertex shader before any lamp reads the colour, and lights by the glow of the night alone", () => {
  expect(vertexShader.indexOf("cabin=color.b<-10.5")).toBeGreaterThan(0);
  expect(vertexShader.indexOf("cabin=color.b<-10.5")).toBeLessThan(vertexShader.indexOf("bool glass=color.b<-6.5"));
  expect(sceneFragmentShader).toMatch(/if\(cabin>1\.5\|\|cabin>\.5&&!gl_FrontFacing\)[\s\S]{0,260},nightGlow\);/);
});

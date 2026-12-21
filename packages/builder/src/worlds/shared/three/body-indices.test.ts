import { expect, it } from "vitest";
import { BodyDraws } from "./body-draws.ts";
import { indexBody } from "./body-indices.ts";
import { lookModel, lookWhole } from "./body-look-models.ts";
import type { BodyInstance } from "./scene-frame.ts";

it("reconstructs every triangle of a seated body with its original paint and ordering", () => {
  const shape = Float32Array.from(lookWhole(lookModel("person","eva","seated")!).vertices);
  const indexed = indexBody(shape)!;
  expect(indexed.vertices.byteLength + indexed.indices.byteLength).toBeLessThan(shape.byteLength);
  expect(indexBody(shape)).toBe(indexed);
  const rebuilt = new Float32Array(shape.length);
  indexed.indices.forEach((v,i) => rebuilt.set(indexed.vertices.subarray(v*6,v*6+6),i*6));
  expect(Buffer.from(rebuilt.buffer).equals(Buffer.from(shape.buffer))).toBe(true);
});

it("indexes repeated plain instances without collapsing UV, normal or skin seams", () => {
  const draws = new BodyDraws();
  const shape = new Float32Array(18*5);
  shape[3] = 1;
  shape[9] = -1;
  shape[15] = -0;
  const base: BodyInstance = { shape, at: [0,0,0], scale: 1, turn: [1,0], step: 0, ink: [1,1,1], deformation: null };
  const submit = (item: BodyInstance) => draws.draw(Array.from({ length: 10 }, () => item))[0]!;
  const indexed = submit(base);
  expect(indexed.getAttribute("position").count).toBe(4);
  expect(indexed.getIndex()?.count).toBe(15);
  expect(submit({ ...base, normals: new Float32Array(45) }).getIndex()).toBeNull();
  expect(submit({ ...base, bones: new Float32Array(30) }).getIndex()).toBeNull();
  expect(submit({ ...base, surface: new Float32Array(60) }).getIndex()).toBeNull();
  draws.dispose();
});

import { describe, expect, it } from "vitest";
import { STONE_MODELS } from "./berlin-stone-models.ts";
import { onSquare, SQUARE_GRID, squareChunk } from "./berlin-square-paving.ts";

const at = (owner: string): readonly [number, number] => STONE_MODELS.find((model) => model.owner === owner)!.at;

describe("the paving between the domes", () => {
  it("is counted from the theatre, in metres to its east and south", () => {
    const [x, z] = at("konzerthaus-berlin");
    expect(onSquare(x, z).every((value) => Math.abs(value) < 1e-9)).toBe(true);
    const [east, south] = onSquare(x + 10, z);
    expect(east).toBeCloseTo(24 * Math.cos(.09496), 3);
    expect(south).toBeCloseTo(24 * Math.sin(.09496), 3);
    expect(Math.abs(onSquare(...at("deutscher-dom"))[0] - onSquare(...at("franzoesischer-dom"))[0])).toBeLessThan(16);
  });
  it("runs from the one street to the other and stops at the kerb", () => {
    const { first, step, to, axis, end, near, gap, turn, far } = SQUARE_GRID;
    expect(first + step * to).toBeCloseTo(86.94, 2);
    expect(end + axis).toBeGreaterThan(Math.abs(onSquare(...at("franzoesischer-dom"))[1]) + 30);
    expect(end - axis).toBeGreaterThan(onSquare(...at("deutscher-dom"))[1] + 30);
    expect((end - far) / gap).toBeCloseTo(19);
    expect((turn - near) / gap).toBeLessThan(7.5);
  });
  it("uses no picture", () => { expect(squareChunk).not.toMatch(/sampler|texture\(/); });
});

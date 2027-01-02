import { describe, expect, it } from "vitest";
import { loadHeadFile } from "#real-heads";
import { swapped, tailored } from "./flat-body.ts";
import { openPack, readNear, unzip } from "./library/pack.ts";
import { crowdFragment, crowdVertex } from "./library/shader.ts";

const residents = ["jumper-beige", "jumper-white"], MB = 1e6;

describe("the own clothes of the people at home", () => {
  it.each(residents)("%s stays small, on a phone very small", async (file) => {
    expect((await loadHeadFile(file + "-home"))!.length).toBeLessThan(2 * MB);
    expect((await loadHeadFile(file + "-home-small"))!.length).toBeLessThan(.5 * MB);
  });
  it.each(residents.flatMap((file) => [file + "-home", file + "-home-small"]))("%s: every triangle has its corners, every corner full weights and a place in the picture", async (name) => {
    const bytes = (await loadHeadFile(name))!, body = await readNear(bytes), corners = body.uv.length / 2;
    const { list, part } = openPack(bytes);
    expect(list.corners).toBe(corners);
    const seat = new Int8Array(await unzip(part("seated")));
    expect(seat.length).toBe(corners * 3);
    expect(seat.some(x => x !== 0)).toBe(true);
    expect(seat.subarray((corners - 2 * Number(list.handSize)) * 3).every(x => x === 0)).toBe(true);
    expect(body.solid).toBe(body.index.length);
    expect(body.index.reduce((a, b) => Math.max(a, b), 0)).toBe(corners - 1);
    for (let i = 0; i < corners; i++) {
      expect(body.weights[i * 4]! + body.weights[i * 4 + 1]! + body.weights[i * 4 + 2]! + body.weights[i * 4 + 3]!).toBe(255);
      if (body.normals[i * 4 + 3]! < 0) throw new Error("corner " + i + " has no shade");
    }
  });
  it("finds every part of the crowd's shader that it changes", () => {
    const material = { vertexShader: crowdVertex(true), fragmentShader: crowdFragment(true) };
    tailored(material);
    expect(material.vertexShader).toContain("unwind(j,p,n);");
    expect(material.vertexShader).toContain("p+=seatOffset*(seated*0.00085);");
    expect(material.fragmentShader).toContain("skin=z.r");
    expect(material.fragmentShader).not.toContain("1856");
    expect(() => swapped("void main(){}", "no such line", "")).toThrow("no such line");
  });
});

import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { chairFrame, decodeDining, diningPose, phoneFrameAt } from "./flat-dining.ts";

for (const name of ["mara", "julian"]) {
  test(name + " can sit, work without a phone and stand up at the same chair after seeking", async () => {
    const data = await decodeDining(await readFile(new URL("./dining-" + name + ".bin", import.meta.url)));
    const sample = (settled: number, rising = false) => diningPose(data, chairFrame({ settled, rising }), name === "julian");
    const start = sample(0), seated = sample(1), rise = sample(1, true);
    expect(start.slide).toBeCloseTo(-.32, 4);
    expect(seated.slide).toBe(0);
    expect(sample(0, true).slide).toBeCloseTo(-.32, 4);
    expect(seated.sample.hips.distanceTo(rise.sample.hips)).toBeLessThan(.001);
    expect(seated.phone).toBeUndefined();
    expect(sample(.7)).toEqual(sample(.7));
    const phone = (t: number) => diningPose(data, phoneFrameAt(t, 600 - t), name === "julian", true);
    const held = phone(300).sample.wrists![1].held!;
    expect(held.key).toBe("reading");
    expect(held.weight).toBe(1);
    expect(phone(600).phone).toEqual(phone(0).phone);
    expect(phone(0).sample.wrists![1].held!.weight).toBe(0);
    expect(phone(600).sample.wrists![1].held!.weight).toBe(0);
  });
}

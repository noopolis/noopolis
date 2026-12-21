import { expect, test } from "vitest";
import { populations } from "../../worlds/contract/index.ts";
import { hourlyWalkers } from "./walking-demand.ts";

test("Amsterdam preserves the CBS walking minutes in every departure period", () => {
  const day = populations.preset("amsterdam-centre")!.walkingDay!;
  const walkers = hourlyWalkers(day, 230000);
  expect(walkers).toHaveLength(24);
  let from = 0;
  for (const [i, to] of [7, 9, 12, 16, 18, 24].entries()) {
    const minutes = 60 * walkers.slice(from, to).reduce((a, b) => a + b) / 230000;
    expect(minutes).toBeCloseTo([0.18, 1.41, 4.08, 6.04, 2.36, 3.37][i]!, 2);
    from = to;
  }
  expect(walkers[4]).toBeLessThan(walkers[8]!);
  expect(walkers[23]).toBeLessThan(walkers[17]!);
  for (const city of ["berlin-mitte", "florence-centro", "paris-centre", "tokyo-chiyoda-chuo"]) {
    expect(populations.preset(city)!.walkingDay).toBeUndefined();
  }
});

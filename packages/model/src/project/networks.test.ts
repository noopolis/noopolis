import { describe, expect, it } from "vitest";
import { demo } from "./model.ts";
import { reachableNetworks, setPhone, societyNetworks } from "./networks.ts";

describe("networks", () => {
  // A city whose places offer no internet still has it once someone carries a phone, and the phone reaches it anywhere.
  it("gives a phone the internet even where no place offers it", () => {
    const city = demo();
    for (const team of city.teams) team.bundles = team.bundles?.filter((entry) => entry.bundle !== "network-access");
    expect(societyNetworks(city).some((n) => n.recipe === "internet")).toBe(false);
    const anneke = city.people[0]!;
    setPhone(anneke, true);
    const internet = societyNetworks(city).find((n) => n.recipe === "internet");
    expect(internet?.places).toEqual([]);
    expect(reachableNetworks(societyNetworks(city), anneke, { moving: true }).map((n) => n.id)).toEqual(["internet"]);
  });
});

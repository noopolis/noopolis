import { expect, it } from "vitest";
import { amsterdamRoad, cycleAppearance } from "./amsterdam-fleet.ts";

it("keeps the bicycle mix stable across frames without changing a selected model or another city", () => {
  const keys = new Set<string>();
  for (let i = 0; i < 400; i++) {
    const id = "cycle." + i + ".0";
    for (const slot of [0,1,2]) {
      const look = cycleAppearance(id, slot, undefined, true);
      expect(cycleAppearance(id, slot, undefined, true)).toEqual(look);
      keys.add(look.streetVariant ?? look.vehicleModel!);
      expect(cycleAppearance(id, slot, "e-bike", true)).toEqual({vehicleModel:"e-bike"});
      expect(cycleAppearance(id, slot, undefined, false).vehicleModel).toBeUndefined();
    }
  }
  expect([...keys].sort()).toEqual(["bakfiets-family","bakfiets-freight","bicycle","e-bike","e-moped","moped","omafiets","racer-bike"]);
});

it("limits motorcycles to solo road journeys and preserves service vehicles", () => {
  const keys = new Set<string>();
  for (let i = 0; i < 400; i++) {
    const pose = {id:"road."+i,mode:"drive"};
    keys.add(amsterdamRoad(pose).streetVariant ?? "car");
    expect(amsterdamRoad({...pose,riderCount:3}).streetVariant).not.toBe("motorcycle");
    expect(amsterdamRoad({...pose,passengers:["child"]}).streetVariant).not.toBe("motorcycle");
    expect(amsterdamRoad({...pose,vehicleModel:"hatchback"}).streetVariant).toBeUndefined();
    expect(amsterdamRoad({...pose,mode:"bus"}).streetVariant).toBeUndefined();
  }
  expect([...keys].sort()).toEqual(["car","motorcycle","touring"]);
});

import { describe, expect, it } from "vitest";
import { robotHardware } from "../../../shared/layout/index.ts";
import { personOf } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { hauptbahnhofCrowdPoses } from "./berlin-hbf-crowd.ts";

describe("hauptbahnhofCrowdPoses", () => {
  it("stays empty in Default and Pixel looks and populates muted winter commuters in Detailed look", () => {
    const berlin = cityMap("berlin");
    expect(hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1, "current")).toEqual([]);
    expect(hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1, "pixel")).toEqual([]);

    const hall = hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1, "detailed");
    const tief = hauptbahnhofCrowdPoses("berlin", berlin, "hauptbahnhof", 0, 120, 5, 1, "detailed");
    expect(hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1, "detailed", true, () => false)).toEqual([]);
    expect(hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1, "detailed", true, () => true)).toEqual(hall);
    expect(hall.length).toBeGreaterThanOrEqual(40);
    expect(tief.length).toBeGreaterThanOrEqual(15);
    expect([...hall, ...tief].every((pose) => pose["unfading"] === true), "one opacity for all, so that they share their draws").toBe(true);
    expect(hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1, "detailed")).toEqual(hall);
    expect(hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1, "detailed", false), "nobody hangs in the air before the model is in").toEqual([]);
    expect(hauptbahnhofCrowdPoses("amsterdam", berlin, null, null, 120, 5, 1, "detailed")).toEqual([]);
    for (const pose of [...hall, ...tief]) {
      const coat = personOf(pose.id, false).palette[3] ?? 0;
      const r = (coat >> 16) & 255, g = (coat >> 8) & 255, b = coat & 255;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      expect(luma).toBeLessThan(155);
      expect(sat).toBeLessThan(100);
    }
  });

  it("gives everybody an id of their own and shares a few bodies, haircuts and bags among them", () => {
    const berlin = cityMap("berlin");
    for (const floor of [null, 0]) {
      const ids = hauptbahnhofCrowdPoses("berlin", berlin, floor === 0 ? "hauptbahnhof" : null, floor, 120, 5, 1, "detailed").map((pose) => pose.id);
      expect(new Set(ids).size).toBe(ids.length);
      const people = ids.map((id) => personOf(id, false)), parts = new Set(people.flatMap((p) => {
        const body = p.physique + p.presents, head = p.shape + p.presents;
        return [`body ${body} ${p.garment}`, `head ${head}`, `hair ${head} ${p.hair} ${p.hat}`,
          ...[`hat ${head} ${p.hat}`, `beard ${head} ${p.beard}`, `glasses ${p.glasses}`, `bag ${body} ${p.bag}`, `scarf ${body} ${p.garment} ${p.scarf}`]
            .filter((part) => !/(none|false)$/.test(part))];
      }));
      expect(parts.size, [...parts].join(", ")).toBeLessThanOrEqual(20);
      const robots = ids.map((id) => robotHardware(id)), shapes = new Set(robots.flatMap((r) =>
        [`body ${r.chassis}`, `head ${r.head}`, `ears ${r.head} ${r.ears}`, `face ${r.head} ${r.display} ${r.eye}`, `aerial ${r.aerial}`]));
      expect(shapes.size, [...shapes].join(", ")).toBeLessThanOrEqual(12);
      expect(new Set(people.map((p) => p.palette.join() + p.shirt)).size).toBeGreaterThan(people.length * 0.9);
    }
  });

  it("lights people by the hall lamps indoors and by the sky on the plaza", () => {
    const berlin = cityMap("berlin");
    const hall = hauptbahnhofCrowdPoses("berlin", berlin, null, null, 120, 5, 1, "detailed");
    const tief = hauptbahnhofCrowdPoses("berlin", berlin, "hauptbahnhof", 0, 120, 5, 1, "detailed");
    expect(tief.every((pose) => pose.windowLit)).toBe(true);
    const lit = hall.filter((pose) => pose.windowLit).length;
    expect(lit).toBeGreaterThan(40);
    expect(hall.length - lit).toBeGreaterThanOrEqual(8);
  });
});

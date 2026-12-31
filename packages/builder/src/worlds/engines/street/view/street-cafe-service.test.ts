import assert from "node:assert/strict";
import { test } from "vitest";
import { teamFields, type Person, type Society } from "@noopolis/model";
import { clearMindHomeSpots, noteMindControlled, type Anchor, type IndoorFoot, type Placed, type Point3 } from "../../../shared/layout/index.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { counterCafes, createCafeServices } from "./street-cafe-service.ts";

const person = (id: string, teamIds: string[], more: Partial<Person> = {}): Person =>
  ({ id, name: id, role: "", teamIds, tools: [], story: "", goal: "", instructions: "", ...more });
const society = (people: Person[]): Society => ({
  teams: [{ ...teamFields("cafe", "Cafe"), buildingUse: "cafe" }, { ...teamFields("desk", "Desk"), buildingUse: "office" },
    { ...teamFields("home", "Home"), groupType: "Household" }],
  people,
} as unknown as Society);
const crew = [person("crema", ["cafe"], { stationary: true }), person("max", ["home", "cafe"]), person("gus", ["home"])];

const inside = { id: "cafe", floor: 0 };
const indoor = (from?: { at: Point3 }, to?: { at: Point3 }): IndoorFoot => {
  const a = from!.at, b = to!.at, span = Math.hypot(b[0] - a[0], b[2] - a[2]), heading = Math.atan2(b[2] - a[2], b[0] - a[0]);
  const walk = (t: number) => ({ at: [a[0] + (b[0] - a[0]) * t, a[1], a[2] + (b[2] - a[2]) * t] as Point3, mode: "walk" as const, heading,
    stride: span * t, scale: .7, inside });
  return Object.assign(walk, { legs: [{ span }], observed: () => undefined });
};
const spots: Record<string, Placed> = {
  crema: { at: [0, 0, 0], inside, interiorScale: .7, indoor, seated: true },
  max: { at: [2.4, 0, 0], inside, interiorScale: .7, indoor, seated: true },
  gus: { at: [1, 0, 3], heading: Math.PI / 2, inside, interiorScale: .7, indoor },
  "cafe/guest": { at: [1, 0, 3], inside, interiorScale: .7, indoor },
};
const locate = (key: string | undefined, id: string): Anchor => key === "cafe" && spots[id] ? spots[id] : { offstage: true };
const pose = (id: string): StreetPose => ({ id, at: [...(spots[id]?.at ?? [9, 0, 9])], heading: 0, mode: "walk", seated: id !== "gus", inside });

/** An hour of frames at a tenth of a second, with Gus in from 100 s to 3000 s: what each frame drew. */
function hour(people: Person[], present: (id: string, t: number) => boolean) {
  const cafes = createCafeServices(society(people)), frames: { t: number; maker: StreetPose; runner: StreetPose; props: StreetPose[] }[] = [];
  for (let t = 0; t <= 3600; t += .1) {
    const agents = ["crema", "max", "gus"].map((id) => ({ id, place: present(id, t) ? "cafe" : "home", moving: false }));
    const poses = ["crema", "max", "gus"].map(pose);
    const props = cafes.frame(agents, poses, t, locate);
    frames.push({ t, maker: poses[0]!, runner: poses[1]!, props });
  }
  return frames;
}
const gusIn = (id: string, t: number): boolean => id !== "gus" || (t >= 100 && t < 3000);

test("only a cafe with a stationary maker and a walking runner runs a counter service", () => {
  assert.deepEqual(counterCafes(society(crew)), [{ place: "cafe", maker: "crema", runner: "max" }]);
  assert.deepEqual(counterCafes(society([person("kiosk", ["desk"], { stationary: true }), person("clerk", ["desk"])])), [], "a desk is no cafe");
  assert.deepEqual(counterCafes(society([crew[0]!, crew[2]!])), [], "nobody walks the room");
});

test("a mind directs its own shift and a seated mind does not automatically order coffee", ({ onTestFinished }) => {
  onTestFinished(() => { clearMindHomeSpots(); });
  const ids = crew.map(p => p.id), agents = ids.map(id => ({ id, place: "cafe" }));
  const service = createCafeServices(society(crew));
  for (const id of ["crema", "max"]) {
    noteMindControlled([id]);
    const body = ids.map(pose);
    const props = service.frame(agents, body, 0, locate);
    assert.deepEqual(body, ids.map(pose), "no scripted shift when " + id + " is making their own choices");
    assert.ok(props.every(p => p.vehicleModel === "till"));
  }
  noteMindControlled([]);
  service.frame(agents, ids.map(pose), 1, locate);
  noteMindControlled(["gus"]);
  for (let second = 2; second <= 90; second++) {
    const body = ids.map(pose);
    const props = service.frame(agents, body, second, locate);
    assert.ok(props.every(p => p.vehicleModel === "till"));
    assert.equal(body.find(p => p.id === "crema")?.["task"], 0);
    assert.ok(!body.find(p => p.id === "max")?.tray);
  }
});

test("the maker never leaves its post while it makes the drink, and the runner carries it to the table", () => {
  const frames = hour(crew, gusIn), tasks = new Set<number>();
  for (const { maker } of frames) {
    assert.deepEqual([maker.at?.[0], maker.at?.[2]], [0, 0], "the maker stays at the counter");
    assert.equal(maker.moving, false);
    assert.equal(maker.seated, false, "its live pose replaces the furnished figure");
    tasks.add(Number(maker["task"]));
  }
  assert.deepEqual([...tasks].sort(), [0, 1, 2, 3, 4, 5], "it grinds, tamps, pulls, steams and places the cup");
  const near = (p: StreetPose, x: number, z: number, r: number) => Math.hypot(p.at![0]! - x, p.at![2]! - z) < r;
  assert.ok(frames.some(({ runner }) => runner.moving && !near(runner, 2.4, 0, .5)), "the runner walks the room");
  assert.ok(frames.some(({ runner }) => near(runner, 1, 3, .4)), "the runner reaches Gus's table");
  const where = (model: string, key: string) => frames.find(({ props }) => props.some((p) => p.vehicleModel === model && p.id === "cafe/" + key))?.t;
  const pass = where("cup", "cup/gus"), sale = where("sale", "sale");
  const carried = frames.find(({ runner }) => runner.tray === "full")?.t, back = frames.find(({ runner }) => runner.tray === "empty")?.t;
  assert.ok(sale !== undefined && pass !== undefined && carried !== undefined, "a sale, a cup on the pass and a cup carried");
  assert.ok(sale < pass && pass < carried, "rung up, then made, then carried out");
  assert.ok(back !== undefined && back > carried, "the empty cup goes back on the tray");
  assert.ok(frames.every(({ runner, props }) => !runner.tray || props.every((p) => !p.id?.endsWith("/carried"))),
    "a carried cup rides on the runner's tray, never as a cup floating in front of them");
  assert.ok(frames.every(({ props }) => props.some((p) => p.vehicleModel === "till")), "the till stays on the counter");
  assert.ok(frames.at(-1)!.props.every((p) => p.id !== "cafe/cup/gus"), "the cup is cleared after Gus leaves");
});

test("without its runner the cafe serves nobody and the maker rests its arms", () => {
  const frames = hour(crew, (id, t) => id !== "max" && gusIn(id, t));
  assert.ok(frames.every(({ maker, props }) => maker["task"] === 0 && props.every((p) => p.vehicleModel === "till")));
});

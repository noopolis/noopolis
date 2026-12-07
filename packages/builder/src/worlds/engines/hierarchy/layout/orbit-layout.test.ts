import { test } from "vitest";
import assert from "node:assert/strict";
import { amsterdamAssembly, amsterdamGrid } from "../../../../simulation/catalog/index.ts";
import { teamFields, floorPoint, homeOrbit, projectOrbit } from "@noopolis/model";
import { landmarkKind, orbitScope } from "@noopolis/model";
import { orbitLayout, labelPriority, placeLabels } from "./orbit-layout.ts";

const must = <T>(value: T | undefined): T => {
  assert.ok(value !== undefined);
  return value;
};

test("the assembly opens on its five actual panels and reveals a district roster one level down", () => {
  const s = amsterdamAssembly(),
    overview = orbitScope(s);
  assert.deepEqual(
    overview.nodes.map((n) => n.id),
    s.teams.map((t) => t.id),
  );
  assert.equal(must(overview.nodes[0]).count, s.people.length);
  assert.ok(overview.nodes.slice(1).every((n) => n.type === "team" && (n.count ?? 0) >= 12));
  const branch = orbitScope(s, "centrum");
  assert.deepEqual(
    branch.trail.map((n) => n.id),
    [s.rootGroupId, "centrum"],
  );
  const people = branch.nodes.filter((n) => n.type === "person");
  assert.deepEqual(
    people.map((n) => n.node),
    s.people.filter((p) => p.teamIds.includes("centrum")),
  );
  for (const [w, h] of [
    [310, 220],
    [390, 516],
    [1000, 600],
  ] as const) {
    const expected = new Set(people.map((p) => p.id)),
      reached: string[] = [];
    const { pages } = orbitLayout(branch, w, h);
    for (let page = 0; page < pages; page++)
      reached.push(
        ...orbitLayout(branch, w, h, page)
          .points.slice(1)
          .map((p) => p.id),
      );
    assert.deepEqual(new Set(reached), expected);
    assert.equal(reached.length, expected.size);
  }
});

test("societies, parent companies, schools, workplaces, families and people have distinct forms", () => {
  const s = amsterdamGrid(),
    get = (id: string) => must(s.teams.find((n) => n.id === id));
  assert.equal(must(orbitScope(s).nodes[0]).type, "society");
  assert.equal(landmarkKind(s, get("de-wallen")), "district");
  assert.equal(landmarkKind(s, get("jordaan-school")), "school");
  assert.equal(landmarkKind(s, { ...get("jordaan-school"), mapSymbol: undefined }), "office", "a name never makes a school");
  assert.equal(landmarkKind(s, get("zeedijk-press")), "office");
  assert.equal(landmarkKind(s, get("home-de-vries")), "house");
  assert.equal(landmarkKind(s, must(s.people[0])), "person");
  assert.equal(landmarkKind(s, { ...get("de-wallen"), groupType: "Organization" }), "campus");
  assert.equal(orbitScope(s, "zeedijk-press").nodes.length, s.people.filter((p) => p.teamIds.includes("zeedijk-press")).length + 1);
});

test("a small organization shows shared people once and a large direct roster opens as a group", () => {
  const small = amsterdamAssembly(1),
    second = { ...teamFields("other", "Other", small.rootGroupId), groupType: "Team" };
  small.people = small.people.slice(0, 2);
  small.teams.push(second);
  const first = must(small.people[0]);
  first.teamIds.push("other");
  const view = orbitScope(small);
  assert.equal(view.nodes.filter((n) => n.type === "person").length, 2);
  assert.deepEqual(
    view.links.filter((l) => l.to === first.id).map((l) => l.from),
    ["de-wallen", "other"],
  );
  const s = amsterdamAssembly();
  const root = must(s.rootGroupId);
  s.people.forEach((p) => (p.teamIds = [root]));
  s.teams = s.teams.slice(0, 1);
  assert.deepEqual(
    orbitScope(s).nodes.map((n) => n.type),
    ["office", "members"],
  );
  assert.equal(orbitScope(s, root, true).nodes.length, s.people.length + 1);
});

test("the home camera fits the floor, and labels give the clearer location priority", () => {
  for (const [x, y] of [
    [0, 0],
    [-115, -48],
    [82, 31],
  ] as const) {
    const p = projectOrbit(floorPoint(x, y), homeOrbit.yaw, homeOrbit.tilt);
    assert.ok(Math.abs(x - p.x) < 0.001 && Math.abs(y - p.y) < 0.001);
  }
  const center = {
    id: "center",
    x: 180,
    y: 110,
    z: 20,
    body: { x: 175, y: 105, w: 10, h: 10 },
    labelWidth: 65,
    labelHeight: 20,
  };
  const edge = { ...center, id: "edge", x: 13, body: { x: 8, y: 105, w: 10, h: 10 } };
  const near = { ...center, id: "near", z: 92 };
  assert.ok(labelPriority(center, 360, 220) > labelPriority(edge, 360, 220));
  assert.ok(labelPriority(near, 360, 220) > labelPriority(center, 360, 220));
  assert.equal([...placeLabels([edge, center, near], 360, 220).keys()][0], "near");
  assert.equal(placeLabels([{ ...center, x: -60 }], 360, 220).size, 0);
});

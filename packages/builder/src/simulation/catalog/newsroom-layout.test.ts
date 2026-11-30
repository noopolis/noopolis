import { test } from "vitest";
import assert from "node:assert/strict";
import { emptySociety, teamFields, validateSociety } from "@noopolis/model";
import { absolute, buildScene, moveFrame, port, savedPosition, TILE } from "@noopolis/model";
import type { CanvasBox, CanvasFrame, Point, Society } from "@noopolis/model";
import { labelPosition, reserveRoute, wireObstacles, wireRoute } from "../../workbench/editor/index.ts";
import { presets } from "./presets.ts";
import { captureTemplate, placeTemplate, templateProject } from "./templates.ts";
import { at, frameIn, must } from "./catalog-test-support.ts";

interface Box { l: number; r: number; t: number; b: number }
interface Segment { horizontal: boolean; at: number; start: number; end: number }
interface LabelBox { left: number; right: number; top: number; bottom: number }

function newsroom(): Society {
  const p = structuredClone(must(presets.find((p) => p.id === "preset-local-newsroom")));
  return { ...templateProject(p), id: "old-society", description: "" };
}
function enclosed(parent: CanvasFrame, child: CanvasBox) {
  const p = absolute(parent),
    c = absolute(child);
  assert.ok(c.x > p.x && c.y >= p.y + parent.childTop && c.x + child.w < p.x + parent.w && c.y + child.h < p.y + parent.h);
}
const box = (scene: { byId: Map<string, CanvasBox> }, id: string): CanvasBox => must(scene.byId.get(id), id);
test("previously saved flat group positions become nested at every level without changing the source", () => {
  const s = newsroom();
  const org = at(s.teams, 0), desk = at(s.teams, 1), field = at(s.teams, 2);
  org.position = { x: 1600, y: -50 };
  desk.position = { x: 1370, y: 132 };
  field.position = { x: 1830, y: 132 };
  const umbrella = { ...teamFields("cooperative", "Cooperative"), position: { x: -400, y: 230 } };
  org.parentId = umbrella.id;
  s.teams = [field, desk, org, umbrella];
  const before = structuredClone(s),
    scene = buildScene(s);
  const root = frameIn(scene, "cooperative"),
    paper = frameIn(scene, org.id),
    editorial = box(scene, desk.id);
  enclosed(root, paper);
  enclosed(paper, editorial);
  enclosed(paper, box(scene, field.id));
  assert.ok(absolute(editorial).x < absolute(box(scene, field.id)).x);
  assert.deepEqual(s, before);
  const reporter = box(scene, "ben"),
    previous = absolute(reporter);
  moveFrame(root, root.x + 63, root.y - 82);
  assert.deepEqual(absolute(reporter), { x: previous.x + 63, y: previous.y - 82 });
  umbrella.position = savedPosition(root);
  assert.deepEqual(absolute(box(buildScene(s, "field-reporting"), "ben")), absolute(reporter));
  const copy = emptySociety("Copy"),
    id = placeTemplate(copy, captureTemplate(s, umbrella));
  const copied = buildScene(copy);
  const nested = must(copied.frames.find((f) => f.node?.name === org.name));
  enclosed(frameIn(copied, id), nested);
  for (const child of nested.children) enclosed(nested, child);
  assert.doesNotThrow(() => validateSociety(copy));
});

const xy = (a: Point, b: Point) => [a.x, a.y, b.x, b.y];
function intersects(a: Point, b: Point, box: Box) {
  return (
    Math.min(a.x, b.x) < box.r && Math.max(a.x, b.x) > box.l && Math.min(a.y, b.y) < box.b && Math.max(a.y, b.y) > box.t
  );
}
test("newsroom ties and labels clear other people, including a direct Ben to Mara tie", () => {
  const s = newsroom();
  s.relations.push({ id: "direct", from: "ben", to: "mara", type: "Files to", note: "" });
  const scene = buildScene(s),
    obstacles = wireObstacles(scene),
    used: Segment[] = [],
    labels: LabelBox[] = [];
  for (const edge of scene.edges) {
    const rel = must(edge.rel);
    const points: Point[] = wireRoute(edge, obstacles, used);
    const last = at(points, -1);
    assert.deepEqual(points[0], port(edge.a, "out", edge.startSide));
    assert.deepEqual(last, port(edge.b, "in", edge.endSide));
    const len = points.slice(1).reduce((n, p, i) => n + Math.abs(p.x - at(points, i).x) + Math.abs(p.y - at(points, i).y), 0);
    if (["sources", "file"].includes(rel.id)) {
      assert.equal(points.length, 2);
      assert.equal(len, Math.abs(at(points, 0).x - last.x));
      assert.equal(edge.startSide, "left");
    }
    const label: { box: LabelBox } = must(labelPosition(points, rel.type.length * 6 + 20, 18, obstacles.blocks, labels));
    for (const actor of scene.actors) {
      const corner = absolute(actor),
        l = corner.x + (actor.w - TILE.portrait) / 2,
        t = corner.y;
      const boxes: Box[] = [
        { l, r: l + TILE.portrait, t, b: t + TILE.portrait },
        { l: corner.x + 4, r: corner.x + actor.w - 4, t: t + TILE.portrait + 7, b: t + actor.h - 2 },
      ];
      for (const box of boxes) {
        assert.ok(
          label.box.right <= box.l || label.box.left >= box.r || label.box.bottom <= box.t || label.box.top >= box.b,
        );
        for (let i = 1; i < points.length; i++) {
          const a = at(points, i - 1),
            b = at(points, i);
          assert.ok(a.x === b.x || a.y === b.y);
          assert.equal(intersects(a, b, box), false, rel.id + " crosses " + actor.id + " at " + xy(a, b));
        }
      }
    }
    reserveRoute(points, used);
  }
  for (let i = 0; i < labels.length; i++)
    for (const b of labels.slice(i + 1)) {
      const a = at(labels, i);
      assert.ok(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
    }
});

test("a tie between two groups goes around the full height of an unrelated group", () => {
  const s = emptySociety("Across town");
  const from = teamFields("from", "From");
  const wall = teamFields("wall", "Intervening group");
  const to = teamFields("to", "To");
  from.position = { x: 0, y: 0 };
  wall.position = { x: 450, y: -250 };
  to.position = { x: 940, y: 0 };
  s.teams = [from, wall, to];
  s.people = newsroom().people.map((p) => ({ ...p, teamIds: [wall.id] }));
  s.relations = [{ id: "across", from: from.id, to: to.id, type: "Consults", note: "" }];
  const scene = buildScene(s),
    f = box(scene, wall.id);
  const points: Point[] = wireRoute(at(scene.edges, 0), wireObstacles(scene));
  const bounds = { l: f.x, r: f.x + f.w, t: f.y, b: f.y + f.h };
  for (let i = 1; i < points.length; i++) assert.equal(intersects(at(points, i - 1), at(points, i), bounds), false);
});

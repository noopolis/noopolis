import assert from "node:assert/strict";
import { test } from "vitest";
import { applyBlueprint } from "@noopolis/model";
import { canalWard } from "../../../../simulation/catalog/index.ts";
import { cityLayout } from "../../../shared/layout/city-layout.ts";
import { alleyWidth, cornerInset } from "../../../shared/layout/canal-frontage.ts";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { drawCanalParcel } from "./canal-parcel-art.ts";
import { neighborhoodScene } from "./street-models.ts";
import { drawn } from "./street-scene.ts";

const art = { architecture: "amsterdam", roofName() { }, boardName() { }, parkName() { } };
const near = (a: number, b: number) => Math.abs(a - b) < 1e-7;

test.each([6, 50])("Ward %i renders a closed street wall up to each corner and leaves every alley open", count => {
  const project = canalWard(count);
  applyBlueprint(project, project, "amsterdam");
  const layout = cityLayout(project);
  const scene = neighborhoodScene(project, false, false, art);
  assert.deepEqual(new Set(scene.buildings.keys()), new Set(layout.places.keys()));

  // Read actual unowned masonry from the rendered scene, independently of
  // the packing algorithm. An omitted or overlapping infill shell fails here.
  const walls = scene.mesh.faces.filter(f => !f.owner && f.points.length === 4 &&
    f.points.every(p => near(p[2]!, f.points[0]![2]!)) &&
    near(Math.min(...f.points.map(p => p[1]!)), .275) && Math.max(...f.points.map(p => p[1]!)) > 2.5);
  for (const block of layout.blocks) {
    const { left, right, fronts } = block.canalBlock!;
    for (const { side, facade, alleyX } of fronts) {
      const row = walls.filter(f => near(f.points[0]![2]!, facade)).map(f => f.points.map(p => p[0]!))
        .map(xs => [Math.min(...xs), Math.max(...xs)] as const)
        .filter(([a, b]) => a >= left + cornerInset - 1e-7 && b <= right - cornerInset + 1e-7);
      assert.ok(row.length > 0, "decorative masonry is present on every occupied quay");
      const spans = [...row, [alleyX - alleyWidth / 2, alleyX + alleyWidth / 2]];
      for (const place of [...block.homes, ...block.civic].filter(p => p.side === side)) {
        const { width } = place.shell!;
        spans.push([place.x - width / 2, place.x + width / 2]);
        assert.ok(row.every(([a, b]) => place.entrance![0] < a || place.entrance![0] > b));
      }
      let edge = left + cornerInset;
      for (const [a, b] of spans.sort((a, b) => a[0]! - b[0]!)) {
        assert.ok(near(a!, edge), "occupied and decorative lots meet at " + edge);
        edge = b!;
      }
      assert.ok(near(edge, right - cornerInset));
    }
  }
});

test("Dutch civic models dress fixed doorways and roof envelopes", () => {
  const project = canalWard(6);
  applyBlueprint(project, project, "amsterdam");
  const p = drawn(cityLayout(project).blocks[0]!.civic[0]!);
  const uses = ["cafe", "restaurant", "market", "school", "library", "museum", "temple", "city-hall"] as const;
  const styles = {
    ...art, places: {
      temple: { model: "spire-temple" as const, name: "Kerk" },
      "city-hall": { model: "clock-tower-hall" as const, name: "Stadhuis" },
    }
  };
  for (const use of uses) {
    const m = citySolids();
    const parcel = { ...p, kind: use === "school" ? "school" : "office", use, shell: { ...p.shell } };
    drawCanalParcel(m, parcel, styles);
    assert.deepEqual(parcel.entrance, p.entrance);
    const owner = m.owners.get(p.id)!;
    assert.ok(owner.max[1]! <= p.shell.base + p.shell.height + 1e-7);
    const palette = new Set(owner.faces.map(f => f.paint.css));
    if (["cafe", "restaurant", "market"].includes(use)) assert.ok(palette.has("rgb(127,65,60)"), "striped awning");
    if (["school", "library", "museum", "temple", "city-hall"].includes(use))
      assert.ok(palette.has("rgb(246,236,208)"), "clock face");
  }
});

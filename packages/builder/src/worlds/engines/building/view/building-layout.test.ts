import assert from "node:assert/strict";
import { test } from "vitest";
import { sceneKind } from "@noopolis/model";
import { buildingLayout } from "../../../shared/layout/building-layout.ts";
import { buildingMesh } from "../../../shared/three/building-mesh.ts";
import { summitScene } from "./summit-scene.ts";
import { sceneCamera as cityCamera } from "../../../shared/layout/scene-camera.ts";
import { placeAt } from "../../../shared/view/scene-picking.ts";
import { summitWorld, evianReplay } from "../../../../simulation/summit/index.ts";
import { projectFromTemplate, registryTemplate } from "../../../../simulation/catalog/index.ts";
import { amsterdamAssembly, gridSociety } from "../../../../simulation/cities/index.ts";
import type { Bounds, CameraPose, Point } from "../../../shared/layout/scene-camera.ts";
import type { PickMesh } from "../../../shared/view/scene-picking.ts";
import { must } from "../../../shared/layout/layout-test-support.ts";

interface Staged { bounds: Bounds; height: number; mesh: PickMesh }

test("the lower and upper runs of the stairs pick the adjoining storeys in stacked and exploded buildings",()=>{
  // Add five extra panels so the assembly spans three storeys (capacity 6 rooms per floor).
  const assembly = amsterdamAssembly();
  const extraPanels = assembly.teams.filter(t => t.parentId === "amsterdam-assembly").slice(0, 5);
  for (const panel of extraPanels) {
    const id = panel.id + "-annex";
    assembly.teams.push({ ...panel, id, name: panel.name + " Annex" });
    for (const p of assembly.people.filter(m => m.teamIds.includes(panel.id)))
      assembly.people.push({ ...p, id: p.id + "-annex", teamIds: [id] });
  }
  const office=buildingMesh(buildingLayout(assembly),1,0,true);
  const summit=summitScene(buildingLayout(summitWorld("G20")),0,true,false);
  const floors: [Staged, { at: Point }][] = [[office, must(office.stairs)], [summit, must(must(summit.levels[1]).stairs)]];
  for (const [scene,stairs] of floors) {
    const view=cityCamera(scene.bounds,scene.height,{zoom:1,orbitPan:{x:0,y:0}} as CameraPose,800,600,true);
    const sides: [number, number][] = [[-.56,0],[.56,2]];
    for (const [offset,expected] of sides) {
      const [x=0,y=0,z=0]=stairs.at, at=view.project([x+offset,y,z]);
      assert.equal(placeAt(scene.mesh,view,at.x,at.y),"@stairs/"+expected);
    }
  }
});

test("saved summit societies have real delegation rooms even after renaming", () => {
  const forums: ["G7" | "G20", number, number][] = [
    ["G7", 8, 9],
    ["G20", 21, 23],
  ];
  for (const [forum, delegates, people] of forums) {
    const s = summitWorld(forum);
    for (const g of s.teams) delete g.summitRole;
    s.name = "Forum";
    s.id = "saved-copy";
    assert.equal(sceneKind(s), "summit");
    // Without an explicit skin, sceneKind never guesses summit from team contents (b75f3a1).
    const plain = { ...s };
    delete plain.sceneRenderer;
    assert.equal(sceneKind(plain), "hierarchy");
    const b = buildingLayout(s);
    assert.equal(b.rooms.length, delegates);
    assert.equal(b.rooms.flatMap((r) => r.people).length, people);
    assert.equal(must(b.rooms.find((r) => r.name === "European Union")).people.length, 2);
    assert.ok(b.rooms.every((r) => s.teams.some((t) => t.id === r.groupId && t.name === r.name)));
    assert.equal(b.floors.length, forum === "G7" ? 1 : 3);
  }
  const replay = evianReplay();
  // Évian is a street city that hosts the summit, so the replay wears the evian skin, not the summit building skin.
  assert.equal(sceneKind(replay), "evian");
  const venue = buildingLayout(replay);
  assert.equal(venue.rooms.filter((r) => r.delegation).length, 8);
  assert.deepEqual(must(venue.rooms.find((r) => r.groupId === "commission-canada")).parents, ["Canada"]);
  assert.deepEqual(
    new Set(buildingLayout(replay).rooms.flatMap((r) => r.people.map((p) => p.id))),
    new Set(replay.people.map((p) => p.id)),
  );
  assert.equal(sceneKind(gridSociety(3)), "city");
});

test("one building fits every member and nested department, including a shared employee", () => {
  const s = { ...projectFromTemplate(registryTemplate("organization/amsterdam-assembly")), sceneRenderer: "building", worldLayout: "building" };
  assert.equal(sceneKind(s), "building");
  must(s.people[0]).teamIds.push(must(must(s.people.at(-1)).teamIds[0]));
  const b = buildingLayout(s);
  assert.ok(b.floors.length > 1);
  const roster = b.rooms.flatMap((r) => r.people.map((p) => p.id));
  assert.equal(roster.length, s.people.length);
  assert.equal(new Set(roster).size, s.people.length);
  assert.ok(b.floors.every((f) => f.length && f.every((r) => r.people.length <= 8)));
  assert.equal(new Set(b.rooms.map((r) => r.groupId)).size, 8);
});

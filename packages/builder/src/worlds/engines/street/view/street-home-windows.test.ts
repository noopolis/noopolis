import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { streetLocator, streetNavigation } from "../../../shared/layout/index.ts";
import { loadStreetData, streetContext } from "../layout/street-paths-context.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { homeWindows } from "./street-home-windows.ts";

test("Mara and Julián open their living room window to clap at 21:00, then shut it", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, home = city.places.get("home-mara-julian")!;
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
  const at = (minute: number): StreetPose[] => home.members.map((person) => {
    const spot = locate.houseSpot(home.id, person.id, minute)!;
    return { id: person.id, at: spot.at, heading: spot.heading, mode: "walk", posture: "standing", moving: false, offstage: false, rest: spot.rest };
  });
  // Frames half a second apart: indoors, then at the sill (from 20:53), then gone in again.
  const windows = homeWindows(project), t = 20 * 60 * 60 + 53 * 60, before = at(20 * 60 + 40), out = at(21 * 60 + 1), after = at(21 * 60 + 30);
  assert.ok(out.every((p) => (p["rest"] as { sill?: number }).sill! > 0), "leaning out over the sill");
  assert.equal(windows.poses(before, t).length, 0, "shut before the applause");
  // Arriving at the sill, the window swings open over a second.
  const opening = windows.poses(out, t + .5), open = windows.poses(out, t + 1.5);
  assert.ok(opening.length >= 2 && opening.every((leaf) => String(leaf.vehicleModel).startsWith("window-leaf")));
  assert.notDeepEqual(opening.map((leaf) => leaf.heading), open.map((leaf) => leaf.heading), "swinging open");
  assert.equal(open.length, opening.length);
  // Each leaf hangs by a window of their building, within reach of someone at the sill.
  for (const leaf of open) assert.ok(out.some((p) => Math.hypot((leaf.at?.[0] ?? 0) - p.at![0]!, (leaf.at?.[2] ?? 0) - p.at![2]!) < 1.2));
  // With the walls up the street sees it as a neighbour's: the pane drawn in the home's solids left out, the lit room
  // behind it and the two of them at the sill; with the flat cut open, its own walls lift and only the leaves show.
  const up = windows.wallsUp(undefined), glass = new Set(city.mesh.faces.flatMap((face) => face.figure?.startsWith("glass:home-mara-julian:") ? [face.figure] : []));
  assert.ok(up.shut.size >= 1 && [...up.shut].every((figure) => glass.has(figure)), "each open window's own pane is left out");
  assert.deepEqual(up.props.map((p) => p.vehicleModel), [...up.shut].map(() => "window-room"));
  assert.deepEqual(up.people.map((p) => [p.id, p.inside]), [["mara", undefined], ["julian", undefined]]);
  const cut = windows.wallsUp({ id: home.id, amount: 1 });
  assert.deepEqual([cut.shut.size, cut.props.length, cut.people.length], [0, 0, 0]);
  // Once they have gone in, it shuts over a second and is gone.
  assert.equal(windows.poses(after, t + 2).length, open.length, "shutting");
  assert.equal(windows.poses(after, t + 3).length, 0, "shut after");
}, 120_000);

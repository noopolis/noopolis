import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "vitest";
import { AWNING_CLOTHS, type Point2 } from "../../../shared/layout/index.ts";
import { SURVEY_OBJECTS, type CitySurveyTileFile } from "../layout/city-map-survey.ts";
import { packAwning, packSeats, unpackAwning, unpackSeats } from "../layout/pavement-life.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { drawPavementLife } from "./pavement-life.ts";

const HOME = path.resolve(import.meta.dirname, "../../../../../../registry/cities/berlin/street");

test("a table, a board and an awning keep what the bake packs", () => {
  assert.deepEqual(unpackSeats(packSeats(5, 1410)), { look: 5, closes: 1410 });
  const awning = { cloth: 4, striped: true, wide: 12.35, high: 3.41 };
  assert.deepEqual(unpackAwning(packAwning(awning)), awning);
});

test("a place's furniture shows in the Detailed look only, with the time it closes", () => {
  const sink = new BackdropSink(1 << 10, "berlin"), at: Point2 = [1, 1];
  drawPavementLife(sink, { kind: "table", at, yaw: 0, detail: packSeats(0, 1320) });
  drawPavementLife(sink, { kind: "awning", at, yaw: 0, detail: packAwning({ cloth: 0, striped: false, wide: 9, high: 3.4 }) });
  const [table, ...awning] = sink.props;
  assert.equal(table?.closes, 1320);
  assert.ok(sink.props.every(({ look, rigid }) => look === "detailed" && rigid));
  // A wide awning is several pieces side by side.
  assert.deepEqual(awning.map(({ widthScale }) => widthScale), [3, 3, 3]);
  assert.ok(Math.abs(awning.reduce((sum, { at: [x] }) => sum + x, 0) / 3 - 1) < 1e-9);
});

test("Berlin's tables keep clear of each other and of what the survey found", () => {
  const kinds = { table: 0, menu: 0, awning: 0 };
  for (const name of readdirSync(HOME)) {
    if (name.startsWith("far")) continue;
    const objects = (JSON.parse(readFileSync(path.join(HOME, name), "utf8")) as CitySurveyTileFile).o ?? [];
    const solid = objects.filter(([kind = 0]) => !["manhole", "gully", "lamp-wall", "cycle-field", "sign", "name", "awning"].includes(SURVEY_OBJECTS[kind]!));
    for (const [kind = 0, x = 0, z = 0, yaw = 0, detail = 0] of objects) {
      const what = SURVEY_OBJECTS[kind]!;
      if (!(what in kinds)) continue;
      kinds[what as keyof typeof kinds]++;
      if (what === "awning") { const { cloth, wide, high } = unpackAwning(detail); assert.ok(cloth < AWNING_CLOTHS.length && wide > 1 && high > 2.2 && high < 5); }
      if (what !== "table") continue;
      const c = Math.cos(yaw / 1000), s = Math.sin(yaw / 1000);
      // No middle of another thing within the table, its chairs, or the metre and a half before them, where only a second row stands.
      for (const [other = 0, ox = 0, oz = 0] of solid) {
        const u = c * (ox - x) + s * (oz - z), v = c * (oz - z) - s * (ox - x);
        if (u || v) assert.ok(Math.abs(u) > 80 || v < -38 || v > (SURVEY_OBJECTS[other] === "table" ? 110 : 185), name + " " + [x, z, ox, oz].join());
      }
    }
  }
  assert.ok(kinds.table > 1500 && kinds.menu > 400 && kinds.awning > 500);
});

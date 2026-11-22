import assert from "node:assert/strict";
import test from "node:test";
import { presets } from "../src/presets.js";
import { roomWorkstations } from "./newsroom-model.js";

test("each seated newsroom robot looks across its keyboard at the front of its monitor", () => {
  const newsroom = presets.find((p) => p.id === "preset-local-newsroom");
  const rooms = newsroom.teams.filter((t) => t.parentId === newsroom.root);
  const checked = [];
  for (const [i, room] of rooms.entries()) {
    const stations = [];
    let station, furniture;
    const kit = {
      tag(id) {
        furniture = id === room.id;
        if (furniture) stations.push((station = { boxes: [] }));
        else station.person = id;
      },
      box(x, y, z, w, h, d) {
        if (furniture) station.boxes.push({ x, y, z, w, h, d });
      },
      panel(x, y, z, w, h, paint, yaw = 0) {
        station.face = { x, y, z, yaw };
      },
      tube() {},
      leaf() {},
    };
    const members = roomWorkstations(kit, room, i, newsroom.people);
    for (const { person, face, boxes } of stations) {
      const member = members.find((m) => m.id === person);
      const surface = boxes.reduce((a, b) => (a.w > b.w ? a : b));
      const keyboard = boxes.find((b) => b.y > surface.y && b.h < 0.04 && b.w > 0.5);
      const [display, housing] = boxes.filter((b) => b.y > 1.3 && b.w > 0.6).sort((a, b) => a.d - b.d);
      const seat = boxes.find((b) => b.y < surface.y && b.w > 0.6 && b.d > 0.5);
      const back = boxes.find((b) => b.w > 0.6 && b.h > 0.4 && b.y <= surface.y);
      assert.equal(Math.cos(face.yaw), 1, member.name + " keeps facing forward");
      assert.ok(back.z < seat.z && seat.z < face.z, member.name + " sits against the chair back");
      assert.ok(face.z < keyboard.z && keyboard.z < display.z, member.name + " faces the keyboard and screen");
      assert.ok(display.z < housing.z, member.name + " sees the lit side of the monitor");
      assert.ok(Math.abs(face.x - display.x) < display.w / 2 && Math.abs(face.y - display.y) < display.h / 2);
      assert.ok(
        Math.abs(keyboard.z - surface.z) < surface.d / 2 && Math.abs(display.z - surface.z) < surface.d / 2,
      );
      assert.deepEqual([member.at[0], member.at[2]], [seat.x, seat.z]);
      checked.push(person);
    }
  }
  assert.deepEqual(checked.sort(), newsroom.people.map((p) => p.id).sort());
});

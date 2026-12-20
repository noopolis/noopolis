import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { LinkDelivery } from "../../simulation/live/index.ts";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { cityCoordinates } from "../../worlds/contract/index.ts";
import { degrees, linkDistance, linkMarks, linkMoment, windFrom, type LinkStatus } from "./link-sheet-model.ts";

const at = (sourceTick: number, minute: number, temperature: number): LinkDelivery => ({ rule: "link_w_t" + sourceTick, sourceTick, minute, values: { temperature, weather_direction: 45 } });
// Amsterdam starts at 02:29:45 at 0.25 minutes a tick: updates at the start, 03:00 and 04:00.
const sent = [at(0, 0, 13.6), at(121, 30.25, 14.2), at(361, 90.25, 15)];

describe("Linked simulations sheet", () => {
  test("names the update sent last and next on the sender's clock", () => {
    assert.deepEqual(linkMoment(sent, 149.75, 0), { last: sent[0], lastAt: "02:29", next: sent[1], nextAt: "03:00" });
    assert.deepEqual(linkMoment(sent, 149.75, 120)?.lastAt, "02:29");
    assert.deepEqual(linkMoment(sent, 149.75, 121), { last: sent[1], lastAt: "03:00", next: sent[2], nextAt: "04:00" });
    // Past the covered days, the last update stays and none follows.
    assert.deepEqual(linkMoment(sent, 149.75, 9999), { last: sent[2], lastAt: "04:00" });
    assert.equal(linkMoment([], 0, 0), undefined);
  });
  test("words an update's wind by where it comes from and its temperature in whole degrees", () => {
    // The weather model's direction is where the wind blows to: towards the northeast is a southwest wind.
    assert.equal(windFrom({ weather_direction: 45 }), "Southwest");
    assert.equal(windFrom({ weather_direction: -90 }), "East");
    assert.equal(windFrom({ weather_direction: 480 }), "Northwest");
    assert.equal(windFrom({}), undefined);
    assert.equal(degrees({ temperature: 13.6 }), "14 C");
    assert.equal(degrees({ temperature: -0.4 }), "0 C");
  });
  test("measures a link from the two cities' own map origins: Amsterdam's Dam to Berlin is 576 km east", () => {
    const at = (id: string) => cityCoordinates(validateSociety(registryDocument("society/" + id)))!;
    const amsterdam = at("amsterdam"), berlin = at("berlin");
    assert.deepEqual(amsterdam, [52.3731, 4.8929]);
    assert.deepEqual(berlin, [52.5186, 13.3982]);
    const there = linkDistance(amsterdam, berlin), back = linkDistance(berlin, amsterdam);
    assert.deepEqual([there.km, there.compass, back.km, back.compass], [576, "E", 576, "W"]);
    // The great circle leaves a little north of east and comes back a little north of west.
    assert.ok(there.bearing > 80 && there.bearing < 90, String(there.bearing));
    assert.ok(back.bearing > 265 && back.bearing < 275, String(back.bearing));
    assert.deepEqual(linkDistance([52, 4], [51, 4]), { km: 111, bearing: 180, compass: "S" });
  });
  test("map marks say a link delivers only when it does, and name no update time", () => {
    const ends = (status: LinkStatus, sends = true) => linkMarks({ here: "Amsterdam", other: "Berlin", sends, every: 60, status }, [52.3731, 4.8929], [52.5186, 13.3982])!;
    const active = ends("active");
    assert.deepEqual([active.here, active.link, active.away.title], [{ title: "Amsterdam (This city)", detail: "Sends weather · Hourly" },
      { title: "Link active · Hourly", detail: "One-way weather · Separate memories" }, "Berlin · 576 km E (Linked)"]);
    assert.equal(ends("active", false).here.detail, "Receives weather · Hourly");
    for (const status of ["pending", "paused"] as const) {
      const text = JSON.stringify(ends(status));
      assert.doesNotMatch(text, /Link active|Sends weather|Receives weather/, status);
    }
    assert.equal(ends("pending").link.title, "Link pending · Not approved");
    assert.equal(ends("pending").here.detail, "Waiting for Berlin to accept");
    for (const status of ["active", "pending", "paused"] as const) assert.doesNotMatch(JSON.stringify(ends(status)), /\d{1,2}:\d{2}/);
    assert.equal(linkMarks({ here: "A", other: "B", sends: true, every: 60, status: "active" }, null, [1, 2]), null);
  });
});

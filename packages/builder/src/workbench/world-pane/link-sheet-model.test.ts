import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { LinkDelivery } from "../../simulation/live/index.ts";
import { degrees, linkMoment, windFrom } from "./link-sheet-model.ts";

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
});

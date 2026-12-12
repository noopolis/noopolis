import assert from "node:assert/strict";
import { test } from "vitest";
import { addDays, applauseCustoms, applauseNear, applausesOn, sceneDate, weekdayOfDate, type ApplausePlace } from "./public-applause.ts";

const almagro: ApplausePlace = { timeZone: "America/Argentina/Buenos_Aires", city: "buenos-aires-almagro" };
const london: ApplausePlace = { timeZone: "Europe/London", city: "london" };
const at = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const ids = (place: ApplausePlace, date: string): string[] => applausesOn(place, date).map((o) => o.custom.id);

test("every custom is well formed and cites its sources", () => {
  const customs = applauseCustoms();
  assert.ok(customs.length >= 8);
  assert.equal(new Set(customs.map((c) => c.id)).size, customs.length);
  for (const c of customs) {
    assert.ok(c.from <= c.to, c.id);
    assert.ok(c.sources.length >= 1 && c.sources.every((s) => s.url.startsWith("https://")), c.id);
  }
});

test("dates and weekdays", () => {
  assert.equal(weekdayOfDate("2020-03-25"), "wed");
  assert.equal(weekdayOfDate("2020-03-19"), "thu");
  assert.equal(addDays("2020-03-31", 1), "2020-04-01");
  assert.equal(addDays("2020-03-01", -1), "2020-02-29");
  assert.equal(sceneDate("2020-03-25", 7), "2020-04-01");
  assert.equal(sceneDate(undefined, 3), undefined);
  assert.equal(sceneDate("25/03/2020"), undefined);
});

test("Buenos Aires claps at 21:00 every night from 19 March to 21 May 2020, never outside", () => {
  for (const date of ["2020-03-19", "2020-03-25", "2020-04-12", "2020-05-21"]) assert.deepEqual(ids(almagro, date), ["ar-aplauso-21"], date);
  for (const date of ["2020-03-18", "2020-05-22", "2019-03-25", "2021-03-25"]) assert.deepEqual(ids(almagro, date), [], date);
  const [night] = applausesOn(almagro, "2020-03-25");
  assert.equal(night?.start, at("21:00"));
  assert.ok(applauseNear(almagro, "2020-03-25", at("21:01")));
  assert.equal(applauseNear(almagro, "2020-03-25", at("20:00")), undefined, "not at 20:00");
  assert.equal(applauseNear(almagro, "2020-03-25", at("21:30")), undefined);
  assert.ok(applauseNear(almagro, "2020-03-25", at("20:58"), 3), "a margin reaches just before");
});

test("the United Kingdom claps on Thursdays at 20:00 only, 26 March to 28 May 2020", () => {
  assert.deepEqual(ids(london, "2020-03-26"), ["uk-clap-for-carers"]);
  assert.deepEqual(ids(london, "2020-05-28"), ["uk-clap-for-carers"]);
  assert.deepEqual(ids(london, "2020-03-27"), [], "a Friday");
  assert.deepEqual(ids(london, "2020-03-19"), [], "a Thursday before it began");
  assert.deepEqual(ids(london, "2020-06-04"), [], "a Thursday after it ended");
  assert.equal(applausesOn(london, "2020-04-02")[0]?.start, at("20:00"));
});

test("each place keeps its own hour", () => {
  const hour = (place: ApplausePlace, date: string): number | undefined => applausesOn(place, date)[0]?.start;
  assert.equal(hour({ timeZone: "Europe/Madrid" }, "2020-03-14"), at("22:00"), "Spain's first night");
  assert.equal(hour({ timeZone: "Europe/Madrid" }, "2020-03-20"), at("20:00"));
  assert.deepEqual(applausesOn({ timeZone: "Europe/Rome" }, "2020-03-14").map((o) => o.custom.at), ["12:00", "18:00"]);
  assert.ok(applausesOn({ timeZone: "Europe/Rome" }, "2020-03-20")[0]?.custom.styles.includes("singing"));
  assert.equal(hour({ timeZone: "America/New_York", city: "new-york" }, "2020-04-10"), at("19:00"));
  assert.equal(hour({ timeZone: "Europe/Paris", city: "paris" }, "2020-04-10"), at("20:00"));
  assert.equal(hour({ timeZone: "Europe/Amsterdam", city: "amsterdam" }, "2020-03-17"), at("20:00"));
  assert.equal(hour({ timeZone: "Europe/Amsterdam", city: "amsterdam" }, "2020-03-18"), undefined);
});

test("a custom kept by one city does not reach others in its time zone, and no place or date means none", () => {
  assert.deepEqual(ids({ timeZone: "America/New_York", city: "doral" }, "2020-04-10"), []);
  assert.deepEqual(ids({ timeZone: "America/New_York" }, "2020-04-10"), []);
  assert.deepEqual(ids({ city: "buenos-aires" }, "2020-03-25"), []);
  assert.deepEqual(ids(almagro, ""), []);
  assert.equal(applauseNear(almagro, undefined, at("21:00")), undefined);
});

// Unit tests for V33 Person sheet routing, parent back-navigation, live tile summaries, and Configure tiles.
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { livesAt, setAgentMind, validateSociety, worksAt } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import {
  configureTileSummaries,
  lookSource,
  needSummaryLabel,
  parentViewOf,
  personPulseSummary,
  personSheetMeta,
  personViewFromTab,
  tabForPersonView,
  walletSummaryLabel,
} from "./person-sheet.ts";

describe("V33 Person sheet model", () => {
  const amsterdam = validateSociety(registryDocument("society/amsterdam"));
  const anneke = amsterdam.people.find((p) => p.name.includes("Anneke")) ?? amsterdam.people[0]!;

  test("maps InspectorTab values to V33 sheet views and back cleanly", () => {
    assert.equal(personViewFromTab(undefined), "overview");
    assert.equal(personViewFromTab("about"), "overview");
    assert.equal(personViewFromTab("live"), "live");
    assert.equal(personViewFromTab("phone"), "phone");
    assert.equal(personViewFromTab("talk"), "mind");
    assert.equal(personViewFromTab("memory"), "cfg-model");
    assert.equal(personViewFromTab("memories"), "cfg-memory");
    assert.equal(personViewFromTab("routine"), "cfg-routine");
    assert.equal(personViewFromTab("relations"), "cfg-relationships");
    assert.equal(personViewFromTab("look"), "cfg-appearance");
    assert.equal(personViewFromTab("tools"), "cfg-tools");

    assert.equal(tabForPersonView("overview"), "about");
    assert.equal(tabForPersonView("phone"), "phone");
    assert.equal(tabForPersonView("cfg-model"), "memory");
    assert.equal(tabForPersonView("cfg-routine"), "routine");
  });

  test("computes parent back-navigation hierarchy for root, live, and Configure sub-sheets", () => {
    assert.equal(parentViewOf("overview"), null);
    assert.equal(parentViewOf("configure"), "overview");
    assert.equal(parentViewOf("phone"), "overview");
    assert.equal(parentViewOf("mind"), "overview");
    assert.equal(parentViewOf("needs"), "overview");
    assert.equal(parentViewOf("wallet"), "overview");
    assert.equal(parentViewOf("today"), "overview");
    assert.equal(parentViewOf("live"), "overview");

    assert.equal(parentViewOf("cfg-identity"), "configure");
    assert.equal(parentViewOf("cfg-personality"), "configure");
    assert.equal(parentViewOf("cfg-routine"), "configure");
    assert.equal(parentViewOf("cfg-memory"), "configure");
    assert.equal(parentViewOf("cfg-tools"), "configure");
    assert.equal(parentViewOf("cfg-relationships"), "configure");
    assert.equal(parentViewOf("cfg-appearance"), "configure");
    assert.equal(parentViewOf("cfg-model"), "configure");
    assert.equal(parentViewOf("cfg-preview"), "configure");
  });

  test("summarizes live needs, wallet, and pulse accurately", () => {
    assert.equal(needSummaryLabel({ energy: 80, hunger: 75, social: 70, mood: 70 }), "Hungry");
    assert.equal(needSummaryLabel({ energy: 25, hunger: 20, social: 70, mood: 70 }), "Tired");
    assert.equal(needSummaryLabel({ energy: 80, hunger: 20, social: 20, mood: 70 }), "Lonely");
    assert.equal(needSummaryLabel({ energy: 80, hunger: 20, social: 70, mood: 82 }), "Energized");

    const wallet = walletSummaryLabel(amsterdam, anneke, { needs: { budget: 84 } });
    assert.equal(wallet, "84 credits");

    const pulse = personPulseSummary(amsterdam, anneke, {
      activity: "Walking along Damrak",
      time: "11:10",
      place: "Damrak",
      live: true,
      mood: "Focused",
    });
    assert.equal(pulse.headline, "Walking along Damrak");
    assert.equal(pulse.subline, "11:10 · Damrak");
    assert.ok(pulse.progressPercent >= 6 && pulse.progressPercent <= 96);
    // The rail's ends link to the home and workplace they name, live or paused, so a resident away from home can go back.
    assert.equal(pulse.endId, worksAt(amsterdam, anneke)?.id);
    assert.equal(pulse.startId, livesAt(amsterdam, anneke)?.id);
    assert.equal(pulse.startLabel, "Home: " + livesAt(amsterdam, anneke)?.name);
    const paused = personPulseSummary(amsterdam, anneke, { activity: "", time: "07:00", place: "", live: false, mood: "" });
    assert.equal(paused.startId, livesAt(amsterdam, anneke)?.id);
    assert.ok(paused.startId && paused.endId, "Anneke has a home and a workplace");
  });

  test("names where a look comes from: the person's own choice, else the project that dresses them", () => {
    const plain = { ...anneke, bodyLook: undefined, appearance: undefined };
    assert.equal(lookSource(amsterdam, plain), "Inherited from " + amsterdam.name);
    assert.equal(configureTileSummaries(amsterdam, plain).find((tile) => tile.id === "appearance")?.sub, "Inherited from " + amsterdam.name);
    assert.equal(lookSource(amsterdam, { ...anneke, bodyLook: "robot" }), "Chosen for " + anneke.name);
  });

  test("produces all 8 Configure tiles and reflects Mechanical vs AI model promotion", () => {
    const tiles = configureTileSummaries(amsterdam, anneke);
    assert.deepEqual(
      tiles.map((t) => t.id),
      ["identity", "personality", "routine", "memory", "tools", "relationships", "appearance", "model"],
    );
    const modelTile = tiles.find((t) => t.id === "model");
    assert.equal(modelTile?.sub, "Mechanical");

    const promoted = structuredClone(anneke);
    setAgentMind(promoted, { body: "llm", rules: "deterministic", voice: false });
    promoted.model = "qwen2.5-0.5b";
    const promotedTiles = configureTileSummaries(amsterdam, promoted);
    assert.equal(promotedTiles.find((t) => t.id === "model")?.sub, "AI · qwen2.5-0.5b");

    const meta = personSheetMeta("cfg-model", promoted, amsterdam, { place: "Home", time: "09:00", live: false });
    assert.equal(meta.title, "Decision model");
    assert.equal(meta.backTo, "configure");
  });
});

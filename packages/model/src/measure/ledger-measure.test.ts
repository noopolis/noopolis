import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { PAYMENT_RECORD } from "../bundles/payments.ts";
import {
  createLedgerMeasureReducer,
  reduceRunRecords,
  type MeasureCouncilSummary,
  type MeasureFrameEnvelope,
  type MeasureWorldEvent,
} from "./index.ts";

describe("ledger measure reducer", () => {
  test("tick-by-tick streaming produces byte-identical MeasureSummary to batch JSONL replay across multi-day ticks", () => {
    const frames: MeasureFrameEnvelope[] = [
      // Day 0, tick 0: Mara & Julian at home, Nico at home.
      {
        version: "noopolis.world-live-frame.v1",
        tick: 0,
        frame: {
          tick: 0,
          agents: [
            { id: "mara", place: "home-mara-julian" },
            { id: "julian", place: "home-mara-julian" },
            { id: "nico", place: "home-nico" },
          ],
        },
      },
      // Tick 1: Mara stays home (same visit, dwell=2), Julian walks (leaves home), Nico queued at dia-market door.
      {
        version: "noopolis.world-live-frame.v1",
        tick: 1,
        frame: {
          tick: 1,
          agents: [
            { id: "mara", place: "home-mara-julian" },
            { id: "julian", from: "home-mara-julian", to: "dia-market" },
            { id: "nico", from: "home-nico", to: "dia-market", awaitingEntry: true },
          ],
        },
      },
      // Tick 2: Julian & Nico both inside dia-market (peak=2); Mara still at home.
      {
        version: "noopolis.world-live-frame.v1",
        tick: 2,
        frame: {
          tick: 2,
          agents: [
            { id: "mara", place: "home-mara-julian" },
            { id: "julian", place: "dia-market" },
            { id: "nico", place: "dia-market" },
          ],
        },
      },
      // Day 1, tick 1440: Julian returns to home-mara-julian (2nd visit!), Nico stays at dia-market (waiting at counter).
      {
        version: "noopolis.world-live-frame.v1",
        tick: 1440,
        frame: {
          tick: 1440,
          agents: [
            { id: "mara", place: "home-mara-julian" },
            { id: "julian", place: "home-mara-julian" },
            { id: "nico", place: "dia-market", waiting: true },
          ],
        },
      },
    ];

    const eventsByTick: MeasureWorldEvent[][] = [
      [
        { kind: "health", event: "seeded", agent: "nico", stage: "exposed", minute: 420, tick: 0 },
        { kind: "say", agent: "mara", place: "home-mara-julian", text: "Did the landlord write?", minute: 421, tick: 0 },
        { kind: "heard", agent: "julian", band: "clear", text: "Did the landlord write?", minute: 421, tick: 0 },
      ],
      [
        { kind: "activity", agent: "mara", place: "home-mara-julian", activity: "cook", minute: 450, tick: 1 },
        { kind: "say", agent: "mara", place: "home-mara-julian", text: "Grab milk at Dia", minute: 451, tick: 1 },
        { kind: "heard", agent: "julian", band: "partial", text: "Grab ... Dia", minute: 451, tick: 1 },
      ],
      [
        { kind: "health", event: "infected", agent: "julian", from: "nico", place: "dia-market", stage: "exposed", minute: 500, tick: 2 },
        {
          kind: "bank", from: "debit", to: "place", sum: 18, agent: "julian", party: "place:dia-market",
          payment: "pay-1", place: "dia-market", sellerBalance: 518, buyerBalance: 182, tick: 2, minute: 505, time: "08:25",
        },
        { kind: "payment", schema: PAYMENT_RECORD, amount: 7, place: "dia-market", buyer: "mara", tick: 2, minute: 506 },
        { kind: "bank", agent: "place:dia-market", from: "account", to: "person", sum: 60, party: "nico", place: "dia-market", action: "wage", tick: 2, minute: 1080 },
        { kind: "payday", amount: 80, place: "same-post", agent: "elena", tick: 2, minute: 1080 },
        { kind: "say", agent: "nico", place: "dia-market", text: "No alcohol gel left", minute: 510, tick: 2 },
        { kind: "heard", agent: "julian", band: "gist", text: "Nico talking at the checkout", minute: 510, tick: 2 },
      ],
      [
        { kind: "health", event: "symptoms", agent: "nico", stage: "severe", minute: 1425, tick: 1420 },
        { kind: "health", event: "dispatch", agent: "elena", to: "nico", place: "dia-market", minute: 1435, tick: 1430 },
        { kind: "health", event: "triage", agent: "elena", to: "nico", place: "dia-market", minute: 20, tick: 1440 },
        { kind: "act", agent: "nico", reason: "strict home isolation", minute: 21, tick: 1440 },
        { kind: "activity", agent: "mara", place: "home-mara-julian", activity: "applaud", minute: 25, tick: 1440 },
        { kind: "health", event: "recovered", agent: "nico", stage: "recovered", minute: 500, tick: 1440 },
      ],
    ];

    const councils: MeasureCouncilSummary[] = [
      { agent: "julian", place: "home-mara-julian", beat: 1, winner: "Persona", note: "Ego had led 2 lines in a row" },
      { agent: "julian", place: "home-mara-julian", beat: 9, winner: "Shadow", note: "Shadow was held back for 8 lines and broke through" },
      { agent: "mara", place: "home-mara-julian", beat: 10, winner: "Shadow", note: "Persona had led 2 lines in a row" },
    ];

    // 1. Stream tick-by-tick.
    const live = createLedgerMeasureReducer();
    for (let i = 0; i < frames.length; i += 1) {
      live.ingestFrame(frames[i]!);
      live.ingestWorldEvents(eventsByTick[i]!);
    }
    live.ingestCouncils(councils);
    const streamedSummary = live.snapshot();

    // 2. Batch-fold from serialized JSONL strings (as stored on disk).
    const framesJsonl = frames.map((line) => JSON.stringify(line)).join("\n") + "\n";
    const worldJsonl = eventsByTick.flat().map((line) => JSON.stringify(line)).join("\n") + "\n";
    const councilsJsonl = councils.map((line) => JSON.stringify(line)).join("\n") + "\n";
    const replayedSummary = reduceRunRecords({ frames: framesJsonl, worldEvents: worldJsonl, councils: councilsJsonl });

    // Byte-identical JSON representation AND round-trip lossless.
    const streamedJson = JSON.stringify(streamedSummary);
    const replayedJson = JSON.stringify(replayedSummary);
    assert.equal(streamedJson, replayedJson);
    assert.deepEqual(JSON.parse(streamedJson), streamedSummary);

    // Exact multi-day spatial metrics.
    assert.equal(streamedSummary.framesCount, 4);
    assert.equal(streamedSummary.firstTick, 0);
    assert.equal(streamedSummary.lastTick, 1440);
    assert.deepEqual(streamedSummary.places["home-mara-julian"], {
      currentOccupancy: 2,
      dwellTicksByAgent: { julian: 2, mara: 4 },
      peakOccupancy: 2,
      queueWaitTicks: 0,
      uniqueVisitors: 2,
      visits: 3, // mara arrives once (tick 0), julian arrives twice (tick 0 & tick 1440)
    });
    assert.deepEqual(streamedSummary.places["dia-market"], {
      currentOccupancy: 1,
      dwellTicksByAgent: { julian: 1, nico: 2 },
      peakOccupancy: 2,
      queueWaitTicks: 2, // awaitingEntry tick 1 + waiting tick 1440
      uniqueVisitors: 2,
      visits: 2,
    });

    // Exact clinical, economic, communication & psyche counts.
    assert.deepEqual(streamedSummary.clinical, {
      infectionsTotal: 2,
      isolationActs: 1,
      stages: { dispatched: 1, exposed: 2, infected: 1, infectious: 1, recovered: 1, seeded: 1, severe: 1, symptoms: 1, treated: 1 },
      triageLatenciesMinutes: { nico: 35 }, // 23:45 (1425) -> 00:20 next day (1460) = 35m
      untreatedSevereAgents: [],
    });
    assert.deepEqual(streamedSummary.economy, {
      byPlace: {
        "dia-market": { paymentCount: 2, paymentVolume: 25, wageCount: 1, wageVolume: 60 },
        "same-post": { paymentCount: 0, paymentVolume: 0, wageCount: 1, wageVolume: 80 },
      },
      paymentCount: 2,
      totalVolume: 25,
      wageCount: 2,
      wageVolume: 140,
    });
    assert.deepEqual(streamedSummary.communication, {
      activitiesByKind: { applaud: 1, cook: 1 },
      councilsTotal: 3,
      heardByBand: { full: 1, gist: 1, partial: 1 },
      shadowBreakthroughs: 1, // Only the HELD_BACK breakthrough counts, not the STREAK rotation!
      utterancesByPlace: { "dia-market": 1, "home-mara-julian": 2 },
      utterancesTotal: 3,
    });
  });

  test("tracks correlated triage latency per patient and separates treated from untreated severe patients", () => {
    const summary = reduceRunRecords({
      worldEvents: [
        { kind: "health", event: "seeded", agent: "patient-a", stage: "exposed", minute: 100, tick: 1 },
        { kind: "health", event: "infected", agent: "patient-b", from: "patient-a", stage: "exposed", minute: 120, tick: 2 },
        { kind: "health", event: "prodrome", agent: "patient-a", stage: "mild", minute: 200, tick: 10 },
        { kind: "health", event: "symptoms", agent: "patient-a", stage: "severe", minute: 300, tick: 20 },
        // Patient B also escalates to severe, and Patient A coughs again later (must not reset onset!).
        { kind: "health", event: "symptoms", agent: "patient-b", stage: "symptomatic", minute: 305, tick: 21 },
        { kind: "health", event: "cough", agent: "patient-b", stage: "severe", minute: 310, tick: 22 },
        { kind: "health", event: "cough", agent: "patient-a", stage: "severe", minute: 320, tick: 24 },
        { kind: "health", event: "dispatch", agent: "elena", to: "patient-a", minute: 325, tick: 25 },
        // Patient A triaged 35 minutes after severe onset (335 - 300 = 35). Patient B remains untreated.
        { kind: "health", event: "triage", agent: "elena", to: "patient-a", minute: 335, tick: 27 },
        { kind: "health", event: "isolation", agent: "patient-a", minute: 336, tick: 28 },
      ],
    });

    assert.equal(summary.clinical.infectionsTotal, 2);
    assert.equal(summary.clinical.stages.severe, 2);
    assert.equal(summary.clinical.stages.dispatched, 1);
    assert.equal(summary.clinical.stages.treated, 1);
    assert.equal(summary.clinical.isolationActs, 1);
    assert.deepEqual(summary.clinical.triageLatenciesMinutes, { "patient-a": 35 });
    assert.deepEqual(summary.clinical.untreatedSevereAgents, ["patient-b"]);
  });

  test("normalizes hearing bands (clear/full vs partial vs gist) and supports direct payment v1 records", () => {
    const summary = reduceRunRecords({
      worldEvents: [
        { kind: "heard", agent: "a", band: "clear" },
        { kind: "heard", agent: "b", band: "full" },
        { kind: "heard", agent: "c", band: "partial" },
        { kind: "heard", agent: "d", band: "partial" },
        { kind: "heard", agent: "e", band: "gist" },
        { kind: "heard", agent: "f", band: "nothing" },
        {
          id: "pay-1", session: 0, tick: 5, minute: 430, time: "07:10",
          place: "cafe", buyer: "gus", seller: "place:cafe", amount: 4.5, method: "debit",
          sellerBalance: 504.5, buyerBalance: 95.5,
        },
        { kind: "council", agent: "mara", winner: "Shadow", breakthrough: true },
      ],
    });

    assert.deepEqual(summary.communication.heardByBand, { full: 2, gist: 1, partial: 2 });
    assert.equal(summary.communication.councilsTotal, 1);
    assert.equal(summary.communication.shadowBreakthroughs, 1);
    assert.deepEqual(summary.economy, {
      byPlace: { cafe: { paymentCount: 1, paymentVolume: 4.5, wageCount: 0, wageVolume: 0 } },
      paymentCount: 1,
      totalVolume: 4.5,
      wageCount: 0,
      wageVolume: 0,
    });
  });
});

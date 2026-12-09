import assert from "node:assert/strict";
import { beforeEach, test } from "vitest";
import type { Society } from "@noopolis/model";
import { ALL_SENTIMENTS, type AgentSentiment } from "../../worlds/contract/index.ts";
import { amsterdamSociety, parisSociety, tokyoSociety } from "../../simulation/cities/index.ts";
import { getAllAgentVitals } from "./agent-needs.ts";
import { resetAgentPov } from "./agent-pov.ts";
import { recordAgentSentiments, resetAgentSentiments } from "./agent-sentiment.ts";
import type { FrameReply } from "./agent-sentiment-test-support.ts";

beforeEach(() => {
  resetAgentPov();
  resetAgentSentiments();
});

test("24-hour day mix across Amsterdam, Paris and Tokyo reaches all 9 sentiments without any single one dominating", () => {
  const cities: readonly [string, () => Society][] = [
    ["amsterdam", amsterdamSociety],
    ["paris", parisSociety],
    ["tokyo", tokyoSociety],
  ];

  for (const [name, build] of cities) {
    const society = build();
    resetAgentSentiments();

    const homeOf = new Map<string, string>();
    const workOf = new Map<string, string>();
    const foodVenue = society.teams.find((t) => t.buildingUse === "cafe" || t.buildingUse === "restaurant")?.id
      ?? society.places?.find((p) => p.use === "cafe" || p.kind === "cafe")?.id;
    for (const p of society.people) {
      homeOf.set(p.id, p.teamIds[0] ?? society.teams[0]!.id);
      workOf.set(p.id, p.teamIds[1] ?? p.teamIds[0] ?? society.teams[0]!.id);
    }

    const visibleBySentiment = new Map<AgentSentiment, number>();
    const agentsBySentiment = new Map<AgentSentiment, Set<string>>();
    let totalVisible = 0;

    // Step across a full 24-hour day in 2-minute intervals (720 steps = fast < 0.3 s/city).
    for (let step = 0; step < 720; step++) {
      const minute = step * 2;
      const tick = step * 24;
      const rain = minute >= 990 && minute <= 1040 ? 0.45 : 0;
      const agents: FrameReply["frame"]["agents"] = [];
      const events: FrameReply["events"] = [];
      const mem = new Map<string, { waitTicks: number; hadLongWait: boolean }>();

      for (let i = 0; i < society.people.length; i++) {
        const p = society.people[i]!;
        const home = homeOf.get(p.id)!;
        const work = workOf.get(p.id)!;
        const offset = (i % 7) * 6;
        const commuteAm = minute >= 450 + offset && minute < 490 + offset;
        const lunchOut = foodVenue && i % 5 === 0 && minute >= 750 + offset && minute < 790 + offset;
        const commutePm = minute >= 1020 + offset && minute < 1070 + offset;
        const lateEveningOut = i % 4 === 0 && minute >= 1170 && minute < 1230;
        const atWork = !commuteAm && !lunchOut && !commutePm && minute >= 490 + offset && minute < 1020 + offset;

        if (commuteAm || commutePm) {
          const waiting = i % 6 === 0 && ((minute - offset) % 16 < 8);
          const party = i % 8 === 0;
          agents.push({
            id: p.id,
            from: commuteAm ? home : work,
            to: commuteAm ? work : home,
            progress: 0.4,
            mode: waiting ? "tram" : "walk",
            ...(waiting ? { stage: "waiting", service: "line-1" } : {}),
            ...(party ? { group: `party#${i % 3}` } : {}),
          });
          mem.set(p.id, { waitTicks: waiting ? 3 : 0, hadLongWait: false });
        } else if (lunchOut && foodVenue) {
          agents.push({ id: p.id, place: foodVenue });
          mem.set(p.id, { waitTicks: 0, hadLongWait: false });
        } else if (lateEveningOut) {
          agents.push({ id: p.id, from: work, to: home, progress: 0.5, mode: "walk" });
          mem.set(p.id, { waitTicks: 0, hadLongWait: false });
        } else {
          agents.push({ id: p.id, place: atWork ? work : home });
          mem.set(p.id, { waitTicks: 0, hadLongWait: false });
          if (minute === 560 && i === 1) {
            events.push({ kind: "presence.arrived", actor: p.id, target: work, payload: { place: work } });
          }
        }
      }

      const weather = { rain, sun: Math.max(0, 0.7 - rain), cloud: rain, wind: 0.1, wet: rain, fog: 0, direction: 0 };
      const vitals = getAllAgentVitals(society, { tick, localMinute: minute, daylight: { minute }, weather, agents });
      const sentiments = recordAgentSentiments(
        society,
        { tick, minute, minutesPerTick: 1 / 12, weather, agents, events, messages: [] },
        vitals,
        mem,
      );

      for (const p of society.people) {
        const s = sentiments[p.id];
        if (!s || !s.visible) continue;
        totalVisible++;
        visibleBySentiment.set(s.sentiment, (visibleBySentiment.get(s.sentiment) ?? 0) + 1);
        let set = agentsBySentiment.get(s.sentiment);
        if (!set) agentsBySentiment.set(s.sentiment, (set = new Set()));
        set.add(p.id);
      }
    }

    assert.ok(totalVisible > 0, `${name}: expected visible bubbles over 24 h`);
    for (const sentiment of ALL_SENTIMENTS) {
      const count = agentsBySentiment.get(sentiment)?.size ?? 0;
      const share = (visibleBySentiment.get(sentiment) ?? 0) / totalVisible;
      assert.ok(count >= 1, `${name}: sentiment "${sentiment}" must appear for at least 1 agent over 24 h (got 0)`);
      assert.ok(share <= 0.35, `${name}: sentiment "${sentiment}" share ${(share * 100).toFixed(1)}% exceeds 35% cap`);
    }
  }
});

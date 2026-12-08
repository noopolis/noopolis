// Audits the drawn street crowd per real city: walkers stay on sidewalks, squares, pedestrian
// streets and crosswalks, and stand on a carriageway only at a crossing or on a shared street.
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { validateSociety, type Society } from "@noopolis/model";
import {
  amsterdamSociety, berlinSociety, florenceSociety, parisSociety, tokyoSociety,
} from "../../../../simulation/catalog/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { createRoadAudit } from "../layout/city-map-sidewalks-test-support.ts";
import { placeVisibleCrowd } from "../layout/street-crowd-placement.ts";
import { streetCrowdIndex } from "./street-walkers.ts";

// Share of drawn walkers allowed on a carriageway away from crossings and shared streets: 1%.
// Before the fix it was 10-26%. What is left (0.3-0.9%) stands within 0.2 of its own walk line,
// where a sidewalk line runs that close to a kerb.
const MAX_SHARE = 0.01;

// A morning and an evening hour, sampled every 20 minutes, as render ticks counted from midnight.
const HOURS = [{ label: "morning", from: 8 * 60 }, { label: "evening", from: 17.5 * 60 }] as const;
const SAMPLE_MINUTES = [0, 20, 40, 60];

const CITIES: readonly { id: string; make: () => Society }[] = [
  { id: "amsterdam", make: amsterdamSociety },
  { id: "berlin", make: berlinSociety },
  { id: "paris", make: parisSociety },
  { id: "tokyo", make: tokyoSociety },
  { id: "florence", make: florenceSociety },
];

describe("street crowd stays off carriageways", () => {
  for (const { id, make } of CITIES) {
    it(`${id}: drawn walkers stay off carriageways in a morning and an evening hour`, () => {
      const map = cityMap(id);
      const project = validateSociety(make());
      const scene = cityMapScene(project, true, true);
      const audit = createRoadAudit(map, scene.streetPaths.walk.edges);
      const index = streetCrowdIndex(scene, project);
      const secondsPerTick = project.liveSession?.simSecondsPerTick ?? 15;
      for (const { label, from } of HOURS) {
        let total = 0, onRoad = 0;
        for (const minute of SAMPLE_MINUTES) {
          placeVisibleCrowd({
            index,
            bounds: map.bounds as [number, number, number, number],
            crowd: { at: {}, travelling: 1500 },
            recordedMoving: 0,
            seed: `${id}:${label}`,
            renderTick: ((from + minute) * 60) / secondsPerTick,
            residentScale: scene.residentScale ?? 0.7,
            maxTotal: 1500,
            emit: (at) => {
              const x = at[0]!, z = at[2]!;
              total++;
              if (audit.isCarriagewayHit(x, z)) onRoad++;
            },
          });
        }
        assert.ok(total > 1000, `${id} ${label}: drew only ${total} walkers`);
        const share = onRoad / total;
        assert.ok(share <= MAX_SHARE, `${id} ${label}: ${(share * 100).toFixed(2)}% (${onRoad}/${total}) of walkers on a carriageway (limit ${MAX_SHARE * 100}%)`);
      }
    }, 120_000);
  }
});

// Mode choice in the real cities, measured as boardings once the morning ramp has passed.
//
// Each crowd member's first planner wake falls within 20 minutes of the session start (the staggered
// cohort wake-up) and a planner answer is five minutes old, so a 07:45 start is fully under way by
// 08:05. The window 08:05 to 08:30 then counts who boards which mode.
//
// The ranges are wide on purpose: they hold the shape of each city's public transport, not its
// exact numbers, against operators' published ridership.
// - Berlin, BVG in Zahlen 2025: U-Bahn 556.4 M and tram 210.6 M trips; buses carry about as many
//   as the U-Bahn (529.8 M with ferries, Zahlenspiegel 2024). Every BVG mode carries a real share.
// - Amsterdam, GVB: trams carry most trips; buses about one in six before 2020 (29 M in 2020 after
//   a 43.5 % fall, about 51 M of some 296 M), the metro the rest.
// - Paris, RATP 2019 (INSEE, Ville de Paris): metro 1,498 M, RER A and B 497 M, buses inside
//   Paris 291 M, so buses take about an eighth of trips in the centre and the metro most.
// - Florence: the tramvia carried 34.5 M in 2019 but only touches the centro storico at the
//   station and the Fortezza, so buses carry most centre trips and trams a small, real share.
import assert from "node:assert/strict";
import { test } from "vitest";
import { compileProject, validateSociety, type Society } from "@noopolis/model";
import { amsterdamSociety, berlinSociety, florenceSociety, parisSociety } from "../../../../simulation/catalog/index.ts";
import { engineModule, liveSessionFiles, sessionInput, type LiveSession, type SessionInput } from "../../../../simulation/live/index.ts";

interface Engine { createSession(input: SessionInput): LiveSession }
const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;

const START_MINUTE = 7 * 60 + 45;
const RAMP_MINUTES = 20;
const WINDOW_MINUTES = 45;

/** Boardings per mode between the end of the morning ramp and the end of the window. */
function boardingsByMode(society: Society): Record<string, number> {
  const copy = structuredClone(society);
  copy.liveSession = { ...copy.liveSession, startMinute: START_MINUTE };
  const files = compileProject(validateSociety(copy), liveSessionFiles);
  const session = JSON.parse(String(files["live-session.json"])) as { transitLines?: Record<string, { mode: string }> };
  const input = sessionInput(files);
  const run = createSession(input);
  const perTick = input.minutesPerTick ?? 1;
  const from = Math.round(RAMP_MINUTES / perTick), to = Math.round(WINDOW_MINUTES / perTick);
  const riding = new Map<string, string>();
  const boardings: Record<string, number> = {};
  for (let tick = 1; tick <= to; tick++) {
    for (const body of run.step().sample.bodies ?? []) {
      const mode = session.transitLines?.[body.service ?? body.id.split("/")[0] ?? ""]?.mode;
      if (!mode) continue;
      for (const rider of body.passengers ?? []) {
        if (riding.get(rider) === body.id) continue;
        riding.set(rider, body.id);
        if (tick > from) boardings[mode] = (boardings[mode] ?? 0) + 1;
      }
    }
  }
  return boardings;
}

/** Boardings on one operator's modes only, so its published shares compare like with like. */
const onModes = (boardings: Record<string, number>, modes: readonly string[]): Record<string, number> =>
  Object.fromEntries(Object.entries(boardings).filter(([mode]) => modes.includes(mode)));

const shares = (boardings: Record<string, number>): Record<string, number> => {
  const total = Object.values(boardings).reduce((sum, n) => sum + n, 0);
  return Object.fromEntries(Object.entries(boardings).map(([mode, n]) => [mode, n / Math.max(1, total)]));
};

function expectShares(city: string, boardings: Record<string, number>, ranges: Record<string, readonly [number, number]>): void {
  const got = shares(boardings);
  const seen = Object.entries(boardings).map(([mode, n]) => `${mode} ${n} (${Math.round((got[mode] ?? 0) * 100)} %)`).join(", ");
  for (const [mode, [low, high]] of Object.entries(ranges)) {
    const share = got[mode] ?? 0;
    assert.ok(share >= low && share <= high, `${city}: ${mode} share ${Math.round(share * 100)} % outside ${low * 100}-${high * 100} % (${seen})`);
  }
}

test("Berlin trips after the morning ramp use the U-Bahn, S-Bahn, trams and buses in BVG-like shares", () => {
  expectShares("berlin", boardingsByMode(berlinSociety()), {
    subway: [0.25, 0.7], train: [0.05, 0.45], tram: [0.12, 0.45], bus: [0.02, 0.45],
  });
}, 600_000);

// Amsterdam's three centre bus lines run from Centraal to Haarlemmerplein and the eastern islands, where the
// crowd has no home or work place yet, so only trams and the metro are held here. The shares are GVB's, so NS
// trains into Centraal are left out of the count.
test("Amsterdam trips after the morning ramp ride trams most, with the metro in its place", () => {
  const gvb = onModes(boardingsByMode(amsterdamSociety()), ["tram", "bus", "subway"]);
  expectShares("amsterdam", gvb, { tram: [0.6, 0.97], subway: [0.03, 0.4] });
}, 600_000);

test("Paris trips after the morning ramp ride the metro most, the RER and buses carrying real shares", () => {
  expectShares("paris", boardingsByMode(parisSociety()), { subway: [0.5, 0.92], train: [0.03, 0.4], bus: [0.02, 0.3] });
}, 600_000);

test("Florence trips after the morning ramp ride buses most and the tramvia at the station edge", () => {
  const boardings = boardingsByMode(florenceSociety());
  expectShares("florence", boardings, { bus: [0.6, 0.995] });
  assert.ok((boardings.tram ?? 0) > 0, `florence: no tram boardings (${JSON.stringify(boardings)})`);
}, 600_000);

import assert from "node:assert/strict";
import { test } from "vitest";
import { phoneRoom, teamFields, type Person, type Society } from "@noopolis/model";
import { clearMindHomeSpots, noteMindControlled, noteMindHomeSpot, noteMindTyping, phoneActivity, phoneScreen } from "../../worlds/contract/index.ts";
import { chatMessages, noteMessage, setReplayTick } from "../shared/index.ts";
import { povMoment, recordLiveFrame, resetAgentPov, showProfileReplay } from "./agent-pov.ts";
import { phoneNow } from "./phone-now.ts";

const person = (id: string, name: string, mind?: Person["mind"]): Person =>
  ({ id, name, role: "", story: "", goal: "", instructions: "", tools: [], teamIds: ["flat"], ...(mind && { mind }) });
const society: Society = {
  id: "phone-replay", name: "Flat", description: "", projectType: "society", relations: [],
  teams: [{ ...teamFields("barrio", "Barrio"), groupType: "Circle" }, { ...teamFields("flat", "The flat", "barrio"), groupType: "Household" }],
  people: [person("mara", "Mara"), person("ada", "Ada", { body: "llm" })],
};
const [mara, ada] = society.people as [Person, Person];
const frame = (tick: number, minute: number) => ({
  type: "frame" as const, simTime: tick * 60, localMinute: minute, frame: { tick, loop: 0, agents: [{ id: "mara", place: "flat" }, { id: "ada", place: "flat" }] },
  events: [], messages: [], actResults: [], done: false, warnings: [],
});
const now = (who: Person) => phoneNow(society, who, povMoment(society, who.id), chatMessages(society.id));

test("a replay at a past tick shows that tick's phone: its screen, its seeded day and the run's messages until then", () => {
  resetAgentPov();
  const morning = frame(60, 9 * 60), evening = frame(660, 19 * 60 + 47);
  recordLiveFrame(morning, society, { places: {}, settings: {} });
  noteMessage(society.id, { room: phoneRoom("ada", "mara"), agent: "ada", text: "Breakfast?", tick: 60, time: "09:00" });
  const thenMara = now(mara), thenAda = now(ada);
  recordLiveFrame(evening, society, { places: {}, settings: {} });
  noteMessage(society.id, { room: phoneRoom("ada", "mara"), agent: "ada", text: "Sofa?", tick: 660, time: "19:47" });
  const late = now(mara);
  assert.notDeepEqual(late.screen, thenMara.screen);
  assert.ok(late.inbox.messages.length > thenMara.inbox.messages.length);

  // Back to the morning: the frame and the tick the timeline shows, not the live ones.
  showProfileReplay(morning);
  setReplayTick(society.id, 60);
  try {
    const replayed = now(mara);
    assert.equal(replayed.replaying, true);
    assert.equal(replayed.tick, 60);
    assert.deepEqual(replayed.screen, thenMara.screen);
    assert.deepEqual(replayed.screen, phoneScreen(society, mara, phoneActivity(society, "mara", "flat", 9 * 60), 9 * 60));
    assert.deepEqual(replayed.inbox, thenMara.inbox);
    assert.deepEqual(now(ada).inbox.messages.filter((m) => m.source === "run").map((m) => m.parts), thenAda.inbox.messages.filter((m) => m.source === "run").map((m) => m.parts));
    assert.ok(replayed.inbox.messages.every((m) => m.minute <= 9 * 60));
  } finally {
    showProfileReplay(null);
    setReplayTick(society.id, undefined);
  }
  assert.deepEqual(now(mara).screen, late.screen);
});

test("without a running world the phone sits in a pocket at the session's start", () => {
  resetAgentPov();
  const idle = now(mara);
  assert.equal(idle.live, false);
  assert.equal(idle.screen.hold, "pocket");
});

test("replay keeps messages but cannot borrow a later room or a timetable for an autonomous phone", () => {
  resetAgentPov();
  const morning = frame(60, 9 * 60);
  noteMindControlled(["ada"]);
  noteMindHomeSpot("ada", "flat", "kitchen");
  try {
    recordLiveFrame(morning, society, { places: {}, settings: {} });
    assert.equal(now(ada).screen.activity, "kitchen");
    assert.ok(now(ada).inboxOnly);
    assert.equal(now(mara).inboxOnly, false);
    noteMindTyping("ada", true);
    assert.equal(now(ada).inboxOnly, false);
    assert.equal(now(ada).screen.hold, "hand");
    assert.ok(now(ada).screen.typing);
    noteMindHomeSpot("ada", "flat", "bedroom");
    showProfileReplay(morning);
    assert.equal(now(ada).screen.typing, undefined);
    assert.ok(now(ada).inboxOnly);
    assert.equal(now(ada).screen.activity, undefined);
    clearMindHomeSpots();
    assert.equal(now(ada).screen.activity, undefined);
    assert.ok(now(ada).inboxOnly);
  } finally { showProfileReplay(null); clearMindHomeSpots(); resetAgentPov(); }
});

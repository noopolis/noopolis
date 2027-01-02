import assert from "node:assert/strict";
import { test } from "vitest";
import { teamFields, type Person, type Society } from "@noopolis/model";
import { clearMindHomeSpots, noteMindControlled, noteMindHomeSpot, noteMindTyping, phoneActivity, phoneScreen, screenPictureKey, type PhoneScreen } from "../../../shared/layout/index.ts";
import { phonePicture } from "../../../shared/three/index.ts";
import { streetPhones } from "./street-phones.ts";

const person = (id: string, name: string): Person =>
  ({ id, name, role: "", story: "", goal: "", instructions: "", tools: [], teamIds: ["flat"], items: [{ id: id + "-phone", kind: "tool", label: "phone", count: 1 }] });
const flat = (): Society => ({
  id: "phones", name: "Flat", description: "", projectType: "society", relations: [{ id: "r", from: "mara", to: "julian", type: "Is partnered with", note: "" }],
  teams: [{ ...teamFields("barrio", "Barrio"), groupType: "Circle" }, { ...teamFields("flat", "The flat", "barrio"), groupType: "Household" }],
  // A laptop gives Mara the worker routine with an evening phone picture to show Julián.
  people: [{ ...person("mara", "Mara"), items: [
    { id: "mara-phone", kind: "tool", label: "phone", count: 1 },
    { id: "mara-laptop", kind: "tool", label: "laptop", count: 1 },
  ] }, person("julian", "Julián")],
});
const motion = { tick: 0, idle: 0, reducedMotion: false, speech: new Map(), face: () => "neutral" as const };

test("the phone drawn in a hand and the Phone tab read one screen state, minute by minute", () => {
  const s = flat(), phones = streetPhones(s), views = new Set<string>();
  for (const who of s.people) for (let minute = 0; minute < 1440; minute += 3) {
    // What the tab works out from the frame (the person at home, the clock's minute)...
    const activity = phoneActivity(s, who.id, "flat", minute), tab = phoneScreen(s, who, activity, minute);
    // ...and what the street view hands the hand's phone after acting on the same activity.
    if (activity) phones.note(who.id, activity);
    const drawn = phones.motion({ ...motion, minute })?.phone?.(who.id);
    assert.deepEqual(drawn, tab, `${who.id} at ${minute}`);
    assert.equal(drawn && phonePicture(drawn), phonePicture(tab));
    views.add(tab.view + "/" + tab.hold);
  }
  // A whole day at home holds the phone to scroll, to call and to show a meme, and pockets it otherwise.
  for (const seen of ["call/ear", "agora/show", "chats/pocket"]) assert.ok(views.has(seen), [...views].join());
  assert.ok([...views].some((v) => v.endsWith("/hand")), [...views].join());
});

test("away from home the phone is in a pocket and nothing is noted for the hand", () => {
  const s = flat();
  assert.equal(phoneActivity(s, "mara", "elsewhere", 600), undefined);
  assert.equal(phoneActivity(s, "mara", undefined, 600), undefined);
  assert.equal(phoneScreen(s, s.people[0]!, undefined, 600).hold, "pocket");
});

test("equal screens paint one picture, and each view paints its own", () => {
  const base: PhoneScreen = { person: "mara", activity: "scroll", hold: "hand", view: "chats", tone: 1, pattern: 2, minute: 600 };
  const pictures = (["chats", "thread", "call"] as const).map((view) => phonePicture({ ...base, view, room: "r" }));
  assert.equal(phonePicture({ ...base }), phonePicture({ ...base, minute: 601 }));
  assert.equal(new Set(pictures.map((p) => Buffer.from(p.data).toString("base64"))).size, 3);
  const post = { ...base, view: "agora" as const, card: { scene: "park" as const, minute: 600, seed: 42 } };
  assert.notEqual(screenPictureKey(post), screenPictureKey({ ...post, card: { ...post.card, scene: "water" } }));
  assert.deepEqual([phonePicture(post).width, phonePicture(post).height], [16, 32]);
});

test("an autonomous resident in the kitchen is not in a scheduled phone call", () => {
  const s = flat();
  const slot = s.people.flatMap(person => {
    const minute = Array.from({ length: 1440 }, (_, i) => i).find(m => phoneActivity(s, person.id, "flat", m) === "call");
    return minute === undefined ? [] : [{ person, minute }];
  })[0];
  assert.ok(slot);
  const { person, minute } = slot;
  noteMindControlled([person.id]);
  noteMindHomeSpot(person.id, "flat", "kitchen");
  try {
    const activity = phoneActivity(s, person.id, "flat", minute);
    assert.equal(activity, "kitchen");
    assert.equal(phoneScreen(s, person, activity, minute).hold, "pocket");
    const phones = streetPhones(s);
    phones.note(person.id, activity);
    const drawn = () => phones.motion({ ...motion, minute })?.phone?.(person.id);
    noteMindTyping(person.id, true);
    assert.deepEqual(drawn(), phoneScreen(s, person, activity, minute, true));
    assert.equal(phoneScreen(s, person, activity, minute, true).hold, "hand");
    noteMindTyping(person.id, false);
    assert.deepEqual(drawn(), phoneScreen(s, person, activity, minute));
  } finally { clearMindHomeSpots(); }
  assert.equal(phoneActivity(s, person.id, "flat", minute), "call");
});

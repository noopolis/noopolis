import assert from "node:assert/strict";
import { test } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { phoneInbox, teamFields, type Person, type Society } from "@noopolis/model";
import { phoneActivity, phoneScreen, screenPictureKey } from "../../worlds/contract/index.ts";
import { PhoneMirror } from "./PhoneMirror.tsx";

const person = (id: string, name: string): Person => ({ id, name, role: "", story: "", goal: "", instructions: "", tools: [], teamIds: ["flat"] });
const s: Society = {
  id: "mirror", name: "Flat", description: "", projectType: "society", relations: [],
  teams: [{ ...teamFields("barrio", "Barrio"), groupType: "Circle" }, { ...teamFields("flat", "The flat", "barrio"), groupType: "Household" }],
  // A laptop gives Mara the worker routine with an evening phone picture to show Julián.
  people: [{ ...person("mara", "Mara"), items: [
    { id: "mara-phone", kind: "tool", label: "phone", count: 1 },
    { id: "mara-laptop", kind: "tool", label: "laptop", count: 1 },
  ] }, person("julian", "Julián")],
};

test("the tab draws the very screen the phone in the hand is painted from, view by view", () => {
  const mara = s.people[0]!, seen = new Set<string>();
  for (let minute = 7 * 60; minute < 23 * 60; minute += 5) {
    const screen = phoneScreen(s, mara, phoneActivity(s, "mara", "flat", minute), minute), inbox = phoneInbox(s, mara, minute);
    const html = renderToStaticMarkup(createElement(PhoneMirror, { society: s, person: mara, now: { live: true, replaying: false, tick: minute, minute, screen, inbox } }));
    assert.ok(html.includes(`data-screen="${screenPictureKey(screen)}"`), html);
    assert.ok(html.includes(`data-view="${screen.view}"`) && html.includes(`data-hold="${screen.hold}"`));
    const room = inbox.rooms.find((r) => r.id === screen.room);
    if (screen.view === "call") assert.ok(html.includes("On a call with " + room!.name), html);
    if (screen.view === "thread") assert.ok(html.includes(">" + room!.name.replace("'", "&#x27;") + "<"), html);
    if (screen.view === "agora") assert.match(html, /role="img" aria-label="A painted picture of/);
    seen.add(screen.view);
  }
  assert.deepEqual([...seen].sort(), ["agora", "call", "chats", "thread"]);
});

test("a missing phone pose shows the inbox without attributing a call or pocket to the person", () => {
  const who = s.people[0];
  assert.ok(who);
  const screen = phoneScreen(s, who, "call", 650);
  assert.equal(screen.hold, "ear");
  const now = { inboxOnly: true, live: true, replaying: true, tick: 6, minute: 650, screen, inbox: phoneInbox(s, who, 650) };
  const html = renderToStaticMarkup(createElement(PhoneMirror, { society: s, person: who, now }));
  assert.match(html, /data-hold="unknown"/u);
  assert.match(html, /Inbox preview/u);
  assert.doesNotMatch(html, /On a call|in a pocket|At the ear|data-screen=|phone-call/iu);
  const typing = { ...now, inboxOnly: false, replaying: false, screen: phoneScreen(s, who, "living", 650, true) };
  const busy = renderToStaticMarkup(createElement(PhoneMirror, { society: s, person: who, now: typing }));
  assert.match(busy, /data-hold="hand"/u);
  assert.match(busy, /Typing a message/u);
  assert.doesNotMatch(busy, /On a call|Showing a meme|in a pocket|phone-call/iu);
});

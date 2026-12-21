import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { emptySociety, type Society } from "@noopolis/model";
import { ChatLine } from "./ChatWindow.tsx";

// Everyone works at one gold café: the chat used to draw them all in the group's gold.
const cafe: Society = { ...emptySociety("Cafe"),
  teams: [{ id: "cafe", name: "Cafe", parentId: null, color: "gold", description: "", mode: "swarm", leadId: null, dynamics: "", groupType: "Team" }],
  people: ["Max", "Gus", "Dev"].map((name) => ({ id: name.toLowerCase(), name, role: "", portrait: -1, traits: [], story: "", goal: "", instructions: "",
    tools: [], teamIds: ["cafe"] })) };
const line = (agent: string): string => renderToStaticMarkup(createElement(ChatLine, { society: cafe, message: { id: 1, room: "cafe", agent, text: "Hi", tick: 0 } }));

test("each speaker's chat line carries their own speaker colour beside their name", () => {
  const colours = ["max", "gus", "dev"].map((id) => line(id).match(/data-speaker="(speaker-\d)"/)?.[1]);
  assert.equal(new Set(colours).size, 3, String(colours));
  assert.match(line("gus"), />Gus</);
});

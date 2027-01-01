import assert from "node:assert/strict";
import { test } from "vitest";
import { savedPickerCards, type PickerCard } from "./picker-card.ts";

test("the early picker reads saved names and matches shipped covers without opening the designs", () => {
  const rome: PickerCard = {
    id: "rome", choiceId: "rome", section: "cities", name: "Rome", shortName: "Rome", description: "",
    cover: "covers/rome.avif", kind: "society", badge: "Society", placeLabel: "", countLabel: "",
    question: "", inspectChange: "", who: "", layout: "rome",
  };
  const raw = JSON.stringify({ version: 1, active: "city", societies: [
    { id: "city", name: "My Rome", worldLayout: "rome" },
    { id: "team", name: "My team" },
    { id: "broken" },
  ] });
  assert.deepEqual(savedPickerCards(raw, [rome]), [
    { id: "city", name: "My Rome", cover: "covers/rome.avif", active: true },
    { id: "team", name: "My team", cover: "covers/skin-city.avif", active: false },
  ]);
  assert.deepEqual(savedPickerCards("unreadable", []), []);
});

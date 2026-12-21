import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { gridSociety } from "../../simulation/cities/index.ts";
import { initialView, type ViewState } from "../shared/index.ts";
import { createEditing } from "./editing.ts";

afterEach(() => { vi.unstubAllGlobals(); });

// The page the world builder lives on: its address and the events that pause and resume the world.
function page(): string[] {
  const sent: string[] = [], target = new EventTarget();
  target.addEventListener("noopolis:live-playback", (event) => sent.push(String((event as CustomEvent<{ action: string }>).detail.action)));
  vi.stubGlobal("window", target);
  vi.stubGlobal("location", { href: "http://localhost/canvas?project=town&builder=world" });
  vi.stubGlobal("history", { state: null, replaceState: (_: unknown, __: string, url: URL) => { location.href = String(url); } });
  return sent;
}

test("placing the first group opens its panel, whatever had the sidebar's place", () => {
  for (const open of [{ worldBuilderOpen: true }, { shelf: true }, { liveRunOpen: true }]) {
    const sent = page(), s = gridSociety(4);
    const ui: ViewState = { ...initialView(s), page: "map", memories: new Map(), ...open };
    createEditing({ society: () => s, ui, persist: () => {}, toast: () => {}, open: () => {} })("new-team", "");
    const team = s.teams.at(-1);
    assert.equal(ui.selected, team?.id, "the new group is selected");
    assert.ok(ui.inspectorOpen && !ui.worldBuilderOpen && !ui.shelf && !ui.liveRunOpen, "its panel shows: " + JSON.stringify(open));
    if (open.worldBuilderOpen) {
      assert.deepEqual(sent, ["resume-from-edit"], "leaving the world builder plays the world on");
      assert.ok(!location.href.includes("builder"), "and drops it from the address");
    }
  }
});

test("a group added into the whole project from the Add panel goes there, not into the open group", () => {
  page();
  const s = gridSociety(4), home = s.teams.find((team) => team.groupType === "Household" && team.id !== s.rootGroupId);
  assert.ok(home, "the grid town has a household");
  const ui: ViewState = { ...initialView(s), page: "map", memories: new Map(), focus: home.id, presetParent: s.id };
  createEditing({ society: () => s, ui, persist: () => {}, toast: () => {}, open: () => {} })("new-team", s.id);
  assert.equal(s.teams.at(-1)?.parentId, s.rootGroupId ?? null, "Into: the project, while the household is open");
});

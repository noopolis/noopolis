import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { prepareSession, type SessionInput } from "../../simulation/live/index.ts";
import { LiveSettings, hasTransitSettings } from "./LiveSettings.tsx";
import { SessionSystemsTab } from "./SessionSystemsTab.tsx";

const berlinBase = validateSociety(registryDocument("society/berlin"));
const berlinInput = prepareSession(berlinBase).input!;
const evianBase = validateSociety(registryDocument("society/g7-world"));
const evianInput = prepareSession(evianBase).input!;
const romeBase = validateSociety(registryDocument("society/pompeii"));
const romeInput = prepareSession(romeBase).input!;

function switches(project: Society, input: SessionInput, section: "traffic" | "transit" = "traffic") {
  const html = renderToStaticMarkup(createElement(LiveSettings, {
    project, input, section, onSave: async () => {}, close: () => {},
  }));
  const found = [...html.matchAll(/Accidents\s*<select name="accidents" aria-label="Accidents">(.+?)<\/select>/g)];
  return found.map(match => match[1]!.match(/<option value="(on|off)" selected/)?.[1]);
}

test("Road traffic holds the Accidents switch (not Public transport) and preserves the choice", () => {
  const berlin = structuredClone(berlinBase);
  assert.deepEqual(switches(berlin, berlinInput, "traffic"), ["on"]);
  assert.deepEqual(switches(berlin, berlinInput, "transit"), []);
  berlin.liveSession!.accidents = false;
  assert.deepEqual(switches(berlin, berlinInput, "traffic"), ["off"]);
  delete berlin.liveSession!.accidents;
  assert.deepEqual(switches(berlin, berlinInput, "traffic"), ["off"]);
  assert.deepEqual(switches(evianBase, evianInput, "traffic"), ["on"]);
  assert.deepEqual(switches(evianBase, evianInput, "transit"), []);
  assert.equal(hasTransitSettings(romeBase, romeInput), false);
  assert.deepEqual(switches(romeBase, romeInput, "traffic"), []);
});

test("SessionSystemsTab shows Road traffic as its own Services row with On/Off state", () => {
  const renderServices = (project: Society, input: SessionInput) => renderToStaticMarkup(createElement(SessionSystemsTab, {
    project, input, output: { type: "frame", done: false, simTime: 0, localMinute: undefined, events: [], messages: [], actResults: [], warnings: [], frame: { tick: 0, loop: 0, agents: [], vehicles: [] } },
    running: false, speed: 1, weather: undefined, recording: false,
    onSaveSettings: async () => {}, onDownload: () => {},
    saved: { current: { systemsPage: "services" } },
  }));
  const berlin = structuredClone(berlinBase);
  const onHtml = renderServices(berlin, berlinInput);
  assert.match(onHtml, /data-system="traffic"[\s\S]*?Road traffic[\s\S]*?Accidents · On[\s\S]*?Active/);
  berlin.liveSession!.accidents = false;
  const offHtml = renderServices(berlin, berlinInput);
  assert.match(offHtml, /data-system="traffic"[\s\S]*?Road traffic[\s\S]*?Accidents · Off[\s\S]*?Off/);
  assert.doesNotMatch(renderServices(romeBase, romeInput), /data-system="traffic"/);
});

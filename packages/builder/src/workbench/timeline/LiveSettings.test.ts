import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { prepareSession } from "../../simulation/live/index.ts";
import { LiveSettings, hasTransitSettings } from "./LiveSettings.tsx";
import { SessionSystemsTab } from "./SessionSystemsTab.tsx";

function switches(project: Society, section: "traffic" | "transit" = "traffic") {
  const input = prepareSession(project).input!;
  const html = renderToStaticMarkup(createElement(LiveSettings, {
    project, input, section, onSave: async () => {}, close: () => {},
  }));
  const found = [...html.matchAll(/Accidents\s*<select name="accidents" aria-label="Accidents">(.+?)<\/select>/g)];
  return found.map(match => match[1]!.match(/<option value="(on|off)" selected/)?.[1]);
}

test("Road traffic holds the Accidents switch (not Public transport) and preserves the choice", () => {
  const berlin = validateSociety(registryDocument("society/berlin"));
  assert.deepEqual(switches(berlin, "traffic"), ["on"]);
  assert.deepEqual(switches(berlin, "transit"), []);
  berlin.liveSession!.accidents = false;
  assert.deepEqual(switches(berlin, "traffic"), ["off"]);
  delete berlin.liveSession!.accidents;
  assert.deepEqual(switches(berlin, "traffic"), ["off"]);
  const evian = validateSociety(registryDocument("society/g7-world"));
  assert.deepEqual(switches(evian, "traffic"), ["on"]);
  assert.deepEqual(switches(evian, "transit"), []);
  const rome = validateSociety(registryDocument("society/pompeii"));
  assert.equal(hasTransitSettings(rome, prepareSession(rome).input!), false);
  assert.deepEqual(switches(rome, "traffic"), []);
});

test("SessionSystemsTab shows Road traffic as its own Services row with On/Off state", () => {
  const renderServices = (project: Society) => {
    const input = prepareSession(project).input!;
    return renderToStaticMarkup(createElement(SessionSystemsTab, {
      project, input, output: { type: "frame", done: false, simTime: 0, localMinute: undefined, events: [], messages: [], actResults: [], warnings: [], frame: { tick: 0, loop: 0, agents: [], vehicles: [] } },
      running: false, speed: 1, weather: undefined, recording: false,
      onSaveSettings: async () => {}, onDownload: () => {},
      saved: { current: { systemsPage: "services" } },
    }));
  };
  const berlin = validateSociety(registryDocument("society/berlin"));
  const onHtml = renderServices(berlin);
  assert.match(onHtml, /data-system="traffic"[\s\S]*?Road traffic[\s\S]*?Accidents · On[\s\S]*?Active/);
  berlin.liveSession!.accidents = false;
  const offHtml = renderServices(berlin);
  assert.match(offHtml, /data-system="traffic"[\s\S]*?Road traffic[\s\S]*?Accidents · Off[\s\S]*?Off/);
  const rome = validateSociety(registryDocument("society/pompeii"));
  assert.doesNotMatch(renderServices(rome), /data-system="traffic"/);
});

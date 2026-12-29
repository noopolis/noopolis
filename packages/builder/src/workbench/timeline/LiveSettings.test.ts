import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { prepareSession } from "../../simulation/live/index.ts";
import { LiveSettings, hasTransitSettings } from "./LiveSettings.tsx";

function switches(project: Society) {
  const input = prepareSession(project).input!;
  const html = renderToStaticMarkup(createElement(LiveSettings, {
    project, input, section: "transit", onSave: async () => {}, close: () => {},
  }));
  const switches = [...html.matchAll(/Accidents\s*<select name="accidents" aria-label="Accidents">(.+?)<\/select>/g)];
  if (switches.length) assert.ok(hasTransitSettings(project, input));
  return switches.map(match => match[1]!.match(/<option value="(on|off)" selected/)?.[1]);
}

test("the transport panel has one Accidents switch and preserves the choice on reopening", () => {
  const berlin = validateSociety(registryDocument("society/berlin"));
  assert.deepEqual(switches(berlin), ["on"]);
  berlin.liveSession!.accidents = false;
  assert.deepEqual(switches(berlin), ["off"]);
  delete berlin.liveSession!.accidents;
  assert.deepEqual(switches(berlin), ["off"]);
  assert.deepEqual(switches(validateSociety(registryDocument("society/pompeii"))), []);
});

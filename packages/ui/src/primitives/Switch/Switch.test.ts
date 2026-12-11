import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";

// What each rule of the switch's stylesheet animates.
function transitions(): Map<string, string> {
  const css = readFileSync(new URL("./Switch.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const found = new Map<string, string>();
  for (const [, selector = "", body = ""] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    found.set(selector.trim().replace(/\s+/g, " "), /transition\s*:\s*([^;]+);/.exec(body)?.[1] ?? "");
  return found;
}

test("a switch shows its new state in the first frame after a click: only the knob slides", () => {
  const rules = [...transitions()].filter(([selector]) => /\.ui-switch(?!-row|-copy|-label|-desc)|checkbox/.test(selector));
  assert.ok(rules.length > 0);
  for (const [selector, transition] of rules)
    assert.doesNotMatch(transition, /background|border|color|all/, selector + " fades its colour in, so it reads as unchanged right after a click");
  const slide = rules.find(([selector]) => selector.includes(".ui-switch-thumb"))?.[1] ?? "";
  assert.match(slide, /^transform \.\d+s$/);
});

// Guardrails for the central colour and design tokens: every text and background pair in BOTH dark
// and light themes meets WCAG 2.2 AA, categorical sets stay apart under simulated colour vision
// deficiencies and the primary UI accent stays off semaphore hues. The builder's stylesheet test keeps raw
// colours out of every other stylesheet.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { contrast, declarations, distance, hue, over, parseColor, type Deficiency, type Rgba } from "./color-test-support.ts";
import { tones } from "../foundations/tones.ts";

const blocks = declarations(new URL("./colors.css", import.meta.url));
const tokenBlocks = declarations(new URL("./tokens.css", import.meta.url));
const darkRoot = blocks.get(":root") ?? new Map<string, string>();
const lightRoot = blocks.get(':root[data-theme="light"]') ?? new Map<string, string>();

const themeRoots = [
  { name: "dark", root: darkRoot, tonePrefix: "" },
  { name: "light", root: lightRoot, tonePrefix: ':root[data-theme="light"] ' },
] as const;

function resolveToken(name: string, root: Map<string, string>, scope: Map<string, string> = root, depth = 0): string {
  const value = scope.get(name) ?? root.get(name) ?? darkRoot.get(name);
  if (value === undefined) throw Error("No token " + name);
  const alias = value.match(/^var\((--[\w-]+)\)$/)?.[1];
  if (alias && depth < 8) return resolveToken(alias, root, scope.has(alias) ? scope : root, depth + 1);
  return value;
}

const speakers = Array.from({ length: 6 }, (_, i) => "--speaker-" + (i + 1));
const surfaces = ["--surface-base", "--surface-chrome", "--surface-panel", "--surface-raised"];
// The blurred world behind HUD glass: mid-bright backdrop for dark glass, dim backdrop for light glass.
const worldSample: Record<"dark" | "light", Rgba> = {
  dark: [160, 160, 160, 1],
  light: [96, 96, 96, 1],
};

function failures(pairs: [string, Rgba, string, Rgba, number][]): string[] {
  return pairs
    .filter(([, fg, , bg, need]) => contrast(fg, bg) < need)
    .map(([f, fg, b, bg, need]) => `${f} on ${b}: ${contrast(fg, bg).toFixed(2)} < ${need}`);
}

for (const { name, root, tonePrefix } of themeRoots) {
  const color = (tok: string, scope?: Map<string, string>): Rgba => parseColor(resolveToken(tok, root, scope));

  test(`${name}: text tokens meet 4.5:1 on every surface and HUD inks on glass over the world`, () => {
    const text = [
      "--text-strong", "--text-muted", "--text-faint", "--accent", "--brand",
      "--positive", "--negative", "--warning", "--info",
      "--group-blue", "--group-coral", "--group-green", "--group-gold", ...speakers,
    ];
    const hud = ["--ink-strong", "--ink-soft", "--ink-dim", "--ink-on-soft", "--positive", "--negative", ...speakers];
    const world = worldSample[name];
    const glass: Record<string, Rgba> = {
      "--glass over the world": over(color("--glass"), world),
      "--glass-strong over the world": over(color("--glass-strong"), world),
    };
    assert.deepEqual(failures([
      ...text.flatMap((f) => surfaces.map((b): [string, Rgba, string, Rgba, number] => [f, color(f), b, color(b), 4.5])),
      ...hud.flatMap((f) => Object.entries(glass).map(([b, bg]): [string, Rgba, string, Rgba, number] => [f, color(f), b, bg, 4.5])),
      ["--text-on-accent", color("--text-on-accent"), "--accent", color("--accent"), 4.5],
      ["--text-on-accent", color("--text-on-accent"), "--accent-hover", color("--accent-hover"), 4.5],
      ["--brand-ink", color("--brand-ink"), "--brand-fill", color("--brand-fill"), 4.5],
    ]), []);
  });

  test(`${name}: focus rings, control edges and data series meet 3:1 on surfaces`, () => {
    const ui = ["--focus-ring", "--line-control", ...Array.from({ length: 7 }, (_, i) => "--series-" + (i + 1))];
    assert.deepEqual(failures(ui.flatMap((f) => surfaces.slice(0, 3)
      .map((b): [string, Rgba, string, Rgba, number] => [f, color(f), b, color(b), 3]))), []);
  });

  test(`${name}: group colours, status colours and data series stay apart under every simulated deficiency`, () => {
    const closest = (names: string[], kinds: (Deficiency | undefined)[] = [undefined, "protanopia", "deuteranopia", "tritanopia"]): number => {
      let least = Infinity;
      for (const kind of kinds) for (const [i, a] of names.entries()) for (const b of names.slice(i + 1))
        least = Math.min(least, distance(color(a), color(b), kind));
      return least;
    };
    assert.ok(closest(["--group-blue", "--group-coral", "--group-green", "--group-gold"]) >= 10);
    assert.ok(closest(["--positive", "--negative"]) >= 10);
    assert.ok(closest(["--positive", "--negative", "--warning", "--info"]) >= 6);
    assert.ok(closest(Array.from({ length: 7 }, (_, i) => "--series-" + (i + 1))) >= 7.6);
    assert.ok(closest(speakers) >= 8, "speakers stay apart");
  });

  test(`${name}: primary accent stays neutral (never semaphore green, yellow or red)`, () => {
    for (const kind of [undefined, "protanopia", "deuteranopia", "tritanopia"] as const) {
      const accent = hue(color("--accent"), kind);
      assert.ok(accent.chroma < 3, `${name} primary accent chroma ${accent.chroma.toFixed(2)} should stay neutral`);
    }
  });

  test(`${name}: every tonal action meets AA contrast and 3:1 edge contrast`, () => {
    const bar = color("--surface-panel");
    for (const tone of tones) {
      const scope = blocks.get(`${tonePrefix}[data-tone="${tone}"]`);
      assert.ok(scope, `${name} ${tone}`);
      const fill = resolveToken("--tone-fill", root, scope) === "transparent"
        ? bar
        : over(color("--tone-fill", scope), bar);
      assert.ok(contrast(color("--tone-ink", scope), fill) >= 4.5, `${name} ${tone} label`);
      assert.ok(contrast(color("--tone-line", scope), bar) >= 3, `${name} ${tone} edge`);
    }
  });
}

test("central design tokens declare spacing, typography, radii and layout scales in tokens/tokens.css", () => {
  const rootTokens = tokenBlocks.get(":root") ?? new Map<string, string>();
  for (const required of [
    "--sans", "--mono", "--text-sm", "--text-md", "--text-lg", "--text-xl",
    "--space-1", "--space-2", "--space-3", "--space-4", "--space-6",
    "--radius-sm", "--radius-md", "--radius-lg", "--control-sm", "--topbar-height", "--z-modal",
  ]) {
    assert.ok(rootTokens.has(required), "Missing central token " + required);
  }
});

test("feature colour alias sheets (app-colors.css and world-colors.css) only reference declared tokens", () => {
  const sheets = ["./colors.css", "./tokens.css", "./app-colors.css", "./world-colors.css"] as const;
  const declared = new Set<string>();
  for (const sheet of sheets) {
    const parsed = declarations(new URL(sheet, import.meta.url));
    assert.ok(parsed.size > 0, `Expected declarations in ${sheet}`);
    for (const props of parsed.values()) for (const prop of props.keys()) declared.add(prop);
  }
  const unresolved: string[] = [];
  for (const sheet of sheets) {
    const css = readFileSync(new URL(sheet, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const match of css.matchAll(/var\((--[\w-]+)(?:\s*,[^)]+)?\)/g)) {
      const ref = match[1];
      if (ref && !declared.has(ref)) unresolved.push(`${sheet}: ${ref}`);
    }
  }
  assert.deepEqual(unresolved, []);
});

// Unit tests for JSON and YAML syntax tokenization, live validation, formatting, and entry counting.
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { countCodeEntries, formatCode, tokenizeCode, validateCode } from "./code-highlight.ts";
import { type CodeToken } from "./code-tokens.ts";

function flattenKinds(lines: CodeToken[][]): Array<[string, string]> {
  return lines.flat().filter((tok) => tok.text.trim().length > 0).map((tok) => [tok.kind, tok.text]);
}

describe("tokenizeCode (JSON)", () => {
  test("classifies keys, strings, numbers, booleans, null, punctuation, and comments losslessly", () => {
    const sample = [
      "{",
      '  "name": "amsterdam",',
      '  "count": 42.5,',
      '  "active": true,',
      '  "disabled": false,',
      '  "empty": null // trailing note',
      "}",
    ].join("\n");

    const lines = tokenizeCode(sample, "json");
    assert.equal(lines.length, 7);
    assert.equal(
      lines.map((line) => line.map((t) => t.text).join("")).join("\n"),
      sample,
      "JSON tokenization must preserve every character verbatim",
    );

    const pairs = flattenKinds(lines);
    assert.ok(pairs.some(([k, t]) => k === "key" && t === '"name"'));
    assert.ok(pairs.some(([k, t]) => k === "string" && t === '"amsterdam"'));
    assert.ok(pairs.some(([k, t]) => k === "number" && t === "42.5"));
    assert.ok(pairs.some(([k, t]) => k === "boolean" && t === "true"));
    assert.ok(pairs.some(([k, t]) => k === "boolean" && t === "false"));
    assert.ok(pairs.some(([k, t]) => k === "null" && t === "null"));
    assert.ok(pairs.some(([k, t]) => k === "comment" && t === "// trailing note"));
    assert.ok(pairs.some(([k, t]) => k === "punctuation" && t === "{"));
  });
});

describe("tokenizeCode (YAML)", () => {
  test("classifies mappings, numbers, booleans, null, comments, lists, flow collections, and block scalars", () => {
    const sample = [
      "# Weather variables",
      "temperature:",
      "  scope: global # inline comment",
      "  initial: 18.5",
      "  frozen: false",
      "  fallback: null",
      "  tags: [rain, 2, true]",
      "  notes: |",
      "    First line of block scalar",
      "    Second line",
      "next_key: ready",
    ].join("\n");

    const lines = tokenizeCode(sample, "yaml");
    assert.equal(lines.length, 11);
    assert.equal(
      lines.map((line) => line.map((t) => t.text).join("")).join("\n"),
      sample,
      "YAML tokenization must preserve every character verbatim",
    );

    const pairs = flattenKinds(lines);
    assert.ok(pairs.some(([k, t]) => k === "comment" && t === "# Weather variables"));
    assert.ok(pairs.some(([k, t]) => k === "key" && t === "temperature"));
    assert.ok(pairs.some(([k, t]) => k === "key" && t === "scope"));
    assert.ok(pairs.some(([k, t]) => k === "string" && t === "global"));
    assert.ok(pairs.some(([k, t]) => k === "comment" && t === "# inline comment"));
    assert.ok(pairs.some(([k, t]) => k === "number" && t === "18.5"));
    assert.ok(pairs.some(([k, t]) => k === "boolean" && t === "false"));
    assert.ok(pairs.some(([k, t]) => k === "null" && t === "null"));
    assert.ok(pairs.some(([k, t]) => k === "punctuation" && t === "["));
    assert.ok(pairs.some(([k, t]) => k === "string" && t === "First line of block scalar"));
    assert.ok(pairs.some(([k, t]) => k === "key" && t === "next_key"));
  });
});

describe("validateCode", () => {
  test("validates JSON and reports parse errors with line numbers", () => {
    assert.equal(validateCode("", "json").valid, true);
    assert.equal(validateCode('{"a": 1}', "json", { requireMapping: true }).valid, true);
    assert.equal(validateCode("[1, 2]", "json", { requireMapping: true }).valid, false);

    const bad = validateCode('{\n  "a": 1,\n  "b": [,\n}', "json");
    assert.equal(bad.valid, false);
    assert.ok(bad.message.length > 0);
  });

  test("validates YAML mappings and reports exact error lines", () => {
    assert.equal(validateCode("", "yaml").valid, true);
    assert.equal(validateCode("temp:\n  initial: 20", "yaml", { requireMapping: true }).valid, true);
    assert.equal(validateCode("- one\n- two", "yaml", { requireMapping: true }).valid, false);

    const bad = validateCode("temp:\n  initial: [1, 2\nnext: 3", "yaml");
    assert.equal(bad.valid, false);
    assert.ok(typeof bad.line === "number" && bad.line >= 2);
  });
});

describe("formatCode and countCodeEntries", () => {
  test("pretty-prints JSON and formats YAML", () => {
    const formattedJson = formatCode('{"b":2,"a":[1,2]}', "json");
    assert.equal(formattedJson.ok, true);
    if (formattedJson.ok) {
      assert.equal(formattedJson.text, '{\n  "b": 2,\n  "a": [\n    1,\n    2\n  ]\n}');
    }

    const formattedYaml = formatCode("temp:\n    initial: 20", "yaml");
    assert.equal(formattedYaml.ok, true);
    if (formattedYaml.ok) {
      assert.equal(formattedYaml.text, "temp:\n  initial: 20");
    }
  });

  test("counts top-level entries cleanly", () => {
    assert.equal(countCodeEntries("", "yaml"), 0);
    assert.equal(countCodeEntries("a:\n  x: 1\nb:\n  y: 2", "yaml"), 2);
    assert.equal(countCodeEntries('{"a":1,"b":2,"c":3}', "json"), 3);
    assert.equal(countCodeEntries("a: [unclosed", "yaml"), null);
  });
});

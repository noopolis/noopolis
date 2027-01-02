import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

// A heard line names its speaker as people do, never by id. A test scene that uses an id there hides a wrong comparison.
test("no hand-made heard line in our tests has an id as its speaker", () => {
  const wrong: string[] = [];
  for (const file of readdirSync(import.meta.dirname).filter(f => /^personal-.*\.test\.ts$/.test(f)))
    for (const [i, line] of readFileSync(import.meta.dirname + "/" + file, "utf8").split("\n").entries())
      if (/\bcalled\b/.test(line) && /\bband\b|\btext\b/.test(line)) for (const [, key, name] of line.matchAll(/\b(who|speaker): ?"([^"]*)"/g)) if (!/^\p{Lu}/u.test(name!)) wrong.push(file + ":" + (i + 1) + " " + key + " " + name);
  expect(wrong).toEqual([]);
});

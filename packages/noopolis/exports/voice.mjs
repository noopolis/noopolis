// @ts-check
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

/** @param {unknown} lines @returns {string[]} */
export function checkLines(lines) {
  if (!Array.isArray(lines) || !lines.length || lines.some((line) =>
    typeof line !== "string" || !line.trim() || /[\r\n]/u.test(line)))
    throw Error("Give the voice one speaking line per round.");
  return lines;
}

/** @param {{ speaker?: unknown, lines?: unknown }} script */
export function speak({ speaker, lines }) {
  if (typeof speaker !== "string" || !speaker) throw Error("Missing speaker identity.");
  return checkLines(lines).map((text, index) => ({ round: index + 1, speaker, text }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const script = JSON.parse(await readFile(process.argv[2] ?? "", "utf8"));
  let turns = speak(script);
  if (process.argv[3] === "--round") {
    const round = Number(process.argv[4]);
    const turn = turns[round - 1];
    if (!Number.isSafeInteger(round) || round < 1 || !turn) throw Error("Unknown speaking round.");
    turns = [turn];
  }
  for (const turn of turns) process.stdout.write(JSON.stringify(turn) + "\n");
  // Spawnfile supervises resident container processes until the operator stops the organization.
  if (process.argv[3] === "--serve") setInterval(() => {}, 3_600_000);
}

// @ts-check
import { execFile, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execute = promisify(execFile);
const project = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(project, ".rehearsal");
/** @typedef {{ source: string, speakers: string[] }} Unit */
/** @typedef {{ speaker: string, lines: string[] }} Voice */
/** @typedef {{ voice: Voice, config: string, program: string }} Member */
/** @param {string} file @returns {Promise<unknown>} */
const json = async (file) => JSON.parse(await readFile(file, "utf8"));
/** @param {unknown} a @param {unknown} b */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** @param {string} build @param {Unit[]} units */
async function compiledVoices(build, units) {
  /** @type {Map<string, Member>} */
  const found = new Map();
  for (const [index, unit] of units.entries()) {
    const folder = path.join(build, String(index + 1), "runtimes", "scripted-voice", "agents");
    const names = (await readdir(folder)).sort();
    if (!same(names, [...unit.speakers].sort()))
      throw Error("The compiled speakers do not match the roster for " + unit.source);
    for (const id of names) {
      const config = path.join(folder, id, "voice.json");
      const voice = /** @type {Voice} */ (await json(config));
      if (voice.speaker !== id) throw Error("Wrong identity in " + config);
      const prior = found.get(id);
      if (prior && !same(prior.voice, voice)) throw Error("Conflicting compiled scripts for " + id);
      if (!prior) found.set(id, { voice, config, program: path.join(folder, id, "workspace", "voice.mjs") });
    }
  }
  return found;
}

/** @param {string} cli */
async function compile(cli) {
  const { units } = /** @type {{ units: Unit[] }} */ (await json(path.join(project, "rehearsal.json")));
  await mkdir(output, { recursive: true });
  const build = await mkdtemp(path.join(output, "build-"));
  try {
    for (const [index, unit] of units.entries()) {
      const args = ["--adapter", "./harness/adapter.mjs", "compile", unit.source, "--out", path.join(build, String(index + 1))];
      const js = /\.[cm]?js$/u.test(cli);
      const result = spawnSync(js ? process.execPath : cli, js ? [cli, ...args] : args,
        { cwd: project, stdio: "inherit" });
      if (result.error) throw result.error;
      if (result.status !== 0) throw Error("Spawnfile could not compile " + unit.source);
    }
    const speakers = await compiledVoices(build, units);
    await writeFile(path.join(build, "roster.json"), JSON.stringify(units));
    const next = path.join(build, "next");
    await writeFile(next, path.basename(build));
    await rename(next, path.join(output, "current"));
    console.error("Compiled " + speakers.size + " voices in " + units.length + " Spawnfile project(s).");
  } catch (error) {
    await rm(build, { recursive: true, force: true });
    throw error;
  }
}

/** @param {Member} member @param {number} round */
async function perform({ program, config, voice }, round) {
  const { stdout } = await execute(process.execPath, [program, config, "--round", String(round)],
    { env: {}, maxBuffer: 8 * 1024 * 1024 });
  const row = /** @type {{ speaker: string, round: number, text: string }} */ (JSON.parse(stdout));
  if (row.speaker !== voice.speaker || row.round !== round || row.text !== voice.lines[round - 1])
    throw Error("Incorrect performance from " + voice.speaker + " in round " + round);
  return row;
}

async function run() {
  const selected = await readFile(path.join(output, "current"), "utf8").catch((/** @type {NodeJS.ErrnoException} */ error) => {
    if (error.code === "ENOENT") throw Error("Compile the rehearsal first.");
    throw error;
  });
  if (!/^build-[a-zA-Z0-9]+$/u.test(selected)) throw Error("Invalid compiled rehearsal.");
  const build = path.join(output, selected);
  const voices = await compiledVoices(build, /** @type {Unit[]} */ (await json(path.join(build, "roster.json"))));
  const cast = [...voices.keys()].sort().map((id) => /** @type {Member} */ (voices.get(id)));
  const rounds = Math.max(...cast.map(({ voice }) => voice.lines.length));
  const rows = [];
  for (let round = 1; round <= rounds; round++) {
    const next = cast.filter(({ voice }) => round <= voice.lines.length);
    for (let i = 0; i < next.length; i += 4) {
      const batch = await Promise.all(next.slice(i, i + 4).map((member) => perform(member, round)));
      rows.push(...batch);
    }
  }
  process.stdout.write(rows.map((row) => JSON.stringify(row)).join("\n") + "\n");
  console.error(cast.length + " voices performed " + rows.length + " turns.");
}

try {
  const [action, cli, ...extra] = process.argv.slice(2);
  if (action === "compile" && !extra.length) await compile(cli || process.env.SPAWNFILE_BIN || "spawnfile");
  else if (action === "run" && !cli) await run();
  else throw Error("Use node rehearse.mjs compile [spawnfile executable] or node rehearse.mjs run.");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

// Pilot evidence (local only, not a test): high-resolution front, three-quarter and profile views of customizable
// bases on the live rig path (character-stage-test-support.ts), with head turns, for neutral, seeded and extreme
// looks, beside the Appearance portrait of the same look (character-portrait.ts).
// Usage: start `pnpm dev --port 5311` in this package, then
//   NOOPOLIS_PLAYWRIGHT=playwright-core node scripts/character-stage-probe.ts <out folder> [http://127.0.0.1:5311]
import { mkdirSync, writeFileSync } from "node:fs";
import type { CustomLook, Person } from "@noopolis/model";
import { launchChrome } from "./chrome-driver.ts";

const out = process.argv[2] ?? "stage", server = process.argv[3] ?? "http://127.0.0.1:5311";
// PAINT=1 draws the body red, the head skin as is and the clothes flat, to show the neck join.
const paint = process.env["PAINT"] ? { Exposed: "#ff2020", top: "#20c040", jacket: "#2060ff" } : undefined;
const only = process.env["LOOKS"]?.split(",");
mkdirSync(out, { recursive: true });
const zeros = (n: number): number[] => Array.from({ length: n }, () => 0);
const face = (v: number) => ({ width: v, length: v, jaw: v, chin: v, cheeks: v, nose: v, noseWidth: v, eyes: v, brows: v, lips: v });
const body = (v: number) => ({ height: v, shoulders: v, chest: v, waist: v, hips: v, legs: v, arms: v, build: v });
// The longest identity of 10,000 seeds (seed 3366), for the extreme looks.
const worst = [2.16, -1.98, -1.26, 2.18, 0.12, 1.35, -1.86, -1.86, 0.57, 0.71, 1.62, 0.06];
const looks: Record<string, Record<string, unknown>> = {
  neutral: { face: { ...face(0), identity: zeros(12) }, body: body(0) },
  seeded: {},
  high: { face: { ...face(1), identity: worst }, body: body(1), wear: { layers: ["jacket"] } },
  limit: { face: { ...face(1), identity: zeros(12).map((_, i) => (i % 2 ? -2.5 : 2.5)) }, body: body(0) },
  bodyOnly: { face: { ...face(0), identity: zeros(12) }, body: body(1) },
  controlsOnly: { face: { ...face(1), identity: zeros(12) }, body: body(0) },
  low: { face: { ...face(-1), identity: worst.map((v) => -v) }, body: body(-1) },
};
const adult = { role: "", story: "", goal: "", instructions: "", teamIds: [], tools: [] };
const people: Person[] = [
  { ...adult, id: "nico", name: "Nico Costa", age: 28, character: "custom/man" },
  { ...adult, id: "stage-man", name: "Stage man", age: 36, character: "custom/man" },
  { ...adult, id: "stage-woman", name: "Stage woman", age: 34, character: "custom/woman" },
];
const views = [
  { name: "front", yaw: 0 }, { name: "three-quarter", yaw: Math.PI / 4 }, { name: "profile", yaw: Math.PI / 2 },
  { name: "front-turn-left", yaw: 0, turn: .8 }, { name: "three-quarter-turn-right", yaw: Math.PI / 4, turn: -.8 },
];

const browser = await launchChrome(), page = await browser.newPage({ viewport: { width: 1200, height: 900 } }), errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(server + "/");
const report: Record<string, unknown> = {};
for (const person of people) for (const [label, appearance] of Object.entries(looks)) {
  if (only && !only.includes(label)) continue;
  const who: Person = { ...person, appearance };
  const result = await page.evaluate(async ({ who, views, paint }) => {
    // The page imports these through the dev server; only what the probe calls is typed here.
    type Pictures = { name: string; png: string }[];
    const load = <T,>(path: string): Promise<T> => import(/* @vite-ignore */ path);
    const stage = await load<{ renderCharacterStage(shot: object): Promise<Pictures> }>("/src/worlds/shared/three/character-stage-test-support.ts");
    const portrait = await load<{ drawCharacterPortrait(canvas: HTMLCanvasElement, look: CustomLook, frame: "face"): Promise<boolean> }>(
      "/src/worlds/shared/three/character-portrait.ts");
    const { customLook } = await load<{ customLook(person: Person): CustomLook | undefined }>("/@id/@noopolis/model");
    const t0 = performance.now();
    const pictures = await stage.renderCharacterStage({ person: who, views, size: 1024, ...(paint && { paint }) });
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "width:560px;height:700px;position:fixed;left:0;top:0";
    document.body.append(canvas);
    const look = customLook(who);
    const drawn = look ? await portrait.drawCharacterPortrait(canvas, look, "face") : false;
    const png = canvas.toDataURL("image/png");
    canvas.remove();
    return { pictures, portrait: drawn ? png : "", ms: Math.round(performance.now() - t0) };
  }, { who, views, paint });
  const base = `${out}/${person.id}-${label}`;
  for (const p of result.pictures) writeFileSync(`${base}-${p.name}.png`, Buffer.from(p.png.split(",")[1] ?? "", "base64"));
  if (result.portrait) writeFileSync(`${base}-portrait.png`, Buffer.from(result.portrait.split(",")[1] ?? "", "base64"));
  report[base] = { pictures: result.pictures.length, portrait: !!result.portrait, ms: result.ms };
  console.log(base, JSON.stringify(report[base]));
}
writeFileSync(`${out}/report.json`, JSON.stringify({ report, errors }, null, 1));
await browser.close();

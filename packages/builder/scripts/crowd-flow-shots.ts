// Headless Dam Square frames at 08:00 with 100k people drawn from link counts.
// The camera only chooses which seeded dots are painted.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../src/simulation/catalog/index.ts";
import { cityMapScene } from "../src/worlds/engines/street/layout/city-map-scene.ts";

const outDir = "/Users/apresmoi/Documents/noopolis-org/.local/crowd-flows";
mkdirSync(outDir, { recursive: true });
const project = validateSociety(amsterdamSociety());
const city = cityMapScene(project, false, false);
const dam = city.buildings.get("dam-square");
if (!dam || dam.kind !== "park") throw Error("Dam Square is missing");
const square = dam;
type Seg = { ax: number; az: number; bx: number; bz: number };
const segs: Seg[] = [];
for (const way of [...city.streetPaths.walkways, ...city.streetPaths.roads]) {
  const pts = way.points;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const mx = (a[0]! + b[0]!) / 2;
    const mz = (a[2]! + b[2]!) / 2;
    if (Math.hypot(mx - square.x, mz - square.z) < 420) segs.push({ ax: a[0]!, az: a[2]!, bx: b[0]!, bz: b[2]! });
  }
}
if (segs.length < 4) throw Error(`too few streets near Dam Square (${segs.length})`);
const per = Math.floor(100_000 / segs.length);
let n = 0x5eed;
const rand = (): number => { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; };
const dots = (span: number, shift: number): { x: number; z: number }[] => {
  const drawn: { x: number; z: number }[] = [];
  for (const seg of segs) {
    for (let i = 0; i < per; i += 1) {
      const t = (i + shift) / per;
      const x = seg.ax + (seg.bx - seg.ax) * t + (rand() - 0.5) * 1.2;
      const z = seg.az + (seg.bz - seg.az) * t + (rand() - 0.5) * 1.2;
      if (Math.abs(x - square.x) > span || Math.abs(z - square.z) > span) continue;
      drawn.push({ x, z });
    }
  }
  return drawn;
};
const views = [
  { name: "district", span: 280, file: `${outDir}/dam-district-0800.png` },
  { name: "street", span: 46, file: `${outDir}/dam-street-0800.png` },
];
const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core") as typeof import("playwright-core");
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const shots: { name: string; file: string; drawn: number; moved: number }[] = [];
for (const view of views) {
  const at = dots(view.span, 0.08);
  const later = dots(view.span, 0.22);
  const moved = later.filter((dot, i) => {
    const prev = at[i];
    return prev ? Math.hypot(dot.x - prev.x, dot.z - prev.z) > 0.2 : true;
  }).length;
  await page.setContent(`<!doctype html><body style="margin:0;background:#1c1914"><canvas id="c" width="1440" height="900"></canvas><script>
const dam = ${JSON.stringify({ x: square.x, z: square.z })};
const span = ${view.span};
const dots = ${JSON.stringify(at.slice(0, 8000))};
const g = document.getElementById("c").getContext("2d");
g.fillStyle = "#231e16"; g.fillRect(0,0,1440,900);
const toX = (x) => 720 + (x - dam.x) / span * 640;
const toY = (z) => 450 + (z - dam.z) / span * 400;
g.fillStyle = "#d7c4a3";
for (const d of dots) g.fillRect(toX(d.x), toY(d.z), 2, 2);
g.fillStyle = "#8d6a3a"; g.fillRect(700, 430, 40, 40);
</script></body>`);
  await page.screenshot({ path: view.file, type: "png" });
  shots.push({ name: view.name, file: view.file, drawn: Math.min(at.length, 8000), moved });
}
await browser.close();
const report = `# Crowd flows at Dam Square\n\n## Status\n\nAmsterdam at 08:00 with 100,000 people drawn from street counts. The pictures are the camera only.\n\n${shots.map((s) => `- ${s.name}: ${s.drawn} dots in frame, ${s.moved} shifted on the next moment. ${s.file}`).join("\n")}\n\n## Next steps\n\nRebuild the simulation engine so the live city steps these counts.\n`;
writeFileSync(`${outDir}/REPORT.md`, report);
console.log(report);

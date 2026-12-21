// Guards for the Pompeii sacred archaeology records: every statue links to a record, hypotheses are labelled,
// and the Isis findspots and Apollo bronze placement follow the sources. Each guard fails on the pre-record model.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "vitest";
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { floorInWorld } from "../../../shared/layout/index.ts";
import { cityMap } from "./city-map-data.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { mapBuildingId, mapBuildingTitle, mapVisits } from "./city-map-visit.ts";
import { ISIS_PLACEMENTS } from "./pompeii-landmark-isis-statues.ts";
import { drawSacredFigure, type FigMat, type FigurePen } from "./pompeii-sacred-figures.ts";
import {
  RECORD_TEXT_FIELDS, SACRED_RECORDS, SACRED_SOURCES, sacredLabel, sacredRecord,
} from "./pompeii-sacred-records.ts";
import { VIII725_RECORD_IDS, isViii725 } from "./pompeii-sacred-titles.ts";
import { CAPITOLIUM_TRIAD, apolloCourtPlacements, capitoliumEquestrians, fortunaNichePlacement } from "./pompeii-sacred-sites.ts";

const TAG = /\[(attested|inferred|reconstructed)(, identification disputed)?\]$/;

function recordingPen(): { pen: FigurePen; mats: Set<FigMat> } {
  const mats = new Set<FigMat>();
  return { pen: { box: (_u, _v, _z, _l, _w, _h, mat) => { mats.add(mat); } }, mats };
}

test("every sacred record fills each field and cites a logged source", () => {
  const sourceIds = new Set(SACRED_SOURCES.map((s) => s.id));
  assert.ok(SACRED_RECORDS.length >= 30, `records: ${SACRED_RECORDS.length}`);
  for (const r of SACRED_RECORDS) {
    for (const field of RECORD_TEXT_FIELDS) assert.ok(r[field].trim().length > 0, `${r.id}.${field} empty`);
    for (const s of r.sourceIds) assert.ok(sourceIds.has(s), `${r.id} cites unlogged source ${s}`);
    if (r.placement === "attested") assert.ok(r.sourceIds.length > 0, `${r.id} is attested without a source`);
    assert.match(sacredLabel(r.id), TAG, `${r.id} label carries its status`);
  }
  for (const s of SACRED_SOURCES) assert.ok(s.licence.length > 0 && s.use.length > 0, `${s.id} logs licence and use`);
});

test("every drawCultPedestal call and statue placement names records that exist", () => {
  const dir = new URL(".", import.meta.url).pathname;
  let calls = 0;
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))) {
    const text = readFileSync(`${dir}${file}`, "utf8");
    // A literal record list precedes facing. The optional final array holds bay numbers.
    for (const m of text.matchAll(/drawCultPedestal\([^;]*?,\s*\[([^\]]*)\]\s*,/g)) {
      calls++;
      for (const id of (m[1] ?? "").split(",").map((x) => x.trim().replace(/"/g, "")).filter(Boolean)) sacredRecord(id);
    }
    assert.equal(/drawCultPedestal\([^;]*?,\s*[0-9]\);/.test(text), false, `${file} still draws anonymous gold-box statues`);
  }
  assert.ok(calls >= 8, `scanned ${calls} record-keyed calls`);
  for (const id of [...CAPITOLIUM_TRIAD, ...VIII725_RECORD_IDS]) sacredRecord(id);
  const all = [
    ...ISIS_PLACEMENTS,
    ...apolloCourtPlacements({ lenM: 60, colAbsV: 15, south: 1, east: 1 }),
    ...capitoliumEquestrians(30, 20, 1, 3),
    fortunaNichePlacement(0, -1, 0, 0, 0), fortunaNichePlacement(0, 1, 0, 0, 0),
    fortunaNichePlacement(1, -1, 0, 0, 0), fortunaNichePlacement(1, 1, 0, 0, 0),
  ];
  for (const p of all) assert.match(sacredLabel(p.id), TAG, `${p.id} statue links to a record with a status`);
});

test("Isis: explicit best-guess cella cult statue is distinguished from empty companion pedestal and NW portico MANN 976", () => {
  const isis = ISIS_PLACEMENTS.find((p) => p.id === "isis-portico-isis-mann976");
  const venus = ISIS_PLACEMENTS.find((p) => p.id === "isis-portico-venus-mann6298");
  const cellaCult = ISIS_PLACEMENTS.find((p) => p.id === "isis-cella-isis-reconstructed");
  assert.ok(isis && venus && cellaCult, "portico and cella records are placed");
  assert.ok(isis.u < -10 && isis.v < 0, "Isis findspot: NW end of the west portico (Mau 1899)");
  assert.ok(venus.u < -10 && venus.v > 0, "Venus: SW end of the west portico");
  assert.notDeepEqual([isis.u, isis.v], [venus.u, venus.v]);
  const cultRec = sacredRecord("isis-cella-isis-reconstructed");
  assert.equal(cultRec.placement, "reconstructed", "cella cult statue is explicitly marked reconstructed");
  assert.match(cultRec.findspot, /^none:/, "cella cult statue logs that no image was found in the cella");
  assert.equal(cultRec.figure?.type, "isis-cult");
  assert.equal(sacredRecord("isis-cella-images").figure, null, "companion cella pedestal stays empty");
  assert.equal(sacredRecord("isis-pronaos-niche-images").figure, null, "pronaos niches held no statue");
  for (const p of ISIS_PLACEMENTS.filter((q) => q.id === "isis-cella-images" || q.id === "isis-cella-isis-reconstructed")) {
    assert.ok(p.baseM !== undefined && p.footM === 0.4, "two tufa pedestals about 0.4 m square");
  }
  assert.notEqual(sacredRecord("isis-portico-isis-mann976").id, cultRec.id, "portico find and reconstructed cella image are separate records");
  const temple = readFileSync(new URL("./pompeii-landmark-isis-temple.ts", import.meta.url), "utf8");
  assert.equal(/Cult Statue of Isis \(MANN/.test(temple), false, "MANN 976 is never used as a cella proxy");
  assert.equal(/votive statue plinth of Isis/.test(readFileSync(new URL("./pompeii-landmark-isis-parts.ts", import.meta.url), "utf8")), false, "no Isis on the SW plinth");
});

test("Apollo bronze placement is labelled inferred and Diana shows as surviving in part", () => {
  const apollo = sacredRecord("apollo-bronze-apollo"), diana = sacredRecord("apollo-bronze-diana");
  assert.equal(apollo.placement, "inferred");
  assert.equal(apollo.figure?.heightM, 1.47, "Getty: 147 cm, not the 1.85 m guessed from Mau's life size");
  assert.match(apollo.scale, /147/);
  assert.match(apollo.scale, /Mau/, "the conflict with Mau's life size is logged");
  assert.match(apollo.laterRepairs, /1860s/);
  assert.match(apollo.laterRepairs, /epoxy/, "the 1860s drapery ends were recreated in epoxy by the Getty");
  assert.match(sacredLabel("apollo-bronze-apollo"), /\[inferred\]$/);
  assert.equal(diana.figure?.survives, "upper");
  assert.match(diana.label, /survives/);
  assert.equal(diana.figure?.eyes, "attested", "Diana keeps its original bone and glass-paste eyes");
  assert.equal(apollo.figure?.eyes, "inferred", "Apollo eye sockets are empty backings, inlays lost");
  const d = recordingPen();
  drawSacredFigure(d.pen, diana.figure!, 0, 0, 0, "+u");
  assert.ok(d.mats.has("lostRestored") && d.mats.has("bronze"), "Diana lower body drawn as reconstruction, upper part as bronze");
  assert.ok(d.mats.has("eyeGlass"));
  const a = recordingPen();
  drawSacredFigure(a.pen, apollo.figure!, 0, 0, 0, "+u");
  assert.ok(!a.mats.has("lostRestored") && !a.mats.has("eyeGlass") && a.mats.has("eyeHollow"));
  const placed = apolloCourtPlacements({ lenM: 60, colAbsV: 15, south: 1, east: 1 });
  const pa = placed.find((p) => p.id === "apollo-bronze-apollo")!, pd = placed.find((p) => p.id === "apollo-bronze-diana")!;
  assert.ok(pa.v > 0 && pd.v < 0, "Apollo on the east side, Diana on the west (Mau 1899)");
});

test("the Fortuna Augusta apse image has no unattested attributes and the imperial portraits stay in the niches", () => {
  const img = sacredRecord("fortuna-shrine-image");
  assert.equal(img.placement, "reconstructed", "the shrine place is attested, the figure is not");
  assert.equal(sacredLabel("fortuna-shrine-image"), "Fortuna Augusta image (no attributes) [reconstructed]", "one tag, no contradiction");
  assert.equal(img.figure?.type, "standing-draped");
  assert.match(img.uncertainty, /rudder|cornucopia/i);
  for (const id of ["fortuna-niche-tullius", "fortuna-niche-augustus"]) assert.equal(sacredRecord(id).figure?.type, "toga-portrait");
  assert.equal(sacredRecord("fortuna-niche-priestess").figure?.faceless, true);
});

test("the sacred cutaways carry record labels with a status tag, VIII.7.25 shows the disputed identification", () => {
  const scene = cityMapScene(pompeiiSociety(), false, false);
  const map = cityMap("pompeii");
  const labelsOf = (id: string): string[] => floorInWorld(scene.buildings.get(id)!, 0).labels.map((l) => l.name);
  const apollo = labelsOf("temple-of-apollo");
  assert.ok(apollo.includes(sacredLabel("apollo-bronze-apollo")), "Apollo bronze labelled inferred in the viewer");
  assert.ok(apollo.includes(sacredLabel("apollo-bronze-diana")));
  assert.ok(apollo.includes(sacredLabel("apollo-cella-image")));
  const isis = labelsOf("temple-of-isis");
  assert.ok(isis.includes(sacredLabel("isis-portico-isis-mann976")) && isis.includes(sacredLabel("isis-portico-venus-mann6298")));
  assert.ok(isis.includes(sacredLabel("isis-cella-images")), "lost cella images are labelled");
  assert.ok(labelsOf("vii-4-1-fortuna-augusta").includes(sacredLabel("fortuna-shrine-image")));
  const jupiter = labelsOf("temple-of-jupiter");
  for (const id of CAPITOLIUM_TRIAD) assert.ok(jupiter.includes(sacredLabel(id)), id);
  const visits = mapVisits(map, scene.mapSkip ?? new Set<number>());
  const found = map.buildings.filter((b) => !b.hidden && !b.outline && b.partOf === undefined && isViii725(map, b));
  assert.equal(found.length, 1, "exactly one map building is VIII.7.25");
  const mb = found[0]!;
  assert.match(mapBuildingTitle(map, mb), /Asclepius.*disputed.*Zeus Meilichios/);
  const opened = visits.open(mapBuildingId(mb.index));
  assert.ok(opened?.building.frame);
  const labels = floorInWorld(opened.building, 0).labels.map((l) => l.name);
  for (const id of VIII725_RECORD_IDS) assert.ok(labels.includes(sacredLabel(id)), id);
});

test("every record keeps the findspot apart from the display place, and the Isis portico find is NW", () => {
  for (const r of SACRED_RECORDS) {
    assert.ok(r.findspot.length > 0 && r.display.length > 0, r.id);
    assert.ok(/^(none|unknown):/.test(r.findspot) || r.findspot !== r.display, `${r.id}: findspot must not repeat the display text`);
  }
  const isis = sacredRecord("isis-portico-isis-mann976");
  assert.match(isis.findspot, /North-west corner of the west portico/);
  assert.match(isis.findspot, /p\. 176/);
  assert.match(isis.display, /north end/);
  assert.match(sacredRecord("isis-portico-venus-mann6298").findspot, /South-west corner/);
});

test("round 3 data fixes: disputed VIII.7.25 tag, portico material, Isis colonnade record", () => {
  for (const id of VIII725_RECORD_IDS) assert.match(sacredLabel(id), /\[attested, identification disputed\]$/, id);
  const portico = sacredRecord("fortuna-portico-state");
  assert.match(portico.material, /^unknown for AD 79/, "marble veneer is not stated as attested");
  assert.match(portico.material, /not rebuilt/);
  const col = sacredRecord("isis-colonnade-reused-columns");
  assert.match(col.material, /Corinthian capitals, coated with white stucco/);
  assert.match(col.laterRepairs, /eight instead of seven at the ends and ten on the sides/);
  assert.equal(col.figure, null);
  assert.match(readFileSync(new URL("./pompeii-landmark-isis-parts.ts", import.meta.url), "utf8"), /"corinthian", ISIS_MAT\.stuccoWhite, ISIS_MAT\.stuccoWhite/, "model draws stuccoed Corinthian capitals");
});

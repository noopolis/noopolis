// Archaeological record store for Pompeii sacred statuary: one validated record per object, kept as data.
// Every record separates object, context, date, findspot, display, scale, material, pose, surviving parts, repairs, source and uncertainty.
import apollo from "./pompeii-sacred-records-apollo.json" with { type: "json" };
import capitolium from "./pompeii-sacred-records-capitolium.json" with { type: "json" };
import fortuna from "./pompeii-sacred-records-fortuna.json" with { type: "json" };
import isis from "./pompeii-sacred-records-isis.json" with { type: "json" };
import other from "./pompeii-sacred-records-other.json" with { type: "json" };
import sources from "./pompeii-sacred-sources.json" with { type: "json" };

/** How firmly the model position and look are supported. */
export type SacredStatus = "attested" | "inferred" | "reconstructed";

export type FigureType =
  | "archer" | "isis-archaic" | "isis-cult" | "venus-anadyomene" | "standing-draped" | "herm"
  | "child-god" | "dionysus" | "toga-portrait" | "seated-god" | "equestrian";

export interface SacredFigureSpec {
  type: FigureType;
  heightM: number;
  pedestalM: number;
  eyes?: "attested" | "inferred";
  survives?: "upper";
  faceless?: boolean;
  tint?: "terracotta";
}

export interface SacredRecord {
  id: string;
  site: string;
  object: string;
  context: string;
  date: string;
  /** Where the excavators found it, or "none"/"unknown" with a reason. Never the display place. */
  findspot: string;
  /** Where it stood at AD 79 and where the model draws it. */
  display: string;
  scale: string;
  material: string;
  pose: string;
  survivingParts: string;
  laterRepairs: string;
  source: string;
  uncertainty: string;
  placement: SacredStatus;
  /** Set when who the figure shows is argued over, so the viewer tag says so next to the find status. */
  identification?: "disputed";
  ad79State: string;
  label: string;
  figure: SacredFigureSpec | null;
  sourceIds: readonly string[];
}

export interface SacredSource {
  id: string;
  citation: string;
  licence: string;
  use: string;
  notes: string;
}

/** Fields that must hold text: a value, or "unknown" followed by a reason. */
export const RECORD_TEXT_FIELDS = [
  "id", "site", "object", "context", "date", "findspot", "display", "scale", "material", "pose",
  "survivingParts", "laterRepairs", "source", "uncertainty", "ad79State", "label",
] as const;

const STATUSES: readonly SacredStatus[] = ["attested", "inferred", "reconstructed"];
const TYPES: readonly FigureType[] = [
  "archer", "isis-archaic", "isis-cult", "venus-anadyomene", "standing-draped", "herm",
  "child-god", "dionysus", "toga-portrait", "seated-god", "equestrian",
];

const isStatus = (s: string): s is SacredStatus => STATUSES.some((x) => x === s);
const isType = (s: string): s is FigureType => TYPES.some((x) => x === s);

function figureOf(id: string, f: { type: string; heightM: number; pedestalM: number; eyes?: string; survives?: string; faceless?: boolean; tint?: string } | null): SacredFigureSpec | null {
  if (!f) return null;
  if (!isType(f.type)) throw new Error(`sacred record ${id}: unknown figure type ${f.type}`);
  const spec: SacredFigureSpec = { type: f.type, heightM: f.heightM, pedestalM: f.pedestalM };
  if (f.eyes === "attested" || f.eyes === "inferred") spec.eyes = f.eyes;
  if (f.survives === "upper") spec.survives = "upper";
  if (f.faceless) spec.faceless = true;
  if (f.tint === "terracotta") spec.tint = "terracotta";
  return spec;
}

type RawRecord = typeof isis[number] | typeof apollo[number] | typeof capitolium[number] | typeof fortuna[number] | typeof other[number];

function toRecord(raw: RawRecord): SacredRecord {
  if (!isStatus(raw.placement)) throw new Error(`sacred record ${raw.id}: bad placement ${raw.placement}`);
  for (const field of RECORD_TEXT_FIELDS) {
    if (raw[field].trim().length === 0) throw new Error(`sacred record ${raw.id}: empty ${field}`);
  }
  const identification = "identification" in raw ? raw.identification : undefined;
  if (identification !== undefined && identification !== "disputed") throw new Error(`sacred record ${raw.id}: bad identification ${identification}`);
  return {
    ...(identification ? { identification } : {}),
    id: raw.id, site: raw.site, object: raw.object, context: raw.context, date: raw.date, findspot: raw.findspot, display: raw.display,
    scale: raw.scale, material: raw.material, pose: raw.pose, survivingParts: raw.survivingParts,
    laterRepairs: raw.laterRepairs, source: raw.source, uncertainty: raw.uncertainty, placement: raw.placement,
    ad79State: raw.ad79State, label: raw.label, figure: figureOf(raw.id, raw.figure), sourceIds: raw.sourceIds,
  };
}

const ALL: readonly RawRecord[] = [...isis, ...apollo, ...fortuna, ...capitolium, ...other];

export const SACRED_RECORDS: readonly SacredRecord[] = ALL.map(toRecord);
export const SACRED_SOURCES: readonly SacredSource[] = sources;

const BY_ID = new Map(SACRED_RECORDS.map((r) => [r.id, r]));

export function sacredRecord(id: string): SacredRecord {
  const r = BY_ID.get(id);
  if (!r) throw new Error(`unknown sacred record ${id}`);
  return r;
}

/** Viewer label: the record label plus its evidence status, so hypotheses read as hypotheses. */
export const sacredLabel = (id: string): string => {
  const r = sacredRecord(id);
  return r.identification ? `${r.label} [${r.placement}, identification ${r.identification}]` : `${r.label} [${r.placement}]`;
};

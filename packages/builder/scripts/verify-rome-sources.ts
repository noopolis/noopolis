import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bakedStatuses, checkBakedStatuses, checkPlaceStatuses, type BakedMapNames } from "./verify-rome-baked-status.ts";

export interface BaseRecord {
  id?: string;
  lon?: number | null;
  lat?: number | null;
  address?: string | null;
  temple_or_place?: string | null;
  source?: string;
  licence?: string;
  status?: string;
  plan_basis?: string;
  plan_source?: string;
  baked_names?: string[];
  district?: string;
  name?: string;
  subject?: string;
  deity_or_figure?: string;
  classical_type?: string;
  commons_title?: string;
  url?: string;
  local_file?: string;
  rooms?: Array<{ code?: string; function?: string; dimensions_m?: string }>;
}

interface DatasetFile {
  kind?: string;
  district?: string;
  districts?: BaseRecord[];
  places?: BaseRecord[];
  buildings?: BaseRecord[];
  items?: BaseRecord[];
  images?: BaseRecord[];
  rejected?: Array<{ candidate: string; reason: string }>;
}

const VALID_STATUS = new Set(["excavated", "attested_fur", "reconstructed", "guessed"]);
const VALID_PLAN_BASIS = new Set(["excavated", "reconstructed from a published plan", "typological", "guess"]);
const TYPOLOGICAL_SOURCE = /\b(comparative\s+typolog|typolog(y|ical)|prostyle\s+type\s+exemplar)\b/i;
const FORBIDDEN_SOURCES = [/google\s*(earth|3d\s*tiles|maps|street\s*view)/i];
const FORBIDDEN_IMAGE_LICENCES = [
  /cc\s*by-nc/i,
  /noncommercial/i,
  /all\s*rights\s*reserved/i,
  /restricted/i,
];
const FORBIDDEN_SEXUAL = [
  /\bpriapus\b/i,
  /\bphall(us|ic)\b/i,
  /\berotic\b/i,
  /\bpornograph/i,
  /\blupanar\b/i,
  /\bbrothel\b/i,
  /\bpedic/i,
  /\bfellat/i,
  /\bfutuo\b/i,
];
const ALLOWED_IMAGE_LICENCES = [
  /^public\s*domain$/i,
  /^pd$/i,
  /^cc0(\s*1\.0)?$/i,
  /^cc\s*by(\s*[0-9.]+)?$/i,
  /^cc\s*by-sa(\s*[0-9.]+)?$/i,
];

const scriptPath = fileURLToPath(import.meta.url);
const here = join(dirname(scriptPath), "rome-sources");
const evidenceDir = resolve(here, "../../../../../.local-evidence/cities/rome/sources");
const imageRoot = join(evidenceDir, "images");
const creditsCsvPath = join(imageRoot, "credits.csv");

export interface RomeSourcesVerification {
  errors: string[];
  summary: Record<string, { total: number; cm: number }>;
}

function checkLineLimitAndEmDash(filePath: string, label: string, errors: string[]): void {
  const raw = readFileSync(filePath, "utf8");
  const lines = raw.split("\n");
  if (lines.length > 399) {
    errors.push(`${label}: exceeds 399-line limit (${lines.length} lines)`);
  }
  if (raw.includes("\u2014")) {
    errors.push(`${label}: contains forbidden em dash`);
  }
}

/** Enforces honest plan_basis/status pairing: a typological or guessed plan can never carry the excavated label. */
export function checkPlanHonesty(loc: string, rec: BaseRecord): string[] {
  const out: string[] = [];
  const basis = rec.plan_basis?.trim();
  const status = rec.status?.trim();
  const sourceText = `${rec.plan_source ?? ""} ${rec.source ?? ""}`;
  if (basis !== undefined) {
    if (!VALID_PLAN_BASIS.has(basis)) {
      out.push(`${loc}: invalid plan_basis "${basis}" (expected excavated, reconstructed from a published plan, typological, or guess)`);
    }
    if (basis === "typological" && status === "excavated") {
      out.push(`${loc}: typological plan can never carry status "excavated"`);
    }
    if (basis === "guess" && status !== "guessed") {
      out.push(`${loc}: plan_basis "guess" must carry status "guessed", got "${String(status)}"`);
    }
    if (status === "guessed" && (basis === "excavated" || basis === "reconstructed from a published plan")) {
      out.push(`${loc}: status "guessed" contradicts plan_basis "${basis}"`);
    }
    if (basis === "reconstructed from a published plan" && status === "excavated") {
      out.push(`${loc}: plan_basis "reconstructed from a published plan" should not carry status "excavated"`);
    }
    if (basis === "excavated" && TYPOLOGICAL_SOURCE.test(sourceText)) {
      out.push(`${loc}: plan_basis "excavated" contradicts typological plan_source "${sourceText.trim()}"`);
    }
  }
  if (status === "excavated" && TYPOLOGICAL_SOURCE.test(sourceText)) {
    out.push(`${loc}: typological source cannot carry status "excavated"`);
  }
  return out;
}

function checkRecord(
  file: string, idx: number, rec: BaseRecord, isImageFile: boolean, creditedFiles: Set<string>, errors: string[],
): void {
  const loc = `${file}[${idx}]`;
  errors.push(...checkPlanHonesty(loc, rec));
  const hasCoords = typeof rec.lon === "number" && typeof rec.lat === "number";
  const hasPlace = Boolean(rec.address || rec.temple_or_place || rec.name || rec.subject);
  if (!hasCoords && !isImageFile && !hasPlace) {
    errors.push(`${loc}: missing coordinates and place identifier`);
  }
  if (hasCoords) {
    if ((rec.lat as number) < 41.86 || (rec.lat as number) > 41.93 || (rec.lon as number) < 12.44 || (rec.lon as number) > 12.54) {
      errors.push(`${loc}: coordinates out of Rome bounds (${rec.lat}, ${rec.lon})`);
    }
  }
  if (!rec.source || rec.source.trim().length === 0) {
    errors.push(`${loc}: missing source`);
  }
  if (!rec.licence || rec.licence.trim().length === 0) {
    errors.push(`${loc}: missing licence`);
  }
  if (!rec.status || !VALID_STATUS.has(rec.status)) {
    errors.push(`${loc}: invalid status "${String(rec.status)}"`);
  }

  const sourceCheck = `${rec.source ?? ""} ${rec.url ?? ""} ${rec.commons_title ?? ""}`;
  for (const pat of FORBIDDEN_SOURCES) {
    if (pat.test(sourceCheck)) {
      errors.push(`${loc}: forbidden source pattern ${pat} matched in "${sourceCheck}"`);
    }
  }

  const contentFields = [rec.name, rec.subject, rec.deity_or_figure, rec.classical_type, rec.commons_title, rec.url]
    .filter((v): v is string => typeof v === "string")
    .join(" ");
  for (const pat of FORBIDDEN_SEXUAL) {
    if (pat.test(contentFields)) {
      errors.push(`${loc}: sexual/erotic exclusion triggered (${pat}) in "${contentFields}"`);
    }
  }

  if (isImageFile) {
    const lic = (rec.licence ?? "").trim();
    for (const bad of FORBIDDEN_IMAGE_LICENCES) {
      if (bad.test(lic)) {
        errors.push(`${loc}: disallowed image licence "${lic}"`);
      }
    }
    if (!ALLOWED_IMAGE_LICENCES.some((ok) => ok.test(lic))) {
      errors.push(`${loc}: image licence "${lic}" not in PD/CC0/CC BY/CC BY-SA allowlist`);
    }
    if (!rec.local_file) {
      errors.push(`${loc}: missing local_file`);
    } else if (existsSync(imageRoot)) {
      const fname = rec.local_file.split("/").pop() ?? "";
      const fullPath = join(imageRoot, fname);
      if (!existsSync(fullPath) || statSync(fullPath).size < 2000) {
        errors.push(`${loc}: local image missing or too small at ${fullPath}`);
      }
      if (creditedFiles.size > 0 && !creditedFiles.has(fname)) {
        errors.push(`${loc}: local image "${fname}" missing from credits.csv`);
      }
    }
  }
}

const romeMapPath = resolve(here, "../../../registry/cities/rome/map.json");

/** The districts whose baked map labels and place records must not claim more than their plans do. */
const BAKED_DISTRICTS: readonly { plans: readonly string[]; places: string }[] = [
  { plans: ["plans-aventine-hills.json", "plans-aventine-emporium.json"], places: "places-aventine.json" },
  { plans: ["plans-caelian.json"], places: "places-caelian.json" },
  { plans: ["plans-esquiline.json", "plans-esquiline-b.json"], places: "places-esquiline.json" },
  { plans: ["plans-quirinal.json"], places: "places-quirinal.json" },
];

function checkBakedLabels(): string[] {
  const read = (file: string): { buildings?: BaseRecord[]; places?: BaseRecord[] } =>
    JSON.parse(readFileSync(join(here, file), "utf8")) as { buildings?: BaseRecord[]; places?: BaseRecord[] };
  const baked = bakedStatuses(JSON.parse(readFileSync(romeMapPath, "utf8")) as BakedMapNames);
  return BAKED_DISTRICTS.flatMap(({ plans: planFiles, places }) => {
    const plans = planFiles.flatMap((f) => read(f).buildings ?? []);
    return [...checkBakedStatuses(plans, baked), ...checkPlaceStatuses(read(places).places ?? [], plans)];
  });
}

export function verifyRomeSources(): RomeSourcesVerification {
  const errors: string[] = [];
  const summary: Record<string, { total: number; cm: number }> = {};
  const creditedFiles = new Set<string>();
  if (existsSync(creditsCsvPath)) {
    const allRows = readFileSync(creditsCsvPath, "utf8").split(/\r?\n/).filter((r) => r.trim().length > 0);
    const header = allRows[0] ?? "";
    if (!header.split(",").map((c) => c.trim()).includes("changes")) {
      errors.push("credits.csv: missing required 'changes' column");
    }
    for (const row of allRows.slice(1)) {
      const fname = row.split(",")[0]?.replace(/^"|"$/g, "");
      if (fname) creditedFiles.add(fname);
    }
  }

  const allFiles = readdirSync(here).sort();
  for (const fname of allFiles) {
    const full = join(here, fname);
    if (fname === "CLAUDE.md") continue;
    checkLineLimitAndEmDash(full, fname, errors);
    if (!fname.endsWith(".json")) continue;

    const data = JSON.parse(readFileSync(full, "utf8")) as DatasetFile;
    const isImageFile = fname.startsWith("images-");
    const isLicenceLog = fname === "licence-log.json";
    if (isLicenceLog) {
      summary[fname] = {
        total: (data.items?.length ?? 0) + (data.rejected?.length ?? 0),
        cm: 0,
      };
      continue;
    }
    const arrays: BaseRecord[][] = [
      data.districts,
      data.places,
      data.buildings,
      data.items,
      data.images,
    ].filter((a): a is BaseRecord[] => Array.isArray(a));

    let total = 0;
    let cm = 0;
    for (const arr of arrays) {
      arr.forEach((rec, i) => {
        checkRecord(fname, i, rec, isImageFile, creditedFiles, errors);
        total += 1;
        if (rec.district === "campus-martius" || data.district === "campus-martius") cm += 1;
      });
    }
    summary[fname] = { total, cm };
  }

  errors.push(...checkBakedLabels());

  const externalReadme = join(evidenceDir, "README.md");
  if (existsSync(externalReadme)) {
    const raw = readFileSync(externalReadme, "utf8");
    if (raw.includes("\u2014")) {
      errors.push("rome/sources/README.md: contains forbidden em dash");
    }
  }
  return { errors, summary };
}

if (process.argv[1] && resolve(process.argv[1]) === scriptPath) {
  const { errors, summary } = verifyRomeSources();
  console.log("Rome Sources Verification Summary:");
  let grandTotal = 0;
  for (const [k, v] of Object.entries(summary)) {
    grandTotal += v.total;
    console.log(`  ${k.padEnd(42)} total=${String(v.total).padStart(4)}  campus_martius=${String(v.cm).padStart(4)}`);
  }
  console.log(`  ${"GRAND TOTAL".padEnd(42)} total=${String(grandTotal).padStart(4)}`);
  if (errors.length > 0) {
    console.error(`\nFAILED with ${errors.length} error(s):`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log("\nALL CHECKS PASSED (0 errors).");
}

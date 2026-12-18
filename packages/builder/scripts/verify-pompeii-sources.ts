import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

interface BaseRecord {
  lon?: number | null;
  lat?: number | null;
  address?: string | null;
  plod_id?: string | null;
  plod_space_id?: string | null;
  source?: string;
  licence?: string;
  status?: string;
  district?: boolean;
  name?: string;
  subject?: string;
  latin_text?: string;
  translation?: string;
  artworks?: string;
  commons_title?: string;
  url?: string;
  local_file?: string;
  key_rooms?: BaseRecord[];
}

interface DatasetFile {
  kind?: string;
  places?: BaseRecord[];
  fountains?: BaseRecord[];
  stepping_stones?: BaseRecord[];
  items?: BaseRecord[];
  inscriptions?: BaseRecord[];
  thermopolia?: BaseRecord[];
  bakeries?: BaseRecord[];
  rooms?: BaseRecord[];
  houses?: BaseRecord[];
  buildings?: BaseRecord[];
  images?: BaseRecord[];
  rejected?: Array<{ candidate: string; reason: string }>;
}

const VALID_STATUS = new Set(["excavated", "reconstructed", "guessed"]);
const FORBIDDEN_SOURCES = [/google\s*(earth|3d\s*tiles|maps|street\s*view)/i, /pompeiiinpictures/i];
const FORBIDDEN_IMAGE_LICENCES = [/cc\s*by-nc/i, /cc\s*by-nd/i, /noncommercial/i, /noderiv/i, /all\s*rights\s*reserved/i, /restricted/i];
const FORBIDDEN_SEXUAL = [/\bpriapus\b/i, /\bphall(us|ic)\b/i, /\berotic\b/i, /\bpornograph/i, /\bpedic/i, /\bfellat/i, /\bfutuo\b/i, /\bfutu/i];
const ALLOWED_IMAGE_LICENCES = [/public\s*domain/i, /^pd/i, /cc0/i, /cc\s*by(?:-sa)?(\s*[0-9.]+)?$/i];

const scriptPath = fileURLToPath(import.meta.url);
const sourcesDir = join(dirname(scriptPath), "pompeii-sources");
const evidenceRoot = resolve(sourcesDir, "../../../../../.local-evidence/cities/pilot/sources/images");
const pilotReadme = resolve(sourcesDir, "../../../../../.local-evidence/cities/pilot/sources/README.md");

export interface PompeiiSourcesVerification {
  errors: string[];
  summary: Record<string, { total: number; district: number }>;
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

function checkRecord(file: string, idx: number, rec: BaseRecord, isImageFile: boolean, errors: string[]): void {
  const loc = `${file}[${idx}]`;
  const hasCoords = typeof rec.lon === "number" && typeof rec.lat === "number";
  const hasAddr = Boolean(rec.address || rec.plod_id || rec.plod_space_id);
  if (!hasCoords && !hasAddr) {
    errors.push(`${loc}: missing both coordinates and address/plod_id`);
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

  // Check sexual/erotic exclusion on active content fields (skip explanatory policy notes)
  const contentFields = [rec.latin_text, rec.translation, rec.subject, rec.commons_title, rec.url]
    .filter((v): v is string => typeof v === "string")
    .join(" ");
  for (const pat of FORBIDDEN_SEXUAL) {
    if (pat.test(contentFields)) {
      errors.push(`${loc}: sexual/erotic exclusion triggered (${pat}) in "${contentFields}"`);
    }
  }
  if (isImageFile && /lupanar|brothel/i.test(`${rec.subject ?? ""} ${rec.commons_title ?? ""} ${rec.url ?? ""}`)) {
    errors.push(`${loc}: Lupanar/brothel image is strictly excluded`);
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
    if (rec.local_file && existsSync(evidenceRoot)) {
      const fname = rec.local_file.split("/").pop() ?? "";
      const fullPath = join(evidenceRoot, fname);
      if (!existsSync(fullPath) || statSync(fullPath).size < 2000) {
        errors.push(`${loc}: local image missing or too small at ${fullPath}`);
      }
    }
  }

  if (Array.isArray(rec.key_rooms)) {
    rec.key_rooms.forEach((rm, rIdx) => {
      checkRecord(`${file}[${idx}].key_rooms`, rIdx, rm, false, errors);
    });
  }
}

export function verifyPompeiiSources(): PompeiiSourcesVerification {
  const errors: string[] = [];
  const summary: Record<string, { total: number; district: number }> = {};

  const allFiles = readdirSync(sourcesDir).sort();
  for (const fname of allFiles) {
    const full = join(sourcesDir, fname);
    if (fname === "CLAUDE.md") continue;
    checkLineLimitAndEmDash(full, fname, errors);
    if (!fname.endsWith(".json")) continue;

    const data = JSON.parse(readFileSync(full, "utf8")) as DatasetFile;
    const isImageFile = fname === "artworks-images.json" || fname === "material-references.json";
    const arrays: BaseRecord[][] = [
      data.places,
      data.fountains,
      data.stepping_stones,
      data.items,
      data.inscriptions,
      data.thermopolia,
      data.bakeries,
      data.rooms,
      data.houses,
      data.buildings,
      data.images,
    ].filter((a): a is BaseRecord[] => Array.isArray(a));

    let total = 0;
    let district = 0;
    for (const arr of arrays) {
      arr.forEach((rec, i) => {
        checkRecord(fname, i, rec, isImageFile, errors);
        total += 1;
        if (rec.district === true) district += 1;
      });
    }
    summary[fname] = { total, district };
  }

  // Check external pilot README if present
  if (existsSync(pilotReadme)) {
    const raw = readFileSync(pilotReadme, "utf8");
    if (raw.includes("\u2014")) {
      errors.push("pilot/sources/README.md: contains forbidden em dash");
    }
  }

  return { errors, summary };
}

if (process.argv[1] && resolve(process.argv[1]) === scriptPath) {
  const { errors, summary } = verifyPompeiiSources();
  console.log("Pompeii Sources Verification Summary:");
  for (const [k, v] of Object.entries(summary)) {
    console.log(`  ${k.padEnd(48)} total=${String(v.total).padStart(4)}  district=${String(v.district).padStart(4)}`);
  }
  if (errors.length > 0) {
    console.error(`\nFAILED with ${errors.length} error(s):`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log("\nALL CHECKS PASSED (0 errors).");
}

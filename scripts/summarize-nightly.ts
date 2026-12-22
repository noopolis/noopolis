import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

interface VitestAssertion {
  fullName?: string;
  title?: string;
  status?: string;
  failureMessages?: string[];
}

interface VitestFileResult {
  name?: string;
  status?: string;
  message?: string;
  assertionResults?: VitestAssertion[];
}

interface VitestJsonReport {
  numTotalTests?: number;
  numPassedTests?: number;
  numFailedTests?: number;
  numPendingTests?: number;
  numTodoTests?: number;
  numTotalTestSuites?: number;
  numFailedTestSuites?: number;
  success?: boolean;
  testResults?: VitestFileResult[];
}

export interface FailedTestItem {
  file: string;
  test: string;
  reason: string;
}

export interface NightlySummary {
  shards: number;
  passed: number;
  failed: number;
  skipped: number;
  failures: FailedTestItem[];
}

function shortReason(messages: readonly string[] | undefined, fallback = "failed"): string {
  const first = messages?.find((line) => line.trim().length > 0) ?? fallback;
  const line = first.split(/\r?\n/u).find((part) => part.trim().length > 0)?.trim() ?? fallback;
  return line.length > 180 ? `${line.slice(0, 177)}...` : line;
}

function relativeFile(filePath: string, root: string): string {
  const normalized = filePath.replace(/\\/gu, "/");
  const base = root.replace(/\\/gu, "/").replace(/\/+$/u, "") + "/";
  if (normalized.startsWith(base)) return normalized.slice(base.length);
  const idx = normalized.indexOf("/packages/");
  if (idx >= 0) return normalized.slice(idx + 1);
  const scriptIdx = normalized.indexOf("/scripts/");
  if (scriptIdx >= 0) return normalized.slice(scriptIdx + 1);
  const webIdx = normalized.indexOf("/website/");
  if (webIdx >= 0) return normalized.slice(webIdx + 1);
  return normalized;
}

export function summarizeReports(dir: string, repoRoot: string = process.cwd()): NightlySummary {
  const summary: NightlySummary = { shards: 0, passed: 0, failed: 0, skipped: 0, failures: [] };
  if (!existsSync(dir)) return summary;
  const files = readdirSync(dir).filter((name) => name.endsWith(".json")).sort();
  for (const name of files) {
    const raw = readFileSync(path.join(dir, name), "utf8");
    const report = JSON.parse(raw) as VitestJsonReport;
    summary.shards += 1;
    summary.passed += report.numPassedTests ?? 0;
    summary.failed += report.numFailedTests ?? 0;
    summary.skipped += (report.numPendingTests ?? 0) + (report.numTodoTests ?? 0);
    for (const suite of report.testResults ?? []) {
      const file = relativeFile(suite.name ?? name, repoRoot);
      const assertions = suite.assertionResults ?? [];
      let recorded = false;
      for (const item of assertions) {
        if (item.status !== "failed") continue;
        recorded = true;
        summary.failures.push({
          file,
          test: item.fullName || item.title || "(unnamed test)",
          reason: shortReason(item.failureMessages),
        });
      }
      if (!recorded && suite.status === "failed") {
        summary.failures.push({
          file,
          test: "(file failed to load or run)",
          reason: shortReason(suite.message ? [suite.message] : undefined, "suite failed"),
        });
      }
    }
  }
  summary.failures.sort((a, b) => a.file.localeCompare(b.file) || a.test.localeCompare(b.test));
  return summary;
}

export function formatSummaryMarkdown(
  summary: NightlySummary,
  results: { build?: string; test?: string; expectedShards?: number } = {},
): string {
  const lines: string[] = [
    "## Full verify summary",
    "",
    `- Shards reported: ${summary.shards}${results.expectedShards ? ` / ${results.expectedShards}` : ""}`,
    `- Tests: ${summary.passed} passed, ${summary.failed} failed, ${summary.skipped} skipped`,
  ];
  if (results.build) lines.push(`- Build job: ${results.build}`);
  if (results.test) lines.push(`- Test job: ${results.test}`);
  if (summary.failures.length > 0) {
    lines.push("", `### Failed tests (${summary.failures.length})`, "");
    for (const item of summary.failures) {
      lines.push(`- \`${item.file}\` > ${item.test}: ${item.reason}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

export function isNightlyGreen(
  summary: NightlySummary,
  results: { build?: string; test?: string; expectedShards?: number } = {},
): boolean {
  if (results.build && results.build !== "success") return false;
  if (results.test && results.test !== "success") return false;
  if (results.expectedShards && summary.shards < results.expectedShards) return false;
  if (summary.shards === 0 || summary.passed === 0) return false;
  return summary.failed === 0 && summary.failures.length === 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? "test-results";
  const expected = Number.parseInt(process.env.EXPECTED_SHARDS ?? "0", 10);
  const results = {
    ...(process.env.BUILD_RESULT ? { build: process.env.BUILD_RESULT } : {}),
    ...(process.env.TEST_RESULT ? { test: process.env.TEST_RESULT } : {}),
    ...(Number.isInteger(expected) && expected > 0 ? { expectedShards: expected } : {}),
  };
  const summary = summarizeReports(dir);
  const markdown = formatSummaryMarkdown(summary, results);
  process.stdout.write(markdown);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
  if (!isNightlyGreen(summary, results)) process.exit(1);
}

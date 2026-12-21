// Assemble the plain-text shipping notices bundled into the static builder, offline.html and website.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { packageFile } from "./package-file.ts";

export const THIRD_PARTY_NOTICES_FILE = "third-party-notices.txt";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

const DIRECT_RUNTIME_LICENSES = [
  "three",
  "react",
  "react-dom",
  "@base-ui/react",
  "fflate",
  "yaml",
] as const;

function section(title: string, body: string): string {
  const rule = "=".repeat(78);
  return `${rule}\n${title}\n${rule}\n\n${body.trim()}\n`;
}

export interface ShippingNotices {
  fontLicense: string;
  notices: string;
}

/** Reads canonical repo notices and bundled package licences into one self-contained text bundle. */
export async function buildShippingNotices(): Promise<ShippingNotices> {
  const [summary, fontLicense, gnmLicense, procThreeLicense, ...pkgLicenses] = await Promise.all([
    readFile(path.join(repoRoot, "THIRD_PARTY.md"), "utf8"),
    readFile(packageFile("@fontsource-variable/dm-sans", "LICENSE"), "utf8"),
    readFile(path.join(repoRoot, "docs/GNM-LICENSE.txt"), "utf8"),
    readFile(path.join(repoRoot, "packages/builder/src/worlds/shared/three/trees/ProcThreeTree.LICENSE"), "utf8"),
    ...DIRECT_RUNTIME_LICENSES.map(async (pkg) => ({
      pkg,
      text: await readFile(packageFile(pkg, "LICENSE"), "utf8"),
    })),
  ]);

  const parts = [
    summary.trim() + "\n",
    section("SIL Open Font License 1.1 (DM Sans / @fontsource-variable/dm-sans)", fontLicense),
    section("Apache License 2.0 & Salvador Medina MIT Notice (Google GNM Head v4, @huggingface/transformers, @mlc-ai/web-llm, Basis Universal)", gnmLicense),
    section("MIT License (ProcThreeTree)", procThreeLicense),
    ...pkgLicenses.map(({ pkg, text }) => section(`Package License (${pkg})`, text)),
  ];

  return {
    fontLicense,
    notices: parts.join("\n"),
  };
}

// The build keeps a module's load-time code only when one of its exports is used (vite.config.ts). A barrel's
// own statements are never used, so a call in a barrel silently vanishes from the app: barrels only declare.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { test } from "vitest";

const roots = ["../../src", "../../../model/src"].map((dir) => path.resolve(import.meta.dirname, dir));
const declares = (statement: ts.Statement): boolean => ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)
  || ts.isVariableStatement(statement) || ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)
  || ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement);
const barrels = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((item) =>
  item.isDirectory() ? barrels(path.join(dir, item.name)) : item.name === "index.ts" ? [path.join(dir, item.name)] : []);

test("barrels only declare, never act on load", () => {
  const found = roots.flatMap(barrels).flatMap((file) => {
    const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
    return source.statements.filter((statement) => !declares(statement))
      .map((statement) => `${path.relative(process.cwd(), file)}: ${statement.getText(source).split("\n")[0]}`);
  });
  assert.deepEqual(found, []);
});

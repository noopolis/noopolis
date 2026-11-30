// @ts-check
import { execFileSync } from "node:child_process";

/** @param {string} project @param {string} tool @param {string[]} args */
export function native(project, tool, args) {
  const cli = process.env[tool.toUpperCase() + "_BIN"] || tool;
  const js = /\.[cm]?js$/u.test(cli);
  return execFileSync(js ? process.execPath : cli, js ? [cli, ...args] : args, {
    cwd: project, encoding: "utf8", stdio: "pipe", timeout: 90_000, maxBuffer: 8 * 1024 * 1024,
  });
}

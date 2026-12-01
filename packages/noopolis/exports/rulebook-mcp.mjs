// @ts-check
// The rulebook tool: a dependency-free MCP server over stdio (newline-delimited JSON-RPC 2.0). It reads the
// civic code an export ships (rulebook.json in the agent's read-only bundle) and the changes this agent made
// (its journal), and lets the agent read the code, change it or report violations as its role allows.
//
// Environment: RULEBOOK_AGENT (the agent id), RULEBOOK_DATA (rulebook.json), RULEBOOK_JOURNAL (a writable
// JSONL file). Each change is journaled with the Simfile `world.act` it stands for (variable:set on the rule's
// variable or the officer's report counter), for a driver to queue with `simfile run --acts`.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

/**
 * @typedef {{ id: string, name: string, rank: number, reportsTo: string | null, permissions: string[] }} Role
 * @typedef {{ id: string, title: string, attributes: string[], deontic: "must" | "may" | "must-not", aim: string,
 *   conditions: string, orElse: string, version: number }} Rule
 * @typedef {{ name: string, roles: Role[], holders: Record<string, string>, rules: Rule[],
 *   government?: { name: string, seat: string } }} Rulebook
 * @typedef {{ id: string, kind: "enact" | "amend" | "repeal" | "report", by: string, ruleId: string,
 *   version: number, rule?: Rule, subject?: string, note?: string,
 *   act: { act_id: string, action: "variable:set", variable: string, value: number, actor: string, principal_id: string } }} Entry
 * @typedef {{ content: { type: "text", text: string }[], isError?: boolean }} ToolResult
 */

const idPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const deontics = { must: "must", may: "may", "must-not": "must not" };
const words = (/** @type {string} */ id) => id.replaceAll("-", "_");
const trimEnd = (/** @type {string} */ text) => text.replace(/[.\s]+$/u, "");

/** @param {Rule} rule @param {Role[]} roles */
export function sentence(rule, roles) {
  const names = rule.attributes.map((id) => roles.find((role) => role.id === id)?.name ?? id);
  const who = names.length ? names.join(", ").replace(/, ([^,]*)$/u, " and $1") : "Everyone";
  const when = trimEnd(rule.conditions), sanction = trimEnd(rule.orElse);
  return who + " " + deontics[rule.deontic] + " " + trimEnd(rule.aim) + (when ? " " + when : "") +
    (sanction ? ", or else " + sanction : "") + ".";
}

/** @param {Rulebook} book @param {Entry[]} journal @returns {Map<string, Rule>} */
export function inForce(book, journal) {
  const rules = new Map(book.rules.map((rule) => [rule.id, rule]));
  for (const entry of journal) {
    if (entry.kind === "repeal") rules.delete(entry.ruleId);
    else if (entry.rule) rules.set(entry.ruleId, entry.rule);
  }
  return rules;
}

/** @param {unknown} value @param {string} name @param {number} max */
function text(value, name, max) {
  if (typeof value !== "string" || value.trim().length > max) throw Error(name + " must be text of at most " + max + " characters.");
  return value.trim();
}

/** @param {Rulebook} book @param {string} agent @param {string} journalPath */
export function createRulebook(book, agent, journalPath) {
  /** @type {Entry[]} */
  const journal = existsSync(journalPath)
    ? readFileSync(journalPath, "utf8").split("\n").filter((line) => line.trim()).map((line) => JSON.parse(line))
    : [];
  const role = book.roles.find((candidate) => candidate.id === book.holders[agent]);
  /** @param {string} permission */
  const may = (permission) => !!role?.permissions.includes(permission);
  /** @param {string} permission @param {string} what */
  const need = (permission, what) => {
    if (!may(permission)) throw Error((role ? "A " + role.name : "An agent without a civic role") + " may not " + what + ".");
  };
  /** @param {Omit<Entry, "id" | "act" | "by">} change @param {string} variable @param {number} value */
  function record(change, variable, value) {
    const id = "j" + (journal.length + 1) + "-" + agent;
    /** @type {Entry} */
    const entry = { id, by: agent, ...change,
      act: { act_id: "civic." + id, action: "variable:set", variable, value, actor: agent, principal_id: "agent:" + agent } };
    appendFileSync(journalPath, JSON.stringify(entry) + "\n");
    journal.push(entry);
    return entry;
  }
  const versions = () => {
    const latest = new Map(book.rules.map((rule) => [rule.id, rule.version]));
    for (const entry of journal) if (entry.rule) latest.set(entry.ruleId, entry.rule.version);
    return latest;
  };
  /** @type {Record<string, { description: string, permission: string, properties: Record<string, unknown>, required: string[],
   *   run(args: Record<string, unknown>): string }>} */
  const tools = {
    read_rulebook: {
      description: "Read the civic code in force: every rule as a sentence, with its id and version.",
      permission: "read", properties: {}, required: [],
      run() {
        need("read", "read the rulebook");
        const rules = [...inForce(book, journal).values()];
        return [book.name + (book.government ? ", kept by " + book.government.name : "") + ". " + rules.length + " rules in force.",
          ...rules.map((rule) => "- " + rule.id + " v" + rule.version + " (" + rule.title + "): " + sentence(rule, book.roles))].join("\n");
      },
    },
    change_rule: {
      description: "Enact a new rule, amend one in force or repeal one. The rule is written in the ADICO grammar: who it applies to " +
        "(role ids, none for everyone), must, may or must-not, the action, when and where, and the sanction.",
      permission: "enact",
      properties: {
        change: { type: "string", enum: ["enact", "amend", "repeal"] }, rule_id: { type: "string" }, title: { type: "string" },
        attributes: { type: "array", items: { type: "string" } }, deontic: { type: "string", enum: ["must", "may", "must-not"] },
        aim: { type: "string" }, conditions: { type: "string" }, or_else: { type: "string" },
      },
      required: ["change", "rule_id"],
      run(args) {
        need("enact", "change the rulebook");
        const id = text(args.rule_id, "rule_id", 48), change = args.change, current = inForce(book, journal).get(id);
        if (!idPattern.test(id)) throw Error("rule_id uses lowercase letters, digits and single hyphens.");
        if (change === "repeal") {
          if (!current) throw Error("Rule " + id + " is not in force.");
          record({ kind: "repeal", ruleId: id, version: 0 }, "law_" + words(id), 0);
          return "Repealed " + id + ".";
        }
        if (change !== "enact" && change !== "amend") throw Error("change is enact, amend or repeal.");
        if (change === "enact" && current) throw Error("Rule " + id + " is already in force; amend it instead.");
        if (change === "amend" && !current) throw Error("Rule " + id + " is not in force, so it cannot be amended.");
        const deontic = args.deontic ?? current?.deontic;
        if (deontic !== "must" && deontic !== "may" && deontic !== "must-not") throw Error("deontic is must, may or must-not.");
        const attributes = args.attributes ?? current?.attributes ?? [];
        if (!Array.isArray(attributes) || attributes.some((a) => !book.roles.some((r) => r.id === a)))
          throw Error("attributes lists role ids from the catalog: " + book.roles.map((r) => r.id).join(", ") + ".");
        const version = (versions().get(id) ?? 0) + 1;
        /** @type {Rule} */
        const rule = { id, title: text(args.title ?? current?.title, "title", 80), attributes, deontic,
          aim: text(args.aim ?? current?.aim, "aim", 240), conditions: text(args.conditions ?? current?.conditions ?? "", "conditions", 240),
          orElse: text(args.or_else ?? current?.orElse ?? "", "or_else", 240), version };
        if (!rule.title || !rule.aim) throw Error("A rule needs a title and an aim.");
        record({ kind: change, ruleId: id, version, rule }, "law_" + words(id), version);
        return (change === "enact" ? "Enacted " : "Amended ") + id + " v" + version + ": " + sentence(rule, book.roles);
      },
    },
    report_violation: {
      description: "Report a violation of a rule in force, naming who broke it if known.",
      permission: "enforce",
      properties: { rule_id: { type: "string" }, subject: { type: "string" }, note: { type: "string" } },
      required: ["rule_id", "note"],
      run(args) {
        need("enforce", "report violations");
        const id = text(args.rule_id, "rule_id", 48), current = inForce(book, journal).get(id);
        if (!current) throw Error("Rule " + id + " is not in force.");
        const count = journal.filter((entry) => entry.kind === "report").length + 1;
        const subject = args.subject === undefined ? undefined : text(args.subject, "subject", 64);
        record({ kind: "report", ruleId: id, version: current.version, note: text(args.note, "note", 240), ...(subject ? { subject } : {}) },
          "civic_reports_" + words(agent), count);
        return "Reported a violation of " + id + " v" + current.version + (subject ? " by " + subject : "") + ".";
      },
    },
    list_reports: {
      description: "List the violation reports this agent's records hold.",
      permission: "judge", properties: {}, required: [],
      run() {
        if (!may("judge") && !may("enforce")) need("judge", "read the reports");
        const reports = journal.filter((entry) => entry.kind === "report");
        return reports.length ? reports.map((r) => "- " + r.id + ": " + r.ruleId + " v" + r.version + (r.subject ? " by " + r.subject : "") +
          ". " + (r.note ?? "")).join("\n") : "No reports.";
      },
    },
  };
  const offered = Object.entries(tools).filter(([name, tool]) => may(tool.permission) || (name === "list_reports" && may("enforce")));
  return {
    journal,
    list: () => offered.map(([name, tool]) => ({ name, description: tool.description,
      inputSchema: { type: "object", properties: tool.properties, required: tool.required } })),
    /** @param {string} name @param {Record<string, unknown>} args @returns {ToolResult} */
    call(name, args) {
      const tool = tools[name];
      try {
        if (!tool) throw Error("Unknown tool " + name + ".");
        return { content: [{ type: "text", text: tool.run(args) }] };
      } catch (error) {
        return { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }], isError: true };
      }
    },
  };
}

/** @param {ReturnType<typeof createRulebook>} rulebook @param {unknown} message @returns {object | undefined} */
export function answer(rulebook, message) {
  if (typeof message !== "object" || message === null || !("method" in message)) return undefined;
  const id = "id" in message ? message.id : undefined;
  if (id === undefined) return undefined;
  const params = "params" in message && typeof message.params === "object" && message.params !== null ? message.params : {};
  /** @param {unknown} result */
  const reply = (result) => ({ jsonrpc: "2.0", id, result });
  if (message.method === "initialize") {
    const version = "protocolVersion" in params && typeof params.protocolVersion === "string" ? params.protocolVersion : "2025-06-18";
    return reply({ protocolVersion: version, capabilities: { tools: {} }, serverInfo: { name: "noopolis-rulebook", version: "1.0.0" } });
  }
  if (message.method === "ping") return reply({});
  if (message.method === "tools/list") return reply({ tools: rulebook.list() });
  if (message.method === "tools/call") {
    const name = "name" in params && typeof params.name === "string" ? params.name : "";
    const args = "arguments" in params && typeof params.arguments === "object" && params.arguments !== null ? params.arguments : {};
    return reply(rulebook.call(name, /** @type {Record<string, unknown>} */ (args)));
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { RULEBOOK_AGENT: agent, RULEBOOK_DATA: data, RULEBOOK_JOURNAL: journal } = process.env;
  if (!agent || !data || !journal) throw Error("Set RULEBOOK_AGENT, RULEBOOK_DATA and RULEBOOK_JOURNAL.");
  const rulebook = createRulebook(JSON.parse(readFileSync(data, "utf8")), agent, journal);
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue;
    let message;
    try { message = JSON.parse(line); }
    catch { process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n"); continue; }
    const response = answer(rulebook, message);
    if (response) process.stdout.write(JSON.stringify(response) + "\n");
  }
}

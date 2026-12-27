import { describe, expect, it } from "vitest";
import { loadMindModule } from "./mind-payload.ts";
import { createOrgMemoryHost, MemoryAccessDeniedError, type OrgMemoryBankSpec } from "./society-org-memory.ts";
import { societyModule } from "./society-payload.ts";

const mind = societyModule(await loadMindModule() as unknown as Record<string, unknown>);

const BANKS: readonly OrgMemoryBankSpec[] = [
  { id: "mara-life", scope: "agent", members: ["mara", "mara-ego", "mara-persona"] },
  { id: "mara-shadow", scope: "private", members: ["mara-shadow"] },
  { id: "mara-council", scope: "team", members: ["mara", "mara-ego", "mara-persona", "mara-shadow"] },
  { id: "household-flat", scope: "household", members: ["mara", "julian"] },
];

describe("org-level scoped browser memory host", () => {
  it("supports authorized register, list, recall, and forget on shared and private Mneme banks", async () => {
    const host = createOrgMemoryHost(mind, { runId: "run-alpha", branchId: "main", banks: BANKS, ledger: "memory" });

    const m1 = await host.register("mara-life", "mara", "Met Julián at the 2016 Buenos Aires Book Fair.");
    const m2 = await host.register("mara-life", "mara-ego", "Mother Beatriz lives alone in Mar del Plata with mild asthma.");
    await host.register("mara-life", "mara", "Secret: worries she is running low on savings.", { sensitivity: "secret" });

    expect(m1.id).toBeTruthy();
    expect(m2.id).toBeTruthy();

    const listed = await host.list("mara-life", "mara-persona");
    expect(listed.map((entry) => entry.text)).toEqual([
      "Secret: worries she is running low on savings.",
      "Mother Beatriz lives alone in Mar del Plata with mild asthma.",
      "Met Julián at the 2016 Buenos Aires Book Fair.",
    ]);
    expect(listed[0]?.secret).toBe(true);

    // Recall filters secret by default and surfaces it when includeSecret is enabled
    const recalled = await host.recall("mara-life", "mara-ego", "Mar del Plata mother asthma", { limit: 2 });
    expect(recalled[0]).toContain("Mother Beatriz");
    expect(recalled.some((line) => line.includes("Secret:"))).toBe(false);

    const recalledSecret = await host.recall("mara-life", "mara", "savings worries", { limit: 2, includeSecret: true });
    expect(recalledSecret[0]).toContain("running low on savings");

    // Forget removes the entry from subsequent lists and recalls
    await host.forget("mara-life", "mara", m1.id, "outdated");
    const afterForget = await host.list("mara-life", "mara");
    expect(afterForget.some((entry) => entry.id === m1.id)).toBe(false);
    expect(afterForget).toHaveLength(2);
  });

  it("denies unauthorized access with MemoryAccessDeniedError across register, list, recall, and forget", async () => {
    const host = createOrgMemoryHost(mind, { runId: "run-acl", branchId: "main", banks: BANKS, ledger: "memory" });
    const life = await host.register("mara-life", "mara", "Teaches Alma Ruiz on Floor 2.");
    const shadow = await host.register("mara-shadow", "mara-shadow", "Resents carrying the rent worry alone.");
    const council = await host.register("mara-council", "mara-ego", "Council agreed to check on Nico tomorrow.");

    const expectDenied = async (bankId: string, agentId: string, eventId: string): Promise<void> => {
      await expect(host.register(bankId, agentId, "unauthorized write")).rejects.toSatisfy(
        (err: unknown) => err instanceof MemoryAccessDeniedError && err.bankId === bankId && err.agentId === agentId && err.operation === "register",
      );
      await expect(host.list(bankId, agentId)).rejects.toSatisfy(
        (err: unknown) => err instanceof MemoryAccessDeniedError && err.bankId === bankId && err.agentId === agentId && err.operation === "list",
      );
      await expect(host.recall(bankId, agentId, "anything")).rejects.toSatisfy(
        (err: unknown) => err instanceof MemoryAccessDeniedError && err.bankId === bankId && err.agentId === agentId && err.operation === "recall",
      );
      await expect(host.forget(bankId, agentId, eventId)).rejects.toSatisfy(
        (err: unknown) => err instanceof MemoryAccessDeniedError && err.bankId === bankId && err.agentId === agentId && err.operation === "forget",
      );
    };

    // Outsider denied on mara-life
    await expectDenied("mara-life", "outsider", life.id);
    // mara-ego denied on mara-shadow
    await expectDenied("mara-shadow", "mara-ego", shadow.id);
    // julian denied on mara-council
    await expectDenied("mara-council", "julian", council.id);

    // Authorized members still see intact memories
    expect((await host.list("mara-shadow", "mara-shadow")).map((e) => e.text)).toEqual(["Resents carrying the rent worry alone."]);
    expect((await host.list("mara-council", "mara-shadow")).map((e) => e.text)).toEqual(["Council agreed to check on Nico tomorrow."]);
  });

  it("isolates banks per (runId, branchId) and cleanly resets consecutive runs", async () => {
    const branchA = createOrgMemoryHost(mind, { runId: "covid-run-1", branchId: "branch-a", banks: BANKS, ledger: "memory" });
    const branchB = createOrgMemoryHost(mind, { runId: "covid-run-1", branchId: "branch-b", banks: BANKS, ledger: "memory" });
    const nextRun = createOrgMemoryHost(mind, { runId: "covid-run-2", branchId: "branch-a", banks: BANKS, ledger: "memory" });

    await branchA.register("household-flat", "mara", "Branch A: Julián confessed about the rent at breakfast.");
    await branchA.register("mara-life", "mara", "Branch A: bought masks at the corner pharmacy.");

    // Branch B and consecutive run 2 see zero state from Branch A
    expect(await branchB.list("household-flat", "julian")).toEqual([]);
    expect(await branchB.list("mara-life", "mara")).toEqual([]);
    expect(await nextRun.list("household-flat", "mara")).toEqual([]);

    // Branch B writes stay isolated from Branch A
    await branchB.register("household-flat", "julian", "Branch B: kept quiet about the loan.");
    expect((await branchA.list("household-flat", "julian")).map((e) => e.text)).toEqual(["Branch A: Julián confessed about the rent at breakfast."]);
    expect((await branchB.list("household-flat", "mara")).map((e) => e.text)).toEqual(["Branch B: kept quiet about the loan."]);

    // Resetting Branch A clears its state completely
    branchA.reset();
    expect(await branchA.list("household-flat", "mara")).toEqual([]);
    expect(await branchA.list("mara-life", "mara")).toEqual([]);
  });

  it("exports private banks under organization/private/mneme-banks and portable banks under organization/raw/mneme-banks", async () => {
    const banks: OrgMemoryBankSpec[] = [
      ...BANKS,
      { id: "public-board", scope: "society", members: ["mara", "julian"], private: false },
    ];
    const host = createOrgMemoryHost(mind, { runId: "export-run", branchId: "main", banks, ledger: "memory" });
    await host.register("mara-shadow", "mara-shadow", "Hides how scared she is of lockdown stretching for months.");
    const h = await host.register("household-flat", "julian", "Promised to fix the kitchen mixer before lunch.");
    await host.forget("household-flat", "julian", h.id, "done");
    await host.register("public-board", "mara", "Building applause starts at 21:00.");

    const files = await host.exportFiles();
    expect(files.map((file) => file.path)).toEqual([
      "organization/private/mneme-banks/household-flat/events.jsonl",
      "organization/private/mneme-banks/mara-shadow/events.jsonl",
      "organization/raw/mneme-banks/public-board/events.jsonl",
    ]);

    const householdEvents = (files[0]?.text ?? "").split("\n").filter(Boolean).map((line) => JSON.parse(line) as { type: string });
    expect(householdEvents.map((e) => e.type)).toEqual(["memory.registered", "memory.forgotten"]);

    const shadowEvents = (files[1]?.text ?? "").split("\n").filter(Boolean).map((line) => JSON.parse(line) as { type: string; content?: { text?: string } });
    expect(shadowEvents).toHaveLength(1);
    expect(shadowEvents[0]?.content?.text).toContain("scared she is of lockdown");
  });
});

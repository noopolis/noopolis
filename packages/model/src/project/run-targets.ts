// Project-declared remote run targets saved in the local project folder (.noopolis/run-targets.json).
// Local execution ("local") is always live-detected; LAN and cloud targets are declared here for later slices.
import { z } from "zod";

export const RUN_TARGETS_FORMAT = "noopolis.run-targets.v1" as const;

export const declaredRunTargetSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/),
  name: z.string().trim().min(1).max(64),
  kind: z.enum(["lan", "cloud"]),
  host: z.string().trim().max(160),
  detail: z.string().trim().max(120),
});

export const runTargetsFileSchema = z.strictObject({
  format: z.literal(RUN_TARGETS_FORMAT),
  selectedTargetId: z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/),
  targets: z.array(declaredRunTargetSchema).max(16),
});

export type DeclaredRunTarget = z.infer<typeof declaredRunTargetSchema>;
export type RunTargetsFile = z.infer<typeof runTargetsFileSchema>;

export function defaultRunTargets(): RunTargetsFile {
  return {
    format: RUN_TARGETS_FORMAT,
    selectedTargetId: "local",
    targets: [
      {
        id: "lan-4090",
        name: "LAN 4090",
        kind: "lan",
        host: "",
        detail: "RTX 4090 · Ollama",
      },
      {
        id: "cloud-box",
        name: "Cloud box",
        kind: "cloud",
        host: "",
        detail: "SSH tunnel · remote Docker",
      },
    ],
  };
}

export function validateRunTargets(input: unknown): RunTargetsFile {
  const parsed = runTargetsFileSchema.parse(input);
  const seen = new Set<string>(["local"]);
  for (const target of parsed.targets) {
    if (seen.has(target.id)) throw new Error(`Duplicate run target id: ${target.id}`);
    seen.add(target.id);
  }
  if (!seen.has(parsed.selectedTargetId)) {
    return { ...parsed, selectedTargetId: "local" };
  }
  return parsed;
}

/** Opt-in for the structured body decision only. Preserve an explicit zero. */
export function checkedTemperature(value: number | string, structured: boolean | undefined): number {
  if (!structured) throw Error("--action-temperature requires --structured-actions.");
  const n = Number(value);
  if (typeof value === "string" && !/^(?:\d+(?:\.\d+)?|\.\d+)$/u.test(value) || !Number.isFinite(n) || n < 0 || n > 2)
    throw Error("Expected a decimal number from 0 to 2 for --action-temperature.");
  return n;
}

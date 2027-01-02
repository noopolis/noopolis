/** A shop reports who was awake at the till when the payment went through.
 * The separate staff notification can arrive later or be missed. */
export interface CounterNotice { staff: string[]; customer: string; notice: string }
export function counterNotice(data: unknown): { counter?: CounterNotice } {
  if (typeof data !== "object" || !data || !("staff" in data) || !("customer" in data) || !("notice" in data)) return {};
  const { staff, customer, notice } = data;
  if (!Array.isArray(staff) || !staff.length || typeof customer !== "string" || !customer ||
      typeof notice !== "string" || !notice.startsWith(customer + " paid $")) return {};
  const ids = (staff as unknown[]).filter((id): id is string => typeof id === "string" && !!id);
  return ids.length === staff.length ? { counter: { staff: [...new Set(ids)], customer, notice } } : {};
}

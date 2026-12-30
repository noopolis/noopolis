/** Explicit elapsed time on wait(for). Never turn a conversational event
 * ("two minutes after she gets back") or an approximate phrase into a timer. */
export function waitDurationSec(raw: string | undefined) {
  const match = /^(?:for\s+)?([1-9]\d{0,4}|(?:an?|one)(?=\s))\s*(s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?)$/u.exec(raw?.trim().toLowerCase() ?? "");
  if (!match?.[1] || !match[2]) return undefined;
  const unit = match[2][0];
  const amount = Number(match[1]) || 1;
  const seconds = amount * (unit === "h" ? 3600 : unit === "m" ? 60 : 1);
  return seconds <= 86400 ? seconds : undefined;
}

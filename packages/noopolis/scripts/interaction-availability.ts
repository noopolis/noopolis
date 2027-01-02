import type { BehaviorTrace } from "@noopolis/model";

/** Move this listener's availability past the prompt. Extending only
 * the spoken line doesn't affect a fragment heard before walking away. */
export function readAhead(line: BehaviorTrace["speech"][number], listener: string, presentedAfterSec: number) {
  const delay = presentedAfterSec + 1, received = line.receipts?.[listener];
  const cut = received?.interruptedAfterSec !== undefined;
  if (cut) received.interruptedAfterSec = delay;
  if (received?.receivedAfterSec !== undefined) received.receivedAfterSec = delay;
  line.estimatedSpeechSec = cut ? Math.max(delay + 1, line.estimatedSpeechSec ?? 0) : delay;
  if (line.endSec !== undefined) line.endSec = line.t + line.estimatedSpeechSec;
}

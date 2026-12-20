// Reads the run's settled payments while the Measure panel is open and keeps them in a SpendingLedger. The ledger starts over
// when the run changes, when the readings restart (the clock went back, as a fresh run does), or when the project does.
import * as React from "react";
import { readPayments } from "../shared/index.ts";
import type { PlaceReadingStore } from "./instrument-readings.ts";
import { SpendingLedger } from "./payment-spending.ts";

export const POLL_MS = 1000;

// One ledger per project, kept while the panel is closed, so reopening it shows the run's sales at once instead of "no run"
// until the first read returns. `resets` is the readings restart the ledger last saw.
const KEPT = new Map<string, { ledger: SpendingLedger; resets: number }>();
const kept = (projectId: string, store: PlaceReadingStore): { ledger: SpendingLedger; resets: number } => {
  let entry = KEPT.get(projectId);
  if (!entry) { entry = { ledger: new SpendingLedger(), resets: store.resets }; KEPT.set(projectId, entry); }
  return entry;
};

export function useSpending(projectId: string, enabled: boolean, store: PlaceReadingStore): { ledger: SpendingLedger; version: number } {
  const entry = React.useMemo(() => kept(projectId, store), [projectId, store]);
  const ledger = entry.ledger;
  const [version, setVersion] = React.useState(0);
  React.useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let busy = false;
    let epoch = 0;
    const poll = async (): Promise<void> => {
      if (busy) return;
      busy = true;
      try {
        if (store.resets !== entry.resets) { entry.resets = store.resets; epoch += 1; ledger.clear(); }
        const from = ledger.from, asked = epoch;
        const page = await readPayments(projectId, from);
        // A reply that was asked before the readings restarted belongs to the old session: drop it.
        if (!alive || asked !== epoch) return;
        ledger.apply(page, from);
        setVersion((n) => n + 1);
      } finally {
        busy = false;
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), POLL_MS);
    return () => { alive = false; window.clearInterval(timer); };
  }, [ledger, entry, enabled, projectId, store]);
  return { ledger, version };
}

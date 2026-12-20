// Reads the run's settled payments while the Measure panel is open and keeps them in a SpendingLedger. The ledger starts over
// when the run changes, when the readings restart (the clock went back, as a fresh run does), or when the project does.
import * as React from "react";
import { readPayments } from "../shared/index.ts";
import type { PlaceReadingStore } from "./instrument-readings.ts";
import { SpendingLedger } from "./payment-spending.ts";

export const POLL_MS = 1000;

export function useSpending(projectId: string, enabled: boolean, store: PlaceReadingStore): { ledger: SpendingLedger; version: number } {
  const ledger = React.useMemo(() => new SpendingLedger(), [projectId]);
  const [version, setVersion] = React.useState(0);
  React.useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let busy = false;
    let resets = store.resets;
    const poll = async (): Promise<void> => {
      if (busy) return;
      busy = true;
      try {
        if (store.resets !== resets) { resets = store.resets; ledger.clear(); }
        const from = ledger.from;
        const page = await readPayments(projectId, from);
        if (!alive) return;
        ledger.apply(page, from);
        setVersion((n) => n + 1);
      } finally {
        busy = false;
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), POLL_MS);
    return () => { alive = false; window.clearInterval(timer); };
  }, [ledger, enabled, projectId, store]);
  return { ledger, version };
}

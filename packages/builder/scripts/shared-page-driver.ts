// One open page that several tests of a file take in turn. Opening a city is most of what a short test costs on a machine
// without a graphics card, so the page stays open, but only while it is provably as it was when it opened: before the next
// test takes it, it is tidied and its state read again. A page that differs in anything, or whose test failed, is closed,
// and the next test opens its own. What one test leaves behind can therefore neither break nor excuse the next.
import { isDeepStrictEqual } from "node:util";

export interface SharedPageRules<P, S> {
  open(): Promise<P>;
  /** Everything a test may leave behind, as plain values. */
  state(page: P): Promise<S>;
  /** Puts the page back by the controls a person has: closes panels, returns to the whole view. */
  tidy(page: P): Promise<void>;
  close(page: P): Promise<void>;
}
interface Kept { key: string; page: unknown; opening: unknown; rules: SharedPageRules<unknown, unknown> }

export interface SharedPage {
  /** The kept page if it was opened for the same `key` and the test before left nothing, else a new one. */
  take<P, S>(key: string, rules: SharedPageRules<P, S>): Promise<P>;
  /** Ends a test's turn. The page of a failed test is closed at once. */
  give(passed: boolean): Promise<void>;
  close(): Promise<void>;
}

const brief = (value: unknown): string => (JSON.stringify(value) ?? "nothing").slice(0, 200);
/** The parts of the state that differ, before and after. */
function changed(before: unknown, after: unknown): string[] {
  const a = before as Record<string, unknown>, b = after as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((name) => !isDeepStrictEqual(a[name], b[name]))
    .map((name) => `${name} (${brief(a[name])} became ${brief(b[name])})`);
}

/** `told` hears why a page was let go instead of serving the next test. */
export function sharedPage(told: (why: string) => void = () => {}, wait = 250): SharedPage {
  let kept: Kept | undefined;
  const drop = async (): Promise<void> => {
    const old = kept;
    kept = undefined;
    await old?.rules.close(old.page);
  };
  /** What the test before left on the page, or undefined. */
  async function leftOn({ page, opening, rules }: Kept): Promise<string | undefined> {
    try {
      await rules.tidy(page);
      let left = changed(opening, await rules.state(page));
      // Some of it is written a moment late, such as the address and the saved design. What stays the same is there to stay.
      for (let same = 0; left.length && same < 4;) {
        await new Promise((done) => setTimeout(done, wait));
        const now = changed(opening, await rules.state(page));
        same = isDeepStrictEqual(now, left) ? same + 1 : 0;
        left = now;
      }
      return left.length ? "its test left another " + left.join(", ") : undefined;
    } catch (error) { return "it could not be tidied: " + String(error).split("\n").slice(0, 4).join(" "); }
  }
  return {
    async take<P, S>(key: string, rules: SharedPageRules<P, S>): Promise<P> {
      if (kept?.key === key) {
        const why = await leftOn(kept);
        if (!why) return kept.page as P;
        told(why);
      }
      await drop();
      const page = await rules.open();
      kept = { key, page, opening: undefined, rules: rules as unknown as Kept["rules"] };
      kept.opening = await rules.state(page);
      return page;
    },
    async give(passed) {
      if (passed || !kept) return;
      told("its test failed");
      await drop();
    },
    close: drop,
  };
}

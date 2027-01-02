import { expect, it, vi } from "vitest";
import { emptySociety } from "@noopolis/model";

vi.mock("../../worlds/contract/index.ts", () => ({ detailedCityData: () => true, offlineStreetData: () => null }));
const { serveMornings } = await import("./morning-before.ts");

class FakeWorker extends EventTarget implements Worker {
  sent: unknown[] = []; ended = false;
  onmessage: Worker["onmessage"] = null;
  onmessageerror: Worker["onmessageerror"] = null;
  onerror: Worker["onerror"] = null;
  say(data: unknown): void { this.onmessage?.(new MessageEvent("message", { data })); }
  postMessage(data: unknown): void { this.sent.push(data); }
  terminate(): void { this.ended = true; }
}
const request = { morning: { project: emptySociety("Flat"), startMinute: 560 } };
function served() {
  const minds = new FakeWorker(), opened: FakeWorker[] = [], news: unknown[] = [];
  serveMornings(minds, () => { const next = new FakeWorker(); opened.push(next); return next; });
  const say = (data: object): void => { minds.dispatchEvent(new MessageEvent("message", { data })); };
  say({ kind: "live-morning", request });
  minds.addEventListener("message", event => { news.push((event as MessageEvent).data); });
  return { minds, opened, news, say };
}

it("lives the morning in a worker of its own, which ends with its answer", () => {
  const { minds, opened: [living], news } = served();
  expect(living!.sent).toEqual([{ request, detailed: true, map: undefined }]);
  living!.say({ kind: "state", phase: "running", morning: "07:35" });
  expect(news).toEqual([{ kind: "state", phase: "running", morning: "07:35" }]);
  living!.say({ type: "society-morning", morning: { people: [] } });
  expect(minds.sent).toEqual([{ type: "society-morning", morning: { people: [] } }]);
  expect(living!.ended).toBe(true);
});

it("ends a morning whose run has stopped, and says when one fails", () => {
  const first = served();
  first.say({ kind: "live-morning" });
  expect(first.opened[0]!.ended).toBe(true);
  first.opened[0]!.say({ type: "society-morning", morning: {} });
  expect(first.minds.sent).toEqual([]);
  const second = served();
  second.opened[0]!.onerror!(Object.assign(new Event("error"), { message: "out of memory", filename: "", lineno: 0, colno: 0, error: undefined }));
  expect(second.minds.sent).toEqual([{ type: "society-morning", error: "out of memory" }]);
});

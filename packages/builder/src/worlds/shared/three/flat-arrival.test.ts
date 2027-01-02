import { afterEach, expect, it, vi } from "vitest";
import { loadHeadFile } from "#real-heads";
import { setRenderLook } from "../../core/index.ts";
import { FlatArrival } from "./flat-arrival.ts";
import { FlatLayer } from "./flat-detail.ts";

vi.mock("#real-heads", () => ({ loadHeadFile: vi.fn(async () => new Uint8Array([1])) }));
const read = vi.mocked(loadHeadFile);

afterEach(() => {
  vi.unstubAllGlobals();
  read.mockClear();
  setRenderLook("current");
});

it.each([false, true])("begins only the four indoor requests together and hands them over once, phone %s", async phone => {
  const arrive = new FlatArrival(phone);
  const suffix = phone ? "-small" : "";
  const names = ["jumper-white-home" + suffix, "jumper-beige-home" + suffix, "woman-a-middle", "man-b-middle"];
  expect(read.mock.calls.map(([name]) => name)).toEqual(names);
  for (const name of names) expect(await arrive.read(name)).toEqual(new Uint8Array([1]));
  expect(read).toHaveBeenCalledTimes(4);
  arrive.dispose();
});

it("passes a failed request to recovery and allows a later retry", async () => {
  read.mockRejectedValueOnce(new Error("offline"));
  const arrive = new FlatArrival(false);
  expect(await arrive.read("jumper-white-home")).toBeUndefined();
  expect(read).toHaveBeenCalledTimes(4);
  expect(await arrive.read("jumper-white-home")).toBeDefined();
  expect(read).toHaveBeenCalledTimes(5);
  arrive.dispose();
});

it("skips the city, begins before the room module arrives, and cancels only the departing view", () => {
  vi.stubGlobal("window", {});
  setRenderLook("detailed");
  const layer = new FlatLayer(), other = new FlatLayer();
  const flat = { beds: [], fixtures: [], near: false, lockdown: true };
  const entry = { ...flat, near: true };
  try {
    layer.prepare(flat, [], { pending: false }, 0);
    layer.prepare({ ...entry, pending: true }, [], { pending: false }, 0);
    expect(read).not.toHaveBeenCalled();
    layer.prepare(entry, [], { pending: false }, 0);
    layer.prepare(entry, [], { pending: false }, 0);
    expect(read).toHaveBeenCalledTimes(4);
    other.prepare(entry, [], { pending: false }, 0);
    layer.prepare(undefined, [], { pending: false }, 0);
    expect(read.mock.calls.map(([, signal]) => signal?.aborted)).toEqual([true, true, true, true, false, false, false, false]);
  } finally { layer.dispose(); other.dispose(); }
});

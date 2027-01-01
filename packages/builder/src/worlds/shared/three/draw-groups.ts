// Hands the graphics process its work in groups of a bounded size. A large city sends over seven million corners in one
// picture, and the driver keeps what it made of them until the whole group is done. Every draw of a context is counted
// where it reaches the context, so nothing can pass uncounted: the scene, shadows, crowds, instances and the last passes.
// Order, arguments and picture stay the same.

/** The most entries (corners or indices, times the instances) in one group. A larger single draw stands alone. */
export const GROUP_ENTRIES = 1_000_000;

/** The switch: `?drawGroups=0` in the address leaves the groups to the browser. */
export const groupsBounded = (search = globalThis.location?.search ?? ""): boolean => new URLSearchParams(search).get("drawGroups") !== "0";

const sum = (counts: Int32Array | Iterable<number>, from: number, draws: number): number => {
  let all = 0;
  for (let i = from; i < from + draws; i++) all += (counts as ArrayLike<number>)[i]!;
  return all;
};

/** Closes a group with one flush when the next draw would make it too large. Without a next draw nothing is sent. */
export function boundDrawGroups(gl: WebGL2RenderingContext, most = GROUP_ENTRIES): void {
  let open = 0;
  const take = (entries: number): void => {
    if (open && entries && open + entries > most) { gl.flush(); open = 0; }
    open += entries;
  };
  const { drawArrays, drawElements, drawArraysInstanced, drawElementsInstanced, getExtension } = gl;
  gl.drawArrays = (mode, first, count) => { take(count); drawArrays.call(gl, mode, first, count); };
  gl.drawElements = (mode, count, type, offset) => { take(count); drawElements.call(gl, mode, count, type, offset); };
  gl.drawArraysInstanced = (mode, first, count, instances) => { take(count * instances); drawArraysInstanced.call(gl, mode, first, count, instances); };
  gl.drawElementsInstanced = (mode, count, type, offset, instances) => { take(count * instances); drawElementsInstanced.call(gl, mode, count, type, offset, instances); };

  // The extension is one object for its context, and another one after a lost context is restored.
  const counted = new WeakSet<object>();
  const several = (multi: WEBGL_multi_draw): void => {
    if (counted.has(multi)) return;
    counted.add(multi);
    const { multiDrawArraysWEBGL: arrays, multiDrawElementsWEBGL: elements } = multi;
    multi.multiDrawArraysWEBGL = (mode, firsts, firstAt, counts, countAt, draws) => { take(sum(counts, countAt, draws)); arrays.call(multi, mode, firsts, firstAt, counts, countAt, draws); };
    multi.multiDrawElementsWEBGL = (mode, counts, countAt, type, offsets, offsetAt, draws) => { take(sum(counts, countAt, draws)); elements.call(multi, mode, counts, countAt, type, offsets, offsetAt, draws); };
  };
  gl.getExtension = ((name: string) => {
    const extension = (getExtension as (name: string) => object | null).call(gl, name);
    if (extension && name === "WEBGL_multi_draw") several(extension as WEBGL_multi_draw);
    return extension;
  }) as typeof gl.getExtension;
  gl.getExtension("WEBGL_multi_draw"); // Whoever already holds it holds this same object.
}

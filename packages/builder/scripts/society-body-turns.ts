type Part = { settled: () => void; wait?: { tick: number; ready: (resume: boolean) => void } };

/** A busy person retains one decision. Only its running part belongs in
 * idle(), so a headless driver can advance the body while the next model
 * call waits. Memory writes and other people's calls settle independently. */
export function bodyTurns(track: (part: Promise<void>) => void) {
  const active = new Map<string, Part>();
  let closed = false;

  function startPart() {
    let settled = () => {};
    track(new Promise<void>(resolve => { settled = resolve; }));
    return settled;
  }
  function release(part: Part, resume: boolean) {
    if (!part.wait) return;
    const { ready } = part.wait;
    delete part.wait;
    part.settled = startPart();
    ready(resume);
  }
  return {
    async run(id: string, begin: () => Promise<void>) {
      if (active.has(id)) throw Error("Overlapping decisions for " + id);
      const part: Part = { settled: startPart() };
      active.set(id, part);
      try { await begin(); }
      finally { active.delete(id); part.settled(); }
    },
    wait(id: string, tick: number): Promise<boolean> {
      const part = active.get(id);
      if (!part || closed) return Promise.resolve(false);
      return new Promise<boolean>(ready => {
        if (part.wait) throw Error("Already waiting for a body frame");
        part.wait = { tick, ready };
        part.settled();
      });
    },
    advance(tick: number) {
      for (const part of active.values()) {
        if (part.wait && part.wait.tick !== tick) release(part, tick > part.wait.tick);
      }
    },
    close() {
      closed = true;
      for (const part of active.values()) release(part, false);
    },
  };
}

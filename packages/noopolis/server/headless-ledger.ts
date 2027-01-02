import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";

// Mneme's browser ledger port. Keep every event, checksum and parent ID as
// written. Only change how the CLI keeps inactive files in RAM between reads.
interface LedgerFile {
  readText(): Promise<string>;
  appendLines(text: string): Promise<void>;
  truncate(): Promise<void>;
}
interface Stream {
  parts: Buffer[];
  tail: string;
}

let serial = 0;
const encode = (s: string) => brotliCompressSync(Buffer.from(s, "utf16le"), {
  params: { [constants.BROTLI_PARAM_QUALITY]: 2 },
});

/** Mneme reads the complete JSONL file on a turn. Reuse the most recent large
 * expansion within a run. Smaller files like markers need no compression. */
export function runLedgers(blockChars = 256 * 1024) {
  let cached: { file: Stream; text: string } | undefined;
  function contents(file: Stream) {
    if (!file.parts.length) return file.tail;
    if (cached?.file !== file) {
      // Release the previous expansion before materializing another person's log.
      cached = undefined;
      const parts = file.parts.map(block => brotliDecompressSync(block).toString("utf16le"));
      cached = { file, text: parts.join("") };
    }
    return cached.text + file.tail;
  }

  return function ledgerFor() {
    const id = ++serial;
    const files = new Map<string, Stream>(), tails = new Map<string, Promise<void>>();
    const io = (name: string): LedgerFile => ({
      async readText() {
        const file = files.get(name);
        return file ? contents(file) : "";
      },
      async appendLines(text: string) {
        if (!text) return;
        const file = files.get(name) ?? { parts: [], tail: "" };
        const joined = file.tail + text;
        if (joined.length >= blockChars) {
          file.parts.push(encode(joined));
          if (cached?.file === file) cached.text += joined;
          file.tail = "";
        } else file.tail = joined;
        files.set(name, file);
      },
      async truncate() {
        if (cached?.file === files.get(name)) cached = undefined;
        files.set(name, { parts: [], tail: "" });
      },
    });

    async function withLock<T>(name: string, work: (file: LedgerFile) => Promise<T>): Promise<T> {
      const prev = tails.get(name) ?? Promise.resolve();
      const result = prev.then(() => work(io(name)));
      const done = result.then(() => {}, () => {});
      tails.set(name, done);
      try { return await result; }
      finally { if (tails.get(name) === done) tails.delete(name); }
    }
    return {
      key: (name: string) => "headless-" + id + ":" + name,
      withLock,
      readText: (name: string) => withLock(name, file => file.readText()),
      appendLines: (name: string, text: string) => withLock(name, file => file.appendLines(text)),
      truncate: (name: string) => withLock(name, file => file.truncate()),
      createExclusive: (name: string) => withLock(name, file => {
        if (files.has(name)) throw Object.assign(Error("ledger marker exists"), { code: "EEXIST" });
        return file.truncate();
      }),
    };
  };
}

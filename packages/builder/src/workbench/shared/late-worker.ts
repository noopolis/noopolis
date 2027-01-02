// The minds' worker brings close to a megabyte of packed code, and nothing of it is needed for the first live picture.
// So a page that is still drawing that picture opens the worker right after it. What the page says before then is kept
// in order, as the worker of a slow connection would find it.

/** Whether a world is on the screen that has not shown its first live frame yet. */
function drawingFirstPicture(): boolean {
  if (typeof document === "undefined" || document.hidden) return false;
  const pane = document.querySelector<HTMLElement>(".orbit-pane");
  if (!pane?.getClientRects().length) return false;
  return pane.dataset["worldLayer"] !== "meshes" || pane.dataset["liveTick"] === undefined;
}

const LOOK_EVERY_MS = 100;
/** A world that cannot be drawn holds the minds back no longer than this. */
const LONGEST_WAIT_MS = 60_000;

type Opened = Pick<Worker, "postMessage" | "terminate" | "addEventListener">;

export class LateWorker extends EventTarget {
  #open: () => Opened;
  #drawing: () => boolean;
  #worker: Opened | undefined;
  #kept: { message: object; ports: MessagePort[] }[] = [];
  #timer: ReturnType<typeof setTimeout> | undefined;
  #since = 0;
  constructor(open: () => Opened, drawing = drawingFirstPicture) { super(); this.#open = open; this.#drawing = drawing; }

  /** A question (`ask`) opens the worker at once: somebody waits for the answer. */
  postMessage(message: { type: string } & Readonly<Record<string, unknown>>, ports: MessagePort[] = []): void {
    if (this.#worker) { this.#worker.postMessage(message, ports); return; }
    if (message.type === "society-stop") { this.#forget(); return; }
    if (message.type === "ask" || !this.#drawing()) { this.#start(); this.postMessage(message, ports); return; }
    this.#kept.push({ message: structuredClone(message), ports });
    if (this.#timer !== undefined) return;
    this.#since = Date.now();
    this.#look();
  }

  terminate(): void { this.#forget(); this.#worker?.terminate(); }

  #look(): void {
    this.#timer = setTimeout(() => {
      if (this.#drawing() && Date.now() - this.#since < LONGEST_WAIT_MS) this.#look();
      else this.#start();
    }, LOOK_EVERY_MS);
  }

  #forget(): void { clearTimeout(this.#timer); this.#timer = undefined; this.#kept = []; }

  #start(): void {
    const worker = this.#worker = this.#open(), kept = this.#kept;
    this.#forget();
    worker.addEventListener("message", ({ data }: MessageEvent<unknown>) => { this.dispatchEvent(new MessageEvent("message", { data })); });
    for (const { message, ports } of kept) worker.postMessage(message, ports);
  }
}

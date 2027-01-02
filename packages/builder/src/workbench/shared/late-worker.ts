// Keep minds' downloads out of the first live picture and its map tiles. Queue messages in order while they draw.
type Drawing = boolean | "tiles";

function drawingOpening(waitForTiles: boolean): Drawing {
  if (typeof document === "undefined" || document.hidden) return false;
  const pane = document.querySelector<HTMLElement>(".orbit-pane");
  if (!pane?.getClientRects().length) return false;
  if (pane.dataset["worldLayer"] !== "meshes" || pane.dataset["liveTick"] === undefined) return true;
  return waitForTiles && pane.dataset["mapOpeningComplete"] === undefined && Number(pane.dataset["mapTilesPending"]) > 0 ? "tiles" : false;
}

const LOOK_EVERY_MS = 100;
/** A world that cannot be drawn holds the minds back no longer than this. */
const LONGEST_WAIT_MS = 60_000;
/** Give slow tiles more time after the first live picture, but let minds run if a request stalls. */
const LONGEST_TILE_WAIT_MS = 90_000;

type Opened = Pick<Worker, "postMessage" | "terminate" | "addEventListener">;

export class LateWorker extends EventTarget {
  #open: () => Opened;
  #drawing: () => Drawing;
  #worker: Opened | undefined;
  #kept: { message: object; ports: MessagePort[] }[] = [];
  #timer: ReturnType<typeof setTimeout> | undefined;
  #since = 0;
  #tilesSince: number | undefined;
  #urgent = false;
  constructor(open: () => Opened, waitForTiles = true, drawing = () => drawingOpening(waitForTiles)) {
    super();
    this.#open = open;
    this.#drawing = drawing;
  }

  /** A question (`ask`) opens the worker at once: somebody waits for the answer. */
  postMessage(message: { type: string } & Readonly<Record<string, unknown>>, ports: MessagePort[] = []): void {
    if (this.#worker) { this.#worker.postMessage(message, ports); return; }
    // A restart can stop the old run just after the user requested the next one.
    if (message.type === "society-stop") { this.#forget(); return; }
    const drawing = message.type === "ask" || this.#urgent ? false : this.#drawing();
    if (!drawing) { this.#start(); this.postMessage(message, ports); return; }
    this.#kept.push({ message: structuredClone(message), ports });
    if (this.#timer !== undefined) return;
    this.#since = Date.now();
    if (drawing === "tiles") this.#tilesSince = this.#since;
    this.#look();
  }

  /** An explicit request for live decisions can take priority while the opening tiles draw. */
  prioritize(): void {
    this.#urgent = true;
    if (!this.#worker && this.#kept.length) this.#start();
  }

  terminate(): void { this.#forget(); this.#worker?.terminate(); }

  #look(): void {
    this.#timer = setTimeout(() => {
      const drawing = this.#drawing();
      const now = Date.now(), tiles = drawing === "tiles";
      const since = tiles ? (this.#tilesSince ??= now) : this.#since;
      if (drawing && now - since < (tiles ? LONGEST_TILE_WAIT_MS : LONGEST_WAIT_MS)) this.#look();
      else this.#start();
    }, LOOK_EVERY_MS);
  }

  #forget(): void { clearTimeout(this.#timer); this.#timer = undefined; this.#tilesSince = undefined; this.#kept = []; }

  #start(): void {
    const worker = this.#worker = this.#open(), kept = this.#kept;
    this.#forget();
    worker.addEventListener("message", ({ data }: MessageEvent<unknown>) => { this.dispatchEvent(new MessageEvent("message", { data })); });
    for (const { message, ports } of kept) worker.postMessage(message, ports);
  }
}

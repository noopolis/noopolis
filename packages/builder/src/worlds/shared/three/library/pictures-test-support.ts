// For tests: the people's pictures come by hand, so they can be late or fail; and every one that was made tells whether it was given back.
import { CompressedTexture, type Camera, type WebGLRenderer } from "three";
import { vi } from "vitest";

export class Pictures {
  /** `hold`: nothing arrives; `fail`: the number of a picture, from 0 on in the order they are asked for, never comes. */
  hold = false; /** What never comes is held too, and fails with the release. */ failsLate = false; fail: (n: number) => boolean = () => false;
  asked = 0; made = 0; back = 0;
  private late: (() => void)[] = [];
  /** How many are on the card or on their way to it. */
  get left(): number { return this.made - this.back; }
  open = (): Promise<CompressedTexture> => new Promise((done, failed) => {
    const n = this.asked++, bad = this.fail(n), come = (): void => {
      if (bad) return failed(new Error("no picture"));
      const step = (width: number) => ({ data: new Uint8Array(width * width), width, height: width }), t = new CompressedTexture([step(4), step(2)], 4, 4);
      this.made++; t.addEventListener("dispose", () => { this.back++; }); done(t);
    };
    if (this.hold && (!bad || this.failsLate)) this.late.push(come); else come();
  });
  release(): void { this.hold = false; for (const come of this.late.splice(0)) come(); }
  /** The folds of the cloth are opened by the page itself. */
  folds(fails: () => boolean = () => false): void {
    vi.stubGlobal("createImageBitmap", async (_: unknown, as: { resizeWidth?: number; resizeHeight?: number }) => {
      if (fails()) throw new Error("no folds");
      this.made++;
      return { width: as.resizeWidth ?? 8, height: as.resizeHeight ?? 4, close: () => { this.back++; } };
    });
  }
}
export const cardOf = (canvas: object, compile: (what: unknown) => Promise<unknown> = () => Promise.resolve()): WebGLRenderer =>
  ({ compileAsync: (what) => compile(what).then(() => what), domElement: canvas as HTMLCanvasElement }) as Partial<WebGLRenderer> as WebGLRenderer;
export const lens = {} as Camera;
export const soon = (ms = 5): Promise<void> => new Promise((ok) => setTimeout(ok, ms));

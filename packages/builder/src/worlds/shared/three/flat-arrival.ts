import { loadHeadFile } from "#real-heads";

/** Only this visit owns the requests. Hand each result to its first reader, including a failed result. */
export class FlatArrival {
  private readonly controller = new AbortController();
  private readonly files = new Map<string, ReturnType<typeof loadHeadFile>>();

  constructor(phone: boolean) {
    const suffix = phone ? "-home-small" : "-home";
    for (const name of ["jumper-white" + suffix, "jumper-beige" + suffix, "woman-a-middle", "man-b-middle"]) {
      this.files.set(name, loadHeadFile(name, this.controller.signal).catch(() => undefined));
    }
  }

  readonly read = (name: string): ReturnType<typeof loadHeadFile> => {
    const file = this.files.get(name);
    this.files.delete(name);
    return file ?? loadHeadFile(name, this.controller.signal);
  };

  dispose(): void {
    this.controller.abort();
    this.files.clear();
  }
}

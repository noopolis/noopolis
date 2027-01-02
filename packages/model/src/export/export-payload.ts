// The ready files an export copies as they are, in Node: read at once. Browsers resolve #export-payload to
// export-payload-browser.ts, which downloads them when an export first needs them.
import composed from "./composed-payload.json" with { type: "json" };
import { compressedFilter } from "../project/filter-payload.ts";

/** `filter` is the packed tool filter; `composed` holds the files of the composed world by path. */
export interface ExportPayload { readonly filter: string; readonly composed: Readonly<Record<string, string>> }

const payload: ExportPayload = { filter: compressedFilter, composed };

export const exportPayload = (): ExportPayload | undefined => payload;
export const loadPayload = (): Promise<ExportPayload> => Promise.resolve(payload);

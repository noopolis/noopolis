export interface CoverPickerOption<T extends string> {
    id: T;
    label: string;
    detail?: string | undefined;
    keywords?: string | undefined;
    cover?: unknown;
}
export interface CoverPickerGroup<T extends string, O extends CoverPickerOption<T> = CoverPickerOption<T>> {
    id: string;
    label: string;
    options: readonly O[];
    large?: boolean;
}
/** The groups with only the options whose words all appear in the label, detail or keywords; empty groups drop. */
export declare function filterGroups<T extends string, O extends CoverPickerOption<T>>(groups: readonly CoverPickerGroup<T, O>[], query: string): CoverPickerGroup<T, O>[];
export interface TileBox {
    left: number;
    top: number;
}
/** The tile an arrow key moves to from `from`, by where the tiles sit: left and right step through the order, up and
 * down go to the nearest tile in the row above or below. -1 when the key moves nowhere. */
export declare function nextTile(boxes: readonly TileBox[], from: number, key: string): number;

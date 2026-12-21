// The DOM-free half of the cover picker: which options a search keeps, and which tile an arrow key lands on.

export interface CoverPickerOption<T extends string> {
  id: T;
  label: string;
  detail?: string | undefined;
  // Extra words the search matches, never shown.
  keywords?: string | undefined;
  cover?: unknown;
}

export interface CoverPickerGroup<T extends string, O extends CoverPickerOption<T> = CoverPickerOption<T>> {
  id: string;
  label: string;
  options: readonly O[];
  // Large tiles: a group to see first, such as our picks.
  large?: boolean;
}

const fold = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The groups with only the options whose words all appear in the label, detail or keywords; empty groups drop. */
export function filterGroups<T extends string, O extends CoverPickerOption<T>>(
  groups: readonly CoverPickerGroup<T, O>[],
  query: string,
): CoverPickerGroup<T, O>[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return groups.filter((group) => group.options.length);
  return groups
    .map((group) => ({
      ...group,
      options: group.options.filter((option) => {
        const text = fold([option.label, option.detail, option.keywords, group.label].filter(Boolean).join(" "));
        return words.every((word) => text.includes(word));
      }),
    }))
    .filter((group) => group.options.length);
}

export interface TileBox { left: number; top: number }

/** The tile an arrow key moves to from `from`, by where the tiles sit: left and right step through the order, up and
 * down go to the nearest tile in the row above or below. -1 when the key moves nowhere. */
export function nextTile(boxes: readonly TileBox[], from: number, key: string): number {
  const here = boxes[from];
  if (!here) return -1;
  if (key === "ArrowRight") return from + 1 < boxes.length ? from + 1 : -1;
  if (key === "ArrowLeft") return from > 0 ? from - 1 : -1;
  if (key === "Home") return 0;
  if (key === "End") return boxes.length - 1;
  const down = key === "ArrowDown";
  if (!down && key !== "ArrowUp") return -1;
  const rows = boxes
    .map((box, index) => ({ ...box, index }))
    .filter((box) => (down ? box.top > here.top + 1 : box.top < here.top - 1));
  if (!rows.length) return -1;
  const rowTop = down ? Math.min(...rows.map((box) => box.top)) : Math.max(...rows.map((box) => box.top));
  const row = rows.filter((box) => Math.abs(box.top - rowTop) <= 1);
  row.sort((a, b) => Math.abs(a.left - here.left) - Math.abs(b.left - here.left));
  return row[0]?.index ?? -1;
}

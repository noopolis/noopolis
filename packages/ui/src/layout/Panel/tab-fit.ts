// Which tabs of a row fit its width, the rest going under a More menu ("priority plus" navigation). The tabs keep
// their order; the current tab always shows, taking the last place that fits when it would otherwise be hidden.

export interface TabFit { shown: number[]; more: number[] }

/**
 * widths: each tab's width; room: the row's inner width; gap: the space between tabs; moreWidth: the More button's
 * width. Every tab shows when all fit.
 */
export function fitTabs(widths: readonly number[], room: number, gap: number, moreWidth: number, current: number): TabFit {
  const all = widths.map((_, index) => index);
  const span = (list: readonly number[]): number => list.reduce((sum, index) => sum + (widths[index] ?? 0), 0) + gap * Math.max(0, list.length - 1);
  if (span(all) <= room) return { shown: all, more: [] };
  const budget = room - moreWidth - gap;
  const shown: number[] = [];
  for (const index of all) {
    if (span([...shown, index]) > budget) break;
    shown.push(index);
  }
  if (current >= 0 && !shown.includes(current)) {
    while (shown.length && span([...shown, current]) > budget) shown.pop();
    shown.push(current);
  }
  return { shown, more: all.filter((index) => !shown.includes(index)) };
}

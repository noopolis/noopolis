// Floor transitions can fade a moving agent. Opaque traffic needs only its normal batch.
export function drawTrafficOpacity<T extends { alpha?: number | undefined }>(traffic: readonly T[] | undefined,
  draw: (items: T[], alpha: number) => void): void {
  if (!traffic?.length) return;
  if (!traffic.some(item => (item.alpha ?? 1) < 1)) {
    draw([...traffic], 1);
    return;
  }
  const batches = new Map<number, T[]>();
  for (const item of traffic) {
    const alpha = item.alpha ?? 1;
    if (alpha <= 0) continue;
    let batch = batches.get(alpha);
    if (!batch) batches.set(alpha, batch = []);
    batch.push(item);
  }
  const opaque = batches.get(1);
  if (opaque) draw(opaque, 1);
  for (const [alpha, batch] of batches) if (alpha !== 1) draw(batch, alpha);
}

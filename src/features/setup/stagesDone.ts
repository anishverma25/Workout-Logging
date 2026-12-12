/** Which stage is done at this percentage: stage i finishes at (i + 1) / n of the way. */
export function stagesDone(percent: number, count: number): number {
  if (count === 0) return 0;
  return Math.min(count, Math.floor((percent / 100) * count + 1e-9));
}

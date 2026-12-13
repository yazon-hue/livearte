/** Retry delays after each failed attempt: 1 min, 5 min, 30 min, then 2 h. */
const STEPS_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 60 * 60_000];

export function retryDelayMs(attempt: number): number {
  const i = Math.max(0, Math.min(attempt - 1, STEPS_MS.length - 1));
  return STEPS_MS[i]!;
}

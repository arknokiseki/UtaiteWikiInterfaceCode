/**
 * One status line per item for long, deliberately slow runs:
 *
 *   [ 37/513]   7%  4m12s elapsed  ~53m left  ok  Kasuka
 *
 * The estimate is the mean time per finished item times the items left, so it
 * settles after the first few and absorbs the occasional slow page.
 */

/** 37s, 4m12s, 1h03m. */
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m`;
}

export interface Progress {
  /** Marks one item finished and returns its status line. */
  line(status: string, label: string): string;
}

export function createProgress(total: number, now: () => number = Date.now): Progress {
  const start = now();
  const width = String(total).length;
  let done = 0;
  return {
    line(status, label) {
      done++;
      const elapsed = now() - start;
      const left = done < total ? `~${formatDuration((elapsed / done) * (total - done))} left` : 'done';
      const pct = String(Math.floor((done / total) * 100)).padStart(3);
      return `[${String(done).padStart(width)}/${total}] ${pct}%  ${formatDuration(elapsed)} elapsed  ${left}  ${status}  ${label}`;
    },
  };
}

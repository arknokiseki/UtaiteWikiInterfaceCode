/**
 * The one runner behind every tool: selected rows, once each, in order, never two
 * at a time. It works on its own copy of the list, so nothing on the page can
 * change what is about to happen.
 */
import type { Row, RowResult } from './types.js';

export type RunEnd = 'finished' | 'stopped' | 'halted';

export interface Run {
  /** The current row still finishes */
  stop(): void;
  /** Carries on after `asking` */
  resume(): void;
  end: Promise<RunEnd>;
}

export interface RunOptions {
  rows: Row[];
  run(row: Row): Promise<RowResult>;
  /** Milliseconds between rows */
  gap(): number;
  /** Called right before each request, so progress survives a closed tab */
  before(row: Row): void;
  changed(): void;
  /** Seconds left of a wait; 0 when it is over */
  waiting(seconds: number): void;
  /** The same error keeps coming, or the run had to end: tell the user why */
  asking(message: string): void;
  halted(message: string): void;
  sleep(ms: number): Promise<void>;
}

const RETRIES = 5;
const WAIT_SECONDS = 60;
const SAME_ERROR = 3;

export function runQueue(o: RunOptions): Run {
  const todo = o.rows.filter((row) => row.selected && row.state !== 'blocked');
  let stopped = false;
  let wake: (() => void) | null = null;
  const poke = (): void => { const w = wake; wake = null; if (w) w(); };

  /** Sleeps in short pieces, so that Stop never has to wait for the end of a pause */
  async function pause(ms: number, tick?: (left: number) => void): Promise<void> {
    for (let left = ms; left > 0 && !stopped; left -= 1000) {
      if (tick) tick(Math.ceil(left / 1000));
      await o.sleep(Math.min(left, 1000));
    }
    if (tick) tick(0);
  }

  async function go(): Promise<RunEnd> {
    let lastCode = '';
    let same = 0;
    todo.forEach((row) => { row.state = 'not-started'; row.result = undefined; });
    o.changed();

    for (let i = 0; i < todo.length; i++) {
      const row = todo[i];
      if (i > 0) await pause(o.gap());
      if (stopped) return 'stopped';

      for (let tries = 0; ; tries++) {
        row.state = 'running';
        o.before(row);
        o.changed();
        try {
          const result = await o.run(row);
          row.result = result;
          row.state = result.skipped ? 'skipped' : 'done';
          same = 0;
          lastCode = '';
          break;
        } catch (e) {
          const error = e as { code?: string; kind?: string; unsure?: boolean; message?: string };
          const message = error.message || String(e);
          if (error.kind === 'wait' && tries < RETRIES) {
            row.state = 'not-started';
            o.changed();
            await pause(WAIT_SECONDS * 1000, o.waiting);
            if (stopped) return 'stopped';
            continue;
          }
          const halt = error.kind === 'halt';
          row.state = error.unsure ? 'unknown' : halt ? 'not-started' : 'failed';
          row.result = { message };
          if (halt || row.haltOnFail) {
            o.halted(message);
            return 'halted';
          }
          const code = error.code || message;
          same = code === lastCode ? same + 1 : 1;
          lastCode = code;
          break;
        }
      }
      // Saved before the next request, so a closed tab never leaves a finished row as "running"
      o.before(row);
      o.changed();

      if (same >= SAME_ERROR && i < todo.length - 1 && !stopped) {
        same = 0;
        o.asking((row.result && row.result.message) || '');
        await new Promise<void>((resolve) => { wake = resolve; });
      }
    }
    return 'finished';
  }

  const end = go().then((how) => { if (todo.length) o.before(todo[todo.length - 1]); o.changed(); return how; });
  return {
    stop() { stopped = true; poke(); },
    resume: poke,
    end,
  };
}

/** The last runs of each user, kept in this browser. */
import type { Form, Row } from './types.js';

export interface SavedRun {
  id: string;
  tool: string;
  started: string;
  dryRun: boolean;
  /** The tool's settings, so that an unfinished run can go on later */
  form?: Form;
  rows: Row[];
}

export interface History {
  /** False when the browser would not store it */
  save(run: SavedRun): boolean;
  all(): SavedRun[];
  remove(id: string): void;
}

const KEEP = 10;

export function createHistory(storage: Storage | undefined, user: string): History {
  const key = 'backstage-history:' + user;

  function read(): SavedRun[] {
    try {
      const runs = JSON.parse((storage as Storage).getItem(key) || '[]');
      return Array.isArray(runs) ? runs.filter((r) => r && r.id && Array.isArray(r.rows)) : [];
    } catch (_e) {
      return [];
    }
  }

  function write(runs: SavedRun[]): boolean {
    try {
      (storage as Storage).setItem(key, JSON.stringify(runs));
      return true;
    } catch (_e) {
      return false;
    }
  }

  return {
    save(run) {
      const rows: Row[] = run.rows.filter((r) => r.state !== 'blocked').map((r): Row => ({
        // Diffs can be long, and neither they nor pictures are of use later
        id: r.id, input: r.input, title: r.title, state: r.state, notes: [], selected: r.selected, revid: r.revid,
        haltOnFail: r.haltOnFail, data: Object.assign({}, r.data, { diff: undefined, pictures: undefined }), result: r.result,
      }));
      const others = read().filter((r) => r.id !== run.id);
      const saved: SavedRun = Object.assign({}, run, { rows });
      const runs = [saved].concat(others).slice(0, KEEP);
      // Full: older runs of the same tool make room, never those of another one
      while (!write(runs)) {
        let old = runs.length - 1;
        while (old > 0 && runs[old].tool !== run.tool) old--;
        if (old < 1) return false;
        runs.splice(old, 1);
      }
      return true;
    },
    all: () => read().map((run) => {
      // Still "running" in storage: the tab closed before the answer came
      run.rows.forEach((row) => { if (row.state === 'running') row.state = 'unknown'; });
      return run;
    }),
    remove(id) { write(read().filter((r) => r.id !== id)); },
  };
}

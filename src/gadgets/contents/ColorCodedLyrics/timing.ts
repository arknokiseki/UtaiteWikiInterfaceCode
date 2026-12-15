/**
 * Lyric timing: the times editors write in data-t on a lyric part (a table row or a
 * <div> part), one per line, and which lines are lit at a given video time.
 *
 *   |- class="sxfn suchi" data-t="1:02 1:06 - 1:14"
 *
 * Time i belongs to line i of the part, in every column. "-" (or a missing time)
 * means the line has no time of its own and is lit with the nearest earlier line.
 * A line is lit from its time until the next later time on the page; lines with the
 * same time are lit together, whichever parts they are in.
 */

/** "62", "62.5", "1:02", "1:02.5", "1:02:03" → seconds; anything else → null */
export function parseTime(token: string): number | null {
  const fields = token.trim().split(':');
  if (fields.length > 3) return null;
  const last = fields.length - 1;
  const ok = fields.every((field, i) => (i === last ? /^\d+(\.\d+)?$/ : /^\d+$/).test(field));
  if (!ok) return null;
  const numbers = fields.map(Number);
  // minutes after hours, and seconds after minutes, stay under 60
  for (let i = 1; i < numbers.length; i++) {
    if (numbers[i] >= 60) return null;
  }
  return numbers.reduce((total, n) => total * 60 + n, 0);
}

export interface PartTimes {
  /** One entry per written time: seconds, or null for "-" and unreadable ones */
  times: (number | null)[];
  /** The tokens that weren't times, for a console warning */
  bad: string[];
}

export function parseTimes(attr: string): PartTimes {
  const times: (number | null)[] = [];
  const bad: string[] = [];
  attr.trim().split(/\s+/).filter(Boolean).forEach(token => {
    if (token === '-') {
      times.push(null);
      return;
    }
    const time = parseTime(token);
    if (time === null) bad.push(token);
    times.push(time);
  });
  return { times, bad };
}

/** Each line's time: its own, else the nearest earlier line's; null before any */
export function lineTimes(times: (number | null)[], lineCount: number): (number | null)[] {
  const out: (number | null)[] = [];
  let last: number | null = null;
  for (let i = 0; i < lineCount; i++) {
    const own = i < times.length ? times[i] : null;
    if (own !== null) last = own;
    out.push(last);
  }
  return out;
}

export interface Cue {
  time: number;
  part: number;
  line: number;
}

export const cueKey = (part: number, line: number): string => `${part}:${line}`;

/** Every timed line of every part (parts[p] = lineTimes of part p), sorted by time, then page order */
export function buildCues(parts: (number | null)[][]): Cue[] {
  const cues: Cue[] = [];
  parts.forEach((times, part) => times.forEach((time, line) => {
    if (time !== null) cues.push({ time, part, line });
  }));
  return cues.sort((a, b) => a.time - b.time || a.part - b.part || a.line - b.line);
}

/** The cues lit at time t: all those sharing the latest time not after t */
export function activeAt(cues: Cue[], t: number): Cue[] {
  let lo = 0;
  let hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].time <= t) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return [];
  const time = cues[lo - 1].time;
  let start = lo - 1;
  while (start > 0 && cues[start - 1].time === time) start--;
  return cues.slice(start, lo);
}

/** 62 → "1:02", 3723 → "1:02:03" */
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

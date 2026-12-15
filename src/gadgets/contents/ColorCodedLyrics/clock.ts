/**
 * The video's time between the player's reports. YouTube reports the time a few
 * times a second; in between, a playing video's time is estimated from the last
 * report, the time since, and the playback rate, so the lit line changes on time.
 * Times are seconds of video; `now` is milliseconds (performance.now()).
 */

/** YouTube player states */
export const STATE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const;

/**
 * A report this little behind the estimate while playing is ignored: it's the
 * report's own delay, and taking it would flicker the highlight back across a
 * line boundary. Larger jumps (scrubbing) are taken at once.
 */
export const JITTER = 0.25;

export interface PlayerUpdate {
  time?: number;
  state?: number;
  rate?: number;
  duration?: number;
}

export class Clock {
  private base = 0;
  private baseAt = 0;
  rate = 1;
  state: number = STATE.UNSTARTED;
  duration = 0;

  get playing(): boolean {
    return this.state === STATE.PLAYING;
  }

  time(now: number): number {
    return this.playing ? this.base + ((now - this.baseAt) / 1000) * this.rate : this.base;
  }

  /** Sets the time outright: a seek we made */
  set(time: number, now: number): void {
    this.base = time;
    this.baseAt = now;
  }

  update(update: PlayerUpdate, now: number): void {
    // re-base first, so the time so far keeps the old rate and state
    if (update.rate !== undefined || update.state !== undefined) this.set(this.time(now), now);
    if (update.rate !== undefined && update.rate > 0) this.rate = update.rate;
    if (update.state !== undefined) this.state = update.state;
    if (update.duration !== undefined && update.duration > 0) this.duration = update.duration;
    if (update.time !== undefined) {
      const behind = this.time(now) - update.time;
      if (!this.playing || behind < 0 || behind > JITTER) this.set(update.time, now);
    }
  }
}

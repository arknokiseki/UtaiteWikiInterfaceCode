/**
 * The YouTube player inside EmbedVideo's figure, driven over postMessage: the same
 * messages YouTube's own iframe API library exchanges with the player, without
 * loading that library (it comes from www.youtube.com, with its cookies, while the
 * embed itself uses the privacy-friendly youtube-nocookie.com).
 *
 * EmbedVideo builds the iframe only after the reader agrees to load the video, from
 * the figure's data-mw-iframeconfig, which it reads at that moment; so what the
 * player needs (enablejsapi, origin) and a start time can be set on that config
 * beforehand.
 */
import type { PlayerUpdate } from './clock.js';

export const YT_ORIGIN = /^https:\/\/www\.youtube(-nocookie)?\.com$/;
export const HELLO_EVERY = 250;
export const HELLO_FOR = 10000;

export function withParams(src: string, params: Record<string, string>): string {
  let url: URL;
  try {
    url = new URL(src, 'https://www.youtube-nocookie.com');
  } catch {
    return src;
  }
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  return url.toString();
}

/** Adds parameters to the src EmbedVideo will build the iframe from */
export function patchIframeConfig(figure: HTMLElement, params: Record<string, string>): void {
  const raw = figure.dataset.mwIframeconfig;
  if (!raw) return;
  let config: Record<string, unknown>;
  try {
    config = JSON.parse(raw);
  } catch {
    return;
  }
  if (!config || typeof config.src !== 'string') return;
  config.src = withParams(config.src, params);
  figure.dataset.mwIframeconfig = JSON.stringify(config);
}

/** Reloads the player at a time, playing: for a player that never answered */
export function reloadAt(iframe: HTMLIFrameElement, time: number): void {
  iframe.src = withParams(iframe.src, { start: String(Math.floor(time)), autoplay: '1' });
}

/** What one message from the player says, or null if it isn't one we read */
export function readMessage(data: unknown): PlayerUpdate | null {
  let message: any = data;
  if (typeof data === 'string') {
    try {
      message = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (!message || typeof message !== 'object') return null;
  const num = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  const update: PlayerUpdate = {};
  const put = (key: keyof PlayerUpdate, value: unknown) => {
    const n = num(value);
    if (n !== undefined) update[key] = n;
  };
  switch (message.event) {
    case 'initialDelivery':
    case 'infoDelivery':
    case 'onReady': {
      const info = message.info && typeof message.info === 'object' ? message.info : {};
      put('time', info.currentTime);
      put('state', info.playerState);
      put('rate', info.playbackRate);
      put('duration', info.duration);
      return update;
    }
    case 'onStateChange':
      put('state', message.info);
      return update;
    case 'onPlaybackRateChange':
      put('rate', message.info);
      return update;
    default:
      return null;
  }
}

export interface Player {
  readonly iframe: HTMLIFrameElement;
  /** True once the player has answered */
  readonly connected: boolean;
  /** True when the player never answered (10 s); a reload tries again */
  readonly gaveUp: boolean;
  seek(time: number): void;
  play(): void;
  pause(): void;
  onUpdate(listener: (update: PlayerUpdate) => void): void;
  destroy(): void;
}

export class YouTubePlayer implements Player {
  connected = false;
  gaveUp = false;
  private listeners: ((update: PlayerUpdate) => void)[] = [];
  private hello: number | undefined;
  private readonly onMessage = (event: MessageEvent): void => {
    if (event.source !== this.iframe.contentWindow || !YT_ORIGIN.test(event.origin)) return;
    const update = readMessage(event.data);
    if (!update) return;
    if (!this.connected) {
      this.connected = true;
      this.gaveUp = false;
      this.stopHello();
      this.subscribe();
    }
    this.listeners.forEach(listener => listener(update));
  };
  // a new src (or a reload) is a new player: say hello again
  private readonly onLoad = (): void => {
    this.connected = false;
    this.startHello();
  };

  constructor(readonly iframe: HTMLIFrameElement, private readonly win: Window = window) {
    win.addEventListener('message', this.onMessage);
    iframe.addEventListener('load', this.onLoad);
    this.startHello();
  }

  seek(time: number): void {
    this.command('seekTo', [time, true]);
  }

  play(): void {
    this.command('playVideo');
  }

  pause(): void {
    this.command('pauseVideo');
  }

  onUpdate(listener: (update: PlayerUpdate) => void): void {
    this.listeners.push(listener);
  }

  destroy(): void {
    this.win.removeEventListener('message', this.onMessage);
    this.iframe.removeEventListener('load', this.onLoad);
    this.stopHello();
    this.listeners = [];
  }

  private post(message: Record<string, unknown>): void {
    const target = this.iframe.contentWindow;
    if (!target) return;
    let origin: string;
    try {
      origin = new URL(this.iframe.src).origin;
    } catch {
      return;
    }
    target.postMessage(JSON.stringify({ ...message, id: 1, channel: 'widget' }), origin);
  }

  private command(func: string, args: unknown[] = []): void {
    this.post({ event: 'command', func, args });
  }

  private subscribe(): void {
    this.command('addEventListener', ['onStateChange']);
    this.command('addEventListener', ['onPlaybackRateChange']);
  }

  private startHello(): void {
    this.stopHello();
    this.gaveUp = false;
    const started = Date.now();
    const say = (): void => {
      if (this.connected) {
        this.stopHello();
      } else if (Date.now() - started >= HELLO_FOR) {
        this.stopHello();
        this.gaveUp = true;
      } else {
        this.post({ event: 'listening' });
      }
    };
    say();
    this.hello = this.win.setInterval(say, HELLO_EVERY);
  }

  private stopHello(): void {
    if (this.hello !== undefined) {
      this.win.clearInterval(this.hello);
      this.hello = undefined;
    }
  }
}

/**
 * Calls back with the figure's iframe: now if it's there, and whenever EmbedVideo
 * adds a new one (its embedVideo.iframeChanged hook, through `subscribe`; a
 * MutationObserver covers an EmbedVideo without that hook).
 */
export function watchIframe(
  figure: HTMLElement,
  found: (iframe: HTMLIFrameElement) => void,
  subscribe: (listener: (data: { container?: Element } | undefined) => void) => void,
): void {
  let seen: HTMLIFrameElement | null = null;
  const check = (): void => {
    const iframe = figure.querySelector('iframe');
    if (iframe && iframe !== seen) {
      seen = iframe;
      found(iframe);
    }
  };
  subscribe(data => {
    if (!data || !data.container || data.container === figure) check();
  });
  if (typeof MutationObserver === 'function') {
    new MutationObserver(check).observe(figure, { childList: true, subtree: true });
  }
  check();
}

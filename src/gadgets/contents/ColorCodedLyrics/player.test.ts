import { withParams, patchIframeConfig, readMessage, YouTubePlayer, watchIframe, reloadAt } from './player.js';

describe('withParams', () => {
  test('adds and replaces query parameters', () => {
    expect(withParams('https://www.youtube-nocookie.com/embed/ID?autoplay=1', { enablejsapi: '1', autoplay: '0' }))
      .toBe('https://www.youtube-nocookie.com/embed/ID?autoplay=0&enablejsapi=1');
  });
  test('takes protocol-relative sources', () => {
    expect(withParams('//www.youtube-nocookie.com/embed/ID', { start: '5' }))
      .toBe('https://www.youtube-nocookie.com/embed/ID?start=5');
  });
});

describe('patchIframeConfig', () => {
  const figure = (config: string) => {
    const fig = document.createElement('figure');
    fig.dataset.mwIframeconfig = config;
    return fig;
  };
  test('rewrites the src EmbedVideo will build the iframe from', () => {
    const fig = figure(JSON.stringify({ src: 'https://www.youtube-nocookie.com/embed/ID?autoplay=1' }));
    patchIframeConfig(fig, { start: '62' });
    expect(JSON.parse(fig.dataset.mwIframeconfig!).src).toBe('https://www.youtube-nocookie.com/embed/ID?autoplay=1&start=62');
  });
  test('leaves a broken config alone', () => {
    const fig = figure('{oops');
    patchIframeConfig(fig, { start: '1' });
    expect(fig.dataset.mwIframeconfig).toBe('{oops');
  });
});

describe('readMessage', () => {
  test('infoDelivery', () => {
    expect(readMessage(JSON.stringify({ event: 'infoDelivery', info: { currentTime: 12.5, playerState: 1, playbackRate: 1, duration: 200 } })))
      .toEqual({ time: 12.5, state: 1, rate: 1, duration: 200 });
  });
  test('only the fields it has', () => {
    expect(readMessage('{"event":"infoDelivery","info":{"currentTime":3}}')).toEqual({ time: 3 });
  });
  test('initialDelivery and onReady count as answers', () => {
    expect(readMessage('{"event":"initialDelivery","info":{}}')).toEqual({});
    expect(readMessage('{"event":"onReady","info":null}')).toEqual({});
  });
  test('onStateChange and onPlaybackRateChange', () => {
    expect(readMessage('{"event":"onStateChange","info":2}')).toEqual({ state: 2 });
    expect(readMessage('{"event":"onPlaybackRateChange","info":1.5}')).toEqual({ rate: 1.5 });
  });
  test('anything else', () => {
    expect(readMessage('nope')).toBeNull();
    expect(readMessage('{"event":"apiInfoDelivery"}')).toBeNull();
    expect(readMessage(42)).toBeNull();
  });
});

describe('YouTubePlayer', () => {
  const ORIGIN = 'https://www.youtube-nocookie.com';
  let iframe: HTMLIFrameElement;
  let sent: Record<string, unknown>[];

  beforeEach(async () => {
    iframe = document.createElement('iframe');
    iframe.src = `${ORIGIN}/embed/ID?enablejsapi=1`;
    document.body.appendChild(iframe);
    // let jsdom finish loading the (blank) frame before timers are faked
    await new Promise(resolve => setTimeout(resolve, 10));
    jest.useFakeTimers();
    sent = [];
    jest.spyOn(iframe.contentWindow!, 'postMessage').mockImplementation(((message: string, origin: string) => {
      sent.push({ ...JSON.parse(message), origin });
    }) as unknown as typeof window.postMessage);
  });
  afterEach(() => {
    iframe.remove();
    jest.useRealTimers();
  });

  const from = (data: object, origin = ORIGIN, source: Window | null = iframe.contentWindow) =>
    window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(data), origin, source }));
  const listening = () => sent.filter(m => m.event === 'listening').length;

  test('says listening until the player answers, then subscribes', () => {
    const player = new YouTubePlayer(iframe);
    jest.advanceTimersByTime(600);
    expect(listening()).toBeGreaterThanOrEqual(3);
    expect(sent[0]).toMatchObject({ event: 'listening', id: 1, channel: 'widget', origin: ORIGIN });
    from({ event: 'initialDelivery', info: {} });
    expect(player.connected).toBe(true);
    expect(sent).toContainEqual(expect.objectContaining({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }));
    const before = listening();
    jest.advanceTimersByTime(1000);
    expect(listening()).toBe(before);
    player.destroy();
  });

  test('passes reports on', () => {
    const player = new YouTubePlayer(iframe);
    const got: unknown[] = [];
    player.onUpdate(update => got.push(update));
    from({ event: 'infoDelivery', info: { currentTime: 5, playerState: 1 } });
    expect(got).toEqual([{ time: 5, state: 1 }]);
    player.destroy();
  });

  test('ignores messages from other origins and other windows', () => {
    const player = new YouTubePlayer(iframe);
    const got: unknown[] = [];
    player.onUpdate(update => got.push(update));
    from({ event: 'infoDelivery', info: { currentTime: 5 } }, 'https://evil.example');
    from({ event: 'infoDelivery', info: { currentTime: 5 } }, ORIGIN, window);
    expect(got).toEqual([]);
    expect(player.connected).toBe(false);
    player.destroy();
  });

  test('commands', () => {
    const player = new YouTubePlayer(iframe);
    player.seek(62.5);
    player.play();
    player.pause();
    expect(sent.filter(m => m.event === 'command').map(m => [m.func, m.args]))
      .toEqual([['seekTo', [62.5, true]], ['playVideo', []], ['pauseVideo', []]]);
    player.destroy();
  });

  test('gives up after 10 s without an answer, and tries again when the frame reloads', () => {
    const player = new YouTubePlayer(iframe);
    jest.advanceTimersByTime(10500);
    expect(player.gaveUp).toBe(true);
    const count = sent.length;
    jest.advanceTimersByTime(1000);
    expect(sent.length).toBe(count);
    iframe.dispatchEvent(new Event('load'));
    expect(player.gaveUp).toBe(false);
    expect(sent.length).toBe(count + 1);
    player.destroy();
  });
});

describe('watchIframe', () => {
  test('finds an iframe already there, and each new one, once', async () => {
    const fig = document.createElement('figure');
    document.body.appendChild(fig);
    const listeners: ((data: { container?: Element } | undefined) => void)[] = [];
    const found: HTMLIFrameElement[] = [];
    const a = document.createElement('iframe');
    fig.appendChild(a);
    watchIframe(fig, iframe => found.push(iframe), listener => listeners.push(listener));
    expect(found).toEqual([a]);
    const b = document.createElement('iframe');
    a.replaceWith(b);
    listeners.forEach(listener => listener({ container: fig }));
    await Promise.resolve(); // MutationObserver callbacks run as microtasks
    expect(found).toEqual([a, b]);
    fig.remove();
  });

  test("ignores another figure's hook", () => {
    const fig = document.createElement('figure');
    const found: HTMLIFrameElement[] = [];
    let listener: ((data: { container?: Element } | undefined) => void) | null = null;
    watchIframe(fig, iframe => found.push(iframe), l => { listener = l; });
    fig.appendChild(document.createElement('iframe'));
    listener!({ container: document.createElement('figure') });
    expect(found).toEqual([]);
  });
});

describe('reloadAt', () => {
  test('reloads the player at a time, playing', () => {
    const iframe = document.createElement('iframe');
    iframe.src = 'https://www.youtube-nocookie.com/embed/ID?enablejsapi=1';
    reloadAt(iframe, 62.7);
    expect(iframe.src).toBe('https://www.youtube-nocookie.com/embed/ID?enablejsapi=1&start=62&autoplay=1');
  });
});

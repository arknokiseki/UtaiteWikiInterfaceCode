import { needsNotice, loadVideo, consentPopup } from './consent.js';
import { FIGURE } from './fixtures.js';

function figure(): HTMLElement {
  document.body.innerHTML = FIGURE;
  return document.querySelector('figure')!;
}
const store = (value: string | null) => ({ getItem: () => value });
const rect = { left: 100, top: 200, bottom: 220, right: 300, width: 200, height: 20 } as DOMRect;

afterEach(() => { document.body.innerHTML = ''; });

describe('needsNotice', () => {
  test('until the reader accepts it this session', () => {
    const fig = figure();
    expect(needsNotice(fig, { session: store(null), local: store('1') })).toBe(true);
    expect(needsNotice(fig, { session: store('1'), local: store(null) })).toBe(false);
  });
  test('remembered consent lives in localStorage', () => {
    const fig = figure();
    fig.querySelector<HTMLElement>('.embedvideo-consent')!.dataset.rememberConsent = '1';
    expect(needsNotice(fig, { session: store(null), local: store('1') })).toBe(false);
  });
  test('no notice shown, or the video already loaded', () => {
    const fig = figure();
    fig.querySelector<HTMLElement>('.embedvideo-consent')!.dataset.showPrivacyNotice = '0';
    expect(needsNotice(fig, { session: null, local: null })).toBe(false);
    fig.querySelector('.embedvideo-consent')!.remove();
    expect(needsNotice(fig, { session: null, local: null })).toBe(false);
  });
  test('storage that throws means asking', () => {
    const fig = figure();
    const broken = { getItem: () => { throw new Error('blocked'); } };
    expect(needsNotice(fig, { session: broken, local: broken })).toBe(true);
  });
});

describe('loadVideo', () => {
  test("after the reader agreed: presses EmbedVideo's own Continue", () => {
    const fig = figure();
    const pressed = jest.fn();
    fig.querySelector('.embedvideo-privacyNotice__continue')!.addEventListener('click', pressed);
    loadVideo(fig, true);
    expect(pressed).toHaveBeenCalledTimes(1);
  });
  test('when no notice is needed: clicks the overlay, as "Load video" does', () => {
    const fig = figure();
    const pressed = jest.fn();
    const opened = jest.fn();
    fig.querySelector('.embedvideo-privacyNotice__continue')!.addEventListener('click', pressed);
    fig.querySelector('.embedvideo-consent')!.addEventListener('click', opened);
    loadVideo(fig, false);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(pressed).not.toHaveBeenCalled();
  });
});

describe('consentPopup', () => {
  test("shows EmbedVideo's notice and button labels by the line", () => {
    const fig = figure();
    consentPopup(document, fig, rect, () => {});
    const popup = document.querySelector<HTMLElement>('.ccl-consent')!;
    expect(popup.getAttribute('role')).toBe('dialog');
    expect(popup.getAttribute('aria-label')).toBe('YouTube');
    expect(popup.querySelector('.ccl-consent__text')!.textContent).toBe('YouTube might collect personal data. Privacy Policy');
    expect(popup.querySelector('a')!.getAttribute('href')).toBe('https://www.youtube.com/howyoutubeworks/privacy/');
    expect(popup.querySelector('.ccl-consent__continue')!.textContent).toBe('Continue');
    expect(popup.querySelector('.ccl-consent__dismiss')!.textContent).toBe('Dismiss');
    expect(popup.style.top).toBe('228px');
    expect(document.activeElement).toBe(popup.querySelector('.ccl-consent__continue'));
  });

  test('Continue closes it and goes on', () => {
    const onContinue = jest.fn();
    consentPopup(document, figure(), rect, onContinue);
    document.querySelector<HTMLElement>('.ccl-consent__continue')!.click();
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.ccl-consent')).toBeNull();
  });

  test('Dismiss, Escape and a click outside close it without going on', () => {
    const onContinue = jest.fn();
    consentPopup(document, figure(), rect, onContinue);
    document.querySelector<HTMLElement>('.ccl-consent__dismiss')!.click();
    expect(document.querySelector('.ccl-consent')).toBeNull();

    consentPopup(document, figure(), rect, onContinue);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('.ccl-consent')).toBeNull();

    consentPopup(document, figure(), rect, onContinue);
    const popup = document.querySelector('.ccl-consent')!;
    popup.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(document.querySelector('.ccl-consent')).not.toBeNull();
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(document.querySelector('.ccl-consent')).toBeNull();
    expect(onContinue).not.toHaveBeenCalled();
  });

  test('no notice to show: no popup', () => {
    const fig = figure();
    fig.querySelector('.embedvideo-privacyNotice__content')!.remove();
    expect(consentPopup(document, fig, rect, () => {})).toBeNull();
  });
});

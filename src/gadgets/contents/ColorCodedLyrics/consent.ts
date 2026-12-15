/**
 * Loading the video from a lyric line, through EmbedVideo's own consent step.
 *
 * EmbedVideo shows a privacy notice before it loads a video. A reader who clicks a
 * lyric line before the video is loaded gets that notice in a popup by the line
 * (the page never scrolls up to the player), and its Continue presses EmbedVideo's
 * own Continue button, so EmbedVideo stores the consent and builds the player
 * itself. The popup's text, link and button labels are copied from EmbedVideo's
 * notice on the page, so they say whatever EmbedVideo says.
 */

export interface ConsentStores {
  session: Pick<Storage, 'getItem'> | null;
  local: Pick<Storage, 'getItem'> | null;
}

/** Whether EmbedVideo would show its notice first: it has one, and it hasn't been accepted */
export function needsNotice(figure: HTMLElement, stores: ConsentStores): boolean {
  const consent = figure.querySelector<HTMLElement>('.embedvideo-consent');
  if (!consent || consent.dataset.showPrivacyNotice !== '1') return false;
  // EmbedVideo keeps remembered consent in localStorage, otherwise for the session
  const store = consent.dataset.rememberConsent === '1' ? stores.local : stores.session;
  try {
    return !store || store.getItem(`ev-${figure.dataset.service}-consent-given`) !== '1';
  } catch {
    return true;
  }
}

/**
 * Loads the video through EmbedVideo: `agreed` (the reader pressed our Continue)
 * presses its Continue; otherwise it clicks the overlay as "Load video" would,
 * which loads straight away when no notice is needed.
 */
export function loadVideo(figure: HTMLElement, agreed: boolean): void {
  const consent = figure.querySelector<HTMLElement>('.embedvideo-consent');
  if (!consent) return;
  const proceed = agreed ? consent.querySelector<HTMLElement>('.embedvideo-privacyNotice__continue') : null;
  (proceed || consent).click();
}

export interface ConsentPopup {
  close(): void;
}

const GAP = 8;

/** The notice in a popup under (or above) `at`; null when the figure has no notice */
export function consentPopup(doc: Document, figure: HTMLElement, at: DOMRect, onContinue: () => void): ConsentPopup | null {
  const notice = figure.querySelector('.embedvideo-privacyNotice__content');
  if (!notice) return null;
  const textOf = (selector: string, fallback: string): string => {
    const el = figure.querySelector(selector);
    return (el && el.textContent ? el.textContent : fallback).trim();
  };
  const button = (className: string, label: string): HTMLButtonElement => {
    const el = doc.createElement('button');
    el.type = 'button';
    el.className = className;
    el.textContent = label;
    return el;
  };

  const box = doc.createElement('div');
  box.className = 'ccl-consent';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', textOf('.embedvideo-loader__service', 'Video'));
  const text = notice.cloneNode(true) as HTMLElement;
  text.className = 'ccl-consent__text';
  const buttons = doc.createElement('div');
  buttons.className = 'ccl-consent__buttons';
  const yes = button('ccl-consent__continue', textOf('.embedvideo-privacyNotice__continue', 'Continue'));
  const no = button('ccl-consent__dismiss', textOf('.embedvideo-privacyNotice__dismiss', 'Dismiss'));
  buttons.append(yes, no);
  box.append(text, buttons);
  doc.body.appendChild(box);

  const view = doc.defaultView;
  const width = view ? view.innerWidth : 1024;
  const height = view ? view.innerHeight : 768;
  const size = box.getBoundingClientRect();
  const left = Math.min(Math.max(GAP, at.left), Math.max(GAP, width - size.width - GAP));
  const below = at.bottom + GAP;
  const top = below + size.height > height - GAP ? Math.max(GAP, at.top - size.height - GAP) : below;
  box.style.left = `${left}px`;
  box.style.top = `${top}px`;

  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') close();
  };
  const onOutside = (event: Event): void => {
    if (!(event.target instanceof Node) || !box.contains(event.target)) close();
  };
  function close(): void {
    box.remove();
    doc.removeEventListener('keydown', onKey, true);
    doc.removeEventListener('pointerdown', onOutside, true);
  }
  yes.addEventListener('click', () => {
    close();
    onContinue();
  });
  no.addEventListener('click', close);
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('pointerdown', onOutside, true);
  yes.focus();
  return { close };
}

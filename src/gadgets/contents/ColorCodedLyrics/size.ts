/**
 * The reader's lyrics text size: a slider whose value scales every lyric part on
 * the page through one CSS variable, --ccl-scale, on <html>. The group sheets size
 * lyrics as calc(<default size> * var(--ccl-scale, 1)).
 *
 * The saved value only ever passes through parseScale, which turns it into a
 * number inside the slider's range (anything else becomes the default). So
 * nothing read from storage reaches the page as text: no markup, and no CSS
 * other than that number.
 */

export const SIZE_KEY = 'ccl-text-size';
export const MIN_SCALE = 0.8;
export const MAX_SCALE = 1.5;
export const STEP = 0.05;

/** A size from the slider or storage: a number in range on the step, else 1 */
export function parseScale(raw: unknown): number {
  if (typeof raw !== 'number' && typeof raw !== 'string') return 1;
  if (typeof raw === 'string' && !/^\s*\d+(\.\d+)?\s*$/.test(raw)) return 1;
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, n));
  return Math.round(Math.round(clamped / STEP) * STEP * 100) / 100;
}

export function readScale(storage: Pick<Storage, 'getItem'> | null): number {
  try {
    return parseScale(storage ? storage.getItem(SIZE_KEY) : null);
  } catch {
    return 1;
  }
}

export function writeScale(storage: Pick<Storage, 'setItem' | 'removeItem'> | null, scale: number): void {
  try {
    if (!storage) return;
    const n = parseScale(scale);
    if (n === 1) storage.removeItem(SIZE_KEY);
    else storage.setItem(SIZE_KEY, String(n));
  } catch {
    // storage full or blocked: the size just isn't remembered
  }
}

/** Sets --ccl-scale on root (normally <html>); the default clears it */
export function applyScale(root: HTMLElement, scale: number): void {
  const n = parseScale(scale);
  if (n === 1) root.style.removeProperty('--ccl-scale');
  else root.style.setProperty('--ccl-scale', String(n));
}

const percent = (n: number): string => `${Math.round(n * 100)}%`;

export interface SizeControl extends HTMLDivElement {
  /** Moves the slider, e.g. when another one on the page changed, without reporting */
  set(scale: number): void;
}

/** A small "A", the slider, a large "A", the size in percent, and a reset button */
export function sizeControl(doc: Document, scale: number, onChange: (scale: number) => void): SizeControl {
  const root = doc.createElement('div') as SizeControl;
  root.className = 'ccl-size';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Lyrics text size');

  const small = doc.createElement('span');
  small.className = 'ccl-size__a ccl-size__a--small';
  small.setAttribute('aria-hidden', 'true');
  small.textContent = 'A';

  const input = doc.createElement('input');
  input.type = 'range';
  input.className = 'ccl-size__range';
  input.min = String(MIN_SCALE);
  input.max = String(MAX_SCALE);
  input.step = String(STEP);
  input.setAttribute('aria-label', 'Lyrics text size');

  const large = doc.createElement('span');
  large.className = 'ccl-size__a ccl-size__a--large';
  large.setAttribute('aria-hidden', 'true');
  large.textContent = 'A';

  const value = doc.createElement('span');
  value.className = 'ccl-size__value';
  value.setAttribute('aria-hidden', 'true');

  const reset = doc.createElement('button');
  reset.type = 'button';
  reset.className = 'ccl-size__reset';
  reset.textContent = 'Reset';
  reset.setAttribute('aria-label', 'Reset lyrics text size');

  const show = (n: number) => {
    input.value = String(n);
    input.setAttribute('aria-valuetext', percent(n));
    value.textContent = percent(n);
    reset.hidden = n === 1;
  };

  input.addEventListener('input', () => {
    const n = parseScale(input.value);
    show(n);
    onChange(n);
  });
  reset.addEventListener('click', () => {
    show(1);
    onChange(1);
  });

  root.set = (n: number) => show(parseScale(n));
  root.append(small, input, large, value, reset);
  show(parseScale(scale));
  return root;
}

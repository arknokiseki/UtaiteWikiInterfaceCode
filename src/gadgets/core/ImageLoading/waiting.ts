/** The spinner over a picture that is still on its way. */

/** Smaller ones are icons, where a spinner would only flicker */
const SMALLEST = 48;
/** Most pictures are there sooner than this, and then nothing should flash */
const PATIENCE = 200;

const seen = new WeakSet<HTMLImageElement>();

const cover = (img: HTMLImageElement): HTMLElement => {
  const box = document.createElement('span');
  box.className = 'uw-image-loading';
  box.setAttribute('aria-hidden', 'true');
  box.style.width = `${img.offsetWidth}px`;
  box.style.height = `${img.offsetHeight}px`;
  const icon = document.createElement('i');
  icon.className = 'fa-solid fa-circle-notch fa-spin';
  box.append(icon);
  return box;
};

/** Shows the spinner after a moment, until the picture is there or has failed. */
export function wait(img: HTMLImageElement): void {
  if (seen.has(img) || img.complete) return;
  // The link around an infobox picture is only as wide as the picture, so nothing until it is there
  const link = img.closest('.portable-infobox .image-thumbnail');
  const giveBack = (): void => { if (link) link.classList.remove('uw-image-loading-room'); };
  if (link) link.classList.add('uw-image-loading-room');
  if (img.offsetWidth < SMALLEST || img.offsetHeight < SMALLEST) { giveBack(); return; }
  seen.add(img);
  let box: HTMLElement | null = null;
  const parent = img.parentElement;
  const timer = setTimeout(() => {
    if (img.complete || !parent || img.parentElement !== parent) return;
    box = cover(img);
    // The box lies where the picture begins and moves nothing. The parent holds it, so that
    // it goes along when the parent scrolls, as in the panels of a tabber
    if (!/relative|absolute|fixed|sticky/.test(getComputedStyle(parent).position)) parent.classList.add('uw-image-loading-parent');
    img.before(box);
  }, PATIENCE);
  const done = (): void => {
    clearTimeout(timer);
    giveBack();
    if (!box) return;
    box.remove();
    parent!.classList.remove('uw-image-loading-parent');
  };
  img.addEventListener('load', done, { once: true });
  img.addEventListener('error', done, { once: true });
}

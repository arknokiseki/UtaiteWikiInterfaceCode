/**
 * A spinner on every picture in the content that is still loading.
 *
 * Pictures far down have not started loading yet, and a long discography has hundreds of
 * them, so each one is only looked at when the reader gets near it.
 */
import { wait } from './waiting.js';

declare const mw: any;

(function (): void {
  'use strict';

  if (!('IntersectionObserver' in window)) return;

  const near = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      near.unobserve(entry.target);
      wait(entry.target as HTMLImageElement);
    });
  }, { rootMargin: '100px' });

  mw.hook('wikipage.content').add(($content: any) => {
    const root: HTMLElement | undefined = $content[0];
    if (!root) return;
    root.querySelectorAll<HTMLImageElement>('img').forEach((img) => { if (!img.complete) near.observe(img); });
  });
})();

export {};

// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * This gadget finds elements with the class "countdown" and replaces them with a
 * dynamic, ticking countdown to a specified date.
 *
 * To use, create an element with the class "countdown". Inside this element,
 * place another element with the class "countdowndate" containing the target
 * date and time.
 *
 * The gadget also supports toggling visibility upon completion.
 *
 * Required HTML Structure:
 * <span class="countdown" data-end="toggle" style="display:none;">
 * <span class="countdowndate" style="display:none;">August 13, 2025 23:59:59 +0000</span>
 * </span>
 * <span class="nocountdown">Ends on August 13, 2025 (UTC)</span>
 * <span class="post-countdown" style="display:none;">Voting has ended.</span>
 */

(function (mw: any) {
  'use strict';

  /**
   * The .nocountdown or .post-countdown text that belongs to this countdown: the ones
   * after it up to the next countdown, else those of its box when it is alone there.
   */
  function partners(countdown: Element, selector: string): HTMLElement[] {
    const after: HTMLElement[] = [];
    for (let el = countdown.nextElementSibling; el && !el.matches('.countdown'); el = el.nextElementSibling) {
      if (el.matches(selector)) after.push(el as HTMLElement);
    }
    if (after.length) return after;
    const box = countdown.closest('.MessageBox, div');
    if (!box || box.querySelectorAll('.countdown').length > 1) return [];
    return Array.from(box.querySelectorAll<HTMLElement>(selector));
  }

  function remaining(ms: number): string {
    const seconds = Math.floor(ms / 1000);
    const parts = ([
      [Math.floor(seconds / 86400), 'day'],
      [Math.floor(seconds / 3600) % 24, 'hour'],
      [Math.floor(seconds / 60) % 60, 'minute'],
      [seconds % 60, 'second'],
    ] as [number, string][]).filter(([n]) => n > 0).map(([n, unit]) => n + ' ' + unit + (n === 1 ? '' : 's'));
    return parts.slice(0, 2).join(', ') || '0 seconds';
  }

  function start(countdown: HTMLElement): void {
    countdown.classList.add('countdown-js-attached');
    const date = countdown.querySelector('.countdowndate');
    if (!date) return;

    const end = new Date(date.textContent || '').getTime();
    if (isNaN(end)) {
      countdown.textContent = 'Invalid date';
      countdown.style.display = '';
      return;
    }

    partners(countdown, '.nocountdown').forEach((el) => { el.style.display = 'none'; });

    let timer = 0;
    // False once there is nothing left to do
    function tick(): boolean {
      if (!countdown.isConnected) return false; // the page's content was replaced
      const left = end - Date.now();
      if (left < 0) {
        if (countdown.dataset.end === 'toggle') {
          countdown.style.display = 'none';
          partners(countdown, '.post-countdown').forEach((el) => { el.style.display = ''; });
        } else {
          countdown.textContent = 'Ended';
        }
        return false;
      }
      const text = document.createElement('b');
      text.textContent = 'Ends in ' + remaining(left);
      countdown.replaceChildren(text);
      return true;
    }

    countdown.style.display = '';
    if (tick()) timer = window.setInterval(() => { if (!tick()) clearInterval(timer); }, 1000);
  }

  mw.hook('wikipage.content').add(function () {
    document.querySelectorAll<HTMLElement>('.countdown:not(.countdown-js-attached)').forEach(start);
  });
}(mediaWiki));

export {};

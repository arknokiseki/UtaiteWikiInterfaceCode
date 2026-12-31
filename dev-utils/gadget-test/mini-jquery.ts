/**
 * The few jQuery calls the small gadgets use, over real jsdom elements. jQuery
 * itself is not a dependency of this repo (the wiki provides it).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
class Mini {
  [index: number]: any;
  constructor(public els: any[]) { els.forEach((e, i) => { this[i] = e; }); }
  get length() { return this.els.length; }
  find(s: string) { return new Mini(this.els.flatMap((e) => [...e.querySelectorAll(s)])); }
  not(s: string) { return new Mini(this.els.filter((e) => !e.matches(s))); }
  first() { return new Mini(this.els.slice(0, 1)); }
  each(fn: (this: Element, i: number, e: Element) => void) { this.els.forEach((e, i) => fn.call(e, i, e)); return this; }
  addClass(c: string) { this.els.forEach((e) => e.classList.add(c)); return this; }
  removeClass(c: string) { this.els.forEach((e) => e.classList.remove(c)); return this; }
  attr(n: string, v?: string): any {
    if (v === undefined) return this.els[0]?.getAttribute(n) ?? undefined;
    this.els.forEach((e) => e.setAttribute(n, v));
    return this;
  }
  data(n: string) {
    const v = this.els[0]?.getAttribute('data-' + n) ?? undefined;
    return v !== undefined && v !== '' && String(+v) === v ? +v : v;
  }
  css(o: Record<string, string>) { this.els.forEach((e) => Object.assign(e.style, o)); return this; }
  hide() { return this.css({ display: 'none' }); }
  show() { return this.css({ display: '' }); }
  empty() { this.els.forEach((e) => { e.innerHTML = ''; }); return this; }
  append(m: Mini) { this.els[0]?.append(...m.els); return this; }
  on(type: string, selector: string, fn: (e: any) => void) {
    this.els.forEach((root) => root.addEventListener(type, (event: Event) => {
      const match = (event.target as Element).closest(selector);
      if (!match) return;
      fn({
        target: event.target, currentTarget: match,
        ctrlKey: false, altKey: false, shiftKey: false,
        preventDefault: () => event.preventDefault(),
        stopImmediatePropagation: () => event.stopImmediatePropagation(),
      });
    }));
    return this;
  }
}

export function $(arg: any, props?: Record<string, any>): any {
  if (typeof arg === 'function') return arg();
  if (arg instanceof Mini) return arg;
  if (typeof arg !== 'string') return new Mini(arg ? [arg] : []);
  const tag = /^<(\w+)>$/.exec(arg);
  if (!tag) return new Mini([...document.querySelectorAll(arg)]);
  const el = document.createElement(tag[1]);
  for (const k of Object.keys(props || {})) el.setAttribute(k, String(props![k]));
  return new Mini([el]);
}
$.ready = Promise.resolve();
$.when = (...all: any[]): Promise<any[]> => Promise.all(all);

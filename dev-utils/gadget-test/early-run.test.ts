/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */
/**
 * The browser keeps gadgets, and runs a kept one as soon as it can: often in <head>,
 * before <body> exists. A gadget that touches the page then crashes or finds nothing,
 * and only on some page views. So every gadget that loads by itself runs here in a
 * page that is still loading, and must leave the page alone until it is ready.
 */
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const g = globalThis as any;
const definition = parse(readFileSync('src/gadgets/gadgets-definition.yaml', 'utf8'));
const byItself: string[] = [];
const scriptsOf = new Map<string, string[]>();
for (const [section, list] of Object.entries<any>(definition.gadgets)) {
  for (const [name, d] of Object.entries<any>(list)) {
    const files = (d.code as string[]).filter((f) => /\.[jt]s$/.test(f)).map((f) => `${section}/${name}/${f}`);
    if (d.commentedOut || d.disabled || !files.length) continue;
    scriptsOf.set(name, files);
    if (d.resourceLoader?.default) byItself.push(name);
  }
}

// Many gadgets only do something on some pages
const PAGES: [action: string, namespace: number, name: string][] = [
  ['view', 0, 'Song'], ['view', 0, 'Utaite_Wiki'], ['view', 2, 'User:U'], ['view', 10, 'Template:T'],
  ['view', 0, 'Sandbox'], ['view', -1, 'Special:Backstage/categories'], ['view', 110, 'Forum:F'], ['view', 3000, 'User_blog:B'], ['view', -1, 'Special:CustomIcon'], ['edit', 0, 'Song'],
];

/** Answers everything with itself, so that a gadget runs as far as it can */
function anything(over: Record<string, any> = {}): any {
  const self: any = new Proxy(function () { /* callable */ }, {
    get: (_t, key) => {
      if (key in over) return over[key as string];
      if (key === 'then') return undefined;
      if (key === 'length') return 0;
      if (key === Symbol.toPrimitive) return () => '';
      if (key === Symbol.iterator) return () => [][Symbol.iterator]();
      return self;
    },
    apply: () => self,
    construct: () => self,
  });
  return self;
}

let touched: string[];
let started: string[];

/** Runs a gadget, and through mw.loader below also those it asks for: they can be kept by the browser too */
function start(names: string | string[]) {
  for (const module of [names].flat()) {
    const name = String(module).replace(/^ext\.gadget\./, '');
    if (name === module || started.includes(name)) continue;
    started.push(name);
    for (const path of scriptsOf.get(name) || []) {
      try {
        require('../../src/gadgets/' + path);
      } catch (e: any) {
        touched.push(`${name}: ${e}`);
      }
    }
  }
}

function startLoading([action, namespace, name]: typeof PAGES[number]) {
  document.documentElement.innerHTML = '<head></head>';
  document.body?.remove();
  jest.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
  for (const method of ['querySelector', 'querySelectorAll', 'getElementById', 'getElementsByClassName'] as const) {
    const real = (document as any)[method].bind(document);
    jest.spyOn(document, method as any).mockImplementation((what: any) => { touched.push(`${method}(${what})`); return real(what); });
  }
  (window as any).innerWidth = 1280;
  (window as any).matchMedia = () => ({ matches: true, addEventListener: () => { /* never changes */ } });

  const never = new Promise(() => { /* the page never gets ready here */ });
  g.$ = g.jQuery = Object.assign((what: any) => {
    if (what === null || what === undefined) touched.push('$(nothing)');
    if (typeof what === 'string' && !/^\s*</.test(what)) touched.push(`$(${what})`);
    return anything();
  }, { ready: never, when: (...all: any[]) => Promise.all(all), param: String, extend: Object.assign, Deferred: () => anything(), fn: {} });

  const config: Record<string, unknown> = {
    wgAction: action, wgNamespaceNumber: namespace, wgPageName: name, wgTitle: name, wgCanonicalSpecialPageName: namespace === -1 ? 'CustomIcon' : false,
    wgUserName: 'U', wgRelevantUserName: 'U', wgUserGroups: ['user', 'sysop'], wgArticleId: 1, wgIsArticle: true, wgIsProbablyEditable: true,
    wgPageContentModel: 'wikitext', wgCategories: ["Today's Birthdays"], wgRestrictionEdit: ['sysop'], wgScript: '/w/index.php', wgScriptPath: '/w', wgServer: '', skin: 'citizen',
  };
  const answer = () => Object.assign(new Promise(() => { /* still on its way */ }), { done: answer, fail: answer, always: answer });
  g.mw = g.mediaWiki = anything({
    Api: function () { return anything({ get: answer, post: answer, postWithToken: answer }); },
    config: { get: (key?: string, or: unknown = null) => (key ? config[key] ?? or : config) },
    hook: () => ({ add: () => { /* MediaWiki fires these once the page is there */ } }),
    loader: {
      // Cached as well, so ready at once
      using: (names: string | string[]) => {
        start(names);
        const ready: any = Promise.resolve(() => anything());
        ready.done = (f: any) => { void ready.then(f); return ready; };
        return ready;
      },
      load: start, getState: () => 'ready',
    },
  });
}

afterEach(() => {
  jest.restoreAllMocks();
  if (!document.body) document.documentElement.append(document.createElement('body'));
});

test.each(byItself)('%s waits for the page', async (name) => {
  const problems: string[] = [];
  for (const page of PAGES) {
    touched = [];
    started = [];
    jest.restoreAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => { /* some gadgets log */ });
    startLoading(page);
    jest.resetModules();
    start('ext.gadget.' + name);
    for (let i = 0; i < 20; i++) await Promise.resolve();
    problems.push(...touched.map((what) => `${page[0]} ${page[2]}: ${what}`));
    delete (window as any).quickPurgeLoaded;
  }
  expect([...new Set(problems)]).toEqual([]);
});

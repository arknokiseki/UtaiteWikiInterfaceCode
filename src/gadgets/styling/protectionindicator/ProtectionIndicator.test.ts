import * as Vue from 'vue';

const settle = async () => { for (let i = 0; i < 30; i++) { await Promise.resolve(); await Vue.nextTick(); } };
const locks = () => Array.from(document.querySelectorAll<HTMLElement>('.uw-lock'));
const popovers = () => Array.from(document.querySelectorAll('.popover')).map((p) => p.textContent);

// Stands in for Codex: same name, props and events
const CdxPopover = {
  inheritAttrs: false, props: ['anchor', 'open', 'title', 'useCloseButton', 'placement'], emits: ['update:open'],
  render(this: any) {
    return Vue.h(Vue.Teleport, { to: 'body' }, this.open
      ? [Vue.h('div', { class: 'popover' }, [this.title + '|', this.$slots.default(), Vue.h('button', { class: 'close', onClick: () => this.$emit('update:open', false) })])] : []);
  },
};

let asked: any[];
let loaded: string[];
let codexFails: boolean;
let protection: any[];
let logevents: any[];

function setUp(config: Record<string, unknown> = {}, html = '<div class="mw-indicators"></div>') {
  document.body.className = '';
  document.body.innerHTML = html;
  asked = []; loaded = []; codexFails = false;
  protection = [{ type: 'edit', level: 'sysop', expiry: 'infinity' }];
  logevents = [{ user: 'A<b>', timestamp: '2026-03-01T12:34:00Z', comment: '<i>spam</i>' }];
  const all: Record<string, unknown> = { wgNamespaceNumber: 0, wgAction: 'view', wgPageName: 'P', wgRestrictionEdit: ['sysop'], ...config };
  (window as any).innerWidth = 1280;
  (globalThis as any).mw = {
    config: { get: (key?: string) => (key ? all[key] : all) },
    util: { getUrl: (t: string) => '/wiki/' + t },
    log: { warn: jest.fn() },
    loader: {
      using: async (names: string | string[]) => {
        loaded.push(...([] as string[]).concat(names));
        if (codexFails && names.includes('vue')) throw new Error('offline');
        return (name: string) => (name === 'vue' ? { ...Vue, createMwApp: Vue.createApp } : { CdxPopover });
      },
    },
    Api: class {
      async get(p: any) { asked.push(p); return { query: p.list ? { logevents } : { pages: [{ protection }] } }; }
    },
  };
}
async function run() { jest.isolateModules(() => { require('./ProtectionIndicator'); }); await settle(); }

test('one lock per protection, and nothing heavy before a click', async () => {
  setUp();
  protection.push({ type: 'move', level: 'sysop', expiry: 'infinity' });
  await run();
  expect(locks().map((l) => l.getAttribute('aria-label'))).toEqual(['Protected from edit, show details', 'Protected from move, show details']);
  expect(loaded).toEqual(['mediawiki.api']);
  expect(asked).toHaveLength(1);
});

test('a click opens the popover, another closes it', async () => {
  setUp();
  await run();
  locks()[0].click(); await settle();
  expect(popovers()[0]).toContain('Page Protection|This page is protected from edit. Only users with sysop rights can edit this page.Protection log:');
  // Names and comments stay text
  expect(popovers()[0]).toContain('A<b> (<i>spam</i>)');
  expect(document.querySelector('.popover a')!.getAttribute('href')).toBe('/wiki/User:A<b>');
  expect(locks()[0].getAttribute('aria-expanded')).toBe('true');
  locks()[0].click(); await settle();
  expect(popovers()).toEqual([]);
  locks()[0].click(); await settle();
  (document.querySelector('.close') as HTMLElement).click(); await settle();
  expect(popovers()).toEqual([]);
  expect(locks()[0].getAttribute('aria-expanded')).toBe('false');
  expect(asked).toHaveLength(2);
});

test('expiry, cascading, a hidden user and an empty log', async () => {
  setUp();
  protection = [{ type: 'edit', level: 'sysop', expiry: '2027-03-01T12:34:00Z' }, { type: 'edit', level: 'sysop', expiry: 'infinity', source: 'X' }];
  logevents = [{ timestamp: '2026-03-01T12:34:00Z', comment: '' }];
  await run();
  locks()[0].click(); await settle();
  expect(popovers()[0]).toMatch(/can edit this page until \d\d:\d\d, \d+ March 2027\..*\(username hidden\)$/);
  locks()[0].click(); locks()[1].click(); await settle();
  expect(popovers()[0]).toContain('Cascading Protection|This page is protected from edit because it is transcluded');

  setUp(); logevents = [];
  await run();
  locks()[0].click(); await settle();
  expect(popovers()[0]).toContain('No recent log entries.');
});

test('a failed load can be tried again', async () => {
  setUp();
  await run();
  codexFails = true;
  locks()[0].click(); await settle();
  expect(popovers()).toEqual([]);
  codexFails = false;
  locks()[0].click(); await settle();
  expect(popovers()).toHaveLength(1);
});

test.each([
  ['the extension drew a lock', {}, '<div class="mw-indicators"><span class="protectionindicator-icon"></span></div>'],
  ['the page asks for none', {}, '<div class="mw-indicators"></div><div class="suppressProtectionIndicator"></div>'],
  ['the page is not protected', { wgRestrictionEdit: [] }, undefined],
  ['somebody is editing', { wgAction: 'edit' }, undefined],
])('no lock when %s', async (_name, config, html) => {
  setUp(config, html);
  await run();
  expect(locks()).toEqual([]);
  expect(asked).toEqual([]);
});

test('no lock on phones', async () => {
  setUp();
  (window as any).innerWidth = 400;
  await run();
  expect(locks()).toEqual([]);
});

// Cached gadgets run in <head>; this one used to crash there
test('waits for the page when it runs before <body>', async () => {
  setUp();
  const body = document.body;
  const state = jest.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
  body.remove();
  await run();
  document.documentElement.append(body);
  state.mockRestore();
  document.dispatchEvent(new Event('DOMContentLoaded'));
  await settle();
  expect(locks()).toHaveLength(1);
});

export {};

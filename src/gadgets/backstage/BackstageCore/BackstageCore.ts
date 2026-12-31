// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * Special:Backstage, the staff page for work on many pages. This gadget draws the
 * page and does the shared work; each tool is a gadget of its own that calls
 * window.Backstage.register(). The page's container comes from
 * Module:SpeciallyCursed/Backstage.
 */
import { createApi } from './api.js';
import { mountPage } from './app.js';
import { createHistory } from './history.js';
import * as titles from './titles.js';
import type { Tool } from './types.js';

declare const mw: any;

(function (): void {
  'use strict';

  const waiting: Tool[] = [];
  let add = (tool: Tool): void => { waiting.push(tool); };

  (window as any).Backstage = { titles, register: (tool: Tool): void => add(tool) };

  /** Blocked cookies make even reading the property throw */
  function storage(): Storage | undefined {
    try { return window.localStorage; } catch (_e) { return undefined; }
  }

  // Not earlier: a cached gadget can run before its container is on the page
  $(() => {
    const root = document.getElementById('backstage-root');
    if (!root) return;

    mw.loader.using(['vue', '@wikimedia/codex']).then((load: (name: string) => any) => {
      const Vue = load('vue');
      // Shallow: tools hold components, which Vue wants untouched
      const tools: Tool[] = Vue.shallowReactive(waiting.slice());
      add = (tool) => { tools.push(tool); };

      // Special:BatchUpload is one tool's own page, so its container says which
      const start = root.getAttribute('data-tool') || String(mw.config.get('wgPageName')).split('/').slice(1).join('/').toLowerCase();
      const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });
      // People only get the gadgets they may use: the others stay "registered". Asking the loader
      // for one of those would fetch it anyway, so its state is looked at first.
      const gadget = 'ext.gadget.Backstage' + start.charAt(0).toUpperCase() + start.slice(1);
      const coming = !!start && ['loading', 'loaded', 'executing', 'ready'].indexOf(mw.loader.getState(gadget)) !== -1;

      mountPage(Vue, load('@wikimedia/codex'), root, {
        tools,
        start,
        titles,
        makeApi: (dryRun) => createApi(mw, { dryRun }),
        history: createHistory(storage(), mw.config.get('wgUserName')),
        locks: (navigator as any).locks,
        pageUrl: (title) => mw.util.getUrl(title),
        copy: (text) => navigator.clipboard.writeText(text),
        sleep,
        // Ready is not registered yet, so a little longer
        coming: coming ? new Promise((resolve) => { mw.loader.using(gadget).then(() => sleep(3000).then(resolve), resolve); }) : undefined,
      });
    });
  });
})();

export {};

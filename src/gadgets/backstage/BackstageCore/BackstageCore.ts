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

  const root = document.getElementById('backstage-root');
  const waiting: Tool[] = [];
  let add = (tool: Tool): void => { waiting.push(tool); };

  (window as any).Backstage = { titles, register: (tool: Tool): void => add(tool) };
  if (!root) return;

  /** Blocked cookies make even reading the property throw */
  function storage(): Storage | undefined {
    try { return window.localStorage; } catch (_e) { return undefined; }
  }

  mw.loader.using(['vue', '@wikimedia/codex']).then((load: (name: string) => any) => {
    const Vue = load('vue');
    // Shallow: tools hold components, which Vue wants untouched
    const tools: Tool[] = Vue.shallowReactive(waiting.slice());
    add = (tool) => { tools.push(tool); };

    mountPage(Vue, load('@wikimedia/codex'), root, {
      tools,
      // Special:BatchUpload is one tool's own page, so its container says which
      start: root.getAttribute('data-tool') || String(mw.config.get('wgPageName')).split('/').slice(1).join('/').toLowerCase(),
      titles,
      makeApi: (dryRun) => createApi(mw, { dryRun }),
      history: createHistory(storage(), mw.config.get('wgUserName')),
      locks: (navigator as any).locks,
      pageUrl: (title) => mw.util.getUrl(title),
      copy: (text) => navigator.clipboard.writeText(text),
      sleep: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
    });
  });
})();

export {};

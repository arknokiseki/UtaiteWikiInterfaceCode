// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/** Edit categories: the link in the page's tools, and the tool itself on Special:Backstage. */
import { createTool } from './tool.js';

declare const mw: any;

(function (): void {
  'use strict';

  $(() => {
    mw.util.addPortletLink('p-tb', {
      href: mw.util.getUrl('Special:Backstage/categories'),
      text: 'Edit categories',
      id: 't-backstage-categories',
      tooltip: 'Add, remove or rename categories on many pages',
    });
  });

  if (mw.config.get('wgNamespaceNumber') === -1 && /^[^:]+:Backstage(\/|$)/i.test(mw.config.get('wgPageName'))) {
    mw.loader.using('ext.gadget.BackstageCore').then(() => {
      const backstage = (window as any).Backstage;
      backstage.register(createTool(backstage.titles));
    });
  }
})();

export {};

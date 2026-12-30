// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/** Move pages: the link in the page's tools, and the tool itself on Special:Backstage. */
import { createTool } from './tool.js';

declare const mw: any;

(function (): void {
  'use strict';

  $(() => {
    mw.util.addPortletLink('p-tb', {
      href: mw.util.getUrl('Special:Backstage/move'),
      text: 'Move pages',
      id: 't-backstage-move',
      tooltip: 'Give many pages new titles',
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

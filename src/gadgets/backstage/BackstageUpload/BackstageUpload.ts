// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/** Upload files: the link in the page's tools, and the tool itself on Special:Backstage and Special:BatchUpload. */
import { prepare } from './prepare.js';
import { createTool } from './tool.js';

declare const mw: any;

(function (): void {
  'use strict';

  $(() => {
    mw.util.addPortletLink('p-tb', {
      href: mw.util.getUrl('Special:Backstage/upload'),
      text: 'Upload files',
      id: 't-backstage-upload',
      tooltip: 'Upload many files, each with its own name, source and license',
    });

    if (mw.config.get('wgNamespaceNumber') !== -1 || !document.getElementById('backstage-root')) return;
    mw.loader.using('ext.gadget.BackstageCore').then(() => {
      (window as any).Backstage.register(createTool({}, prepare));
    });
  });
})();

export {};

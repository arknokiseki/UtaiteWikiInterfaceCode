/**
 * CreateBoxFix — makes InputBox create boxes (<inputbox type=create>, e.g. the
 * "Create this page" box in MediaWiki:Noarticletext) work for titles with
 * non-ASCII characters such as Japanese.
 *
 * Submitting the form normally goes through a Miraheze redirect that garbles
 * those titles (see url.ts). Instead, this catches the submit and opens the
 * correctly encoded /wiki/<title>?action=edit URL straight away, which the
 * server serves without a redirect.
 *
 * Only forms with InputBox's `createbox` class are touched; anything that is not
 * an edit form is left to submit as usual.
 */
import { createUrl, formFields } from './url.js';

(function (mw) {
  'use strict';

  document.addEventListener('submit', (event: SubmitEvent) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.classList.contains('createbox')) return;

    const url = createUrl(formFields(form, event.submitter), mw.config.get('wgArticlePath'), mw.util.wikiUrlencode);
    if (!url) return;

    event.preventDefault();
    location.assign(url);
  });
})(mediaWiki);

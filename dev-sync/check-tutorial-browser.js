/*
 * The limits of the tutorial that need a browser: paste this into the console on any page of
 * the wiki. Loads every page in frames of 375 x 812 and 320 px. For phones as they really are,
 * switch the browser to a phone first. Returns one line per page.
 */
(async () => {
  const pages = ['', 'Song lists', 'Pictures', 'Sources', 'Albums', 'Utaite pages', 'Group pages', 'Original Songs', 'Cover songs', 'Wikitext', 'Events'];
  const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
  async function measure(page, width) {
    const frame = document.createElement('iframe');
    frame.style.cssText = `position:fixed;left:-9999px;top:0;width:${width}px;height:812px;border:0`;
    document.body.append(frame);
    await new Promise((done) => { frame.onload = done; frame.src = mw.util.getUrl(`Utaite Wiki:Tutorial${page && `/${page}`}`); });
    const doc = frame.contentDocument;
    // The folds close once their script has run
    for (let i = 0; i < 40 && doc.querySelector('.tut-more:not(.mw-made-collapsible)'); i++) await wait(250);
    await wait(500);
    const text = doc.querySelector('.mw-parser-output .tut-lead').closest('.mw-parser-output');
    const small = [...text.querySelectorAll('.tut-cards a, .tut-more, .tut-more__title, .cdx-button, input[type=submit]')]
      .filter((el) => el.offsetHeight && el.offsetHeight < 44).map((el) => `${el.textContent.trim() || el.value} (${el.offsetHeight})`);
    const wide = [...text.querySelectorAll('*')].filter((el) => el.getBoundingClientRect().right > width + 1 && !el.closest('pre, .mw-highlight, .mw-collapsible-content'))
      .map((el) => el.className || el.tagName);
    const result = { height: text.offsetHeight, sideways: doc.documentElement.scrollWidth > width, wide: [...new Set(wide)].slice(0, 4), small,
      folded: [...text.querySelectorAll('.tut-steps')].some((el) => !el.offsetHeight) };
    frame.remove();
    return result;
  }
  const lines = await Promise.all(pages.map(async (page) => {
    const [phone, narrow] = await Promise.all([measure(page, 375), measure(page, 320)]);
    const screens = phone.height / 812;
    const ok = screens <= 3 && !phone.sideways && !narrow.sideways && !narrow.wide.length && !phone.small.length && !phone.folded;
    return `${ok ? 'ok  ' : 'FAIL'} ${page || 'Tutorial'}: ${screens.toFixed(1)} screens${narrow.sideways ? ', scrolls sideways' : ''}${narrow.wide.length ? `, too wide: ${narrow.wide}` : ''}${phone.small.length ? `, too small: ${phone.small}` : ''}${phone.folded ? ', steps are folded' : ''}`;
  }));
  return lines.join('\n');
})();

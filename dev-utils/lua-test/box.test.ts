import { loadLuaModule, toLua } from './lua-harness.ts';

describe('Module:Box', () => {
  const m = loadLuaModule('wiki/modules/Box.lua');
  const box = (args: Record<string, string>) => m.eval(`M._render(${toLua(args)})`);
  const text = (args: Record<string, string>) => box(args).replace(/<[^>]+>/g, '');

  it('is an info card by default', () => {
    expect(box({ title: 'A', text: 'b' })).toBe('<div class="ubox ubox--info" role="note"><div class="ubox__icon"><i class="fa-solid fa-circle-info" aria-hidden="true"></i></div>'
      + '<div class="ubox__body"><div class="ubox__head"><span class="ubox__title">A</span></div><div class="ubox__text">b</div></div></div>');
  });
  it.each([
    ['danger', 'danger'], ['red', 'danger'], ['error', 'danger'], ['gotcha', 'danger'], ['delete', 'danger'],
    ['warn', 'warning'], ['orange', 'warning'], ['yellow', 'warning'], ['content', 'warning'],
    ['notice', 'info'], ['blue', 'info'], ['', 'info'], ['nonsense', 'info'],
    ['green', 'success'], ['gray', 'neutral'], ['purple', 'ai'], [' Danger ', 'danger'], ['reminder', 'tip'],
  ])('type %s is %s', (type, expected) => expect(box({ type, text: 'x' })).toContain(`ubox--${expected}"`));
  it.each([
    ['flask', '<i class="fa-solid fa-flask" aria-hidden="true"></i>'],
    ['fa-flask', '<i class="fa-solid fa-flask" aria-hidden="true"></i>'],
    ['creative-commons-by', '<i class="fa-brands fa-creative-commons-by" aria-hidden="true"></i>'],
    ['youtube', '<i class="fa-brands fa-youtube" aria-hidden="true"></i>'],
    ['uw:nicovideo', '<i class="uw-icon uw-nicovideo" aria-hidden="true"></i>'],
    ['<i class="fa-solid fa-ban fa-fade"></i>', '<i class="fa-solid fa-ban fa-fade"></i>'],
    ['gear spin', '<i class="fa-solid fa-gear fa-spin" aria-hidden="true"></i>'],
    ['ban  fa-fade', '<i class="fa-solid fa-ban fa-fade" aria-hidden="true"></i>'],
    ['arrow-up rotate-90 beat', '<i class="fa-solid fa-arrow-up fa-rotate-90 fa-beat" aria-hidden="true"></i>'],
    ['uw:nicovideo flip-horizontal', '<i class="uw-icon uw-nicovideo uw-flip-horizontal" aria-hidden="true"></i>'],
    ['gear explode', '<i class="fa-solid fa-gear" aria-hidden="true"></i>'],
    ['🚧', '🚧'], ['[[File:A.svg|20px]]', '[[File:A.svg|20px]]'],
  ])('icon %s', (icon, html) => expect(box({ icon, text: 'x' })).toContain(`<div class="ubox__icon">${html}</div>`));
  it('leaves out the icon', () => expect(box({ icon: 'none', text: 'x' })).not.toContain('ubox__icon'));
  it('reads the old names of the parameters', () => {
    expect(text({ header: 'H', info: 'I' })).toBe('HI');
    expect(text({ '1': 'one' })).toBe('one');
    expect(box({ tone: 'danger', info: 'x' })).toContain('ubox--danger');
  });
  it('shows a header strip', () => {
    const html = box({ style: 'header', title: 'A', tag: 'T', text: 'b' });
    expect(html).toBe('<div class="ubox ubox--info ubox--header" role="note"><div class="ubox__strip"><i class="fa-solid fa-circle-info" aria-hidden="true"></i>'
      + '<span class="ubox__title">A</span><span class="ubox__tag">T</span></div><div class="ubox__body"><div class="ubox__text">b</div></div></div>');
  });
  it('a header without a title is a card', () => expect(box({ style: 'header', text: 'b' })).not.toContain('ubox__strip'));
  it('shows a note', () => {
    expect(box({ style: 'note', type: 'tip', text: 'b' })).toBe('<div class="ubox-note ubox--tip" role="note"><i class="fa-solid fa-lightbulb" aria-hidden="true"></i><div class="ubox-note__text">b</div></div>');
    expect(box({ style: 'note', title: 'A', text: 'b' })).toContain('<b>A</b> b');
    expect(box({ style: 'note', inline: '1', text: 'b' })).toBe('<span class="ubox-note ubox--info ubox-note--inline" role="note"><i class="fa-solid fa-circle-info" aria-hidden="true"></i><span class="ubox-note__text">b</span></span>');
  });
  it('shows a picture and a quote', () => {
    const html = box({ image: 'File:A b.png', quote: 'Q', text: 'b' });
    expect(html).toContain('ubox--image');
    expect(html).toContain('<div class="ubox__image">[[File:A b.png|144px|link=|alt=]]</div>');
    expect(html).toContain('<div class="ubox__quote">“Q”</div>');
    expect(html).not.toContain('ubox__icon');
  });
  it('shows facts in order, also with gaps', () => {
    expect(text({ text: 'x', no2: 'c', yes1: 'a', yes3: 'b', must1: 'm' })).toBe('xabcm');
    expect(box({ text: 'x', no1: 'c' })).toContain('<span class="ubox__fact ubox__fact--no"><i class="fa-solid fa-xmark" aria-hidden="true"></i>c</span>');
    expect(box({ text: 'x', must1: 'c', musticon1: 'creative-commons-by' })).toContain('fa-brands fa-creative-commons-by');
  });
  it('shows a button', () => {
    const html = box({ text: 'x', button: 'Edit', link: '//a.wiki/x?a=1' });
    expect(html).toContain('ubox--action');
    expect(html).toContain('<div class="ubox__action"><span class="ubox__button plainlinks">[//a.wiki/x?a=1 Edit]</span></div>');
    expect(box({ text: 'x', button: 'Edit', link: 'Help:A' })).toContain('[[:Help:A|Edit]]');
    expect(box({ text: 'x', button: 'Edit' })).not.toContain('ubox__button');
  });
  it('gives lists and paragraphs their own lines', () => {
    expect(box({ text: '* a\n* b' })).toContain('<div class="ubox__text">\n* a\n* b\n</div>');
    expect(box({ text: 'a\n\nb' })).toContain('<div class="ubox__text">\na\n\nb\n</div>');
  });
  it('a space at the start of a line makes no code block', () => expect(box({ text: 'a\n  b\n\t c' })).toContain('<div class="ubox__text">\na\nb\nc\n</div>'));
  it('lists work in the last line too', () => expect(box({ text: 'x', foot: '* a\n* b' })).toContain('<div class="ubox__foot">\n* a\n* b\n</div>'));
  it('warnings of Module:HighRisk stay red', () => expect(box({ type: 'important', text: 'x' })).toContain('ubox--danger'));
  it('is empty without content', () => expect(box({ type: 'info' })).toBe(''));
  it('keeps extra classes', () => expect(box({ text: 'x', class: 'plainlinks a"b' })).toContain('class="ubox ubox--info plainlinks a&quot;b"'));
});

describe('Module:License', () => {
  const m = loadLuaModule('wiki/modules/License.lua', 'M', { modules: { 'Module:Box': 'wiki/modules/Box.lua', 'Module:License/data': 'wiki/modules/License/data.lua' } });
  const license = (id: string, args: Record<string, string> = {}) => m.eval(`M._license(${toLua(id)}, ${toLua(args)})`);

  it.each([
    ['cc-by-4.0', 'Attribution 4.0', 'CC BY 4.0'],
    ['cc-by-sa-4.0', 'Attribution-ShareAlike 4.0', 'CC BY-SA 4.0'],
    ['cc-by-nc-4.0', 'Attribution-NonCommercial 4.0', 'CC BY-NC 4.0'],
    ['cc-by-nc-sa-4.0', 'Attribution-NonCommercial-ShareAlike 4.0', 'CC BY-NC-SA 4.0'],
    ['cc-by-sa-3.0', 'Attribution-ShareAlike 3.0', 'CC BY-SA 3.0'],
  ])('%s has the right name, conditions and link', (id, title, code) => {
    const html = license(id);
    expect(html).toContain(`<span class="ubox__title">${title}</span><span class="ubox__tag">${code}</span>`);
    expect(html).toContain(`[https://creativecommons.org/licenses/${id.slice(3, -4)}/${id.slice(-3)}/ Full license]`);
    expect(html.includes('fa-creative-commons-nc"')).toBe(id.includes('-nc-'));
    expect(html.includes('fa-creative-commons-sa"')).toBe(id.includes('-sa-'));
    expect(html.includes('even commercially')).toBe(!id.includes('-nc-'));
  });
  it('names the author only when there is one', () => {
    expect(license('cc-by-4.0', { author: 'Ado' })).toContain("By '''Ado'''");
    expect(license('cc-by-4.0')).not.toContain('By ');
  });
  it('tags fair use with the kind of media', () => {
    expect(license('fairuse', { media: 'cover' })).toContain('<span class="ubox__tag"><i class="fa-solid fa-compact-disc" aria-hidden="true"></i>Single or album cover</span>');
    expect(license('fairuse')).not.toContain('ubox__tag');
    expect(license('fairuse')).toContain('The copyright of this file is owned by the creator of this image who is not affiliated with Utaite Wiki.');
  });
  it('shows only the kind of media where there is no license', () => {
    const html = m.eval("M._media('photo')");
    expect(html).toContain('<span class="ubox__title">Real life photo</span>');
    expect(html).toContain('fa-camera');
  });
  it('says so when a license is unknown', () => expect(license('cc-by-9')).toContain('Unknown license: cc-by-9'));
});

import { loadLuaModule, toLua } from './lua-harness.ts';

describe('Module:Album shops', () => {
  const m = loadLuaModule('wiki/modules/Album.lua');
  const logo = (name: string, extra = '') => `[[File:${name} logo.png|160x32px|link=http://${name}.jp/1|class=service-logo${extra}|${name}]]`;
  const animate = logo('animate', ' logo-bright service-japan');
  const amazon = logo('amazon', ' skin-invert');
  const head = { japan: 'Japan Only', from: 'Only accessible from Japan', intl: 'International' };
  /** The sections of the shops tab, as heading → links. */
  const sections = (args: Record<string, string>) => {
    const html = m.eval(`(function() for _, t in ipairs(M._build(${toLua({ albumtitle: 'A', t1title: 'B', ...args })}, 'X').tabs) do
      if t.label == 'Shops & Downloads' then return t.content end end return '' end)()`);
    return Object.fromEntries([...html.matchAll(/<h4>(.*?)<\/h4><div class="shop-links">([\s\S]*?)<\/div>/g)].map((x) => [x[1], x[2]]));
  };

  it('moves a shop that only opens from Japan to its own section', () => {
    expect(sections({ shops: animate + amazon })).toEqual({ [head.from]: animate, [head.intl]: amazon });
    expect(sections({ jpshops: amazon + animate })).toEqual({ [head.japan]: amazon, [head.from]: animate });
  });
  it('leaves no empty section behind', () => {
    expect(sections({ shops: `${animate}<br/> &nbsp;` })).toEqual({ [head.from]: animate });
  });
  it('shows a link that is in both lists once', () => {
    expect(sections({ shops: animate, jpshops: animate })).toEqual({ [head.from]: animate });
  });
  it.each([`===Type A===\n${animate}`, `<h2>Type A</h2>${animate}`, `<table><tr><td>${animate}</td></tr></table>`])(
    'keeps a list with headings or a table whole: %s', (jpshops) => expect(sections({ jpshops })).toEqual({ [head.japan]: jpshops }));
  it('changes nothing without such a shop', () => {
    expect(sections({ shops: amazon, jpshops: amazon })).toEqual({ [head.japan]: amazon, [head.intl]: amazon });
  });
});

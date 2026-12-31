import { addStyle } from './style.ts';

describe('addStyle', () => {
  it.each([
    ['# "A" {{yt|x}}{{sl|spotify-track|y}} (z)', '# "A" {{yt|x}}{{sl|spotify-track|y|style=icon}} (z)'],
    ['{{Album|shops = {{sl|amazon|y}}}}{{Sl|itunes|1}}', '{{Album|shops = {{sl|amazon|y}}}}{{Sl|itunes|1|style=icon}}'],
    ['{{album\n|shops = {{sl|amazon|y}}}}', '{{album\n|shops = {{sl|amazon|y}}}}'],
    ['{{AlbumType2|a={{nowrap|{{sl|amazon|y}}}}}}', '{{AlbumType2|a={{nowrap|{{sl|amazon|y}}}}}}'],
    ['{{Playlist|content = {{sl|itunes|1}}}}', '{{Playlist|content = {{sl|itunes|1|style=icon}}}}'],
    ['{{sl|itunes|1|{{ruby|a|b}}}} b', '{{sl|itunes|1|{{ruby|a|b}}|style=icon}} b'],
    ['{{sl|itunes|1|style=icon}}', '{{sl|itunes|1|style=icon}}'],
    ['<!-- {{sl|itunes|1}} --><nowiki>{{sl|itunes|1}}</nowiki>', '<!-- {{sl|itunes|1}} --><nowiki>{{sl|itunes|1}}</nowiki>'],
    ['{{slate|1}} {{SL|1}} {{{sl|1}}}', '{{slate|1}} {{SL|1}} {{{sl|1}}}'],
  ])('%s', (text, expected) => expect(addStyle(text, ['L', 'Sl'], 'icon')).toBe(expected));
  it('LL is not Ll', () => expect(addStyle('{{LL|yt|1}}{{Ll|Help:A}}{{lL|yt|1}}', ['LL'], 'text'))
    .toBe('{{LL|yt|1|style=text}}{{Ll|Help:A}}{{lL|yt|1|style=text}}'));
});

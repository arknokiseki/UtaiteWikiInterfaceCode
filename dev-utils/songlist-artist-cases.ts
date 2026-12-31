/**
 * Featured artist values and what is left of them after cleaning. sanitiseArtist() exists twice,
 * in Module:SonglistFromJson and in SonglistSchema; both are tested with this one list.
 */
export const ARTIST_CASES: [string, string, string][] = [
  ['keeps a link template', '{{VW|Kagamine Len}}', '{{VW|Kagamine Len}}'],
  ['keeps the shown text of a link template', '{{Wp|jp:中恵光城|Mitsuki Nakae}}', '{{Wp|jp:中恵光城|Mitsuki Nakae}}'],
  ['knows a template by any case, space or underscore', '{{ wp_ja |Dannie May}}', '{{ wp_ja |Dannie May}}'],
  ['reads {{!}} inside a template as its pipe', '{{VW|Chom-P{{!}}TakeponG}}', '{{VW|Chom-P|TakeponG}}'],
  ['keeps text and links around a template', '[[Jiro]] (as {{VW|KAITO}})', '[[Jiro]] (as {{VW|KAITO}})'],
  ['keeps several templates', '{{JPOP|suis}} (from {{JPOP|Yorushika}})', '{{JPOP|suis}} (from {{JPOP|Yorushika}})'],
  ['takes the name out of {{feat}}, which is added again', '{{feat|Kaen}}', 'Kaen'],
  ['takes a link out of {{Featuring}}', 'ASK {{Featuring|[[A|B]]}}', 'ASK [[A|B]]'],
  ['drops the marks of any other template', '{{Delete|now}}', 'Deletenow'],
  ['drops a template without a value', '{{VW}}', 'VW'],
  ['does not let a link template carry another one', '{{VW|{{Delete|x}}}}', 'VWDeletex'],
  ['does not let a value close {{feat}} early', 'a}}{{Delete}}{{feat|b', 'aDeletefeatb'],
  ['does not let a link template hold a bracket', '{{VW|[[a}} b]]', 'VW[[a b]]'],
  ['keeps brackets in the shown name', '[[Halyosy]] and {{VLW|TEST|[TEST]}}', '[[Halyosy]] and {{VLW|TEST|[TEST]}}'],
  ['does not let a shown name open a link', '{{VLW|A|[[b}} c]]', 'VLWA[[b c]]'],
  ['does not let a shown name close a link', '[[A|{{VLW|A|b]]}}', '[[A|VLW|A|b]]'],
  ['does not take a link for a page name', '{{VLW|[https://x.com/a TAK]}}', 'VLW[https://x.com/a TAK]'],
  ['keeps ruby text', '{{Ruby/rt|Nonolu|ノノル}}', '{{Ruby/rt|Nonolu|ノノル}}'],
  ['keeps a VocaDB link', '{{VDB|Ar/843|Kuroda Asin}}', '{{VDB|Ar/843|Kuroda Asin}}'],
  ['takes braces out of links', '[[A|A ({{JPOP|B}})]]', '[[A|A (JPOP|B)]]'],
  ['drops pipes outside links and templates', 'A|B {{VW|C}} D|E', 'AB {{VW|C}} DE'],
  ['keeps an outside link', '[https://x.com/a Omu]', '[https://x.com/a Omu]'],
];

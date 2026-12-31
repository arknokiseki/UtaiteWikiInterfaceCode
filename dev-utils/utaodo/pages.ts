/** Changes to existing pages, for dev-sync/deploy-utaodo.ts. */

/** The new text of a page, from its text now (null: it doesn't exist). */
export type Change = (now: string | null) => string;

/** Comments and nowiki as spaces, so that places in the text stay the same. */
const visible = (text: string): string => text.replace(/<!--[\s\S]*?(?:-->|$)|<nowiki>[\s\S]*?<\/nowiki>/g, (hidden) => hidden.replace(/[^\n]/g, ' '));

/** Puts the results at the end of the section about collaborations, or before the gallery or trivia. */
export const withResults: Change = (now) => {
  if (now === null) throw new Error('the article does not exist');
  const text = visible(now);
  if (/\{\{\s*Utaodo[ _]Collection[ _]results/i.test(text)) return now;
  const headings = [...text.matchAll(/^==([^=].*?)==[ \t]*$/gm)];
  const collabs = headings.findIndex((h) => /^\s*Affiliations and Collaboration Projects\s*$/.test(h[1]));
  const next = collabs >= 0 ? headings[collabs + 1] : headings.find((h) => /Gallery|Trivia|External Links|References/.test(h[1]));
  if (!next) throw new Error('no place found for the results');
  return `${now.slice(0, next.index).trimEnd()}\n\n{{Utaodo Collection results}}\n\n${now.slice(next.index)}`;
};

/** The link at the end of the Events column of the menu. */
export const inMenu: Change = (now) => {
  if (now === null) throw new Error('the menu does not exist');
  const entry = '** Utaodo Collection|Utaodo Collection';
  if (now.includes(entry)) return now;
  const events = now.match(/^\* ?Events\n(?:\*\*.*\n)+/m);
  if (!events) throw new Error('no Events column');
  return now.replace(events[0], () => `${events[0]}${entry}\n`);
};

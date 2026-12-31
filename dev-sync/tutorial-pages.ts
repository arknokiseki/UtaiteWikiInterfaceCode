/** Which pages the tutorial has and where its old addresses lead. Used by deploy-tutorial.ts and check-tutorial.ts. */
const ROOT = 'Utaite Wiki:Tutorial';
export const SUBPAGES = [
  'Song lists', 'Pictures', 'Sources', 'Albums', 'Utaite pages', 'Group pages', 'Original Songs', 'Cover songs', 'Wikitext', 'Events',
];
const PARTS = ['styles.css', 'Parts/doc', 'Top', 'Button', 'Card', 'More', 'More end', 'End'];

/** Title -> file. What other pages show goes first, the first page last. */
export const PAGES: Record<string, string> = {
  ...Object.fromEntries(PARTS.map((p) => [`Template:Tutorial/${p}`, `wiki/templates/Tutorial/${p === 'styles.css' ? 'styles.css.css' : `${p}.wikitext`}`])),
  ...Object.fromEntries(SUBPAGES.map((p) => [`${ROOT}/${p}`, `wiki/project/Tutorial/${p}.wikitext`])),
  [ROOT]: 'wiki/project/Tutorial.wikitext',
};
export const TUTORIAL = [ROOT, ...SUBPAGES.map((p) => `${ROOT}/${p}`)];

/** Old subpage -> new one, both without the root. */
const GROUPS = 'Group Collaborations & Special Projects';
const CONTENTS = 'Utaite Page Contents Standard';
export const MOVED: Record<string, string> = Object.fromEntries(Object.entries({
  'Wiki Guidelines & Formatting': 'Wikitext',
  'Attribution & Citation Standards': 'Sources',
  [CONTENTS]: 'Utaite pages',
  [`${CONTENTS}/Utaite Preload`]: 'Utaite pages',
  [`${CONTENTS}/Utaite Unit Preload`]: 'Group pages',
  [`${CONTENTS}/Utaite Group Preload`]: 'Group pages',
  [`${CONTENTS}/Albums`]: 'Albums',
  'Singer Page Contents Standard/Albums': 'Albums',
  'Song Pages': 'Cover songs',
  'Shortcut Links': 'Wikitext#Shortcuts for links',
  [GROUPS]: 'Events',
  [`${GROUPS}/Group Pages and Duet Units`]: 'Group pages',
  [`${GROUPS}/Anikora`]: 'Events#Anikora',
  [`${GROUPS}/Festival`]: 'Events#Festivals',
  [`${GROUPS}/Utattemita Tours`]: 'Events#Utattemita Tours',
}).map(([from, to]) => [`${ROOT}/${from}`, `${ROOT}/${to}`]));

/** Links into the old tabs, on other pages. */
export const LINKS: Record<string, [string, string][]> = {
  'Utaite Wiki:FAQ': [
    ['[[Utaite Wiki:Tutorial#Real Life Photos|here]]', '[[Utaite Wiki:Tutorial/Pictures|here]]'],
    ['[[Tutorial#Gallery|refer here]]', '[[Utaite Wiki:Tutorial/Pictures|refer here]]'],
  ],
};

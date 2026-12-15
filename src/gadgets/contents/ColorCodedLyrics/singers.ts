/**
 * Reads the member data Module:ColorCodedLyrics puts on the page and works out who
 * sings a lyric part.
 *
 * The module emits `.ccl-member` chips (data-member, data-aliases, data-name) inside
 * a container with data-part (the group's part class, e.g. "sxfn"):
 *  - `.ccl-data`, hidden, from {{ColorCodedLyrics}}: every member, in group order
 *  - `.ccl-legend`, visible, from {{ColorCodedLyrics/legend}}: possibly only some
 *    members, and with this page's icon overrides
 * The group order comes from the data block; each member's chip (for the icon and
 * color) from the legend when it has one.
 */

export interface Member {
  key: string;
  aliases: string[];
  name: string;
  /** The chip to copy the icon and color from */
  chip: HTMLElement;
}

export interface Group {
  part: string;
  members: Member[];
  /** Names under the icons in the tooltip: {{ColorCodedLyrics|names=yes}} */
  names: boolean;
}

function chipsOf(block: Element): HTMLElement[] {
  return Array.from(block.querySelectorAll<HTMLElement>('.ccl-member[data-member]'));
}

function toMember(chip: HTMLElement): Member {
  return {
    key: chip.dataset.member!,
    aliases: (chip.dataset.aliases || '').split(/\s+/).filter(Boolean),
    name: chip.dataset.name || chip.dataset.member!,
    chip,
  };
}

export function readGroups(root: ParentNode): Map<string, Group> {
  const groups = new Map<string, Group>();
  const blocks = Array.from(root.querySelectorAll<HTMLElement>('.ccl-data[data-part], .ccl-legend[data-part]'));
  const parts = new Set(blocks.map(block => block.dataset.part!));

  parts.forEach(part => {
    const mine = blocks.filter(block => block.dataset.part === part);
    const legendChips = new Map<string, HTMLElement>();
    mine.filter(block => block.classList.contains('ccl-legend')).forEach(block => {
      chipsOf(block).forEach(chip => {
        if (!legendChips.has(chip.dataset.member!)) legendChips.set(chip.dataset.member!, chip);
      });
    });

    const data = mine.find(block => block.classList.contains('ccl-data'));
    const ordered = data ? chipsOf(data) : Array.from(legendChips.values());
    const members = ordered.map(chip => toMember(legendChips.get(chip.dataset.member!) || chip));
    const names = mine.some(block => block.dataset.tooltipNames === 'yes');
    if (members.length > 0) groups.set(part, { part, members, names });
  });
  return groups;
}

export interface Singers {
  members: Member[];
  /** No member class, or all of them: the whole group */
  everyone: boolean;
}

export function singersOf(el: Element, group: Group): Singers {
  const named = group.members.filter(m =>
    el.classList.contains(m.key) || m.aliases.some(a => el.classList.contains(a)));
  const everyone = named.length === 0 || named.length === group.members.length;
  return { members: everyone ? group.members : named, everyone };
}

/**
 * The class that marks a part nobody sings, like a ♪ row for an instrumental
 * break: class="sxfn none" keeps the part's lyric size and plain color, and the
 * tooltip skips it.
 */
export const NO_SINGERS = 'none';

export function singerless(el: Element): boolean {
  return el.classList.contains(NO_SINGERS);
}

/** The group whose part class this element carries, if any */
export function groupOf(el: Element, groups: Map<string, Group>): Group | undefined {
  for (const [part, group] of groups) {
    if (el.classList.contains(part)) return group;
  }
  return undefined;
}

/**
 * The text side of LinkSuggest: what is being typed at the caret, and what a picked
 * suggestion puts there. Pure: no `mw`, no DOM.
 */

export interface SuggestContext {
    type: 'link' | 'template';
    start: number;
    end: number;
    query: string;
    searchQuery: string;
    /** The wikitext to insert, with $1 for the title */
    format: string;
    stripPrefix: boolean;
}

// In two pieces: written whole, the wiki would carry it out when this page is saved.
const SUBST = ['{{', 'subst:'].join('');

/** What is being typed at the caret, or null when there is nothing to suggest for. */
export function parseContext(text: string, caret: number): SuggestContext | null {
    let i, c, c1, query, searchQuery, format;
    let stripPrefix = false;

    // Scan forward
    for (i = caret; i < text.length; i++) {
        c = text.charAt(i);
        c1 = i > 0 ? text.charAt(i - 1) : '';

        if (c === '\n') break;
        if (c === '[' && c1 === '[') break;
        if (c === ']' && c1 === ']') return null;
        if (c === '{' && c1 === '{') break;
        if (c === '}' && c1 === '}') return null;
    }

    // Scan backward
    for (i = caret - 1; i >= 0; i--) {
        c = text.charAt(i);

        if (c === '\n') break;
        if (c === ']' || c === '}' || c === '|' || c === '#') return null;

        // Link detection
        if (c === '[' && i > 0 && text.charAt(i - 1) === '[') {
            query = text.substring(i + 1, caret);
            stripPrefix = false;

            if (query.charAt(0) === ':') {
                searchQuery = query.slice(1);
                format = '[[:$1]]';
            } else {
                searchQuery = query;
                format = '[[$1]]';
            }

            return {
                type: 'link',
                start: i - 1,
                end: caret,
                query: query,
                searchQuery: searchQuery,
                format: format,
                stripPrefix: stripPrefix
            };
        }

        // Template detection
        if (c === '{' && i > 0 && text.charAt(i - 1) === '{') {
            if (i > 1 && text.charAt(i - 2) === '{') return null; // Avoid {{{param}}}

            query = text.substring(i + 1, caret);
            stripPrefix = false;

            if (query.length >= 6 && query.toLowerCase().substring(0, 6) === 'subst:') {
                if (query.length >= 7 && query.charAt(6) === ':') {
                    searchQuery = query.slice(7);
                    format = SUBST + ':$1}}';
                } else {
                    searchQuery = 'Template:' + query.slice(6);
                    stripPrefix = true;
                    format = SUBST + '$1}}';
                }
            } else if (query.charAt(0) === ':') {
                searchQuery = query.slice(1);
                format = '{{:$1}}';
            } else if (query.charAt(0) === '#') {
                return null;
            } else {
                searchQuery = 'Template:' + query;
                stripPrefix = true;
                format = '{{$1}}';
            }

            return {
                type: 'template',
                start: i - 1,
                end: caret,
                query: query,
                searchQuery: searchQuery,
                format: format,
                stripPrefix: stripPrefix
            };
        }
    }

    return null;
}

/** The format with the title in it. */
export function fill(format: string, title: string): string {
    return format.replace('$1', () => title); // a function, since a title may hold "$&"
}

/**
 * What to replace when a suggestion is picked: from its opening brackets to the caret.
 * Null when the caret is no longer in the link or template it was suggested for.
 */
export function replacement(
    text: string, caret: number, context: SuggestContext, value: string
): { from: number; to: number; insert: string } | null {
    const now = parseContext(text, caret);
    if (!now || now.start !== context.start) return null;
    return { from: now.start, to: caret, insert: value };
}

/** A computed line-height in px; it can also be "normal". */
export function lineHeightPx(lineHeight: string, fontSize: string): number {
    return parseFloat(lineHeight) || Math.round(parseFloat(fontSize) * 1.2) || 20;
}

/**
 * Builds the edit URL an InputBox create box (<inputbox type=create>) would end
 * up on, so the gadget can go there directly.
 *
 * The form itself submits to /w/index.php?action=edit&title=…, which Miraheze's
 * servers answer with a 301 to /wiki/<title>?action=edit. That Location header
 * carries the title as raw UTF-8 bytes rather than percent-escapes, and some
 * browsers read header bytes as Latin-1: "た" (E3 81 9F) becomes "ã\x81\x9F" and
 * is re-encoded as %C3%A3%C2%81%C2%9F, landing on a garbled title. ASCII titles
 * survive because ASCII reads the same either way.
 *
 * mw.util.getUrl can't be used for the target: given query parameters it, too,
 * builds /w/index.php?title=…, which takes the same redirect. So the URL is the
 * article path (/wiki/$1) with the query string appended, which the server
 * serves as is.
 */

/** A form field, as FormData yields it. */
export type Field = [name: string, value: string];

/** mw.util.wikiUrlencode's shape, passed in so this stays testable. */
export type EncodeTitle = (title: string) => string;

/**
 * The URL for a create box's fields, or null to leave the submit alone: when it
 * is not an edit form, or the title is empty (the browser's `required` check
 * then speaks for itself).
 *
 * `articlePath` is wgArticlePath ("/wiki/$1"). `prefix` (InputBox's prefix=) is
 * joined onto the title, as InputBox does on the server, and empty fields are
 * dropped so the URL stays short.
 */
export function createUrl(fields: Field[], articlePath: string, encodeTitle: EncodeTitle): string | null {
  const query = new URLSearchParams();
  let title = '';
  let prefix = '';
  let action = '';

  for (const [name, value] of fields) {
    if (name === 'title') title = value;
    else if (name === 'prefix') prefix = value;
    else if (name === 'action') action = value;
    else if (value !== '') query.append(name, value);
  }

  if (action !== 'edit' && action !== 'submit') return null;
  const full = (prefix + title).trim();
  if (full === '') return null;

  const rest = query.toString();
  // A function replacement, so a "$&" or "$1" in the title isn't read as a pattern.
  return articlePath.replace('$1', () => encodeTitle(full)) + '?action=' + encodeURIComponent(action) + (rest ? '&' + rest : '');
}

/** The fields a form would send with `submitter`, text values only. */
export function formFields(form: HTMLFormElement, submitter?: HTMLElement | null): Field[] {
  const data = submitter ? new FormData(form, submitter) : new FormData(form);
  const fields: Field[] = [];
  data.forEach((value, name) => {
    if (typeof value === 'string') fields.push([name, value]);
  });
  return fields;
}

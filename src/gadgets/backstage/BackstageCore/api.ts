/** The only file that talks to the wiki: dry runs, the change tag and errors are settled here. */
import type { Api } from './types.js';

export const TAG = 'backstage';

/** halt: nothing after it can work. wait: try the same row again later. row: only this row. */
export type ErrorKind = 'halt' | 'wait' | 'row';

const HALT = /^(assert.*failed|blocked|autoblocked|systemblocked|globalblocking-.*|readonly|badtoken|http|ok-but-empty|aborted)$/;
const WAIT = /^(ratelimited|maxlag|actionthrottledtext)$/;
/** The request may have been carried out although no answer came */
const UNSURE = /^(http|ok-but-empty|aborted|internal_api_error_.*)$/;

export const kindOf = (code: string): ErrorKind => (HALT.test(code) ? 'halt' : WAIT.test(code) ? 'wait' : 'row');

export class ApiError extends Error {
  code: string;
  kind: ErrorKind;
  unsure: boolean;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.kind = kindOf(code);
    this.unsure = UNSURE.test(code);
  }
}

function toError(code: any, result: any): ApiError {
  const first = result && result.errors && result.errors[0];
  const text = first ? first.text : result && result.error && result.error.info;
  // The server turns big files away before MediaWiki sees them, so nothing was saved
  if (code === 'http' && result && result.xhr && result.xhr.status === 413) return new ApiError('too-big', 'This file is too big for the wiki');
  if (code === 'http') return new ApiError('http', 'No answer from the wiki. Check your connection.');
  return new ApiError(String(code), text ? String(text) : `The wiki answered “${code}”`);
}

export async function createApi(mw: any, options: { dryRun: boolean }): Promise<Api> {
  const user: string = mw.config.get('wgUserName');
  const mwApi = new mw.Api({ parameters: { formatversion: 2, errorformat: 'plaintext' } });
  const settle = (request: any): Promise<any> => new Promise((resolve, reject) => {
    request.then(resolve, (code: any, result: any) => reject(toError(code, result)));
  });
  const rights: string[] = await mw.user.getRights();
  const can = (right: string): boolean => rights.indexOf(right) !== -1;

  // Fifty long Japanese titles don't fit in an address, so long questions go in the body
  const get = (params: Record<string, unknown>): Promise<any> => settle(encodeURIComponent(JSON.stringify(params)).length < 1500
    ? mwApi.get(params) : mwApi.post(params, { headers: { 'Promise-Non-Write-API-Action': 'true' } }));

  async function getAll(params: Record<string, unknown>, list: string, onCount?: (n: number) => void): Promise<any[]> {
    let items: any[] = [];
    let next: Record<string, unknown> | undefined = {};
    while (next) {
      const answer: any = await get(Object.assign({ action: 'query' }, params, next));
      items = items.concat((answer.query && answer.query[list]) || []);
      if (onCount) onCount(items.length);
      next = answer.continue;
    }
    return items;
  }

  let tagged = false;
  if (can('applychangetags')) {
    const tags = await getAll({ list: 'tags', tgprop: 'active', tglimit: 'max' }, 'tags');
    tagged = tags.some((t) => t.name === TAG && t.active);
  }

  return {
    user,
    dryRun: options.dryRun,
    can,
    get,
    getAll,
    // The page puts its countdown here
    pause: () => Promise.resolve(false),
    write(params) {
      if (options.dryRun) return Promise.resolve({ dryRun: true });
      return settle(mwApi.postWithToken('csrf', Object.assign({}, params, { assertuser: user }, tagged ? { tags: TAG } : {}),
        // Publishing a big file that was already sent can take longer than the usual 30 seconds
        params.action === 'upload' ? { timeout: 600000 } : {}));
    },
    // Not mw.Api's own upload(): that one silently drops assertuser
    upload(file, params) {
      if (options.dryRun) return Promise.resolve({ dryRun: true });
      return settle(mwApi.postWithToken('csrf', Object.assign({}, params, { action: 'upload', file, assertuser: user }, tagged ? { tags: TAG } : {}),
        // The usual 30 seconds are too short for a big file
        { contentType: 'multipart/form-data', timeout: 0 }));
    },
  };
}

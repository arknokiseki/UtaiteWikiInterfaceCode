/** What this wiki takes: file types and licenses. */
import type { Api } from '../BackstageCore/types.js';
import { parseLicenses } from './names.js';
import type { LicenseGroup } from './names.js';

/** Files at a time for people who can't delete what went wrong */
export const MOST = 50;

export interface Known { types: string[]; licenses: LicenseGroup[] }

export async function known(api: Api): Promise<Known> {
  const { query } = await api.get({ action: 'query', meta: 'siteinfo|allmessages', siprop: 'fileextensions', ammessages: 'licenses' });
  const message = query.allmessages[0];
  return {
    types: query.fileextensions.map((e: any) => e.ext),
    // "-" is how a wiki says that it has none
    licenses: message.missing ? [] : parseLicenses(message.content),
  };
}

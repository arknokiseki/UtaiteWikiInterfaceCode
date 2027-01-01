/** Connects to the local or the live wiki, for the scripts that save pages. */
import { Mwn } from 'mwn';
import dns from 'node:dns';

export type WikiName = 'local' | 'live';
const WIKIS = {
  local: { env: '.env.local', host: 'utaite.localhost' },
  live: { env: '.env', host: 'utaite.wiki' },
} as const;

/** Node on Windows doesn't find *.localhost by itself; browsers do. */
export function findLocalhost(): void {
  const lookup = dns.lookup;
  (dns as any).lookup = (host: string, ...rest: any[]) => (lookup as any)(host.endsWith('.localhost') ? '127.0.0.1' : host, ...rest);
}

export async function connect(name: WikiName): Promise<Mwn> {
  const { env, host } = WIKIS[name];
  findLocalhost();
  process.loadEnvFile(env);
  const url = process.env.WIKI_API_URL ?? '';
  // A wrong address in the file must not send a test to the live wiki
  if (!URL.canParse(url) || new URL(url).hostname !== host) throw new Error(`WIKI_API_URL in ${env} is not on ${host}`);
  return Mwn.init({
    apiUrl: url, username: process.env.BOT_USERNAME, password: process.env.BOT_PASSWORD,
    userAgent: process.env.BOT_USERAGENT, silent: true,
  });
}

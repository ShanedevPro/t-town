'use node';
import { lookup, Resolver } from 'node:dns/promises';
import { request } from 'node:https';
import { isIP } from 'node:net';
import {
  discoverSearchPageLinks,
  extractSearchPageText,
  SEARCH_PAGE_LIMIT,
  type SearchPageEvidence,
} from './npcSearchGrounding';

export function isPublicSearchAddress(address: string) {
  if (isIP(address) === 4) {
    const [a, b] = address.split('.').map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && [0, 168].includes(b)) ||
      (a === 198 && [18, 19, 51].includes(b)) ||
      (a === 203 && b === 0)
    );
  }
  // Only global unicast IPv6, excluding special-purpose/documentation ranges.
  return (
    isIP(address) === 6 &&
    /^[23][\da-f]{3}:/i.test(address) &&
    !/^(?:2001:(?:0:|2:|10:|20:|db8:)|2002:|3fff:)/i.test(address)
  );
}
export function publicSearchPageUrl(value: string) {
  const u = new URL(value);
  if (
    value.length > 2048 ||
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    u.port ||
    isIP(u.hostname.replace(/[\[\]]/g, '')) ||
    !u.hostname.includes('.') ||
    /\.(?:localhost|local|internal|test|invalid)$/i.test(u.hostname)
  )
    throw new Error('Non-public search page URL.');
  u.hash = '';
  return u;
}
function withinSourceScope(url: URL, source: URL) {
  const official = (host: string) =>
    host === 'tsinghua.edu.cn' || host.endsWith('.tsinghua.edu.cn');
  return official(source.hostname) ? official(url.hostname) : url.origin === source.origin;
}
async function resolvePageAddresses(hostname: string) {
  const addresses = await lookup(hostname, { all: true });
  // Some local proxy clients synthesize benchmark-range DNS addresses. An
  // explicit development-only opt-in resolves the public host separately; those
  // proxy addresses are never themselves connected to or trusted as evidence.
  const proxyAddress = (address: string) =>
    /^198\.1[89]\./.test(address) ||
    /^::ffff:(?:(?:0:)?c61[23]:[\da-f]+|198\.1[89]\.[\d.]+)$/i.test(address);
  if (
    process.env.TTOWN_ENV === 'development' &&
    process.env.TTOWN_LOCAL_SEARCH_PUBLIC_DNS === 'true' &&
    addresses.length &&
    addresses.every((a) => proxyAddress(a.address))
  ) {
    const resolver = new Resolver({ timeout: 2000, tries: 1 });
    resolver.setServers(['1.1.1.1']);
    const answers = await Promise.allSettled([
      resolver.resolve4(hostname),
      resolver.resolve6(hostname),
    ]);
    return answers.flatMap((answer, i) =>
      answer.status === 'fulfilled'
        ? answer.value.map((address) => ({ address, family: i === 0 ? 4 : 6 }))
        : [],
    );
  }
  return addresses;
}
async function downloadPage(
  value: string,
  deadline: number,
  redirects = 0,
  source = publicSearchPageUrl(value),
): Promise<{ url: string; html: string }> {
  const url = publicSearchPageUrl(value);
  if (!withinSourceScope(url, source)) throw new Error('Page redirect leaves source scope.');
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new Error('Page retrieval deadline.');
  let timer: ReturnType<typeof setTimeout> | undefined;
  const addresses = await Promise.race([
    resolvePageAddresses(url.hostname),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('DNS deadline.')), remaining);
    }),
  ]).finally(() => clearTimeout(timer));
  if (!addresses.length || addresses.some((a) => !isPublicSearchAddress(a.address)))
    throw new Error('Non-public page address.');
  const pinned = addresses.find((a) => a.family === 4) ?? addresses[0];
  return await new Promise<{ url: string; html: string }>((resolve, reject) => {
    const req = request(
      url,
      {
        method: 'GET',
        agent: false,
        family: pinned.family,
        headers: {
          Accept: 'text/html,text/plain;q=0.8',
          'Accept-Encoding': 'identity',
          'User-Agent': 'T-Town-SourceCheck/1.0',
        },
        // Pin the validated address; no second DNS resolution or credential/cookie forwarding.
        lookup: (_hostname, _options, cb) => cb(null, pinned.address, pinned.family),
      },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode ?? 0)) {
          res.resume();
          if (redirects >= 2 || !res.headers.location) {
            reject(new Error('Page redirect limit.'));
            return;
          }
          downloadPage(
            new URL(res.headers.location, url).href,
            deadline,
            redirects + 1,
            source,
          ).then(resolve, reject);
          return;
        }
        if (
          res.statusCode !== 200 ||
          !/^text\/(?:html|plain)\b/i.test(res.headers['content-type'] ?? '') ||
          (res.headers['content-encoding'] && res.headers['content-encoding'] !== 'identity')
        ) {
          res.resume();
          reject(new Error('No readable public page.'));
          return;
        }
        const chunks: Buffer[] = [];
        let bytes = 0;
        res.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > 512_000) {
            req.destroy(new Error('Page byte limit.'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('error', reject);
        res.on('end', () => {
          try {
            const encoding =
              /charset\s*=\s*["']?([\w-]+)/i.exec(res.headers['content-type'] ?? '')?.[1] ??
              'utf-8';
            resolve({
              url: url.href,
              html: new TextDecoder(encoding).decode(Buffer.concat(chunks)),
            });
          } catch {
            reject(new Error('Unsupported page encoding.'));
          }
        });
      },
    );
    const timeout = setTimeout(
      () => req.destroy(new Error('Page retrieval deadline.')),
      Math.max(1, deadline - Date.now()),
    );
    req.on('close', () => clearTimeout(timeout));
    req.on('error', reject);
    req.end();
  });
}
export async function fetchSearchPages(urls: string[], query = ''): Promise<SearchPageEvidence[]> {
  const deadline = Date.now() + 10_000;
  const results: SearchPageEvidence[] = [];
  const pending = [...new Set(urls)].slice(0, SEARCH_PAGE_LIMIT);
  const visited = new Set<string>();
  // Three pages total, including policy links. Every request and redirect is
  // validated under the same deadline, with no credentials or private context.
  while (pending.length && visited.size < SEARCH_PAGE_LIMIT) {
    const url = pending.shift()!;
    if (visited.has(url)) continue;
    visited.add(url);
    try {
      const page = await downloadPage(url, deadline);
      const text = extractSearchPageText(page.html);
      if (text.length >= 80) results.push({ url: page.url, text });
      pending.unshift(
        ...discoverSearchPageLinks(page.html, page.url, query).filter((link) => !visited.has(link)),
      );
    } catch {
      /* Missing evidence stays missing. */
    }
  }
  return results;
}
